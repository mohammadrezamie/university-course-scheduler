"use strict";
// Isolated, offline browser renderer. Accepts only the student projection and fixed checked-in assets.
const fs=require("node:fs"),path=require("node:path"),{inflateSync}=require("node:zlib"),{studentModel}=require("./scoped-export-bridge");
const ASSETS=path.resolve(__dirname,"../assets"),MARKS=["aidarc","azad-university","science-research-branch","takin","takinpro","takintech"];
const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const data=(name,mime)=>"data:"+mime+";base64,"+fs.readFileSync(path.join(ASSETS,name)).toString("base64");
const fmt=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const credits=c=>[c.theoryCredits!=null?c.theoryCredits+" نظری":"",c.practicalCredits!=null?c.practicalCredits+" عملی":""].filter(Boolean).join(" / ");
// Per-export limits, in addition to the per-image limits. A dense result is
// all-or-nothing: never return a partially generated timetable or accumulate
// hundreds of large buffers. These are conservative synthetic rehearsal limits.
const MAX_BATCH_PIXELS=120_000_000,MAX_BATCH_BYTES=64*1024*1024,MAX_BATCH_FILES=64;
function batchBudget(){
 let pixels=0,bytes=0,files=0;
 const fail=()=>{throw Error("Student image batch exceeds safe limits; use complete XLSX/HTML");};
 return {
  before(width,height){const n=width*height;if(!Number.isSafeInteger(n)||width<1||height<1||files>=MAX_BATCH_FILES||pixels+n>MAX_BATCH_PIXELS)fail();},
  accept(width,height,length){this.before(width,height);if(!Number.isSafeInteger(length)||length<1||bytes+length>MAX_BATCH_BYTES)fail();pixels+=width*height;bytes+=length;files++;},
  summary(){return {pixels,bytes,files};}
 };
}
function card(c){return '<b class="time" dir="ltr">'+esc(c.start+" – "+c.end)+'</b><strong>'+esc(c.course)+'</strong><span>'+esc(c.instructor)+'</span><span>'+esc((c.group?"گروه "+c.group+(c.groupProvisional?" (پیشنهادی)":""):"شماره گروه نامشخص")+(credits(c)?" · "+credits(c):""))+'</span><span>'+esc(c.room)+'</span><span>'+esc(c.aliases.map(a=>[a.name,a.curriculum,a.entryFrom,a.entryThrough].filter(Boolean).join(" · ")).join(" / "))+'</span>'+(c.segments.length>1?'<span>بخش‌های تدریس: '+esc(c.segments.map(s=>s.join(" – ")).join(" / "))+'</span>':"");}
function shell(model,body,title,mobile=false){
 const mark=data("branding/vahedchi-icon.svg","image/svg+xml"),font=data("fonts/estedad/Estedad-variable.woff2","font/woff2");
 return '<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'"><style>@font-face{font-family:Estedad;src:url('+font+') format("woff2");font-weight:100 900}*{box-sizing:border-box}html,body{direction:ltr;margin:0}body{display:flex;justify-content:flex-start;align-items:flex-start;background:#F3F8FA;color:#0F1F5C;font-family:Estedad,Tahoma,sans-serif;font-size:15px;line-height:1.55}.paper{direction:rtl;flex:none;width:max-content;padding:20px;min-width:480px}header{display:flex;align-items:center;gap:14px;background:white;border-radius:12px;padding:14px 20px;margin-bottom:12px}header img{width:48px;height:48px}h1{font-size:23px;margin:0}header p{margin:2px 0;max-width:1000px;overflow-wrap:anywhere}.draft{color:#80520d;font-weight:700}.grid{display:flex;gap:4px;direction:rtl}.axis{width:76px;position:relative;flex:none;margin-top:44px}.axis span{position:absolute;right:4px;transform:translateY(-50%);direction:ltr;font-size:12px}.day{flex:none}.day h2{margin:0;height:44px;text-align:center;padding:8px;background:#A7E9E1;border-radius:7px;font-size:16px}.track{position:relative;background:white;border:1px solid #D0DFE2}.line{position:absolute;left:0;right:0;border-top:1px dashed #D0DFE2}.event{position:absolute;border:1px solid #D2AC6C;background:#FFF6E5;border-radius:7px;padding:6px;overflow:hidden;font-size:13px;overflow-wrap:anywhere;line-height:1.4}.event>*{display:block}.event strong{font-size:15px}.time{font-variant-numeric:tabular-nums}.detail{width:960px}.entry{margin:5px 0;padding:12px;background:white;border:1px solid #C8D8DA;border-radius:7px;display:grid;grid-template-columns:150px 1fr 1fr;gap:6px 12px;overflow-wrap:anywhere}.entry strong{font-size:17px}.entry .time{font-size:15px}.empty{padding:20px;background:white;border-radius:7px}footer{margin-top:14px;display:flex;align-items:center;justify-content:center;gap:20px;background:white;border-radius:10px;padding:12px}footer img{width:64px;height:48px;object-fit:contain}footer .product{width:48px;height:48px}footer .partner{filter:saturate(.38);opacity:.94}.paper.mobile{min-width:0;width:420px;padding:12px;font-size:16px}.paper.mobile .detail{width:100%;min-width:0}.paper.mobile .entry{grid-template-columns:minmax(0,1fr);gap:4px;padding:10px}.paper.mobile .entry>*{min-width:0;overflow-wrap:anywhere}.paper.mobile .entry strong{font-size:18px}.paper.mobile header{padding:12px;gap:10px}.paper.mobile header>div{min-width:0}.paper.mobile header img{flex:none;width:40px;height:40px}.paper.mobile h1{font-size:20px}.paper.mobile footer{flex-wrap:wrap;gap:8px;padding:12px}.paper.mobile footer img{width:44px;height:36px}.paper.mobile footer .product{width:40px;height:36px}</style></head><body><main class="paper'+(mobile?" mobile":"")+'"><header><img alt="واحدچی" src="'+mark+'"><div><h1>واحدچی | '+esc(title)+'</h1><p>'+esc(model.term)+'</p><p>'+esc(model.scope||"")+' <span class="draft">پیش‌نویس</span></p></div></header>'+body+'<footer><img class="product" alt="واحدچی" src="'+mark+'">'+MARKS.map(m=>'<img class="partner" alt="'+m+'" src="'+data("branding/"+m+".webp","image/webp")+'">').join("")+'</footer></main></body></html>';
}
function changesHtml(changes,notices=changes?.notices??[],part=""){
 if(!changes)return "";
 const names={added:"#166534",removed:"#991b1b",moved:"#92400e",changed:"#1e40af"};
 return '<section class="registration-changes" style="max-width:960px;min-width:0;margin:12px 0;padding:12px;background:white;border:1px solid #C8D8DA;overflow-wrap:anywhere;white-space:pre-wrap"><h2>تغییرات نسبت به نسخه '+esc(changes.baselineSeq)+esc(part)+'</h2><p>موارد حذف شده جزء برنامه فعال نیستند.</p>'+(notices.length?notices.map(n=>'<article class="registration-notice" style="border-top:1px solid #C8D8DA;padding:9px;color:'+names[n.type]+'">'+esc(n.text)+'</article>').join(""):'<p>بدون تغییر</p>')+'</section>';
}
function changePages(changes){
 if(!changes)return [];
 const seg=new Intl.Segmenter("fa",{granularity:"grapheme"}),chunks=[];
 for(const n of changes.notices){
  let part="",count=0;
  for(const {segment} of seg.segment(n.text)){if(count>=800){chunks.push({type:n.type,text:part});part="ادامه: ";count=0;}part+=segment;count++;}
  if(part)chunks.push({type:n.type,text:part});
 }
 const pages=[];for(let i=0;i<chunks.length;i+=6)pages.push(chunks.slice(i,i+6));
 return pages.length?pages:[[]];
}
function timeline(model,days,includeChanges=false){
 const min=Math.min(60,...days.flatMap(d=>d.classes.map(c=>c.duration))),scale=Math.max(1.6,112/min),height=Math.ceil((model.end-model.start)*scale),lane=240;
 const lines=[];for(let t=model.start;t<=model.end;t+=60)lines.push({t,y:(t-model.start)*scale});
 if(lines.at(-1)?.t!==model.end)lines.push({t:model.end,y:height});
 const axis='<div class="axis" style="height:'+height+'px">'+lines.map(t=>'<span style="top:'+t.y+'px">'+fmt(t.t)+'</span>').join("")+'</div>';
 const body=days.map(d=>{const width=Math.max(1,d.lanes)*lane;return '<section class="day" style="width:'+width+'px"><h2>'+esc(d.label)+'</h2><div class="track" style="height:'+height+'px">'+lines.map(t=>'<div class="line" style="top:'+t.y+'px"></div>').join("")+d.classes.map(c=>{const w=width/Math.max(1,c.clusterLanes||d.lanes);return '<article class="event" style="right:'+(c.lane*w+3)+'px;top:'+(c.offset*scale+2)+'px;width:'+(w-6)+'px;height:'+Math.max(1,c.duration*scale-4)+'px">'+card(c)+'</article>';}).join("")+'</div></section>';}).join("");
 return shell(model,'<div class="grid">'+axis+body+'</div>'+(includeChanges?changesHtml(model.registrationChanges):''),days.length===7?"برنامه هفتگی دروس":"برنامه "+days[0].label);
}
function detail(model,d,items,index,total,mobile=false){
 return shell(model,'<section class="detail"><h2>'+esc(d.label+" — فهرست کامل، بخش "+index+" از "+total)+'</h2><p>'+(mobile?"نمای روزانه برای مطالعه در گوشی؛ ساعت‌های مشترک نشان‌دهنده هم‌پوشانی هستند.":"نمای جایگزین برای برنامه متراکم؛ ساعت‌های مشترک نشان‌دهنده هم‌پوشانی هستند.")+'</p>'+(items.length?items.map(c=>'<article class="entry">'+card(c)+'</article>').join(""):'<p class="empty">کلاسی ثبت نشده است.</p>')+'</section>',"برنامه دروس",mobile);
}
function pngSize(b){if(b.length<24||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error("Invalid PNG");return {width:b.readUInt32BE(16),height:b.readUInt32BE(20)};}
// Validate actual screenshot pixels at interior points of every weekday header and
// the far edges of the white header/footer. Geometry alone missed a Chromium RTL
// wide-element capture bug. Decode only bounded 8-bit RGB/RGBA scanlines.
function verifyPixels(bytes,points){
 const {width,height}=pngSize(bytes);if(width*height>24_000_000)throw Error("PNG pixel bound");
 const chunks=[];let channels=0;
 for(let p=8;p+12<=bytes.length;){const n=bytes.readUInt32BE(p),type=bytes.toString("ascii",p+4,p+8);if(p+12+n>bytes.length)throw Error("Truncated PNG");
  if(type==="IHDR"){if(n!==13||bytes[p+16]!==8||bytes[p+20]!==0)throw Error("Unsupported PNG scanline");channels=bytes[p+17]===2?3:bytes[p+17]===6?4:0;}
  if(type==="IDAT")chunks.push(bytes.subarray(p+8,p+8+n));p+=n+12;if(type==="IEND")break;
 }
 if(!channels||!chunks.length)throw Error("Unsupported PNG color type");
 const stride=width*channels,raw=inflateSync(Buffer.concat(chunks),{maxOutputLength:(stride+1)*height});if(raw.length!==(stride+1)*height)throw Error("PNG scanline length");
 const wanted=new Map();for(const q of points){const x=Math.floor(q.x*2),y=Math.floor(q.y*2);if(x<0||y<0||x>=width||y>=height)throw Error("Screenshot point outside PNG");if(!wanted.has(y))wanted.set(y,[]);wanted.get(y).push({...q,x});}
 let prior=Buffer.alloc(stride),row=Buffer.alloc(stride);const last=Math.max(...wanted.keys());
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<=last;y++){
  const pos=y*(stride+1),filter=raw[pos];if(filter>4)throw Error("PNG filter");
  for(let i=0;i<stride;i++){const a=i>=channels?row[i-channels]:0,b=prior[i],c=i>=channels?prior[i-channels]:0;row[i]=(raw[pos+1+i]+(filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c)))&255;}
  for(const q of wanted.get(y)||[]){const i=q.x*channels;for(let k=0;k<3;k++)if(Math.abs(row[i+k]-q.rgb[k])>3)throw Error("Screenshot pixel mismatch: "+q.label);}
  [prior,row]=[row,prior];
 }
}
async function studentPng(browser,snapshot,{format="weekly",signal}={}){
 signal?.throwIfAborted();
 if(!["weekly","mobile"].includes(format))throw Error("Unsupported student image format");
 const model=studentModel(snapshot),budget=batchBudget(),context=await browser.newContext({deviceScaleFactor:2,viewport:{width:1440,height:900},javaScriptEnabled:true});
 const abort=()=>{void context.close().catch(()=>{});};signal?.addEventListener("abort",abort,{once:true});
 let page;try{
  signal?.throwIfAborted();page=await context.newPage();await page.route("**/*",route=>route.abort());
  async function shot(html,name,expectedEvents,expectedNotices=0){
   signal?.throwIfAborted();await page.setContent(html,{waitUntil:"load"});
   const metrics=await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));const p=document.querySelector(".paper"),b=p.getBoundingClientRect();return {w:Math.ceil(b.width),h:Math.ceil(b.height),marks:document.querySelectorAll("footer img").length,headerMark:document.querySelectorAll("header img").length===1&&document.querySelector("header img").getAttribute("alt")==="واحدچی"&&document.querySelector("header img").src===document.querySelector("footer .product")?.src,partners:[...document.querySelectorAll("footer .partner")].map(i=>({name:i.alt,filter:getComputedStyle(i).filter,valid:i.naturalWidth>0&&i.naturalHeight>0&&i.getBoundingClientRect().width>0&&i.getBoundingClientRect().height>0})),events:document.querySelectorAll(".event,.entry").length,notices:document.querySelectorAll(".registration-notice").length,font:document.fonts.check("15px Estedad"),overflow:[...document.querySelectorAll(".event,.entry")].some(e=>e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1)};});
   if(metrics.marks!==7||!metrics.headerMark||metrics.partners.length!==MARKS.length||metrics.partners.some((p,i)=>p.name!==MARKS[i]||!p.valid||p.filter!=="saturate(0.38)")||!metrics.font)throw Error("Required local brand assets unavailable");
   if(metrics.events!==expectedEvents||metrics.notices!==expectedNotices)throw Error("Student image event/notice count mismatch");
   if(metrics.overflow||metrics.w*2>12000||metrics.h*2>12000||metrics.w*metrics.h*4>24_000_000)return null;
   // Expand viewport to the entire intrinsic RTL paper, but anchor it physically
   // at x=0 using a left-to-right outer shell. Avoid element screenshots whose
   // crop rectangle can be wrong for wide RTL content.
   budget.before(metrics.w*2,metrics.h*2);
   await page.setViewportSize({width:metrics.w,height:metrics.h});
   const layout=await page.evaluate(()=>{
    const paper=document.querySelector(".paper"),b=paper.getBoundingClientRect();
    const nodes=[...document.querySelectorAll("header,footer,.day,.track,.event,.entry,.registration-changes,.registration-notice,footer img")];
    const inside=nodes.every(n=>{const r=n.getBoundingClientRect();return r.left>=b.left-.5&&r.right<=b.right+.5&&r.top>=b.top-.5&&r.bottom<=b.bottom+.5;});
    const points=[...document.querySelectorAll(".day h2")].map((e,i)=>{const r=e.getBoundingClientRect();return {x:r.left+12,y:r.top+8,rgb:[167,233,225],label:"weekday "+i};});
    for(const [i,e] of [...document.querySelectorAll(".event,.entry")].entries()){const r=e.getBoundingClientRect();points.push({x:r.left+3,y:r.top+Math.min(12,r.height/2),rgb:e.classList.contains("event")?[255,246,229]:[255,255,255],label:"class "+i});}
    for(const selector of ["header","footer"]){const r=document.querySelector(selector).getBoundingClientRect();for(const [x,side] of [[r.left+10,"left"],[r.right-10,"right"]])points.push({x,y:r.top+12,rgb:[255,255,255],label:selector+" "+side});}
    return {x:b.x,y:b.y,w:Math.ceil(b.width),h:Math.ceil(b.height),inside,points,scrollW:document.documentElement.scrollWidth,scrollH:document.documentElement.scrollHeight};
   });
   if(layout.x!==0||layout.y!==0||layout.w!==metrics.w||layout.h!==metrics.h||!layout.inside||layout.scrollW!==metrics.w||layout.scrollH!==metrics.h)throw Error("Full-paper capture geometry mismatch");
   const bytes=await page.screenshot({type:"png",fullPage:true,scale:"device",animations:"disabled",timeout:15000});
   const size=pngSize(bytes);if(size.width!==metrics.w*2||size.height!==metrics.h*2||size.width<800||bytes.length>25_000_000)throw Error("PNG size guard");
   verifyPixels(bytes,layout.points);
   budget.accept(size.width,size.height,bytes.length);
   return {name,bytes,...size};
  }
  const total=model.days.reduce((n,d)=>n+d.classes.length,0);
  if(format==="weekly"&&(!model.registrationChanges||model.registrationChanges.notices.length<=12)){const whole=await shot(timeline(model,model.days,true),"weekly.png",total,model.registrationChanges?.notices.length??0);if(whole)return {mode:"weekly",files:[whole]};}
  const files=[];
  for(const [i,d] of model.days.entries()){
   if(format==="weekly"){const single=await shot(timeline(model,[d]),"day-"+i+".png",d.classes.length);if(single){files.push(single);continue;}}
   const pageSize=format==="mobile"?8:20;
   const batches=[];for(let j=0;j<d.classes.length;j+=pageSize)batches.push(d.classes.slice(j,j+pageSize));if(!batches.length)batches.push([]);
   for(const [j,items] of batches.entries()){
    const result=await shot(detail(model,d,items,j+1,batches.length,format==="mobile"),(format==="mobile"?"mobile-":"")+"day-"+i+"-part-"+(j+1)+".png",items.length);if(!result)throw Error("Dense image layout exceeds safe bounds; use complete XLSX/HTML");files.push(result);
   }
  }
  const pages=changePages(model.registrationChanges);for(const [i,notices] of pages.entries()){const result=await shot(shell(model,changesHtml(model.registrationChanges,notices," · بخش "+(i+1)+" از "+pages.length),"تغییرات برنامه",format==="mobile"),"changes-part-"+(i+1)+".png",0,notices.length);if(!result)throw Error("Change image exceeds safe layout bounds");files.push(result);}
  return {mode:format==="mobile"?"mobile":"daily",files};
 }finally{signal?.removeEventListener("abort",abort);await context.close();}
}

