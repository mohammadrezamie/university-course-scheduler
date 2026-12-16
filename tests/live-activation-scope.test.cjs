"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { validateLiveScope } = require("../scripts/live-activation-scope.cjs");

const scope = Object.freeze({ schema: "vahedchi-activation-scope-v1", mode: "live",
  commit: "a".repeat(40), archiveSha256: "b".repeat(64), rendererArchiveSha256: "c".repeat(64),
  rendererManifestSha256: "d".repeat(64), origin: "https://vahedchi.ir", storeId: "e".repeat(32),
  realIntakeScopeSha256: "1".repeat(64), academicPolicySha256: "2".repeat(64),
  migrationPlanSha256: "3".repeat(64), rollbackPlanSha256: "4".repeat(64), officialPublication: false });
const bytes = value => Buffer.from(JSON.stringify(value) + "\n");
const sha = raw => createHash("sha256").update(raw).digest("hex");
function trusted(raw = bytes(scope), overrides = {}) {
  return { commit: scope.commit, archiveSha256: scope.archiveSha256,
    rendererArchiveSha256: scope.rendererArchiveSha256, rendererManifestSha256: scope.rendererManifestSha256,
    origin: scope.origin, storeId: scope.storeId, scopeSha256: sha(raw), ...overrides };
}
function refused(raw, expected = trusted(raw)) {
  assert.throws(() => validateLiveScope(raw, expected));
}

test("canonical scope matches independent identities without granting activation", () => {
  const raw = bytes(scope);
  assert.deepEqual(validateLiveScope(raw, trusted()), { commit: scope.commit,
    archiveSha256: scope.archiveSha256, scopeSha256: sha(raw), activationAllowed: false });
});
test("every independent identity and the external digest must match", () => {
  for (const key of Object.keys(trusted())) refused(bytes(scope), trusted(bytes(scope), { [key]: "wrong" }));
  refused(bytes(scope), { ...trusted(), untrusted: true });
});
test("refuse synthetic, unofficially changed, incomplete and mismatched scopes", () => {
  for (const patch of [{ mode: "synthetic" }, { officialPublication: true }, { origin: "https://other.invalid" },
    { rendererArchiveSha256: scope.archiveSha256 }, { rendererManifestSha256: "0".repeat(64) },
    { storeId: "0".repeat(32) }, { academicPolicySha256: null }, { rollbackPlanSha256: "a" },
    { schema: "unknown" }, { extra: true }]) refused(bytes({ ...scope, ...patch }));
  const { realIntakeScopeSha256, ...incomplete } = scope;
  refused(bytes(incomplete));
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
