"""Optional real encrypted recovery test in disposable, cross-device local stores."""
import argparse
from contextlib import closing
import hashlib
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

RECOVERY = Path(__file__).resolve().parents[1] / "deploy/scoped/recovery.py"
UPGRADE = Path(__file__).resolve().parents[1] / "scripts/scoped_upgrade_reconcile.py"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def database_counts(path):
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
        require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], "SQLite integrity")
        names = db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        return {name: db.execute('SELECT count(*) FROM "' + name.replace('"', '""') + '"').fetchone()[0]
                for name, in names}


def exercise(binary, binary_sha256):
    require(os.geteuid() != 0, "Run as an unprivileged user in a disposable Linux environment")
    require(binary.is_absolute() and binary.resolve(strict=True) == binary, "Canonical binary path required")
    require(digest(binary) == binary_sha256, "Exact binary digest mismatch")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="vahedchi-recovery-") as temp, \
            tempfile.TemporaryDirectory(prefix="vahedchi-remote-", dir="/dev/shm") as remote_temp:
        root, remote_root = Path(temp).resolve(), Path(remote_temp).resolve()
        require(root.stat().st_dev != remote_root.stat().st_dev, "Distinct local filesystems required")
        for name in ("keys", "wrongkeys", "source", "restored", "bad", "local"):
            (root / name).mkdir(mode=0o700)
        key, wrong_key = root / "keys/key", root / "wrongkeys/key"
        source, restored, bad = root / "source/store", root / "restored/store", root / "bad/store"
        local, remote = root / "local/envelope", remote_root / "envelope"
        receipt = local.with_name(local.name + ".sha256")

        def cli(*command, keypath=key):
            env = dict(VAHEDCHI_SYNTHETIC_ONLY="1", VAHEDCHI_KEY_PATH=str(keypath),
                       VAHEDCHI_BACKUP_PATH=str(local), VAHEDCHI_DATA_DIR=str(source))
            result = subprocess.run([str(binary), *command], env=env, capture_output=True, timeout=60)
            require(result.returncode == 0, "Synthetic initialization failed: " + command[0])

        def recover(action, store=source, keypath=key, expected=0, checksum=None):
            cmd = [sys.executable, str(RECOVERY), action, "--binary", str(binary),
                   "--binary-sha256", binary_sha256, "--key", str(keypath), "--store", str(store),
                   "--archive", str(local), "--remote", str(remote)]
            if checksum is not None:
                cmd += ["--envelope-sha256", checksum]
            result = subprocess.run(cmd, capture_output=True, timeout=90)
            require(result.returncode == expected, "Unexpected recovery outcome: " + action)
            return result.stdout.decode("ascii").strip()

        cli("init")
        cli("migrate", "--force")
        cli("bootstrap")
        (source / "root-credential").unlink()
        cli("keygen")
        cli("keygen", keypath=wrong_key)
        original = digest(source / "scope.sqlite")
        counts = database_counts(source / "scope.sqlite")
        for occupied in (local, remote, receipt):
            occupied.write_bytes(b"preserve")
            recover("backup", expected=1)
            require(occupied.read_bytes() == b"preserve", "Occupied output changed")
            require(all(not p.exists() for p in (local, remote, receipt) if p != occupied), "Unexpected output")
            occupied.unlink()
        checksum = recover("backup")
        require(checksum == digest(local) == digest(remote) == receipt.read_text().strip(), "Transfer digest")
        recover("restore", store=bad, expected=1, checksum="0" * 64)
        require(not bad.exists(), "Wrong digest created destination")
        recover("restore", store=bad, keypath=wrong_key, expected=1, checksum=checksum)
        require(not bad.exists(), "Wrong key created destination")
        require(recover("restore", store=restored, checksum=checksum) == checksum, "Restore receipt")
        require(database_counts(restored / "scope.sqlite") == counts, "Restored table counts")
        require(digest(restored / "scope.sqlite") == original, "Fresh synthetic database mismatch")
        subprocess.run([sys.executable, str(UPGRADE), str(source / "scope.sqlite"),
                        str(restored / "scope.sqlite"), "--isolated-stopped-copies"],
                       check=True, timeout=90)
        recover("restore", store=restored, expected=1, checksum=checksum)
        require(digest(source / "scope.sqlite") == original, "Original database changed")
        require(digest(local) == digest(remote) == checksum, "Envelope changed")
        print("Eight real encrypted recovery CLI cases passed; SQLite integrity and exact fresh-store bytes match.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", required=True, type=Path)
    parser.add_argument("--binary-sha256", required=True)
    args = parser.parse_args()
    subprocess.run([sys.executable, str(Path(__file__).with_name("test_scoped_upgrade_reconcile.py"))],
                   check=True, timeout=90)
    exercise(args.binary, args.binary_sha256)