/* Printable documents reuse the same validated scoped projections and local assets.
 * Keep the isolated browser, no network, one bounded export slot and caller abort. */
// Chromium margin boxes reserve the existing print margin without overlaying rows.
// Isolate the page/total pair from the document's RTL reading order.
const pageNumbers='@page{@bottom-center{content:counter(page) " / " counter(pages);direction:ltr;unicode-bidi:isolate;font:9pt Estedad;color:#0F1F5C}}';
function studentPrintHtml(model){
 const heading='<thead><tr>'+["ساعت","درس","استاد","گروه","واحد","محل / توضیحات"].map(t=>'<th scope="col">'+t+'</th>').join("")+'</tr></thead>';
 const body=model.days.map(d=>'<section class="print-day"><h2>'+esc(d.label)+'</h2><table>'+heading+'<tbody>'+
 (d.classes.length?d.classes.map(c=>'<tr class="print-class"><td dir="ltr">'+esc(c.start+" – "+c.end)+'</td><td><strong>'+esc(c.course)+'</strong></td><td>'+esc(c.instructor)+'</td><td>'+esc(c.group?(c.group+(c.groupProvisional?" (پیشنهادی)":"")):"نامشخص")+'</td><td>'+esc(credits(c))+'</td><td>'+esc([c.room||"محل نامشخص",...c.aliases.map(a=>[a.name,a.curriculum,a.entryFrom,a.entryThrough].filter(Boolean).join(" · ")),...(c.segments.length>1?["بخش‌ها: "+c.segments.map(s=>s.join(" – ")).join(" / ")]:[])].join(" | "))+'</td></tr>').join(""):'<tr><td colspan="6">کلاسی ثبت نشده است.</td></tr>')+'</tbody></table></section>').join("");
 const css='@page{size:A4 landscape;margin:10mm}html,body{display:block;width:auto;background:white}main.paper{width:100%;min-width:0;padding:0;max-width:none}header,footer{border:1px solid #D0DFE2;break-inside:avoid}header p{max-width:none}.print-day{margin:0 0 12px}.print-day h2{background:#A7E9E1;padding:5px 9px;margin:0;font-size:15px;break-after:avoid}.print-day table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:12px;line-height:1.55}.print-day th,.print-day td{border:1px solid #C8D8DA;padding:6px;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}.print-day th{background:#0F1F5C;color:white;text-align:right}.print-day th:nth-child(1){width:14%}.print-day th:nth-child(2){width:24%}.print-day th:nth-child(3){width:19%}.print-day th:nth-child(4),.print-day th:nth-child(5){width:10%}.print-day thead{display:table-header-group}.print-class{break-inside:avoid}.print-class:nth-child(even){background:#F3F8FA}footer{flex-wrap:wrap;gap:12px}footer .partner{width:76px;height:56px;opacity:1}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}';
 return shell(model,body+changesHtml(model.registrationChanges),"برنامه هفتگی دروس — نسخه چاپی").replace("</style>",css+pageNumbers+"</style>");
}
function educationPrintHtml(snapshot){
 const {educationModel}=require("./scoped-export-bridge"),{renderEducationReport}=require("./education-report");
 const fontData=data("fonts/estedad/Estedad-variable.woff2","font/woff2"),mark=data("branding/vahedchi-icon.svg","image/svg+xml");
 const model=educationModel(snapshot);
 return renderEducationReport(model,{fontData})
  .replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'">')
  .replace('<div class="brand">','<div class="brand"><img alt="واحدچی" style="width:28px;height:28px;vertical-align:middle;margin-left:8px" src="'+mark+'">')
  .replace('<div class="sign">',()=>changesHtml(model.registrationChanges)+'<div class="sign">')
  .replace('<div class="foot">','<div class="education-marks" aria-label="نشان‌های سازمانی"><img alt="واحدچی" src="'+mark+'">'+MARKS.map(m=>'<img class="partner" alt="'+m+'" src="'+data("branding/"+m+".webp","image/webp")+'">').join("")+'</div><div class="foot">')
  .replace("</style>",".education-marks{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:12px;padding:8px;break-inside:avoid}.education-marks img{width:48px;height:36px;object-fit:contain}.education-marks .partner{filter:saturate(.38);opacity:.94}@media print{tbody{break-inside:auto}tr{break-inside:avoid}colgroup col:nth-child(2){width:7.5%!important}colgroup col:nth-child(4){width:10.5%!important}colgroup col:nth-child(12){width:9%!important}.education-marks .partner{width:64px;height:48px;opacity:1}}"+pageNumbers+"</style>");
}
async function scopedPdf(browser,snapshot,{audience,signal}={}){
 signal?.throwIfAborted();
 if(!["student","education"].includes(audience))throw Error("Invalid PDF audience");
 const model=audience==="student"?studentModel(snapshot):null;
 const html=model?studentPrintHtml(model):educationPrintHtml(snapshot);
 if(Buffer.byteLength(html)>16*1024*1024)throw Error("PDF source exceeds size limit");
 const context=await browser.newContext({viewport:{width:1080,height:740},javaScriptEnabled:true});
 const abort=()=>{void context.close().catch(()=>{});};signal?.addEventListener("abort",abort,{once:true});
 try{
  signal?.throwIfAborted();const page=await context.newPage();await page.route("**/*",route=>route.abort());
  await page.setContent(html,{waitUntil:"load",timeout:15000});await page.emulateMedia({media:"print"});
  const metrics=await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));
   return {font:document.fonts.check("12px Estedad")&&[...document.fonts].some(f=>f.family==="Estedad"&&f.status==="loaded"),images:document.images.length,footerMarks:document.querySelectorAll("footer img,.education-marks img").length,headerMark:(document.querySelector("header img,.brand img")?.getAttribute("alt")==="واحدچی"&&document.querySelector("header img,.brand img")?.src===document.querySelector("footer .product,.education-marks img")?.src),partners:[...document.querySelectorAll("footer .partner,.education-marks .partner")].map(i=>({name:i.alt,filter:getComputedStyle(i).filter,valid:i.naturalWidth>0&&i.naturalHeight>0&&i.getBoundingClientRect().width>0&&i.getBoundingClientRect().height>0})),classes:document.querySelectorAll(".print-class").length,days:document.querySelectorAll(".print-day").length,overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1};
  });
  if(!metrics.font||metrics.overflow||metrics.images!==8||metrics.footerMarks!==7||!metrics.headerMark||metrics.partners.length!==MARKS.length||metrics.partners.some((p,i)=>p.name!==MARKS[i]||!p.valid||p.filter!=="saturate(0.38)")||model&&(metrics.days!==7||metrics.classes!==model.days.reduce((n,d)=>n+d.classes.length,0)))throw Error("PDF layout validation failed");
  signal?.throwIfAborted();const bytes=Buffer.from(await page.pdf({preferCSSPageSize:true,printBackground:true,timeout:20000}));
  signal?.throwIfAborted();if(bytes.length<100||bytes.length>32*1024*1024||bytes.subarray(0,5).toString()!=="%PDF-"||!bytes.subarray(-32).toString().includes("%%EOF"))throw Error("PDF size or signature invalid");
  return bytes;
 }finally{signal?.removeEventListener("abort",abort);await context.close();}
}
// Render only checked-in assets; no user-controlled HTML or network.
async function workbookMarks(browser,audience,signal){
 if(!["education","student"].includes(audience))throw Error("Invalid mark audience");
 signal?.throwIfAborted();const context=await browser.newContext({javaScriptEnabled:true});
 const abort=()=>{void context.close().catch(()=>{});};signal?.addEventListener("abort",abort,{once:true});
 try{
  signal?.throwIfAborted();const page=await context.newPage();await page.route("**/*",route=>route.abort());
  const urls=[data("branding/vahedchi-icon.svg","image/svg+xml"),...(audience==="student"?MARKS.map(m=>data("branding/"+m+".webp","image/webp")):[])];
  await page.setContent('<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:">'+urls.map(u=>'<img src="'+u+'">').join(""),{waitUntil:"load",timeout:10000});
  const encoded=await page.evaluate(async()=>Promise.all([...document.images].map(async(img,i)=>{
   await img.decode();if(!img.naturalWidth||!img.naturalHeight)throw Error("Brand image invalid");
   const canvas=document.createElement("canvas");canvas.width=i===0?132:180;canvas.height=i===0?132:120;
   const ctx=canvas.getContext("2d"),scale=Math.min(canvas.width/img.naturalWidth,canvas.height/img.naturalHeight);
   const w=img.naturalWidth*scale,h=img.naturalHeight*scale;if(i)ctx.filter="saturate(0.38)";ctx.drawImage(img,(canvas.width-w)/2,(canvas.height-h)/2,w,h);
   return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
  })));
  signal?.throwIfAborted();if(!Array.isArray(encoded)||encoded.length!==urls.length)throw Error("Brand image count");
  return encoded.map(v=>{if(typeof v!=="string"||v.length>700000||!/^[A-Za-z0-9+/=]+$/.test(v))throw Error("Brand PNG invalid");const b=Buffer.from(v,"base64"),size=pngSize(b);if(size.width<1||size.height<1||size.width>192||size.height>192||b.length>512000)throw Error("Brand PNG bounds");return b;});
 }finally{signal?.removeEventListener("abort",abort);await context.close();}
}
module.exports={studentPng,pngSize,verifyPixels,batchBudget,scopedPdf,studentPrintHtml,educationPrintHtml,workbookMarks};
