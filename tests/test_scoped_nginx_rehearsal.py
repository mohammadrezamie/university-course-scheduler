#!/usr/bin/env python3
"""Optional offline deny-all template exercise. Never touches system nginx or DNS."""
import http.client
import os
from pathlib import Path
import shutil
import socket
import ssl
import subprocess
import tempfile
import time

TEMPLATE = Path(__file__).resolve().parents[1] / "deploy/scoped/vahedchi.ir.conf.template"
CASES = (
    ("GET", "/", "vahedchi.ir", 403),
    ("GET", "/login", "vahedchi.ir", 403),
    ("GET", "/health", "vahedchi.ir", 404),
    ("POST", "/research/v1/auth/login", "vahedchi.ir", 403),
    ("POST", "/research/v1/auth/logout", "vahedchi.ir", 403),
    ("POST", "/scoped/v1/download/education", "vahedchi.ir", 403),
    ("POST", "/scoped/v1/download/student", "vahedchi.ir", 403),
    ("POST", "/scoped/v1/report/snapshot", "vahedchi.ir", 403),
    ("GET", "/assets/fonts/estedad/Estedad-variable.woff2", "vahedchi.ir", 403),
    ("GET", "/", "example.invalid", 421),
    ("GET", "/health", "example.invalid", 421),
)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    require(os.name == "posix" and hasattr(os, "geteuid") and os.geteuid() != 0,
            "Run only as an unprivileged user in a disposable Linux environment")
    nginx, openssl = shutil.which("nginx"), shutil.which("openssl")
    require(nginx and openssl, "Optional rehearsal requires nginx and openssl")
    original = TEMPLATE.read_text(encoding="utf-8")
    require(original.count("listen 443 ssl;") == 1 and original.count("deny all;") == 1,
            "Reviewed deny-all template boundary changed")
    with tempfile.TemporaryDirectory(prefix="vahedchi-nginx-") as temp:
        root = Path(temp)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        subprocess.run([openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
                        "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
                        "-keyout", str(root / "key"), "-out", str(root / "cert")],
                       check=True, capture_output=True, timeout=20)
        rendered = original
        for old, new, expected in (
            ("listen 443 ssl;", f"listen 127.0.0.1:{port} ssl;", 1),
            ("<REVIEWED_CERTIFICATE_PATH>", str(root / "cert"), 1),
            ("<REVIEWED_KEY_PATH>", str(root / "key"), 1),
            ("127.0.0.1:18765", "127.0.0.1:1", 3),
            ("127.0.0.1:18766", "127.0.0.1:1", 3),
        ):
            require(rendered.count(old) == expected, "Unexpected template boundary")
            rendered = rendered.replace(old, new)
        config = root / "nginx.conf"
        config.write_text(
            f"pid {root}/nginx.pid; error_log {root}/error.log; worker_processes 1; "
            "events { worker_connections 32; } http { "
            + " ".join(f"{kind}_temp_path {root}/{kind};" for kind in
                       ("client_body", "proxy", "fastcgi", "uwsgi", "scgi"))
            + "\n" + rendered + "\n}", encoding="utf-8")
        command = [nginx, "-p", str(root) + "/", "-c", str(config)]
        subprocess.run(command + ["-t"], check=True, capture_output=True, timeout=10)
        process = subprocess.Popen(command + ["-g", "daemon off;"],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(50):
                require(process.poll() is None, "Isolated nginx exited before startup")
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=.1):
                        break
                except OSError:
                    time.sleep(.05)
            else:
                raise RuntimeError("Isolated nginx startup timeout")
            context = ssl.create_default_context(cafile=str(root / "cert"))
            for method, route, host, expected in CASES:
                connection = http.client.HTTPSConnection("127.0.0.1", port,
                                                         context=context, timeout=3)
                try:
                    connection.request(method, route, body=b"{}" if method == "POST" else None,
                                       headers={"Host": host, "X-Forwarded-For": "192.0.2.1",
                                                "X-Forwarded-Host": "example.invalid",
                                                "Forwarded": "host=example.invalid",
                                                "Cookie": "synthetic=invalid",
                                                "Content-Type": "application/json"})
                    response = connection.getresponse()
                    response.read()
                    require(response.status == expected, f"Unexpected status: {method} {route}")
                    for key, value in (("Cache-Control", "no-store"),
                                       ("X-Content-Type-Options", "nosniff"),
                                       ("X-Frame-Options", "DENY")):
                        require(response.getheader(key) == value, f"Missing security header: {key}")
                    require("frame-ancestors" in (response.getheader("Content-Security-Policy") or ""),
                            "Missing frame policy")
                finally:
                    connection.close()
            print(f"Scoped isolated nginx: {len(CASES)}/{len(CASES)} denial/header cases passed")
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait(timeout=5)


if __name__ == "__main__":
    main()
