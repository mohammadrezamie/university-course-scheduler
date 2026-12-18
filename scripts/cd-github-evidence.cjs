"use strict";
// Trusted off-host collector. Read-only; no package transfer, write permission or activation.
const assert = require("node:assert/strict");
const { verifyCiEvidence, requiredWorkflowPaths, workflowContracts,
  expectedArtifacts } = require("./cd-admission-preflight.cjs");

const repository = "mohammadrezamie/university-course-scheduler";
const api = "https://api.github.com/repos/" + repository;
const shaPattern = /^[a-f0-9]{40}$/;
const pathPattern = /^\.github\/workflows\/[a-zA-Z0-9_-]+\.ya?ml$/;
const digestPattern = /^sha256:[a-f0-9]{64}$/;
const MAX_ARTIFACT_BYTES = 768 * 1024 * 1024;
const MAX_TOTAL_ARTIFACT_BYTES = 2 * 1024 * 1024 * 1024;
const crypto = require("node:crypto");

function allowedArtifactHost(host) {
  const value = host.toLowerCase();
  return value === "github.com" || value === "objects.githubusercontent.com" ||
    value.endsWith(".blob.core.windows.net") ||
    value.endsWith(".actions.githubusercontent.com");
}

function workflowPolicy(paths) {
  assert.ok(Array.isArray(paths));
  assert.deepEqual([...paths].sort(), [...requiredWorkflowPaths].sort());
  assert.equal(new Set(paths).size, paths.length);
  for (const item of paths) assert.match(item, pathPattern);
}

async function githubReader(token, fetchImpl = globalThis.fetch) {
  assert.ok(typeof token === "string" && token.length > 0 && token.length <= 4096 && !/\s/.test(token));
  const read = async endpoint => {
    assert.ok(endpoint.startsWith("/") && !endpoint.startsWith("//"));
    const response = await fetchImpl(api + endpoint, {
      method: "GET", redirect: "error", cache: "no-store",
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28" },
      signal: AbortSignal.timeout(15000),
    });
    assert.equal(response.status, 200, "GitHub API refused or unavailable");
    assert.ok(response.body && typeof response.body.getReader === "function");
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        assert.ok(size <= 4 * 1024 * 1024, "GitHub response exceeds bound");
        chunks.push(Buffer.from(value));
      }
    } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  };
  read.downloadArtifact = async artifact => {
    assert.ok(Number.isSafeInteger(artifact.artifactId) && artifact.artifactId > 0);
    assert.match(artifact.digest, digestPattern);
    assert.ok(Number.isSafeInteger(artifact.sizeInBytes) && artifact.sizeInBytes > 0 &&
      artifact.sizeInBytes <= MAX_ARTIFACT_BYTES, "Artifact exceeds the byte-verification bound");
    const endpoint = api + "/actions/artifacts/" + artifact.artifactId + "/zip";
    const redirect = await fetchImpl(endpoint, {
      method: "GET", redirect: "manual", cache: "no-store",
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28" },
      signal: AbortSignal.timeout(30000),
    });
    assert.equal(redirect.status, 302, "Artifact API did not return its expected signed redirect");
    const location = redirect.headers.get("location");
    assert.ok(typeof location === "string" && location.length > 0 && location.length <= 8192);
    const signed = new URL(location);
    assert.equal(signed.protocol, "https:");
    assert.equal(signed.username, "");
    assert.equal(signed.password, "");
    assert.equal(signed.port, "");
    assert.equal(signed.hash, "");
    assert.ok(allowedArtifactHost(signed.hostname), "Artifact redirect host is not allowlisted");
    const response = await fetchImpl(signed.href, {
      method: "GET", redirect: "error", cache: "no-store",
      headers: { Accept: "application/zip,application/octet-stream" },
      signal: AbortSignal.timeout(120000),
    });
    assert.equal(response.status, 200, "Artifact download failed");
    const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    assert.ok(["application/zip", "application/octet-stream", "application/x-zip-compressed"].includes(contentType));
    const contentLength = response.headers.get("content-length");
    if (contentLength !== null) assert.equal(Number(contentLength), artifact.sizeInBytes);
    assert.ok(response.body && typeof response.body.getReader === "function");
    const reader = response.body.getReader(), hash = crypto.createHash("sha256");
    let size = 0, complete = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) { complete = true; break; }
        size += value.byteLength;
        assert.ok(size <= artifact.sizeInBytes && size <= MAX_ARTIFACT_BYTES,
          "Artifact stream exceeded its declared size");
        hash.update(value);
      }
    } finally {
      if (!complete) await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    assert.equal(size, artifact.sizeInBytes, "Downloaded artifact size differs from GitHub metadata");
    const sha256 = hash.digest("hex");
    assert.equal("sha256:" + sha256, artifact.digest, "Downloaded artifact bytes differ from GitHub digest");
    return { bytes: size, sha256 };
  };
  return read;
}
function qualifyJobs(listing, run, workflow) {
  const expected = workflowContracts[workflow].jobs;
  assert.ok(Array.isArray(listing.jobs) && listing.jobs.length <= 100 &&
    listing.total_count === listing.jobs.length);
  const seen = new Set(), ids = new Set();
  for (const job of listing.jobs) {
    assert.equal(job.run_id, run.id);
    assert.ok(Number.isSafeInteger(job.id) && job.id > 0 && !ids.has(job.id));
    assert.ok(expected.includes(job.name) && !seen.has(job.name));
    assert.equal(job.status, "completed");
    assert.equal(job.conclusion, "success");
    if (job.run_attempt !== undefined) assert.equal(job.run_attempt, run.run_attempt);
    seen.add(job.name);
    ids.add(job.id);
  }
  assert.deepEqual([...seen].sort(), [...expected].sort());
  return [...seen].sort();
}

