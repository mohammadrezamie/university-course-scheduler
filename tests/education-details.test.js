"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../src/local-workspace");
const {openSnapshotStore}=require("../src/transactional-store");
const dir=mkdtempSync(join(tmpdir(),"vahedchin-education-")),file=join(dir,"workspace.sqlite");
let w,store,n=0;const check=(label,fn)=>{fn();n++;console.log("ok - "+label);};
try{
 initializeLocalWorkspace(file);w=openLocalWorkspace(file);
 const term=w.call("schedulerPilotTerms",[],null).result[0],actor={id:"test-actor",role:"member"};
 const create=w.call("schedulerCommand",[{term,action:"create",assignment:{course:"C01",instructor:"I01",day:"Monday",slot:"S4",room:null}}],0,actor);
 assert.equal(create.result.ok,true);
 const id=w.call("schedulerIntakeRead",[term],1,actor).result.workspace.sections[0].id;
 const details={mainCapacity:0,examDate:"1405/01/01",examTime:"10:20",notes:"Synthetic note",givenName:"Synthetic given",familyName:"Synthetic family",equivalents:[{title:"Synthetic equivalent",type:"Test",programCode:"001",capacity:0}]};
 check("legacy backup remains readable",()=>{store=openSnapshotStore(file,codec);const raw=codec.encode(store.read().api);assert.equal(JSON.parse(raw).schemaVersion,1);assert.ok(codec.decode(raw));store.close();store=null;});
 check("valid report detail save",()=>{assert.equal(w.call("schedulerEducationDetailsSave",[term,id,details],1,actor).revision,2);assert.deepEqual(w.call("schedulerEducationDetailsRead",[term,id],2,actor).result.details,details);});
 check("invalid capacity, time, unknown reference and stale write fail",()=>{
  assert.throws(()=>w.call("schedulerEducationDetailsSave",[term,id,{...details,mainCapacity:-1}],2,actor));
  assert.throws(()=>w.call("schedulerEducationDetailsSave",[term,id,{...details,examTime:"25:00"}],2,actor));
  assert.throws(()=>w.call("schedulerEducationDetailsSave",[term,"missing",details],2,actor));
  assert.throws(()=>w.call("schedulerEducationDetailsSave",[term,id,details],1,actor),{code:"STALE_REVISION"});
 });
 check("detail audit includes actor and before/after",()=>{const event=w.call("schedulerHistory",[term],2,actor).result.events.find(e=>e.action==="ویرایش جزئیات آموزش");assert.equal(event.actor,actor.id);assert.ok(event.after.includes("Synthetic note"));});
 w.close();w=openLocalWorkspace(file);
 check("restart preserves report fields in HTML and XLSX, student export excludes notes",()=>{
  const html=w.call("schedulerEducationReport",[term,{}],2,actor).result;
  const xlsx=Buffer.from(w.call("schedulerEducationReportFile",[term,{}],2,actor).result.bytes);
  assert.ok(html.includes("Synthetic equivalent")&&html.includes("1405/01/01"));
  assert.ok(xlsx.includes(Buffer.from("Synthetic note"))&&xlsx.includes(Buffer.from("Synthetic equivalent")));
  assert.ok(!w.call("schedulerStudentExport",[term,false],2,actor).result.includes("Synthetic note"));
 });
 check("versioned backup roundtrip preserves report details",()=>{
  store=openSnapshotStore(file,codec);const raw=codec.encode(store.read().api);
  assert.equal(JSON.parse(raw).schemaVersion,2);
  assert.deepEqual(codec.decode(raw).schedulerEducationDetailsRead(term,id).details,details);
  assert.throws(()=>codec.decode(raw.replace('"schemaVersion":2','"schemaVersion":1')));
  store.close();store=null;
 });
 const other=w.call("schedulerAcademicSave",[term,{action:"createTerm",name:"Synthetic second",copyCatalog:true}],2,actor).result.id;
 check("catalog reuse excludes report details and archived term is read-only",()=>{
  assert.throws(()=>w.call("schedulerEducationDetailsRead",[other,id],3,actor));
  w.call("schedulerAcademicSave",[term,{action:"archiveTerm"}],3,actor);
  assert.equal(w.call("schedulerEducationDetailsRead",[term,id],4,actor).result.readOnly,true);
  assert.throws(()=>w.call("schedulerEducationDetailsSave",[term,id,details],4,actor));
 });
 console.log(n+" education detail checks passed");
}finally{store?.close();w?.close();rmSync(dir,{recursive:true,force:true});}
