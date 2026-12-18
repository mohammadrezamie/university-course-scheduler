"""Inventory an off-host curated renderer tree; verify against a trusted digest.
No installation, archive extraction, code execution or service activation.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys

from scoped_candidate_preflight import HEX, COMMIT, MIB, require, no_duplicates

SCHEMA = "vahedchi-renderer-inventory-v1"
NODE = "26.15.0"
PLAYWRIGHT = "1.66.0"
MAX_FILES = 5000
MAX_BYTES = 768 * MIB
MAX_MANIFEST = 8 * MIB
REQUIRED = {"node/bin/node", "node/LICENSE", "node_modules/playwright/package.json",
            "node_modules/playwright/LICENSE", "node_modules/playwright-core/package.json",
            "node_modules/playwright-core/LICENSE", "node_modules/playwright-core/browsers.json"}
ALLOWED_DIRS = {"node", "node/bin", "node_modules", "browsers"}
PACKAGE_ROOTS = ("node_modules/playwright", "node_modules/playwright-core")
HEADLESS_BINARY = re.compile(r"browsers/chromium_headless_shell-[0-9]+/chrome-headless-shell-linux64/chrome-headless-shell\Z")
METADATA = {p + "/package.json" for p in PACKAGE_ROOTS}


def permitted(name, directory):
    if directory and name in ALLOWED_DIRS:
        return True
    if not directory and name in ("node/bin/node", "node/LICENSE"):
        return True
    for package in PACKAGE_ROOTS:
        if name.startswith(package + "/"):
            relative = name[len(package) + 1:]
            if relative in {"README.md", "cli.js", "test.js", "test.mjs"} or relative.endswith(".ts"):
                return False
            if any(relative == part or relative.startswith(part + "/")
                   for part in ("bin", "types", "lib/tools/skills")):
                return False
    return (any(name == p and directory or name.startswith(p + "/") for p in PACKAGE_ROOTS)
            or name.startswith("browsers/chromium_headless_shell-"))


def inventory(root, commit, *, mapped_owner=None, mapped_group=None):
    """In mapped mode, reconstruct the original private receipt modes only
    after checking the actual read-only service-group projection."""
    mapped = mapped_owner is not None or mapped_group is not None
    require(not mapped or (type(mapped_owner) is int and mapped_owner >= 0
            and type(mapped_group) is int and mapped_group > 0),
            "Explicit renderer owner and non-root group required")
    if mapped:
        require(sys.platform == "linux" and hasattr(os, "listxattr"),
                "Mapped renderer verification requires Linux ACL inspection")

    def mapping(fd, info):
        if mapped:
            require(info.st_uid == mapped_owner and info.st_gid == mapped_group,
                    "Unexpected renderer owner or group")
            require(not any(name in ("system.posix_acl_access", "system.posix_acl_default")
                            for name in os.listxattr(fd)), "Unexpected renderer ACL")

    def receipt_mode(mode):
        return mode & 0o700 if mapped else mode

    require(COMMIT.fullmatch(commit), "Exact source commit required")
    root = Path(root)
    require(root.is_absolute() and root == root.resolve(), "Canonical renderer path required")
    entries, metadata, total = [], {}, 0
    count = 0

    def scan(fd, prefix, owner, depth):
        nonlocal total, count
        before = os.fstat(fd)
        require(depth <= 24 and stat.S_ISDIR(before.st_mode) and before.st_uid == owner
                and stat.S_IMODE(before.st_mode) in ((0o550,) if mapped else (0o500, 0o550, 0o555)),
                "Unsafe renderer directory")
        mapping(fd, before)
        names = os.listdir(fd)
        require(len(names) <= MAX_FILES, "Renderer directory bound")
        for name in sorted(names):
            count += 1
            rel = prefix + "/" + name if prefix else name
            require(count <= MAX_FILES and len(rel.encode()) <= 1024 and
                    name not in (".", "..") and not name.startswith(".") and
                    all(32 <= ord(ch) < 127 for ch in name) and "\\" not in name,
                    "Renderer entry bound or forbidden name")
            info = os.stat(name, dir_fd=fd, follow_symlinks=False)
            directory = stat.S_ISDIR(info.st_mode)
            require(permitted(rel, directory), "Unexpected renderer entry")
            if directory:
                child = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
                try:
                    current = os.fstat(child)
                    require((current.st_dev, current.st_ino) == (info.st_dev, info.st_ino),
                            "Renderer directory replaced")
                    entries.append({"path": rel, "mode": receipt_mode(stat.S_IMODE(current.st_mode)), "type": "directory"})
                    scan(child, rel, owner, depth + 1)
                finally:
                    os.close(child)
                continue
            require(stat.S_ISREG(info.st_mode), "Nonregular renderer entry")
            item = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
            with os.fdopen(item, "rb") as stream:
                start = os.fstat(stream.fileno())
                mode = stat.S_IMODE(start.st_mode)
                require((start.st_dev, start.st_ino) == (info.st_dev, info.st_ino)
                        and stat.S_ISREG(start.st_mode) and start.st_uid == owner and start.st_nlink == 1
                        and mode in ((0o440, 0o550) if mapped else (0o400, 0o440, 0o444, 0o500, 0o550, 0o555))
                        and 0 <= start.st_size <= 512 * MIB, "Unsafe renderer file")
                mapping(stream.fileno(), start)
                require(total + start.st_size <= MAX_BYTES, "Renderer size bound")
                if rel in METADATA:
                    require(0 < start.st_size <= MIB, "Renderer metadata bound")
                digest, size, captured = hashlib.sha256(), 0, bytearray()
                while chunk := stream.read(MIB):
                    size += len(chunk)
                    require(size <= start.st_size, "Renderer file grew")
                    digest.update(chunk)
                    if rel in METADATA:
                        captured.extend(chunk)
                end = os.fstat(stream.fileno())
                mapping(stream.fileno(), end)
                require(size == start.st_size and
                        (start.st_mtime_ns, start.st_ctime_ns, start.st_size) ==
                        (end.st_mtime_ns, end.st_ctime_ns, end.st_size), "Renderer file changed")
                if rel in METADATA:
                    metadata[rel] = json.loads(captured, object_pairs_hook=no_duplicates)
                total += size
                entries.append({"path": rel, "mode": receipt_mode(mode), "type": "file",
                                "bytes": size, "sha256": digest.hexdigest()})
        after = os.fstat(fd)
        mapping(fd, after)
        require(set(os.listdir(fd)) == set(names) and
                (before.st_mtime_ns, before.st_ctime_ns) == (after.st_mtime_ns, after.st_ctime_ns),
                "Renderer directory changed")

    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        info = os.fstat(fd)
        root_mode = receipt_mode(stat.S_IMODE(info.st_mode))
        scan(fd, "", info.st_uid, 0)
    finally:
        os.close(fd)
    files = {e["path"]: e for e in entries if e["type"] == "file"}
    headless = [p for p in files if HEADLESS_BINARY.fullmatch(p)]
    require(REQUIRED <= files.keys() and all(files[p]["bytes"] > 0 for p in REQUIRED)
            and files["node/bin/node"]["mode"] & 0o100
            and len(headless) == 1 and files[headless[0]]["mode"] & 0o100
            and files[headless[0]]["bytes"] > 0
            and not any(p.startswith(("browsers/chromium-", "browsers/ffmpeg-")) for p in files),
            "Incomplete or non-minimal headless renderer projection")
    for package in PACKAGE_ROOTS:
        data = metadata[package + "/package.json"]
        require(type(data) is dict and data.get("name") == PurePosixPath(package).name
                and data.get("version") == PLAYWRIGHT, "Wrong Playwright package metadata")
    return {"schema": SCHEMA, "sourceCommit": commit, "nodeVersionRequired": NODE,
            "playwrightVersionRequired": PLAYWRIGHT, "rootMode": root_mode,
            "syntheticOnly": True, "publicationAllowed": False,
            "files": sorted(entries, key=lambda e: e["path"])}


def manifest_bytes(root, commit, **mapping):
    data = (json.dumps(inventory(root, commit, **mapping), sort_keys=True, separators=(",", ":")) + "\n").encode()
    require(len(data) <= MAX_MANIFEST, "Renderer manifest size bound")
    return data


def verify(root, commit, receipt, expected_sha, **mapping):
    require(HEX.fullmatch(expected_sha), "Independent renderer manifest digest required")
    with os.fdopen(os.open(receipt, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and
                0 < info.st_size <= MAX_MANIFEST, "Unsafe renderer manifest")
        data = stream.read(MAX_MANIFEST + 1)
        require(len(data) == info.st_size and hashlib.sha256(data).hexdigest() == expected_sha,
                "Renderer manifest digest mismatch")
    require(manifest_bytes(root, commit, **mapping) == data, "Renderer tree differs from trusted manifest")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("inventory", "verify"))
    parser.add_argument("root", type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--manifest", type=Path)
    parser.add_argument("--sha256")
    parser.add_argument("--mapped-group", type=int, help="Trusted non-root service GID; verify root-owned mapped tree")
    args = parser.parse_args()
    if args.action == "inventory":
        require(args.manifest is None and args.sha256 is None and args.mapped_group is None,
                "Inventory writes only private evidence to stdout")
        print(manifest_bytes(args.root, args.commit).decode(), end="")
    else:
        require(args.manifest is not None and args.sha256 is not None, "Trusted manifest and digest required")
        mapping = {} if args.mapped_group is None else {"mapped_owner": 0, "mapped_group": args.mapped_group}
        verify(args.root, args.commit, args.manifest, args.sha256, **mapping)
        print("Renderer tree matches trusted inventory. No executable or host approval.")


if __name__ == "__main__":
    main()
