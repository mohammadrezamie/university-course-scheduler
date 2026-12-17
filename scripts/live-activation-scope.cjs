"use strict";
// Off-host scope binding only. This module cannot authorize or activate a runtime.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { TextDecoder } = require("node:util");

const fields = Object.freeze([
  "schema", "mode", "commit", "archiveSha256", "runtimeBinarySha256", "runtimeManifestSha256",
  "rendererArchiveSha256", "rendererManifestSha256", "proxyConfigSha256", "serviceUnitSha256",
  "tlsPolicySha256", "hostProfileSha256", "origin", "storeId", "storeSchemaSha256",
  "backupPolicySha256", "recoveryPlanSha256", "realIntakeScopeSha256", "academicPolicySha256",
  "migrationPlanSha256", "rollbackPlanSha256", "officialPublication",
]);
const identities = Object.freeze([
  "commit", "archiveSha256", "runtimeBinarySha256", "runtimeManifestSha256",
  "rendererArchiveSha256", "rendererManifestSha256", "proxyConfigSha256", "serviceUnitSha256",
  "tlsPolicySha256", "hostProfileSha256", "origin", "storeId", "storeSchemaSha256",
  "backupPolicySha256", "recoveryPlanSha256", "realIntakeScopeSha256", "academicPolicySha256",
  "migrationPlanSha256", "rollbackPlanSha256",
]);
const digestFields = Object.freeze(identities.filter(key => key.endsWith("Sha256")));
const hex = /^[a-f0-9]{64}$/;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

function validateLiveScope(raw, trusted) {
  assert.ok(Buffer.isBuffer(raw) && raw.length > 0 && raw.length <= 16384, "Invalid scope size");
  assert.ok(trusted && typeof trusted === "object", "Missing independently held identities");
  assert.deepEqual(Object.keys(trusted).sort(), [...identities, "scopeSha256"].sort());
  assert.match(trusted.scopeSha256, hex);
  assert.equal(sha(raw), trusted.scopeSha256, "Scope digest mismatch");
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
  const scope = JSON.parse(text);
  assert.ok(scope && typeof scope === "object" && !Array.isArray(scope));
  assert.deepEqual(Object.keys(scope).sort(), [...fields].sort(), "Unknown or missing scope field");
  const canonical = Buffer.from(JSON.stringify(Object.fromEntries(fields.map(key => [key, scope[key]]))) + "\n");
  assert.ok(raw.equals(canonical), "Noncanonical scope bytes");
  assert.equal(scope.schema, "vahedchi-activation-scope-v2");
  assert.equal(scope.mode, "live");
  assert.match(scope.commit, /^[a-f0-9]{40}$/);
  for (const key of digestFields) {
    assert.match(scope[key], hex, "Invalid " + key);
    assert.notEqual(scope[key], "0".repeat(64), "Missing " + key);
  }
  assert.equal(scope.origin, "https://vahedchi.ir");
  assert.match(scope.storeId, /^[a-f0-9]{32}$/);
  assert.notEqual(scope.storeId, "0".repeat(32));
  assert.equal(scope.officialPublication, false,
    "Academic publication is not a service activation decision");
  for (const key of identities) assert.equal(scope[key], trusted[key], "Trusted " + key + " mismatch");
  assert.notEqual(scope.archiveSha256, scope.rendererArchiveSha256,
    "Distinct release and renderer artifacts required");
  assert.notEqual(scope.runtimeBinarySha256, scope.archiveSha256,
    "Runtime binary and release archive identities must differ");
  assert.notEqual(scope.runtimeBinarySha256, scope.rendererArchiveSha256,
    "Runtime binary and renderer archive identities must differ");
  // Every production dependency and state policy is bound to the exact digest
  // retained outside the scope file and covered by the signed review scope hash.
  return Object.freeze({ ...Object.fromEntries(identities.map(key => [key, scope[key]])),
    scopeSha256: trusted.scopeSha256, activationAllowed: false });
}

module.exports = { validateLiveScope, fields, identities };
