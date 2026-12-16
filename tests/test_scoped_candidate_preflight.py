"""Synthetic negative archives; no extracted or executed payloads."""
import hashlib
import io
import json
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_candidate_preflight import BIN, DIRS, FILES, MANIFEST, ROOT, T, verify

COMMIT = "a" * 40

class PreflightTests(unittest.TestCase):
    def make(self, path, variant="valid"):
        data = {n: (b"\x7fELFfictional" if n == BIN else b"synthetic") for n in FILES}
        data[T + "typed-commit.txt"] = (COMMIT + "\n").encode()
        entries = [{"path": n, "bytes": len(v), "sha256": hashlib.sha256(v).hexdigest(),
                    "mode": 0o755 if n == BIN else 0o644} for n, v in sorted(data.items())]
        manifest = {"schema": "vahedchi-scoped-candidate-v2", "syntheticOnly": True,
                    "publicationAllowed": False, "build": "debug", "testedCommit": COMMIT,
                    "platform": "linux-x64", "node": "26.15.0", "playwright": "1.66.0", "files": entries}
        if variant == "publication":
            manifest["publicationAllowed"] = True
        data[MANIFEST] = json.dumps(manifest).encode()
        if variant == "tamper":
            data["LICENSE"] = b"wrong bytes"
        if variant == "missing":
            del data["LICENSE"]
        if variant == "duplicate-json":
            data[MANIFEST] = data[MANIFEST][:-1] + b', "schema":"duplicate"}'
        with tarfile.open(path, "w:gz", format=tarfile.USTAR_FORMAT) as t:
            for n in sorted(DIRS):
                d = tarfile.TarInfo(n)
                d.type, d.mode = tarfile.DIRTYPE, 0o755
                if variant != "missing-dir" or n != ROOT:
                    t.addfile(d)
            for n, value in sorted(data.items()):
                f = tarfile.TarInfo(ROOT + "/" + n)
                f.size, f.mode = len(value), 0o755 if n == BIN else 0o644
                if variant == "mode" and n == "LICENSE":
                    f.mode = 0o4755
                t.addfile(f, io.BytesIO(value))
            for bad in ("extra", "traversal", "absolute", "symlink", "hardlink", "duplicate", "pax"):
                if variant == bad:
                    name = {"traversal": ROOT + "/../escape", "absolute": "/escape",
                            "duplicate": ROOT + "/LICENSE"}.get(bad, ROOT + "/unexpected")
                    f = tarfile.TarInfo(name)
                    f.mode = 0o644
                    if bad in ("symlink", "hardlink"):
                        f.type = tarfile.SYMTYPE if bad == "symlink" else tarfile.LNKTYPE
                        f.linkname = "/escape"
                    elif bad == "pax":
                        f.type = tarfile.XHDTYPE
                    t.addfile(f)
        return hashlib.sha256(path.read_bytes()).hexdigest()

    def test_valid(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "candidate.tar.gz"
            h = self.make(p)
            self.assertEqual(verify(p, h, COMMIT), len(FILES))

    def test_negative(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "candidate.tar.gz"
            for variant in ("extra", "traversal", "absolute", "symlink", "hardlink", "duplicate", "pax",
                            "mode", "tamper", "missing", "missing-dir", "publication", "duplicate-json"):
                with self.subTest(variant=variant):
                    h = self.make(p, variant)
                    with self.assertRaises((ValueError, tarfile.TarError)):
                        verify(p, h, COMMIT)
            h = self.make(p)
            for digest, commit in (("0" * 64, COMMIT), (h, "b" * 40)):
                with self.assertRaises(ValueError):
                    verify(p, digest, commit)

if __name__ == "__main__":
    unittest.main()
