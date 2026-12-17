"""Strict read-only reconciliation of two stopped, isolated SQLite upgrade copies.

Not a migration, backup, live-store check, or release approval. Never prints rows.
"""
import argparse
from collections import Counter
from contextlib import closing
import hashlib
import os
from pathlib import Path
import sqlite3
import stat
import struct

MAX_FILE = 64 * 1024**2
MAX_ROWS = 500_000
ANCHORS = {"migrations", "auth_accounts", "auth_sessions", "scope_spaces",
           "scope_terms", "scope_memberships", "scope_files", "scope_events"}


def require(condition):
    if not condition:
        raise ValueError("Upgrade reconciliation refused")


def identity(path):
    require(path.is_absolute() and path.resolve(strict=True) == path)
    parent = path.parent.lstat()
    info = path.lstat()
    require(stat.S_ISDIR(parent.st_mode) and parent.st_uid == os.geteuid()
            and stat.S_IMODE(parent.st_mode) == 0o700)
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.geteuid()
            and stat.S_IMODE(info.st_mode) == 0o600 and info.st_nlink == 1
            and 0 < info.st_size <= MAX_FILE)
    require(not any(os.path.lexists(str(path) + suffix)
                    for suffix in ("-wal", "-shm", "-journal")))
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def tables(db):
    result = {}
    for schema, name, kind, *_ in db.execute("PRAGMA table_list"):
        if schema != "main" or name.startswith("sqlite_"):
            continue
        if kind == "view":
            continue
        require(kind == "table")
        columns = tuple(row[1] for row in db.execute("PRAGMA table_xinfo(" + quote(name) + ")"))
        require(columns)
        result[name] = columns
    require(ANCHORS <= result.keys())
    return result


def row_digest(row):
    # Typed, length-delimited representation; NULL, blank, zero, text and
    # bytes are different. Hashes are transient, never emitted or persisted.
    h = hashlib.sha256()
    for value in row:
        if value is None:
            tag, data = b"N", b""
        elif isinstance(value, int):
            tag, data = b"I", struct.pack(">q", value)
        elif isinstance(value, float):
            tag, data = b"R", struct.pack(">d", value)
        elif isinstance(value, str):
            tag, data = b"T", value.encode("utf-8")
        else:
            require(isinstance(value, bytes))
            tag, data = b"B", value
        h.update(tag)
        h.update(struct.pack(">Q", len(data)))
        h.update(data)
    return h.digest()


def rows(db, name, columns):
    counts = Counter()
    query = "SELECT " + ", ".join(map(quote, columns)) + " FROM " + quote(name)
    for count, row in enumerate(db.execute(query), 1):
        require(count <= MAX_ROWS)
        counts[row_digest(row)] += 1
    return counts


def open_copy(path):
    db = sqlite3.connect(path.as_uri() + "?mode=ro&immutable=1", uri=True)
    try:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        require(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)])
        require(db.execute("PRAGMA foreign_key_check").fetchone() is None)
        return db
    except BaseException:
        db.close()
        raise


def reconcile(before, after):
    first, second = identity(before), identity(after)
    require(first[:2] != second[:2])
    with closing(open_copy(before)) as old, closing(open_copy(after)) as new:
        old_tables, new_tables = tables(old), tables(new)
        require(old_tables.keys() <= new_tables.keys())
        for name, columns in old_tables.items():
            require(set(columns) <= set(new_tables[name]))
            if name == "auth_sessions":
                # A maintenance restart must not carry active sessions forward.
                require(new.execute("SELECT 1 FROM auth_sessions LIMIT 1").fetchone() is None)
                continue
            original, upgraded = rows(old, name, columns), rows(new, name, columns)
            if name == "migrations":
                require(not (original - upgraded))
            else:
                require(original == upgraded)
    require(identity(before) == first and identity(after) == second)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--isolated-stopped-copies", action="store_true", required=True)
    args = parser.parse_args()
    try:
        reconcile(args.before, args.after)
    except (OSError, ValueError, sqlite3.Error, UnicodeError, OverflowError):
        parser.exit(1, "Upgrade reconciliation refused; keep writes closed and inspect privately.\n")
    print("Strict offline row reconciliation passed; separate release checks remain required.")


if __name__ == "__main__":
    main()
