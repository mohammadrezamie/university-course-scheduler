"use strict";
// Synthetic-only migration rehearsal. This database is NOT a scoped runtime store.
// No credentials, sessions, inferred grants or academic-equivalence decisions are imported.
const fs=require("node:fs"),path=require("node:path"),{DatabaseSync}=require("node:sqlite");
const {isDeepStrictEqual}=require("node:util");
const {scopePlan}=require("./scope-plan.cjs");
const {historyPlan}=require("./history-plan.cjs");
const {catalogPlan}=require("./catalog-plan.cjs");
const {teachingPlan}=require("./teaching-plan.cjs");
const fail=()=>{throw Error("Migration staging refused.");};
const check=v=>{if(!v)fail();};
const MAX_ROWS=250000,MAX_BYTES=64*1024*1024;
const FILE="migration-stage.sqlite";
const SCHEMA=["CREATE TABLE migration_manifest(version INTEGER PRIMARY KEY CHECK(version=1),complete INTEGER NOT NULL CHECK(complete=1),record_count INTEGER NOT NULL) STRICT","CREATE TABLE migration_records(ordinal INTEGER PRIMARY KEY,key TEXT NOT NULL UNIQUE,workspace TEXT,term TEXT,file TEXT,body TEXT NOT NULL CHECK(json_valid(body)),CHECK((term IS NULL AND workspace IS NULL AND file IS NULL) OR (term IS NOT NULL AND workspace IS NOT NULL AND file IS NOT NULL))) STRICT"];
function privateDir(dir){
 check(path.isAbsolute(dir)&&fs.realpathSync(dir)===dir);
 const s=fs.lstatSync(dir);
 check(s.isDirectory()&&(s.mode&0o777)===0o700&&s.uid===process.getuid());
}
function privateFile(file){
 const s=fs.lstatSync(file);
 check(s.isFile()&&s.nlink===1&&(s.mode&0o777)===0o600&&s.uid===process.getuid());
}
// Row paths preserve original array order, table headers, empty arrays and IDs.
// The ownership crosswalk is explicit; identical legacy IDs in different files never merge.
function expected(workspace,accounts,request){
 const plan=scopePlan(workspace,accounts,request);
 const envelope=JSON.parse(workspace.payload),p=envelope.payload;
 const rows=[],mapping=new Map(plan.terms.map(t=>[t.sourceTerm,t]));
 let bytes=0;
 function add(key,term,body){
  const m=term===null?null:mapping.get(term);check(term===null||m);
  const record={ordinal:rows.length,key:JSON.stringify(key),workspace:m?.workspaceId??null,term,file:m?.fileId??null,body:JSON.stringify(body)};
  bytes+=Buffer.byteLength(JSON.stringify(record));
  check(rows.length<MAX_ROWS&&bytes<=MAX_BYTES);
  rows.push(record);
 }
 function array(key,items,termOf){
  check(Array.isArray(items));
  add([...key,"length"],null,items.length);
  items.forEach((value,i)=>add([...key,i],termOf(value),value));
 }
 add(["source","workspace"],null,{version:workspace.version,revision:workspace.revision,checksum:workspace.checksum,journal:workspace.journal});
 add(["source","envelope"],null,{format:envelope.format,schemaVersion:envelope.schemaVersion,checksum:envelope.checksum});
 add(["source","accountVersion"],null,accounts.version);
 add(["source","seq"],null,p.seq);
 add(["scope","plan"],null,plan);
 array(["registry","terms"],p.registry.terms,t=>t.id);
 array(["registry","programs"],p.registry.programs,t=>t.term);
 array(["registry","links"],p.registry.links,t=>t.term);
 array(["registry","events"],p.events,t=>t.term);
 add(["stores","length"],null,p.stores.length);
 p.stores.forEach((store,i)=>{
  const t=store.term,base=["stores",i];
  add([...base,"meta"],t,{term:t,seq:store.state.seq});
  for(const kind of ["data","qualityTabs"]){
   const tables=store.state[kind];
   add([...base,kind,"keys"],t,Object.keys(tables));
   for(const [name,items] of Object.entries(tables)){
    add([...base,kind,name,"length"],t,items.length);
    items.forEach((row,j)=>add([...base,kind,name,j],t,row));
   }
  }
  add([...base,"audit","length"],t,store.state.audit.length);
  store.state.audit.forEach((event,j)=>add([...base,"audit",j],t,event));
 });
 for(const key of ["education","educationHeaders","pendingEducation"]){
  add(["optional",key,"present"],null,Object.hasOwn(p,key));
  if(Object.hasOwn(p,key))array(["optional",key],p[key],t=>t.term);
 }
 // Preserve historical identity, username, role and generation, but never salt/digest.
 // Legacy account audit does not contain enough information to synthesize target generations.
 array(["accounts","identities"],accounts.accounts.map(({id,username,role,active,generation})=>({id,username,role,active,generation})),()=>null);
 array(["accounts","audit"],accounts.audit,()=>null);
 // Persist the typed ID crosswalk and scoped provenance beside the exact raw source rows.
 const catalog=catalogPlan(workspace,accounts,request),history=historyPlan(workspace,accounts,request);
 array(["mapped","courses"],catalog.courses,x=>x.term);
 array(["mapped","instructors"],catalog.instructors,x=>x.term);
 array(["mapped","demand"],catalog.demand,x=>x.term);
 array(["mapped","accounts"],history.accountCrosswalk,()=>null);
 array(["mapped","events"],history.events,x=>x.term);
 const teaching=teachingPlan(workspace,accounts,request);
 for(const key of ["contexts","rules","rooms","offerings","sections","sessions","quality"])array(["mapped",key],teaching[key],x=>x.term);
 return rows;
}
function verifyRows(db,rows){
 const checkResult=db.prepare("PRAGMA quick_check").get();
 check(Object.values(checkResult)[0]==="ok");
 const schema=db.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all().map(x=>({...x}));
 check(isDeepStrictEqual(schema,[{type:"table",name:"migration_manifest",sql:SCHEMA[0]},{type:"table",name:"migration_records",sql:SCHEMA[1]}]));
 const manifest=db.prepare("SELECT version,complete,record_count FROM migration_manifest").all().map(x=>({...x}));
 check(isDeepStrictEqual(manifest,[{version:1,complete:1,record_count:rows.length}]));
 const actual=db.prepare("SELECT ordinal,key,workspace,term,file,body FROM migration_records ORDER BY ordinal").iterate();
 let i=0;
 for(const row of actual){check(i<rows.length&&isDeepStrictEqual({...row},rows[i]));i++;}
 check(i===rows.length);
}
function report(rows){return {format:"vahedchi-migration-stage",version:1,recordCount:rows.length,reconciled:true,importAllowed:false,credentialTransfer:false};}
function verifyStage(dir,workspace,accounts,request,{syntheticOnly=false}={}){
 check(syntheticOnly===true);
 const rows=expected(workspace,accounts,request);
 privateDir(dir);const file=path.join(dir,FILE);privateFile(file);
 const db=new DatabaseSync(file,{readOnly:true});
 try{verifyRows(db,rows);return report(rows);}finally{db.close();}
}
function createStage(dir,workspace,accounts,request,{syntheticOnly=false}={}){
 check(syntheticOnly===true&&path.isAbsolute(dir)&&path.normalize(dir)===dir);
 const rows=expected(workspace,accounts,request); // all source validation before destination creation
 const parent=path.dirname(dir);privateDir(parent);
 fs.mkdirSync(dir,{mode:0o700}); // exclusive: existing destination is never opened or deleted
 let db;
 try{
  privateDir(dir);
  const file=path.join(dir,FILE);fs.closeSync(fs.openSync(file,"wx",0o600));privateFile(file);
  db=new DatabaseSync(file);
  db.exec("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;");
  try{
   db.exec(SCHEMA.join(";"));
   const insert=db.prepare("INSERT INTO migration_records VALUES(?,?,?,?,?,?)");
   for(const x of rows)insert.run(x.ordinal,x.key,x.workspace,x.term,x.file,x.body);
   db.prepare("INSERT INTO migration_manifest VALUES(1,1,?)").run(rows.length);
   verifyRows(db,rows);db.exec("COMMIT");
  }catch(e){try{db.exec("ROLLBACK");}catch{}throw e;}
  db.close();db=undefined;
  const result=verifyStage(dir,workspace,accounts,request,{syntheticOnly:true});
  for(const p of [file,dir,parent]){const fd=fs.openSync(p,"r");try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
  return result;
 }catch(e){
  try{db?.close();}finally{fs.rmSync(dir,{recursive:true,force:true});}
  // Never surface database details or private record contents.
  fail();
 }
}
// Caller obtains exactly the validated source projection, not arbitrary supplied stage rows.
function reconciledRows(dir,workspace,accounts,request,options){
 verifyStage(dir,workspace,accounts,request,options);
 return expected(workspace,accounts,request);
}
module.exports={createStage,verifyStage,reconciledRows};
