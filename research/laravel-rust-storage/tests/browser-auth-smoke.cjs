"use strict";
// Disposable local HTTPS fixture only. No public host, credentials or production TLS configuration.
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),https=require("node:https"),{spawnSync}=require("node:child_process"),{once}=require("node:events");
module.exports=async function browserAuth({port,temp,username,password,space,otherSpace}){
 const key=path.join(temp,"browser-test.key"),cert=path.join(temp,"browser-test.crt");
 const openssl=spawnSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=example.invalid","-addext","subjectAltName=DNS:example.invalid,DNS:other.invalid","-keyout",key,"-out",cert],{stdio:"ignore",timeout:20000});
 assert.equal(openssl.status,0,"disposable TLS fixture certificate");
 const observations=[];
 const proxy=https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)},(req,res)=>{
  const host=req.headers.host;
  if(req.method==="GET"&&req.url==="/"&&["example.invalid","other.invalid"].includes(host)){
   res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});return res.end("<!doctype html><title>Synthetic authentication fixture</title>");
  }
  if(host!=="example.invalid"||!["/research/v1/auth/login","/research/v1/auth/logout","/scoped/v1/terms"].includes(req.url)){res.writeHead(404);return res.end();}
  const headers={...req.headers};delete headers.connection;
  const upstream=http.request({hostname:"127.0.0.1",port,path:req.url,method:req.method,headers,timeout:5000},result=>{
   observations.push({path:req.url,origin:req.headers.origin,hasCookie:!!req.headers.cookie,status:result.statusCode});
   const responseHeaders={...result.headers};delete responseHeaders.connection;
   res.writeHead(result.statusCode,responseHeaders);result.pipe(res);
  });
  upstream.on("timeout",()=>upstream.destroy());upstream.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(upstream);
 });
 let browser;
 try{
  proxy.listen(0,"127.0.0.1");await once(proxy,"listening");
  const tlsPort=proxy.address().port;
  // Chromium host mapping rewrites destination address and port without changing page origin.
  browser=await chromium.launch({headless:true,args:["--no-proxy-server","--host-resolver-rules=MAP example.invalid 127.0.0.1:"+tlsPort+", MAP other.invalid 127.0.0.1:"+tlsPort]});
  const context=await browser.newContext({ignoreHTTPSErrors:true}); // only this self-signed disposable certificate fixture
  const page=await context.newPage();await page.goto("https://example.invalid/");
  assert.equal(new URL(page.url()).origin,"https://example.invalid");
  const post=async(route,body)=>page.evaluate(async({route,body})=>{
   const r=await fetch(route,{method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify(body)});
   return {status:r.status,cache:r.headers.get("cache-control")};
  },{route,body});
  assert.equal((await post("/scoped/v1/terms",{space})).status,401);
  assert.deepEqual(await post("/research/v1/auth/login",{username,secret:password}),{status:200,cache:"no-store"});
  const cookie=(await context.cookies("https://example.invalid/")).find(c=>c.name==="__Host-vahedchi-research");
  assert.ok(cookie&&cookie.secure&&cookie.httpOnly&&cookie.sameSite==="Strict"&&cookie.domain==="example.invalid"&&cookie.path==="/","browser enforced secure host cookie");
  assert.equal(await page.evaluate(()=>document.cookie.includes("__Host-vahedchi-research")),false);
  assert.deepEqual(await post("/scoped/v1/terms",{space}),{status:200,cache:"no-store"});
  assert.equal((await post("/scoped/v1/terms",{space:otherSpace})).status,404);
  const hostile=await context.newPage();await hostile.goto("https://other.invalid/");
  const start=observations.length;
  await hostile.evaluate(async(space)=>{await fetch("https://example.invalid/scoped/v1/terms",{method:"POST",mode:"no-cors",credentials:"include",headers:{"content-type":"text/plain"},body:JSON.stringify({space})});},space);
  assert.ok(observations.slice(start).some(x=>x.origin==="https://other.invalid"&&x.path==="/scoped/v1/terms"&&!x.hasCookie&&x.status===403),"cross-site browser POST rejected without session cookie");
  assert.deepEqual(await post("/research/v1/auth/logout",{}),{status:200,cache:"no-store"});
  assert.ok(!(await context.cookies("https://example.invalid/")).some(c=>c.name==="__Host-vahedchi-research"),"browser removed session cookie");
  assert.equal((await post("/scoped/v1/terms",{space})).status,401);
  await context.close();
  console.log("Chromium HTTPS fixture: real browser secure cookie, CSRF, scope isolation and logout passed.");
 }finally{
  if(browser)await browser.close();
  proxy.closeAllConnections();if(proxy.listening)await new Promise(ok=>proxy.close(ok));
 }
};
