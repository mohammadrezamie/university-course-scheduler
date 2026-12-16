"use strict";
// Offline only. The operator supplies a separately governed, current trust registry.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");

const authorities = Object.freeze({
  qualification: "engineering", security: "security", licenses: "licenses",
  academicPolicy: "institution", workload: "institution", reportAndPrint: "institution",
  studentDevice: "institution", realIntake: "institution", migrationAndRecovery: "operator",
  hostAndRollback: "operator", release: "owner",
});
const hash = /^[a-f0-9]{64}$/;
const fields = ["schema", "gate", "decision", "commit", "archiveSha256", "scopeSha256",
  "evidenceSha256", "issuedAt", "expiresAt", "signature"];

function readPrivate(file) {
  const descriptor = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(descriptor);
    assert.ok(stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid() &&
      (stat.mode & 0o777) === 0o600 && stat.size > 0 && stat.size <= 65536);
    const bytes = Buffer.alloc(stat.size);
    assert.equal(fs.readSync(descriptor, bytes, 0, bytes.length, null), bytes.length);
    assert.equal(fs.readSync(descriptor, Buffer.alloc(1), 0, 1, null), 0);
    const text = bytes.toString("utf8");
    const value = JSON.parse(text);
    assert.equal(JSON.stringify(value), text.trim());
    return value;
  } finally {
    fs.closeSync(descriptor);
  }
}

function signedBytes(record) {
  return Buffer.from(JSON.stringify(fields.slice(0, -1).map(key => record[key])));
}

function trustedKeys(expected, trust) {
  assert.match(expected.commit, /^[a-f0-9]{40}$/);
  assert.match(expected.archiveSha256, hash);
  assert.match(expected.scopeSha256, hash);
  assert.deepEqual(Object.keys(trust).sort(), [...new Set(Object.values(authorities))].sort());
  const keys = new Map(), fingerprints = new Set();
  for (const [role, pem] of Object.entries(trust)) {
    assert.equal(typeof pem, "string");
    assert.match(pem, /^-----BEGIN PUBLIC KEY-----/);
    const key = crypto.createPublicKey(pem);
    assert.equal(key.asymmetricKeyType, "ed25519");
    const fingerprint = key.export({ type: "spki", format: "der" }).toString("hex");
    assert.ok(!fingerprints.has(fingerprint));
    fingerprints.add(fingerprint);
    keys.set(role, key);
  }
  return keys;
}

function authenticate(record, expected, keys, now) {
    assert.deepEqual(Object.keys(record).sort(), [...fields].sort());
    assert.equal(record.schema, "vahedchi-review-v1");
    assert.ok(typeof record.gate === "string" && Object.hasOwn(authorities, record.gate));
    assert.ok(["approved", "withdrawn", "rejected"].includes(record.decision));
    for (const name of ["commit", "archiveSha256", "scopeSha256"]) assert.equal(record[name], expected[name]);
    assert.match(record.evidenceSha256, hash);
    assert.ok(Number.isSafeInteger(record.issuedAt) && Number.isSafeInteger(record.expiresAt) &&
      record.issuedAt > 0 && record.issuedAt <= now && record.issuedAt < record.expiresAt);
    assert.match(record.signature, /^[0-9a-f]{128}$/);
    assert.ok(crypto.verify(null, signedBytes(record), keys.get(authorities[record.gate]),
      Buffer.from(record.signature, "hex")));
}

function verifyReviews(expected, trust, decisions, now = Math.floor(Date.now() / 1000)) {
  const keys = trustedKeys(expected, trust);
  assert.ok(Array.isArray(decisions) && decisions.length === Object.keys(authorities).length);
  const gates = new Map();
  for (const record of decisions) {
    authenticate(record, expected, keys, now);
    assert.ok(!gates.has(record.gate) && record.decision === "approved" && now < record.expiresAt);
    gates.set(record.gate, record.issuedAt);
  }
  const owner = gates.get("release");
  gates.delete("release");
  assert.ok(owner > Math.max(...gates.values()));
  return true;
}

// An independently retained checkpoint commits to the complete authenticated history,
// not just the current set of approvals. Canonical record JSON is newline framed.
// The operator must keep the latest checkpoint in separate trusted custody.
function checkpointFor(expected, records) {
  const digest = crypto.createHash("sha256");
  digest.update("vahedchi-review-journal-v1\0");
  digest.update(JSON.stringify([expected.commit, expected.archiveSha256, expected.scopeSha256]) + "\n");
  for (const record of records) digest.update(JSON.stringify(record) + "\n");
  return { schema: "vahedchi-review-checkpoint-v1", ...expected,
    entries: records.length, sha256: digest.digest("hex") };
}

function scanJournal(expected, trust, directory, now) {
  const keys = trustedKeys(expected, trust);
  const stat = fs.lstatSync(directory);
  assert.ok(directory === fs.realpathSync(directory) && stat.isDirectory() &&
    stat.uid === process.getuid() && (stat.mode & 0o777) === 0o700);
  const names = fs.readdirSync(directory).sort();
  const filename = n => String(n).padStart(8, "0") + ".json";
  const latest = new Map(), records = [];
  function accept(record) {
    authenticate(record, expected, keys, now);
    assert.ok((latest.get(record.gate)?.issuedAt ?? 0) < record.issuedAt);
    latest.set(record.gate, record);
    records.push(record);
  }
  names.forEach((name, i) => {
    assert.equal(name, filename(i));
    accept(readPrivate(path.join(directory, name)));
  });
  assert.deepEqual(fs.readdirSync(directory).sort(), names);
  return { records, latest, accept, filename, checkpoint: checkpointFor(expected, records) };
}

