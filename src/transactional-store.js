"use strict";

// Local synthetic reference adapter. Not a hosted service or an Apps Script dependency.
const { DatabaseSync } = require("node:sqlite");
const { openSync, closeSync, lstatSync } = require("node:fs");
const { createHash } = require("node:crypto");

const SCHEMA_VERSION = 2;
const MAX_PAYLOAD_BYTES = 48_004_000;
const digest = text => createHash("sha256").update(text, "utf8").digest("hex");

function failure(code, message) {
  return Object.assign(new Error(message), { code });
}

function checkPath(file) {
  if (typeof file !== "string" || !file || file === ":memory:" || file.startsWith("file:")) {
    throw failure("INVALID_PATH", "A private on-disk database path is required.");
  }
}

function checkCodec(codec) {
  if (!codec || typeof codec.encode !== "function" || typeof codec.decode !== "function") {
    throw new TypeError("A validating snapshot codec is required.");
  }
}

function encode(codec, api) {
  const payload = codec.encode(api);
  if (typeof payload !== "string" || Buffer.byteLength(payload, "utf8") > MAX_PAYLOAD_BYTES) {
    throw failure("INVALID_PAYLOAD", "Invalid snapshot size or type.");
  }
  codec.decode(payload);
  return payload;
}

function transaction(db, work) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = work();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch { /* preserve original failure */ }
    throw error;
  }
}

function configure(db) {
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL; PRAGMA trusted_schema = OFF;");
}

function schemaVersion(db) {
  return db.prepare("PRAGMA user_version").get().user_version;
}

function assertVersion(db, expected = SCHEMA_VERSION) {
  if (schemaVersion(db) !== expected) {
    throw failure("UNSUPPORTED_SCHEMA", "Unsupported database schema; no automatic reset or migration.");
  }
}

function readSnapshot(db, codec, expected = SCHEMA_VERSION) {
  assertVersion(db, expected);
  if (expected === 2) verifyJournal(db);
  const row = db.prepare("SELECT revision, payload, checksum FROM snapshot WHERE id = 1").get();
  if (!row || !Number.isSafeInteger(row.revision) || row.revision < 0 ||
      typeof row.payload !== "string" || Buffer.byteLength(row.payload, "utf8") > MAX_PAYLOAD_BYTES ||
      digest(row.payload) !== row.checksum) {
    throw failure("CORRUPT_STORE", "Snapshot missing or integrity check failed.");
  }
  return { revision: row.revision, checksum: row.checksum, api: codec.decode(row.payload) };
}

// Version 2 adds an additive, transactionally recorded migration journal.
// An initialization entry (0 -> 2) differs from an upgrade entry (1 -> 2).
function createJournal(db, from, snapshot) {
  db.exec(`
    CREATE TABLE schema_migrations (
      to_version INTEGER PRIMARY KEY CHECK (to_version = 2),
      from_version INTEGER NOT NULL CHECK (from_version IN (0, 1)),
      applied_at TEXT NOT NULL,
      source_revision INTEGER NOT NULL CHECK (source_revision >= 0),
      source_checksum TEXT NOT NULL CHECK (length(source_checksum) = 64)
    ) STRICT;
  `);
  db.prepare("INSERT INTO schema_migrations VALUES (2, ?, ?, ?, ?)")
    .run(from, new Date().toISOString(), snapshot.revision, snapshot.checksum);
  db.exec("PRAGMA user_version = 2");
}

function verifyJournal(db) {
  const rows = db.prepare("SELECT * FROM schema_migrations").all();
  const entry = rows[0];
  if (rows.length !== 1 || entry.to_version !== 2 ||
      ![0, 1].includes(entry.from_version) ||
      !Number.isSafeInteger(entry.source_revision) || entry.source_revision < 0 ||
      !/^[a-f0-9]{64}$/.test(entry.source_checksum) ||
      typeof entry.applied_at !== "string" || !Number.isFinite(Date.parse(entry.applied_at))) {
    throw failure("INVALID_JOURNAL", "Invalid schema migration journal.");
  }
  return entry;
}

function openExisting(file, readOnly = false) {
  checkPath(file);
  if (!lstatSync(file).isFile()) throw failure("INVALID_PATH", "Not a regular database file.");
  const db = new DatabaseSync(file, { readOnly });
  try {
    if (readOnly) db.exec("PRAGMA busy_timeout = 5000; PRAGMA trusted_schema = OFF;");
    else configure(db);
    return db;
  } catch (error) { db.close(); throw error; }
}

function inspect(file, codec, version) {
  const db = openExisting(file, true);
  try {
    const integrity = db.prepare("PRAGMA quick_check").all();
    if (integrity.length !== 1 || integrity[0].quick_check !== "ok") {
      throw failure("CORRUPT_STORE", "Database integrity check failed.");
    }
    const snapshot = readSnapshot(db, codec, version);
    return { revision: snapshot.revision, checksum: snapshot.checksum,
      journal: version === 2 ? verifyJournal(db) : null };
  } finally { db.close(); }
}

