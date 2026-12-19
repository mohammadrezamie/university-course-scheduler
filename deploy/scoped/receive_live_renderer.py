#!/usr/bin/env python3
"""Receive a scope-bound GNU renderer.tar into an inactive immutable directory."""
import argparse
import grp
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import tarfile
import tempfile

if __name__ == "__main__":
    if not (sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode):
        sys.exit("Use an isolated operator interpreter with -I -S -B.")
    source = Path(__file__).resolve().parent
    for path in (source, *source.parents, source / "live_custody.py",
                 source / "receive_synthetic_candidate.py", source / "scoped_renderer_inventory.py",
                 source / "scoped_candidate_preflight.py"):
        info = path.lstat()
        if info.st_uid != 0 or info.st_mode & 0o022 or path.is_symlink():
            sys.exit("Unsafe receiver location.")
    sys.path.insert(0, str(source))

from live_custody import LiveCustody, identity, read_control
from receive_synthetic_candidate import (
    MIB, cleanup_stage, read_bounded_archive, read_exact, reject_posix_acls,
    rename_noreplace, require, require_root_owned_ancestors, unlink_verified_archive,
)
from scoped_renderer_inventory import MAX_BYTES, MAX_FILES, MAX_MANIFEST, manifest_bytes, permitted

RENDERERS = Path("/opt/vahedchi-live/renderers")
REQUEST = "receive-renderer-request.json"
SCHEMA = "vahedchi-live-renderer-receive-v1"
GROUP = "vahedchi-live-code"
DIRECTORY = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
LIMIT = MAX_BYTES + MAX_FILES * 4096


def member(stream):
    # Read individual blocks rather than letting an archive parser expand
    # attacker-controlled PAX, sparse or chained long-name records.
    long_name = None
    while True:
        block = read_exact(stream, 512)
        if block == bytes(512):
            require(long_name is None, "Incomplete long name")
            return None
        require(block[257:265] == tarfile.GNU_MAGIC and not any(block[265:]) and
                not any(block[157:257]) and block[156:157] in (b"0", b"5", b"L"),
                "Unexpected GNU header or special member")
        info = tarfile.TarInfo.frombuf(block, "ascii", "strict")
        require(info.uid == info.gid == info.mtime == 0, "Invalid archive ownership or time")
        if info.type == tarfile.GNUTYPE_LONGNAME:
            require(long_name is None and info.name == "././@LongLink" and
                    101 < info.size <= 1035, "Invalid long-name record")
            raw = read_exact(stream, info.size)
            require(raw.endswith(b"\0") and not any(read_exact(stream, -info.size % 512)),
                    "Malformed long-name payload")
            long_name = raw[:-1]
            continue
        name = long_name if long_name is not None else block[:100].rstrip(b"\0")
        require(block[:100] == name[:100].ljust(100, b"\0") and
                name.endswith(b"/") == info.isdir(), "Invalid GNU name")
        return name.decode("ascii").removesuffix("/"), info


def unpack(stream, stage):
    root = stage / "renderer"
    require(member_root := member(stream), "Empty renderer archive")
    name, info = member_root
    require(name == "renderer" and info.isdir() and info.mode == 0o500 and info.size == 0,
            "Unexpected renderer root")
    root.mkdir(mode=0o700)
    modes = {}
    total = 0
    while entry := member(stream):
        name, info = entry
        relative = name.removeprefix("renderer/")
        parts = relative.split("/")
        require(relative != name and 0 < len(relative) <= 1024 and len(parts) <= 25
                and all(part and not part.startswith(".") and len(part) <= 255 for part in parts)
                and "\\" not in relative and all(32 <= ord(ch) < 127 for ch in relative)
                and permitted(relative, info.isdir()) and relative not in modes and len(modes) < MAX_FILES,
                "Invalid renderer path")
        path = root / relative
        modes[relative] = info.mode
        if info.isdir():
            require(info.mode == 0o500 and info.size == 0, "Invalid renderer directory")
            path.mkdir(mode=0o700)
            continue
        require(info.mode in (0o400, 0o500) and 0 <= info.size <= 512 * MIB
                and total + info.size <= MAX_BYTES, "Invalid renderer file")
        total += info.size
        with path.open("xb") as output:
            remaining = info.size
            while remaining:
                data = read_exact(stream, min(MIB, remaining))
                output.write(data)
                remaining -= len(data)
            require(not any(read_exact(stream, -info.size % 512)), "Nonzero renderer member padding")
            output.flush()
            os.fsync(output.fileno())
    require(read_exact(stream, 512) == bytes(512), "Missing renderer end marker")
    tail = stream.read(10241)
    require(len(tail) < 10240 and len(tail) % 512 == 0 and not any(tail),
            "Unexpected trailing bytes")
    return modes, total


