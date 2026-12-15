"use strict";
// Informational local synthetic baseline. No live traffic, credentials or fixed CI latency assertions.
const assert=require("node:assert/strict");
const {performance}=require("node:perf_hooks");
const {mkdtempSync,rmSync,statSync}=require("node:fs");
const {tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace}=require("../src/local-workspace");
const dir=mkdtempSync(join(tmpdir(),"vch-perf-")),file=join(dir,"workspace.sqlite");
const samples=20,actor={id:"synthetic-benchmark",role:"member"};
let workspace;
function measure(fn){
 const durations=[];let firstMs,bytes;
 for(let i=0;i<samples+1;i++){
  const start=performance.now(),result=fn(),elapsed=performance.now()-start;
  assert.ok(result&&typeof result==="object");
  if(i===0){firstMs=elapsed;bytes=Buffer.byteLength(JSON.stringify(result));}else durations.push(elapsed);
 }
 durations.sort((a,b)=>a-b);
 const rounded=n=>Math.round(n*100)/100;
 return {samples,firstMs:rounded(firstMs),p50Ms:rounded(durations[Math.ceil(samples*.5)-1]),p95Ms:rounded(durations[Math.ceil(samples*.95)-1]),firstResponseJsonBytes:bytes};
}
try{
 initializeLocalWorkspace(file);workspace=openLocalWorkspace(file);
 const boot=workspace.call("schedulerBootstrap",[null],null,actor),t=boot.result.term,w=boot.result.intake.workspace;
 const operations={
  bootstrap:()=>workspace.call("schedulerBootstrap",[t],0,actor),
  manualCandidates:()=>workspace.call("schedulerRead",[t,w.courses[0].id],0,actor),
  studentSvg:()=>workspace.call("schedulerStudentExportFile",[t,"svg",false],0,actor),
  educationXlsx:()=>workspace.call("schedulerEducationReportFile",[t,{}],0,actor)
 };
 const results=Object.fromEntries(Object.entries(operations).map(([name,fn])=>[name,measure(fn)]));
 assert.equal(workspace.call("schedulerBootstrap",[t],0,actor).revision,0);
 console.log(JSON.stringify({profile:"seeded-small-synthetic",runtime:{node:process.version,v8:process.versions.v8,sqlite:process.versions.sqlite,platform:process.platform,arch:process.arch},fixture:{courses:w.courses.length,instructors:w.instructors.length,sections:w.sections.length,dbBytes:statSync(file).size},scope:"in-process local adapter; excludes HTTP, browser and live network; first timed call is not a cold start",results},null,2));
}finally{workspace?.close();rmSync(dir,{recursive:true,force:true});}
