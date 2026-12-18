#!/usr/bin/env python3
"""Build a deterministic, runtime-only transfer bundle from a verified private projection."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import stat
import tarfile
import tempfile

from scoped_candidate_preflight import BIN, ROOT, RUNTIME_FILES, RUNTIME_RECEIPT, verify_runtime

MIB = 1024 * 1024
MAX_BUNDLE_BYTES = 160 * MIB


def require(condition, message):
    if not condition:
        raise ValueError(message)


class HashingReader:
    def __init__(self, stream):
        self.stream = stream
        self.hash = hashlib.sha256()
        self.size = 0

    def read(self, size=-1):
        chunk = self.stream.read(size)
        self.hash.update(chunk)
        self.size += len(chunk)
        return chunk


def private_source_file(path, expected_mode, limit):
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    stream = os.fdopen(descriptor, "rb")
    try:
        info = os.fstat(descriptor)
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and
                info.st_uid == os.geteuid() and stat.S_IMODE(info.st_mode) == expected_mode and
                0 < info.st_size <= limit, "Unsafe runtime source file")
        return stream, info
    except BaseException:
        stream.close()
        raise


def tar_info(name, *, directory=False, size=0, mode=0o500):
    require(len(name.encode("utf-8")) <= 100, "Runtime path exceeds USTAR name bound")
    info = tarfile.TarInfo(name + ("/" if directory else ""))
    info.type = tarfile.DIRTYPE if directory else tarfile.REGTYPE
    info.size = 0 if directory else size
    info.mode = mode
    info.uid = info.gid = info.mtime = 0
    info.uname = info.gname = ""
    return info


def pack_runtime_bundle(root, commit, source_archive_sha256, receipt_sha256, destination):
    require(isinstance(commit, str) and len(commit) == 40 and all(c in "0123456789abcdef" for c in commit),
            "Invalid exact source commit")
    for value in (source_archive_sha256, receipt_sha256):
        require(isinstance(value, str) and len(value) == 64 and
                all(c in "0123456789abcdef" for c in value), "Invalid trusted SHA-256")

    root = Path(root)
    require(root.is_absolute() and root == root.resolve(strict=True), "Canonical runtime root required")
    # The full receipt-bound allowlist is checked before and after packaging.
    count = verify_runtime(root, receipt_sha256, source_archive_sha256, commit)
    destination = Path(destination)
    require(destination.is_absolute() and destination == destination.resolve(), "Canonical bundle destination required")
    parent = destination.parent
    parent_info = parent.stat()
    require(stat.S_ISDIR(parent_info.st_mode) and parent_info.st_uid == os.geteuid() and
            stat.S_IMODE(parent_info.st_mode) == 0o700, "Bundle parent must be private and operator-owned")
    require(not os.path.lexists(destination), "Bundle destination already exists")

    receipt_stream, receipt_stat = private_source_file(root / RUNTIME_RECEIPT, 0o400, 128 * 1024)
    try:
        receipt_bytes = receipt_stream.read(128 * 1024 + 1)
        receipt_after = os.fstat(receipt_stream.fileno())
    finally:
        receipt_stream.close()
    require(len(receipt_bytes) == receipt_stat.st_size and
            (receipt_stat.st_ino, receipt_stat.st_size, receipt_stat.st_mtime_ns, receipt_stat.st_ctime_ns) ==
            (receipt_after.st_ino, receipt_after.st_size, receipt_after.st_mtime_ns, receipt_after.st_ctime_ns) and
            hashlib.sha256(receipt_bytes).hexdigest() == receipt_sha256,
            "Runtime receipt changed during bundle preparation")
    receipt = json.loads(receipt_bytes)
    expected_files = {item["path"]: item for item in receipt["files"]}
    require(set(expected_files) == set(RUNTIME_FILES), "Runtime receipt allowlist mismatch")

    directories = {str(d) for name in RUNTIME_FILES | {RUNTIME_RECEIPT}
                   for d in PurePosixPath(ROOT + "/" + name).parents if str(d) != "."}
    directory_order = sorted(directories, key=lambda value: (value.count("/"), value))

    with tempfile.TemporaryDirectory(prefix=".runtime-bundle-", dir=parent) as temporary:
        temporary = Path(temporary)
        pending = temporary / "bundle.tar.gz"
        descriptor = os.open(pending, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
        with os.fdopen(descriptor, "wb") as raw:
            with gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0, compresslevel=9) as compressed:
                with tarfile.open(fileobj=compressed, mode="w|", format=tarfile.USTAR_FORMAT) as archive:
                    archive.addfile(tar_info(ROOT, directory=True))
                    archive.addfile(tar_info(ROOT + "/" + RUNTIME_RECEIPT,
                                             size=len(receipt_bytes), mode=0o400), io.BytesIO(receipt_bytes))
                    for directory in directory_order:
                        if directory == ROOT:
                            continue
                        archive.addfile(tar_info(directory, directory=True))
                    for name in sorted(RUNTIME_FILES):
                        source = root / name
                        expected = expected_files[name]
                        mode = 0o500 if name == BIN else 0o400
                        limit = 512 * MIB if name == BIN else 8 * MIB
                        require(expected["mode"] == mode, "Unexpected runtime file mode in receipt")
                        stream, before = private_source_file(source, mode, limit)
                        try:
                            require(before.st_size == expected["bytes"], "Runtime source size differs from receipt")
                            reader = HashingReader(stream)
                            archive.addfile(tar_info(ROOT + "/" + name, size=before.st_size, mode=mode), reader)
                            after = os.fstat(stream.fileno())
                            require(reader.size == before.st_size and reader.hash.hexdigest() == expected["sha256"] and
                                    (before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
                                    (after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns),
                                    "Runtime source changed or differs from receipt while bundling")
                        finally:
                            stream.close()
            raw.flush()
            os.fsync(raw.fileno())

        with pending.open("rb") as stream:
            bundle_size = os.fstat(stream.fileno()).st_size
            require(0 < bundle_size <= MAX_BUNDLE_BYTES, "Compressed runtime bundle exceeds limit")
            digest = hashlib.sha256()
            while chunk := stream.read(MIB):
                digest.update(chunk)
            bundle_sha256 = digest.hexdigest()
        # Re-read the complete source tree after packaging; no write or mode change is performed.
        require(verify_runtime(root, receipt_sha256, source_archive_sha256, commit) == count,
                "Runtime projection changed after packaging")
        os.link(pending, destination)
        parent_fd = os.open(parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        try:
            os.fsync(parent_fd)
        finally:
            os.close(parent_fd)
    return bundle_sha256


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Previously verified private runtime projection")
    parser.add_argument("--commit", required=True)
    parser.add_argument("--source-archive-sha256", required=True)
    parser.add_argument("--receipt-sha256", required=True)
    parser.add_argument("--destination", type=Path, required=True)
    args = parser.parse_args()
    try:
        print(pack_runtime_bundle(args.root, args.commit, args.source_archive_sha256,
                                  args.receipt_sha256, args.destination))
    except (ValueError, OSError, EOFError) as error:
        parser.exit(1, "Runtime bundle refused: " + str(error) + "\n")


if __name__ == "__main__":
    main()