function sameSnapshot(a, b) {
  return a.revision === b.revision && a.checksum === b.checksum;
}

// SQLite creates a transaction-consistent copy, not a raw filesystem copy of a live DB.
// Exclusive reservation prevents overwriting any existing backup, trial or source path.
function copyDatabase(source, destination) {
  checkPath(destination);
  const db = openExisting(source, true);
  try {
    const fd = openSync(destination, "wx", 0o600);
    closeSync(fd);
    db.prepare("VACUUM INTO ?").run(destination);
  } finally { db.close(); }
}

function migrateV1(file, codec, expected) {
  const db = openExisting(file);
  try {
    return transaction(db, () => {
      if (schemaVersion(db) === 2) {
        const current = readSnapshot(db, codec);
        const journal = verifyJournal(db);
        if (!sameSnapshot(current, expected) || journal.from_version !== 1 ||
            journal.source_revision !== expected.revision || journal.source_checksum !== expected.checksum) {
          throw failure("STALE_MIGRATION", "Existing migration does not match the reviewed snapshot.");
        }
        return { changed: false, revision: current.revision };
      }
      const before = readSnapshot(db, codec, 1);
      if (!sameSnapshot(before, expected)) {
        throw failure("STALE_MIGRATION", "Source changed after backup; prepare a new rehearsal.");
      }
      createJournal(db, 1, before);
      const after = readSnapshot(db, codec);
      if (!sameSnapshot(before, after)) {
        throw failure("MIGRATION_DATA_CHANGED", "Migration unexpectedly changed snapshot data.");
      }
      return { changed: true, revision: after.revision };
    });
  } finally { db.close(); }
}

// Synthetic maintenance only. Use separate, access-controlled paths.
// A failed preparation may leave copies for inspection; never silently replace them.
function prepareSnapshotMigration(source, backup, trial, codec) {
  checkCodec(codec);
  inspect(source, codec, 1);
  copyDatabase(source, backup);
  const saved = inspect(backup, codec, 1);
  copyDatabase(backup, trial);
  migrateV1(trial, codec, saved);
  const rehearsed = inspect(trial, codec, 2);
  if (!sameSnapshot(saved, rehearsed)) throw failure("MIGRATION_DATA_CHANGED", "Rehearsal differs from backup.");
  return { from: 1, to: 2, revision: saved.revision, checksum: saved.checksum };
}

function applySnapshotMigration(source, backup, trial, codec) {
  checkCodec(codec);
  const saved = inspect(backup, codec, 1);
  const rehearsed = inspect(trial, codec, 2);
  if (!sameSnapshot(saved, rehearsed) || rehearsed.journal.from_version !== 1 ||
      rehearsed.journal.source_revision !== saved.revision ||
      rehearsed.journal.source_checksum !== saved.checksum) {
    throw failure("INVALID_REHEARSAL", "Verified backup and rehearsal do not match.");
  }
  return migrateV1(source, codec, saved);
}

// Recover to a new file only. Never overwrite the source or restore a raw live file.
function restoreSnapshotCopy(backup, destination, codec, version = SCHEMA_VERSION) {
  checkCodec(codec);
  if (![1, 2].includes(version)) throw failure("UNSUPPORTED_SCHEMA", "Unsupported recovery schema.");
  const before = inspect(backup, codec, version);
  copyDatabase(backup, destination);
  const after = inspect(destination, codec, version);
  if (!sameSnapshot(before, after) ||
      JSON.stringify(before.journal) !== JSON.stringify(after.journal)) {
    throw failure("RESTORE_MISMATCH", "Recovered copy differs from backup.");
  }
  return { version, revision: after.revision, checksum: after.checksum };
}

// Initialization is explicit and exclusively reserves a new path. Never overwrite an existing file.
// Use a private, access-controlled directory; the database is not encrypted by this adapter.
function initializeSnapshotStore(file, codec, initialApi) {
  checkPath(file);
  checkCodec(codec);
  const payload = encode(codec, initialApi);
  const fd = openSync(file, "wx", 0o600);
  closeSync(fd);
  const db = new DatabaseSync(file);
  try {
    configure(db);
    transaction(db, () => {
      db.exec(`
        CREATE TABLE snapshot (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          revision INTEGER NOT NULL CHECK (revision >= 0),
          payload TEXT NOT NULL,
          checksum TEXT NOT NULL
        ) STRICT;
      `);
      db.prepare("INSERT INTO snapshot VALUES (1, 0, ?, ?)").run(payload, digest(payload));
      createJournal(db, 0, { revision: 0, checksum: digest(payload) });
    });
  } finally {
    db.close();
  }
  // An interrupted initialization may leave an invalid file; opening must reject it.
  return openSnapshotStore(file, codec);
}

