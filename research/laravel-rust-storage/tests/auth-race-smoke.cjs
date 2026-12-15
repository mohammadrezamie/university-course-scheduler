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
 await stop();
 const db=new DatabaseSync(path.join(dir,"scope.sqlite"),{readOnly:true});
 try{
  assert.equal(db.prepare("SELECT count(*) n FROM scoped_invitations WHERE space=? AND account<>? AND accepted_at IS NULL AND cancelled_at IS NULL").get(s.id,inv.membership.actor).n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM scope_memberships WHERE space=? AND role='representative' AND active=0").get(s.id).n,2);
  assert.equal(db.prepare("SELECT generation FROM auth_accounts WHERE id=?").get(inv.membership.actor).generation,2);
 }finally{db.close();}
 console.log("Actual invitation acceptance/revocation race and issuer reset denial passed.");
};
