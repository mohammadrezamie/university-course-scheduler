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
const { journal } = require("../scripts/review-gates.cjs");
const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "synthetic-decisions-"));
try {
  const append = record => journal(candidate, trust, dir, record, 14);
  const verify = () => journal(candidate, trust, dir, undefined, 14);
  assert.throws(verify);
  records.forEach(append);
  verify();
  assert.throws(() => append(records[0]));
  const change = (record, issuedAt, decision) => {
    const next = { ...record, issuedAt, decision };
    append({ ...next, signature: sign(next) });
  };
  change(records[1], 12, "withdrawn");
  assert.throws(verify);
  change(records[1], 13, "approved");
  assert.throws(verify);
  change(records.at(-1), 14, "approved");
  verify();
  fs.unlinkSync(path.join(dir, "00000001.json"));
  assert.throws(verify);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
