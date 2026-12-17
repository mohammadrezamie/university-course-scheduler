"use strict";
// Actual authenticated attachment replay through the separately started gateway.
// All records and credentials are synthetic and never returned as evidence.
const assert=require("node:assert/strict"),http=require("node:http"),path=require("node:path");
const crypto=require("node:crypto");
const origin="https://vahedchi.ir";
function post(port,route,body,cookie,requestOrigin=origin){
  const data=Buffer.from(JSON.stringify(body));
  return new Promise((resolve,reject)=>{
    const headers={host:"vahedchi.ir",origin:requestOrigin,"content-type":"application/json","content-length":data.length};
    if(cookie)headers.cookie=cookie;
    const req=http.request({hostname:"127.0.0.1",port,path:route,method:"POST",headers,signal:AbortSignal.timeout(70000)},res=>{
      const chunks=[];let size=0;
      res.on("data",chunk=>{size+=chunk.length;if(size>65*1024*1024)res.destroy(Error("Attachment bound"));else chunks.push(chunk);});
      res.on("error",reject);res.on("aborted",()=>reject(Error("Interrupted response")));
      res.on("end",()=>{if(!res.complete)return reject(Error("Incomplete response"));resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)});});
    });
    req.on("error",reject);req.end(data);
  });
}
function inspect(r,status,route){
  assert.equal(r.status,status,route+" status");
  assert.equal(r.headers["cache-control"],"no-store");
  if(status!==200)assert.equal(r.headers["content-disposition"],undefined);
  return r;
}
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function parts(bytes){
  const found=new Map();let i=0;
  while(i+30<=bytes.length&&bytes.readUInt32LE(i)===0x04034b50){
    assert.equal(bytes.readUInt16LE(i+8),0);
    const n=bytes.readUInt32LE(i+18),nl=bytes.readUInt16LE(i+26),el=bytes.readUInt16LE(i+28);
    const start=i+30+nl+el,name=bytes.toString("utf8",i+30,i+30+nl);
    assert.ok(start+n<=bytes.length&&!found.has(name));
    const b=bytes.subarray(start,start+n);assert.equal(crc32(b),bytes.readUInt32LE(i+14));found.set(name,b);i=start+n;
  }
  assert.ok(found.size>0&&i+4<=bytes.length);assert.equal(bytes.readUInt32LE(i),0x02014b50);return found;
}
module.exports=async function combinedReports({backend,gateway,candidate,secret,postRequest=post}){
  const bridge=require(path.join(candidate,"src/scoped-export-bridge.js"));
  const {pngSize}=require(path.join(candidate,"src/scoped-student-png.cjs"));
  const login=async(username,password)=>{
    const r=inspect(await postRequest(backend,"/research/v1/auth/login",{username,secret:password}),200,"login");
    const set=r.headers["set-cookie"][0];for(const flag of ["secure","httponly","samesite=strict","path=/"])assert.ok(set.toLowerCase().includes(flag));
    return set.split(";")[0];
  };
  const root=await login("root",secret);
  const call=async(route,body,cookie=root,status=200)=>{
    const r=inspect(await postRequest(backend,"/scoped/v1/"+route,body,cookie),status,route);
    return JSON.parse(r.bytes.toString("utf8"));
  };
  const space=await call("workspace/create",{name:"Synthetic combined workspace"});
  const term=await call("term/publish",{name:"Synthetic combined term"});
  const grant=await call("invite",{space:space.id,expectedRevision:space.revision,role:"manager",name:"Synthetic report manager"});
  const password="Synthetic combined fixture only "+crypto.randomBytes(16).toString("hex");
  await call("auth/accept-invitation",{username:grant.username,invitation:grant.invitation,password},null);
  const manager=await login(grant.username,password);
  const foreign=await call("workspace/create",{name:"Synthetic other workspace"});
  const other=await call("invite",{space:foreign.id,expectedRevision:foreign.revision,role:"manager",name:"Synthetic other manager"});
  const otherPassword="Synthetic foreign fixture only "+crypto.randomBytes(16).toString("hex");
  await call("auth/accept-invitation",{username:other.username,invitation:other.invitation,password:otherPassword},null);
  const outsider=await login(other.username,otherPassword);
  const file=await call("file/create",{space:space.id,term:term.id,expectedRevision:grant.revision,expectedTermRevision:1,name:"Synthetic program"});
  let rev=file.revision,fr=1;
  const stamp=()=>({space:space.id,term:term.id,file:file.file.id,expectedRevision:rev,expectedTermRevision:1,expectedFileRevision:fr});
  function advance(x){rev=x.revision;fr=x.fileRevision;return x;}
  const course=advance(await call("catalog/course/create",{stamp:stamp(),code:"001",name:"Synthetic mixed course",theory100:150,practical100:50})).course;
  const teacher=advance(await call("catalog/instructor/create",{stamp:stamp(),name:"Synthetic display teacher",appointment:"visiting",department:"Synthetic home",external:true,max100:null})).instructor;
  advance(await call("demand/save",{stamp:stamp(),course:course.id,expectedDemandRevision:0,requested:2}));
  const off=await call("offering/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,capacity:40,participants:[{file:file.file.id,course:course.id,expectedFileRevision:fr,kind:"main",seats:0,coverage:"pending",approvalRef:null,approver:null,programLabel:"Program A",cohortLabel:"1405"}]});rev=off.revision;fr++;
  const pins=()=>[{file:file.file.id,expectedFileRevision:fr}];
  const ctx=await call("teaching/context/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Context",files:pins(),rooms:[{name:"Room A",capacity:40}]});rev=ctx.revision;fr++;
  const session=await call("teaching/session/create",{space:space.id,term:term.id,context:ctx.context.id,expectedRevision:rev,expectedTermRevision:1,files:pins(),offering:off.offering.id,instructorFile:file.file.id,instructor:teacher.id,room:ctx.context.rooms[0].id,day:0,startMinute:480,endMinute:600});rev=session.revision;fr++;
  const meta=(kind,entity,fields)=>({stamp:stamp(),kind,entity,fields,expectedRecordRevision:0});
  advance(await call("report/details/save",meta("header",null,{major:"Engineering",degree:"Bachelor",track:"Systems",programCode:"001-A",headName:"Synthetic head"})));
  advance(await call("report/details/save",meta("offering",off.offering.id,{notes:"ADMIN_NOTES",examDate:"1405/01/01",examTime:"09:30",groupNumber:"007",equivalents:[]})));
  const e=await call("report/snapshot",{...stamp(),audience:"education"},manager);
  const st=await call("report/snapshot",{...stamp(),audience:"student"},manager);
  assert.ok(!JSON.stringify(st).includes("ADMIN_NOTES")&&!JSON.stringify(st).includes("001-A"));
  assert.equal(bridge.studentModel(st).days[0].classes[0].group,"007");
  const edu="/scoped/v1/download/education",student="/scoped/v1/download/student";
  const download=async(route,body,cookie=manager,status=200,o=origin)=>inspect(await postRequest(gateway,route,body,cookie,o),status,route);
  const x=await download(edu,stamp());
  assert.equal(x.headers["content-type"],"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  const {verifyBrandedWorkbook}=require("../research/laravel-rust-storage/tests/scoped-report-workbook.cjs");
  verifyBrandedWorkbook(x.bytes,bridge.educationFiles(e).xlsx(),1);
  assert.match(x.headers["content-disposition"],/\.xlsx"$/);
  const y=await download(student,{...stamp(),format:"xlsx"});
  assert.equal(y.headers["content-type"],x.headers["content-type"]);
  const studentParts=parts(y.bytes);verifyBrandedWorkbook(y.bytes,bridge.studentFiles(st).xlsx(),7);
  assert.ok(studentParts.has("xl/workbook.xml"));assert.ok(!studentParts.has("xl/worksheets/sheet1.xml"));const studentSheet=studentParts.get("xl/worksheets/sheet2.xml").toString();assert.match(studentSheet,/autoFilter ref="A5:M/);assert.match(studentSheet,/رشته \/ مقطع \/ گرایش: Engineering · Bachelor · Systems/);assert.match(studentSheet,/ySplit="5" topLeftCell="A6"/);
  for(const [name,bytes] of studentParts)if(name.endsWith(".xml"))assert.ok(!bytes.includes(Buffer.from("ADMIN_NOTES")));
  for(const [route,kind] of [[edu,"education"],[student,"student"]]){
   const pdf=await download(route,{...stamp(),format:"pdf"});
   assert.equal(pdf.headers["content-type"],"application/pdf");
   assert.equal(pdf.headers["content-disposition"],'attachment; filename="vahedchi-'+kind+'-r'+rev+'.pdf"');
   assert.equal(pdf.bytes.subarray(0,5).toString(),"%PDF-");
   assert.ok(pdf.bytes.subarray(-32).toString().includes("%%EOF"));
  }
  const weekly=await download(student,{...stamp(),format:"weekly"});
  assert.equal(weekly.headers["content-type"],"image/png");
  assert.ok(pngSize(weekly.bytes).width>=800);
  const mobile=await download(student,{...stamp(),format:"mobile"});
  assert.equal(mobile.headers["content-type"],"application/zip");
  const mobileParts=parts(mobile.bytes);assert.equal(mobileParts.size,7);
  for(const [name,bytes] of mobileParts){assert.match(name,/^mobile-day-[0-6]-part-1\.png$/);assert.equal(pngSize(bytes).width,840);}
  await download(edu,stamp(),null,401);
  await download(edu,{...stamp(),format:"pdf"},null,401);
  await download(student,{...stamp(),format:"pdf"},outsider,404);
  await download(edu,stamp(),outsider,404);
  await download(edu,{...stamp(),expectedRevision:rev-1},manager,409);
  await download(student,{...stamp(),format:"invalid"},manager,422);
  await download(edu,stamp(),manager,403,"https://wrong.invalid");
  await call("revoke",{space:space.id,expectedRevision:rev,target:grant.membership.actor});
  await download(edu,stamp(),manager,404);
  inspect(await postRequest(backend,"/research/v1/auth/logout",{},manager),200,"logout");
  await download(edu,stamp(),manager,401);
  return {educationXlsxExact:true,studentXlsx:true,weeklyPng:true,mobilePngEntries:7,educationPdf:true,studentPdf:true,denials:9,studentProjectionPrivate:true};
};
