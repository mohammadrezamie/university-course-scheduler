"""Private release verification fixtures. No generated binary or host required."""
import hashlib
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_release import GENERATED, T, validate_typed
from scoped_candidate_preflight import BIN, RELEASE_FILES, layout


class ReleaseInputs(unittest.TestCase):
    def test_isolated_profile(self):
        self.assertIn(BIN, RELEASE_FILES)
        self.assertIn("deploy/scoped/export-rehearsal.cjs", RELEASE_FILES)
        self.assertNotEqual(layout(True), layout(False))
        self.assertFalse(any("/tests/" in path or path.endswith((".sqlite", ".env", ".pem"))
                             for path in RELEASE_FILES))

    def test_typed_inputs(self):
        commit = "a" * 40
        manifest = T + "typed-build.sha256"
        payload = {name: b"synthetic" for name in GENERATED | {T + "package-lock.json"}}
        payload[T + "typed-commit.txt"] = (commit + "\n").encode()
        entries = [hashlib.sha256(data).hexdigest() + "  " + name[len(T):]
                   for name, data in payload.items() if name != manifest]
        payload[manifest] = "\n".join(entries).encode()
        validate_typed(payload, commit)
        for replacement in [entries[:-1], entries + entries[:1], entries + ["a" * 64 + "  ../outside"]]:
            with self.assertRaises(ValueError):
                validate_typed({**payload, manifest: "\n".join(replacement).encode()}, commit)
        with self.assertRaises(ValueError):
            validate_typed(payload, "b" * 40)
        with self.assertRaises(ValueError):
            validate_typed({**payload, T + "dist/typed-views.js": b"changed"}, commit)


if __name__ == "__main__":
    unittest.main()
