"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeAccounts,openAccounts}=require("../src/local-accounts");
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
