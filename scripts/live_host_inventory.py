#!/usr/bin/env python3
"""Read-only, first-install live host inventory. Stream off-host; do not install.
Outputs only fixed gate names and booleans, never host names, addresses or secrets.
A pass is not deployment authorization, capacity certification or a live receiver.
"""
import json
import os
import platform
import re
import stat
import subprocess
import sys
from pathlib import Path

ROOTS = ("/opt/vahedchi-live", "/etc/vahedchi-live", "/var/lib/vahedchi-live",
         "/var/lib/vahedchi-live-keys", "/var/lib/vahedchi-live-backups",
         "/mnt/vahedchi-live-backups")
UNITS = ("vahedchi-live.service", "vahedchi-live-exports.service")
PORTS = (18765, 18766)
MIN_MEMORY_KIB = 2048 * 1024
MIN_FREE_BYTES = 4096 * 1024**2
MIN_INODES = 20000

def memory_available(text):
    matches = re.findall(r"^MemAvailable:[ \t]+([0-9]+)[ \t]+kB$", text, re.M)
    return int(matches[0]) if len(matches) == 1 else -1

def listeners_clear(text):
    for line in text.splitlines():
        fields = line.split()
        if len(fields) < 5 or fields[0] != "LISTEN":
            return False
        match = re.fullmatch(r".+:(\d+)", fields[3])
        if match is None:
            return False
        port = int(match[1])
        if not 1 <= port <= 65535 or port in PORTS:
            return False
    return True

def unit_absent(code, output):
    return code in (0, 1) and sorted(output.splitlines()) == [
        "ActiveState=inactive", "LoadState=not-found"]

def inspect_absent(path):
    """Inspect ancestors without following links; require root custody."""
    target = Path(path)
    if not target.is_absolute() or ".." in target.parts:
        return False
    current = Path("/")
    last = current
    absent = False
    for part in target.parts:
        if part == "/":
            continue
        current = current / part
        if absent:
            continue
        try:
            meta = current.lstat()
        except FileNotFoundError:
            absent = True
            continue
        if not stat.S_ISDIR(meta.st_mode) or meta.st_uid != 0 or meta.st_mode & 0o022:
            return False
        last = current
    if not absent:
        return False
    fs = os.statvfs(last)
    return (fs.f_bavail * fs.f_frsize >= MIN_FREE_BYTES
            and fs.f_favail >= MIN_INODES)

def run(command):
    result = subprocess.run(command, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                            timeout=5, check=False, env={"PATH": "/usr/bin:/bin",
                                                       "LC_ALL": "C"})
    if len(result.stdout) > 1024 * 1024:
        raise ValueError("oversized inventory")
    return result.returncode, result.stdout.decode("ascii", errors="strict")

def safe(check):
    try:
        return check() is True
    except (OSError, ValueError, OverflowError, subprocess.SubprocessError):
        return False

def collect():
    def memory():
        return memory_available(Path("/proc/meminfo").read_text(encoding="ascii")) >= MIN_MEMORY_KIB
    def ports():
        code, value = run(["ss", "-H", "-ltn"])
        return code == 0 and listeners_clear(value)
    def units():
        return all(unit_absent(*run(["systemctl", "show", unit,
                    "--property=LoadState", "--property=ActiveState"])) for unit in UNITS)
    return {"linux_x86_64": safe(lambda: sys.platform == "linux" and platform.machine() == "x86_64"),
            "non_root_operator": safe(lambda: os.geteuid() != 0),
            "memory_headroom": safe(memory),
            "loopback_ports_unused": safe(ports),
            "fresh_protected_paths": safe(lambda: all(inspect_absent(p) for p in ROOTS)),
            "live_units_absent": safe(units)}

def main():
    gates = collect()
    print(json.dumps({"schema": "vahedchi-live-first-install-inventory-v1",
                      "readOnly": True, "activationAllowed": False,
                      "gates": gates}, sort_keys=True))
    return 0 if all(gates.values()) else 1

if __name__ == "__main__":
    raise SystemExit(main())