// Initialization is explicit and allowed only for a newly created empty journal.
// Never reinitialize a previously used journal; external custody is indispensable.
function initializeCheckpoint(expected, trust, directory, now = Math.floor(Date.now() / 1000)) {
  const scanned = scanJournal(expected, trust, directory, now);
  assert.equal(scanned.records.length, 0);
  return scanned.checkpoint;
}

function journal(expected, trust, directory, checkpoint, incoming, now = Math.floor(Date.now() / 1000)) {
  const scanned = scanJournal(expected, trust, directory, now);
  assert.deepEqual(checkpoint, scanned.checkpoint);
  if (incoming !== undefined) {
    const next = scanned.filename(scanned.records.length);
    scanned.accept(incoming);
    const handle = fs.openSync(path.join(directory, next), "wx", 0o600);
    try {
      fs.writeFileSync(handle, JSON.stringify(incoming) + "\n");
      fs.fsyncSync(handle);
    } finally { fs.closeSync(handle); }
    const parent = fs.openSync(directory, fs.constants.O_DIRECTORY);
    try { fs.fsyncSync(parent); } finally { fs.closeSync(parent); }
    const receipt = checkpointFor(expected, scanned.records);
    assert.deepEqual(scanJournal(expected, trust, directory, now).checkpoint, receipt);
    return receipt;
  }
  verifyReviews(expected, trust, [...scanned.latest.values()], now);
  assert.deepEqual(scanJournal(expected, trust, directory, now).checkpoint, checkpoint);
}

// Status is informational only: authenticate the full journal and trusted checkpoint
// even when approvals are incomplete. Never emit signatures, evidence or private paths.
function summarizeReviewStatus(latest, now) {
  const gates = Object.keys(authorities).map(gate => {
    const record = latest.get(gate);
    const status = !record ? "missing" : record.decision !== "approved" ? record.decision :
      now >= record.expiresAt ? "expired" : "approved";
    return { gate, status };
  });
  const owner = gates.find(item => item.gate === "release");
  const prerequisites = gates.filter(item => item.gate !== "release");
  if (owner.status === "approved") {
    if (prerequisites.some(item => item.status !== "approved")) owner.status = "blocked";
    else if (prerequisites.some(item => latest.get(item.gate).issuedAt >= latest.get("release").issuedAt)) owner.status = "stale";
  }
  return { schema: "vahedchi-review-status-v1", ready: gates.every(item => item.status === "approved"), gates };
}

function reviewStatus(expected, trust, directory, checkpoint, now = Math.floor(Date.now() / 1000)) {
  const scanned = scanJournal(expected, trust, directory, now);
  assert.deepEqual(checkpoint, scanned.checkpoint);
  const result = summarizeReviewStatus(scanned.latest, now);
  if (result.ready) verifyReviews(expected, trust, [...scanned.latest.values()], now);
  assert.deepEqual(scanJournal(expected, trust, directory, now).checkpoint, checkpoint);
  return result;
}

// Read the externally retained checkpoint, never a file inside the journal.
function readCheckpoint(file, directory) {
  assert.equal(file, fs.realpathSync(file));
  const relative = path.relative(directory, file);
  assert.ok(relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative));
  return readPrivate(file);
}

module.exports = { authorities, signedBytes, verifyReviews, readPrivate, journal, initializeCheckpoint, reviewStatus };
if (require.main === module) {
  try {
    const [commit, archiveSha256, scopeSha256, registry, reviews, mode, checkpointFile, appendFlag, incoming, ...rest] = process.argv.slice(2);
    assert.equal(rest.length, 0);
    const expected = { commit, archiveSha256, scopeSha256 };
    const trust = readPrivate(registry);
    if (mode === "--initialize-checkpoint") {
      assert.equal(checkpointFile, undefined);
      assert.equal(appendFlag, undefined);
      assert.equal(incoming, undefined);
      console.log(JSON.stringify(initializeCheckpoint(expected, trust, reviews)));
    } else {
      assert.equal(mode, "--checkpoint");
      const checkpoint = readCheckpoint(checkpointFile, reviews);
      if (appendFlag === "--status") {
        assert.equal(incoming, undefined);
        console.log(JSON.stringify(reviewStatus(expected, trust, reviews, checkpoint)));
      } else if (appendFlag !== undefined) {
        assert.equal(appendFlag, "--append");
        assert.ok(incoming);
        console.log(JSON.stringify(journal(expected, trust, reviews, checkpoint, readPrivate(incoming))));
      } else {
        assert.equal(incoming, undefined);
        journal(expected, trust, reviews, checkpoint);
        console.log("Current signed review set and trusted journal checkpoint matched.");
      }
    }
  } catch {
    console.error("Private review processing refused.");
    process.exitCode = 1;
  }
}
