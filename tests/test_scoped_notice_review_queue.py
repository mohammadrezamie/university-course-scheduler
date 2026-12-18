import hashlib
import importlib.util
import io
import json
from pathlib import Path
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("triage", Path(__file__).resolve().parents[1] /
                                             "scripts/scoped_notice_review_queue.py")
triage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(triage)
COMMIT = "a" * 40
LOCK = "b" * 64


def fixture(change=None):
    data = {
        "notice-collection.txt": "Bounded notice candidate collection completed. Independent license review still required.\n",
        "tested-commit.txt": COMMIT,
        "source-lock.sha256": LOCK + "  " + triage.LOCK_PATH + "\n",
        "rust-inventory.json": {"schemaVersion": 1, "packages": [
            {"name": "sample", "version": "1.0", "license": "MIT OR Apache-2.0", "source": "crates.io"},
            {"name": "other", "version": "2.0", "license": "MIT", "source": "crates.io"}]},
        "notice-coverage.json": {"schemaVersion": 1, "registryPackages": 2, "missingPackages": [],
            "packages": [
                {"name": "sample", "version": "1.0", "license": "MIT OR Apache-2.0",
                 "status": "candidates-found", "files": [
                     {"path": "LICENSE", "bytes": 12, "sha256": "c" * 64}]},
                {"name": "other", "version": "2.0", "license": "MIT",
                 "status": "candidates-found", "files": [
                     {"path": "LICENSE", "bytes": 12, "sha256": "c" * 64},
                     {"path": "NOTICE", "bytes": 8, "sha256": "d" * 64}]}]}}
    if change:
        change(data)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, value in data.items():
            archive.writestr(name, json.dumps(value) if isinstance(value, dict) else value)
    return out.getvalue()


def check(raw):
    return triage.reconcile(raw, COMMIT, hashlib.sha256(raw).hexdigest(), LOCK)


class ReviewQueueTests(unittest.TestCase):
    def test_valid_deduplicated_non_authorizing_queue(self):
        result = check(fixture())
        summary = result["summary"]
        self.assertEqual(summary["registryPackages"], 2)
        self.assertEqual(summary["candidateFiles"], 3)
        self.assertEqual(summary["uniqueCandidateTexts"], 2)
        self.assertEqual(summary["duplicateCandidateReferences"], 1)
        self.assertEqual(summary["uniqueCandidateBytes"], 20)
        self.assertEqual(summary["uniqueDeclaredExpressions"], 2)
        self.assertEqual(summary["compoundExpressionPackages"], 1)
        self.assertEqual(summary["compoundExpressions"], 1)
        self.assertFalse(result["publicationAllowed"])
        self.assertTrue(result["independentReviewRequired"])
        self.assertTrue(all(p["reviewStatus"] == "pending" for p in result["packages"]))
        self.assertNotIn("candidate collection completed", json.dumps(result))

    def test_wrong_digest(self):
        with self.assertRaises(ValueError):
            triage.reconcile(fixture(), COMMIT, "d" * 64, LOCK)

    def test_refusals(self):
        mutations = [
            lambda d: d.update({"tested-commit.txt": "d" * 40}),
            lambda d: d.update({"source-lock.sha256": "bad"}),
            lambda d: d.update({"unexpected": "bad"}),
            lambda d: d["notice-coverage.json"].update({"missingPackages": ["sample"]}),
            lambda d: d["notice-coverage.json"]["packages"][0].update({"license": "MIT"}),
            lambda d: d["notice-coverage.json"]["packages"][0]["files"][0].update({"path": "../LICENSE"}),
            lambda d: d["notice-coverage.json"]["packages"].clear(),
            lambda d: d["notice-coverage.json"]["packages"].append(d["notice-coverage.json"]["packages"][0]),
            lambda d: d["notice-coverage.json"]["packages"][0]["files"][0].update({"bytes": 0}),
            lambda d: d["notice-coverage.json"]["packages"][0]["files"][0].update({"sha256": "bad"}),
        ]
        for mutation in mutations:
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                check(fixture(mutation))


if __name__ == "__main__":
    unittest.main()
