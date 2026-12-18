"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright"),bridge=require("../src/scoped-export-bridge"),{studentPng,pngSize,verifyPixels,batchBudget,workbookMarks}=require("../src/scoped-student-png.cjs");
const {brandWorkbook,zipScopedParts}=require("../src/scoped-print-workbook"),{verifyBrandedWorkbook}=require("../research/laravel-rust-storage/tests/scoped-report-workbook.cjs");
(async()=>{
 const limit=batchBudget();for(let i=0;i<5;i++)limit.accept(6000,4000,1024);assert.deepEqual(limit.summary(),{pixels:120000000,bytes:5120,files:5});assert.throws(()=>limit.before(1,1),/safe limits/);
 const bytesLimit=batchBudget();bytesLimit.accept(1,1,64*1024*1024);assert.throws(()=>bytesLimit.accept(1,1,1),/safe limits/);assert.equal(bytesLimit.summary().files,1);
 const pageLimit=batchBudget();for(let i=0;i<64;i++)pageLimit.accept(1,1,1);assert.throws(()=>pageLimit.before(1,1),/safe limits/);
 const {education,student,student2}=JSON.parse(fs.readFileSync(0,"utf8"));
 const out=process.env.VAHEDCHI_REPORT_ARTIFACTS||"/tmp/vch-scoped-report";fs.mkdirSync(out,{recursive:true});
 fs.writeFileSync(path.join(out,"education.xlsx"),bridge.educationFiles(education).xlsx());
 const browser=await chromium.launch({headless:true});
 try{
  // Exercise actual embedded brand marks, not only the portable unbranded workbook.
  for(const [name,audience,s] of [["education-branded","education",education],["student-program-a","student",student],["student-program-b","student",student2]]){
   const files=audience==="education"?bridge.educationFiles(s):bridge.studentFiles(s);
   const marks=await workbookMarks(browser,audience);
   const bytes=zipScopedParts(brandWorkbook(files.workbookParts(),audience,marks));
   verifyBrandedWorkbook(bytes,files.xlsx(),audience==="student"?7:1);
   fs.writeFileSync(path.join(out,name+".xlsx"),bytes);
  }
  for(const [name,s] of [["program-a",student],["program-b",student2]]){
   const result=await studentPng(browser,s);assert.equal(result.mode,"weekly");assert.equal(result.files.length,1);
   const p=result.files[0];assert.deepEqual(pngSize(p.bytes),{width:p.width,height:p.height});assert.ok(p.width>=1800&&p.height>=1000);
   assert.throws(()=>verifyPixels(p.bytes,[{x:1,y:1,rgb:[0,0,0],label:"intentional wrong sample"}]),/pixel mismatch/);
   fs.writeFileSync(path.join(out,name+".png"),p.bytes);
  }
  // A real overlapping weekly render must keep both class cards visible.
  const overlap=structuredClone(student),other=structuredClone(student.offerings[0]);
  other.id+="overlap";other.groupNumber="008";other.sessions[0].id+="overlap";
  other.sessions[0].startMinute+=15;other.sessions[0].endMinute+=15;
  other.sessions[0].room="Room B";overlap.offerings.push(other);
  const ov=bridge.studentModel(overlap).days[0];assert.equal(ov.classes.length,2);assert.equal(ov.lanes,2);assert.notEqual(ov.classes[0].lane,ov.classes[1].lane);
  const overlapPng=await studentPng(browser,overlap);assert.equal(overlapPng.mode,"weekly");assert.equal(overlapPng.files.length,1);fs.writeFileSync(path.join(out,"overlap.png"),overlapPng.files[0].bytes);
  const dense=structuredClone(student);
  for(let i=0;i<11;i++){const o=structuredClone(student.offerings[0]);o.id+="dense"+i;o.sessions[0].id+="dense"+i;o.sessions[0].endMinute=o.sessions[0].startMinute+1;dense.offerings.push(o);}
  const daily=await studentPng(browser,dense);assert.equal(daily.mode,"daily");assert.ok(daily.files.length>=7);
  for(const p of daily.files)fs.writeFileSync(path.join(out,"dense-"+p.name),p.bytes);
  await assert.rejects(studentPng(browser,student,{format:"bogus"}),/Unsupported student image format/);
  const mobile=await studentPng(browser,overlap,{format:"mobile"});assert.equal(mobile.mode,"mobile");assert.equal(mobile.files.length,7);
  for(const [i,p] of mobile.files.entries()){assert.equal(p.name,"mobile-day-"+i+"-part-1.png");assert.equal(p.width,840);assert.deepEqual(pngSize(p.bytes),{width:p.width,height:p.height});fs.writeFileSync(path.join(out,p.name),p.bytes);}
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.setContent('<body style="margin:0"><img style="display:block;width:100%;height:auto" alt="Daily student schedule" src="data:image/png;base64,'+mobile.files[0].bytes.toString("base64")+'">');await page.locator("img").evaluate(i=>i.decode());assert.equal(await page.locator("img").evaluate(i=>i.getBoundingClientRect().width),390);await page.screenshot({path:path.join(out,"mobile-channel-390.png"),fullPage:true});
  // Actual phone and desktop channel-view image rendering, not institutional visual sign-off.
  for(const width of [390,1440]){await page.setViewportSize({width,height:900});await page.setContent('<img style="max-width:100%;height:auto" alt="Synthetic timetable" src="data:image/png;base64,'+fs.readFileSync(path.join(out,"program-a.png")).toString("base64")+'">');await page.locator("img").evaluate(i=>i.decode());assert.ok(await page.locator("img").evaluate(i=>i.getBoundingClientRect().width<=innerWidth));await page.screenshot({path:path.join(out,"channel-"+width+".png")});}await page.close();
 }finally{await browser.close();}
 console.log("Actual offline Chromium PNG, dense daily fallback, required assets and phone/desktop channel rendering passed.");
})().catch(e=>{console.error(e.message);process.exitCode=1;});
