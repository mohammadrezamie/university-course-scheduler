"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { validateLiveScope, identities, fields } = require("../scripts/live-activation-scope.cjs");

const scope = Object.freeze({
  schema: "vahedchi-activation-scope-v2", mode: "live", commit: "a".repeat(40),
  archiveSha256: "b".repeat(64), runtimeBinarySha256: "c".repeat(64), runtimeManifestSha256: "d".repeat(64),
  rendererArchiveSha256: "e".repeat(64), rendererManifestSha256: "f".repeat(64),
  proxyConfigSha256: "1".repeat(64), serviceUnitSha256: "2".repeat(64), tlsPolicySha256: "3".repeat(64),
  hostProfileSha256: "4".repeat(64), origin: "https://vahedchi.ir", storeId: "5".repeat(32),
  storeSchemaSha256: "6".repeat(64), backupPolicySha256: "7".repeat(64), recoveryPlanSha256: "8".repeat(64),
  realIntakeScopeSha256: "9".repeat(64), academicPolicySha256: "a".repeat(64),
  migrationPlanSha256: "c".repeat(64), rollbackPlanSha256: "d".repeat(64), officialPublication: false,
});
const bytes = value => Buffer.from(JSON.stringify(value) + "\n");
const sha = raw => createHash("sha256").update(raw).digest("hex");
function trusted(value = scope, raw = bytes(value), overrides = {}) {
  return { ...Object.fromEntries(identities.map(key => [key, value[key]])), scopeSha256: sha(raw), ...overrides };
}
function refused(raw, expected = trusted(scope, raw)) {
  assert.throws(() => validateLiveScope(raw, expected));
}

test("canonical v2 scope binds every production identity without granting activation", () => {
  const raw = bytes(scope), expected = trusted(scope, raw);
  const { scopeSha256, ...bound } = expected;
  assert.deepEqual(validateLiveScope(raw, expected), { ...bound, scopeSha256, activationAllowed: false });
});
test("every independent identity and the external scope digest must match", () => {
  const raw = bytes(scope), expected = trusted(scope, raw);
  for (const key of Object.keys(expected)) refused(raw, { ...expected, [key]: "wrong" });
  refused(raw, { ...expected, untrusted: true });
});
test("refuse synthetic, unofficial, incomplete, unbound and cross-profile scopes", () => {
  const patches = [
    { mode: "synthetic" }, { officialPublication: true }, { origin: "https://other.invalid" },
    { rendererArchiveSha256: scope.archiveSha256 }, { runtimeBinarySha256: scope.archiveSha256 },
    { runtimeBinarySha256: scope.rendererArchiveSha256 }, { hostProfileSha256: "0".repeat(64) },
    { storeId: "0".repeat(32) }, { backupPolicySha256: null },
    { schema: "vahedchi-activation-scope-v1" }, { extra: true },
  ];
  for (const patch of patches) {
    const changed = { ...scope, ...patch }, raw = bytes(changed);
    refused(raw, trusted(changed, raw));
  }
  const { realIntakeScopeSha256, ...incomplete } = scope;
  const raw = bytes(incomplete);
  refused(raw, trusted(incomplete, raw));
});
test("reject duplicate fields, alternate ordering, whitespace, invalid UTF-8 and excess size", () => {
  refused(Buffer.from(JSON.stringify(scope).replace('"mode":"live"', '"mode":"synthetic","mode":"live"') + "\n"));
  refused(bytes(Object.fromEntries(Object.entries(scope).reverse())));
  refused(Buffer.from(JSON.stringify(scope)));
  refused(Buffer.from(JSON.stringify(scope, null, 2) + "\n"));
  refused(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes(scope)]));
  refused(Buffer.from([0xff]));
  refused(Buffer.alloc(16385));
});

test("versioned JSON Schema stays aligned with the executable v2 contract", () => {
  const schema = JSON.parse(fs.readFileSync(path.join(__dirname,
    "../contracts/live-activation-scope/v2/schema.json"), "utf8"));
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, fields);
  assert.deepEqual(Object.keys(schema.properties), fields);
  assert.equal(schema.properties.schema.const, "vahedchi-activation-scope-v2");
  assert.equal(schema.properties.mode.const, "live");
  assert.equal(schema.properties.origin.const, "https://vahedchi.ir");
  assert.equal(schema.properties.officialPublication.const, false);
  for (const field of fields.filter(key => key.endsWith("Sha256")))
    assert.deepEqual(schema.properties[field], { $ref: "#/$defs/digest" });
  assert.equal(schema.properties.commit.pattern, "^[a-f0-9]{40}$");
  assert.equal(schema.properties.storeId.pattern, "^(?!0{32}$)[a-f0-9]{32}$");
  assert.equal(schema.$defs.digest.pattern, "^(?!0{64}$)[a-f0-9]{64}$");
});
