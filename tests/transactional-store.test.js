"use strict";

const assert = require("node:assert/strict");
const { mkdtempSync, rmSync, existsSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { spawn } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { createDemoBackupCodec } = require("../src/demo-backup");
const { createMultiTermDemoApi } = require("../src/demo-api");
const { initializeSnapshotStore, openSnapshotStore } = require("../src/transactional-store");
const deps = Object.assign({}, ...[
  "slot-rules", "sheets-adapter", "scheduler", "intake", "assignment-service",
  "proposal-service", "quality", "quality-sheets-adapter", "quality-intake",
  "planner", "student-export", "export-files", "academic-scope", "education-report"
].map(name => require("../src/" + name)));
const codec = createDemoBackupCodec({
  stableJson: deps.stableJson, restore: payload => createMultiTermDemoApi(deps, payload)
});
const fresh = () => createMultiTermDemoApi(deps);

function worker(file, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [__filename, "--writer", file, label], {
      stdio: ["ignore", "pipe", "pipe"]
    });
    let out = "", err = "";
    child.stdout.on("data", chunk => out += chunk);
    child.stderr.on("data", chunk => err += chunk);
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(out.trim()) : reject(Error(err)));
  });
}

function runWriter(file, label) {
  const store = openSnapshotStore(file, codec);
  try {
    const { api } = store.read();
    api.schedulerAcademicSave(api.schedulerPilotTerms()[0], { action: "createTerm", name: label });
    // Both independent processes intentionally submit the same base revision.
    try { store.commit(1, api); console.log("committed"); }
    catch (error) {
      if (error.code !== "STALE_REVISION") throw error;
      console.log("stale");
    }
  } finally { store.close(); }
}

async function main() {
  const dir = mkdtempSync(join(tmpdir(), "vahedchin-store-"));
  const file = join(dir, "synthetic.sqlite");
  let store, other;
  let checks = 0;
  const check = (label, fn) => { fn(); checks++; console.log("ok - " + label); };
  try {
    check("missing store fails without creating a file", () => {
      assert.throws(() => openSnapshotStore(file, codec), { code: "ENOENT" });
      assert.equal(existsSync(file), false);
    });
    const initial = fresh();
    store = initializeSnapshotStore(file, codec, initial);
    check("explicit initialization starts at revision zero", () => {
      assert.equal(store.read().revision, 0);
      assert.equal(codec.encode(store.read().api), codec.encode(initial));
      assert.throws(() => initializeSnapshotStore(file, codec, fresh()), { code: "EEXIST" });
    });
    other = openSnapshotStore(file, codec);
    const a = store.read(), b = other.read();
    const term = a.api.schedulerPilotTerms()[0];
    a.api.schedulerAcademicSave(term, { action: "createTerm", name: "Synthetic term A" });
    check("commit persists exactly once", () => {
      assert.equal(store.commit(a.revision, a.api), 1);
      assert.equal(codec.encode(other.read().api), codec.encode(a.api));
    });
    check("stale writer cannot overwrite", () => {
      assert.throws(() => other.commit(b.revision, b.api), { code: "STALE_REVISION" });
      assert.equal(store.read().revision, 1);
    });
    check("invalid candidate cannot overwrite", () => {
      const bad = a.api.exportState();
      bad.registry.links.push({ section: "missing", programs: [] });
      assert.throws(() => store.commit(1, { exportState: () => bad }));
      assert.equal(codec.encode(store.read().api), codec.encode(a.api));
    });
    store.close(); store = null;
    other.close(); other = null;
    store = openSnapshotStore(file, codec);
    check("close and reopen preserves revision and data", () => {
      assert.equal(store.read().revision, 1);
      assert.equal(codec.encode(store.read().api), codec.encode(a.api));
    });
    store.close(); store = null;
    const outcomes = await Promise.all([worker(file, "Synthetic B"), worker(file, "Synthetic C")]);
    check("two independent processes have exactly one winning write", () => {
      assert.deepEqual(outcomes.sort(), ["committed", "stale"]);
    });
    store = openSnapshotStore(file, codec);
    check("restart after competing writes preserves all accepted terms", () => {
      const latest = store.read();
      assert.equal(latest.revision, 2);
      assert.equal(latest.api.schedulerPilotTerms().length, 3);
    });
    store.close(); store = null;
    const raw = new DatabaseSync(file);
    try { raw.exec("PRAGMA user_version = 99"); } finally { raw.close(); }
    check("unknown schema is rejected without reset", () => {
      assert.throws(() => openSnapshotStore(file, codec), { code: "UNSUPPORTED_SCHEMA" });
    });
    const damaged = new DatabaseSync(file);
    try {
      damaged.exec("PRAGMA user_version = 2; UPDATE snapshot SET checksum = 'corrupt'");
    } finally { damaged.close(); }
    check("integrity mismatch fails closed", () => {
      assert.throws(() => openSnapshotStore(file, codec), { code: "CORRUPT_STORE" });
    });
    const empty = join(dir, "empty.sqlite");
    writeFileSync(empty, "");
    check("existing empty database is not silently initialized", () => {
      assert.throws(() => openSnapshotStore(empty, codec), { code: "UNSUPPORTED_SCHEMA" });
      assert.throws(() => initializeSnapshotStore(empty, codec, fresh()), { code: "EEXIST" });
    });
    console.log(checks + " transactional storage checks passed");
  } finally {
    if (store) store.close();
    if (other) other.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[2] === "--writer") runWriter(process.argv[3], process.argv[4]);
else main().catch(error => { console.error(error); process.exitCode = 1; });
