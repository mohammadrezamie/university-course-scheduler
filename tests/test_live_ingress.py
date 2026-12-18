"""Loopback-only HTTPS qualification of the separate live profile with fake peers."""
from contextlib import contextmanager
import http.client
import os
from pathlib import Path
import socket
import ssl
import subprocess
import tempfile
import time

from test_scoped_proxy_routing import COOKIE, ORIGIN, POLICY, STRIPPED, require, upstream

TEMPLATE = Path(__file__).resolve().parents[1] / "deploy/scoped/vahedchi-live.conf.template"


@contextmanager
def isolated(root, native, renderer, allow):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    policy = TEMPLATE.read_text()
    require(policy.count("deny all;") == 1 and "allow 127." not in policy, "Unexpected ACL")
    if allow:
        policy = policy.replace("deny all;", "allow 127.0.0.1; deny all;")
    for old, new, count in (
        ("listen 443 ssl;", f"listen 127.0.0.1:{port} ssl;", 1),
        ("<REVIEWED_CERTIFICATE_PATH>", str(root / "cert"), 1),
        ("<REVIEWED_KEY_PATH>", str(root / "key"), 1),
        ("127.0.0.1:18765", f"127.0.0.1:{native}", 1),
        ("127.0.0.1:18766", f"127.0.0.1:{renderer}", 2),
    ):
        require(policy.count(old) == count, "Unexpected template structure")
        policy = policy.replace(old, new)
    config = root / "nginx.conf"
    paths = " ".join(f"{kind}_temp_path {root}/{kind};" for kind in
                     ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"))
    config.write_text(f"pid {root}/pid; error_log {root}/errors; worker_processes 1; "
                      "events {worker_connections 128;} http {" + paths + "\n" + policy + "\n}")
    cmd = ["nginx", "-p", str(root) + "/", "-c", str(config)]
    subprocess.run(cmd + ["-t"], timeout=10, check=True)
    with subprocess.Popen(cmd + ["-g", "daemon off;"]) as proc:
        try:
            for _ in range(50):
                require(proc.poll() is None, "Unexpected nginx exit")
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=.2):
                        break
                except OSError:
                    time.sleep(.05)
            else:
                raise RuntimeError("Proxy startup timed out")
            yield port
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


def main():
    require(os.geteuid() != 0, "Disposable unprivileged user required")
    calls = []
    with tempfile.TemporaryDirectory() as temp, upstream("native", calls) as writer, upstream("renderer", calls) as renderer:
        root = Path(temp)
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                        "-subj", "/CN=vahedchi.ir", "-addext", "subjectAltName=DNS:vahedchi.ir,DNS:invalid.example",
                        "-keyout", str(root / "key"), "-out", str(root / "cert")],
                       check=True, capture_output=True, timeout=20)
        context = ssl.create_default_context(cafile=str(root / "cert"))

        def probe(method, path, status, target=None, sni="vahedchi.ir", body=None, **extra):
            before = len(calls)
            headers = dict(Host="vahedchi.ir", Origin=ORIGIN, Cookie=COOKIE)
            headers.update({"Content-Type": "application/json", "X-Forwarded-Proto": "http",
                            **{key: "spoof" for key in (*STRIPPED, "X-Original-URL")}, **extra})
            if body is None and method == "POST":
                body = b"{}"
            # Connect only to loopback. Set TLS SNI independently of the HTTP authority.
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=4)
            try:
                conn.connect()
                conn.sock = context.wrap_socket(conn.sock, server_hostname=sni)
                conn.request(method, path, body=body, headers=headers)
                response = conn.getresponse()
                require(response.status == status, f"{method} {path}: {response.status} != {status}")
                for key, value in POLICY.items():
                    require(response.headers.get_all(key) == [value], key)
                response.read()
            finally:
                conn.close()
            require(len(calls) == before + int(target is not None), "Unexpected upstream dispatch")
            if target:
                peer, verb, route, sent, data = calls[-1]
                require((peer, verb, route, data) == (target, method, path, body or b""), "Routing mismatch")
                sent = {key.lower(): value for key, value in sent.items()}
                require(sent["host"] == "vahedchi.ir" and sent["x-forwarded-proto"] == "https", "Bad authority")
                require(sent["origin"] == ORIGIN and sent["cookie"] == COOKIE, "Missing browser context")
                require(all(key.lower() not in sent for key in (*STRIPPED, "X-Original-URL")), "Unsafe header")

        for enabled in (False, True):
            with isolated(root, writer, renderer, enabled) as port:
                for method, path, target in (
                    ("GET", "/", "renderer"), ("GET", "/login", "renderer"),
                    ("GET", "/rehearsal/typed-views.js", "renderer"),
                    ("GET", "/assets/branding/takintech.webp", "renderer"),
                    ("POST", "/scoped/v1/download/student", "renderer"),
                    ("POST", "/scoped/v1/download/education", "renderer"),
                    ("POST", "/scoped/v1/workspace/page", "native"),
                    ("POST", "/research/v1/auth/login", "native"),
                ):
                    probe(method, path, 200 if enabled else 403, target if enabled else None)
                probe("GET", "/", 421, sni="invalid.example")
                probe("GET", "/", 421, Host="example.invalid")
                probe("GET", "/health", 404)
                probe("GET", "/.git/config", 404)
                probe("GET", "/login?token=fixture", 400)
                probe("GET", "/rehearsal/../login", 400)
                probe("POST", "/scoped/v1/download/unknown", 404)
                probe("POST", "/research/v1/auth/register", 404)
                probe("POST", "/scoped/v1/plan/apply", 403, Origin="https://invalid.example")
                probe("GET", "/scoped/v1/plan/apply", 405)
                probe("POST", "/scoped/v1/plan/apply", 401, Authorization="Bearer fixture")
                probe("POST", "/scoped/v1/plan/apply", 413, body=b"x" * 65537)
        print("Isolated live TLS template passed with default denial and a disposable loopback ACL.")


if __name__ == "__main__":
    main()
