"use strict";
const assert=require("node:assert/strict"),{mkdtempSync,rmSync}=require("node:fs"),{tmpdir}=require("node:os"),{join}=require("node:path"),{randomBytes}=require("node:crypto");
const {initializeAccounts}=require("../src/local-accounts"),{initializeLocalWorkspace}=require("../src/local-workspace"),{startLocalServer}=require("../src/local-server");
async function main(){
 const dir=mkdtempSync(join(tmpdir(),"vahedchin-shared-")),file=join(dir,"workspace.sqlite"),accountsFile=join(dir,"accounts.sqlite");
 const origin="https://scheduler.example.invalid",proxySecret=randomBytes(32).toString("hex");
 let server,n=0;
 const pass=label=>{n++;console.log("ok - "+label);};
 try{
  initializeLocalWorkspace(file);const root=initializeAccounts(accountsFile,"owner");
  await assert.rejects(startLocalServer(file,{shared:{origin,proxySecret}}));
  await assert.rejects(startLocalServer(file,{accountsFile,shared:{origin:"http://scheduler.example.invalid",proxySecret}}));
  await assert.rejects(startLocalServer(file,{accountsFile,shared:{origin,proxySecret:"short"}}));
  pass("shared mode refuses missing accounts, insecure origin and invalid proxy secret");
  server=await startLocalServer(file,{accountsFile,shared:{origin,proxySecret}});
  assert.equal(server.origin,origin);assert.match(server.url,/^http:\/\/127\.0\.0\.1:/);
  const headers={Host:new URL(origin).host,"X-Vahedchin-Proxy":proxySecret};
  // Native HTTP deliberately preserves the Host header, unlike fetch implementations.
 const request=(path,headers={},method="GET",body=null)=>new Promise((resolve,reject)=>{
  const req=require("node:http").request(server.url+path,{method,headers},res=>{
   const chunks=[];res.on("data",c=>chunks.push(c));res.on("end",()=>{
    const raw=Buffer.concat(chunks).toString("utf8");
    resolve({status:res.statusCode,headers:{get:n=>{const v=res.headers[n.toLowerCase()];return Array.isArray(v)?v[0]:v;}},text:async()=>raw,json:async()=>JSON.parse(raw)});
   });res.on("error",reject);
  });req.on("error",reject);req.end(body);
 });
 const get=(h={})=>request("/",h);
  assert.equal((await get()).status,403);
  assert.equal((await get({...headers,"X-Vahedchin-Proxy":randomBytes(32).toString("hex")})).status,403);
  assert.equal((await get({...headers,Host:"wrong.example.invalid"})).status,403);
  pass("direct upstream and wrong proxy or host refused");
  assert.equal((await request("/healthz")).status,403);
  assert.deepEqual(await(await request("/healthz",headers)).json(),{ok:true,mode:"synthetic-shared"});
  pass("protected health endpoint");
  const landing=await get(headers),html=await landing.text();
  assert.equal(landing.status,200);assert.ok(landing.headers.get("strict-transport-security"));assert.ok(!html.includes(proxySecret));
  const csrf=html.match(/"X-Vahedchin-Local":"([a-f0-9]{64})"/)[1];
  pass("proxy secret never embedded in login HTML");
  const rpc=(method,args=[],revision=null,cookie="",extra={})=>request("/rpc",{...headers,"Content-Type":"application/json","X-Vahedchin-Local":csrf,Origin:origin,Cookie:cookie,...extra},"POST",JSON.stringify({method,args,revision}));
  assert.equal((await rpc("schedulerPilotTerms")).status,401);
  assert.equal((await rpc("accountLogin",[root.username,root.secret],null,"",{Origin:"https://other.example.invalid"})).status,403);
  assert.equal((await rpc("accountLogin",[root.username,root.secret],null,"",{Origin:"http://scheduler.example.invalid","X-Forwarded-Proto":"https"})).status,403);
  pass("mandatory account and exact HTTPS origin; forwarded header cannot override");
  const response=await rpc("accountLogin",[root.username,root.secret]);assert.equal(response.status,200);
  const set=response.headers.get("set-cookie");
  assert.match(set,/^__Host-vchsession=[a-f0-9]{64};/);
  for(const flag of ["HttpOnly","SameSite=Strict","Path=/","Secure"])assert.ok(set.includes(flag));
  assert.ok(!set.includes("Domain="));const cookie=set.split(";")[0];
  const terms=await(await rpc("schedulerPilotTerms",[],null,cookie)).json();
  assert.equal(terms.result.length,1);
  pass("host-only Secure cookie and protected workspace RPC");
  const logout=await rpc("accountLogout",[],null,cookie);assert.equal(logout.status,200);
  assert.ok(logout.headers.get("set-cookie").includes("Secure")&&logout.headers.get("set-cookie").includes("Max-Age=0"));
  assert.equal((await rpc("schedulerPilotTerms",[],null,cookie)).status,401);
  pass("secure cookie cleared and session revoked on logout");
  console.log(n+" shared pilot checks passed");
 }finally{if(server)await server.close();rmSync(dir,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
