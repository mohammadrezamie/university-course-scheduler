import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy/scoped"))
from recovery import publish, envelope


class Recovery(unittest.TestCase):
    def test_exclusive_private_copy(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp).resolve() / "encrypted"
            publish(path, b"example")
            with self.assertRaises(FileExistsError):
                publish(path, b"replacement")
            self.assertEqual(envelope(path), b"example")
            alias = path.with_suffix(".alias")
            alias.symlink_to(path)
            with self.assertRaises(OSError):
                envelope(alias)
            alias.unlink()
            os.link(path, alias)
            with self.assertRaises(ValueError):
                envelope(path)
            alias.unlink()
            path.chmod(0o640)
            with self.assertRaises(ValueError):
                envelope(path)


if __name__ == "__main__":
    unittest.main()
