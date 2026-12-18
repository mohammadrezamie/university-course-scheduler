"use strict";
// HTTP authorization/race regression. Only the expensive renderer is replaced;
// real browser PDF content and layout are qualified in the separate print lane.
const http=require("node:http"),assert=require("node:assert/strict"),{once}=require("node:events");
const rendererPath=require.resolve("../src/scoped-student-png.cjs");
const pdf=Buffer.from("%PDF-1.7\n"+ "synthetic renderer bytes\n".repeat(8)+"%%EOF\n");
let render=null;
require.cache[rendererPath]={id:rendererPath,filename:rendererPath,loaded:true,exports:{
 studentPng:async()=>{throw Error("Unexpected PNG render");},
 scopedPdf:async(...args)=>{assert.ok(render);return render(...args);}
}};
const {createScopedExportHandler}=require("../src/scoped-export-http.cjs");
const stamp={space:"a".repeat(64),term:"b".repeat(64),file:"c".repeat(64),expectedRevision:12,expectedTermRevision:1,expectedFileRevision:8};
const origin="https://example.invalid",cookie="__Host-vahedchi-research="+"d".repeat(64);
const deferred=()=>{let resolve;const promise=new Promise(ok=>{resolve=ok;});return {promise,resolve};};
const tick=()=>new Promise(ok=>setImmediate(ok));
async function listen(server){server.listen(0,"127.0.0.1");await once(server,"listening");return server.address().port;}
async function close(server){if(server?.listening){server.closeAllConnections();await new Promise(ok=>server.close(ok));}}
(async()=>{
 let backend,gateway,reads=[],fault="ok",active;
 const fakeBrowser={};
 try{
  backend=http.createServer(async(req,res)=>{
   assert.equal(req.url,"/scoped/v1/report/snapshot");
   assert.equal(req.headers.cookie,cookie);
   assert.equal(req.headers.origin,origin);
   let body="";for await(const chunk of req)body+=chunk;
   const query=JSON.parse(body),{audience}=query;
   assert.ok(["education","student"].includes(audience));
   assert.deepEqual(query,{...stamp,audience});
   reads.push(audience);
   if(reads.length===2&&fault==="revoked"){res.writeHead(404);res.end();return;}
   if(reads.length===2&&fault==="logged-out"){res.writeHead(401);res.end();return;}
   const snapshot={schema:"scoped-report-v1",space:stamp.space,term:stamp.term,file:stamp.file,revision:12,termRevision:1,fileRevision:8,publicationAllowed:false,audience,fileLabel:reads.length===2&&fault==="changed"?"Changed synthetic file":"Synthetic file",offerings:[],demand:[]};
   res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify(snapshot));
  });
  const port=await listen(backend),handle=createScopedExportHandler({backendPort:port,browser:fakeBrowser,syntheticOnly:true});
  gateway=http.createServer(async(req,res)=>{if(!await handle(req,res)){res.writeHead(404);res.end();}});
  const gp=await listen(gateway);
  function post(audience,body={...stamp,format:"pdf"},headers={}){
   const data=JSON.stringify(body);
   return new Promise((resolve,reject)=>{
    const req=http.request({hostname:"127.0.0.1",port:gp,path:"/scoped/v1/download/"+audience,method:"POST",headers:{host:"example.invalid",origin,cookie,"content-type":"application/json","content-length":Buffer.byteLength(data),...headers},timeout:5000},res=>{
     const chunks=[];res.on("data",b=>chunks.push(b));res.on("error",reject);res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)}));
    });
    req.on("error",reject);req.on("timeout",()=>req.destroy(Error("Request timed out")));req.end(data);
   });
  }
  function refused(result,status){
   assert.equal(result.status,status);assert.equal(result.headers["content-disposition"],undefined);
   assert.equal(result.headers["cache-control"],"no-store");assert.equal(result.headers["x-content-type-options"],"nosniff");
   assert.deepEqual(JSON.parse(result.bytes.toString()),{error:"Export refused"});
   assert.ok(!result.bytes.includes(pdf));
  }
  for(const audience of ["education","student"]){
   for(const [next,status] of [["revoked",404],["logged-out",401],["changed",409],["render-error",422],["ok",200]]){
    reads=[];fault="ok";const entered=deferred(),release=deferred();active=release;
    render=async(browser,snapshot,options)=>{
     assert.equal(browser,fakeBrowser);assert.equal(snapshot.audience,audience);assert.equal(options.audience,audience);
     assert.equal(snapshot.revision,12);assert.equal(options.signal.aborted,false);
     entered.resolve();await release.promise;
     if(next==="render-error")throw Error("Synthetic renderer failure");
     return pdf;
    };
    const pending=post(audience);
    try{
     await Promise.race([entered.promise,pending.then(()=>{throw Error("Download finished before render");})]);
     assert.deepEqual(reads,[audience]);
     const other=audience==="student"?"education":"student";
     refused(await post(other),503);assert.deepEqual(reads,[audience],"Busy slot must not query another scope");
     fault=next;
    }finally{release.resolve();}
    const result=await pending;await tick();
    assert.deepEqual(reads,next==="render-error"?[audience]:[audience,audience]);
    if(status===200){
     assert.equal(result.status,200);assert.equal(result.headers["content-type"],"application/pdf");
     assert.equal(result.headers["content-disposition"],'attachment; filename="vahedchi-'+audience+'-r12.pdf"');
     assert.equal(result.headers["content-length"],String(pdf.length));assert.equal(result.headers["cache-control"],"no-store");
     assert.deepEqual(result.bytes,pdf);
    }else refused(result,status);
   }
  }
  reads=[];refused(await post("education",{...stamp,format:"weekly"}),422);
  refused(await post("student",{...stamp,format:"PDF"}),422);
  refused(await post("student",stamp),422);assert.deepEqual(reads,[]);
  console.log("PDF HTTP boundary: 10 controlled render races, cross-audience busy refusal, recovery and 3 invalid formats passed.");
 }finally{active?.resolve();await close(gateway);await close(backend);}
})().catch(error=>{console.error(error);process.exitCode=1;});
