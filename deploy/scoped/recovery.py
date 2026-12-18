"""Offline synthetic envelope transfer and rollback rehearsal. Never switches a live store."""
import argparse
import hashlib
import os
from pathlib import Path
import stat
import subprocess
import tempfile


def require(ok):
    if not ok:
        raise ValueError("Unsafe recovery input")


def private(path):
    info = path.lstat()
    require(path.is_absolute() and path.resolve(strict=True) == path and stat.S_ISDIR(info.st_mode)
            and info.st_uid == os.geteuid() and stat.S_IMODE(info.st_mode) == 0o700)


def envelope(path):
    private(path.parent)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.geteuid()
                and stat.S_IMODE(info.st_mode) == 0o600 and 0 < info.st_size <= 64 * 1024**2)
        data = stream.read(info.st_size + 1)
        require(len(data) == info.st_size)
        return data


def sync(directory):
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def publish(target, data):
    private(target.parent)
    fd, pending = tempfile.mkstemp(dir=target.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        require(envelope(Path(pending)) == data)
        os.link(pending, target)
    finally:
        os.unlink(pending)
        sync(target.parent)
    require(envelope(target) == data)


def backup_destinations(archive, remote):
    """Refuse occupied outputs before invoking the offline backup writer."""
    receipt = archive.with_name(archive.name + ".sha256")
    require(all(not os.path.lexists(path) for path in (archive, remote, receipt)))
    return receipt


def recover(args):
    require(os.geteuid() != 0 and args.binary.is_absolute() and args.binary.resolve() == args.binary)
    with args.binary.open("rb") as executable:
        info = os.fstat(executable.fileno())
        require(stat.S_ISREG(info.st_mode) and not info.st_mode & 0o022 and
                hashlib.file_digest(executable, "sha256").hexdigest() == args.binary_sha256)
        def run(path, *command):
            env = dict(VAHEDCHI_SYNTHETIC_ONLY="1", VAHEDCHI_KEY_PATH=str(args.key),
                       VAHEDCHI_BACKUP_PATH=str(path), VAHEDCHI_DATA_DIR=str(args.store))
            subprocess.run([f"/proc/self/fd/{executable.fileno()}", *command], pass_fds=(executable.fileno(),),
                           env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=300, check=True)

        parents = [args.key.parent, args.archive.parent, args.remote.parent, args.store.parent]
        for parent in parents:
            private(parent)
            require(all(other == parent or parent not in other.parents for other in parents))
        require(len(set(parents)) == len(parents))
        require(args.remote.parent.stat().st_dev != args.archive.parent.stat().st_dev)
        if args.action == "backup":
            receipt = backup_destinations(args.archive, args.remote)
            run(args.archive, "backup")
            data = envelope(args.archive)
            # Authenticate exactly the bytes to be transferred, before copying off host.
            with tempfile.TemporaryDirectory(dir=args.archive.parent) as temp:
                snapshot = Path(temp) / "snapshot"
                publish(snapshot, data)
                run(snapshot, "verify-backup")
            publish(args.remote, data)
            run(args.remote, "verify-backup")
        else:
            require(not os.path.lexists(args.store))
            data = envelope(args.remote)
            require(hashlib.sha256(data).hexdigest() == args.envelope_sha256)
            with tempfile.TemporaryDirectory(dir=args.archive.parent) as temp:
                snapshot = Path(temp) / "restore"
                publish(snapshot, data)
                run(snapshot, "verify-backup")
                run(snapshot, "restore")
        checksum = hashlib.sha256(data).hexdigest()
        if args.action == "backup":
            publish(receipt, (checksum + "\n").encode("ascii"))
        print(checksum)


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["backup", "restore"])
    for name in ("binary", "key", "store", "archive", "remote"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--binary-sha256", required=True)
    parser.add_argument("--envelope-sha256")
    try:
        recover(parser.parse_args())
    except (OSError, ValueError, subprocess.SubprocessError):
        parser.exit(1, "Recovery refused. Preserve evidence and inspect private paths before retrying.\n")
