import importlib.util
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("live_host_inventory",
    Path(__file__).resolve().parents[1] / "scripts/live_host_inventory.py")
inventory = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inventory)

class InventoryTests(unittest.TestCase):
    def test_memory_excludes_swap_and_total(self):
        self.assertEqual(inventory.memory_available("MemTotal: 3000000 kB\nMemAvailable: 716800 kB\nSwapFree: 2097152 kB\n"), 716800)
        self.assertEqual(inventory.memory_available("MemTotal: 3000000 kB\n"), -1)
        self.assertEqual(inventory.memory_available("MemAvailable: 1 kB\nMemAvailable: 2 kB\n"), -1)

    def test_ports(self):
        self.assertTrue(inventory.listeners_clear(""))
        self.assertTrue(inventory.listeners_clear("LISTEN 0 128 127.0.0.1:80 0.0.0.0:*"))
        for endpoint in ("127.0.0.1:18765", "0.0.0.0:18766", "[::]:18765", "*:18766"):
            self.assertFalse(inventory.listeners_clear("LISTEN 0 128 " + endpoint + " *:*"))
        self.assertFalse(inventory.listeners_clear("unrecognized output"))

    def test_unit_state(self):
        self.assertTrue(inventory.unit_absent(1, "LoadState=not-found\nActiveState=inactive\n"))
        self.assertFalse(inventory.unit_absent(0, "LoadState=loaded\nActiveState=inactive\n"))
        self.assertFalse(inventory.unit_absent(0, "LoadState=not-found\nActiveState=active\n"))
        self.assertFalse(inventory.unit_absent(2, "LoadState=not-found\nActiveState=inactive\n"))

    def test_existing_root_refused(self):
        self.assertFalse(inventory.inspect_absent("/usr"))
        self.assertFalse(inventory.inspect_absent("relative"))

    def test_unavailable_probe_refused(self):
        self.assertFalse(inventory.safe(lambda: (_ for _ in ()).throw(OSError())))
        self.assertFalse(inventory.safe(lambda: None))

    def test_output_never_grants_activation(self):
        with patch.object(inventory, "collect", return_value={"test": True}), patch("builtins.print") as output:
            self.assertEqual(inventory.main(), 0)
            self.assertIn('"activationAllowed": false', output.call_args.args[0])
        with patch.object(inventory, "collect", return_value={"test": False}), patch("builtins.print"):
            self.assertEqual(inventory.main(), 1)

if __name__ == "__main__":
    unittest.main()
