import sys
import tempfile
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_notices import collect, REGISTRY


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


if __name__ == "__main__":
    unittest.main()
