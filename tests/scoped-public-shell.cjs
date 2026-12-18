"use strict";
// Real public HTML/CSS/JS with the production-candidate asset allowlist, no account or data store.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),{once}=require("node:events"),{chromium}=require("playwright");
const root=path.resolve(__dirname,".."),browserRoot=path.join(root,"research/laravel-rust-storage/browser");
const html=path.join(browserRoot,"index.html"),out=process.env.VAHEDCHI_PUBLIC_VISUALS;
const {renderScopedPage}=require("../src/scoped-export-http.cjs");
const files=new Map([["/",[html,"text/html; charset=utf-8"]],["/login",[html,"text/html; charset=utf-8"]],
 ...["client.js","ui.js","style.css"].map(name=>["/rehearsal/"+name,[path.join(browserRoot,name),name.endsWith(".css")?"text/css; charset=utf-8":"text/javascript; charset=utf-8"]]),
 ...["vahedchi-icon.svg","aidarc.webp","azad-university.webp","science-research-branch.webp","takin.webp","takinpro.webp","takintech.webp"].map(name=>["/assets/branding/"+name,[path.join(root,"assets/branding",name),name.endsWith(".svg")?"image/svg+xml":"image/webp"]]),
 ["/assets/fonts/estedad/Estedad-variable.woff2",[path.join(root,"assets/fonts/estedad/Estedad-variable.woff2"),"font/woff2"]]]);
