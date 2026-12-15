"use strict";
// Memory-only contract experiment. Actor IDs come from the trusted test harness,
// NOT from an HTTP request. This module is not an authentication implementation.
const {DatabaseSync}=require("node:sqlite");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const {randomUUID}=require("node:crypto");
const {isDeepStrictEqual}=require("node:util");
const fail=code=>{throw Object.assign(new Error(code),{code});};
const check=(condition,code)=>{if(!condition)fail(code)};
function label(value){
 check(typeof value==="string"&&value.trim().length>0&&value.trim().length<=120,"INVALID");
 return value.trim();
}
function revision(value){check(Number.isSafeInteger(value)&&value>=1,"INVALID");return value;}
function pageLimit(value){check(Number.isInteger(value)&&value>=1&&value<=100,"INVALID");return value;}
function changed(before,after){
 const a=before??{},b=after??{};
 return [...new Set([...Object.keys(a),...Object.keys(b)])].sort()
  .filter(k=>Object.hasOwn(a,k)!==Object.hasOwn(b,k)||!isDeepStrictEqual(a[k],b[k]));
}
function createResearch(){
 const db=new DatabaseSync(":memory:");
 db.exec(readFileSync(join(__dirname,"schema.sql"),"utf8"));
 // Only fixed fictional principals; no passwords, real accounts, sessions or disk.
 for(const [id,role] of [["root","root"],["manager","member"],["delegate","member"],["other","member"],["multi","member"]])
  db.prepare("INSERT INTO actors VALUES(?,?,1)").run(id,role);
 const get=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a),run=(q,...a)=>db.prepare(q).run(...a);
 function tx(write,fn){
  db.exec(write?"BEGIN IMMEDIATE":"BEGIN");
  try{const value=fn();db.exec("COMMIT");return value;}
  catch(e){db.exec("ROLLBACK");throw e;}
 }
 function actor(id){
  const a=get("SELECT id,role FROM actors WHERE id=? AND active=1",id);
  check(a,"DENIED");return a;
 }
 function scope(id,workspaceId,rootOnly=false){
  const a=actor(id);
  check(!rootOnly||a.role==="root","DENIED");
  const w=get("SELECT w.id,w.name,w.revision,CASE WHEN ?='root' THEN 'root' ELSE m.role END AS actor_role FROM workspaces w LEFT JOIN memberships m ON m.workspace_id=w.id AND m.actor_id=? AND m.active=1 WHERE w.id=? AND (?='root' OR m.actor_id IS NOT NULL)",a.role,id,workspaceId,a.role);
  check(w,"DENIED");return {...w,actor_id:id};
 }
 function expect(s,expected){check(s.revision===revision(expected),"STALE")}
 function audit(s,operation,entity,before,after,fileId=null,created=false){
  const next=created?1:s.revision+1;
  check(Number.isSafeInteger(next),"LIMIT");
  if(!created)check(run("UPDATE workspaces SET revision=? WHERE id=? AND revision=?",next,s.id,s.revision).changes===1,"STALE");
  run("INSERT INTO scope_audit VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",s.id,next,randomUUID(),s.actor_id,s.actor_role,new Date().toISOString(),operation,entity,fileId,JSON.stringify(before),JSON.stringify(after),JSON.stringify(changed(before,after)));
  return next;
 }
 function file(s,id){
  const row=get("SELECT id,term,name,state,revision FROM planning_files WHERE workspace_id=? AND id=?",s.id,id);
  check(row,"DENIED");return {...row};
 }
 function createWorkspace(id,name){return tx(true,()=>{
  const a=actor(id);check(a.role==="root","DENIED");
  const w={id:randomUUID(),name:label(name),revision:1};
  run("INSERT INTO workspaces VALUES(?,?,?)",w.id,w.name,w.revision);
  audit({...w,actor_id:id,actor_role:"root"},"createWorkspace",w.id,null,w,null,true);
  return w;
 })}
 function grant(id,workspaceId,expected,target,role){return tx(true,()=>{
  const s=scope(id,workspaceId,true);expect(s,expected);
  const a=get("SELECT id,role,active FROM actors WHERE id=? AND role='member'",target);
  check(a,"DENIED");
  check(role===null||(["manager","representative"].includes(role)&&a.active===1),"INVALID");
  const old=get("SELECT actor_id,role,active FROM memberships WHERE workspace_id=? AND actor_id=?",s.id,target);
  const before=old?{...old}:null;
  check(role!==null||before?.active===1,"INVALID");
  const after={actor_id:target,role:role??before.role,active:role===null?0:1};
  check(!isDeepStrictEqual(before,after),"INVALID");
  run("INSERT INTO memberships VALUES(?,?,?,?) ON CONFLICT(workspace_id,actor_id) DO UPDATE SET role=excluded.role,active=excluded.active",s.id,target,after.role,after.active);
  return {revision:audit(s,role===null?"revoke":"grant",target,before,after),membership:after};
 })}
 function createFile(id,workspaceId,expected,term,name){return tx(true,()=>{
  const s=scope(id,workspaceId);expect(s,expected);
  const record={id:randomUUID(),term:label(term),name:label(name),state:"active",revision:1};
  run("INSERT INTO planning_files VALUES(?,?,?,?,?,?)",s.id,record.id,record.term,record.name,record.state,record.revision);
  return {revision:audit(s,"createFile",record.id,null,record,record.id),file:record};
 })}
 function mutateFile(id,workspaceId,expected,fileId,fileRevision,op,name){return tx(true,()=>{
  const s=scope(id,workspaceId);const before=file(s,fileId);expect(s,expected);
  check(before.revision===revision(fileRevision),"STALE");
  check(before.state==="active","ARCHIVED");
  check(op==="renameFile"||op==="archiveFile","INVALID");
  const after={...before,revision:before.revision+1};
  check(Number.isSafeInteger(after.revision),"LIMIT");
  if(op==="renameFile"){after.name=label(name);check(after.name!==before.name,"INVALID")}else after.state="archived";
  check(run("UPDATE planning_files SET name=?,state=?,revision=? WHERE workspace_id=? AND id=? AND revision=?",after.name,after.state,after.revision,s.id,fileId,before.revision).changes===1,"STALE");
  return {revision:audit(s,op,fileId,before,after,fileId),file:after};
 })}
 function readFile(id,workspaceId,fileId){return tx(false,()=>{const s=scope(id,workspaceId);return {revision:s.revision,file:file(s,fileId)}})}
 function current(id,workspaceId){return tx(false,()=>{const s=scope(id,workspaceId);return {id:s.id,name:s.name,revision:s.revision,role:s.actor_role}})}
 function listFiles(id,workspaceId,expected,limit=100,cursor=null){return tx(false,()=>{
  const s=scope(id,workspaceId);expect(s,expected);pageLimit(limit);
  let after="";
  if(cursor!==null){
   check(cursor&&typeof cursor==="object"&&!Array.isArray(cursor)&&Object.keys(cursor).length===3&&cursor.workspaceId===s.id&&cursor.revision===s.revision&&typeof cursor.after==="string"&&cursor.after.length===36,"INVALID");
   check(get("SELECT id FROM planning_files WHERE workspace_id=? AND id=?",s.id,cursor.after),"INVALID");after=cursor.after;
  }
  const rows=all("SELECT id,term,name,state,revision FROM planning_files WHERE workspace_id=? AND id>? ORDER BY id LIMIT ?",s.id,after,limit+1);
  const items=rows.slice(0,limit).map(r=>({...r}));
  return {revision:s.revision,items,next:rows.length>limit?{workspaceId:s.id,revision:s.revision,after:items.at(-1).id}:null};
 })}
 function history(id,workspaceId,expected,after=0,limit=100){return tx(false,()=>{
  const s=scope(id,workspaceId);expect(s,expected);pageLimit(limit);check(Number.isSafeInteger(after)&&after>=0&&after<=expected,"INVALID");
  const rows=all("SELECT * FROM scope_audit WHERE workspace_id=? AND revision>? ORDER BY revision LIMIT ?",s.id,after,limit+1);
  const items=rows.slice(0,limit).map(r=>({...r,before_value:JSON.parse(r.before_value),after_value:JSON.parse(r.after_value),changed_fields:JSON.parse(r.changed_fields)}));
  return {revision:s.revision,items,next:rows.length>limit?items.at(-1).revision:null};
 })}
 return {db,createWorkspace,grant,createFile,mutateFile,readFile,current,listFiles,history,close:()=>db.close()};
}
module.exports={createResearch};
