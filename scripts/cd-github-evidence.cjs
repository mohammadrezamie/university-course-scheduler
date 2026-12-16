"use strict";
// Trusted off-host collector. No write permission, package transfer or activation.
const assert = require("node:assert/strict");
const { verifyCiEvidence, requiredWorkflowPaths } = require("./cd-admission-preflight.cjs");

const repository = "mohammadrezamie/university-course-scheduler";
const api = "https://api.github.com/repos/" + repository;
const shaPattern = /^[a-f0-9]{40}$/;
const pathPattern = /^\.github\/workflows\/[a-zA-Z0-9_-]+\.ya?ml$/;

function workflowPolicy(paths) {
  assert.ok(Array.isArray(paths) && paths.length >= requiredWorkflowPaths.length && paths.length <= 32);
  assert.equal(new Set(paths).size, paths.length);
  assert.ok(requiredWorkflowPaths.every(item => paths.includes(item)));
  for (const item of paths) assert.match(item, pathPattern);
}

async function githubReader(token, fetchImpl = globalThis.fetch) {
  assert.ok(typeof token === "string" && token.length > 0 && token.length <= 4096 && !/\s/.test(token));
  return async endpoint => {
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
    return current;
  }
  await main();
  const first = [];
  for (const workflow of requiredPaths) first.push(await latest(workflow));
  verifyCiEvidence(commit, first, requiredPaths);
  // Detect new runs, reruns and main changes during collection. Recheck immediately
  // before each eventual transfer; this is not a permanent authorization.
  const second = [];
  for (const workflow of requiredPaths) second.push(await latest(workflow));
  verifyCiEvidence(commit, second, requiredPaths);
  for (let i=0; i<first.length; i++) {
    for (const key of ["id", "run_attempt", "updated_at", "status", "conclusion"])
      assert.equal(first[i][key], second[i][key], "Workflow changed during recheck");
  }
  await main();
  // Keep the bounded existing admission schema; no tokens or arbitrary API payload.
  return second.map(run => ({
    repository: { full_name: run.repository.full_name },
    head_repository: { full_name: run.head_repository.full_name },
    head_sha: run.head_sha, head_branch: run.head_branch, event: run.event,
    status: run.status, conclusion: run.conclusion, path: run.path,
    id: run.id, run_attempt: run.run_attempt,
  }));
}

module.exports = { collectCiEvidence, githubReader };
