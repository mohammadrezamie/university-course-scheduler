"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { authorities, signedBytes, verifyReviews } = require("../scripts/review-gates.cjs");
const keys = {}, trust = {};
for (const role of new Set(Object.values(authorities))) {
  const pair = crypto.generateKeyPairSync("ed25519");
  keys[role] = pair.privateKey;
  trust[role] = pair.publicKey.export({ type: "spki", format: "pem" });
}
const candidate = { commit: "a".repeat(40), archiveSha256: "b".repeat(64), scopeSha256: "c".repeat(64) };
const sign = record => crypto.sign(null, signedBytes(record), keys[authorities[record.gate]]).toString("hex");
const records = Object.keys(authorities).map(gate => {
  const record = { schema: "vahedchi-review-v1", gate, decision: "approved", ...candidate,
    evidenceSha256: "d".repeat(64), issuedAt: gate === "release" ? 11 : 10, expiresAt: 20 };
  return { ...record, signature: sign(record) };
});
assert.equal(verifyReviews(candidate, trust, records, 12), true);
for (const change of [
  rows => rows.pop(),
  rows => rows[0] = rows[1],
  rows => rows[1].decision = "rejected",
  rows => rows[2].scopeSha256 = "e".repeat(64),
  rows => rows[3].signature = rows[4].signature,
  rows => rows[4].evidenceSha256 = "f".repeat(64),
  rows => { rows[0].issuedAt = 12; rows[0].signature = sign(rows[0]); },
]) {
  const copy = structuredClone(records);
  change(copy);
  assert.throws(() => verifyReviews(candidate, trust, copy, 12));
}
assert.throws(() => verifyReviews(candidate, trust, records, 20));
assert.throws(() => verifyReviews(candidate, trust, records, 9));
assert.throws(() => verifyReviews(candidate, { ...trust, owner: trust.operator }, records, 12));
assert.throws(() => verifyReviews({ ...candidate, commit: "0".repeat(40) }, trust, records, 12));
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
const { readPrivate, journal, initializeCheckpoint, reviewStatus } = require("../scripts/review-gates.cjs");
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "synthetic-decisions-"));
const dir = path.join(root, "journal");
fs.mkdirSync(dir, { mode: 0o700 });
try {
  let checkpoint = initializeCheckpoint(candidate, trust, dir, 14);
  assert.equal(checkpoint.entries, 0);
  const status = (now = 14) => reviewStatus(candidate, trust, dir, checkpoint, now);
  const gate = (name, now = 14) => status(now).gates.find(item => item.gate === name).status;
  assert.equal(status().ready, false);
  assert.ok(status().gates.every(item => item.status === "missing"));
  assert.throws(() => reviewStatus(candidate, trust, dir, undefined, 14));
  const append = record => { checkpoint = journal(candidate, trust, dir, checkpoint, record, 14); };
  const verify = () => journal(candidate, trust, dir, checkpoint, undefined, 14);
  assert.throws(() => journal(candidate, trust, dir, undefined, undefined, 14));
  assert.throws(verify);
  records.forEach(append);
  verify();
  assert.equal(checkpoint.entries, records.length);
  assert.equal(status().ready, true);
  assert.equal(gate("release"), "approved");
  assert.equal(status(20).ready, false);
  assert.equal(gate("security", 20), "expired");
  assert.deepEqual(Object.keys(status()).sort(), ["gates", "ready", "schema"]);
  assert.ok(status().gates.every(item => Object.keys(item).sort().join(",") === "gate,status"));
  assert.throws(() => initializeCheckpoint(candidate, trust, dir, 14));
  assert.throws(() => journal(candidate, trust, dir, { ...checkpoint, sha256: "0".repeat(64) }, undefined, 14));
  assert.throws(() => journal(candidate, trust, dir, { ...checkpoint, scopeSha256: "0".repeat(64) }, undefined, 14));
  assert.throws(() => append(records[0]));
  const change = (record, issuedAt, decision) => {
    const next = { ...record, issuedAt, decision };
    append({ ...next, signature: sign(next) });
  };
  change(records[1], 12, "withdrawn");
  assert.throws(verify);
  assert.equal(gate("security"), "withdrawn");
  assert.equal(gate("release"), "blocked");
  assert.equal(status().ready, false);
  // A deleted last withdrawal leaves an otherwise perfectly valid approval set.
  // The externally retained checkpoint must reject it and block further intake.
  const tail = path.join(dir, String(checkpoint.entries - 1).padStart(8, "0") + ".json");
  const withdrawal = fs.readFileSync(tail);
  fs.unlinkSync(tail);
  assert.throws(verify);
  assert.throws(() => status());
  const renewed = { ...records[1], issuedAt: 13 };
  assert.throws(() => append({ ...renewed, signature: sign(renewed) }));
  fs.writeFileSync(tail, withdrawal, { flag: "wx", mode: 0o600 });
  assert.throws(verify);
  change(records[1], 13, "approved");
  assert.throws(verify);
  assert.equal(gate("release"), "stale");
  assert.equal(status().ready, false);
  change(records.at(-1), 14, "approved");
  verify();
  assert.equal(status().ready, true);
  // Same count, valid signatures and gate chronology, but a replaced record.
  const first = path.join(dir, "00000000.json");
  const original = fs.readFileSync(first);
  const replacement = { ...records[0], evidenceSha256: "9".repeat(64) };
  fs.writeFileSync(first, JSON.stringify({ ...replacement, signature: sign(replacement) }) + "\n");
  assert.throws(verify);
  fs.writeFileSync(first, original);
  verify();
  fs.unlinkSync(path.join(dir, "00000001.json"));
  assert.throws(verify);

  const exposedParent = path.join(root, "exposed-parent");
  fs.mkdirSync(exposedParent, { mode: 0o755 });
  const exposedJournal = path.join(exposedParent, "journal");
  fs.mkdirSync(exposedJournal, { mode: 0o700 });
  assert.throws(() => initializeCheckpoint(candidate, trust, exposedJournal, 14));
  const exposedFile = path.join(exposedParent, "checkpoint.json");
  fs.writeFileSync(exposedFile, JSON.stringify({ schema: "fixture" }) + "\n", { mode: 0o600 });
  assert.throws(() => readPrivate(exposedFile));
  const alias = path.join(root, "journal-alias");
  fs.symlinkSync(dir, alias);
  assert.throws(() => initializeCheckpoint(candidate, trust, alias, 14));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
