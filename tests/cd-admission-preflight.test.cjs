"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { authorities, signedBytes, initializeCheckpoint, journal } = require("../scripts/review-gates.cjs");
const { checkAdmission, requiredWorkflowPaths, workflowContracts,
  expectedArtifacts, readAdmissionInputs, runAdmission } = require("../scripts/cd-admission-preflight.cjs");
const { identities } = require("../scripts/live-activation-scope.cjs");

const now = 2000000000;
const scope = { schema: "vahedchi-activation-scope-v2", mode: "live", commit: "a".repeat(40),
  archiveSha256: "b".repeat(64), runtimeBinarySha256: "c".repeat(64), runtimeManifestSha256: "d".repeat(64),
  rendererArchiveSha256: "e".repeat(64), rendererManifestSha256: "f".repeat(64),
  proxyConfigSha256: "1".repeat(64), serviceUnitSha256: "2".repeat(64), tlsPolicySha256: "3".repeat(64),
  hostProfileSha256: "4".repeat(64), origin: "https://vahedchi.ir", storeId: "5".repeat(32),
  storeSchemaSha256: "6".repeat(64), backupPolicySha256: "7".repeat(64), recoveryPlanSha256: "8".repeat(64),
  realIntakeScopeSha256: "9".repeat(64), academicPolicySha256: "a".repeat(64),
  migrationPlanSha256: "c".repeat(64), rollbackPlanSha256: "d".repeat(64), officialPublication: false };
const rawScope = Buffer.from(JSON.stringify(scope) + "\n");
const scopeSha256 = crypto.createHash("sha256").update(rawScope).digest("hex");
const expected = { commit: scope.commit, archiveSha256: scope.archiveSha256, scopeSha256 };
const trustedScope = { ...Object.fromEntries(identities.map(key => [key, scope[key]])), scopeSha256 };
const repo = { full_name: "mohammadrezamie/university-course-scheduler" };
const ciEvidence = requiredWorkflowPaths.map((workflow, i) => {
  const id = i + 1;
  return { repository: repo, head_repository: repo, head_sha: scope.commit, head_branch: "main",
    event: "push", status: "completed", conclusion: "success", path: workflow, id, run_attempt: 1,
    qualifiedJobs: [...workflowContracts[workflow].jobs],
    artifactEvidence: expectedArtifacts(workflow, 1).map((name, index) => ({
      artifactId: id * 100 + index + 1, name, digest: "sha256:" + "a".repeat(64),
      sizeInBytes: 10, expired: false, workflowRunId: id, headSha: scope.commit,
      headBranch: "main", downloadedBytes: 10, bytesSha256: "a".repeat(64), bytesVerified: true,
    })) };
});
const policy = { schema: "vahedchi-cd-preflight-policy-v1", enabled: true, requiredWorkflows: [...requiredWorkflowPaths] };

function fixture(t) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "vahedchi-cd-"));
  fs.chmodSync(parent, 0o700);
  const decisions = path.join(parent, "decisions");
  fs.mkdirSync(decisions, { mode: 0o700 });
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const keys = {}, trust = {};
  for (const role of new Set(Object.values(authorities))) {
    keys[role] = crypto.generateKeyPairSync("ed25519");
    trust[role] = keys[role].publicKey.export({ type: "spki", format: "pem" });
  }
  let checkpoint = initializeCheckpoint(expected, trust, decisions, now);
  function append(gate, decision, issuedAt, expiresAt = now + 100) {
    const record = { schema: "vahedchi-review-v1", gate, decision, ...expected,
      evidenceSha256: "5".repeat(64), issuedAt, expiresAt };
    record.signature = crypto.sign(null, signedBytes(record), keys[authorities[gate]].privateKey).toString("hex");
    checkpoint = journal(expected, trust, decisions, checkpoint, record, now);
  }
  function approve() {
    Object.keys(authorities).filter(gate => gate !== "release").forEach(gate => append(gate, "approved", now - 20));
    append("release", "approved", now - 10);
  }
  return { append, approve, args: () => ({ rawScope, trustedScope, trust, decisions, checkpoint, ciEvidence, policy, now }) };
}

