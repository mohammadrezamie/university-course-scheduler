from pathlib import Path
import sqlite3
import tempfile
import unittest
from check_upgrade import compare, Refusal


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.a = Path(self.temp.name) / 'before.db'
        self.b = Path(self.temp.name) / 'after.db'
        for path in (self.a, self.b):
            with sqlite3.connect(path) as db:
                db.executescript('CREATE TABLE migrations(migration TEXT PRIMARY KEY);'
                                 "INSERT INTO migrations VALUES ('001');"
                                 'CREATE TABLE history(id INTEGER PRIMARY KEY, label TEXT, credit REAL);'
                                 "INSERT INTO history VALUES (1,'synthetic',1.5),(2,NULL,0);"
                                 'CREATE INDEX history_label ON history(label);')
            path.chmod(0o600)
        self.edit("ALTER TABLE history ADD COLUMN detail TEXT; INSERT INTO migrations VALUES ('002');")

    def edit(self, sql):
        with sqlite3.connect(self.b) as db:
            db.executescript(sql)

    def check(self):
        compare(self.a, self.b, ['002'])

    def test_additive(self):
        self.check()

    def test_deleted_history(self):
        self.edit('DELETE FROM history WHERE id=2;')
        with self.assertRaises(Refusal): self.check()

    def test_same_count_changed_value(self):
        self.edit('UPDATE history SET label=\'different\' WHERE id=1;')
        with self.assertRaises(Refusal): self.check()

    def test_null_to_zero(self):
        self.edit('UPDATE history SET label=0 WHERE id=2;')
        with self.assertRaises(Refusal): self.check()

    def test_index_removed(self):
        self.edit('DROP INDEX history_label;')
        with self.assertRaises(Refusal): self.check()

    def test_unexpected_journal(self):
        self.edit("INSERT INTO migrations VALUES ('003');")
        with self.assertRaises(Refusal): self.check()

    def test_sidecar_refused(self):
        Path(str(self.b) + '-wal').touch()
        with self.assertRaises(Refusal): self.check()

    def test_public_file_refused(self):
        self.b.chmod(0o644)
        with self.assertRaises(Refusal): self.check()

    def test_same_file_refused(self):
        with self.assertRaises(Refusal): compare(self.a, self.a, ['002'])


if __name__ == '__main__':
    unittest.main()
