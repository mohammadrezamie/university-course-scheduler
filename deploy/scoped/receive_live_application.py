#!/usr/bin/env python3
"""Receive a permitted inactive live version. No service, pointer or store changes."""
import argparse
import grp
import gzip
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
    # Only the independently reviewed receiver directory may provide helper modules.
    source = Path(__file__).resolve().parent
    for path in (source, *source.parents, source / "live_custody.py",
                 source / "receive_synthetic_candidate.py"):
        info = path.lstat()
        if info.st_uid != 0 or info.st_mode & 0o022 or path.is_symlink():
            sys.exit("Unsafe receiver location.")
    sys.path.insert(0, str(source))

from live_custody import LiveCustody, identity
from receive_synthetic_candidate import (
    BIN, ROOT, cleanup_stage, make_immutable, map_and_verify_tree, read_private_archive,
    reject_posix_acls, rename_noreplace, require, require_root_owned_ancestors,
    unlink_verified_archive, verify_archive_stream,
)

RELEASES = Path("/opt/vahedchi-live/releases")
GROUP = "vahedchi-live-code"
REQUEST = "receive-request.json"
SCHEMA = "vahedchi-live-application-receive-v1"
DIRECTORY = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY


def receive(archive):
    require(os.geteuid() == 0 and "VAHEDCHI_SYNTHETIC_ONLY" not in os.environ,
            "Requires authorized root operator custody")
    custody = LiveCustody(REQUEST, SCHEMA)
    scope = custody.scope
    commit = scope["commit"]
    receipt = scope["runtimeManifestSha256"]
    gid = grp.getgrnam(GROUP).gr_gid
    require(gid > 0 and RELEASES.resolve(strict=True) == RELEASES, "Unsafe release root")
    require_root_owned_ancestors(RELEASES)
    parent = os.open(RELEASES, DIRECTORY)
    try:
        info = os.fstat(parent)
        require(info.st_gid == gid and stat.S_IMODE(info.st_mode) == 0o750,
                "Release root requires read-only code group")
        reject_posix_acls(parent)
        require(not os.path.lexists(RELEASES / commit), "Version already exists")
        stream, original = read_private_archive(archive, custody.bundle_sha256)
        with stream:
            reject_posix_acls(stream.fileno())
            stage = Path(tempfile.mkdtemp(prefix=".incoming-", dir=RELEASES))
            try:
                with gzip.GzipFile(fileobj=stream, mode="rb") as compressed:
                    _, files, total = verify_archive_stream(
                        compressed, stage, receipt, commit, scope["archiveSha256"])
                require(files[BIN]["sha256"] == scope["runtimeBinarySha256"],
                        "Executable differs from approved scope")
                make_immutable(stage / ROOT, files, gid)
                map_and_verify_tree(stage / ROOT, files, receipt, gid)
                stage_fd = os.open(stage, DIRECTORY)
                try:
                    require(identity(os.fstat(stream.fileno())) == identity(original)
                            == identity(Path(archive).lstat()), "Archive changed")
                    require_root_owned_ancestors(RELEASES)
                    require(RELEASES.resolve(strict=True) == RELEASES
                            and os.path.samestat(info, RELEASES.lstat())
                            and stat.S_IMODE(os.fstat(parent).st_mode) == 0o750
                            and os.fstat(parent).st_gid == gid, "Version root changed")
                    reject_posix_acls(parent)
                    custody.check()
                    rename_noreplace(stage_fd, ROOT, parent, commit)
                    os.fsync(stage_fd)
                    os.fsync(parent)
                finally:
                    os.close(stage_fd)
            finally:
                cleanup_stage(stage)
                os.fsync(parent)
        # Any late failure leaves an inactive version for operator reconciliation.
        custody.check()
        unlink_verified_archive(archive, original)
        custody.check()
        return dict(schema="vahedchi-live-inactive-version-v1", commit=commit,
                    bundleSha256=custody.bundle_sha256, runtimeReceiptSha256=receipt,
                    fileCount=len(files), totalBytes=total, activated=False,
                    officialPublication=False, incomingBundleRemoved=True)
    finally:
        os.close(parent)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    try:
        print(json.dumps(receive(parser.parse_args().archive), sort_keys=True, separators=(",", ":")))
    except (ValueError, KeyError, OSError, EOFError, tarfile.TarError, RecursionError):
        parser.exit(1, "Live application receipt refused. Reconcile inactive paths before retrying.\n")
