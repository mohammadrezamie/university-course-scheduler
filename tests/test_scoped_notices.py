import hashlib
import json
import sys
import tempfile
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_notices import collect, git_blob, REGISTRY


class NoticeInput(unittest.TestCase):
    def test_exact_package_only(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            package = root / "example-1.0.0"
            package.mkdir()
            item = dict(name="example", version="1.0.0", source=REGISTRY,
                        manifest_path=str(package / "Cargo.toml"))
            lock = dict(package=[item])
            metadata = dict(packages=[item])
            self.assertEqual(collect(metadata, root, lock), ("", [package.name]))
            (package / "LICENSE").write_text("Example")
            self.assertEqual(collect(metadata, root, lock), ("--- example-1.0.0 / LICENSE ---\nExample\n", []))
            with self.assertRaises(ValueError):
                collect(dict(packages=[]), root, lock)
            with self.assertRaises(ValueError):
                collect(dict(packages=[item, item]), root, lock)
            (package / "NOTICE").symlink_to(package / "LICENSE")
            with self.assertRaises(ValueError):
                collect(metadata, root, lock)


    def test_nested_declared_and_coverage(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            package = root / "example-1.0.0"
            (package / "LICENSES").mkdir(parents=True)
            (package / "docs").mkdir()
            (package / "LICENSES" / "MIT.txt").write_text("MIT candidate")
            (package / "docs" / "COPYING").write_text("Copyright candidate")
            (package / "terms.md").write_text("Declared candidate")
            (package / "README.md").write_text("Not a notice")
            item = dict(name="example", version="1.0.0", source=REGISTRY,
                        manifest_path=str(package / "Cargo.toml"), license="MIT",
                        license_file="terms.md")
            coverage = []
            text, missing = collect(dict(packages=[item]), root, dict(package=[item]), coverage)
            self.assertEqual(missing, [])
            self.assertEqual(coverage[0]["status"], "candidates-found")
            self.assertEqual([x["path"] for x in coverage[0]["files"]],
                             ["LICENSES/MIT.txt", "docs/COPYING", "terms.md"])
            self.assertEqual(coverage[0]["files"][0]["sha256"], hashlib.sha256(b"MIT candidate").hexdigest())
            self.assertNotIn(str(root), str(coverage))
            self.assertNotIn("Not a notice", text)
            item["license_file"] = str(package / "LICENSES" / "MIT.txt")
            text, missing = collect(dict(packages=[item]), root, dict(package=[item]))
            self.assertEqual(text.count(" / LICENSES/MIT.txt ---"), 1)

    def test_expression_is_not_notice_and_paths_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            package = root / "example-1.0.0"
            package.mkdir()
            (root / "outside.txt").write_text("Outside")
            item = dict(name="example", version="1.0.0", source=REGISTRY,
                        manifest_path=str(package / "Cargo.toml"), license="MIT")
            metadata, lock = dict(packages=[item]), dict(package=[item])
            coverage = []
            self.assertEqual(collect(metadata, root, lock, coverage), ("", [package.name]))
            self.assertEqual(coverage[0]["status"], "manual-collection-required")
            for path in ["../outside.txt", str(root / "outside.txt")]:
                item["license_file"] = path
                with self.assertRaises(ValueError):
                    collect(metadata, root, lock)
            del item["license_file"]
            (package / "LICENSES").symlink_to(root, target_is_directory=True)
            with self.assertRaises(ValueError):
                collect(metadata, root, lock)


    def test_pinned_fallback_provenance(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            registry = root / "registry"
            package = registry / "example-1.0.0"
            package.mkdir(parents=True)
            sources = root / "candidates"
            sources.mkdir()
            data = b"Actual upstream license candidate"
            blob = git_blob(data)
            (sources / (blob + ".txt")).write_bytes(data)
            item = dict(name="example", version="1.0.0", source=REGISTRY,
                        manifest_path=str(package / "Cargo.toml"), checksum="a" * 64, license="MIT")
            entry = dict(name="example", version="1.0.0", checksum="a" * 64,
                         repository="example/project", commit="b" * 40, packagePath="crate",
                         mode="cargo-vcs", files=[dict(path="LICENSE", blob=blob, kind="upstream")])
            vcs = package / ".cargo_vcs_info.json"
            vcs.write_text(json.dumps({"git": {"sha1": "b" * 40}, "path_in_vcs": "crate"}))
            metadata, lock = dict(packages=[item]), dict(package=[item])
            coverage = []
            text, missing = collect(metadata, registry, lock, coverage,
                                    {("example", "1.0.0"): entry}, sources)
            self.assertEqual(missing, [])
            self.assertIn(data.decode(), text)
            self.assertEqual(coverage[0]["files"][0]["provenance"]["mode"], "cargo-vcs")
            self.assertNotIn(str(root), str(coverage))
            for bad in [{"checksum": "c" * 64}, {"commit": "c" * 40}, {"packagePath": "other"}]:
                with self.assertRaises(ValueError):
                    collect(metadata, registry, lock, [], {("example", "1.0.0"): dict(entry, **bad)}, sources)
            (sources / (blob + ".txt")).write_bytes(b"Tampered")
            with self.assertRaises(ValueError):
                collect(metadata, registry, lock, [], {("example", "1.0.0"): entry}, sources)

    def test_legacy_matches_are_candidates_not_release_proof(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            registry = root / "registry"
            package = registry / "example-1.0.0"
            (package / "src").mkdir(parents=True)
            sources = root / "candidates"
            sources.mkdir()
            data = b"Notice"
            blob = git_blob(data)
            (sources / (blob + ".txt")).write_bytes(data)
            item = dict(name="example", version="1.0.0", source=REGISTRY,
                        manifest_path=str(package / "Cargo.toml"), checksum="a" * 64, license="MIT")
            (package / "build.rs").write_bytes(b"build")
            (package / "src/lib.rs").write_bytes(b"lib")
            entry = dict(name="example", version="1.0.0", checksum="a" * 64,
                         repository="example/project", commit="b" * 40, packagePath="crate",
                         mode="legacy-source-match", files=[dict(path="LICENSE", blob=blob, kind="upstream")],
                         sourceMatches=[dict(path="build.rs", blob=git_blob(b"build")),
                                        dict(path="src/lib.rs", blob=git_blob(b"lib"))])
            metadata, lock = dict(packages=[item]), dict(package=[item])
            coverage = []
            _, missing = collect(metadata, registry, lock, coverage,
                                 {("example", "1.0.0"): entry}, sources)
            self.assertEqual(missing, [])
            self.assertEqual(coverage[0]["files"][0]["provenance"]["mode"], "legacy-source-match")
            (package / "build.rs").write_bytes(b"different")
            with self.assertRaisesRegex(ValueError, r"example-1\.0\.0 build\.rs: expected [0-9a-f]{40}, observed [0-9a-f]{40}"):
                collect(metadata, registry, lock, [], {("example", "1.0.0"): entry}, sources)


if __name__ == "__main__":
    unittest.main()