function qualifyArtifacts(listing, run, workflow, commit) {
  assert.ok(Array.isArray(listing.artifacts) && listing.artifacts.length <= 100 &&
    listing.total_count === listing.artifacts.length);
  const bases = workflowContracts[workflow].artifactBases;
  const seen = new Set(), ids = new Set(), selected = [];
  for (const artifact of listing.artifacts) {
    const meta = artifact.workflow_run;
    assert.equal(meta?.id, run.id);
    assert.equal(meta.head_sha, commit);
    assert.equal(meta.head_branch, "main");
    assert.equal(meta.repository_id, meta.head_repository_id);
    assert.ok(Number.isSafeInteger(artifact.id) && artifact.id > 0 && !ids.has(artifact.id));
    const base = bases.find(name => artifact.name.startsWith(name + "-"));
    assert.ok(base, "Unexpected qualification artifact");
    const attemptText = artifact.name.slice(base.length + 1);
    assert.match(attemptText, /^[1-9][0-9]*$/);
    const attempt = Number(attemptText);
    assert.ok(attempt <= run.run_attempt);
    const key = base + "-" + attempt;
    assert.ok(!seen.has(key), "Duplicate artifact attempt");
    seen.add(key);
    ids.add(artifact.id);
    if (attempt !== run.run_attempt) continue;
    assert.match(artifact.digest, digestPattern);
    assert.ok(Number.isSafeInteger(artifact.size_in_bytes) && artifact.size_in_bytes > 0 &&
      artifact.size_in_bytes <= MAX_ARTIFACT_BYTES);
    assert.equal(artifact.expired, false);
    selected.push({ artifactId: artifact.id, name: artifact.name, digest: artifact.digest,
      sizeInBytes: artifact.size_in_bytes, expired: artifact.expired,
      workflowRunId: meta.id, headSha: meta.head_sha, headBranch: meta.head_branch });
  }
  assert.deepEqual(selected.map(item => item.name).sort(), expectedArtifacts(workflow, run.run_attempt));
  return selected.sort((a,b) => a.name.localeCompare(b.name));
}
async function collectCiEvidence({ commit, requiredPaths, read }) {
  assert.match(commit, shaPattern);
  workflowPolicy(requiredPaths);
  async function main() {
    const ref = await read("/git/ref/heads/main");
    assert.equal(ref.ref, "refs/heads/main");
    assert.equal(ref.object?.type, "commit");
    assert.equal(ref.object?.sha, commit, "Requested release is not current main");
  }
  async function latest(workflow) {
    const name = workflow.split("/").at(-1);
    const meta = await read("/actions/workflows/" + encodeURIComponent(name));
    assert.equal(meta.path, workflow);
    assert.equal(meta.state, "active");
    assert.ok(Number.isSafeInteger(meta.id) && meta.id > 0);
    const query = new URLSearchParams({ branch: "main", event: "push", head_sha: commit, per_page: "100" });
    const listing = await read("/actions/workflows/" + meta.id + "/runs?" + query);
    assert.ok(Array.isArray(listing.workflow_runs) && listing.workflow_runs.length > 0 &&
      listing.total_count === listing.workflow_runs.length && listing.total_count <= 100,
      "Missing or truncated exact workflow runs");
    const ids = new Set(), numbers = new Set();
    for (const run of listing.workflow_runs) {
      assert.equal(run.workflow_id, meta.id);
      assert.equal(run.head_sha, commit);
      assert.equal(run.head_branch, "main");
      assert.equal(run.event, "push");
      assert.equal(run.repository?.full_name, repository);
      assert.equal(run.head_repository?.full_name, repository);
      assert.ok(Number.isSafeInteger(run.id) && run.id > 0 && !ids.has(run.id));
      assert.ok(Number.isSafeInteger(run.run_number) && run.run_number > 0 && !numbers.has(run.run_number));
      ids.add(run.id); numbers.add(run.run_number);
    }
    const selected = [...listing.workflow_runs].sort((a,b) => b.run_number - a.run_number)[0];
    const current = await read("/actions/runs/" + selected.id);
    for (const key of ["id", "workflow_id", "run_number", "run_attempt", "status", "conclusion"])
      assert.equal(current[key], selected[key], "Workflow changed during collection");
    assert.equal(current.path, workflow);
    const jobs = qualifyJobs(await read("/actions/runs/" + current.id + "/jobs?per_page=100"), current, workflow);
    const artifacts = qualifyArtifacts(await read("/actions/runs/" + current.id + "/artifacts?per_page=100"),
      current, workflow, commit);
    return { ...current, qualifiedJobs: jobs, artifactEvidence: artifacts };
  }
  await main();
  const first = [];
  for (const workflow of requiredPaths) first.push(await latest(workflow));
  verifyCiEvidence(commit, first, requiredPaths, false);
  let totalArtifactBytes = 0;
  for (const run of first) {
    for (const artifact of run.artifactEvidence) {
      assert.equal(typeof read.downloadArtifact, "function",
        "A trusted byte-level artifact downloader is required");
      const verified = await read.downloadArtifact(artifact);
      assert.deepEqual(Object.keys(verified).sort(), ["bytes", "sha256"]);
      assert.equal(verified.bytes, artifact.sizeInBytes);
      assert.match(verified.sha256, /^[a-f0-9]{64}$/);
      assert.equal(artifact.digest, "sha256:" + verified.sha256);
      totalArtifactBytes += verified.bytes;
      assert.ok(totalArtifactBytes <= MAX_TOTAL_ARTIFACT_BYTES,
        "Qualification artifacts exceed the aggregate download bound");
      artifact.downloadedBytes = verified.bytes;
      artifact.bytesSha256 = verified.sha256;
      artifact.bytesVerified = true;
    }
  }
  verifyCiEvidence(commit, first, requiredPaths, true);
  const second = [];
  for (const workflow of requiredPaths) second.push(await latest(workflow));
  verifyCiEvidence(commit, second, requiredPaths, false);
  const metadata = item => ({ artifactId: item.artifactId, name: item.name, digest: item.digest,
    sizeInBytes: item.sizeInBytes, expired: item.expired, workflowRunId: item.workflowRunId,
    headSha: item.headSha, headBranch: item.headBranch });
  for (let i=0; i<first.length; i++) {
    for (const key of ["id", "run_attempt", "updated_at", "status", "conclusion"])
      assert.equal(first[i][key], second[i][key], "Workflow changed during recheck");
    assert.deepEqual(first[i].qualifiedJobs, second[i].qualifiedJobs);
    assert.deepEqual(first[i].artifactEvidence.map(metadata), second[i].artifactEvidence.map(metadata));
    const verifiedById = new Map(first[i].artifactEvidence.map(item => [item.artifactId, item]));
    for (const item of second[i].artifactEvidence) {
      const previous = verifiedById.get(item.artifactId);
      assert.ok(previous, "Artifact changed during recheck");
      item.downloadedBytes = previous.downloadedBytes;
      item.bytesSha256 = previous.bytesSha256;
      item.bytesVerified = previous.bytesVerified;
    }
  }
  verifyCiEvidence(commit, second, requiredPaths, true);
  await main();
  return second.map(run => ({
    repository: { full_name: run.repository.full_name },
    head_repository: { full_name: run.head_repository.full_name },
    head_sha: run.head_sha, head_branch: run.head_branch, event: run.event,
    status: run.status, conclusion: run.conclusion, path: run.path,
    id: run.id, run_attempt: run.run_attempt,
    qualifiedJobs: run.qualifiedJobs, artifactEvidence: run.artifactEvidence,
  }));
}
module.exports = { collectCiEvidence, githubReader, qualifyJobs, qualifyArtifacts };
