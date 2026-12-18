"use strict";
// Synthetic-only print acceptance. Run against the exact integrated candidate.
// No real snapshots, credentials or institutional reference documents are read.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process"),crypto=require("node:crypto");
const {scopedPdf,educationPrintHtml,studentPrintHtml}=require("../src/scoped-student-png.cjs");
const {educationModel,studentModel}=require("../src/scoped-export-bridge");
const playwright=require(path.resolve(__dirname,"../deploy/renderer-lock/node_modules/playwright"));
const marker=i=>"CSE"+String(i).padStart(3,"0");
const privateMarker="PRIVATENOTE";
const base={schema:"scoped-report-v1",space:"synthetic-space",term:"synthetic-term",termLabel:"Synthetic term",file:"synthetic-file",fileLabel:"Synthetic program",revision:12,termRevision:2,fileRevision:8,archived:false,publicationAllowed:false,demand:[]};
function fixture(audience){
 const education=audience==="education";
 return {...base,audience,header:{major:"مهندسی آزمایشی",degree:"کارشناسی",track:"آزمایشی",...(education?{programCode:"0017",headName:"Synthetic head"}:{})},
  offerings:Array.from({length:54},(_,i)=>{
   const p={file:base.file,course:"c"+i,name:marker(i)+" درس آزمایشی با عنوان فارسی برای بررسی خوانایی",theory100:150,practical100:50,cohortLabel:"1405",...(education?{kind:"main",seats:i===0?0:30}:{})};
   const x={id:"session"+i,day:i<50?0:i<52?2:6,startMinute:480+(i%5)*30,endMinute:600+(i%5)*30,instructor:"TCH"+String(i).padStart(3,"0")+" استاد آزمایشی",room:i===0?"":"ROOM"+String(i).padStart(3,"0"),courses:[{file:p.file,course:p.course}],coverageUnknown:false};
   return {id:"group"+i,groupNumber:String(i+1).padStart(3,"0"),participants:[p],sessions:[x],...(education?{physicalCapacity:30,components:[{id:"component"+i,activeDraftSessions:1}],details:{notes:i===0?privateMarker:"",examDate:"1405/01/01",examTime:"09:30"}}:{})};
  })};
}
function command(cmd,args){return execFileSync(cmd,args,{encoding:"utf8",timeout:30000,maxBuffer:16*1024*1024});}
function inspect(file,audience){
 const info=command("pdfinfo",[file]);
 const count=Number(info.match(/^Pages:\s+(\d+)$/m)?.[1]);
 assert.ok(Number.isInteger(count)&&count>=2&&count<=60,audience+" expected bounded multipage output");
 const fullInfo=command("pdfinfo",["-f","1","-l",String(count),file]);
 const dimensions=[...fullInfo.matchAll(/^Page\s+\d+\s+size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts/gm)];
 assert.equal(dimensions.length,count,"all pages must declare size");
 for(const [,w,h] of dimensions)assert.ok(Math.abs(+w-841.89)<4&&Math.abs(+h-595.28)<4,"expected A4 landscape");
 const text=command("pdftotext",["-layout",file,"-"]);
 // Poppler wraps RTL output with directional controls and may omit spaces.
 const pages=text.trimEnd().split("\f");
 assert.equal(pages.length,count,audience+" missing extracted page");
 for(const [index,page] of pages.entries()){
  const footer=page.trimEnd().split("\n").at(-1).replace(/[\s\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,"");
  assert.equal(footer,(index+1)+"/"+count,audience+" incorrect page number");
 }
 for(let i=0;i<54;i++)assert.ok(text.includes(marker(i)),audience+" missing course "+marker(i));
 for(let i=0;i<54;i++)assert.ok(text.includes("TCH"+String(i).padStart(3,"0")),audience+" missing instructor "+i);
 assert.equal(text.includes(privateMarker),audience==="education","audience-specific private marker");
 const boxes=command("pdftotext",["-bbox",file,"-"]);
 const seen=new Set();
 for(const page of boxes.matchAll(/<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g)){
  const [,width,height,body]=page;
  for(const word of body.matchAll(/<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">([^<]*)<\/word>/g)){
   const [,x0,y0,x1,y1,label]=word;
   if(!/^(?:CSE|TCH)\d{3}$/.test(label))continue;
   seen.add(label);
   assert.ok(+x0>=-0.5&&+y0>=-0.5&&+x1<=+width+0.5&&+y1<=+height+0.5,"marker outside page: "+label);
  }
 }
 for(let i=0;i<54;i++)for(const prefix of ["CSE","TCH"])assert.ok(seen.has(prefix+String(i).padStart(3,"0")),"missing marker geometry "+prefix+i);
 const fonts=command("pdffonts",[file]);
 fs.writeFileSync(file+".fonts.txt",fonts);
 const fontEvidence=command("python3",[path.join(__dirname,"check_dense_pdf_fonts.py"),file]).trim();
 assert.match(fontEvidence,/^[1-9]\d* embedded Estedad subset resources verified$/);
 console.log(audience+" "+fontEvidence);
 return {pages:count,markerBoxes:seen.size,fontEvidence,sha256:crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")};
}
// Check print-media layout at the actual A4 landscape content width, not
// only at a convenient desktop viewport. PDF text/geometry checks below
// remain independent and still exercise the complete generated document.
async function inspectPrintLayout(browser,education,student){
 const page=await browser.newPage({viewport:{width:1062,height:740}});
 try{
  await page.route("**/*",route=>route.abort());
  await page.emulateMedia({media:"print"});
  for(const [audience,html] of [["education",educationPrintHtml(education)],["student",studentPrintHtml(studentModel(student))]]){
   // A4 minus 16 mm education margins or 20 mm student margins.
   await page.setViewportSize({width:audience==="education"?1062:1046,height:740});
   await page.setContent(html,{waitUntil:"load"});
   const metrics=await page.evaluate(async()=>{
    await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()));
    const dates=[...document.querySelectorAll("td")].filter(cell=>cell.textContent==="1405/01/01");
    const singleLine=dates.every(cell=>{
     if(getComputedStyle(cell).whiteSpace!=="nowrap")return false;
     const range=document.createRange();range.selectNodeContents(cell);
     const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0),box=cell.getBoundingClientRect();
     return rects.length>0&&rects.every(r=>Math.abs(r.top-rects[0].top)<1&&r.left>=box.left-1&&r.right<=box.right+1);
    });
    const partners=[...document.querySelectorAll("footer .partner,.education-marks .partner")].map(img=>{
     const box=img.getBoundingClientRect();return {width:box.width,height:box.height,opacity:getComputedStyle(img).opacity,fit:getComputedStyle(img).objectFit,valid:img.naturalWidth>0&&img.naturalHeight>0};
    });
    return {dates:dates.length,singleLine,partners,overflow:document.documentElement.scrollWidth>innerWidth+1};
   });
   assert.equal(metrics.overflow,false,audience+" print layout overflow");
   if(audience==="education"){assert.equal(metrics.dates,54);assert.ok(metrics.singleLine,"ordinary exam date wraps or clips at A4 width");}
   assert.equal(metrics.partners.length,6);
   for(const mark of metrics.partners){assert.ok(mark.valid&&mark.fit==="contain"&&mark.opacity==="1");assert.ok(mark.width>=(audience==="education"?64:76)&&mark.height>=(audience==="education"?48:56),"print mark too small");}
  }
 }finally{await page.close();}
}
async function main(){
 assert.equal(process.versions.node,"26.15.0");
 const dir=process.argv[2];assert.ok(dir,"output directory required");
 fs.mkdirSync(dir,{recursive:true});
 const student=fixture("student"),education=fixture("education");
 const model=studentModel(student);
 assert.equal(model.days.length,7);assert.equal(model.days[0].classes.length,50);
 assert.ok(model.days[0].lanes>1);assert.equal(model.days[1].classes.length,0);
 assert.equal(model.days[0].classes.find(c=>c.id==="session0").room,"");
 assert.equal(educationModel(education).rows.length,54);
 const browser=await playwright.chromium.launch({headless:true,chromiumSandbox:true});
 try{
  const result={syntheticOnly:true,publicationAllowed:false,chromium:browser.version(),failures:[]};
  await inspectPrintLayout(browser,education,student);
  // Preserve evidence for both audiences even if the first fails. No partial
  // success is accepted as a green qualification.
  for(const [audience,snapshot] of [["education",education],["student",student]]){
   const file=path.join(dir,audience+".pdf");
   try{
    const bytes=await scopedPdf(browser,snapshot,{audience,signal:AbortSignal.timeout(60000)});
    fs.writeFileSync(file,bytes);result[audience]=inspect(file,audience);
   }catch(error){
    result.failures.push({audience,message:String(error.message).slice(0,500)});
    console.error(audience+" print qualification failed:",error);
   }
  }
  fs.writeFileSync(path.join(dir,"print-evidence.json"),JSON.stringify(result,null,2)+"\n");
  console.log(JSON.stringify(result));
  assert.equal(result.failures.length,0,"Both print audiences must pass");
  assert.ok(result.education&&result.student,"Missing complete print evidence");
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
