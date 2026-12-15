"use strict";
const assert=require("node:assert/strict");
const {mkdtempSync,rmSync,existsSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace}=require("../src/local-workspace");
const {startLocalServer}=require("../src/local-server");
async function main(){
 const dir=mkdtempSync(join(tmpdir(),"vahedchin-local-")),file=join(dir,"workspace.sqlite");
 let a,b,server,n=0;
 const check=(label,fn)=>{fn();n++;console.log("ok - "+label);};
 try{
  check("no implicit local initialization",()=>{assert.throws(()=>openLocalWorkspace(file),{code:"ENOENT"});assert.equal(existsSync(file),false);});
  initializeLocalWorkspace(file);
  a=openLocalWorkspace(file);b=openLocalWorkspace(file);
  const initial=a.call("schedulerPilotTerms",[],null),term=initial.result[0];
  check("read does not change revision",()=>{assert.equal(initial.revision,0);assert.equal(a.call("schedulerIntakeRead",[term],0).revision,0);});
  const saved=a.call("schedulerAcademicSave",[term,{action:"createTerm",name:"Local synthetic term",copyCatalog:true}],0);
  check("write acknowledged after durable commit",()=>{assert.equal(saved.revision,1);assert.equal(b.call("schedulerPilotTerms",[],null).result.length,2);});
  check("stale clients rejected for reads and writes",()=>{assert.throws(()=>b.call("schedulerIntakeRead",[term],0),{code:"STALE_REVISION"});assert.throws(()=>b.call("schedulerAcademicSave",[term,{action:"createTerm",name:"Stale"}],0),{code:"STALE_REVISION"});});
  check("unlisted internal methods and raw proposal tickets refused",()=>{assert.throws(()=>a.call("exportState",[],1),{code:"UNKNOWN_METHOD"});assert.throws(()=>a.call("schedulerAcceptProposal",[{payload:{term}}],1),{code:"INVALID_TICKET"});});
  const assignment=a.call("schedulerCommand",[{term,action:"create",assignment:{course:"C01",instructor:"I01",day:"Monday",slot:"S4",room:null}}],1);
  check("manual assignment durably saved",()=>{assert.equal(assignment.result.ok,true);assert.equal(assignment.revision,2);});
  const rejected=a.call("schedulerCommand",[{term,action:"create",assignment:{course:"C01",instructor:"I01",day:"Monday",slot:"S4",room:null}}],2);
  check("conflicting assignment does not advance revision",()=>{assert.equal(rejected.result.ok,false);assert.equal(rejected.revision,2);});
  check("authenticated read parity and actor-bound proposals",()=>{
   const member={id:"synthetic-reader",role:"member"},other={id:"other-reader",role:"member"},root={id:"root-reader",role:"root"};
   for(const [method,args] of [["schedulerPilotTerms",[]],["schedulerAcademicRead",[term]],["schedulerHistory",[term]],["schedulerIntakeRead",[term]],["schedulerRead",[term,"C01"]],["schedulerQualityEntryRead",[term]],["schedulerQualityOverview",[term]],["schedulerEducationReport",[term,{}]],["schedulerEducationReportFile",[term,{}]],["schedulerPendingEducationRead",[term,"C01"]],["schedulerStudentExport",[term,false]],["schedulerStudentExportFile",[term,"svg",false]]]){
    assert.deepEqual(a.call(method,args,2,member),a.call(method,args,2,root),method);
    assert.deepEqual(a.call(method,args,2,member),a.call(method,args,2),method);
   }
   assert.equal(a.call("schedulerSession",[term],2,member).result.role,"member");
   assert.equal(a.call("schedulerSession",[term],2,root).result.role,"admin");
   assert.throws(()=>a.call("schedulerAccessRead",[term],2,member),{code:"DENIED"});
   const proposed=a.call("schedulerPropose",[term],2,member).result.proposals.find(x=>x.ticket);
   assert.ok(proposed,"fixture must produce a ticket");
   assert.throws(()=>a.call("schedulerAcceptProposal",[proposed.ticket],2,other),{code:"INVALID_TICKET"});
   assert.equal(a.call("schedulerPilotTerms",[],null).revision,2);
  });
  a.close();a=null;b.close();b=null;
  a=openLocalWorkspace(file);
  check("restart preserves term, assignment and exports",()=>{
   assert.equal(a.call("schedulerPilotTerms",[],null).revision,2);
   assert.equal(a.call("schedulerIntakeRead",[term],2).result.workspace.sections.length,1);
   assert.equal(a.call("schedulerEducationReportFile",[term,{}],2).result.bytes[0],0x50);
  });
  a.close();a=null;
  server=await startLocalServer(file);
  const html=await (await fetch(server.url)).text(),match=html.match(/"X-Vahedchin-Local":"([a-f0-9]{64})"/);
  assert.ok(match);
  const rpc=(headers,body)=>fetch(server.url+"/rpc",{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
  const body={method:"schedulerPilotTerms",args:[],revision:null};
  assert.equal((await rpc({},body)).status,403);
  assert.equal((await rpc({Origin:"https://example.invalid","X-Vahedchin-Local":match[1]},body)).status,403);
  const good=await rpc({Origin:server.url,"X-Vahedchin-Local":match[1]},body);
  assert.equal(good.status,200);assert.equal((await good.json()).revision,2);
  n++;console.log("ok - loopback HTTP requires origin and process token");
  console.log(n+" local workspace checks passed");
 }finally{if(server)await server.close();a?.close();b?.close();rmSync(dir,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
