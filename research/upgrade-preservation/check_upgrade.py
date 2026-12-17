"""Compare two stopped, private SQLite trial snapshots; never modify either."""
import argparse
from collections import Counter
from contextlib import closing
import hashlib
import os
from pathlib import Path
import sqlite3
import stat
import struct


class Refusal(Exception):
    pass


def require(ok):
    if not ok:
        raise Refusal()


def fingerprint(path):
    require(path.is_absolute() and path.resolve(strict=True) == path)
    parent = path.parent.stat()
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_nlink == 1)
    require(info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o600)
    require(parent.st_uid == os.getuid() and stat.S_IMODE(parent.st_mode) == 0o700)
    require(all(not os.path.lexists(str(path) + suffix)
                for suffix in ('-wal', '-shm', '-journal')))
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def connect(path):
    db = sqlite3.connect(path.as_uri() + '?mode=ro&immutable=1', uri=True)
    db.execute('PRAGMA trusted_schema=OFF')
    db.execute('PRAGMA query_only=ON')
    require(db.execute('PRAGMA integrity_check').fetchall() == [('ok',)])
    require(db.execute('PRAGMA foreign_key_check').fetchone() is None)
    return db


def objects(db):
    return {(kind, name): sql for kind, name, sql in db.execute(
        "SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'")}


def columns(db, table):
    return db.execute('PRAGMA table_xinfo(' + quote(table) + ')').fetchall()


def row_digest(row):
    h = hashlib.sha256()
    for value in row:
        if value is None:
            tag, data = b'n', b''
        elif isinstance(value, int):
            tag, data = b'i', str(value).encode('ascii')
        elif isinstance(value, float):
            tag, data = b'f', struct.pack('>d', value)
        elif isinstance(value, str):
            tag, data = b't', value.encode('utf-8')
        elif isinstance(value, bytes):
            tag, data = b'b', value
        else:
            raise Refusal()
        h.update(tag + len(data).to_bytes(8, 'big') + data)
    return h.digest()


def rows(db, table, names):
    sql = 'SELECT ' + ','.join(map(quote, names)) + ' FROM ' + quote(table)
    return Counter(row_digest(row) for row in db.execute(sql))


def compare(before, after, expected):
    old_stamp, new_stamp = fingerprint(before), fingerprint(after)
    require(old_stamp[:2] != new_stamp[:2])
    with closing(connect(before)) as old, closing(connect(after)) as new:
        left, right = objects(old), objects(new)
        require(left.keys() <= right.keys() and ('table', 'migrations') in left)
        for (kind, name), sql in left.items():
            if kind != 'table':
                require(right[kind, name] == sql)
                continue
            # Only ordinary tables and appended columns; virtual tables are not supported.
            require(sql and sql.upper().startswith('CREATE TABLE'))
            previous, current = columns(old, name), columns(new, name)
            require(previous and current[:len(previous)] == previous)
            require(all(column[6] == 0 for column in previous + current))
            names = [column[1] for column in previous]
            a, b = rows(old, name, names), rows(new, name, names)
            if name == 'migrations':
                require('migration' in names and not (a - b))
                old_names = [r[0] for r in old.execute('SELECT migration FROM migrations ORDER BY migration')]
                new_names = [r[0] for r in new.execute('SELECT migration FROM migrations ORDER BY migration')]
                require(all(isinstance(x, str) for x in old_names + new_names))
                require(len(set(new_names)) == len(new_names))
                require(new_names == old_names + expected)
            else:
                require(a == b)
    require(fingerprint(before) == old_stamp and fingerprint(after) == new_stamp)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('before', type=Path)
    parser.add_argument('after', type=Path)
    parser.add_argument('--expect-migration', action='append', required=True)
    args = parser.parse_args()
    try:
        compare(args.before, args.after, args.expect_migration)
    except (Refusal, OSError, sqlite3.Error, ValueError, UnicodeError):
        print('REFUSED: trial preservation checks did not pass; keep writes closed.')
        return 1
    print('PASS: existing row values and checked schema metadata preserved; no activation approval.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
