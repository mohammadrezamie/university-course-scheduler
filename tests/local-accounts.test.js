"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeAccounts,openAccounts,exportAccountRecord}=require("../src/local-accounts");
const {DatabaseSync}=require("node:sqlite");
const {initializeLocalWorkspace}=require("../src/local-workspace");
const {startLocalServer}=require("../src/local-server");
async function main(){
 const dir=mkdtempSync(join(tmpdir(),"vahedchin-auth-")),file=join(dir,"accounts.sqlite"),workspace=join(dir,"work.sqlite");
 let accounts,server,n=0;
 const check=(l,fn)=>{fn();n++;console.log("ok - "+l);};
 try{
  const root=initializeAccounts(file,"owner");accounts=openAccounts(file);
  check("explicit root and no overwrite",()=>assert.throws(()=>initializeAccounts(file,"other"),{code:"EEXIST"}));
  const rt=accounts.login(root.username,root.secret),member=accounts.manage(rt,"create","member-one"),mt=accounts.login(member.username,member.secret);
  check("distinct identities and protected root",()=>{assert.equal(accounts.identity(rt).role,"root");assert.equal(accounts.identity(mt).role,"member");assert.throws(()=>accounts.manage(mt,"create","another"),{code:"DENIED"});assert.throws(()=>accounts.manage(rt,"disable","owner"),{code:"DENIED"});});
  check("wrong credentials rejected",()=>assert.throws(()=>accounts.login("member-one",root.secret),{code:"LOGIN_FAILED"}));
  check("disable immediately revokes session",()=>{accounts.manage(rt,"disable","member-one");assert.equal(accounts.identity(mt),null);assert.throws(()=>accounts.login(member.username,member.secret),{code:"LOGIN_FAILED"});});
  accounts.manage(rt,"enable","member-one");
  const old=accounts.login(member.username,member.secret),reset=accounts.manage(rt,"reset","member-one");
  check("reset revokes old credential and sessions",()=>{assert.equal(accounts.identity(old),null);assert.throws(()=>accounts.login(member.username,member.secret),{code:"LOGIN_FAILED"});assert.ok(accounts.identity(accounts.login(reset.username,reset.secret)));});
  accounts.close();accounts=openAccounts(file);
  check("accounts persist but sessions do not survive restart",()=>{assert.equal(accounts.identity(rt),null);assert.ok(accounts.identity(accounts.login(reset.username,reset.secret)));});
  accounts.close();accounts=null;
  // Independent capacity fixture: exercise the 500-session bound without waiting or weakening the login limiter.
  const capacityFile=join(dir,"capacity.sqlite"),owner=initializeAccounts(capacityFile,"capacity-owner");
  const actualNow=Date.now;let time=actualNow(),cap;
  try{
   Date.now=()=>time;cap=openAccounts(capacityFile);
   const rootToken=cap.login(owner.username,owner.secret),first=cap.manage(rootToken,"create","capacity-member");
   let current=first,previous=[];const retired=[];
   for(let cycle=0;cycle<30;cycle++){
    // At most 18 attempts per virtual minute, all below the real eight-hour expiry.
    time+=61000;
    previous=Array.from({length:18},()=>cap.login(current.username,current.secret));
    current=cap.manage(rootToken,"reset",current.username);
    retired.push(...previous); // Do not call identity yet: it would lazily clear old sessions.
   }
   assert.equal(cap.identity(cap.login(current.username,current.secret)).role,"member");
   assert.ok(retired.every(x=>cap.identity(x)===null));
   assert.equal(cap.identity(rootToken).role,"root");
   n++;console.log("ok - repeated durable resets reclaim revoked session capacity");
  }finally{cap?.close();Date.now=actualNow;}
  const boundFile=join(dir,"audit-limit.sqlite"),boundRoot=initializeAccounts(boundFile,"audit-owner");
  let bound=openAccounts(boundFile);const rootToken=bound.login(boundRoot.username,boundRoot.secret),boundedMember=bound.manage(rootToken,"create","audit-member");bound.close();
  const db=new DatabaseSync(boundFile);
  try{
   const rootId=db.prepare("SELECT id FROM accounts WHERE role='root'").get().id;
   db.prepare("UPDATE accounts SET generation=? WHERE username=?").run(Number.MAX_SAFE_INTEGER,boundedMember.username);
   bound=openAccounts(boundFile);const t=bound.login(boundRoot.username,boundRoot.secret),before=exportAccountRecord(boundFile);
   assert.throws(()=>bound.manage(t,"reset",boundedMember.username),{code:"GENERATION_LIMIT"});assert.deepEqual(exportAccountRecord(boundFile),before);bound.close();bound=null;
   db.prepare("UPDATE accounts SET generation=1 WHERE username=?").run(boundedMember.username);
   db.prepare("WITH RECURSIVE seq(n) AS (SELECT 2 UNION ALL SELECT n+1 FROM seq WHERE n<100000) INSERT INTO account_audit(id,actor,operation,target,time) SELECT n,?,'enable',?,? FROM seq").run(rootId,boundedMember.username,new Date().toISOString());
   bound=openAccounts(boundFile);const token=bound.login(boundRoot.username,boundRoot.secret),snapshot=exportAccountRecord(boundFile);
   assert.equal(bound.manage(token,"list").length,2);
   for(const op of ["reset","disable","enable"])assert.throws(()=>bound.manage(token,op,boundedMember.username),{code:"AUDIT_LIMIT"});
   assert.throws(()=>bound.manage(token,"create","new-member"),{code:"AUDIT_LIMIT"});
   assert.deepEqual(exportAccountRecord(boundFile),snapshot);
   n++;console.log("ok - audit and generation bounds reject writes atomically, recovery remains readable");
  }finally{bound?.close();db.close();}
  initializeLocalWorkspace(workspace);server=await startLocalServer(workspace,{accountsFile:file});
  const html=await(await fetch(server.url)).text(),csrf=html.match(/"X-Vahedchin-Local":"([a-f0-9]{64})"/)[1];
  const rpc=(method,args=[],revision=null,cookie="")=>fetch(server.url+"/rpc",{method:"POST",headers:{"Content-Type":"application/json",Origin:server.url,"X-Vahedchin-Local":csrf,Cookie:cookie},body:JSON.stringify({method,args,revision})});
  assert.equal((await rpc("schedulerPilotTerms")).status,401);
  const response=await rpc("accountLogin",[reset.username,reset.secret]);assert.equal(response.status,200);
  const header=response.headers.get("set-cookie");assert.ok(header.includes("HttpOnly")&&header.includes("SameSite=Strict"));
  const cookie=header.split(";")[0];
  const terms=await(await rpc("schedulerPilotTerms",[],null,cookie)).json(),term=terms.result[0];
  assert.equal((await rpc("accountManage",["list"],null,cookie)).status,403);
  const write=await rpc("schedulerAcademicSave",[term,{action:"createProgram",major:"Synthetic",degree:"Bachelor"}],0,cookie);assert.equal(write.status,200);
  const history=await(await rpc("schedulerHistory",[term],1,cookie)).json();
  assert.ok(history.result.events.some(e=>e.actor!=="synthetic-admin"));
  assert.equal((await rpc("accountLogout",[],null,cookie)).status,200);
  assert.equal((await rpc("schedulerPilotTerms",[],null,cookie)).status,401);
  n++;console.log("ok - authenticated HTTP, member write, actual actor and logout");
  console.log(n+" local account checks passed");
 }finally{if(server)await server.close();accounts?.close();rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
