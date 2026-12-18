"""Synthetic negative archives; no extracted or executed payloads."""
import hashlib
import io
import json
import sys
import tarfile
import tempfile
import unittest
import stat
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_candidate_preflight import BIN, DIRS, FILES, MANIFEST, ROOT, T, RELEASE_FILES, layout, verify, stage, authenticated_snapshot, inspect_snapshot

COMMIT = "a" * 40

class PreflightTests(unittest.TestCase):
    def make(self, path, variant="valid", release=False):
        data = {n: (b"\x7fELFfictional" if n == BIN else b"synthetic") for n in (RELEASE_FILES if release else FILES)}
        if release:
            data[BIN] = b"\x7fELF\x02\x01" + bytes(12) + (b"xx" if variant == "platform" else b"\x3e\x00")
        data[T + "typed-commit.txt"] = (COMMIT + "\n").encode()
        entries = [{"path": n, "bytes": len(v), "sha256": hashlib.sha256(v).hexdigest(),
                    "mode": 0o755 if n == BIN else 0o644} for n, v in sorted(data.items())]
        manifest = {"schema": "vahedchi-scoped-candidate-v2", "syntheticOnly": True,
                    "publicationAllowed": False, "build": "debug", "testedCommit": COMMIT,
                    "platform": "linux-x64", "node": "26.15.0", "playwright": "1.66.0", "files": entries}
        if release:
            manifest.update(schema="vahedchi-scoped-release-v1", build="release")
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
            for n in sorted(layout(True)[2] if release else DIRS):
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

    def test_sealed_release_stage(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d).resolve()
            source, target = base / "release.gz", base / "private"
            for variant in ["platform", "tamper", "publication", "duplicate-json", "missing-dir"]:
                checksum = self.make(source, variant, release=True)
                with self.assertRaises(ValueError):
                    stage(source, checksum, COMMIT, target, release=True)
                self.assertFalse(target.exists())
            checksum = self.make(source, release=True)
            with self.assertRaises(ValueError):
                verify(source, checksum, COMMIT)
            self.assertEqual(stage(source, checksum, COMMIT, target, release=True), len(RELEASE_FILES))
            try:
                for path in [target, *target.rglob("*")]:
                    expected = 0o500 if path.is_dir() or path == target / ROOT / BIN else 0o400
                    self.assertEqual(stat.S_IMODE(path.stat().st_mode), expected)
            finally:
                target.chmod(0o700)
                for path in target.rglob("*"):
                    if path.is_dir():
                        path.chmod(0o700)

    def test_valid(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "candidate.tar.gz"
            h = self.make(p)
            self.assertEqual(verify(p, h, COMMIT), len(FILES))

    def test_private_stage(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            p, target = base / "candidate.tar.gz", base / "stage"
            h = self.make(p)
            self.assertEqual(stage(p, h, COMMIT, target), len(FILES))
            root = target / ROOT
            self.assertEqual(stat.S_IMODE(target.stat().st_mode), 0o700)
            self.assertEqual({str(f.relative_to(root)) for f in root.rglob("*") if f.is_file()}, FILES | {MANIFEST})
            self.assertEqual(stat.S_IMODE((root / BIN).stat().st_mode), 0o755)
            self.assertEqual(stat.S_IMODE((root / "LICENSE").stat().st_mode), 0o644)
            with self.assertRaises(FileExistsError):
                stage(p, h, COMMIT, target)
            self.assertEqual((root / "LICENSE").read_bytes(), b"synthetic")
            with self.assertRaises(ValueError):
                stage(p, h, COMMIT, target / ".." / "alias")
            link = base / "source-link"
            link.symlink_to(p)
            with self.assertRaises(OSError):
                stage(link, h, COMMIT, base / "from-link")
            self.assertFalse((base / "from-link").exists())

    def test_snapshot_is_not_reopened_by_path(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "candidate.tar.gz"
            h = self.make(p)
            with authenticated_snapshot(p, h, COMMIT) as raw:
                p.unlink()
                p.write_bytes(b"replacement")
                self.assertEqual(inspect_snapshot(raw, COMMIT), len(FILES))

    def test_failed_stage_is_removed_and_existing_target_preserved(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            p, target = base / "candidate.tar.gz", base / "stage"
            for variant in ("extra", "traversal", "absolute", "symlink", "hardlink", "duplicate", "pax",
                            "mode", "tamper", "missing", "missing-dir", "publication", "duplicate-json"):
                with self.subTest(variant=variant):
                    h = self.make(p, variant)
                    with self.assertRaises((ValueError, tarfile.TarError)):
                        stage(p, h, COMMIT, target)
                    self.assertFalse(target.exists())
            h = self.make(p)
            with self.assertRaises(ValueError):
                stage(p, "0" * 64, COMMIT, target)
            self.assertFalse(target.exists())
            target.mkdir()
            (target / "sentinel").write_bytes(b"keep")
            with self.assertRaises(FileExistsError):
                stage(p, h, COMMIT, target)
            self.assertEqual((target / "sentinel").read_bytes(), b"keep")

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
