"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { collectCiEvidence, githubReader } = require("../scripts/cd-github-evidence.cjs");
const { requiredWorkflowPaths } = require("../scripts/cd-admission-preflight.cjs");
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
function fixture(mutate = value => value) {
  let calls = 0;
  const runs = paths.map((path,i) => ({ id: i+1, workflow_id: i+10, run_number: 1,
    run_attempt: 1, repository: repo, head_repository: repo, head_sha: commit,
    head_branch: "main", event: "push", status: "completed", conclusion: "success",
    path, updated_at: "2026-12-17T00:00:00Z" }));
  return async endpoint => {
    calls++;
    let result;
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
    } else if (endpoint.startsWith("/actions/runs/")) result = runs.find(row=>endpoint.endsWith("/"+row.id));
    else throw Error("Unexpected request");
    return mutate(structuredClone(result),endpoint,calls);
  };
}
const collect = read => collectCiEvidence({commit,requiredPaths:paths,read});
test("collect exact current main runs and bounded admission data", async()=>{
  const result = await collect(fixture());
  assert.deepEqual(result.map(x=>x.id),paths.map((_,i)=>i+1));
  assert.ok(result.every(x=>x.head_sha===commit && x.conclusion==="success"));
  assert.equal(Object.hasOwn(result[0],"updated_at"),false);
});
test("reject main movement, inactive workflow and truncated list", async()=>{
  for (const mutation of [
    (v,p,n)=>p.includes("/git/ref/")&&n>1?{...v,object:{type:"commit",sha:"b".repeat(40)}}:v,
    (v,p)=>p.includes("/actions/workflows/")&&!p.includes("/runs?")?{...v,state:"disabled_manually"}:v,
    (v,p)=>p.includes("/runs?")?{...v,total_count:2}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:[],total_count:0}:v,
  ]) await assert.rejects(collect(fixture(mutation)));
});
test("reject rerun, latest failed run, wrong repo or changed listing", async()=>{
  for (const mutation of [
    (v,p)=>p.startsWith("/actions/runs/")?{...v,run_attempt:2}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:v.workflow_runs.map(r=>({...r,head_sha:"b".repeat(40)}))}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:v.workflow_runs.map(r=>({...r,head_repository:{full_name:"fork/repo"}}))}:v,
    (v,p)=>p.includes("/runs?")?{...v,workflow_runs:v.workflow_runs.map(r=>({...r,conclusion:"failure"}))}:p.startsWith("/actions/runs/")?{...v,conclusion:"failure"}:v,
    (v,p,n)=>p.startsWith("/actions/runs/")&&n>7?{...v,updated_at:"later"}:v,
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
