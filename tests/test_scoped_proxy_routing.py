#!/usr/bin/env python3
"""Disposable TLS routing fixture. Only fake upstreams; never activates the shipped deny-all vhost."""
import contextlib
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import shutil
import socket
import ssl
import subprocess
import tempfile
import threading
import time

TEMPLATE = Path(__file__).resolve().parents[1] / "deploy/scoped/vahedchi.ir.conf.template"
POLICY = {
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Resource-Policy": "same-origin",
}
ORIGIN = "https://vahedchi.ir"
COOKIE = "synthetic=invalid"
STRIPPED = ("X-Forwarded-Host", "X-Forwarded-For", "X-Forwarded-Port", "X-Real-IP", "Forwarded")
CASES = (
    ("GET", "/", "renderer", 200), ("GET", "/login", "renderer", 200),
    ("GET", "/assets/fonts/estedad/Estedad-variable.woff2", "renderer", 200),
    ("POST", "/scoped/v1/download/education", "renderer", 200),
    ("POST", "/scoped/v1/download/student", "renderer", 200),
    ("POST", "/scoped/v1/report/snapshot", "native", 200),
    ("POST", "/research/v1/auth/login", "native", 200),
    ("POST", "/research/v1/auth/logout", "native", 200),
    ("GET", "/scoped/v1/fixture-denial", "native", 403),
    ("GET", "/health", None, 404),
)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


@contextlib.contextmanager
def upstream(name, calls):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            self.dispatch()

        def do_POST(self):
            self.dispatch()

        def dispatch(self):
            data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            calls.append((name, self.command, self.path, dict(self.headers.items()), data))
            body = name.encode()
            self.send_response(403 if self.path.endswith("fixture-denial") else 200)
            for key in (*POLICY, "Content-Security-Policy"):
                self.send_header(key, "fixture-conflicting-value")
            if self.path.startswith("/scoped/v1/download/"):
                self.send_header("Content-Disposition", 'attachment; filename="fixture.xlsx"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server.server_port
        finally:
            server.shutdown()
            thread.join(5)


def main():
    require(os.name == "posix" and os.geteuid() != 0, "Unprivileged disposable Linux only")
    nginx, openssl = shutil.which("nginx"), shutil.which("openssl")
    require(nginx and openssl, "nginx and openssl required")
    original = TEMPLATE.read_text(encoding="utf-8")
    calls = []
    with tempfile.TemporaryDirectory(prefix="vch-proxy-") as temp, upstream("native", calls) as native, upstream("renderer", calls) as renderer:
        root = Path(temp)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        subprocess.run([openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                        "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
                        "-keyout", str(root / "key"), "-out", str(root / "cert")],
                       check=True, capture_output=True, timeout=20)
        rendered = original
        for old, new, count in (
            ("listen 443 ssl;", f"listen 127.0.0.1:{port} ssl;", 1),
            ("<REVIEWED_CERTIFICATE_PATH>", str(root / "cert"), 1),
            ("<REVIEWED_KEY_PATH>", str(root / "key"), 1),
            ("127.0.0.1:18765", f"127.0.0.1:{native}", 3),
            ("127.0.0.1:18766", f"127.0.0.1:{renderer}", 3),
        ):
            require(rendered.count(old) == count, "Unexpected template boundary")
            rendered = rendered.replace(old, new)
        require(rendered.count("deny all;") == 1, "Missing shipped deny-all policy")
        config = root / "nginx.conf"
        prefix = (f"pid {root}/nginx.pid; error_log {root}/error.log; worker_processes 1; "
                  "events { worker_connections 32; } http { "
                  + " ".join(f"{kind}_temp_path {root}/{kind};" for kind in ("client_body", "proxy", "fastcgi", "uwsgi", "scgi")))
        command = [nginx, "-p", str(root) + "/", "-c", str(config)]
        context = ssl.create_default_context(cafile=str(root / "cert"))

        def probe(method, route, host="vahedchi.ir"):
            connection = http.client.HTTPSConnection("127.0.0.1", port, context=context, timeout=3)
            try:
                connection.request(method, route, body=b"{}" if method == "POST" else None,
                                   headers={"Host": host, "Origin": ORIGIN, "Cookie": COOKIE,
                                            "Content-Type": "application/json", "X-Forwarded-Proto": "http",
                                            **{key: "fixture-spoof" for key in STRIPPED}})
                response = connection.getresponse()
                body = response.read()
                for key, value in POLICY.items():
                    require(response.headers.get_all(key) == [value], f"Noncanonical security header: {key}")
                csp = response.headers.get_all("Content-Security-Policy") or []
                require(len(csp) == 1 and "frame-ancestors 'none'" in csp[0], "Invalid CSP")
                return response.status, body, response.headers
            finally:
                connection.close()

        for allowed in (False, True):
            # Never edit the repository template. The second temporary config is
            # loopback-only, with fake upstreams and a loopback-only ACL.
            policy = rendered.replace("deny all;", "allow 127.0.0.1; deny all;") if allowed else rendered
            config.write_text(prefix + "\n" + policy + "\n}", encoding="utf-8")
            subprocess.run(command + ["-t"], check=True, capture_output=True, timeout=10)
            process = subprocess.Popen(command + ["-g", "daemon off;"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                for _ in range(50):
                    require(process.poll() is None, "Isolated nginx exited")
                    try:
                        with socket.create_connection(("127.0.0.1", port), timeout=.1):
                            break
                    except OSError:
                        time.sleep(.05)
                else:
                    raise RuntimeError("Isolated nginx startup timeout")
                for method, route, target, status in CASES:
                    before = len(calls)
                    result, body, headers = probe(method, route)
                    require(result == (status if allowed or target is None else 403), "Wrong routing status")
                    if allowed and target:
                        require(len(calls) == before + 1 and body == target.encode(), "Wrong upstream")
                        name, verb, received, h, data = calls[-1]
                        h = {key.lower(): value for key, value in h.items()}
                        require((name, verb, received, data) == (target, method, route, b"{}" if method == "POST" else b""), "Request changed")
                        require(h.get("host") == "vahedchi.ir" and h.get("x-forwarded-proto") == "https", "Canonical host/scheme missing")
                        require(all(key.lower() not in h for key in STRIPPED), "Spoofed forwarding header survived")
                        require(h.get("cookie") == COOKIE and h.get("origin") == ORIGIN, "Auth context changed")
                        require(headers.get_all("Content-Disposition") == (['attachment; filename="fixture.xlsx"'] if route.startswith("/scoped/v1/download/") else None), "Attachment header changed")
                    else:
                        require(len(calls) == before, "Denied route reached upstream")
                before = len(calls)
                require(probe("GET", "/", "example.invalid")[0] == 421 and len(calls) == before, "Wrong host reached upstream")
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait(timeout=5)
        require(len(calls) == sum(target is not None for _, _, target, _ in CASES), "Unexpected upstream traffic")
        print(f"Scoped TLS proxy: {2 * (len(CASES) + 1)} cases passed; {len(calls)} fake upstream requests; shipped deny-all unchanged")


if __name__ == "__main__":
    main()
