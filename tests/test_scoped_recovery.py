import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "deploy/scoped"))
from recovery import publish, envelope, backup_destinations


class Recovery(unittest.TestCase):
    def test_backup_destinations_refuse_occupied_outputs_before_writer(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            archive = root / "local.enc"
            remote = root / "remote.enc"
            receipt = archive.with_name("local.enc.sha256")
            self.assertEqual(backup_destinations(archive, remote), receipt)
            for path in (archive, remote, receipt):
                with self.subTest(path=path.name):
                    path.write_bytes(b"existing")
                    with self.assertRaises(ValueError):
                        backup_destinations(archive, remote)
                    self.assertEqual(path.read_bytes(), b"existing")
                    path.unlink()
                    path.symlink_to(root / "absent")
                    with self.assertRaises(ValueError):
                        backup_destinations(archive, remote)
                    self.assertTrue(path.is_symlink())
                    path.unlink()
                    path.mkdir()
                    with self.assertRaises(ValueError):
                        backup_destinations(archive, remote)
                    path.rmdir()
            self.assertEqual(backup_destinations(archive, remote), receipt)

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
