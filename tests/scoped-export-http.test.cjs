"use strict";
// Fast isolated HTTP boundary test; real Rust/Chromium scope and image tests run separately.
const http=require("node:http"),assert=require("node:assert/strict"),{once}=require("node:events"),bridge=require("../src/scoped-export-bridge"),{createScopedExportHandler,createLiveScopedExportHandler,renderScopedPage}=require("../src/scoped-export-http.cjs");
// Isolate only browser rasterization here; the full runtime tests use real Chromium.
const fixturePng=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=","base64");
const browser={newContext:async()=>({newPage:async()=>{let images=0;return {route:async()=>{},setContent:async html=>{images=(html.match(/<img src=/g)||[]).length;},evaluate:async()=>Array(images).fill(fixturePng.toString("base64"))};},close:async()=>{}})};
const {brandWorkbook,zipScopedParts}=require("../src/scoped-print-workbook");
const index=require("node:fs").readFileSync(require("node:path").join(__dirname,"../research/laravel-rust-storage/browser/index.html"),"utf8");
assert.equal(renderScopedPage(index,"/"),index);
// The gateway health probe bounds each rendered HTML response at 64 KiB.
for (const route of ["/", "/login"]) {
 const bytes = Buffer.byteLength(renderScopedPage(index, route, true));
 assert.ok(bytes <= 65536, `Typed ${route} exceeds health budget: ${bytes} bytes`);
}
for(const typed of [false,true]){const login=renderScopedPage(index,"/login",typed);
 assert.ok(login.includes('id="public-landing" class="public-landing" hidden')&&login.includes('id="login-panel" class="login-panel" inert'));
 assert.ok(login.includes('<title>واحدچی | ورود</title>')&&login.includes('<form id="signin" method="post" action="/login">')&&login.includes('<form id="accept-invite" method="post" action="/login">'));
 assert.equal(login.includes("/rehearsal/typed-views.js"),typed);
}
assert.throws(()=>renderScopedPage(index,"/unknown"));assert.throws(()=>renderScopedPage(index.replace('class="login-panel" hidden inert','class="login-panel"'),"/login"));
assert.throws(()=>renderScopedPage(index.replace('<script defer src="/rehearsal/ui.js"></script>',""),"/login",true));
const stamp={space:"a".repeat(64),term:"b".repeat(64),file:"c".repeat(64),expectedRevision:12,expectedTermRevision:1,expectedFileRevision:8};
const base={schema:"scoped-report-v1",space:stamp.space,term:stamp.term,file:stamp.file,revision:12,termRevision:1,fileRevision:8,termLabel:"Synthetic",fileLabel:"Synthetic file",archived:false,publicationAllowed:false,audience:"education",offerings:[],demand:[]};
const cookie="__Host-vahedchi-research="+"d".repeat(64),route="/scoped/v1/download/education";
const historicalQuery={space:stamp.space,term:stamp.term,file:stamp.file,seq:3};
const historicalSnapshot={...base,revision:7,fileRevision:4};
const historicalManifest={schema:"registration-checkpoint-v1",status:"internal-review-checkpoint",publicationAllowed:false,space:stamp.space,term:stamp.term,seq:3,previous:2,sourceRevision:7,termRevision:1,planRevision:1,roundIndex:2,edition:1,round:{id:"s1",phase:"supplementary",label:"Synthetic supplementary",date:null},files:[{file:stamp.file,fileRevision:4,digests:{education:"1".repeat(64),student:"2".repeat(64)}}]};
const historical=(audience)=>({manifest:structuredClone(historicalManifest),reviewDigest:"3".repeat(64),snapshot:{...historicalSnapshot,audience},snapshotDigest:historicalManifest.files[0].digests[audience],publicationAllowed:false});
async function listen(server){server.listen(0,"127.0.0.1");await once(server,"listening");return server.address().port;}
async function close(server){if(server?.listening){server.closeAllConnections();await new Promise(ok=>server.close(ok));}}
(async()=>{
 let backend,gateway,calls=0,mode="ok",expectedOrigin="https://example.invalid",healthCalls=0,healthMode="live";
 try{
  backend=http.createServer(async(req,res)=>{
   if(req.url==="/health"){
    healthCalls++;
    assert.equal(req.headers.host,"vahedchi.ir");assert.equal(req.headers.cookie,undefined);
    if(healthMode==="withdrawn"||(healthMode==="second-withdrawal"&&healthCalls===2)){res.writeHead(503).end();return;}
    const body=JSON.stringify({ok:true,syntheticOnly:healthMode==="synthetic",publicationAllowed:false});
    res.writeHead(200,{"content-type":"application/json","cache-control":healthMode==="cache"?"public":"no-store"}).end(body);return;
   }
   assert.ok(["/scoped/v1/report/snapshot","/scoped/v1/registration/snapshot"].includes(req.url));assert.equal(req.headers.cookie,cookie);assert.equal(req.headers.origin,expectedOrigin);assert.equal(req.headers.host,new URL(expectedOrigin).host);
   let text="";for await(const b of req)text+=b;
   if(req.url==="/scoped/v1/registration/snapshot"){
    const input=JSON.parse(text);assert.ok(["education","student"].includes(input.audience));assert.ok([2,3].includes(input.seq));assert.deepEqual(input,{...historicalQuery,seq:input.seq,audience:input.audience,...(input.seq===2?{baselineFor:3}:{})});calls++;
    if(mode==="revoked"&&calls===2){res.writeHead(404).end();return;}
    const v=historical(input.audience);if(input.seq===2){v.manifest.seq=2;v.manifest.previous=1;v.manifest.sourceRevision=5;v.snapshot.revision=5;v.manifest.round.label="Synthetic baseline";v.snapshot.header={major:"Earlier major"};}
    if(input.seq===2&&["absent-baseline","forged-absence","absent-revoked"].includes(mode)){if(mode!=="forged-absence")v.manifest.files=[];v.snapshot=null;v.snapshotDigest=null;v.baselineFileAbsent=true;v.baselineFor=3;}
    if((mode==="baseline-revoked"||mode==="absent-revoked")&&calls===4){res.writeHead(404).end();return;}
    if(mode==="wrong-edition")v.manifest.seq=4;
    if(mode==="wrong-digest")v.snapshotDigest="9".repeat(64);
    if(mode==="wrong-audience")v.snapshot.audience="education";
    if(mode==="changed"&&calls===2){v.manifest.round.label="Changed";}
    res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"}).end(JSON.stringify(v));return;
   }
   assert.deepEqual(JSON.parse(text),{...stamp,audience:"education"});calls++;
   if(mode==="revoked"&&calls===2){res.writeHead(404);res.end();return;}
   const fault=mode.startsWith("second-")?(calls===2?mode.slice(7):"ok"):mode;
   const body=fault==="oversize"?"x".repeat(8*1024*1024+1):JSON.stringify(mode==="changed"&&calls===2?{...base,fileLabel:"Changed"}:mode==="scope"?{...base,space:"e".repeat(64)}:base);
   const headers={"content-type":fault==="mime"?"application/json-invalid":fault==="duplicate-type"?["application/json","application/json"]:"application/json; charset=utf-8",
    "cache-control":fault==="cache"?"public":fault==="duplicate-cache"?["no-store","no-store"]:"no-store"};
   if(fault==="cookie")headers["set-cookie"]="unexpected=fixture";
   if(fault==="attachment")headers["content-disposition"]="attachment";
   if(fault==="truncated"){headers["content-length"]=Buffer.byteLength(body)+1;headers.connection="close";}
   res.writeHead(200,headers);res.end(body);
  });
  const port=await listen(backend);
  assert.throws(()=>createScopedExportHandler({backendPort:port,browser:{},syntheticOnly:false}));
  assert.throws(()=>createScopedExportHandler({backendPort:port,browser,syntheticOnly:true,origin:"https://other.invalid"}));
  let handle=createScopedExportHandler({backendPort:port,browser,syntheticOnly:true});
  gateway=http.createServer(async(req,res)=>{if(!await handle(req,res)){res.writeHead(404);res.end();}});const gp=await listen(gateway);
  const post=(body=stamp,overrides={},path=route)=>new Promise((resolve,reject)=>{
   const data=JSON.stringify(body),headers={host:"example.invalid",origin:"https://example.invalid","content-type":"application/json","content-length":Buffer.byteLength(data),cookie,...overrides};
   for(const k of Object.keys(headers))if(headers[k]==null)delete headers[k];
   const req=http.request({hostname:"127.0.0.1",port:gp,path,method:"POST",headers,timeout:5000},res=>{
    const chunks=[];res.on("data",b=>chunks.push(b));res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
   });req.on("error",reject);req.on("timeout",()=>req.destroy(new Error("timeout")));req.end(data);
  });
  for(const [body,headers,status] of [[stamp,{cookie:null},401],[stamp,{origin:"https://other.invalid"},403],[stamp,{authorization:"Bearer bogus"},401],[stamp,{cookie:cookie+"; "+cookie},401],[stamp,{"content-type":"text/plain"},415],[{...stamp,audience:"student"},{},422],[{...stamp,file:"invalid"},{},422],[{...stamp,padding:"a".repeat(5000)},{},413]]){
   const x=await post(body,headers);assert.equal(x.status,status);assert.equal(x.headers["content-disposition"],undefined);assert.equal(x.headers["cache-control"],"no-store");
  }
  assert.equal(calls,0);
  const success=await post();assert.equal(success.status,200);assert.equal(calls,2);assert.equal(success.headers["content-disposition"],'attachment; filename="vahedchi-education-r12.xlsx"');assert.equal(success.headers["content-length"],String(success.bytes.length));assert.deepEqual(success.bytes,zipScopedParts(brandWorkbook(bridge.educationFiles(base).workbookParts(),"education",[fixturePng])));
  for(const [next,status,count] of [["scope",502,1],["cache",502,1],["mime",502,1],["duplicate-type",502,1],["duplicate-cache",502,1],["oversize",413,1],["cookie",502,1],["attachment",502,1],["truncated",502,1],["second-mime",502,2],["second-truncated",502,2],["changed",409,2],["revoked",404,2]]){
   mode=next;calls=0;const x=await post();assert.equal(x.status,status);assert.equal(calls,count);assert.equal(x.headers["content-disposition"],undefined);assert.equal(x.headers["cache-control"],"no-store");
  }
  mode="ok";calls=0;
  for(const audience of ["education","student"]){
   calls=0;const path="/scoped/v1/download/"+audience;
   const body={...historicalQuery,format:"xlsx"},out=await post(body,{},path);
   assert.equal(out.status,200);assert.equal(calls,2);assert.equal(out.headers["content-disposition"],'attachment; filename="vahedchi-'+audience+'-edition3-r7.xlsx"');
   const model={...historicalSnapshot,audience,registrationEdition:{seq:3,edition:1,roundLabel:"Synthetic supplementary",phase:"supplementary"}};
   const report=audience==="education"?bridge.educationFiles(model):bridge.studentFiles(model);
   assert.deepEqual(out.bytes,zipScopedParts(brandWorkbook(report.workbookParts(),audience,Array(audience==="student"?7:1).fill(fixturePng))));
   const meta=audience==="education"?bridge.educationModel(model).metadata.term:bridge.studentModel(model).term;
   assert.match(meta,/نسخه داخلی تاریخی 3/);assert.match(meta,/انتشار رسمی نشده/);
  }
  for(const [next,status,count] of [["wrong-edition",502,1],["wrong-digest",502,1],["wrong-audience",502,1],["changed",409,2],["revoked",404,2]]){
   mode=next;calls=0;const x=await post({...historicalQuery,format:"xlsx"},{},"/scoped/v1/download/student");assert.equal(x.status,status);assert.equal(calls,count);assert.equal(x.headers["content-disposition"],undefined);
  }
  mode="ok";calls=0;assert.equal((await post({...historicalQuery,expectedRevision:12})).status,422);assert.equal(calls,0);
  const comparison={...historicalQuery,baselineSeq:2,format:"changes"};
  for(const audience of ["education","student"]){
   calls=0;const out=await post(comparison,{},"/scoped/v1/download/"+audience);assert.equal(out.status,200);assert.equal(calls,4);assert.equal(out.headers["content-disposition"],undefined);assert.equal(out.headers["cache-control"],"no-store");
   const v=JSON.parse(out.bytes);assert.equal(v.schema,"registration-comparison-v1");assert.equal(v.baseline.seq,2);assert.equal(v.target.seq,3);assert.equal(v.delta.audience,audience);assert.equal(v.delta.baselineRevision,5);assert.equal(v.delta.targetRevision,7);assert.equal(v.delta.changes.length,1);assert.equal(v.delta.changes[0].before.major,"Earlier major");assert.equal(v.delta.changes[0].after.major,null);
  }
  for(const [next,status,count] of [["wrong-edition",502,1],["wrong-audience",502,1],["baseline-revoked",404,4]]){
   mode=next;calls=0;const out=await post(comparison,{},"/scoped/v1/download/student");assert.equal(out.status,status);assert.equal(calls,count);assert.equal(out.headers["content-disposition"],undefined);
  }
  for(const audience of ["education","student"]){
   mode="absent-baseline";calls=0;const route="/scoped/v1/download/"+audience;
   const out=await post(comparison,{},route);assert.equal(out.status,200);assert.equal(calls,4);
   const v=JSON.parse(out.bytes);assert.equal(v.baselineFileAbsent,true);assert.equal(v.delta.baselineRevision,null);assert.ok(v.delta.changes.length>0&&v.delta.changes.every(x=>x.type==="added"&&x.before===null));
   calls=0;const attachment=await post({...comparison,format:"xlsx"},{},route);assert.equal(attachment.status,200);assert.equal(calls,4);
   mode="forged-absence";calls=0;assert.equal((await post(comparison,{},route)).status,502);assert.equal(calls,2);
   mode="absent-revoked";calls=0;assert.equal((await post(comparison,{},route)).status,404);assert.equal(calls,4);
  }
  mode="ok";calls=0;assert.equal((await post({...comparison,baselineSeq:3})).status,422);assert.equal((await post({...stamp,format:"changes"})).status,422);assert.equal(calls,0);
  assert.equal((await post()).status,200,"Export slot released after malformed upstream responses");
  assert.equal(calls,2);
  expectedOrigin="https://vahedchi.ir";
  handle=createScopedExportHandler({backendPort:port,browser,syntheticOnly:true,origin:expectedOrigin});
  mode="ok";calls=0;
  assert.equal((await post()).status,403);
  assert.equal((await post(stamp,{host:"vahedchi.ir"})).status,403);
  assert.equal(calls,0);
  assert.equal((await post(stamp,{host:"vahedchi.ir",origin:expectedOrigin})).status,200);
  assert.equal(calls,2);
  // Live-only branch: explicit custody, matching backend mode, checks before
  // and after render, no attachment after withdrawal, irreversible latch.
  assert.throws(()=>createLiveScopedExportHandler({backendPort:port,browser}));
  let custody=true,checks=0;
  const newLive=()=>createLiveScopedExportHandler({backendPort:port,browser,verifyLiveCustody:async()=>{checks++;return custody;}});
  const livePost=()=>post(stamp,{host:"vahedchi.ir",origin:expectedOrigin});
  handle=newLive();calls=healthCalls=checks=0;
  assert.equal((await livePost()).status,200);assert.equal(calls,2);assert.equal(healthCalls,2);assert.equal(checks,4);
  for(const bad of ["synthetic","cache","withdrawn","second-withdrawal"]){
   handle=newLive();healthMode=bad;calls=healthCalls=checks=0;
   const denied=await livePost();assert.equal(denied.status,503);assert.equal(denied.headers["content-disposition"],undefined);
   assert.equal(calls,bad==="second-withdrawal"?2:0);
   healthMode="live";const prior=healthCalls;
   assert.equal((await livePost()).status,503);assert.equal(healthCalls,prior);
  }
  handle=newLive();custody=false;calls=healthCalls=0;
  assert.equal((await livePost()).status,503);assert.equal(calls,0);assert.equal(healthCalls,0);
  custody=true;assert.equal((await livePost()).status,503);
  handle=createLiveScopedExportHandler({backendPort:port,browser,verifyLiveCustody:async()=>{throw Error("withdrawn");}});
  assert.equal((await livePost()).status,503);
  handle=createLiveScopedExportHandler({backendPort:port,browser,verifyLiveCustody:async()=>++checks<3});
  calls=healthCalls=checks=0;
  const late=await livePost();assert.equal(late.status,503);assert.equal(late.headers["content-disposition"],undefined);
  assert.equal(calls,2);assert.equal(healthCalls,1);
  console.log("Scoped attachment boundary: bounded request, exact workbook, second-snapshot change/revocation and live custody refusal passed.");
 }finally{await close(gateway);await close(backend);}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
