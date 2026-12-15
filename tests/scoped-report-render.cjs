"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright"),bridge=require("../src/scoped-export-bridge"),{studentPng,pngSize,verifyPixels}=require("../src/scoped-student-png.cjs");
(async()=>{
 const {education,student,student2}=JSON.parse(fs.readFileSync(0,"utf8"));
 const out=process.env.VAHEDCHI_REPORT_ARTIFACTS||"/tmp/vch-scoped-report";fs.mkdirSync(out,{recursive:true});
 fs.writeFileSync(path.join(out,"education.xlsx"),bridge.educationFiles(education).xlsx());
 const browser=await chromium.launch({headless:true});
 try{
  for(const [name,s] of [["program-a",student],["program-b",student2]]){
   const result=await studentPng(browser,s);assert.equal(result.mode,"weekly");assert.equal(result.files.length,1);
   const p=result.files[0];assert.deepEqual(pngSize(p.bytes),{width:p.width,height:p.height});assert.ok(p.width>=1800&&p.height>=1000);
   assert.throws(()=>verifyPixels(p.bytes,[{x:1,y:1,rgb:[0,0,0],label:"intentional wrong sample"}]),/pixel mismatch/);
   fs.writeFileSync(path.join(out,name+".png"),p.bytes);
  }
  const dense=structuredClone(student);
  for(let i=0;i<11;i++){const o=structuredClone(student.offerings[0]);o.id+="dense"+i;o.sessions[0].id+="dense"+i;o.sessions[0].endMinute=o.sessions[0].startMinute+1;dense.offerings.push(o);}
  const daily=await studentPng(browser,dense);assert.equal(daily.mode,"daily");assert.ok(daily.files.length>=7);
  for(const p of daily.files)fs.writeFileSync(path.join(out,"dense-"+p.name),p.bytes);
  const page=await browser.newPage({viewport:{width:390,height:844}});
  // Actual phone and desktop channel-view image rendering, not institutional visual sign-off.
  for(const width of [390,1440]){await page.setViewportSize({width,height:900});await page.setContent('<img style="max-width:100%;height:auto" alt="Synthetic timetable" src="data:image/png;base64,'+fs.readFileSync(path.join(out,"program-a.png")).toString("base64")+'">');await page.locator("img").evaluate(i=>i.decode());assert.ok(await page.locator("img").evaluate(i=>i.getBoundingClientRect().width<=innerWidth));await page.screenshot({path:path.join(out,"channel-"+width+".png")});}await page.close();
 }finally{await browser.close();}
 console.log("Actual offline Chromium PNG, dense daily fallback, required assets and phone/desktop channel rendering passed.");
})().catch(e=>{console.error(e.message);process.exitCode=1;});
