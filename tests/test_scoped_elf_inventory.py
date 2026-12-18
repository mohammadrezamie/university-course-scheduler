"""ELF evidence fixtures; no executable code is run."""
import hashlib
import struct
from pathlib import Path
import tempfile
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from scoped_elf_inventory import inventory


class ElfInventory(unittest.TestCase):
    def test_sections_and_malformed_bounds(self):
        names = b"\0.text\0.shstrtab\0.bss\0"
        data = bytearray(512)
        data[:6] = b"\x7fELF\x02\x01"
        data[18:20] = b"\x3e\x00"
        struct.pack_into("<Q", data, 40, 256)
        struct.pack_into("<HHH", data, 58, 64, 4, 2)
        data[64:68] = b"test"
        data[80:80 + len(names)] = names
        struct.pack_into("<IIQQQQIIQQ", data, 320, 1, 1, 6, 4096, 64, 4, 0, 0, 1, 0)
        struct.pack_into("<IIQQQQIIQQ", data, 384, 7, 3, 0, 0, 80, len(names), 0, 0, 1, 0)
        struct.pack_into("<IIQQQQIIQQ", data, 448, 17, 8, 3, 8192, 600, 32, 0, 0, 1, 0)
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "fixture"
            path.write_bytes(data)
            result = inventory(path)
            self.assertEqual(result["binarySha256"], hashlib.sha256(data).hexdigest())
            self.assertEqual([s["name"] for s in result["sections"]], [".text", ".shstrtab", ".bss"])
            self.assertEqual(result["sections"][0]["sha256"], hashlib.sha256(b"test").hexdigest())
            self.assertIsNone(result["sections"][2]["sha256"])
            data[64:68] = b"next"
            path.write_bytes(data)
            self.assertNotEqual(inventory(path)["sections"][0]["sha256"], result["sections"][0]["sha256"])
            struct.pack_into("<Q", data, 320 + 24, 510)
            path.write_bytes(data)
            with self.assertRaises(ValueError):
                inventory(path)


if __name__ == "__main__":
    unittest.main()