const expectedMarks=["aidarc.webp","azad-university.webp","science-research-branch.webp","takin.webp","takinpro.webp","takintech.webp"];
async function main(){
 const requests=[],server=http.createServer((req,res)=>{requests.push([req.method,req.url]);const f=req.method==="GET"&&files.get(req.url);
  if(!f){res.writeHead(404,{"cache-control":"no-store"}).end();return;}
  res.writeHead(200,{"content-type":f[1],"cache-control":"no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});const bytes=fs.readFileSync(f[0]);res.end(req.url==="/"||req.url==="/login"?renderScopedPage(bytes.toString("utf8"),req.url):bytes);});
 let browser;
 try{
  server.listen(0,"127.0.0.1");await once(server,"listening");const origin="http://127.0.0.1:"+server.address().port;
  browser=await chromium.launch({headless:true});
  if(out)fs.mkdirSync(out,{recursive:true});
  // Verify initial HTML with scripts disabled, not merely the post-render DOM.
  for(const width of [390,1440]){
   const context=await browser.newContext({javaScriptEnabled:false,viewport:{width,height:900}});
   try{const page=await context.newPage();await page.goto(origin+"/login");
    assert.equal(await page.locator("#public-landing").isVisible(),false);assert.equal(await page.locator("#login-panel").isVisible(),true);
    assert.equal(await page.locator("#login-panel").getAttribute("inert"),"");assert.equal(await page.locator("#workspace").isVisible(),false);
    for(const id of ["signin","accept-invite"]){assert.equal(await page.locator("#"+id).getAttribute("method"),"post");assert.equal(await page.locator("#"+id).getAttribute("action"),"/login");}
   }finally{await context.close();}
  }
  for(const width of [320,390,768,1440]){
   const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce"}),errors=[],external=[];
   page.on("pageerror",error=>errors.push(String(error)));page.on("request",request=>{if(!request.url().startsWith(origin+"/"))external.push(request.url());});
   try{
    await page.goto(origin+"/");await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator("html").getAttribute("lang"),"fa");assert.equal(await page.locator("html").getAttribute("dir"),"rtl");
    assert.ok(await page.locator("#public-landing").isVisible());assert.equal(await page.locator("#login-panel").isVisible(),false);assert.equal(await page.locator("#signin input[name=secret]").isVisible(),false);assert.equal(await page.locator("#workspace").isVisible(),false);
    assert.equal(await page.locator("h1:visible").count(),1);assert.ok(await page.evaluate(()=>document.fonts.check("16px Estedad","واحدچی")&&[...document.fonts].some(f=>f.family==="Estedad"&&f.status==="loaded")));
    assert.equal(await page.locator("header .brand img").getAttribute("src"),"/assets/branding/vahedchi-icon.svg");
    assert.equal(await page.locator("footer .brand img").getAttribute("src"),"/assets/branding/vahedchi-icon.svg");
    assert.deepEqual(await page.locator("footer .partner-marks img").evaluateAll(es=>es.map(e=>e.getAttribute("src").split("/").at(-1))),expectedMarks);
    assert.ok(await page.locator("header img,footer img").evaluateAll(es=>es.every(e=>e.complete&&e.naturalWidth>0)));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"landing overflow "+width);
    assert.deepEqual(await page.locator("#public-nav a").evaluateAll(es=>es.map(e=>e.getAttribute("href"))),["/#features","/#workflow","/#about","/#privacy","/login"]);
    assert.ok(await page.locator("#public-nav a").evaluateAll(es=>es.every(e=>e.getBoundingClientRect().height>=44)));
    const readBrandLayout=()=>page.locator(".site-footer").evaluate(e=>{const rect=s=>e.querySelector(s).getBoundingClientRect(),brand=rect(".footer-brand .brand img"),partners=rect(".footer-partners"),copy=rect(".footer-copyright");return {primary:brand.height,partnerHeights:[...e.querySelectorAll(".partner-marks img")].map(x=>x.getBoundingClientRect().height),ordered:brand.bottom<=partners.top&&partners.bottom<=copy.top,owners:e.querySelector(".footer-copyright").textContent};});
    const brandLayout=await readBrandLayout();
    assert.ok(brandLayout.ordered&&brandLayout.partnerHeights.length===6&&brandLayout.partnerHeights.every(h=>h>0&&h<=30&&brandLayout.primary>=2*h),"Footer ownership hierarchy "+width);
    for(const owner of ["مرکز تحقیقات هوش مصنوعی و تحلیل داده‌ها","دانشگاه آزاد اسلامی واحد علوم و تحقیقات","شرکت تکین نوآوران آینده"])assert.ok(brandLayout.owners.includes(owner));
    const cta=page.locator("#hero-login");await page.locator("#main").focus();let reached=false;
    for(let i=0;i<30;i++){await page.keyboard.press("Tab");if(await cta.evaluate(e=>document.activeElement===e)){reached=true;break;}}
    assert.ok(reached,"landing CTA keyboard navigation "+width);assert.ok(await cta.evaluate(e=>e.matches(":focus-visible")));
    assert.ok(await cta.evaluate(e=>e.getBoundingClientRect().height>=44));
    await page.evaluate(()=>scrollTo(0,0));if(out){await page.screenshot({path:path.join(out,"landing-"+width+".png"),animations:"disabled",fullPage:true});await page.screenshot({path:path.join(out,"landing-viewport-"+width+".png"),animations:"disabled"});}
    await page.keyboard.press("Enter");await page.waitForURL(origin+"/login");await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator("#public-landing").isVisible(),false);assert.ok(await page.locator("#login-panel").isVisible());assert.ok(await page.locator("#signin").isVisible());assert.equal(await page.locator("h1:visible").count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"signin overflow "+width);
    assert.deepEqual(await readBrandLayout(),brandLayout,"Shared footer must preserve the identical hierarchy on sign-in");
    for(const id of ["features","workflow","about","privacy"])assert.equal(await page.locator("#"+id).count(),1);
    assert.equal(await page.locator("#signin input[name=secret]").inputValue(),"");assert.equal(await page.locator("#accept-panel").getAttribute("open"),null);
    await page.evaluate(()=>scrollTo(0,0));
    const submitLayout=await page.locator("#signin button").evaluate(e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,viewport:innerHeight};});
    assert.ok(submitLayout.top>=0&&submitLayout.bottom<=submitLayout.viewport&&submitLayout.height>=44,"Initial sign-in submit must fit the 900px qualification viewport "+width);
    const status=page.locator("#status"),initialStatus=await status.textContent();
    await status.evaluate(e=>{e.textContent="نام کاربری یا رمز عبور درست نیست. لطفاً دوباره تلاش کنید.";});
    const withStatus=await page.locator("#signin button").evaluate(e=>e.getBoundingClientRect().top);
    assert.ok(Math.abs(withStatus-submitLayout.top)<=1,"Reserved sign-in status must not shift submit "+width);
    await status.evaluate((e,value)=>{e.textContent=value;},initialStatus);
    if(out)await page.screenshot({path:path.join(out,"signin-"+width+".png"),animations:"disabled",fullPage:true});
    await page.locator("#accept-panel summary").click();assert.ok(await page.locator("#accept-invite").isVisible());
    assert.equal(await page.locator("#accept-invite input[name=invitation]").inputValue(),"");
    await page.locator(".login-intro a[href='/']").click();await page.waitForURL(origin+"/");
    assert.ok(await page.locator("#public-landing").isVisible());assert.equal(await page.locator("#signin").isVisible(),false);
    assert.deepEqual(errors,[],"uncaught browser errors");
    // Geometry-only regression on real public assets; no session/API calls or credentials.
    await page.goto(origin+"/login");await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator("#public-nav").isVisible(),false);
    const geometry=()=>page.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];};return {main:rect("#main"),status:rect("#status"),terms:rect("#terms"),files:rect("#files")};});
    const entry=await geometry();
    await page.evaluate(()=>{document.querySelector("#app-header").hidden=false;document.querySelector("#status").textContent="ورود موفق";document.querySelector("#welcome").hidden=true;document.querySelector("#workspace").hidden=false;document.querySelector("#workspace").dataset.role="member";});
    const signed=await geometry();assert.equal(entry.main[1],signed.main[1],"Header shift "+width);assert.equal(entry.status[3],signed.status[3],"Status slot shift "+width);
    await page.evaluate(()=>{for(const id of ["more-spaces","more-terms","previous-files","more-files"])document.getElementById(id).hidden=false;});
    const paged=await geometry();assert.deepEqual(paged.terms.slice(0,2),signed.terms.slice(0,2));assert.deepEqual(paged.files.slice(0,2),signed.files.slice(0,2));
    await page.evaluate(()=>{for(const id of ["more-spaces","more-terms","previous-files","more-files"])document.getElementById(id).hidden=true;});
    assert.equal(await page.locator("#more-files").isVisible(),false);assert.equal(await page.evaluate(()=>{document.querySelector("#spaces").focus();document.querySelector("#more-files").focus();return document.activeElement.id;}),"spaces");
    if(width>=851){
     assert.ok(await page.locator("footer").evaluate(e=>e.getBoundingClientRect().top>=innerHeight),"Footer must not occupy initial workspace viewport");
     for(const id of ["file-filter","file-page-note","new-file"])assert.equal(await page.locator("#"+id).isVisible(),false);
     assert.equal(await page.evaluate(()=>{document.querySelector("#spaces").focus();document.querySelector("#new-file input").focus();return document.activeElement.id;}),"spaces");
     await page.evaluate(()=>{let $=id=>document.getElementById(id);$("admin-panel").hidden=false;$("member-admin").hidden=false;$("admin-title").textContent="مدیریت نمایندگان";$("admin-scope").textContent="Synthetic workspace · 1";});
     const adminTop=()=>page.locator("#admin-panel").evaluate(e=>Math.round(e.getBoundingClientRect().top));const before=await adminTop();
     await page.evaluate(()=>{let $=id=>document.getElementById(id);for(const id of ["file-filter","file-page-note","new-file"])$(id).hidden=false;$("file-page-note").textContent="صفحه ۱ · ۳ پرونده این صفحه";});
     assert.equal(await adminTop(),before,"Term controls must not displace administration");
     await page.evaluate(()=>{let $=id=>document.getElementById(id);$("workspace").dataset.role="other";for(const id of ["file-filter","file-page-note","new-file","file-picker"])$(id).hidden=true;});
     assert.equal(await page.locator("#new-file").evaluate(e=>e.getBoundingClientRect().height),0,"Do not reserve unauthorized root controls");
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Scope controls overflow "+width);assert.deepEqual(external,[],"external asset requests");
    console.log("Public landing, sign-in, invitation disclosure, keyboard and reflow verified at "+width+"px.");
   }finally{await page.close();}
  }
  assert.ok(requests.every(([method,url])=>method==="GET"&&(files.has(url)||url==="/favicon.ico")),"Public route attempted data access");
 }finally{if(browser)await browser.close();server.closeAllConnections();server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
