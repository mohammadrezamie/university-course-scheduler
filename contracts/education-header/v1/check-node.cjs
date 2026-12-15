"use strict";
const assert=require("node:assert/strict");
const {mkdtempSync,rmSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../../../src/local-workspace");
const {exportSnapshotRecord}=require("../../../src/transactional-store");
const fixture=require("./cases.json"),schema=require("./header.schema.json"),api=require("./openapi.json");
assert.equal(fixture.version,1);assert.equal(api.openapi,"3.1.0");
assert.equal(new Set(fixture.cases.map(c=>c.id)).size,fixture.cases.length);
assert.deepEqual(schema.$defs.Header.required,["major","degree","track","programCode","headName","version"]);
for(const op of Object.values(api.paths)) {
 const refs=[op.post.requestBody.content["application/json"].schema.$ref,op.post.responses["200"].content["application/json"].schema.$ref];
 for(const ref of refs){assert.ok(ref.startsWith("./header.schema.json#/$defs/"));assert.ok(schema.$defs[ref.split("/").pop()]);}
}
const dir=mkdtempSync(join(tmpdir(),"vch-contract-")),file=join(dir,"workspace.sqlite");
let w,revision=0;
try {
 initializeLocalWorkspace(file);w=openLocalWorkspace(file);
 const actor={id:"synthetic-contract-member",role:"member"},term=w.call("schedulerPilotTerms",[],null).result[0];
 for(const c of fixture.cases){
  if(c.accepted){
   const result=w.call("schedulerEducationHeaderSave",[term,c.input],revision,actor);
   assert.equal(result.revision,++revision,c.id);
   assert.deepEqual(w.call("schedulerIntakeRead",[term],revision,actor).result.educationHeader,c.expected,c.id);
  }else{
   const before=exportSnapshotRecord(file,codec);
   assert.throws(()=>w.call("schedulerEducationHeaderSave",[term,c.input],revision,actor),undefined,c.id);
   assert.deepEqual(exportSnapshotRecord(file,codec),before,c.id);
  }
  console.log("ok - "+c.id);
 }
 console.log(fixture.cases.length+" shared education header cases passed in Node reference");
}finally{w?.close();rmSync(dir,{recursive:true,force:true});}
