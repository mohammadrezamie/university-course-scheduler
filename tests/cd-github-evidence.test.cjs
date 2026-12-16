"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { collectCiEvidence, githubReader } = require("../scripts/cd-github-evidence.cjs");
const { requiredWorkflowPaths, workflowContracts, expectedArtifacts } = require("../scripts/cd-admission-preflight.cjs");
const commit = "a".repeat(40);
const repo = { full_name: "mohammadrezamie/university-course-scheduler" };
const paths = [...requiredWorkflowPaths];

test("release admission requires the complete five-workflow qualification set", () => {
  assert.deepEqual([...paths].sort(), [
    ".github/workflows/runtime-only-contract.yml",
    ".github/workflows/scoped-combined-runtime.yml",
    ".github/workflows/scoped-optimized-qualification.yml",
    ".github/workflows/scoped-proxy-rehearsal.yml",
    ".github/workflows/scoped-renderer-runtime.yml",
  ].sort());
});

function fixture(mutate = value => value, attempt = 1, includePrevious = false) {
  let calls = 0;
  const detailCounts = new Map();
  const runs = paths.map((path,i) => ({ id: i+1, workflow_id: i+10, run_number: 1,
    run_attempt: attempt, repository: repo, head_repository: repo, head_sha: commit,
    head_branch: "main", event: "push", status: "completed", conclusion: "success",
    path, updated_at: "2026-12-17T00:00:00Z" }));
  const jobs = new Map(runs.map(run => [run.id, {
    total_count: workflowContracts[run.path].jobs.length,
    jobs: workflowContracts[run.path].jobs.map((name,i) => ({
      id: run.id * 100 + i + 1, run_id: run.id, name, status: "completed",
      conclusion: "success", run_attempt: attempt,
    })),
  }]));
  const artifacts = new Map(runs.map(run => {
    const names = includePrevious
      ? [...expectedArtifacts(run.path, 1), ...expectedArtifacts(run.path, attempt)]
      : expectedArtifacts(run.path, attempt);
    return [run.id, {
      total_count: names.length,
      artifacts: names.map((name,i) => ({
        id: run.id * 1000 + i + 1, name, size_in_bytes: 100, expired: false,
        digest: "sha256:" + String(i+1).padStart(64,"a"),
        workflow_run: { id: run.id, repository_id: 1, head_repository_id: 1,
          head_branch: "main", head_sha: commit },
      })),
    }];
  }));
  return async endpoint => {
    calls++;
    let result, detailCount;
    if (endpoint === "/git/ref/heads/main") result = { ref:"refs/heads/main", object:{type:"commit",sha:commit} };
    else if (endpoint.startsWith("/actions/workflows/") && !endpoint.includes("/runs?")) {
      const row = runs.find(row => endpoint.endsWith(row.path.split("/").at(-1)));
      result = { path:row.path, id:row.workflow_id, state:"active" };
    } else if (endpoint.includes("/runs?")) {
      const row = runs.find(row => endpoint.includes("/"+row.workflow_id+"/runs?"));
      const query = new URLSearchParams(endpoint.split("?")[1]);
      assert.equal(query.get("head_sha"),commit);
      assert.equal(query.get("branch"),"main");
      assert.equal(query.get("event"),"push");
      result = { total_count:1, workflow_runs:[row] };
    } else {
      const jobMatch = endpoint.match(/^\/actions\/runs\/([0-9]+)\/jobs\?/);
      const artifactMatch = endpoint.match(/^\/actions\/runs\/([0-9]+)\/artifacts\?/);
      const detailMatch = endpoint.match(/^\/actions\/runs\/([0-9]+)$/);
      if (jobMatch) result = jobs.get(Number(jobMatch[1]));
      else if (artifactMatch) result = artifacts.get(Number(artifactMatch[1]));
      else if (detailMatch) {
        const id = Number(detailMatch[1]);
        detailCount = (detailCounts.get(id) || 0) + 1;
        detailCounts.set(id, detailCount);
        result = runs.find(row => row.id === id);
      } else throw Error("Unexpected request: " + endpoint);
    }
    return mutate(structuredClone(result), endpoint, calls, detailCount);
  };
}
const collect = read => collectCiEvidence({commit,requiredPaths:paths,read});

test("collect exact current main runs, required jobs and digest-bound artifacts", async()=>{
  const result = await collect(fixture());
  assert.deepEqual(result.map(x=>x.id),paths.map((_,i)=>i+1));
  assert.ok(result.every(x=>x.head_sha===commit && x.conclusion==="success"));
  for (const run of result) {
    assert.deepEqual(run.qualifiedJobs, [...workflowContracts[run.path].jobs].sort());
    assert.deepEqual(run.artifactEvidence.map(x=>x.name), expectedArtifacts(run.path,1));
  }
  assert.equal(Object.hasOwn(result[0],"updated_at"),false);
});

