"use strict";

const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { randomBytes, createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { createDemoBackupCodec } = require("../src/demo-backup");
const { createMultiTermDemoApi } = require("../src/demo-api");
const { initializeSnapshotStore, openSnapshotStore, exportSnapshotRecord,
  prepareSnapshotMigration, applySnapshotMigration } = require("../src/transactional-store");
const { createEncryptedBackup, verifyEncryptedBackup, restoreEncryptedBackup } = require("../src/encrypted-backup");
const deps = Object.assign({}, ...[
  "slot-rules", "sheets-adapter", "scheduler", "intake", "assignment-service",
  "proposal-service", "quality", "quality-sheets-adapter", "quality-intake",
  "planner", "student-export", "export-files", "academic-scope", "education-report"
].map(name => require("../src/" + name)));
const codec = createDemoBackupCodec({
  stableJson: deps.stableJson, restore: payload => createMultiTermDemoApi(deps, payload)
});
const dir = mkdtempSync(join(tmpdir(), "vahedchin-encrypted-"));
const file = name => join(dir, name);
const key = randomBytes(32);
let n = 0;
const check = (label, fn) => { fn(); n++; console.log("ok - " + label); };
let store;
try {
  const source = file("source.sqlite"), backup = file("first.vchbackup");
  const api = createMultiTermDemoApi(deps);
  const term = api.schedulerPilotTerms()[0];
  const archived = api.schedulerAcademicSave(term, { action:"createTerm", name:"Synthetic archive marker" }).id;
  api.schedulerAcademicSave(archived, { action:"archiveTerm" });
  store = initializeSnapshotStore(source, codec, api);
  assert.equal(store.commit(0, api), 1);
  const original = exportSnapshotRecord(source, codec);
  let manifest;
  check("encrypted backup verifies without exposing payload", () => {
    manifest = createEncryptedBackup(source, backup, key, codec);
    assert.deepEqual(verifyEncryptedBackup(backup, key, codec), manifest);
    assert.equal(manifest.revision, 1);
    assert.equal(manifest.checksum, original.checksum);
    assert.equal(Object.hasOwn(manifest, "payload"), false);
    assert.equal(readFileSync(backup).includes(Buffer.from("Synthetic archive marker")), false);
  });
  check("repeated backups use independent random nonces", () => {
    const second = file("second.vchbackup");
    createEncryptedBackup(source, second, key, codec);
    assert.notDeepEqual(readFileSync(backup).subarray(8,20), readFileSync(second).subarray(8,20));
  });
  check("existing backup and source are never overwritten", () => {
    const before = readFileSync(backup);
    assert.throws(() => createEncryptedBackup(source, backup, key, codec), { code:"EEXIST" });
    assert.throws(() => createEncryptedBackup(source, source, key, codec), { code:"EEXIST" });
    assert.deepEqual(readFileSync(backup), before);
    assert.deepEqual(exportSnapshotRecord(source, codec), original);
  });
  check("wrong key and invalid key fail before destination creation", () => {
    const target = file("wrong.sqlite");
    assert.throws(() => restoreEncryptedBackup(backup, target, randomBytes(32), codec), {code:"BACKUP_AUTH_FAILED"});
    assert.throws(() => restoreEncryptedBackup(backup, target, Buffer.alloc(31), codec), {code:"INVALID_BACKUP_KEY"});
    assert.equal(existsSync(target), false);
  });
  check("ciphertext, nonce and tag tampering fail authentication", () => {
    for (const index of [8, 20, readFileSync(backup).length - 1]) {
      const altered = readFileSync(backup);
      altered[index] ^= 1;
      const bad = file("altered-" + index);
      writeFileSync(bad, altered);
      assert.throws(() => restoreEncryptedBackup(bad, file("never.sqlite"), key, codec), {code:"BACKUP_AUTH_FAILED"});
      assert.equal(existsSync(file("never.sqlite")), false);
    }
  });
  check("unknown format and truncated backup are rejected", () => {
    const bad = readFileSync(backup); bad[0] ^= 1;
    writeFileSync(file("magic"), bad);
    writeFileSync(file("short"), bad.subarray(0, 20));
    for (const name of ["magic", "short"]) {
      assert.throws(() => restoreEncryptedBackup(file(name), file("never.sqlite"), key, codec), {code:"INVALID_BACKUP"});
      assert.equal(existsSync(file("never.sqlite")), false);
    }
  });
  check("isolated restoration preserves full snapshot and journal", () => {
    const target = file("recovered.sqlite");
    assert.deepEqual(restoreEncryptedBackup(backup, target, key, codec), manifest);
    assert.deepEqual(exportSnapshotRecord(target, codec), original);
    const restored = openSnapshotStore(target, codec);
    try {
      assert.equal(restored.read().api.schedulerSession(archived).archived, true);
      assert.equal(restored.commit(1, restored.read().api), 2);
    } finally { restored.close(); }
    assert.equal(store.read().revision, 1);
  });
  check("restore refuses existing destination", () => {
    assert.throws(() => restoreEncryptedBackup(backup, source, key, codec), {code:"EEXIST"});
    assert.deepEqual(exportSnapshotRecord(source, codec), original);
  });
  check("backup stays at accepted revision after later source writes", () => {
    assert.equal(store.commit(1, store.read().api), 2);
    const target = file("old.sqlite");
    restoreEncryptedBackup(backup, target, key, codec);
    assert.equal(exportSnapshotRecord(target, codec).revision, 1);
    assert.equal(store.read().revision, 2);
  });
  check("schema 1 encrypted recovery and migrated journal roundtrip", () => {
    const legacy = file("legacy.sqlite");
    const db = new DatabaseSync(legacy);
    try {
      db.exec("CREATE TABLE snapshot (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>=0), payload TEXT NOT NULL, checksum TEXT NOT NULL) STRICT; PRAGMA user_version=1;");
      db.prepare("INSERT INTO snapshot VALUES(1,7,?,?)").run(original.payload, createHash("sha256").update(original.payload).digest("hex"));
    } finally { db.close(); }
    const legacyBackup = file("legacy.vchbackup"), recovered = file("legacy-copy.sqlite");
    createEncryptedBackup(legacy, legacyBackup, key, codec);
    restoreEncryptedBackup(legacyBackup, recovered, key, codec);
    assert.deepEqual(exportSnapshotRecord(recovered, codec), exportSnapshotRecord(legacy, codec));
    const rehearsalBackup = file("rehearsal-backup.sqlite"), trial = file("trial.sqlite");
    prepareSnapshotMigration(recovered, rehearsalBackup, trial, codec);
    applySnapshotMigration(recovered, rehearsalBackup, trial, codec);
    const migrated = exportSnapshotRecord(recovered, codec);
    assert.equal(migrated.journal.from_version, 1);
    const migratedBackup = file("migrated.vchbackup"), migratedCopy = file("migrated-copy.sqlite");
    createEncryptedBackup(recovered, migratedBackup, key, codec);
    restoreEncryptedBackup(migratedBackup, migratedCopy, key, codec);
    assert.deepEqual(exportSnapshotRecord(migratedCopy, codec), migrated);
  });
  console.log(n + " encrypted backup checks passed");
} finally { store?.close(); key.fill(0); rmSync(dir, {recursive:true, force:true}); }
