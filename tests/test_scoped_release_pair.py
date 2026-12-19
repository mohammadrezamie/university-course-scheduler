"""Private packaging tests with synthetic byte fixtures and no trust material."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import scoped_release_pair as pair
from scoped_renderer_inventory import REQUIRED, manifest_bytes
from test_scoped_runtime_bundle import COMMIT, SOURCE_ARCHIVE, make_runtime_tree


class ReleasePairTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.root.chmod(0o700)
        renderer = self.root / "renderer"
        for name in REQUIRED | {"browsers/chromium_headless_shell-123/chrome-headless-shell-linux64/chrome-headless-shell"}:
            file = renderer / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(json.dumps({"name": file.parent.name, "version": "1.66.0"}).encode()
                             if name.endswith("/package.json") else b"fixture")
            file.chmod(0o500 if name.endswith(("node/bin/node", "chrome-headless-shell")) else 0o400)
        for directory, _, _ in os.walk(renderer, topdown=False):
            os.chmod(directory, 0o500)
        app, receipt = make_runtime_tree(self.root)
        binary = next(x["sha256"] for x in json.loads((app / "runtime-receipt.json").read_bytes())["files"]
                      if x["path"].startswith("bin/"))
        archive = subprocess.check_output(["tar", "--format=gnu", "--sort=name", "--mtime=@0",
            "--owner=0", "--group=0", "--numeric-owner", "-C", self.root, "-cf", "-", "renderer"])
        self.scope = dict(commit=COMMIT, archiveSha256=SOURCE_ARCHIVE,
            runtimeManifestSha256=receipt, runtimeBinarySha256=binary,
            rendererArchiveSha256=hashlib.sha256(archive).hexdigest(),
            rendererManifestSha256=hashlib.sha256(manifest_bytes(renderer, COMMIT)).hexdigest())
        self.first = dict(scopeSha256="c"*64, checkedAt=100, qualificationRuns=[1, 2, 3, 4, 5],
                          checkpointSha256="e"*64)
        self.args = SimpleNamespace(archive=self.root / "fixture.tar", renderer=renderer,
            destination=self.root / "pair", decisions=None, trust=None, checkpoint=None)

    def simulate(self, **changes):
        def projection(args):
            args.destination.mkdir()
            make_runtime_tree(args.destination)
        results = [(self.scope, self.first), (self.scope, {**self.first, **changes})]
        with patch.object(pair, "admission", side_effect=results), \
                patch.object(pair, "review_identity", return_value=self.scope.copy()), \
                patch.object(pair, "promote", side_effect=projection):
            return pair.package(self.args)

    def test_pair_and_no_replace(self):
        result = self.simulate()
        self.assertEqual(set(result), {"renderer.tar", "vahedchi-runtime.tar.gz"})
        self.assertEqual(result["renderer.tar"], self.scope["rendererArchiveSha256"])
        subprocess.run(["sha256sum", "-c", "SHA256SUMS"], cwd=self.args.destination, check=True)
        with self.assertRaises(ValueError):
            self.simulate()

    def test_drift_never_leaves_partial_pair(self):
        for change in (dict(checkedAt=99), dict(checkpointSha256="d"*64), dict(qualificationRuns=[7])):
            with self.assertRaises(ValueError):
                self.simulate(**change)
            self.assertFalse(self.args.destination.exists())
            self.assertFalse(list(self.root.glob(".pair-*")))

    def test_renderer_mismatch(self):
        for key in ("rendererManifestSha256", "rendererArchiveSha256"):
            with patch.dict(self.scope, {key: "0"*64}), self.assertRaises(ValueError):
                self.simulate()
            self.assertFalse(self.args.destination.exists())

    def test_refused_admission_never_stages(self):
        with patch.object(pair, "admission", side_effect=ValueError), patch.object(pair, "promote") as promote:
            with self.assertRaises(ValueError):
                pair.package(self.args)
            promote.assert_not_called()
        self.assertFalse(self.args.destination.exists())


if __name__ == "__main__":
    unittest.main()
