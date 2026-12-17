"""Synthetic additive-upgrade and refusal tests for strict offline reconciliation."""
from contextlib import closing
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/scoped_upgrade_reconcile.py"
sys.path.insert(0, str(SCRIPT.parent))
from scoped_upgrade_reconcile import reconcile, row_digest


class UpgradeReconciliation(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name).resolve()
        self.before, self.after = root / "before.sqlite", root / "after.sqlite"
        with closing(sqlite3.connect(self.before)) as db:
            db.executescript("""
                CREATE TABLE migrations(id INTEGER PRIMARY KEY, name TEXT);
                CREATE TABLE auth_accounts(id TEXT PRIMARY KEY, active INTEGER);
                CREATE TABLE auth_sessions(id TEXT PRIMARY KEY);
                CREATE TABLE scope_spaces(id TEXT PRIMARY KEY);
                CREATE TABLE scope_terms(id TEXT PRIMARY KEY);
                CREATE TABLE scope_memberships(id TEXT PRIMARY KEY);
                CREATE TABLE scope_files(id TEXT PRIMARY KEY REFERENCES scope_spaces(id));
                CREATE TABLE scope_events(id TEXT PRIMARY KEY, history TEXT);
                CREATE TABLE records(value);
                INSERT INTO migrations VALUES(1,'first');
                INSERT INTO auth_accounts VALUES('synthetic',1);
                INSERT INTO auth_sessions VALUES('old-session');
                INSERT INTO scope_spaces VALUES('fictional');
                INSERT INTO scope_files VALUES('fictional');
                INSERT INTO scope_events VALUES('event','history');
                INSERT INTO records VALUES(NULL), (''), (0), ('0'), (X'30'), ('duplicate'), ('duplicate');
            """)
        self.before.chmod(0o600)
        shutil.copyfile(self.before, self.after)
        self.after.chmod(0o600)
        self.edit("DELETE FROM auth_sessions; INSERT INTO migrations VALUES(2,'second');"
                  "ALTER TABLE records ADD COLUMN added TEXT; CREATE TABLE extra(id INTEGER);")

    def edit(self, sql):
        with closing(sqlite3.connect(self.after)) as db:
            db.executescript(sql)

    def test_additive_upgrade_no_write(self):
        original = self.before.read_bytes(), self.after.read_bytes()
        reconcile(self.before, self.after)
        self.assertEqual(original, (self.before.read_bytes(), self.after.read_bytes()))
        result = subprocess.run([sys.executable, str(SCRIPT), str(self.before), str(self.after),
                                 "--isolated-stopped-copies"], capture_output=True, check=True)
        self.assertNotIn(b"synthetic", result.stdout)

    def test_same_count_mutation_and_duplicate_loss(self):
        self.edit("UPDATE records SET value='changed' WHERE rowid=6;")
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)

    def test_history_loss(self):
        self.edit("DELETE FROM scope_events;")
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)

    def test_removed_column(self):
        self.edit("ALTER TABLE scope_events DROP COLUMN history;")
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)

    def test_migration_journal_rewrite(self):
        self.edit("UPDATE migrations SET name='rewritten' WHERE id=1;")
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)

    def test_session_survives(self):
        self.edit("INSERT INTO auth_sessions VALUES('old-session');")
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)

    def test_foreign_key_failure(self):
        self.edit("INSERT INTO scope_files VALUES('missing');")
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)

    def test_sidecar_and_permissions(self):
        sidecar = Path(str(self.after) + "-wal")
        sidecar.touch()
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)
        sidecar.unlink()
        self.after.chmod(0o644)
        with self.assertRaises(ValueError):
            reconcile(self.before, self.after)

    def test_distinct_copies_required(self):
        with self.assertRaises(ValueError):
            reconcile(self.before, self.before)

    def test_row_types_and_boundaries(self):
        self.assertEqual(len({row_digest((x,)) for x in (None, "", 0, "0", b"0", 0.0)}), 6)
        self.assertNotEqual(row_digest(("ab", "c")), row_digest(("a", "bc")))


if __name__ == "__main__":
    unittest.main()
