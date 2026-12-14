"use strict";

const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, existsSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { createDemoBackupCodec } = require("../src/demo-backup");
const { createMultiTermDemoApi } = require("../src/demo-api");
const { openSnapshotStore, prepareSnapshotMigration, applySnapshotMigration,
  restoreSnapshotCopy, initializeSnapshotStore } = require("../src/transactional-store");
const deps = Object.assign({}, ...[
  "slot-rules", "sheets-adapter", "scheduler", "intake", "assignment-service",
  "proposal-service", "quality", "quality-sheets-adapter", "quality-intake",
  "planner", "student-export", "export-files", "academic-scope", "education-report"
].map(name => require("../src/" + name)));
const codec = createDemoBackupCodec({
  stableJson: deps.stableJson, restore: payload => createMultiTermDemoApi(deps, payload)
});
const dir = mkdtempSync(join(tmpdir(), "vahedchin-migration-"));
const file = name => join(dir, name + ".sqlite");
const api = createMultiTermDemoApi(deps);
const term = api.schedulerPilotTerms()[0];
const other = api.schedulerAcademicSave(term, { action: "createTerm", name: "Synthetic archive" }).id;
api.schedulerAcademicSave(other, { action: "archiveTerm" });
assert.equal(api.schedulerSession(other).archived, true);
assert.equal(api.schedulerCommand({term, action:"create", assignment:{
  course:"C01", instructor:"I01", day:"Monday", slot:"S4", room:null
}}).ok, true);
const payload = codec.encode(api);
const hash = text => createHash("sha256").update(text).digest("hex");
function withDb(path, work) {
  const db = new DatabaseSync(path);
  try { return work(db); } finally { db.close(); }
}
function legacy(path) {
  withDb(path, db => {
    db.exec(`CREATE TABLE snapshot (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      revision INTEGER NOT NULL CHECK (revision >= 0),
      payload TEXT NOT NULL, checksum TEXT NOT NULL
    ) STRICT; PRAGMA user_version = 1;`);
    db.prepare("INSERT INTO snapshot VALUES (1, 7, ?, ?)").run(payload, hash(payload));
  });
}
function inspect(path) {
  return withDb(path, db => ({
    version: db.prepare("PRAGMA user_version").get().user_version,
    row: {...db.prepare("SELECT * FROM snapshot").get()},
    journal: db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='schema_migrations'").get().n
  }));
}
let n = 0;
const check = (label, fn) => { fn(); n++; console.log("ok - " + label); };
try {
  const source = file("source"), backup = file("backup"), trial = file("trial");
  legacy(source);
  const original = inspect(source);
  check("v1 cannot be opened automatically", () => {
    assert.throws(() => openSnapshotStore(source, codec), { code: "UNSUPPORTED_SCHEMA" });
    assert.deepEqual(inspect(source), original);
  });
  const plan = prepareSnapshotMigration(source, backup, trial, codec);
  check("rehearsal copies source without altering original", () => {
    assert.deepEqual(inspect(source), original);
    assert.deepEqual(inspect(backup), original);
    assert.equal(plan.revision, 7);
    assert.equal(inspect(trial).version, 2);
    assert.deepEqual(inspect(trial).row, original.row);
  });
  check("existing backup is never overwritten", () => {
    assert.throws(() => prepareSnapshotMigration(source, backup, file("unused"), codec), { code:"EEXIST" });
    assert.deepEqual(inspect(backup), original);
    assert.equal(existsSync(file("unused")), false);
  });
  check("post-rehearsal source edit blocks migration", () => {
    withDb(source, db => db.exec("UPDATE snapshot SET revision=8"));
    assert.throws(() => applySnapshotMigration(source, backup, trial, codec), { code: "STALE_MIGRATION" });
    assert.equal(inspect(source).version, 1);
    assert.equal(inspect(source).row.revision, 8);
    withDb(source, db => db.exec("UPDATE snapshot SET revision=7"));
  });
  check("tampered rehearsal blocks migration", () => {
    withDb(trial, db => db.exec("UPDATE schema_migrations SET source_revision=6"));
    assert.throws(() => applySnapshotMigration(source, backup, trial, codec), { code:"INVALID_REHEARSAL" });
    assert.deepEqual(inspect(source), original);
    withDb(trial, db => db.exec("UPDATE schema_migrations SET source_revision=7"));
  });
  check("failed migration rolls back schema and payload", () => {
    // Deliberate conflicting table causes CREATE to fail inside migration transaction.
    withDb(source, db => db.exec("CREATE TABLE schema_migrations (dummy INTEGER)"));
    assert.throws(() => applySnapshotMigration(source, backup, trial, codec));
    assert.equal(inspect(source).version, 1);
    assert.deepEqual(inspect(source).row, original.row);
    withDb(source, db => db.exec("DROP TABLE schema_migrations"));
  });
  check("explicit migration records journal and exact data", () => {
    assert.deepEqual(applySnapshotMigration(source, backup, trial, codec), { changed:true, revision:7 });
    assert.deepEqual(inspect(source).row, original.row);
    assert.equal(inspect(source).version, 2);
    const store = openSnapshotStore(source, codec);
    try { assert.equal(codec.encode(store.read().api), payload); } finally { store.close(); }
  });
  check("unchanged migration retries are idempotent", () => {
    assert.deepEqual(applySnapshotMigration(source, backup, trial, codec), { changed:false, revision:7 });
    assert.equal(withDb(source, db => db.prepare("SELECT count(*) AS n FROM schema_migrations").get().n), 1);
  });
  check("restore legacy backup to isolated target with exact state", () => {
    const target = file("recovered");
    assert.equal(restoreSnapshotCopy(backup, target, codec, 1).revision, 7);
    assert.deepEqual(inspect(target), original);
    assert.throws(() => restoreSnapshotCopy(backup, source, codec, 1), { code:"EEXIST" });
    assert.equal(inspect(source).version, 2);
  });
  check("restore v2 copy and continue saving", () => {
    const target = file("recovered-v2");
    assert.equal(restoreSnapshotCopy(source, target, codec).revision, 7);
    const store = openSnapshotStore(target, codec);
    try {
      const current = store.read();
      assert.equal(codec.encode(current.api), payload);
      assert.equal(store.commit(current.revision, current.api), 8);
    } finally { store.close(); }
    assert.equal(inspect(source).row.revision, 7);
  });
  check("fresh schema initializes its own journal", () => {
    const target = file("fresh");
    const store = initializeSnapshotStore(target, codec, api);
    store.close();
    assert.equal(withDb(target, db => db.prepare("SELECT from_version FROM schema_migrations").get().from_version), 0);
  });
  check("corrupt backup refused without creating recovery target", () => {
    withDb(backup, db => db.exec("UPDATE snapshot SET checksum='bad'"));
    const target = file("bad-recovery");
    assert.throws(() => restoreSnapshotCopy(backup, target, codec, 1), { code:"CORRUPT_STORE" });
    assert.equal(existsSync(target), false);
  });
  console.log(n + " migration and recovery checks passed");
} finally { rmSync(dir, {recursive:true, force:true}); }
