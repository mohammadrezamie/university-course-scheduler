#!/usr/bin/env python3
"""Receive one verified synthetic runtime candidate into an inactive immutable root.

This file is designed to be streamed to `python3 -` over an authenticated operator
channel. It has no project imports and never changes a current symlink or service.
"""
import argparse
import ctypes
import gzip
import grp
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tarfile
import tempfile

ROOT = "vahedchi-scoped-candidate"
RECEIPT = "runtime-receipt.json"
BIN = "bin/vahedchi-laravel-storage-research"
MIB = 1024 * 1024
MAX_BUNDLE = 160 * MIB
MAX_RECEIPT = 128 * 1024
MAX_BINARY = 512 * MIB
MAX_FILE = 8 * MIB
MAX_TOTAL = 600 * MIB
EXPECTED_RUNTIME_FILES = frozenset({
    BIN, "LICENSE", "licenses/DarsChin-MIT.txt", "licenses/rust-notices.txt",
    "assets/fonts/estedad/OFL.txt", "assets/fonts/estedad/Estedad-variable.woff2",
    *( "assets/branding/" + name for name in (
        "vahedchi-icon.svg", "aidarc.webp", "azad-university.webp",
        "science-research-branch.webp", "takin.webp", "takinpro.webp", "takintech.webp")),
    *( "research/laravel-rust-storage/browser/" + name for name in (
        "client.js", "ui.js", "index.html", "style.css")),
    *( "research/laravel-rust-storage/typed-ui/dist/" + name for name in (
        "typed-views.js", "typed-views.css")),
    "research/laravel-rust-storage/typed-ui/typed-runtime-notices.txt",
    *( "src/" + name for name in (
        "scoped-export-http.cjs", "scoped-student-png.cjs", "scoped-export-bridge.js",
        "scoped-print-workbook.js", "education-report.js", "export-files.js", "registration-rounds.js")),
    "deploy/scoped/export-rehearsal.cjs", "deploy/scoped/check-health.cjs",
})
EXPECTED_RUNTIME_FILE_COUNT = len(EXPECTED_RUNTIME_FILES)
HEX = re.compile(r"^[a-f0-9]{64}$")
COMMIT = re.compile(r"^[a-f0-9]{40}$")
COMPONENT = re.compile(r"^[A-Za-z0-9._-]+$")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_exact(stream, size):
    data = stream.read(size)
    require(len(data) == size, "Truncated runtime bundle")
    return data


def no_duplicates(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "Duplicate JSON key")
        result[key] = value
    return result


def safe_relative_path(value):
    require(isinstance(value, str) and 0 < len(value) <= 240 and value.isascii(),
            "Invalid runtime path")
    require("\\" not in value and not value.startswith("/") and not value.endswith("/"),
            "Non-canonical runtime path")
    parts = value.split("/")
    require(all(part not in ("", ".", "..") and COMPONENT.fullmatch(part) for part in parts),
            "Unsafe runtime path component")
    require(str(PurePosixPath(value)) == value, "Non-canonical runtime path")
    return value


def require_root_owned_ancestors(path):
    current = Path(path)
    while True:
        info = current.stat()
        require(info.st_uid == 0 and not (info.st_mode & 0o022),
                "Every path ancestor must be root-owned and not writable by group/others")
        if current == current.parent:
            break
        current = current.parent


def read_private_archive(path, expected_sha):
    return read_bounded_archive(path, expected_sha, MAX_BUNDLE)


