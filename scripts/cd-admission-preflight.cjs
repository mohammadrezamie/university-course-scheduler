"use strict";
// Off-host admission preflight. Does not upload, stage, sign or activate a release.
// Trust, latest checkpoint and GitHub API evidence must be acquired by protected automation.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { validateLiveScope } = require("./live-activation-scope.cjs");
const { journal, readPrivate, readPrivateBytes } = require("./review-gates.cjs");

const repository = "mohammadrezamie/university-course-scheduler";
const workflowContracts = Object.freeze({
  ".github/workflows/runtime-only-contract.yml": Object.freeze({
    jobs: Object.freeze(["contract"]), artifactBases: Object.freeze([]),
  }),
  ".github/workflows/scoped-combined-runtime.yml": Object.freeze({
    jobs: Object.freeze(["combined", "dense-pdf-print"]), artifactBases: Object.freeze(["scoped-combined-runtime-evidence", "synthetic-dense-pdf-print-evidence"]),
  }),
  ".github/workflows/scoped-optimized-qualification.yml": Object.freeze({
    jobs: Object.freeze(["optimized (a)", "optimized (b)", "compare-rebuilds", "notices"]),
    artifactBases: Object.freeze(["scoped-optimized-synthetic-evidence-a",
      "scoped-optimized-synthetic-evidence-b", "scoped-separate-rebuild-comparison",
      "scoped-notice-candidate-evidence"]),
  }),
  ".github/workflows/scoped-renderer-runtime.yml": Object.freeze({
    jobs: Object.freeze(["Renderer (a)", "Renderer (b)", "compare-rebuilds", "AppArmor profile"]),
    artifactBases: Object.freeze(["scoped-renderer-runtime-evidence-a",
      "scoped-renderer-runtime-evidence-b", "scoped-renderer-rebuild-comparison",
      "scoped-renderer-apparmor-profile"]),
  }),
  ".github/workflows/scoped-proxy-rehearsal.yml": Object.freeze({
    jobs: Object.freeze(["proxy"]), artifactBases: Object.freeze([]),
  }),
});
const requiredWorkflowPaths = Object.freeze(Object.keys(workflowContracts));
const hex = /^[a-f0-9]{64}$/;
const MAX_ARTIFACT_BYTES = 768 * 1024 * 1024;
const MAX_TOTAL_ARTIFACT_BYTES = 2 * 1024 * 1024 * 1024;

function expectedArtifacts(workflow, attempt) {
  assert.ok(workflowContracts[workflow] && Number.isSafeInteger(attempt) && attempt > 0);
  return workflowContracts[workflow].artifactBases.map(name => name + "-" + attempt).sort();
}

function verifyCiEvidence(commit, evidence, requiredPaths, requireBytes = true) {
  assert.match(commit, /^[a-f0-9]{40}$/);
  assert.ok(Array.isArray(requiredPaths));
  assert.deepEqual([...requiredPaths].sort(), [...requiredWorkflowPaths].sort());
  assert.equal(new Set(requiredPaths).size, requiredPaths.length);
  assert.ok(Array.isArray(evidence) && evidence.length === requiredPaths.length);
  const seen = new Set(), runIds = new Set(), artifactIds = new Set();
  let totalArtifactBytes = 0;
  for (const run of evidence) {
    assert.equal(run.repository?.full_name, repository);
    assert.equal(run.head_repository?.full_name, repository);
    assert.equal(run.head_sha, commit);
    assert.equal(run.head_branch, "main");
    assert.equal(run.event, "push");
    assert.equal(run.status, "completed");
    assert.equal(run.conclusion, "success");
    assert.ok(requiredPaths.includes(run.path) && !seen.has(run.path));
    assert.ok(Number.isSafeInteger(run.id) && run.id > 0 && !runIds.has(run.id));
    assert.ok(Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0);
    const contract = workflowContracts[run.path];
    assert.deepEqual([...run.qualifiedJobs].sort(), [...contract.jobs].sort());
    assert.ok(Array.isArray(run.artifactEvidence));
    const expected = expectedArtifacts(run.path, run.run_attempt);
    assert.deepEqual(run.artifactEvidence.map(item => item.name).sort(), expected);
    for (const item of run.artifactEvidence) {
      assert.ok(Number.isSafeInteger(item.artifactId) && item.artifactId > 0 && !artifactIds.has(item.artifactId));
      assert.equal(item.workflowRunId, run.id);
      assert.equal(item.headSha, commit);
      assert.equal(item.headBranch, "main");
      assert.equal(item.expired, false);
      assert.ok(Number.isSafeInteger(item.sizeInBytes) && item.sizeInBytes > 0 &&
        item.sizeInBytes <= MAX_ARTIFACT_BYTES);
      assert.match(item.digest, /^sha256:[a-f0-9]{64}$/);
      totalArtifactBytes += item.sizeInBytes;
      assert.ok(totalArtifactBytes <= MAX_TOTAL_ARTIFACT_BYTES);
      if (requireBytes) {
        assert.equal(item.bytesVerified, true);
        assert.equal(item.downloadedBytes, item.sizeInBytes);
        assert.equal(item.bytesSha256, item.digest.slice("sha256:".length));
      }
      artifactIds.add(item.artifactId);
    }
    seen.add(run.path);
    runIds.add(run.id);
  }
  assert.equal(seen.size, requiredPaths.length);
  return [...runIds].sort((a, b) => a - b);
}
function validateReviewInputs({ rawScope, trustedScope, trust, decisions, checkpoint, policy, now }) {
  assert.ok(Number.isSafeInteger(now) && now > 0);
  assert.deepEqual(Object.keys(policy).sort(), ["enabled", "requiredWorkflows", "schema"]);
  assert.equal(policy.schema, "vahedchi-cd-preflight-policy-v1");
  assert.equal(policy.enabled, true, "Deployment intake disabled");
  const bound = validateLiveScope(rawScope, trustedScope);
  const expected = { commit: bound.commit, archiveSha256: bound.archiveSha256,
    scopeSha256: bound.scopeSha256 };
  assert.ok(Array.isArray(policy.requiredWorkflows));
  assert.deepEqual([...policy.requiredWorkflows].sort(), [...requiredWorkflowPaths].sort());
  journal(expected, trust, decisions, checkpoint, undefined, now);
  assert.match(checkpoint.sha256, hex);
  return expected;
}

