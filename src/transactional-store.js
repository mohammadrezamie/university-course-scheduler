"use strict";

// Local synthetic reference adapter. Not a hosted service or an Apps Script dependency.
const { DatabaseSync } = require("node:sqlite");
const { openSync, closeSync, lstatSync } = require("node:fs");
const { createHash } = require("node:crypto");

const SCHEMA_VERSION = 1;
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

function assertVersion(db) {
  const version = db.prepare("PRAGMA user_version").get().user_version;
  if (version !== SCHEMA_VERSION) {
    throw failure("UNSUPPORTED_SCHEMA", "Unsupported database schema; no automatic reset or migration.");
  }
}

function readSnapshot(db, codec) {
  assertVersion(db);
  const row = db.prepare("SELECT revision, payload, checksum FROM snapshot WHERE id = 1").get();
  if (!row || !Number.isSafeInteger(row.revision) || row.revision < 0 ||
      typeof row.payload !== "string" || Buffer.byteLength(row.payload, "utf8") > MAX_PAYLOAD_BYTES ||
      digest(row.payload) !== row.checksum) {
    throw failure("CORRUPT_STORE", "Snapshot missing or integrity check failed.");
  }
  return { revision: row.revision, api: codec.decode(row.payload) };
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
        PRAGMA user_version = 1;
      `);
      db.prepare("INSERT INTO snapshot VALUES (1, 0, ?, ?)").run(payload, digest(payload));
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

module.exports = { initializeSnapshotStore, openSnapshotStore, SCHEMA_VERSION };
