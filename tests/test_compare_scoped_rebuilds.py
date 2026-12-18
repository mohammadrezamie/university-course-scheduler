"""Bounded synthetic fixtures for independent-runner digest comparison."""
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from compare_scoped_rebuilds import compare, LOCKS, TYPED


class RebuildComparison(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.commit = "a" * 40
        self.binary = "b" * 64
        self.a, self.b = self.root / "a", self.root / "b"
        for root in (self.a, self.b):
            root.mkdir()
            self.write(root, "tested-commit.txt", self.commit + "\n")
            self.write(root, "binary-sha256.txt", self.binary + "\n")
            self.write(root, "non-promotable-rehearsal.sha256", "c" * 64 + "\n")
            self.write(root, "source-locks.sha256", "".join("d" * 64 + "  " + n + "\n" for n in sorted(LOCKS)))
            self.write(root, "typed-build.sha256", "".join(
                (hashlib.sha256((self.commit + "\n").encode()).hexdigest() if n == "typed-commit.txt" else "d" * 64)
                + "  " + n + "\n" for n in sorted(TYPED)))
            self.write(root, "build-environment.txt", "Synthetic pinned compiler fixture\n")
            self.write(root, "planner-workload-metrics.json", json.dumps({
                "syntheticOnly": True, "build": "release", "binarySha256": self.binary, "files": 205,
                "fullTerm": {"encryptedRestoreVerified": True, "exactAllReportReadback": True}}))
            self.write(root, "rehearsal-result.txt", "two identical archives verified; staging, overwriting and tampering refused")
            self.write(root, "elf-sections.json", json.dumps({"schemaVersion": 1, "binarySha256": self.binary,
                "binaryBytes": 64, "sections": [{"index": 1, "name": ".text", "sha256": "c" * 64}]}))

    def write(self, root, name, text):
        (root / name).write_text(text, encoding="utf-8")

    def test_equal(self):
        result = compare(self.a, self.b, self.commit)
        self.assertTrue(result["allMatch"])
        self.assertFalse(result["publicationAllowed"])

    def test_differing_archive(self):
        self.write(self.b, "non-promotable-rehearsal.sha256", "e" * 64 + "\n")
        result = compare(self.a, self.b, self.commit)
        self.assertFalse(result["allMatch"])
        self.assertFalse(result["matches"]["draftArchiveSha256"])

    def test_differing_environment(self):
        self.write(self.b, "build-environment.txt", "Other compiler fixture\n")
        self.assertFalse(compare(self.a, self.b, self.commit)["matches"]["buildEnvironmentSha256"])

    def test_reject_wrong_commit(self):
        self.write(self.b, "tested-commit.txt", "f" * 40 + "\n")
        with self.assertRaises(ValueError):
            compare(self.a, self.b, self.commit)

    def test_reject_binary_not_bound_to_metrics(self):
        self.write(self.b, "binary-sha256.txt", "e" * 64 + "\n")
        with self.assertRaises(ValueError):
            compare(self.a, self.b, self.commit)

    def test_reject_duplicate_and_unexpected_member(self):
        path = self.b / "source-locks.sha256"
        original = path.read_text()
        path.write_text(original + original)
        with self.assertRaises(ValueError):
            compare(self.a, self.b, self.commit)
        path.write_text(original)
        self.write(self.b, "unexpected.txt", "not evidence")
        with self.assertRaises(ValueError):
            compare(self.a, self.b, self.commit)


if __name__ == "__main__":
    unittest.main()