test("complete signed gates and exact five-workflow CI evidence match without activation", t => {
  const f = fixture(t); f.approve();
  const result = checkAdmission(f.args());
  assert.equal(result.reviewAndCiMatched, true);
  assert.equal(result.transferAllowed, false);
  assert.equal(result.activationAllowed, false);
  assert.deepEqual(result.qualificationRuns, ciEvidence.map(run => run.id));
});
test("missing, expired, withdrawn and rolled-back journal fail", t => {
  const f = fixture(t);
  assert.throws(() => checkAdmission(f.args()));
  f.approve();
  const old = f.args();
  assert.throws(() => checkAdmission({ ...old, now: now + 100 }));
  f.append("security", "withdrawn", now - 1);
  assert.throws(() => checkAdmission(f.args()));
  assert.throws(() => checkAdmission(old));
});
test("a later prerequisite approval makes owner approval stale", t => {
  const f = fixture(t); f.approve();
  f.append("security", "approved", now - 1);
  assert.throws(() => checkAdmission(f.args()));
});
test("wrong head, fork, PR, failed, incomplete, duplicate, skipped CI and disabled policy fail", t => {
  const f = fixture(t); f.approve();
  for (const patch of [{ head_sha: "f".repeat(40) }, { repository: { full_name: "other/fork" } },
    { head_repository: { full_name: "other/fork" } }, { head_branch: "feature" },
    { event: "pull_request" }, { conclusion: "failure" }, { conclusion: "skipped" },
    { status: "in_progress" }, { path: "other.yml" }, { id: 2 }, { run_attempt: 0 }]) {
    assert.throws(() => checkAdmission({ ...f.args(), ciEvidence: [
      { ...ciEvidence[0], ...patch }, ...ciEvidence.slice(1)] }));
  }
  assert.throws(() => checkAdmission({ ...f.args(), ciEvidence: ciEvidence.slice(0, 1) }));
  assert.throws(() => checkAdmission({ ...f.args(), policy: { ...policy, enabled: false } }));
  assert.throws(() => checkAdmission({ ...f.args(), policy: { ...policy, requiredWorkflows: [requiredWorkflowPaths[0]] } }));
  assert.throws(() => checkAdmission({ ...f.args(), trustedScope: { ...trustedScope, scopeSha256: "0".repeat(64) } }));
});
test("missing required jobs or evidence artifacts refuse admission", t => {
  const f = fixture(t); f.approve();
  const noJobs = ciEvidence.map((run,i) => i === 0 ? { ...run, qualifiedJobs: [] } : run);
  const noArtifacts = ciEvidence.map((run,i) => i === 1 ? { ...run, artifactEvidence: [] } : run);
  const badDigest = ciEvidence.map((run,i) => i === 1 ? { ...run,
    artifactEvidence: run.artifactEvidence.map(item => ({ ...item, digest: "bad" })) } : run);
  const missingByteProof = ciEvidence.map((run,i) => i === 1 ? { ...run,
    artifactEvidence: run.artifactEvidence.map(({ bytesVerified, downloadedBytes, bytesSha256, ...item }) => item) } : run);
  const wrongByteHash = ciEvidence.map((run,i) => i === 1 ? { ...run,
    artifactEvidence: run.artifactEvidence.map(item => ({ ...item, bytesSha256: "f".repeat(64) })) } : run);
  const wrongByteCount = ciEvidence.map((run,i) => i === 1 ? { ...run,
    artifactEvidence: run.artifactEvidence.map(item => ({ ...item, downloadedBytes: 9 })) } : run);
  const duplicateArtifact = ciEvidence.map((run,i) => i === 2 ? { ...run,
    artifactEvidence: run.artifactEvidence.map(item => ({ ...item, artifactId: ciEvidence[1].artifactEvidence[0].artifactId })) } : run);
  for (const evidence of [noJobs, noArtifacts, badDigest, missingByteProof, wrongByteHash, wrongByteCount, duplicateArtifact])
    assert.throws(() => checkAdmission({ ...f.args(), ciEvidence: evidence }));
});