test("accept current rerun artifacts and ignore only older attempt artifacts", async()=>{
  const result = await collect(fixture(value => value, 2, true));
  for (const run of result)
    assert.deepEqual(run.artifactEvidence.map(x=>x.name), expectedArtifacts(run.path,2));
});

test("reject main movement, inactive workflow and truncated run listing", async()=>{
  for (const mutation of [
    (v,p,n)=>p.includes("/git/ref/")&&n>1?{...v,object:{type:"commit",sha:"b".repeat(40)}}:v,
    (v,p)=>p.includes("/actions/workflows/")&&!p.includes("/runs?")?{...v,state:"disabled_manually"}:v,
    (v,p)=>p.includes("/runs?")?{...v,total_count:2}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:[],total_count:0}:v,
  ]) await assert.rejects(collect(fixture(mutation)));
});

test("reject missing, failed, duplicate or wrong-run required jobs", async()=>{
  for (const mutation of [
    (v,p)=>p.includes("/jobs?")?{...v,jobs:v.jobs.slice(1)}:v,
    (v,p)=>p.includes("/jobs?")?{...v,jobs:v.jobs.map((j,i)=>i?j:{...j,conclusion:"failure"})}:v,
    (v,p)=>p.includes("/jobs?")?{...v,jobs:v.jobs.map((j,i)=>i?j:{...j,run_id:999})}:v,
    (v,p)=>p.includes("/jobs?")&&v.jobs.length>1?{...v,jobs:[v.jobs[0],v.jobs[0],...v.jobs.slice(2)]}:v,
  ]) await assert.rejects(collect(fixture(mutation)));
});

test("reject missing, expired, malformed or cross-commit artifacts", async()=>{
  for (const mutation of [
    (v,p)=>p.includes("/artifacts?")&&v.artifacts.length?{...v,artifacts:v.artifacts.slice(1)}:v,
    (v,p)=>p.includes("/artifacts?")&&v.artifacts.length?{...v,artifacts:v.artifacts.map(a=>({...a,expired:true}))}:v,
    (v,p)=>p.includes("/artifacts?")&&v.artifacts.length?{...v,artifacts:v.artifacts.map(a=>({...a,digest:"bad"}))}:v,
    (v,p)=>p.includes("/artifacts?")&&v.artifacts.length?{...v,artifacts:v.artifacts.map(a=>({...a,workflow_run:{...a.workflow_run,head_sha:"b".repeat(40)}}))}:v,
    (v,p)=>p.includes("/artifacts?")&&v.artifacts.length?{...v,artifacts:v.artifacts.map(a=>({...a,name:"unexpected-1"}))}:v,
  ]) await assert.rejects(collect(fixture(mutation)));
});

test("reject rerun, failed latest run, wrong repo or changed listing", async()=>{
  for (const mutation of [
    (v,p)=>p.match(/^\/actions\/runs\/[0-9]+$/)?{...v,run_attempt:2}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:v.workflow_runs.map(r=>({...r,head_sha:"b".repeat(40)}))}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:v.workflow_runs.map(r=>({...r,head_repository:{full_name:"fork/repo"}}))}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:v.workflow_runs.map(r=>({...r,conclusion:"failure"}))}:p.match(/^\/actions\/runs\/[0-9]+$/)?{...v,conclusion:"failure"}:v,
    (v,p,n,detailCount)=>p.match(/^\/actions\/runs\/[0-9]+$/)&&detailCount>1?{...v,updated_at:"later"}:v,
  ]) await assert.rejects(collect(fixture(mutation)));
});

test("read-only API uses fixed HTTPS host and refuses HTTP errors or redirects", async()=>{
  const read = await githubReader("test-token",async (url,options)=>{
    assert.equal(url,"https://api.github.com/repos/"+repo.full_name+"/git/ref/heads/main");
    assert.equal(options.method,"GET"); assert.equal(options.redirect,"error");
    assert.equal(options.headers.Authorization,"Bearer test-token");
    return new Response(JSON.stringify({ok:true}),{status:200});
  });
  assert.deepEqual(await read("/git/ref/heads/main"),{ok:true});
  await assert.rejects(read("//other.invalid"));
  const denied = await githubReader("test-token",async()=>new Response("",{status:403}));
  await assert.rejects(denied("/git/ref/heads/main"));
  const redirected = await githubReader("test-token",async()=>new Response("",{status:302}));
  await assert.rejects(redirected("/git/ref/heads/main"));
});