function openSnapshotStore(file, codec) {
  checkPath(file);
  checkCodec(codec);
  // Missing stores and symlinks are rejected rather than initialized.
  if (!lstatSync(file).isFile()) throw failure("INVALID_PATH", "Not a regular database file.");
  const db = new DatabaseSync(file);
  try {
    configure(db);
    readSnapshot(db, codec);
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    read() { return readSnapshot(db, codec); },
    commit(expectedRevision, nextApi) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
        throw failure("INVALID_REVISION", "A valid expected revision is required.");
      }
      const payload = encode(codec, nextApi);
      return transaction(db, () => {
        const current = readSnapshot(db, codec);
        if (current.revision !== expectedRevision) {
          throw failure("STALE_REVISION", "Snapshot changed; reload before saving.");
        }
        if (current.revision >= Number.MAX_SAFE_INTEGER) {
          throw failure("REVISION_EXHAUSTED", "Revision limit reached.");
        }
        const revision = current.revision + 1;
        const result = db.prepare(
          "UPDATE snapshot SET revision = ?, payload = ?, checksum = ? WHERE id = 1 AND revision = ?"
        ).run(revision, payload, digest(payload), expectedRevision);
        if (result.changes !== 1) throw failure("STALE_REVISION", "Snapshot changed.");
        return revision;
      });
    },
    close() { db.close(); }
  };
}

// Logical recovery record: preserve the exact stored payload, revision, and schema journal.
// This is sensitive plaintext in process memory; never log or publish it.
function exportSnapshotRecord(file, codec) {
  checkCodec(codec);
  const db = openExisting(file, true);
  try {
    db.exec("BEGIN");
    try {
      const version = schemaVersion(db);
      if (![1, 2].includes(version)) throw failure("UNSUPPORTED_SCHEMA", "Unsupported backup schema.");
      const snapshot = readSnapshot(db, codec, version);
      const { payload } = db.prepare("SELECT payload FROM snapshot WHERE id = 1").get();
      const journal = version === 2 ? { ...verifyJournal(db) } : null;
      const record = { version, revision: snapshot.revision, checksum: snapshot.checksum, payload, journal };
      db.exec("COMMIT");
      return record;
    } catch (error) {
      try { db.exec("ROLLBACK"); } catch { /* preserve original failure */ }
      throw error;
    }
  } finally { db.close(); }
}

function validateSnapshotRecord(record, codec) {
  checkCodec(codec);
  if (!record || ![1, 2].includes(record.version) ||
      !Number.isSafeInteger(record.revision) || record.revision < 0 ||
      typeof record.payload !== "string" ||
      Buffer.byteLength(record.payload, "utf8") > MAX_PAYLOAD_BYTES ||
      record.checksum !== digest(record.payload)) {
    throw failure("INVALID_BACKUP_RECORD", "Invalid recovery record.");
  }
  const j = record.journal;
  if (record.version === 1 ? j !== null :
      (!j || j.to_version !== 2 || ![0, 1].includes(j.from_version) ||
      !Number.isSafeInteger(j.source_revision) || j.source_revision < 0 ||
      j.source_revision > record.revision ||
      (j.from_version === 0 && j.source_revision !== 0) ||
      (j.source_revision === record.revision && j.source_checksum !== record.checksum) ||
      !/^[a-f0-9]{64}$/.test(j.source_checksum) ||
      typeof j.applied_at !== "string" || !Number.isFinite(Date.parse(j.applied_at)))) {
    throw failure("INVALID_BACKUP_RECORD", "Invalid recovery journal.");
  }
  codec.decode(record.payload);
}

// Restore a logical record only into a new private file. Never replace an active database.
function restoreSnapshotRecord(file, codec, record) {
  checkPath(file);
  validateSnapshotRecord(record, codec);
  const fd = openSync(file, "wx", 0o600);
  closeSync(fd);
  const db = new DatabaseSync(file);
  try {
    configure(db);
    transaction(db, () => {
      db.exec(`
        CREATE TABLE snapshot (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          revision INTEGER NOT NULL CHECK (revision >= 0),
          payload TEXT NOT NULL,
          checksum TEXT NOT NULL
        ) STRICT;
      `);
      db.prepare("INSERT INTO snapshot VALUES (1, ?, ?, ?)")
        .run(record.revision, record.payload, record.checksum);
      if (record.version === 2) {
        const j = record.journal;
        createJournal(db, j.from_version, { revision: j.source_revision, checksum: j.source_checksum });
        db.prepare("UPDATE schema_migrations SET applied_at = ? WHERE to_version = 2").run(j.applied_at);
      } else db.exec("PRAGMA user_version = 1");
      readSnapshot(db, codec, record.version);
    });
  } finally { db.close(); }
  const recovered = exportSnapshotRecord(file, codec);
  if (recovered.version !== record.version || !sameSnapshot(recovered, record) ||
      recovered.payload !== record.payload ||
      JSON.stringify(recovered.journal) !== JSON.stringify(record.journal)) {
    throw failure("RESTORE_MISMATCH", "Recovered snapshot differs from backup.");
  }
  return { version: recovered.version, revision: recovered.revision, checksum: recovered.checksum };
}

module.exports = { initializeSnapshotStore, openSnapshotStore, prepareSnapshotMigration,
  applySnapshotMigration, restoreSnapshotCopy, exportSnapshotRecord, validateSnapshotRecord,
  restoreSnapshotRecord, SCHEMA_VERSION };
