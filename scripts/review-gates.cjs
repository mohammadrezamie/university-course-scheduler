"use strict";
// Offline only. The operator supplies a separately governed, current trust registry.
const fs = require("node:fs");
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

function verifyReviews(expected, trust, decisions, now = Math.floor(Date.now() / 1000)) {
  assert.match(expected.commit, /^[a-f0-9]{40}$/);
  assert.match(expected.archiveSha256, hash);
  assert.match(expected.scopeSha256, hash);
  assert.deepEqual(Object.keys(trust).sort(), [...new Set(Object.values(authorities))].sort());
  const keys = new Map(), fingerprints = new Set();
  for (const [role, pem] of Object.entries(trust)) {
    assert.equal(typeof pem, "string");
    const key = crypto.createPublicKey(pem);
    assert.equal(key.asymmetricKeyType, "ed25519");
    const fingerprint = key.export({ type: "spki", format: "der" }).toString("hex");
    assert.ok(!fingerprints.has(fingerprint));
    fingerprints.add(fingerprint);
    keys.set(role, key);
  }
  assert.ok(Array.isArray(decisions) && decisions.length === Object.keys(authorities).length);
  const gates = new Map();
  for (const record of decisions) {
    assert.deepEqual(Object.keys(record).sort(), [...fields].sort());
    assert.equal(record.schema, "vahedchi-review-v1");
    assert.ok(typeof record.gate === "string" && Object.hasOwn(authorities, record.gate) && !gates.has(record.gate));
    assert.equal(record.decision, "approved");
    for (const name of ["commit", "archiveSha256", "scopeSha256"]) assert.equal(record[name], expected[name]);
    assert.match(record.evidenceSha256, hash);
    assert.ok(Number.isSafeInteger(record.issuedAt) && Number.isSafeInteger(record.expiresAt) &&
      record.issuedAt > 0 && record.issuedAt <= now && now < record.expiresAt);
    assert.match(record.signature, /^[0-9a-f]{128}$/);
    assert.ok(crypto.verify(null, signedBytes(record), keys.get(authorities[record.gate]),
      Buffer.from(record.signature, "hex")));
    gates.set(record.gate, record.issuedAt);
  }
  assert.equal(gates.get("release"), Math.max(...gates.values()));
  return true;
}

module.exports = { authorities, signedBytes, verifyReviews, readPrivate };
if (require.main === module) {
  try {
    const [commit, archiveSha256, scopeSha256, registry, reviews, ...rest] = process.argv.slice(2);
    assert.equal(rest.length, 0);
    verifyReviews({ commit, archiveSha256, scopeSha256 }, readPrivate(registry), readPrivate(reviews));
    console.log("Review signatures match this candidate and scope.");
  } catch {
    console.error("Private review verification refused.");
    process.exitCode = 1;
  }
}
