"use strict";
// Disposable concurrent invitation acceptance/revocation. Both serial orders are valid;
// after revocation, no ordering may grant access or allow invitation replay.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{DatabaseSync}=require("node:sqlite");
module.exports=async function authRace({temp,cli,start,stop,post,login,request,acceptFixture}){
 const dir=path.join(temp,"auth-race"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);const root=await login("root",secret);
 const call=async(route,body,cookie=root)=>(await post("/scoped/v1/"+route,body,cookie)).value;
 const s=await call("workspace/create",{name:"Synthetic race scope"});
 const inv=await call("invite",{space:s.id,expectedRevision:s.revision,role:"manager",name:"Synthetic issuer"});
 const mp=await acceptFixture(inv),manager=await login(inv.username,mp);
 let rev=inv.revision;
 for(let i=0;i<2;i++){
  const g=await call("invite",{space:s.id,expectedRevision:rev,role:"representative",name:"Synthetic race representative "+i},manager);rev=g.revision;
  const password="Synthetic racing password "+i,accept={username:g.username,invitation:g.invitation,password},target=g.membership.actor;
  const [a,b]=await Promise.all([request("/scoped/v1/auth/accept-invitation",accept),request("/scoped/v1/revoke",{space:s.id,target,expectedRevision:rev},manager)]);
  assert.ok([200,401].includes(a.status),"acceptance must win or be denied");assert.equal(b.status,200);rev=b.value.revision;
  await post("/scoped/v1/auth/accept-invitation",accept,undefined,401);
  if(a.status===200){const c=await login(g.username,password);await post("/scoped/v1/terms",{space:s.id},c,404);}
  else await post("/research/v1/auth/login",{username:g.username,secret:password},undefined,401);
 }
 const pending=await call("invite",{space:s.id,expectedRevision:rev,role:"representative",name:"Synthetic pending"},manager);
 const reset=await call("account/change",{target:inv.membership.actor,expectedGeneration:1,operation:"reset"});
 await post("/scoped/v1/terms",{space:s.id},manager,401);
 await post("/scoped/v1/auth/accept-invitation",{username:pending.username,invitation:pending.invitation,password:"Synthetic independent pending password"},undefined,401);
 const next=await login(inv.username,reset.secret);await post("/scoped/v1/terms",{space:s.id},next);
 // Real HTTP requests: exactly one reset may commit at a given generation.
 // Unrelated authenticated reads/writes must also complete; no timing threshold is assumed.
 const target=inv.membership.actor,change=(operation,expectedGeneration)=>({target,operation,expectedGeneration});
 const [first,second,read,write]=await Promise.all([
  request("/scoped/v1/account/change",change("reset",2),root),
  request("/scoped/v1/account/change",change("reset",2),root),
  request("/scoped/v1/account/read",{target},root),
  request("/scoped/v1/workspace/create",{name:"Independent synthetic write during reset"},root)
 ]);
 assert.deepEqual([first.status,second.status].sort((a,b)=>a-b),[200,409]);
 assert.equal(read.status,200);assert.ok([2,3].includes(read.value.account.generation));
 assert.equal(write.status,200);assert.ok(write.value.id);
 const winner=first.status===200?first:second,loser=first.status===409?first:second;
 assert.equal(winner.value.account.generation,3);assert.equal(typeof winner.value.secret,"string");
 assert.notEqual(winner.value.secret,reset.secret);assert.ok(!loser.value?.secret);
 await post("/scoped/v1/terms",{space:s.id},next,401);
 await post("/research/v1/auth/login",{username:inv.username,secret:reset.secret},undefined,401);
 const current=await login(inv.username,winner.value.secret);await post("/scoped/v1/terms",{space:s.id},current);
 // Disable competes with a reset at the same generation. Whichever wins, the
 // loser must have no credential and all old sessions must be invalidated.
 const [r,d]=await Promise.all([
  request("/scoped/v1/account/change",change("reset",3),root),
  request("/scoped/v1/account/change",change("disable",3),root)
 ]);
 assert.deepEqual([r.status,d.status].sort((a,b)=>a-b),[200,409]);
 await post("/scoped/v1/terms",{space:s.id},current,401);
 await post("/research/v1/auth/login",{username:inv.username,secret:winner.value.secret},undefined,401);
 const final=await call("account/read",{target});
 assert.equal(final.account.generation,4);assert.equal(final.account.active,r.status===200);
 if(r.status===200){
  assert.ok(r.value.secret);assert.ok(!d.value?.secret);
  const latest=await login(inv.username,r.value.secret);await post("/scoped/v1/terms",{space:s.id},latest);
 }else{assert.ok(!r.value?.secret);assert.ok(!d.value?.secret);}
 await stop();
 const db=new DatabaseSync(path.join(dir,"scope.sqlite"),{readOnly:true});
 try{
  assert.equal(db.prepare("SELECT count(*) n FROM scoped_invitations WHERE space=? AND account<>? AND accepted_at IS NULL AND cancelled_at IS NULL").get(s.id,inv.membership.actor).n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM scope_memberships WHERE space=? AND role='representative' AND active=0").get(s.id).n,2);
  assert.equal(db.prepare("SELECT generation FROM auth_accounts WHERE id=?").get(inv.membership.actor).generation,4);
  const audit=db.prepare("SELECT operation,before_generation,after_generation FROM auth_audit WHERE target=? ORDER BY id").all(target);
  assert.deepEqual(audit.map(x=>[x.operation,x.before_generation,x.after_generation]),[
   ["reset",1,2],["reset",2,3],[r.status===200?"reset":"disable",3,4]
  ]);
  assert.equal(db.prepare("SELECT active FROM members WHERE id=?").get(target).active,r.status===200?1:0);
 }finally{db.close();}
 console.log("Actual invitation acceptance/revocation, issuer reset denial, concurrent reset/reset and reset/disable, independent read/write and exact audit passed.");
};