test("dense PDF is an independent mandatory job and digest-bound artifact", t => {
  const f=fixture(t);f.approve();
  const combined=".github/workflows/scoped-combined-runtime.yml";
  assert.deepEqual(workflowContracts[combined].jobs,["combined","dense-pdf-print"]);
  assert.deepEqual(expectedArtifacts(combined,2),["scoped-combined-runtime-evidence-2","synthetic-dense-pdf-print-evidence-2"]);
  for(const mutate of [
    run=>({...run,qualifiedJobs:["combined"]}),
    run=>({...run,artifactEvidence:run.artifactEvidence.filter(a=>!a.name.startsWith("synthetic-dense-pdf"))}),
    run=>({...run,artifactEvidence:run.artifactEvidence.map(a=>a.name.startsWith("synthetic-dense-pdf")?{...a,bytesVerified:false}:a)}),
    run=>({...run,artifactEvidence:run.artifactEvidence.map(a=>a.name.startsWith("synthetic-dense-pdf")?{...a,name:"synthetic-dense-pdf-print-evidence-2"}:a)})
  ])assert.throws(()=>checkAdmission({...f.args(),ciEvidence:ciEvidence.map(run=>run.path===combined?mutate(run):run)}));
});

function privateInputs(f) {
  const args = f.args();
  const outside = path.join(path.dirname(args.decisions), "external");
  fs.mkdirSync(outside, { mode: 0o700 });
  const files = { decisions: args.decisions };
  for (const [name, value] of Object.entries({ scopeFile: args.rawScope,
    trustedFile: args.trustedScope, trustFile: args.trust,
    checkpointFile: args.checkpoint, policyFile: args.policy })) {
    files[name] = path.join(outside, name);
    fs.writeFileSync(files[name], Buffer.isBuffer(value) ? value : JSON.stringify(value) + "\n",
      { mode: 0o600, flag: "wx" });
  }
  return files;
}

test("private admission rechecks current approvals and inputs after remote collection", async t => {
  const f = fixture(t); f.approve();
  const files = privateInputs(f);
  let calls = 0;
  const collect = async request => {
    calls++;
    assert.equal(request.commit, scope.commit);
    assert.deepEqual(request.requiredPaths, requiredWorkflowPaths);
    return ciEvidence;
  };
  const accepted = await runAdmission(files, collect, () => now);
  assert.equal(accepted.activationAllowed, false);
  assert.equal(calls, 1);
  await assert.rejects(runAdmission(files, async () => {
    fs.writeFileSync(files.policyFile, JSON.stringify({ ...policy, enabled: false }) + "\n");
    return ciEvidence;
  }, () => now), /changed during collection/);
  await assert.rejects(runAdmission(files, collect, () => now));
  assert.equal(calls, 1);
  fs.writeFileSync(files.policyFile, JSON.stringify(policy) + "\n");
  let time = now;
  await assert.rejects(runAdmission(files, async () => {
    time += 100;
    return ciEvidence;
  }, () => time));
  await assert.rejects(runAdmission(files, async () => {
    f.append("security", "withdrawn", now - 1);
    fs.writeFileSync(files.checkpointFile, JSON.stringify(f.args().checkpoint) + "\n");
    return ciEvidence;
  }, () => now));
  await assert.rejects(runAdmission(files, collect, () => now));
  assert.equal(calls, 1, "withdrawn review must not initiate network collection");
});

test("scope uses the same private descriptor and bounded read rules as review inputs", t => {
  const f = fixture(t); f.approve();
  const files = privateInputs(f);
  assert.deepEqual(readAdmissionInputs(files).rawScope, rawScope);
  const original = files.scopeFile, outside = path.dirname(original);
  const link = path.join(outside, "scope-link");
  fs.symlinkSync(original, link);
  assert.throws(() => readAdmissionInputs({ ...files, scopeFile: link }));
  const hard = path.join(outside, "scope-hardlink");
  fs.linkSync(original, hard);
  assert.throws(() => readAdmissionInputs(files));
  fs.unlinkSync(hard);
  fs.chmodSync(outside, 0o755);
  assert.throws(() => readAdmissionInputs(files));
  fs.chmodSync(outside, 0o700);
  fs.writeFileSync(original, Buffer.alloc(16385));
  assert.throws(() => readAdmissionInputs(files));
  fs.writeFileSync(original, rawScope);
  fs.writeFileSync(files.policyFile, Buffer.concat([Buffer.from('{"bad":"'), Buffer.from([255]), Buffer.from('"}\n')]));
  assert.throws(() => readAdmissionInputs(files));
});
