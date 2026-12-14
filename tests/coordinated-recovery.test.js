"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path"),{randomBytes}=require("node:crypto");
const {DatabaseSync}=require("node:sqlite");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../src/local-workspace");
const {initializeAccounts,openAccounts,exportAccountRecord,validateAccountRecord,recoverRootOffline}=require("../src/local-accounts");
const {exportSnapshotRecord}=require("../src/transactional-store");
const {createCoordinatedBackup,verifyCoordinatedBackup,restoreCoordinatedBackup,verifyEncryptedBackup}=require("../src/encrypted-backup");
const dir=mkdtempSync(join(tmpdir(),"vch-pair-")),p=x=>join(dir,x),workspace=p("workspace.sqlite"),accounts=p("accounts.sqlite"),backup=p("pair.vch"),key=randomBytes(32);
let n=0;const check=(label,fn)=>{fn();console.log("ok - "+label);n++;};
try{
 initializeLocalWorkspace(workspace);const root=initializeAccounts(accounts,"owner");
 let a=openAccounts(accounts),w=openLocalWorkspace(workspace),member,disabled,rootId,memberId,session;
 try{const rt=a.login(root.username,root.secret);rootId=a.identity(rt).id;member=a.manage(rt,"create","member-one");disabled=a.manage(rt,"create","member-two");a.manage(rt,"disable",disabled.username);session=a.login(member.username,member.secret);memberId=a.identity(session).id;
 const term=w.call("schedulerPilotTerms",[],null).result[0];w.call("schedulerAcademicSave",[term,{action:"createProgram",major:"Synthetic pair marker",degree:"Bachelor"}],0,a.identity(session));
 }finally{a.close();w.close();}
 const domain=exportSnapshotRecord(workspace,codec),record=exportAccountRecord(accounts);
 let manifest;
 check("both stores captured in one authenticated envelope",()=>{manifest=createCoordinatedBackup(workspace,accounts,backup,key,codec);assert.deepEqual(verifyCoordinatedBackup(backup,key,codec),manifest);assert.equal(manifest.revision,domain.revision);assert.equal(manifest.accountCount,3);assert.equal(manifest.auditCount,3);assert.ok(!readFileSync(backup).includes(Buffer.from("Synthetic pair marker")));assert.ok(!readFileSync(backup).includes(Buffer.from(root.secret)));});
 check("legacy domain reader refuses new pair format; existing destination protected",()=>{assert.throws(()=>verifyEncryptedBackup(backup,key,codec));const bytes=readFileSync(backup);assert.throws(()=>createCoordinatedBackup(workspace,accounts,backup,key,codec));assert.deepEqual(readFileSync(backup),bytes);});
 check("wrong key and tampered backup rejected before destination exists",()=>{assert.throws(()=>restoreCoordinatedBackup(backup,p("wrong"),randomBytes(32),codec));assert.ok(!existsSync(p("wrong")));const bad=readFileSync(backup);bad[bad.length-1]^=1;writeFileSync(p("bad"),bad);assert.throws(()=>restoreCoordinatedBackup(p("bad"),p("tampered"),key,codec));assert.ok(!existsSync(p("tampered")));});
 check("same database and concurrent write reservation refused",()=>{assert.throws(()=>createCoordinatedBackup(workspace,workspace,p("same"),key,codec));const lock=new DatabaseSync(accounts);try{lock.exec("BEGIN IMMEDIATE");assert.throws(()=>createCoordinatedBackup(workspace,accounts,p("locked"),key,codec));assert.ok(!existsSync(p("locked")));}finally{lock.exec("ROLLBACK");lock.close();}});
 const restored=p("restored"),rw=join(restored,"workspace.sqlite"),ra=join(restored,"accounts.sqlite");
 check("restore pair into new directory preserves exact records and no overwrite",()=>{assert.deepEqual(restoreCoordinatedBackup(backup,restored,key,codec),manifest);assert.deepEqual(exportSnapshotRecord(rw,codec),domain);assert.deepEqual(exportAccountRecord(ra),record);assert.throws(()=>restoreCoordinatedBackup(backup,restored,key,codec));});
 check("root/member identity, disabled membership and revoked in-memory session preserved",()=>{const x=openAccounts(ra);try{assert.equal(x.identity(session),null);assert.equal(x.identity(x.login(root.username,root.secret)).id,rootId);assert.equal(x.identity(x.login(member.username,member.secret)).id,memberId);assert.throws(()=>x.login(disabled.username,disabled.secret),{code:"LOGIN_FAILED"});}finally{x.close();}});
 check("invalid account records cannot select substitute root",()=>{const bad=structuredClone(record);bad.accounts.find(x=>x.role==="root").active=0;assert.throws(()=>validateAccountRecord(bad));assert.throws(()=>recoverRootOffline(ra,memberId));assert.deepEqual(exportAccountRecord(ra),record);});
 check("offline root recovery preserves stable identity and revokes previous credential",()=>{const result=recoverRootOffline(ra,rootId),x=openAccounts(ra);try{assert.throws(()=>x.login(root.username,root.secret),{code:"LOGIN_FAILED"});assert.equal(x.identity(x.login(root.username,result.secret)).id,rootId);assert.equal(x.identity(x.login(member.username,member.secret)).id,memberId);}finally{x.close();}const after=exportAccountRecord(ra);assert.equal(after.audit.at(-1).operation,"offline-root-recovery");assert.equal(after.audit.at(-1).actor,"offline-operator");assert.deepEqual(exportSnapshotRecord(rw,codec),domain);assert.deepEqual(exportAccountRecord(accounts),record);});
 console.log(n+" coordinated recovery checks passed");
}finally{key.fill(0);rmSync(dir,{recursive:true,force:true});}