def read_bounded_archive(path, expected_sha, limit):
    require(isinstance(expected_sha, str) and HEX.fullmatch(expected_sha),
            "Trusted bundle SHA-256 required")
    path = Path(path)
    require(path.is_absolute() and path == path.resolve(strict=True),
            "Canonical incoming archive required")
    require_root_owned_ancestors(path.parent)
    parent = path.parent.stat()
    require(stat.S_ISDIR(parent.st_mode) and parent.st_uid == 0 and parent.st_gid == 0 and
            stat.S_IMODE(parent.st_mode) == 0o700,
            "Incoming directory must be root:root mode 0700")
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    stream = os.fdopen(descriptor, "rb")
    try:
        before = os.fstat(descriptor)
        require(stat.S_ISREG(before.st_mode) and before.st_uid == 0 and before.st_gid == 0 and
                before.st_nlink == 1 and stat.S_IMODE(before.st_mode) == 0o600 and
                0 < before.st_size <= limit,
                "Unsafe incoming bundle file")
        digest = hashlib.sha256()
        size = 0
        while chunk := stream.read(MIB):
            size += len(chunk)
            require(size <= limit, "Incoming bundle exceeds size limit")
            digest.update(chunk)
        after = os.fstat(descriptor)
        require(size == before.st_size and digest.hexdigest() == expected_sha and
                (before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
                (after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns),
                "Incoming bundle changed or SHA-256 mismatch")
        stream.seek(0)
        return stream, before
    except BaseException:
        stream.close()
        raise


def validate_receipt(raw, expected_sha, commit, source_archive_sha):
    require(0 < len(raw) <= MAX_RECEIPT and hashlib.sha256(raw).hexdigest() == expected_sha,
            "Runtime receipt digest mismatch")
    receipt = json.loads(raw, object_pairs_hook=no_duplicates)
    require(type(receipt) is dict and set(receipt) == {
        "schema", "testedCommit", "sourceArchiveSha256", "syntheticOnly", "publicationAllowed", "files"},
        "Invalid runtime receipt fields")
    require(json.dumps(receipt, sort_keys=True, separators=(",", ":")).encode() == raw,
            "Runtime receipt must use canonical JSON encoding")
    require(receipt["schema"] == "vahedchi-runtime-projection-v1" and
            receipt["testedCommit"] == commit and receipt["sourceArchiveSha256"] == source_archive_sha and
            receipt["syntheticOnly"] is True and receipt["publicationAllowed"] is False,
            "Runtime receipt identity or publication boundary mismatch")
    files = receipt["files"]
    require(type(files) is list and len(files) == EXPECTED_RUNTIME_FILE_COUNT,
            "Unexpected runtime file count")
    by_path = {}
    total = 0
    for item in files:
        require(type(item) is dict and set(item) == {"path", "bytes", "sha256", "mode"},
                "Invalid runtime file receipt")
        name = safe_relative_path(item["path"])
        require(name != RECEIPT and name not in by_path, "Duplicate or reserved runtime path")
        mode = 0o500 if name == BIN else 0o400
        limit = MAX_BINARY if name == BIN else MAX_FILE
        require(type(item["bytes"]) is int and 0 < item["bytes"] <= limit and item["mode"] == mode,
                "Invalid runtime file size or mode")
        require(isinstance(item["sha256"], str) and HEX.fullmatch(item["sha256"]),
                "Invalid runtime file digest")
        total += item["bytes"]
        require(total <= MAX_TOTAL, "Runtime projection exceeds total byte limit")
        by_path[name] = item
    require(list(by_path) == sorted(by_path), "Runtime receipt file list must be sorted")
    require(set(by_path) == EXPECTED_RUNTIME_FILES, "Runtime receipt path allowlist mismatch")
    require(BIN in by_path, "Exact runtime executable is missing")
    return receipt, by_path, total


def header(stream):
    block = read_exact(stream, 512)
    if block == bytes(512):
        return None
    require(block[257:263] in (b"ustar\0", b"ustar "),
            "Only USTAR headers are accepted")
    require(block[345:500] == bytes(155) and block[329:345] == bytes(16) and
            block[500:512] == bytes(12) and block[263:265] == b"00",
            "Non-canonical USTAR metadata is not permitted")
    require(block[156:157] in (b"0", b"\0", b"5"),
            "Links and special archive entries are refused")
    info = tarfile.TarInfo.frombuf(block, "utf-8", "strict")
    require(info.uid == 0 and info.gid == 0 and info.mtime == 0 and
            info.uname == "" and info.gname == "" and info.linkname == "",
            "Unexpected tar ownership or metadata")
    return info


def write_member(stream, destination, size, limit, expected_sha=None, *, capture=False):
    require(0 < size <= limit, "Invalid archive member size")
    descriptor = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    digest = hashlib.sha256()
    captured = bytearray() if capture else None
    total = 0
    try:
        with os.fdopen(descriptor, "wb") as output:
            while total < size:
                chunk = read_exact(stream, min(MIB, size - total))
                total += len(chunk)
                digest.update(chunk)
                output.write(chunk)
                if captured is not None:
                    captured.extend(chunk)
            require(not any(read_exact(stream, (-size) % 512)),
                    "Nonzero tar member padding")
            require(expected_sha is None or digest.hexdigest() == expected_sha,
                    "Runtime member SHA-256 mismatch")
            output.flush()
            os.fsync(output.fileno())
    except BaseException:
        try:
            os.unlink(destination)
        except OSError:
            pass
        raise
    return bytes(captured) if captured is not None else digest.hexdigest()


def verify_archive_stream(stream, stage_root, receipt_sha, commit, source_archive_sha):
    # The first member is the single runtime root directory.
    first = header(stream)
    require(first is not None and first.name == ROOT and first.isdir() and
            first.size == 0 and first.mode == 0o500,
            "Runtime root directory must be first")
    root = stage_root / ROOT
    os.mkdir(root, 0o700)

    # The independently hashed receipt is second so later paths derive from trusted data.
    receipt_header = header(stream)
    require(receipt_header is not None and receipt_header.name == ROOT + "/" + RECEIPT and
            receipt_header.isfile() and receipt_header.mode == 0o400,
            "Trusted runtime receipt must be the second archive member")
    receipt_raw = write_member(stream, root / RECEIPT, receipt_header.size, MAX_RECEIPT, capture=True)
    receipt, by_path, total = validate_receipt(receipt_raw, receipt_sha, commit, source_archive_sha)

    expected_directories = {str(d) for name in set(by_path) | {RECEIPT}
                            for d in PurePosixPath(ROOT + "/" + name).parents if str(d) != "."}
    directory_order = [name for name in sorted(expected_directories, key=lambda x: (x.count("/"), x))
                       if name != ROOT]
    for name in directory_order:
        info = header(stream)
        require(info is not None and info.isdir() and info.name == name and
                info.size == 0 and info.mode == 0o500,
                "Unexpected or out-of-order runtime directory")
        os.mkdir(stage_root / name, 0o700)

    for name in sorted(by_path):
        item = by_path[name]
        info = header(stream)
        require(info is not None and info.isfile() and info.name == ROOT + "/" + name and
                info.size == item["bytes"] and info.mode == item["mode"],
                "Unexpected or out-of-order runtime file")
        write_member(stream, stage_root / info.name, info.size,
                     MAX_BINARY if name == BIN else MAX_FILE, item["sha256"])
        if name == BIN:
            with (stage_root / info.name).open("rb") as binary:
                prefix = binary.read(20)
            require(len(prefix) == 20 and prefix[:6] == b"\x7fELF\x02\x01" and
                    prefix[18:20] == b"\x3e\x00",
                    "Runtime executable is not x86-64 ELF")

    # Exactly two zero blocks and bounded zero padding; reading to gzip EOF validates its CRC.
    require(read_exact(stream, 512) == bytes(512) and read_exact(stream, 512) == bytes(512),
            "Missing canonical tar end marker")
    tail = stream.read(65537)
    require(len(tail) <= 65536 and not any(tail), "Unexpected tar trailing data")
    return receipt, by_path, total


def reject_posix_acls(fd):
    require(hasattr(os, "listxattr"), "Linux extended-attribute inspection required")
    names = os.listxattr(fd)
    require("system.posix_acl_access" not in names and "system.posix_acl_default" not in names,
            "POSIX ACLs are not permitted in runtime candidate trees")


def map_and_verify_tree(root, by_path, receipt_sha, runtime_gid):
    directories = {str(d) for name in set(by_path) | {RECEIPT}
                   for d in PurePosixPath(name).parents if str(d) != "."}
    allowed = set(by_path) | {RECEIPT}

    def inspect(fd, prefix):
        initial = os.fstat(fd)
        require(stat.S_ISDIR(initial.st_mode) and initial.st_uid == 0 and initial.st_gid == runtime_gid and
                stat.S_IMODE(initial.st_mode) == 0o550,
                "Unexpected mapped runtime directory owner or mode")
        reject_posix_acls(fd)
        expected = {PurePosixPath(name).name for name in allowed | directories
                    if str(PurePosixPath(name).parent) == (prefix or ".")}
        require(set(os.listdir(fd)) == expected, "Unexpected or missing mapped runtime entry")
        for name in sorted(expected):
            relative = prefix + "/" + name if prefix else name
            if relative in directories:
                child = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
                try:
                    inspect(child, relative)
                finally:
                    os.close(child)
                continue
            item = None if relative == RECEIPT else by_path[relative]
            expected_sha = receipt_sha if item is None else item["sha256"]
            expected_size = os.stat(root / relative, follow_symlinks=False).st_size if item is None else item["bytes"]
            expected_mode = 0o440 if item is None or item["mode"] == 0o400 else 0o550
            file_fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
            try:
                before = os.fstat(file_fd)
                require(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == 0 and
                        before.st_gid == runtime_gid and stat.S_IMODE(before.st_mode) == expected_mode and
                        before.st_size == expected_size,
                        "Unexpected mapped runtime file owner or mode")
                reject_posix_acls(file_fd)
                digest, size = hashlib.sha256(), 0
                while chunk := os.read(file_fd, MIB):
                    size += len(chunk)
                    require(size <= expected_size, "Mapped runtime file grew during verification")
                    digest.update(chunk)
                after = os.fstat(file_fd)
                require(size == expected_size and digest.hexdigest() == expected_sha and
                        (before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
                        (after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns),
                        "Mapped runtime file digest or identity mismatch")
            finally:
                os.close(file_fd)
        final = os.fstat(fd)
        require(set(os.listdir(fd)) == expected and
                (initial.st_mtime_ns, initial.st_ctime_ns) == (final.st_mtime_ns, final.st_ctime_ns),
                "Mapped runtime directory changed")

    root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        inspect(root_fd, "")
    finally:
        os.close(root_fd)


def make_immutable(root, by_path, runtime_gid):
    for name, item in by_path.items():
        path = root / name
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            os.fchown(fd, 0, runtime_gid)
            os.fchmod(fd, 0o550 if item["mode"] == 0o500 else 0o440)
            reject_posix_acls(fd)
            os.fsync(fd)
        finally:
            os.close(fd)
    receipt_fd = os.open(root / RECEIPT, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        os.fchown(receipt_fd, 0, runtime_gid)
        os.fchmod(receipt_fd, 0o440)
        reject_posix_acls(receipt_fd)
        os.fsync(receipt_fd)
    finally:
        os.close(receipt_fd)
    directories = {str(d) for name in set(by_path) | {RECEIPT}
                   for d in PurePosixPath(ROOT + "/" + name).parents if str(d) != "."}
    for name in sorted(directories, key=lambda x: (-x.count("/"), x)):
        path = root.parent / name
        fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            os.fchown(fd, 0, runtime_gid)
            os.fchmod(fd, 0o550)
            reject_posix_acls(fd)
            os.fsync(fd)
        finally:
            os.close(fd)


def unlink_verified_archive(path, initial):
    path = Path(path)
    parent_fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        descriptor = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent_fd)
        try:
            current = os.fstat(descriptor)
            require(stat.S_ISREG(current.st_mode) and current.st_uid == 0 and current.st_gid == 0 and
                    current.st_nlink == 1 and stat.S_IMODE(current.st_mode) == 0o600 and
                    (current.st_dev, current.st_ino, current.st_size, current.st_mtime_ns, current.st_ctime_ns) ==
                    (initial.st_dev, initial.st_ino, initial.st_size, initial.st_mtime_ns, initial.st_ctime_ns),
                    "Incoming archive changed before post-stage cleanup")
        finally:
            os.close(descriptor)
        os.unlink(path.name, dir_fd=parent_fd)
        os.fsync(parent_fd)
    finally:
        os.close(parent_fd)


def rename_noreplace(source_fd, source_name, destination_fd, destination_name):
    libc = ctypes.CDLL(None, use_errno=True)
    function = getattr(libc, "renameat2", None)
    require(function is not None, "Atomic no-replace renameat2 is required")
    function.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
    function.restype = ctypes.c_int
    result = function(source_fd, os.fsencode(source_name), destination_fd,
                      os.fsencode(destination_name), 1)  # RENAME_NOREPLACE
    if result != 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


def cleanup_stage(stage):
    if not stage or not os.path.lexists(stage):
        return
    for current, dirs, files in os.walk(stage, topdown=False, followlinks=False):
        for name in files:
            path = Path(current) / name
            if not path.is_symlink():
                os.chmod(path, 0o600, follow_symlinks=False)
        for name in dirs:
            path = Path(current) / name
            if not path.is_symlink():
                os.chmod(path, 0o700, follow_symlinks=False)
        os.chmod(current, 0o700)
    shutil.rmtree(stage)


def receive_candidate(archive, bundle_sha256, commit, source_archive_sha256,
                      receipt_sha256, candidate_root, runtime_gid):
    require(os.geteuid() == 0,
            "Receiver must run as root through an explicitly authorized operator command")
    require(isinstance(commit, str) and COMMIT.fullmatch(commit) and
            isinstance(source_archive_sha256, str) and HEX.fullmatch(source_archive_sha256) and
            isinstance(receipt_sha256, str) and HEX.fullmatch(receipt_sha256),
            "Trusted commit, source archive and receipt identities required")
    require(type(runtime_gid) is int and runtime_gid > 0,
            "A separately reviewed non-root runtime GID is required")
    try:
        grp.getgrgid(runtime_gid)
    except KeyError as error:
        raise ValueError("The runtime GID is not present on this host") from error
    candidate_root = Path(candidate_root)
    require(candidate_root.is_absolute() and candidate_root.name == "vahedchi-scoped-candidates" and
            candidate_root == candidate_root.resolve(strict=True),
            "Dedicated canonical inactive candidate root required")
    require_root_owned_ancestors(candidate_root)
    parent_info = candidate_root.parent.stat()
    root_info = candidate_root.stat()
    require(stat.S_ISDIR(parent_info.st_mode) and parent_info.st_uid == 0 and parent_info.st_gid == 0 and
            not (parent_info.st_mode & 0o022),
            "Candidate root parent must be root:root and not writable by others")
    require(stat.S_ISDIR(root_info.st_mode) and root_info.st_uid == 0 and root_info.st_gid == 0 and
            stat.S_IMODE(root_info.st_mode) == 0o750 and not candidate_root.is_symlink(),
            "Candidate root must be root:root mode 0750")
    require(not os.path.lexists(candidate_root / "current"),
            "Inactive candidate root must never contain a current pointer")
    final = candidate_root / commit
    require(not os.path.lexists(final), "This commit is already staged; never overwrite a candidate")

    archive_path = Path(archive)
    stream, archive_stat = read_private_archive(archive_path, bundle_sha256)
    stage = None
    committed = False
    try:
        stage = Path(tempfile.mkdtemp(prefix=".incoming-", dir=candidate_root))
        with gzip.GzipFile(fileobj=stream, mode="rb") as compressed:
            receipt, by_path, total = verify_archive_stream(
                compressed, stage, receipt_sha256, commit, source_archive_sha256)
        stream.close()
        root = stage / ROOT
        make_immutable(root, by_path, runtime_gid)
        map_and_verify_tree(root, by_path, receipt_sha256, runtime_gid)

        stage_fd = os.open(stage, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        candidate_fd = os.open(candidate_root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            rename_noreplace(stage_fd, ROOT, candidate_fd, commit)
            os.fsync(candidate_fd)
            committed = True
        finally:
            os.close(stage_fd)
            os.close(candidate_fd)
        os.rmdir(stage)
        stage = None
        candidate_fd = os.open(candidate_root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            os.fsync(candidate_fd)
        finally:
            os.close(candidate_fd)
        unlink_verified_archive(archive_path, archive_stat)
        return {"schema": "vahedchi-synthetic-candidate-receipt-v1", "commit": commit,
                "bundleSha256": bundle_sha256, "sourceArchiveSha256": source_archive_sha256,
                "runtimeReceiptSha256": receipt_sha256, "fileCount": len(by_path),
                "totalBytes": total, "syntheticOnly": True, "publicationAllowed": False,
                "incomingBundleRemoved": True, "activated": False}
    finally:
        if not stream.closed:
            stream.close()
        if stage is not None and not committed:
            cleanup_stage(stage)
        elif stage is not None and committed:
            try:
                os.rmdir(stage)
            except OSError:
                pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--bundle-sha256", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--source-archive-sha256", required=True)
    parser.add_argument("--receipt-sha256", required=True)
    parser.add_argument("--candidate-root", type=Path, required=True)
    parser.add_argument("--runtime-gid", type=int, required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(receive_candidate(args.archive, args.bundle_sha256, args.commit,
            args.source_archive_sha256, args.receipt_sha256, args.candidate_root, args.runtime_gid),
            sort_keys=True, separators=(",", ":")))
    except (ValueError, OSError, EOFError, gzip.BadGzipFile, UnicodeError,
            json.JSONDecodeError, tarfile.TarError):
        parser.exit(1, "Synthetic candidate receiver refused; no activation was attempted.\n")


if __name__ == "__main__":
    main()