"use strict";
// Off-host admission preflight. Does not upload, stage, sign or activate a release.
// Trust, latest checkpoint and the GitHub API evidence must be independently acquired
// by the protected operator/automation, never supplied by an untrusted PR or package.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { validateLiveScope } = require("./live-activation-scope.cjs");
const { journal, readPrivate } = require("./review-gates.cjs");

const repository = "mohammadrezamie/university-course-scheduler";
const requiredWorkflowPaths = Object.freeze([
  ".github/workflows/runtime-only-contract.yml",
  ".github/workflows/scoped-combined-runtime.yml",
  ".github/workflows/scoped-optimized-qualification.yml",
  ".github/workflows/scoped-renderer-runtime.yml",
  ".github/workflows/scoped-proxy-rehearsal.yml",
]);
const hex = /^[a-f0-9]{64}$/;

function verifyCiEvidence(commit, evidence, requiredPaths) {
  assert.match(commit, /^[a-f0-9]{40}$/);
  assert.ok(Array.isArray(requiredPaths) && requiredPaths.length >= requiredWorkflowPaths.length);
  const required = new Set(requiredPaths);
  assert.equal(required.size, requiredPaths.length);
  assert.ok(requiredWorkflowPaths.every(item => required.has(item)));
  for (const item of required) assert.match(item, /^\.github\/workflows\/[a-zA-Z0-9_-]+\.ya?ml$/);
  assert.ok(Array.isArray(evidence) && evidence.length === required.size);
  const seen = new Set(), runIds = new Set();
  for (const run of evidence) {
    // The collector must obtain current REST responses and the latest attempt
    // directly from GitHub; these checks do not authenticate a JSON source.
    assert.equal(run.repository?.full_name, repository);
    assert.equal(run.head_repository?.full_name, repository);
    assert.equal(run.head_sha, commit);
    assert.equal(run.head_branch, "main");
    assert.equal(run.event, "push");
    assert.equal(run.status, "completed");
    assert.equal(run.conclusion, "success");
    assert.ok(required.has(run.path) && !seen.has(run.path));
    assert.ok(Number.isSafeInteger(run.id) && run.id > 0 && !runIds.has(run.id));
    assert.ok(Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0);
    seen.add(run.path);
    runIds.add(run.id);
  }
  assert.equal(seen.size, required.size);
  return [...runIds].sort((a, b) => a - b);
}

function checkAdmission({ rawScope, trustedScope, trust, decisions, checkpoint,
  ciEvidence, policy, now = Math.floor(Date.now() / 1000) }) {
  assert.ok(Number.isSafeInteger(now) && now > 0);
  assert.deepEqual(Object.keys(policy).sort(),
    ["enabled", "requiredWorkflows", "schema"]);
  assert.equal(policy.schema, "vahedchi-cd-preflight-policy-v1");
  assert.equal(policy.enabled, true, "Deployment intake disabled");
  const bound = validateLiveScope(rawScope, trustedScope);
  const expected = { commit: bound.commit, archiveSha256: bound.archiveSha256,
    scopeSha256: bound.scopeSha256 };
  const runs = verifyCiEvidence(expected.commit, ciEvidence, policy.requiredWorkflows);
  // Authenticate the entire independently checkpointed history and every latest
  // gate, including owner-after-all ordering. Expired and withdrawn gates fail.
  journal(expected, trust, decisions, checkpoint, undefined, now);
  assert.match(checkpoint.sha256, hex);
  return Object.freeze({ schema: "vahedchi-cd-preflight-v1", ...expected,
    checkpointSha256: checkpoint.sha256, qualificationRuns: runs,
    checkedAt: now, reviewAndCiMatched: true,
    transferAllowed: false, activationAllowed: false });
}

function readScope(file) {
  assert.equal(file, fs.realpathSync(file));
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const before = fs.fstatSync(fd);
    assert.ok(before.isFile() && before.uid === process.getuid() &&
      before.nlink === 1 && (before.mode & 0o777) === 0o600 &&
      before.size > 0 && before.size <= 16384);
    const raw = fs.readFileSync(fd);
    const after = fs.fstatSync(fd);
    assert.equal(raw.length, before.size);
    for (const field of ["size", "mtimeMs", "ctimeMs"]) assert.equal(after[field], before[field]);
    return raw;
  } finally { fs.closeSync(fd); }
}

function privateExternal(file, decisions) {
  assert.equal(file, fs.realpathSync(file));
  const relative = path.relative(decisions, file);
  assert.ok(relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative));
  return file;
}

module.exports = { checkAdmission, verifyCiEvidence, requiredWorkflowPaths };
if (require.main === module) {
  (async () => {
    const { collectCiEvidence, githubReader } = require("./cd-github-evidence.cjs");
    const [scopeFile, trustedFile, trustFile, decisions, checkpointFile, policyFile, ...rest] = process.argv.slice(2);
    assert.equal(rest.length, 0);
    assert.equal(decisions, fs.realpathSync(decisions));
    const files = [scopeFile, trustedFile, trustFile, checkpointFile, policyFile]
      .map(file => privateExternal(file, decisions));
    assert.equal(new Set(files).size, files.length);
    const rawScope = readScope(scopeFile), trustedScope = readPrivate(trustedFile);
    const policy = readPrivate(policyFile);
    assert.equal(policy.enabled, true);
    const bound = validateLiveScope(rawScope, trustedScope);
    const read = await githubReader(process.env.GITHUB_TOKEN);
    const ciEvidence = await collectCiEvidence({ commit: bound.commit,
      requiredPaths: policy.requiredWorkflows, read });
    console.log(JSON.stringify(checkAdmission({ rawScope, trustedScope,
      trust: readPrivate(trustFile), decisions, checkpoint: readPrivate(checkpointFile),
      ciEvidence, policy })));
  })().catch(() => {
    console.error("Deployment admission preflight refused.");
    process.exitCode = 1;
  });
}
