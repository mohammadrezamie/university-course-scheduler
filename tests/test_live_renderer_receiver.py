"""Disposable Linux fixture. No real permits, services or host paths."""
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import time
import unittest
from unittest.mock import patch

from test_live_application_receiver import COMMIT, RUNTIME_GID, canonical, controls, example
import receive_live_renderer as receiver
from scoped_renderer_inventory import REQUIRED, manifest_bytes


def fixture(base):
    root = base / "renderer"
    for name in REQUIRED | {"browsers/chromium_headless_shell-123/chrome-headless-shell-linux64/chrome-headless-shell",
                            "node_modules/playwright/lib/" + "a" * 100 + ".js"}:
        file = root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(canonical(dict(name=file.parent.name, version="1.66.0"))
                         if name.endswith("/package.json") else b"fixture")
        file.chmod(0o500 if name.endswith(("node/bin/node", "chrome-headless-shell")) else 0o400)
    for folder, _, _ in os.walk(root, topdown=False):
        os.chmod(folder, 0o500)
    raw = subprocess.check_output(["tar", "--format=gnu", "--sort=name", "--mtime=@0",
        "--owner=0", "--group=0", "--numeric-owner", "-C", base, "-cf", "-", "renderer"])
    return raw, manifest_bytes(root, COMMIT)


class ArchiveTests(unittest.TestCase):
    def test_exact_gnu_and_padding(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp)
            raw, manifest = fixture(base)
            stage = base / "stage"
            stage.mkdir()
            entries, size = receiver.unpack(io.BytesIO(raw), stage)
            self.assertEqual(len(entries), len(json.loads(manifest)["files"]))
            self.assertGreater(size, 0)
            for i, bad in enumerate((raw + b"x", raw[:512], raw + bytes(10240))):
                output = base / str(i)
                output.mkdir()
                with self.assertRaises((ValueError, EOFError)):
                    receiver.unpack(io.BytesIO(bad), output)

    def test_special_and_unsafe_paths(self):
        for name, kind in [("renderer/../escape", tarfile.REGTYPE),
                           ("renderer/node/link", tarfile.SYMTYPE),
                           ("renderer/node/bin/node", tarfile.LNKTYPE),
                           ("renderer/node_modules/playwright/test.js", tarfile.REGTYPE)]:
            data = io.BytesIO()
            with tarfile.open(fileobj=data, mode="w", format=tarfile.GNU_FORMAT) as tar:
                root = tarfile.TarInfo("renderer/")
                root.mode, root.type = 0o500, tarfile.DIRTYPE
                tar.addfile(root)
                member = tarfile.TarInfo(name)
                member.mode, member.type = 0o400, kind
                tar.addfile(member)
            with tempfile.TemporaryDirectory() as temp, self.assertRaises(ValueError):
                receiver.unpack(io.BytesIO(data.getvalue()), Path(temp))


class RootFixture(unittest.TestCase):
    def setUp(self):
        self.assertEqual(os.geteuid(), 0, "Disposable root CI fixture only")
        temp = tempfile.TemporaryDirectory(dir="/root")
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        self.control = base / "control"
        self.control.mkdir(mode=0o700)
        self.versions = base / "versions"
        self.versions.mkdir()
        os.chown(self.versions, 0, RUNTIME_GID)
        self.versions.chmod(0o750)
        self.raw, self.manifest = fixture(base)
        self.bundle = base / "renderer.tar"
        self.bundle.write_bytes(self.raw)
        self.bundle.chmod(0o600)
        self.version = controls.sha(self.raw)
        inputs = example(int(time.time()), self.version)
        scope = json.loads(inputs["scope"])
        scope.update(rendererArchiveSha256=self.version, rendererManifestSha256=controls.sha(self.manifest))
        inputs["scope"] = canonical(scope)
        for key in ("trusted", "request", "permit"):
            obj = json.loads(inputs[key])
            obj["scopeSha256"] = controls.sha(inputs["scope"])
            if key == "trusted":
                obj.update(rendererArchiveSha256=self.version, rendererManifestSha256=controls.sha(self.manifest))
            if key == "request":
                obj["schema"] = receiver.SCHEMA
            inputs[key] = canonical(obj)
        inputs["manifest"] = self.manifest
        for key, name in (("permit", "activation.json"), ("trusted", "trusted.json"),
                          ("evidence", "review-evidence.json"), ("request", receiver.REQUEST),
                          ("scope", "scope.json"), ("manifest", "renderer-manifest.json")):
            path = self.control / name
            path.write_bytes(inputs[key])
            path.chmod(0o640)
        for change in (patch.object(controls, "CONTROL", self.control),
                       patch.object(receiver, "RENDERERS", self.versions),
                       patch.object(receiver.grp, "getgrnam", return_value=receiver.grp.getgrgid(RUNTIME_GID))):
            change.start()
            self.addCleanup(change.stop)

    def test_inactive_and_no_replace(self):
        result = receiver.receive(self.bundle)
        self.assertFalse(result["activated"])
        self.assertFalse(self.bundle.exists())
        self.assertEqual(manifest_bytes(self.versions / self.version, COMMIT,
                         mapped_owner=0, mapped_group=RUNTIME_GID), self.manifest)
        self.bundle.write_bytes(self.raw)
        self.bundle.chmod(0o600)
        with self.assertRaises(ValueError):
            receiver.receive(self.bundle)

    def test_withdrawal_before_rename(self):
        original = receiver.map_tree

        def withdraw(*args):
            original(*args)
            (self.control / "activation.json").unlink()

        with patch.object(receiver, "map_tree", withdraw), self.assertRaises((OSError, ValueError)):
            receiver.receive(self.bundle)
        self.assertEqual(list(self.versions.iterdir()), [])
        self.assertTrue(self.bundle.exists())


if __name__ == "__main__":
    unittest.main()