def map_tree(root, modes, gid):
    for name in sorted([*modes, ""], key=lambda part: len(part), reverse=True):
        path = root / name
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            reject_posix_acls(fd)
            os.fchown(fd, 0, gid)
            os.fchmod(fd, 0o550 if modes.get(name, 0o500) == 0o500 else 0o440)
            os.fsync(fd)
        finally:
            os.close(fd)


def receive(archive):
    require(os.geteuid() == 0 and "VAHEDCHI_SYNTHETIC_ONLY" not in os.environ,
            "Requires authorized root operator custody")
    custody = LiveCustody(REQUEST, SCHEMA)
    scope = custody.scope
    version = scope["rendererArchiveSha256"]
    manifest = read_control("renderer-manifest.json", MAX_MANIFEST)
    require(custody.bundle_sha256 == version and
            hashlib.sha256(manifest[0]).hexdigest() == scope["rendererManifestSha256"],
            "Renderer identity mismatch")

    def check():
        require(read_control("renderer-manifest.json", MAX_MANIFEST) == manifest,
                "Renderer manifest changed")
        custody.check()

    gid = grp.getgrnam(GROUP).gr_gid
    require(gid > 0 and RENDERERS.resolve(strict=True) == RENDERERS, "Invalid renderer root")
    require_root_owned_ancestors(RENDERERS)
    parent = os.open(RENDERERS, DIRECTORY)
    try:
        info = os.fstat(parent)
        require(info.st_gid == gid and stat.S_IMODE(info.st_mode) == 0o750 and
                not os.path.lexists(RENDERERS / version), "Unsafe root or existing version")
        reject_posix_acls(parent)
        stream, original = read_bounded_archive(archive, version, LIMIT)
        with stream:
            reject_posix_acls(stream.fileno())
            check()
            stage = Path(tempfile.mkdtemp(prefix=".incoming-", dir=RENDERERS))
            try:
                modes, total = unpack(stream, stage)
                root = stage / "renderer"
                map_tree(root, modes, gid)
                actual = manifest_bytes(root, scope["commit"], mapped_owner=0, mapped_group=gid)
                require(actual == manifest[0], "Mapped renderer differs from trusted inventory")
                stage_fd = os.open(stage, DIRECTORY)
                try:
                    require(identity(os.fstat(stream.fileno())) == identity(original)
                            == identity(Path(archive).lstat()), "Archive changed")
                    require_root_owned_ancestors(RENDERERS)
                    require(RENDERERS.resolve(strict=True) == RENDERERS
                            and os.path.samestat(info, RENDERERS.lstat())
                            and stat.S_IMODE(os.fstat(parent).st_mode) == 0o750
                            and os.fstat(parent).st_gid == gid, "Version root changed")
                    reject_posix_acls(parent)
                    check()
                    rename_noreplace(stage_fd, "renderer", parent, version)
                    os.fsync(stage_fd)
                    os.fsync(parent)
                finally:
                    os.close(stage_fd)
            finally:
                cleanup_stage(stage)
                os.fsync(parent)
        check()
        unlink_verified_archive(archive, original)
        check()
        return dict(schema="vahedchi-live-inactive-renderer-v1", commit=scope["commit"],
                    rendererArchiveSha256=version, rendererManifestSha256=scope["rendererManifestSha256"],
                    entryCount=len(modes), totalBytes=total, activated=False,
                    officialPublication=False, incomingBundleRemoved=True)
    finally:
        os.close(parent)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    try:
        print(json.dumps(receive(parser.parse_args().archive), sort_keys=True, separators=(",", ":")))
    except (ValueError, KeyError, OSError, EOFError, tarfile.TarError, RecursionError):
        parser.exit(1, "Live renderer receipt refused. Reconcile inactive paths before retrying.\n")
