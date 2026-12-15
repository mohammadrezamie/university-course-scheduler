"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../src/local-workspace");
const {exportSnapshotRecord}=require("../src/transactional-store");
const dir=mkdtempSync(join(tmpdir(),"vch-header-")),file=join(dir,"workspace.sqlite");
let w,n=0;const check=(label,fn)=>{fn();console.log("ok - "+label);n++;};
try{
 initializeLocalWorkspace(file);w=openLocalWorkspace(file);
 const actor={id:"synthetic-member",role:"member"},term=w.call("schedulerPilotTerms",[],null).result[0];
 const header={major:"Synthetic major",degree:"Test",track:"",programCode:"001",headName:"Synthetic head",version:"2"};
 check("legacy payload has no header",()=>{assert.equal(w.call("schedulerIntakeRead",[term],0,actor).result.educationHeader,null);assert.equal(JSON.parse(exportSnapshotRecord(file,codec).payload).schemaVersion,1);});
 check("save with actor audit and bootstrap read",()=>{assert.equal(w.call("schedulerEducationHeaderSave",[term,header],0,actor).revision,1);assert.deepEqual(w.call("schedulerBootstrap",[term],1,actor).result.intake.educationHeader,header);const e=w.call("schedulerHistory",[term],1,actor).result.events.find(e=>e.action==="ویرایش سربرگ آموزش");assert.equal(e.actor,actor.id);assert.equal(JSON.parse(e.before),null);assert.deepEqual(JSON.parse(e.after),header);});
 check("invalid values, unknown fields and stale writes leave state unchanged",()=>{const before=exportSnapshotRecord(file,codec);for(const h of [null,[],{major:4},{major:"x".repeat(121)},{major:"x\u0000y"},{status:"approved"}])assert.throws(()=>w.call("schedulerEducationHeaderSave",[term,h],1,actor));assert.throws(()=>w.call("schedulerEducationHeaderSave",[term,header],0,actor),{code:"STALE_REVISION"});assert.deepEqual(exportSnapshotRecord(file,codec),before);});
 w.close();w=openLocalWorkspace(file);
 check("restart, default report and explicit one-off overrides",()=>{assert.deepEqual(w.call("schedulerIntakeRead",[term],1,actor).result.educationHeader,header);assert.ok(w.call("schedulerEducationReport",[term,{}],1,actor).result.includes("Synthetic head"));assert.ok(Buffer.from(w.call("schedulerEducationReportFile",[term,{}],1,actor).result.bytes).includes(Buffer.from("Synthetic head")));assert.ok(!w.call("schedulerEducationReport",[term,{headName:""}],1,actor).result.includes("Synthetic head"));assert.ok(!w.call("schedulerStudentExport",[term,false],1,actor).result.includes("Synthetic head"));});
 check("v3 backup preserves header, rejects downgrade and broken references",()=>{const raw=exportSnapshotRecord(file,codec).payload;assert.equal(JSON.parse(raw).schemaVersion,3);const a=codec.decode(raw);assert.deepEqual(a.schedulerIntakeRead(term).educationHeader,header);assert.throws(()=>codec.decode(raw.replace('"schemaVersion":3','"schemaVersion":1')));const bad=a.exportState();bad.educationHeaders[0].term="missing";assert.throws(()=>codec.decode(codec.encode({exportState:()=>bad})));});
 check("catalog reuse excludes header and archived term refuses save",()=>{const other=w.call("schedulerAcademicSave",[term,{action:"createTerm",name:"Synthetic second",copyCatalog:true}],1,actor).result.id;assert.equal(w.call("schedulerIntakeRead",[other],2,actor).result.educationHeader,null);w.call("schedulerAcademicSave",[term,{action:"archiveTerm"}],2,actor);assert.deepEqual(w.call("schedulerIntakeRead",[term],3,actor).result.educationHeader,header);assert.throws(()=>w.call("schedulerEducationHeaderSave",[term,header],3,actor));});
 console.log(n+" education header checks passed");
}finally{w?.close();rmSync(dir,{recursive:true,force:true});}
