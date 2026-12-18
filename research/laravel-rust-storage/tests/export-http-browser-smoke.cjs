"use strict";
// Actual browser download fixture on disposable HTTPS, connected to the real Rust process.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),https=require("node:https"),{spawnSync}=require("node:child_process"),{once}=require("node:events");
const {chromium}=require("playwright"),{createScopedExportHandler}=require("../../../src/scoped-export-http.cjs"),{pngSize}=require("../../../src/scoped-student-png.cjs"),bridge=require("../../../src/scoped-export-bridge");
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function storeParts(bytes){
 const parts=new Map();let i=0;
 while(i+30<=bytes.length&&bytes.readUInt32LE(i)===0x04034b50){
  assert.equal(bytes.readUInt16LE(i+8),0);const n=bytes.readUInt32LE(i+18),nl=bytes.readUInt16LE(i+26),el=bytes.readUInt16LE(i+28),name=bytes.toString("utf8",i+30,i+30+nl),start=i+30+nl+el;
  assert.ok(!parts.has(name)&&start+n<=bytes.length);const content=bytes.subarray(start,start+n);assert.equal(crc32(content),bytes.readUInt32LE(i+14));parts.set(name,content);i=start+n;
 }
 assert.equal(bytes.readUInt32LE(i),0x02014b50);return parts;
}
module.exports=async function test({port,temp,username,password,otherUsername,otherPassword,stamp,expected,historical,revokeManager}){
 const key=path.join(temp,"export-browser.key"),cert=path.join(temp,"export-browser.crt");
 assert.equal(spawnSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=example.invalid","-addext","subjectAltName=DNS:example.invalid,DNS:other.invalid","-keyout",key,"-out",cert],{stdio:"ignore",timeout:20000}).status,0);
 let browser,proxy,renderer,interrupt,release;
 try{
  renderer=await chromium.launch({headless:true});
  const wrapped={newContext:async options=>{if(interrupt){const fn=interrupt;interrupt=null;await fn();}return renderer.newContext(options);}};
  const handle=createScopedExportHandler({backendPort:port,browser:wrapped,syntheticOnly:true});
  proxy=https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)},async(req,res)=>{
   if(req.method==="GET"&&req.url==="/"&&["example.invalid","other.invalid"].includes(req.headers.host)){
    res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});return res.end("<!doctype html><html lang='fa' dir='rtl'><title>آزمون دریافت گزارش</title><body>آزمون ساختگی دریافت گزارش</body></html>");
   }
   if(await handle(req,res))return;
   if(req.headers.host!=="example.invalid"||!["/research/v1/auth/login","/research/v1/auth/logout"].includes(req.url)){res.writeHead(404);return res.end();}
   const headers={...req.headers};delete headers.connection;
   const upstream=http.request({hostname:"127.0.0.1",port,path:req.url,method:req.method,headers,timeout:10000},r=>{const h={...r.headers};delete h.connection;res.writeHead(r.statusCode,h);r.pipe(res);});
   upstream.on("timeout",()=>upstream.destroy());upstream.on("error",()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.pipe(upstream);
  });
  proxy.requestTimeout=15000;proxy.headersTimeout=10000;
  proxy.listen(0,"127.0.0.1");await once(proxy,"listening");
  const tls=proxy.address().port;
  browser=await chromium.launch({headless:true,args:["--no-proxy-server","--host-resolver-rules=MAP example.invalid 127.0.0.1:"+tls+", MAP other.invalid 127.0.0.1:"+tls]});
  const context=await browser.newContext({ignoreHTTPSErrors:true,acceptDownloads:true}),page=await context.newPage();await page.goto("https://example.invalid/");
  const post=async(page,route,body)=>page.evaluate(async({route,body})=>{const r=await fetch(route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});await r.arrayBuffer();return {status:r.status,cache:r.headers.get("cache-control"),disposition:r.headers.get("content-disposition")};},{route,body});
  const education="/scoped/v1/download/education",student="/scoped/v1/download/student";
  assert.equal((await post(page,education,stamp)).status,401);
  assert.equal((await post(page,"/research/v1/auth/login",{username,secret:password})).status,200);
  assert.equal((await post(page,education,{...stamp,expectedRevision:stamp.expectedRevision-1})).status,409);
  assert.equal((await post(page,education,{...stamp,audience:"student"})).status,422);
  assert.equal((await post(page,student,{...stamp,format:"invalid"})).status,422);
  assert.equal((await post(page,education,{...stamp,space:"f".repeat(64)})).status,404);
  const hostile=await context.newPage();await hostile.goto("https://other.invalid/");
  const foreign=await post(hostile,"/scoped/v1/download/education",stamp);assert.equal(foreign.status,403);
  const other=await browser.newContext({ignoreHTTPSErrors:true}),otherPage=await other.newPage();await otherPage.goto("https://example.invalid/");
  assert.equal((await post(otherPage,"/research/v1/auth/login",{username:otherUsername,secret:otherPassword})).status,200);
  assert.equal((await post(otherPage,education,stamp)).status,404);await other.close();
  async function download(route,body){
   const event=page.waitForEvent("download");
   const meta=await page.evaluate(async({route,body})=>{
    const r=await fetch(route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
    if(!r.ok)throw Error("Download failed "+r.status);
    const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download=r.headers.get("content-disposition").match(/filename="([^"]+)"/)[1];a.click();
    // Revocation after Chromium has started the download is sufficient for the fixture.
    setTimeout(()=>URL.revokeObjectURL(url),2000);
    return {cache:r.headers.get("cache-control"),type:blob.type};
   },{route,body});
   const d=await event;assert.equal(await d.failure(),null);assert.equal(meta.cache,"no-store");const bytes=fs.readFileSync(await d.path());await d.delete();return {bytes,meta,name:d.suggestedFilename()};
  }
  const x=await download(education,stamp);assert.match(x.name,/\.xlsx$/);assert.equal(x.meta.type,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const {verifyBrandedWorkbook}=require("./scoped-report-workbook.cjs");
  verifyBrandedWorkbook(x.bytes,bridge.educationFiles(expected.e).xlsx(),1);
  const sx=await download(student,{...stamp,format:"xlsx"});
  assert.equal(sx.meta.type,x.meta.type);verifyBrandedWorkbook(sx.bytes,bridge.studentFiles(expected.s).xlsx(),7);
  for(const [route,body] of [[education,{...stamp,format:"pdf"}],[student,{...stamp,format:"pdf"}]]){
   const pdf=await download(route,body);assert.equal(pdf.meta.type,"application/pdf");
   assert.equal(pdf.bytes.subarray(0,5).toString(),"%PDF-");assert.ok(pdf.bytes.subarray(-32).toString().includes("%%EOF"));
  }
  const y=await download(student,{...stamp,format:"weekly"});assert.equal(y.meta.type,"image/png");assert.ok(pngSize(y.bytes).width>=800);
  const mobile=await download(student,{...stamp,format:"mobile"});assert.equal(mobile.meta.type,"application/zip");const parts=storeParts(mobile.bytes);assert.equal(parts.size,7);
  for(const [name,bytes] of parts){assert.match(name,/^mobile-day-[0-6]-part-1\.png$/);assert.equal(pngSize(bytes).width,840);}
  if(historical){
   const h={space:stamp.space,term:stamp.term,file:stamp.file,seq:1},m=historical.firstManifest;
   assert.equal(bridge.educationModel(historical.first.e.snapshot).rows[0].offerings[0].examDate,"");assert.equal(bridge.educationModel(historical.first.e.snapshot).rows[0].offerings[0].examTime,"");
   assert.equal(bridge.educationModel(historical.second.e.snapshot).rows[0].offerings[0].examTime,"09:30");
   const decorated=audience=>({...historical.first[audience].snapshot,registrationEdition:{seq:m.seq,edition:m.edition,roundLabel:m.round.label,phase:m.round.phase}});
   const ex=await download(education,h);assert.equal(ex.name,"vahedchi-education-edition1-r"+m.sourceRevision+".xlsx");verifyBrandedWorkbook(ex.bytes,bridge.educationFiles(decorated("e")).xlsx(),1);
   const st=await download(student,{...h,format:"xlsx"});assert.equal(st.name,"vahedchi-student-edition1-r"+m.sourceRevision+".xlsx");verifyBrandedWorkbook(st.bytes,bridge.studentFiles(decorated("s")).xlsx(),7);
   for(const [route,audience] of [[education,"education"],[student,"student"]]){
    const pdf=await download(route,{...h,format:"pdf"});assert.equal(pdf.name,"vahedchi-"+audience+"-edition1-r"+m.sourceRevision+".pdf");assert.equal(pdf.bytes.subarray(0,5).toString(),"%PDF-");assert.ok(pdf.bytes.subarray(-32).toString().includes("%%EOF"));
    const v=await page.evaluate(async({route,h})=>{const r=await fetch(route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...h,seq:2,baselineSeq:1,format:"changes"})});if(!r.ok)throw Error("Historical comparison refused "+r.status);return r.json();},{route,h});
    assert.equal(v.baseline.seq,1);assert.equal(v.target.seq,2);assert.equal(v.delta.audience,audience);const header=v.delta.changes.find(x=>x.kind==="header");assert.equal(header.before.major,"Engineering");assert.equal(header.after.major,"Engineering revised");if(audience==="student")assert.ok(!JSON.stringify(v).includes("ADMIN_ROUND_CHANGE"));else assert.equal(header.after.registrationInstruction,"ADMIN_ROUND_CHANGE");
   }
   const png=await download(student,{...h,format:"weekly"});assert.equal(png.name,"vahedchi-student-edition1-r"+m.sourceRevision+".png");assert.ok(pngSize(png.bytes).width>=800);
   const target=historical.secondManifest,q={...h,seq:2,baselineSeq:1};
   const {registrationReportChanges}=require("../../../src/registration-rounds");
   for(const [route,audience,k] of [[education,"education","e"],[student,"student","s"]]){
    const body={...historical.second[k].snapshot,registrationEdition:{seq:target.seq,edition:target.edition,roundLabel:target.round.label,phase:target.round.phase},registrationChanges:registrationReportChanges(historical.first[k].snapshot,historical.second[k].snapshot,1)};
    const wb=await download(route,{...q,format:"xlsx"});assert.equal(wb.name,"vahedchi-"+audience+"-edition2-from1-r"+target.sourceRevision+".xlsx");
    verifyBrandedWorkbook(wb.bytes,(audience==="student"?bridge.studentFiles(body):bridge.educationFiles(body)).xlsx(),audience==="student"?7:1);
    const sheet=storeParts(wb.bytes).get("xl/worksheets/sheet2.xml").toString();assert.ok(sheet.includes("تغییرات نسبت به نسخه 1")&&sheet.includes("Engineering revised"));if(audience==="student")assert.ok(!sheet.includes("ADMIN_ROUND_CHANGE"));
    const pdf=await download(route,{...q,format:"pdf"});assert.equal(pdf.name,"vahedchi-"+audience+"-edition2-from1-r"+target.sourceRevision+".pdf");assert.equal(pdf.bytes.subarray(0,5).toString(),"%PDF-");
   }
   const img=await download(student,{...q,format:"weekly"});assert.ok(img.name.startsWith("vahedchi-student-edition2-from1-r"+target.sourceRevision+"."));
   if(img.meta.type==="image/png")assert.ok(pngSize(img.bytes).width>=800);else{assert.equal(img.meta.type,"application/zip");const entries=storeParts(img.bytes);assert.ok([...entries.keys()].some(n=>n.startsWith("changes-part-")));for(const bytes of entries.values())assert.ok(pngSize(bytes).width>=800);}

  }
  // Hold a real PNG render after its first authorized snapshot. Another request
  // is refused while the slot is occupied. Revoke the grant before rendering
  // continues; the second exact authorization must refuse the attachment.
  let enteredResolve;const entered=new Promise(ok=>enteredResolve=ok),gate=new Promise(ok=>release=ok);
  interrupt=async()=>{enteredResolve();await gate;await revokeManager();};
  const race=post(page,student,{...stamp,format:"weekly"});
  let waitTimer;try{await Promise.race([entered,new Promise((_,no)=>waitTimer=setTimeout(()=>no(Error("Render race did not enter")),10000))]);}finally{clearTimeout(waitTimer);}
  const busy=await post(page,education,stamp);assert.equal(busy.status,503);assert.equal(busy.disposition,null);
  release();const revoked=await race;assert.equal(revoked.status,404);assert.equal(revoked.disposition,null);
  assert.equal((await post(page,"/research/v1/auth/logout",{})).status,200);
  assert.equal((await post(page,education,stamp)).status,401);await context.close();
  console.log("Actual HTTPS browser attachments: exact education/student XLSX cells and embedded marks, two PDF downloads, weekly PNG and seven mobile PNG ZIP entries, stale/scope/origin/logout refusal passed.");
 }finally{if(release)release();if(browser)await browser.close();if(renderer)await renderer.close();if(proxy){proxy.closeAllConnections();if(proxy.listening)await new Promise(ok=>proxy.close(ok));}}
};
