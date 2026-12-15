"use strict";
// Isolated, offline browser renderer. Accepts only the student projection and fixed checked-in assets.
const fs=require("node:fs"),path=require("node:path"),{studentModel}=require("./scoped-export-bridge");
const ASSETS=path.resolve(__dirname,"../assets"),MARKS=["aidarc","azad-university","science-research-branch","takin","takinpro","takintech"];
const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const data=(name,mime)=>"data:"+mime+";base64,"+fs.readFileSync(path.join(ASSETS,name)).toString("base64");
const fmt=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const credits=c=>[c.theoryCredits!=null?c.theoryCredits+" نظری":"",c.practicalCredits!=null?c.practicalCredits+" عملی":""].filter(Boolean).join(" / ");
function card(c){return '<b class="time" dir="ltr">'+esc(c.start+" – "+c.end)+'</b><strong>'+esc(c.course)+'</strong><span>'+esc(c.instructor)+'</span><span>'+esc("گروه "+c.group+(c.groupProvisional?" (پیشنهادی)":"")+" · "+credits(c))+'</span><span>'+esc(c.room)+'</span><span>'+esc(c.aliases.map(a=>[a.name,a.curriculum,a.entryFrom,a.entryThrough].filter(Boolean).join(" · ")).join(" / "))+'</span>';}
function shell(model,body,title){
 const mark=data("branding/vahedchi-icon.svg","image/svg+xml"),font=data("fonts/estedad/Estedad-variable.woff2","font/woff2");
 return '<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'"><style>@font-face{font-family:Estedad;src:url('+font+') format("woff2");font-weight:100 900}*{box-sizing:border-box}body{margin:0;background:#F3F8FA;color:#0F1F5C;font-family:Estedad,Tahoma,sans-serif;font-size:15px;line-height:1.55}.paper{width:max-content;padding:20px;min-width:480px}header{display:flex;align-items:center;gap:14px;background:white;border-radius:12px;padding:14px 20px;margin-bottom:12px}header img{width:48px;height:48px}h1{font-size:23px;margin:0}header p{margin:2px 0;max-width:1000px;overflow-wrap:anywhere}.draft{color:#80520d;font-weight:700}.grid{display:flex;gap:4px;direction:rtl}.axis{width:76px;position:relative;flex:none;margin-top:44px}.axis span{position:absolute;right:4px;transform:translateY(-50%);direction:ltr;font-size:12px}.day{flex:none}.day h2{margin:0;height:44px;text-align:center;padding:8px;background:#A7E9E1;border-radius:7px;font-size:16px}.track{position:relative;background:white;border:1px solid #D0DFE2}.line{position:absolute;left:0;right:0;border-top:1px dashed #D0DFE2}.event{position:absolute;border:1px solid #D2AC6C;background:#FFF6E5;border-radius:7px;padding:6px;overflow:hidden;font-size:13px;overflow-wrap:anywhere;line-height:1.4}.event>*{display:block}.event strong{font-size:15px}.time{font-variant-numeric:tabular-nums}.detail{width:960px}.entry{margin:5px 0;padding:12px;background:white;border:1px solid #C8D8DA;border-radius:7px;display:grid;grid-template-columns:150px 1fr 1fr;gap:6px 12px;overflow-wrap:anywhere}.entry strong{font-size:17px}.entry .time{font-size:15px}.empty{padding:20px;background:white;border-radius:7px}footer{margin-top:14px;display:flex;align-items:center;justify-content:center;gap:20px;background:white;border-radius:10px;padding:12px}footer img{width:64px;height:48px;object-fit:contain}footer .product{width:48px;height:48px}</style></head><body><main class="paper"><header><img alt="واحدچی" src="'+mark+'"><div><h1>واحدچی | '+esc(title)+'</h1><p>'+esc(model.term)+'</p><p>'+esc(model.scope||"")+' <span class="draft">پیش‌نویس</span></p></div></header>'+body+'<footer><img class="product" alt="واحدچی" src="'+mark+'">'+MARKS.map(m=>'<img alt="'+m+'" src="'+data("branding/"+m+".webp","image/webp")+'">').join("")+'</footer></main></body></html>';
}
function timeline(model,days){
 const min=Math.min(60,...days.flatMap(d=>d.classes.map(c=>c.duration))),scale=Math.max(1.6,112/min),height=Math.ceil((model.end-model.start)*scale),lane=240;
 const lines=[];for(let t=model.start;t<=model.end;t+=60)lines.push({t,y:(t-model.start)*scale});
 if(lines.at(-1)?.t!==model.end)lines.push({t:model.end,y:height});
 const axis='<div class="axis" style="height:'+height+'px">'+lines.map(t=>'<span style="top:'+t.y+'px">'+fmt(t.t)+'</span>').join("")+'</div>';
 const body=days.map(d=>{const width=Math.max(1,d.lanes)*lane;return '<section class="day" style="width:'+width+'px"><h2>'+esc(d.label)+'</h2><div class="track" style="height:'+height+'px">'+lines.map(t=>'<div class="line" style="top:'+t.y+'px"></div>').join("")+d.classes.map(c=>{const w=width/Math.max(1,c.clusterLanes||d.lanes);return '<article class="event" style="right:'+(c.lane*w+3)+'px;top:'+(c.offset*scale+2)+'px;width:'+(w-6)+'px;height:'+Math.max(1,c.duration*scale-4)+'px">'+card(c)+'</article>';}).join("")+'</div></section>';}).join("");
 return shell(model,'<div class="grid">'+axis+body+'</div>',days.length===7?"برنامه هفتگی دروس":"برنامه "+days[0].label);
}
function detail(model,d,items,index,total){
 return shell(model,'<section class="detail"><h2>'+esc(d.label+" — فهرست کامل، بخش "+index+" از "+total)+'</h2><p>نمای جایگزین برای برنامه متراکم؛ ساعت‌های مشترک نشان‌دهنده هم‌پوشانی هستند.</p>'+(items.length?items.map(c=>'<article class="entry">'+card(c)+'</article>').join(""):'<p class="empty">کلاسی ثبت نشده است.</p>')+'</section>',"برنامه دروس");
}
function pngSize(b){if(b.length<24||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error("Invalid PNG");return {width:b.readUInt32BE(16),height:b.readUInt32BE(20)};}
async function studentPng(browser,snapshot){
 const model=studentModel(snapshot),context=await browser.newContext({deviceScaleFactor:2,viewport:{width:1440,height:900},javaScriptEnabled:true});
 let page;try{
  page=await context.newPage();await page.route("**/*",route=>route.abort());
  async function shot(html,name){
   await page.setContent(html,{waitUntil:"load"});
   const metrics=await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));const p=document.querySelector(".paper"),b=p.getBoundingClientRect();return {w:Math.ceil(b.width),h:Math.ceil(b.height),marks:document.querySelectorAll("footer img").length,font:document.fonts.check("15px Estedad"),overflow:[...document.querySelectorAll(".event,.entry")].some(e=>e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1)};});
   if(metrics.marks!==7||!metrics.font)throw Error("Required local brand assets unavailable");
   if(metrics.overflow||metrics.w*2>12000||metrics.h*2>12000||metrics.w*metrics.h*4>24_000_000)return null;
   const bytes=await page.locator(".paper").screenshot({type:"png",animations:"disabled",timeout:15000});
   const size=pngSize(bytes);if(size.width<800||bytes.length>25_000_000)throw Error("PNG size guard");
   return {name,bytes,...size};
  }
  const whole=await shot(timeline(model,model.days),"weekly.png");if(whole)return {mode:"weekly",files:[whole]};
  const files=[];
  for(const [i,d] of model.days.entries()){
   const single=await shot(timeline(model,[d]),"day-"+i+".png");if(single){files.push(single);continue;}
   const batches=[];for(let j=0;j<d.classes.length;j+=20)batches.push(d.classes.slice(j,j+20));if(!batches.length)batches.push([]);
   for(const [j,items] of batches.entries()){
    if(files.length>=150)throw Error("Dense image limit; use complete XLSX/HTML");
    const result=await shot(detail(model,d,items,j+1,batches.length),"day-"+i+"-part-"+(j+1)+".png");if(!result)throw Error("Dense image layout exceeds safe bounds; use complete XLSX/HTML");files.push(result);
   }
  }
  return {mode:"daily",files};
 }finally{await context.close();}
}
module.exports={studentPng,pngSize};
