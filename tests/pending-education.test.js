"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../src/local-workspace");
const {exportSnapshotRecord}=require("../src/transactional-store");
const dir=mkdtempSync(join(tmpdir(),"vch-pending-")),file=join(dir,"workspace.sqlite");
let w,n=0;const check=(label,fn)=>{fn();console.log("ok - "+label);n++;};
try{
 initializeLocalWorkspace(file);w=openLocalWorkspace(file);
 const actor={id:"synthetic-member",role:"member"},term=w.call("schedulerPilotTerms",[],null).result[0],value={notes:"Synthetic pending only",mainCapacity:0};
 const read=rev=>w.call("schedulerPendingEducationRead",[term,"C01"],rev,actor).result;
 const save=(v,rev)=>w.call("schedulerPendingEducationSave",[term,"C01",v],rev,actor);
 check("empty defaults and remaining demand",()=>{assert.equal(read(0).details,null);assert.equal(read(0).remaining,3);});
 check("save and actor audit",()=>{assert.equal(save(value,0).revision,1);assert.deepEqual(read(1).details,value);const e=w.call("schedulerHistory",[term],1,actor).result.events.find(x=>x.action==="ویرایش ردیف تخصیص‌نیافته آموزش");assert.equal(e.actor,actor.id);assert.equal(JSON.parse(e.after).details.mainCapacity,0);});
 check("invalid payload, unknown course and stale write atomic",()=>{const before=exportSnapshotRecord(file,codec);for(const x of [null,{mainCapacity:-1},{notes:"x".repeat(2001)},{givenName:"Not assigned"}])assert.throws(()=>save(x,1));assert.throws(()=>w.call("schedulerPendingEducationSave",[term,"missing",value],1,actor));assert.throws(()=>save(value,0),{code:"STALE_REVISION"});assert.deepEqual(exportSnapshotRecord(file,codec),before);});
 w.close();w=openLocalWorkspace(file);
 check("restart and exports",()=>{assert.deepEqual(read(1).details,value);const html=w.call("schedulerEducationReport",[term,{}],1,actor).result;assert.equal(html.split(value.notes).length-1,3);assert.ok(Buffer.from(w.call("schedulerEducationReportFile",[term,{}],1,actor).result.bytes).includes(Buffer.from(value.notes)));assert.ok(!w.call("schedulerStudentExport",[term,false],1,actor).result.includes(value.notes));});
 check("allocation removes one pending row, no implicit transfer",()=>{const result=w.call("schedulerCommand",[{term,action:"create",assignment:{course:"C01",instructor:"I01",day:"Monday",slot:"S4",room:null}}],1,actor);assert.equal(result.result.ok,true);assert.equal(read(2).remaining,2);const html=w.call("schedulerEducationReport",[term,{}],2,actor).result;assert.equal(html.split(value.notes).length-1,2);const id=w.call("schedulerIntakeRead",[term],2,actor).result.workspace.sections[0].id;assert.equal(w.call("schedulerEducationDetailsRead",[term,id],2,actor).result.details,null);});
 check("v4 backup roundtrip and invalid reference/downgrade rejected",()=>{const raw=exportSnapshotRecord(file,codec).payload;assert.equal(JSON.parse(raw).schemaVersion,4);const a=codec.decode(raw);assert.deepEqual(a.schedulerPendingEducationRead(term,"C01").details,value);assert.throws(()=>codec.decode(raw.replace('"schemaVersion":4','"schemaVersion":3')));const bad=a.exportState();bad.pendingEducation[0].course="missing";assert.throws(()=>codec.decode(codec.encode({exportState:()=>bad})));bad.pendingEducation[0].course="C01";bad.pendingEducation.push(bad.pendingEducation[0]);assert.throws(()=>codec.decode(codec.encode({exportState:()=>bad})));});
 check("catalog reuse excludes defaults and archive prevents edit",()=>{const other=w.call("schedulerAcademicSave",[term,{action:"createTerm",name:"Synthetic second",copyCatalog:true}],2,actor).result.id;assert.equal(w.call("schedulerPendingEducationRead",[other,"C01"],3,actor).result.details,null);w.call("schedulerAcademicSave",[term,{action:"archiveTerm"}],3,actor);assert.equal(read(4).readOnly,true);assert.throws(()=>save(value,4));});
 console.log(n+" pending education checks passed");
}finally{w?.close();rmSync(dir,{recursive:true,force:true});}
