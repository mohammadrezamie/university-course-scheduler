"""Fake operator inputs only. Root fixture uses an isolated private disposable CI tree."""
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

from test_scoped_candidate_receiver import COMMIT, SOURCE_ARCHIVE, RUNTIME_GID, make_fixture
import live_custody as controls
import receive_live_application as receiver


def canonical(obj):
    return json.dumps(obj, separators=(",", ":")).encode() + b"\n"


def example(now, bundle="d" * 64, manifest="e" * 64, binary="f" * 64):
    evidence = b"fictional test fixture"
    ids = {key: controls.sha(key.encode()) for key in controls.IDENTITIES}
    ids.update(commit=COMMIT, archiveSha256=SOURCE_ARCHIVE, runtimeBinarySha256=binary,
               runtimeManifestSha256=manifest, storeId="1" * 32, origin="https://vahedchi.ir")
    scope = canonical(dict(schema="vahedchi-activation-scope-v2", mode="live", **ids,
                           officialPublication=False))
    h = controls.sha(scope)
    permit = dict(schema="vahedchi-manual-activation-v1", scopeSha256=h, commit=COMMIT,
                  storeId=ids["storeId"], runtimeBinarySha256=binary,
                  reviewEvidenceSha256=controls.sha(evidence), issuedAt=now-10,
                  expiresAt=now+60, decision="approved", officialPublication=False)
    request = dict(schema=receiver.SCHEMA, scopeSha256=h, reviewEvidenceSha256=controls.sha(evidence),
                   bundleSha256=bundle, decision="approved", officialPublication=False)
    return dict(scope=scope, trusted=canonical(dict(**ids, scopeSha256=h)), evidence=evidence,
                permit=canonical(permit), request=canonical(request))


class ControlTests(unittest.TestCase):
    def test_strict_control_binding(self):
        raw = example(1000)
        scope, bundle, expires = controls.validate(raw, receiver.SCHEMA, 1000)
        self.assertEqual((scope["commit"], bundle, expires), (COMMIT, "d" * 64, 1060))
        for now in [989, 1060, 99999]:
            with self.assertRaises(ValueError):
                controls.validate(raw, receiver.SCHEMA, now)
        for key, fields in [
            ("trusted", {"scopeSha256": "0"*64}), ("trusted", {"commit": "b"*40}),
            ("scope", {"mode": "synthetic"}), ("scope", {"officialPublication": True}),
            ("request", {"schema": "vahedchi-live-renderer-receive-v1"}),
            ("request", {"bundleSha256": "0"*64}), ("request", {"decision": "withdrawn"}),
            ("permit", {"expiresAt": 99999}), ("permit", {"issuedAt": True}),
            ("permit", {"reviewEvidenceSha256": "c"*64}), ("permit", {"decision": "withdrawn"}),
            ("permit", {"runtimeBinarySha256": "a"*64}), ("permit", {"officialPublication": True}),
        ]:
            with self.subTest(key=key, fields=fields), self.assertRaises(ValueError):
                controls.validate({**raw, key: canonical({**json.loads(raw[key]), **fields})},
                                  receiver.SCHEMA, 1000)
        for key in raw:
            with self.assertRaises(ValueError):
                controls.validate({**raw, key: raw[key]+b" "}, receiver.SCHEMA, 1000)

    def test_latched_clock_and_identity_checks(self):
        pins = {k: (v, 1) for k, v in example(1000).items()}
        with patch.object(controls.LiveCustody, "_read", return_value=pins) as read, \
                patch.object(time, "time_ns", return_value=1000*10**9) as wall, \
                patch.object(time, "monotonic_ns", return_value=0) as elapsed:
            for failure in ("replacement", "expiry", "rollback"):
                guard = controls.LiveCustody(receiver.REQUEST, receiver.SCHEMA)
                if failure == "replacement":
                    read.return_value = {**pins, "permit": (pins["permit"][0], 2)}
                elif failure == "expiry":
                    elapsed.return_value = 60*10**9
                else:
                    wall.return_value -= 1
                with self.assertRaises(ValueError):
                    guard.check()
                read.return_value = pins
                wall.return_value = 1000*10**9
                elapsed.return_value = 0
                with self.assertRaises(ValueError):
                    guard.check()


class RootFixture(unittest.TestCase):
    def setUp(self):
        self.assertEqual(os.geteuid(), 0, "Run this fixture only in a disposable root CI job")
        temp = tempfile.TemporaryDirectory(dir="/root")
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        self.fixture = make_fixture(base)
        self.control = base / "control"
        self.control.mkdir(mode=0o700)
        self.versions = base / "releases"
        self.versions.mkdir()
        os.chown(self.versions, 0, RUNTIME_GID)
        self.versions.chmod(0o750)
        self.bundle = self.fixture["bundle"]
        for change in (patch.object(controls, "CONTROL", self.control),
                       patch.object(receiver, "RELEASES", self.versions),
                       patch.object(receiver.grp, "getgrnam", return_value=receiver.grp.getgrgid(RUNTIME_GID))):
            change.start()
            self.addCleanup(change.stop)
        self.populate(controls.sha((self.fixture["root"] / receiver.BIN).read_bytes()))

    def populate(self, binary):
        data = example(int(time.time()), self.fixture["bundle_sha"], self.fixture["receipt"], binary)
        for key, name in (("permit", "activation.json"), ("trusted", "trusted.json"),
                          ("evidence", "review-evidence.json"), ("request", receiver.REQUEST),
                          ("scope", "scope.json")):
            path = self.control / name
            path.write_bytes(data[key])
            path.chmod(0o640)

    def test_atomic_no_replace_and_group_mapping(self):
        raw = self.bundle.read_bytes()
        result = receiver.receive(self.bundle)
        self.assertFalse(result["activated"])
        self.assertFalse(self.bundle.exists())
        version = self.versions / COMMIT
        self.assertEqual(list(self.versions.iterdir()), [version])
        receiver.map_and_verify_tree(version, {item["path"]: item for item in
            json.loads((version / "runtime-receipt.json").read_bytes())["files"]},
            self.fixture["receipt"], RUNTIME_GID)
        self.bundle.write_bytes(raw)
        self.bundle.chmod(0o600)
        with self.assertRaises(ValueError):
            receiver.receive(self.bundle)
        self.assertEqual(self.bundle.read_bytes(), raw)

    def test_approval_replacement_before_commit(self):
        original = receiver.map_and_verify_tree

        def withdraw(*args):
            original(*args)
            permit = self.control / "activation.json"
            raw = permit.read_bytes()
            permit.unlink()
            permit.write_bytes(raw)
            permit.chmod(0o640)

        with patch.object(receiver, "map_and_verify_tree", withdraw), self.assertRaises(ValueError):
            receiver.receive(self.bundle)
        self.assertEqual(list(self.versions.iterdir()), [])
        self.assertTrue(self.bundle.exists())

    def test_binary_mismatch_and_control_mode(self):
        self.populate("c" * 64)
        with self.assertRaisesRegex(ValueError, "Executable differs"):
            receiver.receive(self.bundle)
        (self.control / "activation.json").chmod(0o644)
        with self.assertRaisesRegex(ValueError, "Unsafe live receiver control"):
            receiver.receive(self.bundle)
        self.assertEqual(list(self.versions.iterdir()), [])
        self.assertTrue(self.bundle.exists())


if __name__ == "__main__":
    unittest.main()