function checkAdmission({ ciEvidence, now = Math.floor(Date.now() / 1000), ...inputs }) {
  const expected = validateReviewInputs({ ...inputs, now });
  const runs = verifyCiEvidence(expected.commit, ciEvidence, inputs.policy.requiredWorkflows);
  return Object.freeze({ schema: "vahedchi-cd-preflight-v1", ...expected,
    checkpointSha256: inputs.checkpoint.sha256, qualificationRuns: runs,
    checkedAt: now, reviewAndCiMatched: true,
    transferAllowed: false, activationAllowed: false });
}

function privateExternal(file, decisions) {
  assert.equal(file, fs.realpathSync(file));
  const relative = path.relative(decisions, file);
  assert.ok(relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative));
  return file;
}

function readAdmissionInputs({ scopeFile, trustedFile, trustFile, decisions, checkpointFile, policyFile }) {
  assert.equal(decisions, fs.realpathSync(decisions));
  const files = [scopeFile, trustedFile, trustFile, checkpointFile, policyFile]
    .map(file => privateExternal(file, decisions));
  assert.equal(new Set(files).size, files.length);
  return { rawScope: readPrivateBytes(scopeFile, 16384),
    trustedScope: readPrivate(trustedFile), trust: readPrivate(trustFile),
    decisions, checkpoint: readPrivate(checkpointFile), policy: readPrivate(policyFile) };
}

// No network collection for invalid reviews. Reopen all private inputs and
// recheck the authenticated journal and expiry after remote I/O.
async function runAdmission(files, collect, clock = () => Math.floor(Date.now() / 1000)) {
  const first = readAdmissionInputs(files);
  const expected = validateReviewInputs({ ...first, now: clock() });
  const ciEvidence = await collect({ commit: expected.commit,
    requiredPaths: [...first.policy.requiredWorkflows] });
  const second = readAdmissionInputs(files);
  assert.deepEqual(second, first, "Private admission inputs changed during collection");
  return checkAdmission({ ...second, ciEvidence, now: clock() });
}

module.exports = { checkAdmission, verifyCiEvidence, requiredWorkflowPaths,
  workflowContracts, expectedArtifacts, readAdmissionInputs, runAdmission };
if (require.main === module) {
  (async () => {
    const { collectCiEvidence, githubReader } = require("./cd-github-evidence.cjs");
    const [scopeFile, trustedFile, trustFile, decisions, checkpointFile, policyFile, ...rest] = process.argv.slice(2);
    assert.equal(rest.length, 0);
    const files = { scopeFile, trustedFile, trustFile, decisions, checkpointFile, policyFile };
    const result = await runAdmission(files, async input => {
      const read = await githubReader(process.env.GITHUB_TOKEN);
      return collectCiEvidence({ ...input, read });
    });
    console.log(JSON.stringify(result));
  })().catch(() => {
    console.error("Deployment admission preflight refused.");
    process.exitCode = 1;
  });
}
