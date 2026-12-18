import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import sys
import tarfile
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from scoped_candidate_preflight import BIN, ROOT, RUNTIME_FILES, RUNTIME_RECEIPT
from scoped_runtime_bundle import pack_runtime_bundle

COMMIT = "a" * 40
SOURCE_ARCHIVE = "b" * 64


def make_runtime_tree(parent):
    root = parent / ROOT
    root.mkdir(mode=0o700)
    files = []
    for name in sorted(RUNTIME_FILES):
        path = root / name
        path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        data = (b"\x7fELF\x02\x01" + b"\x00" * 12 + b"\x3e\x00" + b"synthetic-only-binary") if name == BIN else ("fixture:" + name).encode()
        path.write_bytes(data)
        mode = 0o500 if name == BIN else 0o400
        path.chmod(mode)
        files.append({"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(), "mode": mode})
    receipt = {"schema": "vahedchi-runtime-projection-v1", "testedCommit": COMMIT,
        "sourceArchiveSha256": SOURCE_ARCHIVE, "syntheticOnly": True,
        "publicationAllowed": False, "files": files}
    raw = json.dumps(receipt, sort_keys=True, separators=(",", ":")).encode()
    (root / RUNTIME_RECEIPT).write_bytes(raw)
    (root / RUNTIME_RECEIPT).chmod(0o400)
    for directory, _, _ in os.walk(root, topdown=False):
        Path(directory).chmod(0o500)
    root.chmod(0o500)
    return root, hashlib.sha256(raw).hexdigest()


class RuntimeBundleTests(unittest.TestCase):
    def test_deterministic_exact_runtime_only_bundle(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            parent.chmod(0o700)
            root, receipt_sha = make_runtime_tree(parent)
            first = parent / "first.tar.gz"
            second = parent / "second.tar.gz"
            sha1 = pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, first)
            sha2 = pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, second)
            self.assertEqual(sha1, sha2)
            self.assertEqual(hashlib.sha256(first.read_bytes()).hexdigest(), sha1)
            with tarfile.open(first, "r:gz") as archive:
                members = archive.getmembers()
                self.assertEqual(members[0].name.rstrip("/"), ROOT)
                self.assertTrue(members[0].isdir())
                self.assertEqual(members[1].name, ROOT + "/" + RUNTIME_RECEIPT)
                expected_dirs = {str(d) for n in RUNTIME_FILES | {RUNTIME_RECEIPT}
                    for d in PurePosixPath(ROOT + "/" + n).parents if str(d) != "."}
                expected_files = {ROOT + "/" + n for n in RUNTIME_FILES | {RUNTIME_RECEIPT}}
                self.assertEqual({m.name.rstrip("/") for m in members if m.isdir()}, expected_dirs)
                self.assertEqual({m.name for m in members if m.isfile()}, expected_files)
                self.assertTrue(all(m.uid == 0 and m.gid == 0 and m.mtime == 0 for m in members))
                self.assertTrue(all(m.mode == 0o500 for m in members if m.isdir()))
                self.assertTrue(all(m.mode == (0o500 if m.name.endswith("/" + BIN) else 0o400)
                    for m in members if m.isfile()))
            with self.assertRaises(ValueError):
                pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, first)
            self.assertEqual(hashlib.sha256(first.read_bytes()).hexdigest(), sha1)

    def test_refuses_wrong_source_identity_receipt_and_modified_tree(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary); parent.chmod(0o700)
            root, receipt_sha = make_runtime_tree(parent)
            output = parent / "candidate.tar.gz"
            with self.assertRaises((ValueError, AssertionError)):
                pack_runtime_bundle(root, COMMIT, "c" * 64, receipt_sha, output)
            with self.assertRaises((ValueError, AssertionError)):
                pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, "d" * 64, output)
            extra = root / "unreviewed.txt"
            root.chmod(0o700)
            extra.write_text("must not be bundled")
            extra.chmod(0o400)
            root.chmod(0o500)
            with self.assertRaises((ValueError, AssertionError)):
                pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, output)
            root.chmod(0o700)
            extra.unlink()
            root.chmod(0o500)
            victim = root / sorted(RUNTIME_FILES)[0]
            victim.chmod(0o600)
            with self.assertRaises((ValueError, AssertionError)):
                pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, output)

    def test_refuses_symlink_and_missing_file(self):
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary); parent.chmod(0o700)
            root, receipt_sha = make_runtime_tree(parent)
            target = root / sorted(RUNTIME_FILES)[0]
            data = target.read_bytes()
            target.parent.chmod(0o700)
            target.unlink()
            target.symlink_to(root / RUNTIME_RECEIPT)
            target.parent.chmod(0o500)
            with self.assertRaises((ValueError, OSError, AssertionError)):
                pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, parent / "link.tar.gz")
            target.parent.chmod(0o700)
            target.unlink()
            target.write_bytes(data); target.chmod(0o400)
            target.unlink()
            target.parent.chmod(0o500)
            with self.assertRaises((ValueError, OSError, AssertionError)):
                pack_runtime_bundle(root, COMMIT, SOURCE_ARCHIVE, receipt_sha, parent / "missing.tar.gz")


if __name__ == "__main__":
    unittest.main()