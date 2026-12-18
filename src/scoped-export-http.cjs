"use strict";
// Scoped HTTP attachment boundary; the Rust service owns authorization and
// projections. Live mode additionally requires an independent pinned custody gate.
// No public student URL or arbitrary input HTML.
const http=require("node:http"),{educationFiles,studentFiles}=require("./scoped-export-bridge"),{studentPng,scopedPdf,workbookMarks}=require("./scoped-student-png.cjs"),{zipScopedParts,brandWorkbook}=require("./scoped-print-workbook");
const {compareRegistrationSnapshots,registrationReportChanges}=require("./registration-rounds");
const ORIGIN="https://example.invalid",COOKIE="__Host-vahedchi-research",MAX_REQUEST=4096,MAX_SNAPSHOT=8*1024*1024,MAX_OUTPUT=64*1024*1024+64*512;
const ROUTES=new Map([["/scoped/v1/download/education","education"],["/scoped/v1/download/student","student"]]);
class HttpError extends Error{constructor(status){super("Scoped export refused");this.status=status;}}
const requireStatus=(ok,status)=>{if(!ok)throw new HttpError(status);};
const oneHeader=(req,name)=>req.rawHeaders.filter((_,i)=>i%2===0&&req.rawHeaders[i].toLowerCase()===name).length===1;
function stamp(body,audience){
 const historical=Object.hasOwn(body||{},"seq"),comparison=historical&&body.format==="changes",withBaseline=historical&&Object.hasOwn(body,"baselineSeq");
 const keys=["space","term","file",...(historical?["seq",...(withBaseline?["baselineSeq"]:[])]:["expectedRevision","expectedTermRevision","expectedFileRevision"]),...(audience==="student"||Object.hasOwn(body||{},"format")?["format"]:[])];
 requireStatus(body&&typeof body==="object"&&!Array.isArray(body)&&Object.keys(body).length===keys.length&&keys.every(k=>Object.hasOwn(body,k)),422);
 for(const k of keys.slice(0,3))requireStatus(typeof body[k]==="string"&&/^[a-f0-9]{64}$/.test(body[k]),422);
 for(const k of (historical?["seq"]:["expectedRevision","expectedTermRevision","expectedFileRevision"]))requireStatus(Number.isSafeInteger(body[k])&&body[k]>=1,422);
 if(withBaseline)requireStatus(Number.isSafeInteger(body.baselineSeq)&&body.baselineSeq>=1&&body.baselineSeq<body.seq,422);
 if(comparison)requireStatus(withBaseline,422);
 else if(audience==="student")requireStatus(["weekly","mobile","xlsx","pdf"].includes(body.format),422);
 else if(Object.hasOwn(body,"format"))requireStatus(["xlsx","pdf"].includes(body.format),422);
 const {format,baselineSeq,...rest}=body;return {format,baselineSeq,query:{...rest,audience}};
}
async function boundedBody(req){
 requireStatus(oneHeader(req,"content-length")&&!req.headers["transfer-encoding"]&&/^[0-9]{1,6}$/.test(req.headers["content-length"]||""),400);
 const length=Number(req.headers["content-length"]);requireStatus(length>0&&length<=MAX_REQUEST,413);
 const chunks=[];let total=0;for await(const chunk of req){total+=chunk.length;requireStatus(total<=length,400);chunks.push(chunk);}
 requireStatus(total===length&&req.complete,400);
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw new HttpError(400);}
}
function snapshot(port,host,origin,cookie,query,signal){
 return new Promise((resolve,reject)=>{
  const data=JSON.stringify(query);
  const req=http.request({hostname:"127.0.0.1",port,path:Object.hasOwn(query,"seq")?"/scoped/v1/registration/snapshot":"/scoped/v1/report/snapshot",method:"POST",signal,headers:{host,origin,cookie,"content-type":"application/json","content-length":Buffer.byteLength(data),accept:"application/json"}},res=>{
   const upstreamFailure=()=>reject(new HttpError(502));
   res.on("error",upstreamFailure);res.on("aborted",upstreamFailure);
   if(res.statusCode!==200){res.resume();return reject(new HttpError([401,403,404,409,422,429].includes(res.statusCode)?res.statusCode:502));}
   const mime=String(res.headers["content-type"]||"").split(";")[0].trim().toLowerCase();
   if(!oneHeader(res,"cache-control")||res.headers["cache-control"]!=="no-store"||
      !oneHeader(res,"content-type")||mime!=="application/json"||
      res.headers["set-cookie"]!==undefined||res.headers["content-disposition"]!==undefined){
    res.destroy();return reject(new HttpError(502));
   }
   const chunks=[];let total=0;
   res.on("data",chunk=>{total+=chunk.length;if(total>MAX_SNAPSHOT){reject(new HttpError(413));res.destroy();}else chunks.push(chunk);});
   res.on("end",()=>{try{
    requireStatus(res.complete,502);
    const x=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(Object.hasOwn(query,"seq")){
     const m=x.manifest,b=x.snapshot,hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v),rev=v=>Number.isSafeInteger(v)&&v>0;
     requireStatus(x.publicationAllowed===false&&hash(x.reviewDigest)&&m?.schema==="registration-checkpoint-v1"&&m.status==="internal-review-checkpoint"&&m.publicationAllowed===false&&m.seq===query.seq&&m.space===query.space&&m.term===query.term&&rev(m.sourceRevision)&&rev(m.termRevision)&&rev(m.edition)&&Number.isSafeInteger(m.roundIndex)&&m.roundIndex>=0&&m.roundIndex<1000&&typeof m.round?.label==="string"&&m.round.label.length<=120&&["main","supplementary","addDrop"].includes(m.round.phase)&&Array.isArray(m.files)&&m.files.length<=250,502);
     if(x.finalization!==undefined){const f=x.finalization;requireStatus(f?.status==="finalized-internal"&&f.seq===m.seq&&f.revision===m.sourceRevision+2&&f.manifestDigest===x.reviewDigest&&hash(f.reviewDigest)&&typeof f.createdAt==="string",502);}
     if(x.baselineFileAbsent===true){
      requireStatus(Number.isSafeInteger(query.baselineFor)&&query.baselineFor>query.seq&&x.baselineFor===query.baselineFor&&b===null&&x.snapshotDigest===null&&!m.files.some(f=>f.file===query.file),502);
     }else{
     requireStatus(hash(x.snapshotDigest)&&b?.schema==="scoped-report-v1"&&b.publicationAllowed===false&&b.archived===false&&b.space===query.space&&b.term===query.term&&b.file===query.file&&b.audience===query.audience&&b.revision===m.sourceRevision&&b.termRevision===m.termRevision&&rev(b.fileRevision)&&m.files.filter(f=>f.file===query.file).length===1&&m.files.some(f=>f.file===query.file&&f.fileRevision===b.fileRevision&&f.digests?.[query.audience]===x.snapshotDigest),502);
     }
    }else requireStatus(x.schema==="scoped-report-v1"&&x.publicationAllowed===false&&x.audience===query.audience&&x.space===query.space&&x.term===query.term&&x.file===query.file&&x.revision===query.expectedRevision&&x.termRevision===query.expectedTermRevision&&x.fileRevision===query.expectedFileRevision,502);
    resolve(x);
   }catch(e){reject(e instanceof HttpError?e:new HttpError(502));}});
  });req.on("error",()=>reject(new HttpError(502)));req.end(data);
 });
}
async function attachment(browser,audience,body,rev,signal){
 const report=audience==="education"?educationFiles(body):studentFiles(body);
 const marks=await workbookMarks(browser,audience,signal);
 return {bytes:zipScopedParts(brandWorkbook(report.workbookParts(),audience,marks)),type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",name:"vahedchi-"+audience+"-r"+rev+".xlsx"};
}
// A separate live-only health probe distinguishes the guarded live graph from
// a rehearsal backend using the same origin. Never treat a health result alone
// as authorization; the operator-supplied custody check is mandatory too.
function liveHealth(port,host,signal){
 return new Promise((resolve,reject)=>{
  const refuse=()=>reject(new HttpError(503));
  const req=http.get({hostname:"127.0.0.1",port,path:"/health",signal,headers:{host,accept:"application/json"}},res=>{
   res.on("error",refuse);res.on("aborted",refuse);
   if(res.statusCode!==200||!oneHeader(res,"cache-control")||res.headers["cache-control"]!=="no-store"||
      !oneHeader(res,"content-type")||String(res.headers["content-type"]).split(";")[0].trim().toLowerCase()!=="application/json"||
      res.headers["set-cookie"]!==undefined||res.headers["content-disposition"]!==undefined){res.destroy();refuse();return;}
   let length=0;const chunks=[];
   res.on("data",chunk=>{length+=chunk.length;if(length>4096){res.destroy();refuse();}else chunks.push(chunk);});
   res.on("end",()=>{try{
    const value=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(!res.complete||value?.ok!==true||value.syntheticOnly!==false||value.publicationAllowed!==false)return refuse();
    resolve();
   }catch{refuse();}});
  });req.on("error",refuse);
 });
}
function createScopedExportHandler({backendPort,browser,syntheticOnly,origin=ORIGIN}){
 if(syntheticOnly!==true||!Number.isInteger(backendPort)||backendPort<1024||backendPort>65535||!browser)throw Error("Explicit disposable export boundary required");
 if(origin!==ORIGIN&&origin!=="https://vahedchi.ir")throw Error("Unsupported rehearsal origin");
 return createHandler({backendPort,browser,origin,liveCheck:null});
}
// Library-only live boundary. No synthetic flag can select it. A future
// protected renderer entrypoint must supply a separately verified custody
// check and exact runtime identity; this function does not establish custody.
function createLiveScopedExportHandler({backendPort,browser,verifyLiveCustody}){
 if(!Number.isInteger(backendPort)||backendPort<1024||backendPort>65535||!browser||typeof verifyLiveCustody!=="function")throw Error("Explicit live custody gate required");
 let revoked=false;
 const liveCheck=async signal=>{
  if(revoked)throw new HttpError(503);
  try{
   requireStatus(await verifyLiveCustody(signal)===true,503);
   await liveHealth(backendPort,"vahedchi.ir",signal);
   requireStatus(await verifyLiveCustody(signal)===true&&!revoked,503);
  }catch{revoked=true;throw new HttpError(503);}
 };
 return createHandler({backendPort,browser,origin:"https://vahedchi.ir",liveCheck});
}
function createHandler({backendPort,browser,origin,liveCheck}){
 const host=new URL(origin).host;
 let busy=false;
 return async function handle(req,res){
  const audience=ROUTES.get(req.url);if(!audience)return false;
  const headers={"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","x-frame-options":"DENY"};
  const fail=status=>{if(!res.headersSent&&!res.destroyed){res.writeHead(status,{...headers,"content-type":"application/json; charset=utf-8"});res.end('{"error":"Export refused"}');}};
  let owns=false,timer,closed,controller,abortSocket;
  try{
   requireStatus(req.method==="POST",405);
   requireStatus(oneHeader(req,"host")&&req.headers.host===host&&oneHeader(req,"origin")&&req.headers.origin===origin,403);
   requireStatus(!req.headers.authorization,401);
   requireStatus(oneHeader(req,"content-type")&&String(req.headers["content-type"]).split(";")[0].trim().toLowerCase()==="application/json",415);
   requireStatus(oneHeader(req,"cookie"),401);
   const cookies=String(req.headers.cookie).split(";").map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+"="));
   requireStatus(cookies.length===1&&new RegExp("^"+COOKIE+"=[a-f0-9]{64}$").test(cookies[0]),401);
   requireStatus(!busy,503);busy=true;owns=true;
   controller=new AbortController();closed=()=>{if(!res.writableEnded)controller.abort();};res.once("close",closed);
   abortSocket=()=>{if(!req.complete||res.headersSent)res.destroy();};controller.signal.addEventListener("abort",abortSocket,{once:true});
   timer=setTimeout(()=>controller.abort(),60000);
   // The containing server must set a finite request timeout as well.
   req.setTimeout(10000,()=>req.destroy());
   const {format,baselineSeq,query}=stamp(await boundedBody(req),audience);req.setTimeout(0);
   if(liveCheck)await liveCheck(controller.signal);
   const first=await snapshot(backendPort,host,origin,cookies[0],query,controller.signal);
   const historical=Object.hasOwn(query,"seq"),body=historical?{...first.snapshot,registrationEdition:{seq:first.manifest.seq,edition:first.manifest.edition,roundLabel:first.manifest.round.label,phase:first.manifest.round.phase,...(first.finalization?{finalized:true}:{})}}:first;
   const rev=historical?body.revision:query.expectedRevision;
   let out,baseline=null,baselineQuery=null;
   if(baselineSeq!==undefined){baselineQuery={...query,seq:baselineSeq,baselineFor:query.seq};baseline=await snapshot(backendPort,host,origin,cookies[0],baselineQuery,controller.signal);}
   if(baseline&&format!=="changes")body.registrationChanges=registrationReportChanges(baseline.snapshot,first.snapshot,baselineSeq);
   if(format==="changes"){
    const delta=compareRegistrationSnapshots(baseline.snapshot,first.snapshot);
    const payload={schema:"registration-comparison-v1",baseline:baseline.manifest,target:first.manifest,delta,...(baseline.baselineFileAbsent===true?{baselineFileAbsent:true}:{}),publicationAllowed:false};
    out={bytes:Buffer.from(JSON.stringify(payload)),type:"application/json; charset=utf-8",name:null};
    requireStatus(out.bytes.length<=4*1024*1024,422);
   }
   else if(format==="pdf")out={bytes:await scopedPdf(browser,body,{audience,signal:controller.signal}),type:"application/pdf",name:"vahedchi-"+audience+"-r"+rev+".pdf"};
   else if(audience==="education"||format==="xlsx")out=await attachment(browser,audience,body,rev,controller.signal);
   else{
    const result=await studentPng(browser,body,{format,signal:controller.signal});
    if(result.files.length===1)out={bytes:result.files[0].bytes,type:"image/png",name:"vahedchi-student-r"+rev+".png"};
    else{
     requireStatus(result.mode===(format==="weekly"?"daily":"mobile"),422);
     headers["x-vahedchi-image-mode"]=result.mode;
     const parts=new Map();for(const x of result.files){requireStatus(/^(?:(?:mobile-)?day-[0-6](?:-part-[1-9][0-9]*)?|changes-part-[1-9][0-9]*)\.png$/.test(x.name)&&!parts.has(x.name),422);parts.set(x.name,x.bytes);}
     out={bytes:zipScopedParts(parts,{maxEntryBytes:25_000_000,maxTotalBytes:MAX_OUTPUT,maxEntries:64}),type:"application/zip",name:"vahedchi-student-r"+rev+".zip"};
    }
   }
   if(historical&&out.name)out.name=out.name.replace("-r"+rev+".","-edition"+query.seq+(baseline?"-from"+baselineSeq:"")+"-r"+rev+".");
   controller.signal.throwIfAborted();
   requireStatus(Buffer.isBuffer(out.bytes)&&out.bytes.length>0&&out.bytes.length<=MAX_OUTPUT,422);
   // A render can be slow. Reauthorize the exact pinned projection just before
   // sending any attachment, so a change/revocation during rendering fails closed.
   const last=await snapshot(backendPort,host,origin,cookies[0],query,controller.signal);
   requireStatus(JSON.stringify(first)===JSON.stringify(last),409);
   if(baselineQuery){const again=await snapshot(backendPort,host,origin,cookies[0],baselineQuery,controller.signal);requireStatus(JSON.stringify(baseline)===JSON.stringify(again),409);}
   if(liveCheck)await liveCheck(controller.signal);
   controller.signal.throwIfAborted();
   if(!res.destroyed)await new Promise(resolve=>{
    // Retain the single bounded export slot until the socket hands off the
    // attachment or disconnects; a slow reader cannot queue many large files.
    const done=()=>{res.off("finish",done);res.off("close",done);resolve();};
    res.once("finish",done);res.once("close",done);
    res.writeHead(200,{...headers,"content-type":out.type,"content-length":out.bytes.length,...(out.name?{"content-disposition":'attachment; filename="'+out.name+'"'}:{})});
    res.end(out.bytes);
   });
  }catch(e){fail(controller?.signal.aborted?504:e instanceof HttpError?e.status:422);}
  finally{clearTimeout(timer);if(closed)res.off("close",closed);if(abortSocket)controller.signal.removeEventListener("abort",abortSocket);if(owns)busy=false;}
  return true;
 };
}
// Render the requested public shell before first paint. Do not select or
// expose an authenticated view here; that remains the client/API's job.
function renderScopedPage(index,route,typed=false){
 if(typeof index!=="string"||!["/","/login"].includes(route)||typeof typed!=="boolean")throw Error("Invalid public page");
 const once=(source,old,next)=>{if(source.split(old).length!==2)throw Error("Unexpected candidate index");return source.replace(old,next);};
 let page=index;
 const publicTag='<div id="public-landing" class="public-landing">',loginTag='<div id="login-panel" class="login-panel" hidden inert>';
 if(page.split(publicTag).length!==2||page.split(loginTag).length!==2)throw Error("Unexpected public shell");
 if(route==="/login"){
  page=once(page,"<body>",'<body data-entry="login">');
  page=once(page,'<nav id="public-nav" class="public-nav"','<nav id="public-nav" class="public-nav" hidden');
  page=once(page,publicTag,'<div id="public-landing" class="public-landing" hidden>');
  page=once(page,loginTag,'<div id="login-panel" class="login-panel" inert>');
  page=once(page,'<title>واحدچی | برنامه‌ریزی دروس دانشگاهی</title>','<title>واحدچی | ورود</title>');
 }
 if(typed){
  const anchor='<script defer src="/rehearsal/ui.js"></script>';
  page=once(page,anchor,'<link rel="stylesheet" href="/rehearsal/typed-views.css"><script defer src="/rehearsal/typed-views.js"></script>'+anchor);
 }
 return page;
}

module.exports={createScopedExportHandler,createLiveScopedExportHandler,renderScopedPage};
