"use strict";
// Local HTTPS gateway for synthetic functional UI only. Never serve on a public host.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),https=require("node:https"),{spawnSync}=require("node:child_process"),{once}=require("node:events"),{chromium}=require("playwright");
const {createScopedExportHandler,renderScopedPage}=require("../../../src/scoped-export-http.cjs"),{pngSize}=require("../../../src/scoped-student-png.cjs");
const {credits100,nullableInt,splitComponents,planDeltas,parseRuleWindows,shiftTemplate}=require("../browser/client");
const {educationFiles}=require("../../../src/scoped-export-bridge"),{workbookEntries,verifyEducationDownload}=require("./scoped-report-workbook.cjs");
module.exports=async function journey({temp,cli,start,stop,post,login,acceptFixture,getPort}){
 await require("./scoped-report-client.cjs")();
 await require("./scoped-rule-client.cjs")();
 assert.equal(credits100("۱٫۵۰"),150);assert.equal(credits100("۰.۵"),50);assert.equal(nullableInt("۰"),0);assert.equal(nullableInt(""),null);assert.throws(()=>credits100("1.234"));assert.throws(()=>nullableInt("-1"));
 const dir=path.join(temp,"scoped-browser"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);const root=await login("root",secret);
 const call=async(route,body,cookie=root,status=200)=>(await post("/scoped/v1/"+route,body,cookie,status)).value;
 const space=await call("workspace/create",{name:"Synthetic UI workspace"}),other=await call("workspace/create",{name:"Synthetic hidden workspace"}),term=await call("term/publish",{name:"Synthetic UI term"});
 const g=await call("invite",{space:space.id,expectedRevision:1,role:"manager",name:"Manager"}),password=await acceptFixture(g),mgr=await login(g.username,password);
 const rep=await call("invite",{space:space.id,expectedRevision:g.revision,role:"representative",name:"Representative"},mgr),repPassword=await acceptFixture(rep);
 const key=path.join(temp,"scoped-ui.key"),cert=path.join(temp,"scoped-ui.crt");
 assert.equal(spawnSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=example.invalid","-addext","subjectAltName=DNS:example.invalid","-keyout",key,"-out",cert],{stdio:"ignore",timeout:20000}).status,0);
 const assets=path.resolve(__dirname,"../../../assets"),browserRoot=path.resolve(__dirname,"../browser");
 const staticFiles=new Map([["/",[path.join(browserRoot,"index.html"),"text/html; charset=utf-8"]],["/login",[path.join(browserRoot,"index.html"),"text/html; charset=utf-8"]],...["client.js","ui.js","style.css"].map(n=>["/rehearsal/"+n,[path.join(browserRoot,n),n.endsWith(".js")?"text/javascript; charset=utf-8":"text/css; charset=utf-8"]]),...["vahedchi-icon.svg","aidarc.webp","azad-university.webp","science-research-branch.webp","takin.webp","takinpro.webp","takintech.webp"].map(n=>["/assets/branding/"+n,[path.join(assets,"branding",n),n.endsWith(".svg")?"image/svg+xml":"image/webp"]]),["/assets/fonts/estedad/Estedad-variable.woff2",[path.join(assets,"fonts/estedad/Estedad-variable.woff2"),"font/woff2"]]]);
 const typedDir=process.env.VAHEDCHI_TYPED_UI_DIR;if(typedDir){for(const [name,type] of [["typed-views.js","text/javascript; charset=utf-8"],["typed-views.css","text/css; charset=utf-8"]]){const file=path.join(typedDir,name);assert.ok(fs.statSync(file).isFile());staticFiles.set("/rehearsal/"+name,[file,type]);}}
 const routes=new Set(["/research/v1/auth/login","/research/v1/auth/logout",...["registration/read","registration/configure","registration/preview","registration/checkpoint","registration/finalize-preview","registration/finalize","registration/open-round","registration/history","registration/snapshot","registration/restore-time-preview","registration/restore-time","auth/accept-invitation","workspace/create","workspace/members/page","term/publish","term/archive","invite","revoke","account/page","account/read","account/change","grant-existing","workspace/page","term/page","files","file/read","file/create","catalog/page","catalog/course/create","catalog/instructor/create","catalog/detail","catalog/course/change","catalog/instructor/change","catalog/copy","demand/page","demand/save","evaluation/read","evaluation/save","report/snapshot","report/details/read","report/details/save","teaching/context/read","history","offering/page","offering/read","offering/create","offering/components","teaching/context/create","teaching/rules/read","teaching/commitments/read","teaching/commitments/save","teaching/choices/read","teaching/choices/save","teaching/rules/create","teaching/rules/change","teaching/policy/read","teaching/policy/compile","teaching/policy/save","teaching/sessions","teaching/session/create","teaching/session/edit","teaching/session/edit-preview","teaching/repair/preview","teaching/repair/apply","teaching/session/change","plan/preview","plan/apply","file/change","legacy/file/page","legacy/global/page","external/page","external/save","offering/review","offering/cancel","teaching/policy/revalidate","teaching/session/preview","plan/options"].map(r=>"/scoped/v1/"+r)]);
 const observations=[];let browser,renderer,handle;
 const response=(res,code,body,type="application/json")=>{res.writeHead(code,{"content-type":type,"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});res.end(body);};
 const upstream=(route,body,headers)=>new Promise((resolve,reject)=>{const h={host:"example.invalid",origin:"https://example.invalid",accept:"application/json","content-type":"application/json","content-length":Buffer.byteLength(body)};if(headers.cookie)h.cookie=headers.cookie;const req=http.request({hostname:"127.0.0.1",port:getPort(),path:route,method:"POST",headers:h,timeout:10000},r=>{let chunks=[],size=0;r.on("data",b=>{size+=b.length;if(size>8*1024*1024)r.destroy(Error("response bound"));else chunks.push(b);});r.on("error",reject);r.on("end",()=>resolve({status:r.statusCode,headers:r.headers,body:Buffer.concat(chunks)}));});req.on("error",reject);req.on("timeout",()=>req.destroy(Error("timeout")));req.end(body);});
 const proxy=https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)},async(req,res)=>{
  try{if(handle&&await handle(req,res))return;if(req.headers.host!=="example.invalid")return response(res,404,"{}");
   if(req.method==="GET"&&staticFiles.has(req.url)){const [file,type]=staticFiles.get(req.url);const bytes=fs.readFileSync(file);if(req.url==="/"||req.url==="/login")return response(res,200,renderScopedPage(bytes.toString("utf8"),req.url,!!typedDir),type);return response(res,200,bytes,type);}
   if(req.method!=="POST"||req.headers.origin!=="https://example.invalid"||req.headers["content-type"]!=="application/json")return response(res,403,"{}");
   if(!routes.has(req.url)){observations.push({path:req.url,status:404,blockedBy:"fixture-route-allowlist"});return response(res,404,"{}");}
   let parts=[],size=0;for await(const b of req){size+=b.length;if(size>64*1024)return response(res,413,"{}");parts.push(b);}const body=Buffer.concat(parts);
   const result=await upstream(req.url,body,req.headers);observations.push({path:req.url,status:result.status});if(result.status===200)assert.equal(result.headers["cache-control"],"no-store");const headers={"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"};if(result.headers["set-cookie"])headers["set-cookie"]=result.headers["set-cookie"];res.writeHead(result.status,headers);res.end(result.body);
  }catch{if(!res.headersSent)response(res,500,"{}");else res.destroy();}
 });
 try{
  renderer=await chromium.launch({headless:true});handle=createScopedExportHandler({backendPort:getPort(),browser:renderer,syntheticOnly:true});proxy.requestTimeout=15000;proxy.headersTimeout=10000;
  proxy.listen(0,"127.0.0.1");await once(proxy,"listening");browser=await chromium.launch({headless:true,args:["--no-proxy-server","--host-resolver-rules=MAP example.invalid 127.0.0.1:"+proxy.address().port]});
  const managerContext=await browser.newContext({ignoreHTTPSErrors:true,acceptDownloads:true}),repContext=await browser.newContext({ignoreHTTPSErrors:true,acceptDownloads:true});
  const a=await managerContext.newPage(),b=await repContext.newPage();const wait=async(page,txt)=>{try{await page.locator("#status").filter({hasText:txt}).waitFor();}catch(e){const state=await page.locator("#status").getAttribute("data-state").catch(()=>null);throw Error("Synthetic browser expected status "+txt+"; state="+state+"; recent HTTP route/status="+JSON.stringify(observations.slice(-8)),{cause:e});}};
  // Capture only synthetic, credential-free states; contrast checks use rendered sRGB colors.
  async function visualMatrix(page,stage,selector,action){
   const old=page.viewportSize(),out=process.env.VAHEDCHI_REPORT_ARTIFACTS;
   const expected=["aidarc.webp","azad-university.webp","science-research-branch.webp","takin.webp","takinpro.webp","takintech.webp"];
   try{
    await page.evaluate(()=>document.fonts.ready);assert.equal(await page.locator("html").getAttribute("lang"),"fa");assert.equal(await page.locator("html").getAttribute("dir"),"rtl");
    assert.ok(await page.evaluate(()=>document.fonts.check("16px Estedad","واحدچی")&&[...document.fonts].some(f=>f.family==="Estedad"&&f.status==="loaded")));
    assert.equal(await page.locator("header .brand img").getAttribute("src"),"/assets/branding/vahedchi-icon.svg");assert.equal(await page.locator("footer .brand img").getAttribute("src"),"/assets/branding/vahedchi-icon.svg");
    assert.deepEqual(await page.locator("footer .partner-marks img").evaluateAll(es=>es.map(e=>e.getAttribute("src").split("/").at(-1))),expected);
    assert.ok(await page.locator("header img,footer img").evaluateAll(es=>es.every(e=>e.complete&&e.naturalWidth>0)));
    for(const width of [320,390,768,1440]){
     await page.setViewportSize({width,height:900});await page.locator(selector).scrollIntoViewIfNeeded();
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),stage+" document overflow at "+width);
     assert.equal(await page.locator("#one-time-secret").isVisible(),false);assert.equal(await page.locator("#one-time-value").inputValue(),"");assert.equal(await page.locator("#signin input[name=secret]").inputValue(),"");
     const ctrl=page.locator(action);assert.ok(await ctrl.isVisible());assert.ok(await ctrl.isEnabled());
     // Reach the target with real sequential keyboard navigation. Programmatic focus after a
     // pointer click does not necessarily trigger Chromium's :focus-visible modality.
     await page.locator("#main").focus();let reached=false;
     for(let step=0;step<500;step++){await page.keyboard.press("Tab");if(await ctrl.evaluate(e=>document.activeElement===e)){reached=true;break;}}
     assert.ok(reached,stage+" keyboard target unreachable at "+width);
     assert.equal(await ctrl.evaluate(e=>e.matches(":focus-visible")),true,stage+" keyboard modality at "+width);
     const metrics=await ctrl.evaluate(e=>{const s=getComputedStyle(e),lum=v=>{const a=v.match(/\d+(?:\.\d+)?/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2];};const a=lum(s.color),b=lum(s.backgroundColor);return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),height:e.getBoundingClientRect().height,outline:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),outlineColor:s.outlineColor};});
     assert.ok(metrics.ratio>=4.5,stage+" contrast at "+width);assert.ok(metrics.height>=44,stage+" target height at "+width);assert.notEqual(metrics.outline,"none",stage+" focus outline missing at "+width);assert.ok(metrics.outlineWidth>=2,stage+" focus outline too thin at "+width);
     if(out){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:path.join(out,"workspace-"+stage+"-"+width+".png"),animations:"disabled"});if(stage==="landing"){await page.screenshot({path:path.join(out,"public-landing-full-"+width+".png"),fullPage:true,animations:"disabled"});}}
    }
   }finally{if(old)await page.setViewportSize(old);}
  }
  async function loginUI(page,user,pass){await page.goto("https://example.invalid/login");await page.locator("#signin input[name=username]").fill(user);await page.locator("#signin input[name=secret]").fill(pass);await page.locator("#signin button").click();await wait(page,"ورود موفق");assert.equal(await page.locator("#spaces").evaluate(e=>e===document.activeElement),true);assert.equal(await page.locator("#status").evaluate(e=>!!e.closest("[aria-busy=true]")),false);assert.equal(await page.locator("#spaces option").count(),2);assert.ok(!(await page.locator("#spaces").textContent()).includes(other.name));assert.equal(await page.locator("#signin input[name=secret]").inputValue(),"");}
  async function select(page,id){await page.locator("#spaces").selectOption(space.id);await page.locator("#terms option[value='"+term.id+"']").waitFor({state:"attached"});await page.locator("#terms").selectOption(term.id);if(id){await page.locator("#files option[value='"+id+"']").waitFor({state:"attached"});await page.locator("#files").selectOption(id);await page.locator("#details").waitFor();await wait(page,"انجام شد");}else await wait(page,"انجام شد");}
  const submit=async(page,form,values,msg)=>{for(const [name,value] of Object.entries(values)){const input=page.locator("#"+form+" [name="+name+"]");if(await input.evaluate(e=>e.tagName==="SELECT"))await input.selectOption(value);else await input.fill(value);}await page.locator("#"+form+" button:not([type=button])").click();await wait(page,msg);};
  // Root UI in a separate cookie context, never impersonating a manager; invitation secrets never captured.
  const rc=await browser.newContext({ignoreHTTPSErrors:true}),rp=await rc.newPage();
  try{
   await rp.goto("https://example.invalid/");assert.equal(await rp.locator("#signin").isVisible(),false);await visualMatrix(rp,"landing","#public-landing","#hero-login");await rp.locator("#hero-login").click();await rp.waitForURL("https://example.invalid/login");assert.equal(await rp.locator("#public-landing").isVisible(),false);await visualMatrix(rp,"signin","#login-panel","#signin button");await rp.locator("#signin [name=username]").fill("root");await rp.locator("#signin [name=secret]").fill(secret);await rp.locator("#signin button").click();await wait(rp,"ورود موفق");assert.equal(await rp.locator("#root-admin").isVisible(),true);assert.equal(await rp.locator("#file-choice").isVisible(),false);assert.equal(await rp.locator("#details").isVisible(),false);await visualMatrix(rp,"root","#root-admin","#create-workspace button");
  await rp.locator("#legacy-first").click();
  await wait(rp,"سوابق خوانده شد");
  assert.match(await rp.locator("#legacy-count").textContent(),/سابقه‌ای پیدا نشد/);
  await rp.locator("#legacy-clear").click();
  assert.equal(await rp.locator("#legacy-count").textContent(),"");
   await submit(rp,"create-workspace",{name:"Synthetic root UI workspace"},"فضا ایجاد شد");await rp.locator("#refresh").click();await wait(rp,"انجام شد");const newSpace=await rp.locator("#spaces option").filter({hasText:"Synthetic root UI workspace"}).getAttribute("value");assert.ok(newSpace);await rp.locator("#spaces").selectOption(newSpace);await wait(rp,"انجام شد");await rp.locator("#history").click();await wait(rp,"تاریخچه خوانده شد");assert.match(await rp.locator("#history-list").textContent(),/createWorkspace/);assert.match(await rp.locator("#history-list").textContent(),/مدیر سامانه/);if(typedDir)assert.equal(await rp.locator("#history-list").getAttribute("data-renderer"),"react");
   await submit(rp,"publish-term",{name:"Synthetic root UI term"},"نیمسال ایجاد شد");await rp.locator("#first-terms").click();await wait(rp,"انجام شد");const rootTerm=await rp.locator("#terms option").filter({hasText:"Synthetic root UI term"}).getAttribute("value");assert.ok(rootTerm);await rp.locator("#terms").selectOption(rootTerm);await wait(rp,"انجام شد");assert.equal(await rp.locator("#details").isVisible(),false);rp.once("dialog",d=>d.accept());await rp.locator("#archive-term").click();await wait(rp,"نیمسال بایگانی شد");
   await submit(rp,"invite-member",{name:"Synthetic delegated UI manager",role:"manager"},"دعوت ایجاد شد");const issued={username:await rp.locator("#one-time-user").inputValue(),invitation:await rp.locator("#one-time-value").inputValue()};assert.ok(issued.username&&issued.invitation);await rp.locator("#dismiss-secret").click();assert.equal(await rp.locator("#one-time-value").inputValue(),"");
   const ic=await browser.newContext({ignoreHTTPSErrors:true}),ip=await ic.newPage(),pw=require("node:crypto").randomBytes(24).toString("base64url");
   try{await ip.goto("https://example.invalid/login");await ip.locator("#accept-panel summary").click();await submit(ip,"accept-invite",{username:issued.username,invitation:issued.invitation,password:pw,confirm:pw},"حساب فعال شد");assert.equal(await ip.locator("#accept-invite [name=invitation]").inputValue(),"");await loginUI(ip,issued.username,pw);await ip.locator("#spaces").selectOption(newSpace);await wait(ip,"انجام شد");assert.equal(await ip.locator("#root-admin").isVisible(),false);assert.equal(await ip.locator("#member-admin").isVisible(),true);assert.equal(await ip.locator("#invite-member [name=role] option[value=manager]").isDisabled(),true);
    await submit(ip,"invite-member",{name:"Synthetic representative created by manager",role:"representative"},"دعوت ایجاد شد");await ip.locator("#dismiss-secret").click();await ip.locator("#members-first").click();await wait(ip,"اعضا خوانده شدند");const target=await ip.locator("#revoke-member option").filter({hasText:"Synthetic representative created by manager"}).getAttribute("value");assert.ok(target);await ip.locator("#revoke-member").selectOption(target);ip.once("dialog",d=>d.accept());await ip.locator("#member-revoke").click();await wait(ip,"عضویت لغو شد");await ip.locator("#logout").click();await wait(ip,"خروج انجام شد");
   }finally{await ic.close();}
   await rp.locator("#account-first").click();await wait(rp,"حساب‌ها خوانده شدند");if(typedDir)assert.equal(await rp.locator("#admin-accounts").getAttribute("data-renderer"),"react");const account=await rp.locator("#admin-account option").filter({hasText:issued.username}).getAttribute("value");assert.ok(account);await rp.locator("#admin-account").selectOption(account);await rp.locator("#account-read").click();await wait(rp,"حساب خوانده شد");rp.once("dialog",d=>d.accept());await rp.locator("#account-disable").click();await wait(rp,"حساب تغییر کرد");await rp.locator("#account-first").click();await wait(rp,"حساب‌ها خوانده شدند");await rp.locator("#admin-account").selectOption(account);await rp.locator("#account-read").click();await wait(rp,"حساب خوانده شد");assert.equal(await rp.locator("#account-enable").isEnabled(),true);rp.once("dialog",d=>d.accept());await rp.locator("#account-enable").click();await wait(rp,"حساب تغییر کرد");
   await rp.locator("#logout").click();await wait(rp,"خروج انجام شد");assert.equal(await rp.locator("#admin-panel").isVisible(),false);assert.equal(await rp.locator("#admin-accounts tr").count(),0);
  }finally{await rc.close();}

  await a.addInitScript(()=>{
   const metrics={lcpMs:null,largestShiftWindow:0,longTasks:0,maxTaskMs:0};
   let start=-Infinity,last=-Infinity,total=0;
   for(const type of ["largest-contentful-paint","layout-shift","longtask"]){
    new PerformanceObserver(list=>{
     for(const entry of list.getEntries()){
      if(type==="largest-contentful-paint")metrics.lcpMs=entry.startTime;
      if(type==="longtask"){metrics.longTasks++;metrics.maxTaskMs=Math.max(metrics.maxTaskMs,entry.duration);}
      if(type==="layout-shift"&&!entry.hadRecentInput){
       if(entry.startTime-last>=1000||entry.startTime-start>=5000){start=entry.startTime;total=0;}
       total+=entry.value;last=entry.startTime;
       metrics.largestShiftWindow=Math.max(metrics.largestShiftWindow,total);
      }
     }
    }).observe({type,buffered:true});
   }
   window.syntheticMetrics=metrics;
  });
  await loginUI(a,g.username,password);await select(a);
  await submit(a,"new-file",{name:"Synthetic UI file"},"پرونده ثبت شد");const id=await a.locator("#files").inputValue();assert.ok(id);
  await submit(a,"new-course",{code:"001",name:"Synthetic UI mixed course",theory:"۱٫۵",practical:"۰٫۵"},"درس ثبت شد");
  await submit(a,"new-teacher",{name:"Synthetic UI teacher",cap:"5"},"استاد ثبت شد");const course=await a.locator("#demand select[name=course] option").nth(1).getAttribute("value");assert.ok(course);
  await submit(a,"demand",{course,requested:"2"},"تقاضا ثبت شد");
  await visualMatrix(a,"manager","#overview","#new-course button");
  await loginUI(b,rep.username,repPassword);await select(b,id);assert.ok((await b.locator("#courses").textContent()).includes("Synthetic UI mixed course"));await visualMatrix(b,"representative","#overview","#demand button:not([type=button])");
  await submit(b,"demand",{course,requested:"۰"},"تقاضا ثبت شد");
  await submit(a,"demand",{course,requested:"4"},"اطلاعات تغییر کرده");assert.equal(await a.locator("#details").isVisible(),false);assert.equal(await a.locator("#courses tr").count(),0);assert.equal(await a.locator("#demand input[name=requested]").inputValue(),"");
  assert.ok(observations.some(x=>x.path==="/scoped/v1/demand/save"&&x.status===409));
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,id);assert.match(await a.locator("#courses tr").textContent(),/0/);
  const read=await call("file/read",{space:space.id,term:term.id,id},mgr),stamp={space:space.id,term:term.id,file:id,expectedRevision:read.revision,expectedTermRevision:read.termRevision,expectedFileRevision:read.file.revision};
  const teachers=await call("catalog/page",{stamp,kind:"instructor",limit:10,after:null},mgr);assert.equal(teachers.items.length,1);const demand=await call("demand/page",{stamp,limit:10,after:null},mgr);assert.equal(demand.items[0].requested,0);assert.equal(demand.items[0].demandRevision,2);
  await a.locator("#legacy-first").click();
  await wait(a,"سوابق خوانده شد");
  assert.match(await a.locator("#legacy-count").textContent(),/سابقه‌ای پیدا نشد/);
  await a.locator("#legacy-clear").click();
  assert.equal(await a.locator("#legacy-count").textContent(),"");
  // All remaining local operational writes go through the actual browser controls.
  const teacher=teachers.items[0].id;
  await submit(a,"demand",{course,requested:"2"},"تقاضا ثبت شد");
  await a.locator("#evaluation [name=instructor]").selectOption(teacher);await a.locator("#evaluation [name=course]").selectOption(course);await a.locator("#evaluation-read").click();await wait(a,"ارزیابی خوانده شد");
  await submit(a,"evaluation",{K01:"80",K02:"80",K03:"80",K04:"80",K05:"80",K06:"80"},"ارزیابی ثبت شد");
  await submit(a,"new-offering",{course,capacity:"20",seats:"20",program:"Synthetic program",cohort:"Synthetic cohort"},"گروه ثبت شد");
  const offering=await a.locator("#offering option").nth(1).getAttribute("value");assert.ok(offering);
  const pickOffering=async()=>{await a.locator("#offering").selectOption(offering);await wait(a,"گروه خوانده شد");};
  await pickOffering();await a.locator("#configure-component").click();await wait(a,"جزء ثبت شد");
  await submit(a,"new-context",{name:"Synthetic UI context",room:"Room A",capacity:"20",room2:"Room B",capacity2:"20"},"محیط ثبت شد");
  await a.locator("#teacher-rule [name=instructor]").selectOption(teacher);await a.locator("#rule-read").click();await wait(a,"شرایط خوانده شد");
  await submit(a,"teacher-rule",{course,day:"0",start:"08:00",end:"16:00",day2:"1",cap:"330"},"شرایط ثبت شد");
  await submit(a,"teaching-policy",{course,reference:"Synthetic explicit minutes",theory:"50",practical:"100",gap:"30",day:"0",start:"08:00",day2:"1",start2:"08:00",minimum:"60"},"الگو ثبت شد");
  await pickOffering();
  const component=await a.locator("#manual-session [name=component] option").nth(1).getAttribute("value"),room=await a.locator("#manual-session [name=room] option").nth(1).getAttribute("value");assert.ok(component&&room);
  await a.locator("#manual-session [name=component]").selectOption(component);
  await a.locator("#manual-options").click();await wait(a,"گزینه‌ها بررسی شدند");
  await a.locator("#manual-choice").selectOption("0");
  assert.equal(await a.locator("#manual-session [name=instructor]").inputValue(),teacher);
  await a.locator("#manual-preview").click();await wait(a,"بررسی انجام شد");
  await a.locator("#manual-feedback").filter({hasText:"تدریس 125"}).waitFor();
  await submit(a,"manual-session",{component,instructor:teacher,room,day:"0",start:"08:00",end:"10:35"},"جلسه ثبت شد");
  const sessionId=await a.locator("#edit-session [name=id] option").nth(1).getAttribute("value");assert.ok(sessionId);
  const pickSession=async(id=sessionId)=>{await a.locator("#edit-session [name=id]").selectOption(id);};
  await pickSession();await a.locator("#session-lock").click();await wait(a,"وضعیت جلسه ثبت شد");await pickSession();assert.equal(await a.locator("#session-edit").isDisabled(),true);
  await a.locator("#session-unlock").click();await wait(a,"وضعیت جلسه ثبت شد");await pickSession();
  // Finalize a populated edition, then explicitly open a same-round correction.
  const registrationStep=async(selector,message,accept=false)=>{
   if(accept)a.once("dialog",d=>d.accept());
   await a.locator("#"+selector).click();await wait(a,message);
  };
  await a.locator("#registration-panel > summary").click();
  await registrationStep("registration-read","نوبت‌ها و نسخه‌ها خوانده شدند");
  await a.locator("#registration-add").click();
  await registrationStep("registration-save","ترتیب نوبت‌ها ثبت شد");
  await registrationStep("registration-prepare","پیش‌نمایش نسخه داخلی آماده شد");
  await registrationStep("registration-confirm","نسخه داخلی ذخیره شد",true);
  await registrationStep("registration-finalize-preview","بررسی نهایی انجام شد");
  assert.equal(await a.locator("#registration-finalize").isEnabled(),true);
  await registrationStep("registration-finalize","نسخه داخلی نهایی شد",true);
  await registrationStep("registration-open-correction","نوبت فعال باز شد",true);
  // Actual weekly move: preview is read-only, drag/click selects only, explicit confirm writes once.
  await a.locator("#move-board summary").click();
  await a.locator("#move-load").click();await wait(a,"برنامه هفتگی خوانده شد");
  await a.locator("#move-search").fill("no matching synthetic course");
  assert.equal(await a.locator("#move-week [data-move-session]").count(),0);
  await a.locator("#move-search").fill("");
  await a.locator("#move-day-filter").selectOption("6");
  assert.equal(await a.locator("#move-week [data-move-session]").count(),0);
  await a.locator("#move-day-filter").selectOption("all");
  const moveCard=a.locator("#move-week [data-move-session]").filter({hasText:"Synthetic UI mixed course"});
  assert.equal(await moveCard.count(),1);
  const beforeMove=await call("file/read",{space:space.id,term:term.id,id},mgr);
  // Room repair is a read-only alternative at the original time; cancel it
  // so existing time-move and report revision assertions remain unchanged.
  await a.locator("#move-mode").selectOption("room");await moveCard.click();await wait(a,"مقصدهای مجاز بررسی شدند");
  const roomDestination=a.locator("#move-week [data-move-option]");assert.equal(await roomDestination.count(),1);
  assert.match(await roomDestination.textContent(),/اتاق:/);
  await roomDestination.click();assert.equal(await a.locator("#move-confirm").isDisabled(),false);
  await a.locator("#move-cancel").click();
  const afterRoomPreview=await call("file/read",{space:space.id,term:term.id,id},mgr);assert.equal(afterRoomPreview.revision,beforeMove.revision);
  await a.locator("#move-mode").selectOption("time");
  await moveCard.click();await wait(a,"مقصدهای مجاز بررسی شدند");
  const destination=a.locator("#move-week [data-move-option]");assert.equal(await destination.count(),1);
  assert.equal(await a.locator("#move-confirm").isDisabled(),true);
  await destination.click();assert.equal(await a.locator("#move-confirm").isDisabled(),false);
  await a.locator("#move-cancel").click();assert.equal(await a.locator("#move-confirm").isDisabled(),true);
  await moveCard.click();await wait(a,"مقصدهای مجاز بررسی شدند");
  await moveCard.dragTo(destination);assert.equal(await a.locator("#move-confirm").isDisabled(),false);
  const afterPreview=await call("file/read",{space:space.id,term:term.id,id},mgr);assert.equal(afterPreview.revision,beforeMove.revision);
  await a.locator("#move-confirm").click();await wait(a,"جلسه ویرایش شد");
  assert.equal(await a.locator("#move-confirm").isDisabled(),true);
  assert.match(await moveCard.locator("..").locator("h4").textContent(),/یکشنبه/);
  assert.ok(observations.some(x=>x.path==="/scoped/v1/teaching/session/edit-preview"&&x.status===200));
  await registrationStep("registration-read","نوبت‌ها و نسخه‌ها خوانده شدند");
  await a.locator("#registration-history-choice").selectOption("1");
  await a.locator("#registration-audience").selectOption("education");
  await registrationStep("registration-snapshot","نسخه تاریخی خوانده شد");
  await a.locator("#restore-session").selectOption(sessionId);
  assert.equal(await a.locator("#restore-apply").isDisabled(),true);
  const correctionRead=()=>call("file/read",{space:space.id,term:term.id,id},mgr);
  const priorCorrection=await correctionRead();
  await registrationStep("restore-preview","زمان قبلی بررسی شد");
  assert.match(await a.locator("#restore-summary").textContent(),/یکشنبه.*نسخه 1 شنبه/);
  a.once("dialog",d=>d.dismiss());await a.locator("#restore-apply").press("Enter");
  assert.equal((await correctionRead()).revision,priorCorrection.revision);
  await registrationStep("restore-apply","زمان جلسه در اصلاحیه ثبت شد",true);
  assert.equal((await correctionRead()).revision,priorCorrection.revision+1);
  assert.equal(await a.locator("#restore-apply").isVisible(),false);
  assert.equal(observations.filter(x=>x.path==="/scoped/v1/registration/restore-time"&&x.status===200).length,1);
  await a.locator("#registration-panel > summary").click();
  await a.locator("#move-load").click();await wait(a,"برنامه هفتگی خوانده شد");
  assert.match(await moveCard.locator("..").locator("h4").textContent(),/^شنبه/);
  // Return to the Sunday fixture through the ordinary validated editor.
  await moveCard.click();await wait(a,"مقصدهای مجاز بررسی شدند");
  await destination.click();await a.locator("#move-confirm").click();await wait(a,"جلسه ویرایش شد");
  // Multiple teaching sessions share one group's demand and one clone revision.
  assert.deepEqual(await a.evaluate(()=>{
   const pins=[{file:"f"}],targets=[{offering:"o",newGroups:12,autoDemand:true,fitRooms:true,files:["f"],componentIds:["c","d"]}];
   const rows=["c","d"].map((sourceComponent,part)=>({template:"o",newGroup:true,sourceComponent,assignment:{
    target:0,part,instructorFile:"f",slot:{day:part,startMinute:480,endMinute:540},sizing:{seats:26,roomCapacity:part?26:41}
   }}));
   const check=items=>globalThis.VahedchiScopedClient.planDeltas(pins,targets,items);
   const full=check(rows);
   let rejected=0;
   for(const items of [rows.slice(0,1),[rows[0],rows[0]]]){
    try{check(items);}catch{rejected++;}
   }
   return [full.groups.length,full.delta.get("f"),rejected];
  }),[1,3,2]);
  await pickOffering();await submit(a,"auto-plan",{newGroups:"1"},"پیشنهاد آماده است");const proposal=await a.locator("#proposals option").nth(1).getAttribute("value");assert.ok(proposal);await a.locator("#proposals").selectOption(proposal);assert.ok(await a.locator("#proposal-detail .proposal-rows li").count()>0);assert.equal(await a.locator("#proposal-technical-box").isVisible(),true);assert.match(await a.locator("#proposal-detail").textContent(),/اهداف بدون تخصیص: ۰/);assert.match(await a.locator("#plan-best-outcomes").textContent(),/همه اهداف/);assert.doesNotMatch(await a.locator("#proposal-detail").textContent(),/اهداف بدون تخصیص: نامشخص/);assert.match(await a.locator("#proposal-detail").textContent(),/کمترین میانگین درس: ۸۰/);assert.match(await a.locator("#proposal-detail").textContent(),/میانگین کل: ۸۰/);assert.match(await a.locator("#proposal-detail").textContent(),/فاصله میان درس‌ها: ۰/);if(typedDir)assert.equal(await a.locator("#proposal-detail").getAttribute("data-renderer"),"react");await a.locator("#apply-plan").click();await wait(a,"پیشنهاد ثبت شد");assert.equal(await a.locator("#proposal-detail .proposal-rows li").count(),0);assert.equal(await a.locator("#proposal-technical").textContent(),"");
  assert.equal(await a.locator("#sessions tr").count(),2);
  // A fulfilled demand cannot authorize a further clone; no-proposal review stays visible.
  await pickOffering();await submit(a,"auto-plan",{newGroups:"1"},"پیشنهاد آماده است");assert.equal(await a.locator("#proposals option").count(),1);assert.equal(await a.locator("#apply-plan").isDisabled(),true);assert.match(await a.locator("#plan-best-outcomes").textContent(),/پیشنهاد قابل ثبت وجود ندارد/);assert.match(await a.locator("#plan-best-outcomes").textContent(),/تقاضای باقیمانده ندارد/);assert.equal(await a.locator("#proposal-technical-box").isVisible(),true);assert.match(await a.locator("#proposal-technical").textContent(),/no-remaining-demand/);
  await a.locator("#auto-plan [name=newGroups]").fill("0");assert.equal(await a.locator("#plan-best-outcomes").isVisible(),false);assert.equal(await a.locator("#proposal-technical").textContent(),"");assert.equal(await a.locator("#sessions tr").count(),2);
  // Actual education metadata entry and student-safe separation, including explicit zero and leading zeros.
  await a.locator("#education-editor summary").click();
  const readMeta=async(kind,entity)=>{await a.locator("#report-detail [name=kind]").selectOption(kind);if(entity)await a.locator("#report-detail [name=entity]").selectOption(entity);await a.locator("#report-detail-read").click();await wait(a,"اطلاعات آموزش خوانده شد");};
  await readMeta("header");await submit(a,"report-detail",{major:"Synthetic major",degree:"Bachelor",track:"Synthetic track",programCode:"0017",headName:"Synthetic head"},"اطلاعات آموزش ثبت شد");
  await readMeta("offering",offering);
  const omitSeries=a.locator("#report-detail [name=registrationCodeSeriesBlank]");
  const omitInstruction=a.locator("#report-detail [name=registrationInstructionBlank]");
  const seriesField=a.locator("#report-detail [name=registrationCodeSeries]");
  assert.equal(await omitSeries.isChecked(),false);
  await seriesField.fill("00X");await omitSeries.check();
  assert.equal(await seriesField.isVisible(),false);
  await omitSeries.uncheck();assert.equal(await seriesField.inputValue(),"00X");
  await omitSeries.check();await omitInstruction.check();
  await submit(a,"report-detail",{notes:"Synthetic temporary"},"اطلاعات آموزش ثبت شد");
  await readMeta("offering",offering);
  assert.equal(await omitSeries.isChecked(),true);assert.equal(await omitInstruction.isChecked(),true);
  await omitInstruction.uncheck();
  await submit(a,"report-detail",{notes:"SYNTHETIC_OFFICE_ONLY",examDate:"1405/10/20",examTime:"09:30",groupNumber:"007"},"اطلاعات آموزش ثبت شد");
  await readMeta("session",sessionId);await submit(a,"report-detail",{givenName:"Synthetic given",familyName:"Synthetic family"},"اطلاعات آموزش ثبت شد");
  await readMeta("pending",course);await submit(a,"report-detail",{notes:"Synthetic pending",capacity:"0"},"اطلاعات آموزش ثبت شد");
  const latest=await call("file/read",{space:space.id,term:term.id,id},mgr),pin={space:space.id,term:term.id,file:id,expectedRevision:latest.revision,expectedTermRevision:latest.termRevision,expectedFileRevision:latest.file.revision};
  const official=await call("report/snapshot",{...pin,audience:"education"},mgr),studentSafe=await call("report/snapshot",{...pin,audience:"student"},mgr);
  const savedFields=official.offerings.find(x=>x.id===offering).details;
  assert.equal(savedFields.registrationCodeSeries,"");
  assert.equal(savedFields.registrationInstruction,null);
  assert.equal(official.header.programCode,"0017");assert.equal(official.header.headName,"Synthetic head");
  assert.ok(JSON.stringify(official).includes("SYNTHETIC_OFFICE_ONLY"));assert.ok(!JSON.stringify(studentSafe).includes("SYNTHETIC_OFFICE_ONLY"));assert.ok(!JSON.stringify(studentSafe).includes("Synthetic head"));
  const pendingMeta=(await call("report/details/read",{stamp:pin,kind:"pending",entity:course},mgr)).record;assert.equal(pendingMeta.fields.capacity,0);
  assert.equal(official.offerings.find(x=>x.id===offering).details.examTime,"09:30");assert.equal(official.offerings.find(x=>x.id===offering).sessions.find(x=>x.id===sessionId).details.familyName,"Synthetic family");
  const ctx=await call("teaching/context/read",{stamp:pin},mgr),at={space:space.id,term:term.id,context:ctx.context.id,expectedRevision:latest.revision,expectedTermRevision:latest.termRevision};
  const sessions=await call("teaching/sessions",{...at,limit:10,after:null},mgr);assert.equal(sessions.items.length,2);assert.equal(sessions.totalPhysicalOccupiedMinutes,310);
  const original=sessions.items.find(x=>x.id===sessionId),clone=sessions.items.find(x=>x.id!==sessionId);assert.equal(original.day,1);assert.equal(original.revision,6);assert.equal(clone.day,0);assert.ok(sessions.items.every(x=>x.policyTiming.teachingMinutes===125&&x.policyTiming.occupiedMinutes===155));
  const readback=await call("evaluation/read",{stamp:pin,instructor:teacher,course},mgr);assert.equal(readback.directScore,80);const progress=await call("demand/page",{stamp:pin,limit:10,after:null},mgr);assert.equal(progress.items[0].draftGroups,2);assert.equal(progress.items[0].remainingDraftGroups,0);
  await a.locator("#report").click();await wait(a,"گزارش پیش‌نویس دریافت شد");
  assert.equal(await a.locator("#agenda").isVisible(),true);assert.ok(await a.locator("#agenda-grid .agenda-break").count()>=2);assert.match(await a.locator("#agenda-list .agenda-timing").first().textContent(),/وقفه/);if(typedDir){assert.equal(await a.locator("#agenda-grid").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#agenda-list").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#overview-metrics").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#courses").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#teachers").getAttribute("data-renderer"),"react");}assert.equal(await a.locator("#agenda-grid .agenda-col").count(),7);assert.ok(await a.locator("#agenda-list li").count()>=7);await a.locator("#agenda-day").selectOption("0");assert.equal(await a.locator("#agenda-grid .agenda-col").count(),1);await a.locator("#agenda-day").selectOption("all");const instructorOptions=await a.locator("#agenda-instructor option").allTextContents();assert.ok(instructorOptions.length>1);await a.locator("#agenda-instructor").selectOption({index:1});assert.ok(await a.locator("#agenda-list li strong").count()>0);await a.locator("#agenda-instructor").selectOption("");await a.locator("#report-summary").filter({hasText:"2 جلسه"}).waitFor();
  // Responsive visual/keyboard evidence uses synthetic data only and retains all original routes.
  // A fresh mobile report starts with the complete list, without requiring horizontal scrolling.
  const beforeMobile=a.viewportSize();await a.setViewportSize({width:390,height:900});await a.locator("#report").click();await wait(a,"گزارش پیش‌نویس دریافت شد");
  assert.equal(await a.locator("#agenda-mode").inputValue(),"list");assert.equal(await a.locator("#agenda-timeline").isVisible(),false);assert.equal(await a.locator("#agenda-grid").locator(":scope > *").count(),0);assert.equal(await a.locator("#agenda-list").isVisible(),true);assert.match(await a.locator("#agenda-visible-count").textContent(),/نمایش ۲ از ۲ جلسه/);
  await a.locator("#agenda-day").selectOption("6");assert.match(await a.locator("#agenda-visible-count").textContent(),/نمایش ۰ از ۲ جلسه/);assert.match(await a.locator("#agenda-list").textContent(),/جلسه‌ای ثبت نشده/);await a.locator("#agenda-day").selectOption("all");
  assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));if(process.env.VAHEDCHI_REPORT_ARTIFACTS)await a.locator("#agenda").screenshot({path:path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"workspace-agenda-list-390.png")});
  await a.locator("#agenda-mode").selectOption("both");assert.equal(await a.locator("#agenda-timeline").isVisible(),true);assert.equal(await a.locator("#agenda-list").isVisible(),true);assert.equal(await a.locator("#agenda-grid .agenda-col").count(),7);if(beforeMobile)await a.setViewportSize(beforeMobile);
  // Measure actual UI filtering in the isolated service/Chromium journey, not a production SLA.
  const measurementViewport=a.viewportSize(),summaryStats=values=>{assert.ok(values.length>0&&values.every(x=>Number.isFinite(x)&&x>=0));const s=[...values].sort((a,b)=>a-b),at=p=>Number(s[Math.ceil(p*s.length)-1].toFixed(2));return {samples:s.length,p50Ms:at(.5),p95Ms:at(.95),p99Ms:at(.99),maxMs:at(1)};};
  await a.setViewportSize({width:390,height:900});
  const filterProfiles=[];
  for(const mode of ["list","both"]){
   await a.locator("#agenda-mode").selectOption(mode);const before=observations.length;
   const samples=await a.evaluate(async(mode)=>{const select=document.getElementById("agenda-day"),grid=document.getElementById("agenda-grid"),list=document.getElementById("agenda-list");const values=[];for(let i=0;i<20;i++){const value=i%2===0?"6":"all",start=performance.now();select.value=value;select.dispatchEvent(new Event("change",{bubbles:true}));await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));if(!list.querySelector("li")||(mode==="list"&&grid.childElementCount!==0)||(mode==="both"&&grid.querySelectorAll(".agenda-col").length!==(value==="all"?7:1)))throw Error("Agenda filter projection mismatch");values.push(performance.now()-start);}return values;},mode);
   assert.equal(observations.length,before,"Local agenda filtering unexpectedly requested network data");
   filterProfiles.push({mode,viewportWidth:390,routeCalls:observations.length-before,gridMounted:await a.locator("#agenda-grid .agenda-col").count(),...summaryStats(samples)});
  }
  const reportSamples=[];for(let i=0;i<5;i++){const before=observations.length,start=performance.now();const [response]=await Promise.all([a.waitForResponse(r=>r.url().endsWith("/scoped/v1/report/snapshot")&&r.request().method()==="POST"),a.locator("#report").click()]);assert.equal(response.status(),200);await wait(a,"گزارش پیش‌نویس دریافت شد");await a.locator("#report").waitFor({state:"visible"});await a.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));assert.equal(await a.locator("#agenda-mode").inputValue(),"list");assert.equal(await a.locator("#agenda-grid .agenda-col").count(),0);assert.equal(observations.length-before,1,"Student preview must use exactly one scoped request");reportSamples.push(performance.now()-start);}
  // Separate fixed-viewport lab documents: never mix resize samples with CLS.
  // Event Timing records trusted interactions, not synthetic dispatch or network waits.
  const fixedViewportProfiles=[];
  for(const width of [390,1440]){
   const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width,height:900}});
   try{
    const page=await context.newPage();
    await page.addInitScript(()=>{
     const entries={lcp:[],shifts:[],events:[]},observers=[],stages=[[0,"initial-document"]];
     const safeRegions=["status","welcome","login-panel","workspace","file-choice","file-filter","admin-panel","details","overview","overview-metrics","agenda","agenda-grid","agenda-list","report-summary","main"];
     const supported=PerformanceObserver.supportedEntryTypes;
     for(const [type,key] of [["largest-contentful-paint","lcp"],["layout-shift","shifts"],["event","events"]]){
      if(!supported.includes(type))continue;
      const collect=list=>{for(const e of list){
       if(key==="lcp")entries.lcp.push(e.startTime);
       if(key==="shifts"&&!e.hadRecentInput){
        const regions=[...new Set((e.sources||[]).slice(0,5).map(source=>{
         const node=source.node,element=node?.nodeType===1?node:node?.parentElement;
         return element?.closest?.(safeRegions.map(id=>"#"+id).join(","))?.id||(element?.closest?.("footer")?"site-footer":"other");
        }))];
        entries.shifts.push([e.startTime,e.value,regions]);
       }
       if(key==="events"&&e.interactionId>0)entries.events.push([e.interactionId,e.duration]);
      }};
      const observer=new PerformanceObserver(list=>collect(list.getEntries()));
      observer.observe({type,buffered:true,...(type==="event"?{durationThreshold:16}:{})});
      observers.push([observer,collect]);
     }
     let resized=false;addEventListener("resize",()=>{resized=true;});
     window.markFixedLabStage=stage=>{if(["scope-selection","report-preview","filter-interactions","report-repeat"].includes(stage))stages.push([performance.now(),stage]);};
     window.readFixedLab=()=>{
      for(const [observer,collect] of observers)collect(observer.takeRecords());
      let first=-Infinity,last=-Infinity,total=0,cls=0;
      for(const [time,value] of [...entries.shifts].sort((a,b)=>a[0]-b[0])){
       if(time-last>=1000||time-first>=5000){first=time;total=0;}
       total+=value;last=time;cls=Math.max(cls,total);
      }
      const interactions=new Map();
      for(const [id,duration] of entries.events)interactions.set(id,Math.max(interactions.get(id)||0,duration));
      const count=performance.interactionCount;
      // The maximum observed duration (or threshold for sub-threshold events) is
      // a conservative lab upper estimate, not the field INP percentile.
      const supportedTiming=supported.includes("event")&&Number.isInteger(count)&&count>0;
      const maxInteractionMs=supportedTiming?Math.max(16,...interactions.values()):null;
      return {viewportWidth:innerWidth,viewportHeight:innerHeight,resized,
       lcpMs:entries.lcp.at(-1)??null,cls:supported.includes("layout-shift")?cls:null,
       shiftEntries:entries.shifts.length,
       largestShifts:[...entries.shifts].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([time,value,regions])=>({
        timeMs:Math.round(time),value,regions,stage:stages.filter(([start])=>start<=time).at(-1)?.[1]||"initial-document"
       })),
       interactionCount:supportedTiming?count:null,
       observedInteractions:interactions.size,maxInteractionMs,
       eventDurationThresholdMs:16};
     };
    });
    await page.goto("https://example.invalid/");
    await page.evaluate(()=>document.fonts.ready);
    await page.locator("#hero-login").waitFor();
    await page.waitForTimeout(1000);
    const landing=await page.evaluate(()=>window.readFixedLab());
    await loginUI(page,g.username,password);
    await page.evaluate(()=>window.markFixedLabStage("scope-selection"));
    await select(page,id);
    await page.evaluate(()=>window.markFixedLabStage("report-preview"));
    await page.locator("#report").click();await wait(page,"گزارش پیش‌نویس دریافت شد");
    await page.evaluate(()=>window.markFixedLabStage("filter-interactions"));
    const day=page.locator("#agenda-day");
    await day.focus();
    for(let i=0;i<6;i++){
     await page.keyboard.press(i%2?"Home":"End");
     await page.keyboard.press("Enter");
     await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    }
    await day.selectOption("all");
    await page.evaluate(()=>window.markFixedLabStage("report-repeat"));
    await page.locator("#report").click();await wait(page,"گزارش پیش‌نویس دریافت شد");
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(1000);
    const workspace=await page.evaluate(()=>window.readFixedLab());
    for(const sample of [landing,workspace]){
     assert.equal(sample.viewportWidth,width);assert.equal(sample.viewportHeight,900);
     assert.equal(sample.resized,false,"Fixed-viewport evidence invalidated by resize");
     assert.ok(Number.isFinite(sample.lcpMs)&&sample.lcpMs>0);
     assert.ok(Number.isFinite(sample.cls)&&sample.cls>=0);
    }
    assert.ok(Number.isInteger(workspace.interactionCount)&&workspace.interactionCount>0);
    assert.ok(Number.isFinite(workspace.maxInteractionMs));
    const targets={landingLcp:landing.lcpMs<=2500,landingCls:landing.cls<=.1,
     workspaceLcp:workspace.lcpMs<=2500,workspaceCls:workspace.cls<=.1,
     interactionUpperEstimate:workspace.maxInteractionMs<=200};
    fixedViewportProfiles.push({width,landing,workspace,targets,targetsMet:Object.values(targets).every(Boolean)});
    // Closing this separate browser context does not invalidate the original manager session.
   }finally{await context.close();}
  }
  const journey=await a.evaluate(()=>window.syntheticMetrics);
  assert.ok(journey.lcpMs>0&&journey.largestShiftWindow>=0&&journey.maxTaskMs>=0);
  const profile={fixedViewportProfiles,fixedViewportBoundary:"Two separate fixed-viewport lab documents per width; landing and login-to-manager journey; max Event Timing duration is a conservative lab estimate, not field INP; target misses remain explicit and block UX acceptance",journey,journeyScope:"Manager navigation through report preview including viewport changes, lab observations only",syntheticOnly:true,renderer:typedDir?"typed":"native",browser:browser.version(),fixtureSessions:2,measurementBoundary:"390px local synthetic HTTPS; filter change dispatch through two animation frames, report Playwright click through response/render and two animation frames; not INP or production capacity",filters:filterProfiles,reportPreview:{routeCallsPerSample:1,...summaryStats(reportSamples)}};
  console.log("Scoped browser performance "+JSON.stringify(profile));if(process.env.VAHEDCHI_REPORT_ARTIFACTS){fs.mkdirSync(process.env.VAHEDCHI_REPORT_ARTIFACTS,{recursive:true});fs.writeFileSync(path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"workspace-performance-"+profile.renderer+".json"),JSON.stringify(profile,null,2)+"\n");}
  await a.locator("#agenda-mode").selectOption("both");if(measurementViewport)await a.setViewportSize(measurementViewport);
  const oldViewport=a.viewportSize();for(const width of [320,390,768,1440]){await a.setViewportSize({width,height:900});await a.locator("#overview").scrollIntoViewIfNeeded();assert.equal(await a.locator("footer img").count(),7);assert.ok(await a.locator("footer").evaluate(e=>{const b=e.querySelector(".footer-brand .brand img").getBoundingClientRect(),p=e.querySelector(".footer-partners").getBoundingClientRect(),c=e.querySelector(".footer-copyright").getBoundingClientRect();return b.bottom<=p.top&&p.bottom<=c.top&&[...e.querySelectorAll(".partner-marks img")].every(x=>x.getBoundingClientRect().height<=30&&b.height>=2*x.getBoundingClientRect().height);}));assert.equal(await a.locator("#overview-metrics > div").count(),4);assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Unexpected document horizontal overflow at "+width);await a.locator("#agenda-heading").scrollIntoViewIfNeeded();await a.locator(".timeline-scroll").focus();assert.equal(await a.locator(".timeline-scroll").evaluate(e=>e===document.activeElement),true);const axis=await a.locator(".agenda-axis .axis-start").count();if(axis)assert.ok(await a.locator(".agenda-axis .axis-start").evaluate(e=>e.getBoundingClientRect().top>=e.parentElement.getBoundingClientRect().top-1),"First clock label clipped");if(process.env.VAHEDCHI_REPORT_ARTIFACTS){fs.mkdirSync(process.env.VAHEDCHI_REPORT_ARTIFACTS,{recursive:true});await a.screenshot({path:path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"workspace-agenda-"+width+".png")});await a.locator("#agenda").screenshot({path:path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"workspace-agenda-panel-"+width+".png")});}}if(oldViewport)await a.setViewportSize(oldViewport);await a.emulateMedia({reducedMotion:"reduce"});assert.equal(await a.locator("#agenda").evaluate(e=>getComputedStyle(e).scrollBehavior),"auto");assert.equal(await a.locator("#report").evaluate(e=>getComputedStyle(e).transitionDuration),"0s");await a.locator(".agenda-list-link").focus();await a.keyboard.press("Enter");assert.equal(await a.locator("#agenda-list").evaluate(e=>document.activeElement===e),true);await a.emulateMedia({reducedMotion:"no-preference"});assert.match(await a.locator("#report").evaluate(e=>getComputedStyle(e).transitionDuration),/0\.12s/);const nav=a.locator(".section-nav a[href=\"#reports-heading\"]");await nav.focus();await a.keyboard.press("Enter");assert.equal(await nav.getAttribute("aria-current"),"location");assert.equal(await a.locator("#reports-heading").evaluate(e=>e===document.activeElement),true);const contrast=await a.locator("#report").evaluate(e=>{const s=getComputedStyle(e),lum=v=>{const rgb=v.match(/\d+(?:\.\d+)?/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};const a=lum(s.color),b=lum(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);});assert.ok(contrast>=4.5,"Report action text contrast below 4.5:1");
  await a.locator("#education-preview").click();await wait(a,"بازبینی گزارش آموزش دریافت شد");assert.equal(await a.locator("#education-review").isVisible(),true);assert.match(await a.locator("#education-review-rows").textContent(),/0017/);assert.match(await a.locator("#education-review-rows").textContent(),/Synthetic head/);assert.doesNotMatch(await a.locator("#education-review-rows").textContent(),/SYNTHETIC_OFFICE_ONLY/);if(typedDir)assert.equal(await a.locator("#education-review-rows").getAttribute("data-renderer"),"react");
  for(const [button,name] of [["png","vahedchi-student-r"+latest.revision+".png"],["mobile-png","vahedchi-student-r"+latest.revision+".zip"],["student-xlsx","vahedchi-student-r"+latest.revision+".xlsx"],["xlsx","vahedchi-education-r"+latest.revision+".xlsx"],["student-pdf","vahedchi-student-r"+latest.revision+".pdf"],["education-pdf","vahedchi-education-r"+latest.revision+".pdf"]]){const event=a.waitForEvent("download");await a.locator("#"+button).click();const d=await event;assert.equal(d.suggestedFilename(),name);assert.equal(await d.failure(),null);const bytes=fs.readFileSync(await d.path());if(process.env.VAHEDCHI_REPORT_ARTIFACTS){const out=process.env.VAHEDCHI_REPORT_ARTIFACTS;fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,"browser-"+(typedDir?"typed":"native")+"-"+button+"."+name.split(".").pop()),bytes);}if(button.endsWith("-pdf")){assert.equal(bytes.subarray(0,5).toString(),"%PDF-");assert.ok(bytes.subarray(-32).toString().includes("%%EOF"));assert.ok(bytes.length>=100&&bytes.length<=32*1024*1024);}else if(button==="png")assert.ok(pngSize(bytes).width>=1800);else if(button==="student-xlsx"){
   const entries=workbookEntries(bytes);assert.equal([...entries.keys()].filter(k=>k.startsWith("xl/media/")).length,7);
   assert.match(entries.get("xl/worksheets/sheet2.xml"),/Synthetic UI mixed course/);
   for(const text of entries.values())assert.doesNotMatch(text,/SYNTHETIC_OFFICE_ONLY|Synthetic family|Synthetic given|PRIVATE_|<f>/);
  }else if(button==="xlsx"){const sheet=verifyEducationDownload(bytes,educationFiles(official).xlsx());for(const value of ["0017","007","09:30","Synthetic family","Synthetic given","SYNTHETIC_OFFICE_ONLY"])assert.ok(sheet.includes(value),value);if(process.env.VAHEDCHI_REPORT_ARTIFACTS){fs.mkdirSync(process.env.VAHEDCHI_REPORT_ARTIFACTS,{recursive:true});fs.writeFileSync(path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"browser-edited-education.xlsx"),bytes);}}else assert.deepEqual([...bytes.slice(0,4)],[80,75,3,4]);await wait(a,"فایل دریافت شد");}
  // Lock/unlock changes the identity signature: historical names must not silently project.
  await pickSession();await a.locator("#session-lock").click();await wait(a,"وضعیت جلسه ثبت شد");await pickSession();await a.locator("#session-unlock").click();await wait(a,"وضعیت جلسه ثبت شد");
  await readMeta("session",sessionId);assert.equal(await a.locator("#report-detail-save").isDisabled(),true);assert.equal(await a.locator("#report-stale-label").isVisible(),true);await a.locator("#report-detail [name=confirmStale]").check();assert.equal(await a.locator("#report-detail-save").isEnabled(),true);await submit(a,"report-detail",{givenName:"Synthetic revised given",familyName:"Synthetic revised family"},"اطلاعات آموزش ثبت شد");
  // Checkpoint both sessions before a swap. Reopening retains the immutable baseline.
  if(await a.locator("#registration-panel").getAttribute("open")===null)await a.locator("#registration-panel > summary").click();
  await registrationStep("registration-read","نوبت‌ها و نسخه‌ها خوانده شدند");
  await registrationStep("registration-correction","پیش‌نمایش نسخه داخلی آماده شد");
  await registrationStep("registration-confirm","نسخه داخلی ذخیره شد",true);
  await registrationStep("registration-finalize-preview","بررسی نهایی انجام شد");
  await registrationStep("registration-finalize","نسخه داخلی نهایی شد",true);
  await registrationStep("registration-open-correction","نوبت فعال باز شد",true);
  // Real browser batch edit: swap the two distinct days in one transaction.
  // Preview/cancel must preserve revisions; editing any field invalidates confirmation.
  if(await a.locator("#move-board").getAttribute("open")===null)await a.locator("#move-board summary").click();
  await a.locator("#move-load").click();await wait(a,"برنامه هفتگی خوانده شد");
  await a.locator("#repair-editor summary").click();
  const batchBefore=await call("file/read",{space:space.id,term:term.id,id},mgr);
  // Suggested swap uses the same atomic preview, and never writes on discovery.
  await a.locator("#repair-choice").selectOption(sessionId);
  await a.locator("#repair-suggest").click();await wait(a,"بررسی جابه‌جایی پیشنهادی انجام شد");
  assert.equal(await a.locator("#repair-rows fieldset").count(),2);
  assert.equal(await a.locator('#repair-rows fieldset[data-session="'+sessionId+'"] [name=day]').inputValue(),"0");
  assert.equal(await a.locator('#repair-rows fieldset[data-session="'+clone.id+'"] [name=day]').inputValue(),"1");
  assert.equal(await a.locator("#repair-apply").isDisabled(),false);
  assert.match(await a.locator("#repair-result").textContent(),/بررسی محدود/);
  assert.match(await a.locator("#repair-result").textContent(),/سبد تدریس/);
  assert.equal((await call("file/read",{space:space.id,term:term.id,id},mgr)).revision,batchBefore.revision);
  await a.locator("#repair-clear").click();assert.equal(await a.locator("#repair-apply").isDisabled(),true);
  const chooseBatch=async()=>{
   for(const [sid,day] of [[sessionId,"0"],[clone.id,"1"]]){
    await a.locator("#repair-choice").selectOption(sid);await a.locator("#repair-add").click();
    await a.locator('#repair-rows fieldset[data-session="'+sid+'"] [name=day]').selectOption(day);
   }
  };
  await chooseBatch();
  assert.equal(await a.locator("#repair-apply").isDisabled(),true);
  await a.locator("#repair-preview").click();await wait(a,"پیش‌نمایش چند جلسه آماده شد");
  assert.equal(await a.locator("#repair-apply").isDisabled(),false);
  assert.equal((await call("file/read",{space:space.id,term:term.id,id},mgr)).revision,batchBefore.revision);
  await a.locator("#repair-clear").click();assert.equal(await a.locator("#repair-apply").isDisabled(),true);
  await chooseBatch();await a.locator("#repair-preview").click();await wait(a,"پیش‌نمایش چند جلسه آماده شد");
  const batchDay=a.locator('#repair-rows fieldset[data-session="'+sessionId+'"] [name=day]');
  await batchDay.selectOption("1");assert.equal(await a.locator("#repair-apply").isDisabled(),true);
  await batchDay.selectOption("0");await a.locator("#repair-preview").click();await wait(a,"پیش‌نمایش چند جلسه آماده شد");
  await a.locator("#repair-apply").click();await wait(a,"اصلاح چند جلسه ثبت شد");
  assert.equal(await a.locator("#repair-apply").isDisabled(),true);
  const batchAfter=await call("file/read",{space:space.id,term:term.id,id},mgr);
  assert.equal(batchAfter.revision,batchBefore.revision+2);assert.equal(batchAfter.file.revision,batchBefore.file.revision+2);
  assert.match(await a.locator("#move-week [data-move-session='"+sessionId+"']").locator("..").locator("h4").textContent(),/شنبه/);
  assert.match(await a.locator("#move-week [data-move-session='"+clone.id+"']").locator("..").locator("h4").textContent(),/یکشنبه/);
  assert.ok(observations.some(x=>x.path==="/scoped/v1/teaching/repair/preview"&&x.status===200));
  assert.ok(observations.some(x=>x.path==="/scoped/v1/teaching/repair/apply"&&x.status===200));
  await registrationStep("registration-read","نوبت‌ها و نسخه‌ها خوانده شدند");
  await a.locator("#registration-history-choice").selectOption("2");
  await a.locator("#registration-audience").selectOption("education");
  await registrationStep("registration-snapshot","نسخه تاریخی خوانده شد");
  await a.locator("#restore-session").selectOption(sessionId);
  const alsoRestore=a.locator("#restore-additional input");
  assert.equal(await alsoRestore.count(),1);
  await alsoRestore.check();
  await registrationStep("restore-preview","زمان قبلی بررسی شد");
  assert.match(await a.locator("#restore-summary").textContent(),/جلسه 2/);
  assert.equal((await correctionRead()).revision,batchAfter.revision);
  await alsoRestore.uncheck();assert.equal(await a.locator("#restore-apply").isDisabled(),true);
  await alsoRestore.check();await registrationStep("restore-preview","زمان قبلی بررسی شد");
  await registrationStep("restore-apply","زمان جلسه در اصلاحیه ثبت شد",true);
  const restoredBatch=await correctionRead();
  assert.equal(restoredBatch.revision,batchAfter.revision+2);
  assert.equal(restoredBatch.file.revision,batchAfter.file.revision+2);
  await pickSession(clone.id);a.once("dialog",d=>d.accept());await a.locator("#session-cancel").click();await wait(a,"وضعیت جلسه ثبت شد");
  const beforeAudit=await call("file/read",{space:space.id,term:term.id,id},mgr);
  const audit=await call("history",{space:space.id,expectedRevision:beforeAudit.revision,limit:100,cursor:null},mgr);
  assert.ok(audit.events.some(e=>e.operation==="saveReportDetails"&&e.entity===""&&e.before.kind==="header"&&e.after.kind==="header"),"Real server header audit sentinel");
  await a.locator("#history").click();await wait(a,"تاریخچه خوانده شد");assert.match(await a.locator("#history-list").textContent(),/editDraftSession/);assert.match(await a.locator("#history-list").textContent(),/cancelDraftSession/);await a.locator("#history-search").fill("editDraftSession");assert.match(await a.locator("#history-list").textContent(),/editDraftSession/);assert.doesNotMatch(await a.locator("#history-list").textContent(),/cancelDraftSession/);await a.locator("#history-list summary").first().focus();await a.keyboard.press("Enter");assert.equal(await a.locator("#history-list details").first().getAttribute("open"),"");assert.match(await a.locator("#history-list pre").first().textContent(),/"before"/);await a.locator("#history-search").fill("");await a.locator("#history-role").selectOption("root");assert.doesNotMatch(await a.locator("#history-list").textContent(),/editDraftSession/);await a.locator("#history-role").selectOption("");
  a.once("dialog",d=>d.accept());await a.locator("#archive").click();await wait(a,"پرونده بایگانی شد");assert.equal(await a.locator("#new-course button").isDisabled(),true);assert.equal(await a.locator("#history-list li").count(),0);assert.equal(await a.locator("#history-search").inputValue(),"");await readMeta("header");assert.equal(await a.locator("#report-detail-save").isDisabled(),true);await visualMatrix(a,"archived","#overview","#report");
  await a.locator("#report").click();await wait(a,"گزارش پیش‌نویس دریافت شد");await a.locator("#report-summary").filter({hasText:"1 جلسه"}).waitFor();
  const archived=await call("file/read",{space:space.id,term:term.id,id},mgr);assert.equal(archived.file.archived,true);const rev=archived.revision;
  await call("revoke",{space:space.id,target:rep.membership.actor,expectedRevision:rev},mgr);
  assert.equal(await b.locator("#root-admin").isVisible(),false);assert.equal(await b.locator("#member-admin").isVisible(),false);await b.locator("#new-course input[name=name]").fill("Synthetic unsaved private input");await b.locator("#report").click();await wait(b,"دسترسی برقرار نیست");assert.equal(await b.locator("#details").isVisible(),false);assert.equal(await b.locator("#courses tr").count(),0);assert.equal(await b.locator("#agenda-list li").count(),0);assert.equal(await b.locator("#agenda-visible-count").textContent(),"");assert.equal(await b.locator("#education-review").isVisible(),false);assert.equal(await b.locator("#education-review-rows tr").count(),0);assert.equal(await b.locator("#audit-panel").isVisible(),false);assert.equal(await b.locator("#history-list li").count(),0);assert.equal(await b.locator("#proposal-detail .proposal-rows li").count(),0);assert.equal(await b.locator("#proposal-technical").textContent(),"");assert.equal(await b.locator("#plan-best-outcomes").textContent(),"");assert.equal(await b.locator("#plan-best-outcomes").isVisible(),false);assert.equal(await b.locator("#overview-metrics > div").count(),0);assert.equal(await b.locator("#new-course input[name=name]").inputValue(),"");await visualMatrix(b,"revoked","#welcome","#signin button");
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(await a.evaluate(()=>document.cookie.includes("__Host-vahedchi-research")),false);
  // A second file with more than one real page, independent catalog/demand cursors,
  // then a concurrent revision change while page two is selected.
  const latestArchived=await call("file/read",{space:space.id,term:term.id,id},mgr);
  const large=await call("file/create",{space:space.id,term:term.id,expectedRevision:latestArchived.revision,expectedTermRevision:latestArchived.termRevision,name:"Synthetic paginated file"},mgr);
  let largePin={space:space.id,term:term.id,file:large.file.id,expectedRevision:large.revision,expectedTermRevision:latestArchived.termRevision,expectedFileRevision:large.file.revision};
  for(let i=0;i<51;i++){const v=await call("catalog/course/create",{stamp:largePin,code:"P"+String(i).padStart(3,"0"),name:"Synthetic page course "+i,theory100:100,practical100:0},mgr);largePin={...largePin,expectedRevision:v.revision,expectedFileRevision:v.fileRevision};}
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,large.file.id);
  assert.equal(await a.locator("#courses tr").count(),50);
  await a.locator("#detail-next").click();await wait(a,"انجام شد");assert.equal(await a.locator("#courses tr").count(),1);
  assert.match(await a.locator("#courses").textContent(),/در صفحه تقاضا نیست/);
  await a.locator("#detail-kind").selectOption("demand");await a.locator("#detail-next").click();await wait(a,"انجام شد");
  assert.doesNotMatch(await a.locator("#courses").textContent(),/در صفحه تقاضا نیست/);
  await a.locator("#detail-kind").selectOption("courses");await a.locator("#detail-previous").click();await wait(a,"انجام شد");assert.equal(await a.locator("#courses tr").count(),50);
  await a.locator("#detail-next").click();await wait(a,"انجام شد");assert.equal(await a.locator("#courses tr").count(),1);
  await call("catalog/course/create",{stamp:largePin,code:"P051",name:"Synthetic concurrent page course",theory100:100,practical100:0},mgr);
  await a.locator("#detail-first").click();await wait(a,"اطلاعات تغییر کرده");assert.equal(await a.locator("#details").isVisible(),false);assert.equal(await a.locator("#courses tr").count(),0);
  // Real catalog changes retain identity, exact decimal credit and prior aliases.
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,large.file.id);
  await submit(a,"rename-file",{name:"Synthetic renamed planning file"},"نام پرونده اصلاح شد");assert.match(await a.locator("#scope").textContent(),/Synthetic renamed planning file/);
  await a.locator("#catalog-editor summary").click();const editId=await a.locator("#catalog-edit [name=record] option").nth(1).getAttribute("value");assert.ok(editId);await a.locator("#catalog-edit [name=record]").selectOption(editId);await a.locator("#catalog-read").click();await wait(a,"رکورد خوانده شد");
  await submit(a,"catalog-edit",{name:"Synthetic corrected course",theory:"۱٫۵",practical:"۰٫۵",major:"Synthetic major",curriculum:"Synthetic chart"},"رکورد اصلاح شد");
  const catFile=await call("file/read",{space:space.id,term:term.id,id:large.file.id},mgr),catStamp={space:space.id,term:term.id,file:large.file.id,expectedRevision:catFile.revision,expectedTermRevision:catFile.termRevision,expectedFileRevision:catFile.file.revision};
  const correctedCourse=(await call("catalog/detail",{stamp:catStamp,kind:"course",id:editId},mgr)).record;assert.equal(correctedCourse.recordRevision,2);assert.equal(correctedCourse.theory100,150);assert.equal(correctedCourse.practical100,50);assert.equal(correctedCourse.metadata.curriculum,"Synthetic chart");assert.deepEqual(correctedCourse.aliases,[]);
  await submit(a,"new-teacher",{name:"Synthetic catalog teacher",cap:"4"},"استاد ثبت شد");await a.locator("#catalog-edit [name=kind]").selectOption("instructor");const editTeacher=await a.locator("#catalog-edit [name=record] option").nth(1).getAttribute("value");await a.locator("#catalog-edit [name=record]").selectOption(editTeacher);await a.locator("#catalog-read").click();await wait(a,"رکورد خوانده شد");await submit(a,"catalog-edit",{name:"Synthetic corrected teacher",department:"Synthetic department",cap:"۰"},"رکورد اصلاح شد");assert.match(await a.locator("#teachers").textContent(),/Synthetic corrected teacher/);
  await a.locator("#catalog-edit [name=kind]").selectOption("course");await a.locator("#catalog-edit [name=record]").selectOption(editId);await a.locator("#catalog-read").click();await wait(a,"رکورد خوانده شد");await submit(a,"demand",{course:editId,requested:"1"},"تقاضا ثبت شد");assert.equal(await a.locator("#catalog-edit-save").isDisabled(),true);await a.locator("#catalog-edit [name=record]").selectOption(editId);await a.locator("#catalog-read").click();await wait(a,"رکورد خوانده شد");await submit(a,"catalog-edit",{theory:"2"},"اطلاعات تغییر کرده");assert.equal(await a.locator("#catalog-edit-fields input").count(),0);assert.equal(await a.locator("#details").isVisible(),false);
  // Explicit two-file draft delivery; identity, capacity and physical session remain separate.
  let cur=await call("file/read",{space:space.id,term:term.id,id:large.file.id},mgr);
  const make=async name=>{const f=await call("file/create",{space:space.id,term:term.id,expectedRevision:cur.revision,expectedTermRevision:cur.termRevision,name},mgr);cur={...cur,revision:f.revision};return f.file;};
  const left=await make("Synthetic shared A"),right=await make("Synthetic shared B");
  const add=async(f,code)=>{const v=await call("catalog/course/create",{stamp:{space:space.id,term:term.id,file:f.id,expectedRevision:cur.revision,expectedTermRevision:cur.termRevision,expectedFileRevision:f.revision},code,name:"Synthetic "+code,theory100:100,practical100:0},mgr);cur={...cur,revision:v.revision};f.revision=v.fileRevision;return v.course.id;};
  const ca=await add(left,"SH-A"),cb=await add(right,"SH-B");
  // Select an earlier archived term in the same workspace; copy catalog only.
  {
   const sourceTerm=await call("term/publish",{name:"Synthetic archived source for reuse"},root);
   const old=await call("file/create",{space:space.id,term:sourceTerm.id,expectedRevision:cur.revision,expectedTermRevision:sourceTerm.revision,name:"Synthetic historical catalog"},mgr);
   let sp={space:space.id,term:sourceTerm.id,file:old.file.id,expectedRevision:old.revision,expectedTermRevision:sourceTerm.revision,expectedFileRevision:old.file.revision};
   const oldCourse=await call("catalog/course/create",{stamp:sp,code:"0007",name:"Synthetic historical course",theory100:150,practical100:50},mgr);sp={...sp,expectedRevision:oldCourse.revision,expectedFileRevision:oldCourse.fileRevision};
   const oldTeacher=await call("catalog/instructor/create",{stamp:sp,name:"Synthetic historical instructor",appointment:"faculty",max100:500,external:false,department:null},mgr);sp={...sp,expectedRevision:oldTeacher.revision,expectedFileRevision:oldTeacher.fileRevision};
   await call("term/archive",{term:sourceTerm.id,expectedRevision:sourceTerm.revision},root);
   const target=await call("file/create",{space:space.id,term:term.id,expectedRevision:sp.expectedRevision,expectedTermRevision:cur.termRevision,name:"Synthetic catalog reuse target"},mgr);
   await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,target.file.id);await a.locator("#reuse-editor summary").click();await a.locator("#reuse-start").click();await wait(a,"نیمسال‌های مبدأ خوانده شدند");await a.locator("#reuse-term").selectOption(sourceTerm.id);await wait(a,"پرونده‌های مبدأ خوانده شدند");await a.locator("#reuse-file").selectOption(old.file.id);await wait(a,"رکوردهای مبدأ خوانده شدند");
   await a.locator("#reuse-record").selectOption(oldCourse.course.id);await a.locator("#reuse-pick").click();await wait(a,"رکورد به فهرست انتقال افزوده شد");await a.locator("#reuse-kind").selectOption("instructor");await wait(a,"انجام شد");await a.locator("#reuse-record").selectOption(oldTeacher.instructor.id);await a.locator("#reuse-pick").click();await wait(a,"رکورد به فهرست انتقال افزوده شد");assert.equal(await a.locator("#reuse-picks li").count(),2);a.once("dialog",d=>d.accept());await a.locator("#reuse-commit").click();await wait(a,"رکوردها منتقل شدند");assert.equal(await a.locator("#reuse-picks li").count(),0);
   const reuseRead=await call("file/read",{space:space.id,term:term.id,id:target.file.id},mgr),reusePin={space:space.id,term:term.id,file:target.file.id,expectedRevision:reuseRead.revision,expectedTermRevision:reuseRead.termRevision,expectedFileRevision:reuseRead.file.revision};
   const rcats=await call("catalog/page",{stamp:reusePin,kind:"course",limit:10,after:null},mgr),rit=await call("catalog/page",{stamp:reusePin,kind:"instructor",limit:10,after:null},mgr);
   assert.equal(rcats.items.length,1);assert.equal(rcats.items[0].code,"0007");assert.equal(rcats.items[0].theory100,150);assert.notEqual(rcats.items[0].id,oldCourse.course.id);assert.equal(rit.items.length,1);assert.equal(rit.items[0].max100,null);
   const copied=(await call("catalog/detail",{stamp:reusePin,kind:"course",id:rcats.items[0].id},mgr)).record;assert.equal(copied.origin.file,old.file.id);assert.equal(copied.origin.term,sourceTerm.id);assert.equal(copied.origin.id,oldCourse.course.id);
   cur={...cur,revision:reuseRead.revision};
  }
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,left.id);
  await submit(a,"new-teacher",{name:"Synthetic shared teacher",cap:"4"},"استاد ثبت شد");
  const readPeer=async()=>{await a.locator("#peer-files").click();await wait(a,"انجام شد");await a.locator("#peer-file").selectOption(right.id);await wait(a,"پرونده دوم خوانده شد");};
  await readPeer();
  await submit(a,"shared-offering",{main:ca,other:cb,capacity:"30",seats:"12",otherSeats:"18",program:"A",cohort:"A",otherProgram:"B",otherCohort:"B"},"گروه مشترک ثبت شد");
  await readPeer();
  await a.locator("#pin-peer").click();await wait(a,"پرونده به فهرست افزوده شد");
  assert.ok(await a.locator("#pin-peer").isDisabled());
  await submit(a,"shared-context",{name:"Shared room context",room:"Shared room",capacity:"30"},"محیط مشترک ثبت شد");
  const shared=await a.locator("#offering option").nth(1).getAttribute("value");await a.locator("#offering").selectOption(shared);await wait(a,"گروه خوانده شد");
  await a.locator("#configure-shared").click();await wait(a,"جزء مشترک ثبت شد");
  await a.locator("#offering").selectOption(shared);await wait(a,"گروه خوانده شد");
  const comp=await a.locator("#manual-session [name=component] option").nth(1).getAttribute("value"),ins=await a.locator("#manual-session [name=instructor] option").nth(1).getAttribute("value"),rm=await a.locator("#manual-session [name=room] option").nth(1).getAttribute("value");
  await submit(a,"manual-session",{component:comp,instructor:ins,room:rm,day:"0",start:"08:00",end:"09:00"},"جلسه ثبت شد");
  const l=await call("file/read",{space:space.id,term:term.id,id:left.id},mgr),rr=await call("file/read",{space:space.id,term:term.id,id:right.id},mgr);
  const base={space:space.id,term:term.id,expectedRevision:l.revision,expectedTermRevision:l.termRevision};
  const o=await call("offering/read",{...base,id:shared},mgr);assert.equal(o.offering.participants.length,2);assert.equal(o.offering.capacity.knownAllocated,30);assert.equal(o.offering.components.length,1);assert.equal(o.offering.components[0].activeDraftSessions,1);assert.equal(o.offering.publicationAllowed,false);
  for(const f of [l.file,rr.file]){const v=await call("report/snapshot",{...base,file:f.id,expectedFileRevision:f.revision,audience:"student"},mgr);assert.equal(v.offerings.length,1);assert.equal(v.offerings[0].sessions.length,1);assert.equal(v.publicationAllowed,false);}
  // Explicit fractional split in a fresh coordinated context, then actual shared preview/apply.
  cur={...cur,revision:l.revision};
  const aa=await make("Synthetic split A"),bb=await make("Synthetic split B");
  const ca2=await add(aa,"SP-A");
  const bcourse=await call("catalog/course/create",{stamp:{space:space.id,term:term.id,file:bb.id,expectedRevision:cur.revision,expectedTermRevision:cur.termRevision,expectedFileRevision:bb.revision},code:"SP-B",name:"Synthetic mixed split",theory100:100,practical100:50},mgr);cur={...cur,revision:bcourse.revision};bb.revision=bcourse.fileRevision;const cb2=bcourse.course.id;
  assert.throws(()=>splitComponents([{file:aa.id,course:ca2,theory100:100,practical100:0},{file:bb.id,course:cb2,theory100:100,practical100:50}],100,50));
  for(const [f,course] of [[aa,ca2],[bb,cb2]]){const v=await call("demand/save",{stamp:{space:space.id,term:term.id,file:f.id,expectedRevision:cur.revision,expectedTermRevision:cur.termRevision,expectedFileRevision:f.revision},course,expectedDemandRevision:0,requested:1},mgr);cur={...cur,revision:v.revision};f.revision=v.fileRevision;}
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,aa.id);
  await submit(a,"new-teacher",{name:"Synthetic split teacher",cap:"4"},"استاد ثبت شد");
  const readSplit=async()=>{await a.locator("#peer-files").click();await wait(a,"انجام شد");await a.locator("#peer-file").selectOption(bb.id);await wait(a,"پرونده دوم خوانده شد");};
  await readSplit();await submit(a,"shared-offering",{main:ca2,other:cb2,capacity:"30",seats:"12",otherSeats:"18",program:"A",cohort:"A",otherProgram:"B",otherCohort:"B"},"گروه مشترک ثبت شد");
  await readSplit();await submit(a,"shared-context",{name:"Split context",room:"Split room",capacity:"30"},"محیط مشترک ثبت شد");
  const splitId=await a.locator("#offering option").nth(1).getAttribute("value"),pickSplit=async()=>{await a.locator("#offering").selectOption(splitId);await wait(a,"گروه خوانده شد");};
  await pickSplit();assert.equal(await a.locator("#configure-shared").isDisabled(),true);
  await a.locator("#split-component [name=confirm]").check();await submit(a,"split-component",{theory:"۱",practical:"۰"},"اجزای متفاوت ثبت شد");
  await pickSplit();const ti=await a.locator("#shared-rule [name=instructor] option").nth(1).getAttribute("value");
  await a.locator("#shared-rule [name=instructor]").selectOption(ti);await a.locator("#shared-rule-read").click();await wait(a,"شرایط مشترک خوانده شد");
  assert.equal(await a.locator("#shared-rule-save").isEnabled(),true);await a.locator("#shared-rule [name=instructor]").selectOption(ti);assert.equal(await a.locator("#shared-rule-save").isEnabled(),true);
  await a.locator("#shared-rule [name=confirm]").check();await submit(a,"shared-rule",{instructor:ti,day:"0",day2:"1",start:"08:00",end:"16:00",cap:"240"},"شرایط مشترک ثبت شد");
  // New native calendar preview is isolated and does not create policy data.
  await a.locator("#policy-generator").evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;});
  const generator=a.locator("#policy-generator"),day=generator.locator("#generator-days fieldset").nth(0),rule=generator.locator("#generator-rules fieldset").first();
  assert.equal(await generator.locator("[name=theory]").inputValue(),"");assert.equal(await day.getByLabel("شروع",{exact:true}).inputValue(),"");
  await generator.locator("[name=reference]").fill("Synthetic generated policy");
  await generator.locator("[name=theory]").fill("40");await generator.locator("[name=practice]").fill("80");
  await day.getByLabel("روز فعال").check();await day.getByLabel("شروع",{exact:true}).fill("09:00");await day.getByLabel("پایان",{exact:true}).fill("11:00");
  await rule.getByLabel("واحد نظری",{exact:true}).fill("1");await rule.getByLabel("واحد عملی",{exact:true}).fill("0");
  await rule.getByLabel("روش تولید").selectOption("auto");await rule.getByLabel("برخورد با استراحت").selectOption("split");
  await rule.getByLabel("فاصله میان نوبت‌های متوالی",{exact:false}).fill("0");await rule.getByLabel("شنبه",{exact:true}).check();
  await generator.locator("button[type=submit]").click();await wait(a,"پیش‌نمایش سیاست آماده شد");
  assert.equal(await generator.locator("#generator-preview-rows tr").count(),3);assert.equal(await generator.locator("#generator-save").isEnabled(),true);
  await generator.locator("[name=theory]").fill("45");assert.equal(await generator.locator("#generator-save").isDisabled(),true);
  await generator.locator("[name=theory]").fill("40");
  await day.getByText("افزودن استراحت",{exact:true}).click();
  assert.equal(await generator.locator("#generator-save").isDisabled(),true);
  await day.getByLabel("شروع استراحت").fill("09:20");
  await day.getByLabel("پایان استراحت").fill("09:30");
  await day.getByLabel("نوع استراحت").selectOption("protected");
  await rule.getByLabel("روش تولید").selectOption("manual");
  const addTime=async(title,time)=>{
   await rule.getByText("افزودن "+title,{exact:true}).click();
   const row=rule.getByRole("group",{name:title,exact:true}).locator(".policy-row").last();
   await row.getByRole("combobox",{name:"روز",exact:true}).selectOption("0");
   await row.getByLabel("ساعت شروع").fill(time);
  };
  await addTime("شروع اختصاصی","09:00");await addTime("شروع اختصاصی","10:00");
  await addTime("شروع غیرفعال","10:00");
  await rule.getByText("افزودن وقفه داخلی",{exact:true}).click();
  await rule.getByLabel("پس از چند دقیقه تدریس").fill("20");
  await rule.getByLabel("مدت وقفه (دقیقه)").fill("5");
  await generator.locator("button[type=submit]").click();
  await generator.locator("#generator-preview-rows tr").first().waitFor();
  assert.equal(await generator.locator("#generator-preview-rows tr").count(),1);
  assert.match(await generator.locator("#generator-preview-rows").textContent(),/09:00.*09:50.*40.*09:20.*09:30/);
  await day.getByText("حذف استراحت",{exact:true}).click();
  assert.equal(await generator.locator("#generator-save").isDisabled(),true);
  assert.equal(await generator.locator("#generator-preview-rows tr").count(),0);
  // Local hierarchy changes require a fresh exact preview, including provenance-only edits.
  const hierarchical=generator.getByLabel("محاسبه زمان بر اساس مقررات چندسطحی",{exact:true});
  await hierarchical.check();
  for(const title of ["دانشگاه","واحد دانشگاهی","دانشکده","گروه آموزشی"]){
   await generator.getByLabel("مرجع "+title,{exact:true}).fill("Synthetic "+title);
  }
  await generator.getByLabel("دقیقه نظری واحد دانشگاهی",{exact:true}).fill("45");
  await generator.getByLabel("دقیقه عملی دانشکده",{exact:true}).fill("90");
  await generator.locator("button[type=submit]").click();
  await generator.locator("#generator-preview-rows tr").first().waitFor();
  assert.match(await generator.locator("#generator-status").textContent(),/45 دقیقه از واحد دانشگاهی.*90 دقیقه از دانشکده/);
  await generator.getByLabel("مرجع دانشکده",{exact:true}).fill("Another reference");
  assert.equal(await generator.locator("#generator-save").isDisabled(),true);
  await hierarchical.uncheck();
  // Continue the established legacy/manual policy journey unchanged.
  await pickSplit();await a.locator("#shared-policy [name=confirm]").check();
  await submit(a,"shared-policy",{reference:"Synthetic split timing",theory:"60",practical:"120",gap:"0",day:"0",start:"08:00",day2:"1",start2:"08:00",day3:"0",start3:"10:00",minimum:""},"الگوی مشترک ثبت شد");
  // Append a policy slot before active sessions, preserving every existing template and cohort link.
  const beforePolicyFile=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr),beforePolicyCtx=await call("teaching/context/read",{stamp:{space:space.id,term:term.id,file:aa.id,expectedRevision:beforePolicyFile.revision,expectedTermRevision:beforePolicyFile.termRevision,expectedFileRevision:beforePolicyFile.file.revision}},mgr);
  const policyAt={space:space.id,term:term.id,context:beforePolicyCtx.context.id,expectedRevision:beforePolicyFile.revision,expectedTermRevision:beforePolicyFile.termRevision};
  const oldPolicy=(await call("teaching/policy/read",policyAt,mgr)).record;
  await a.locator("#append-policy [name=confirm]").check();await submit(a,"append-policy",{source:"0",day:"1",start:"12:00"},"بازه جدید ثبت شد");
  const afterPolicyFile=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr),newPolicy=(await call("teaching/policy/read",{...policyAt,expectedRevision:afterPolicyFile.revision},mgr)).record;
  assert.equal(newPolicy.revision,oldPolicy.revision+1);assert.deepEqual(newPolicy.policy.templates.slice(0,-1),oldPolicy.policy.templates);assert.deepEqual(newPolicy.policy.cohorts,oldPolicy.policy.cohorts);
  // Add a local offering in the same context. It increments only A, whereas shared sessions increment A and B.
  await submit(a,"demand",{course:ca2,requested:"2"},"تقاضا ثبت شد");
  await submit(a,"new-offering",{course:ca2,capacity:"30",seats:"30",program:"A",cohort:"A"},"گروه ثبت شد");
  const localId=(await a.locator("#offering option").evaluateAll(xs=>xs.map(x=>x.value))).find(x=>x&&x!==splitId);assert.ok(localId);
  await a.locator("#offering").selectOption(localId);await wait(a,"گروه خوانده شد");await a.locator("#configure-component").click();await wait(a,"جزء ثبت شد");
  const preA=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr),preB=await call("file/read",{space:space.id,term:term.id,id:bb.id},mgr);
  await a.locator("#context-targets summary").click();
  await a.locator("#batch-source").selectOption(bb.id);
  await a.locator("#batch-read").click();await wait(a,"گروه‌ها خوانده شدند");
  await a.locator("#batch-row").selectOption(splitId);
  await a.locator("#batch-add").click();await wait(a,"گزینه افزوده شد");
  assert.equal(await a.locator("#batch-plan [name=targets] option").count(),2);
  await a.locator("#batch-plan [name=targets]").selectOption([splitId,localId]);await submit(a,"batch-plan",{newGroups:"0"},"پیشنهاد آماده است");
  const prop=await a.locator("#proposals option").nth(1).getAttribute("value");assert.ok(prop);await a.locator("#proposals").selectOption(prop);assert.ok(await a.locator("#proposal-detail .proposal-rows li").count()>0);if(process.env.VAHEDCHI_REPORT_ARTIFACTS){fs.mkdirSync(process.env.VAHEDCHI_REPORT_ARTIFACTS,{recursive:true});await a.locator("#proposal-detail").screenshot({path:path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"workspace-proposal-review.png")});}await a.locator("#proposal-technical-box summary").focus();await a.keyboard.press("Enter");assert.equal(await a.locator("#proposal-technical-box").getAttribute("open"),"");await a.locator("#apply-plan").click();await wait(a,"پیشنهاد ثبت شد");
  const la=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr),lb=await call("file/read",{space:space.id,term:term.id,id:bb.id},mgr),p2={space:space.id,term:term.id,expectedRevision:la.revision,expectedTermRevision:la.termRevision};
  const split=await call("offering/read",{...p2,id:splitId},mgr);assert.equal(split.offering.components.length,2);assert.ok(split.offering.components.every(x=>x.activeDraftSessions===1));
  assert.deepEqual(split.offering.components.map(x=>[x.theory100,x.practical100,x.participants.length]).sort(),[[0,50,1],[100,0,2]]);
  assert.equal(la.file.revision,preA.file.revision+3);assert.equal(lb.file.revision,preB.file.revision+2);
  const localRead=await call("offering/read",{...p2,id:localId},mgr);assert.equal(localRead.offering.components[0].activeDraftSessions,1);
  for(const [f,n] of [[la.file,1],[lb.file,2]]){const v=await call("report/snapshot",{...p2,file:f.id,expectedFileRevision:f.revision,audience:"student"},mgr);assert.equal(v.offerings.find(x=>x.id===splitId).sessions.length,n);assert.equal(v.offerings.length,f.id===aa.id?2:1);assert.equal(v.publicationAllowed,false);}
  // The earlier generator journey may already have opened this disclosure.
  const policyEditor=a.locator("#policy-editor");
  if(await policyEditor.getAttribute("open")===null)await policyEditor.locator(":scope > summary").click();
  assert.notEqual(await policyEditor.getAttribute("open"),null);
  await a.locator("#policy-check").click();
  await a.locator("#policy-review-result").filter({hasText:"جلسه بررسی شد"}).waitFor();
  assert.ok((await a.locator("#policy-revision textarea").inputValue()).includes("T"));
  await a.locator("#coordination-editor summary").click();
  await a.locator("#external-first").click();
  await a.locator("#external-info").filter({hasText:"درخواستی ثبت نشده است"}).waitFor();
  // Correct the previously checked rule after planning without losing eligible links.
  assert.equal(await a.locator("#append-policy button").isDisabled(),true);
  const ruleAt={...p2,context:beforePolicyCtx.context.id,instructorFile:aa.id,instructor:ti};
  const oldRule=(await call("teaching/rules/read",ruleAt,mgr)).rules;
  await a.locator("#edit-rule [name=instructor]").selectOption(ti);await a.locator("#edit-rule-read").click();await wait(a,"شرایط فعلی خوانده شد");
  assert.equal(await a.locator("#edit-rule [name=remove] option").count(),2);
  await a.locator("#edit-rule [name=confirm]").check();await submit(a,"edit-rule",{cap:"300"},"اصلاح شرایط ثبت شد");
  const corrected=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr),newRule=(await call("teaching/rules/read",{...ruleAt,expectedRevision:corrected.revision},mgr)).rules;
  assert.deepEqual(newRule.eligible,oldRule.eligible);assert.deepEqual(newRule.availability,oldRule.availability);assert.equal(newRule.maxOccupiedMinutes,300);
  // Actual browser: record a deliberately unmet commitment, observe current-schedule
  // review, then explicitly release it before the unrelated file-pagination fixture.
  await a.locator("#commitment-form [name=instructor]").selectOption(ti);
  await a.locator("#commitment-read").click();await wait(a,"تعهدات استاد خوانده شد");
  await a.locator("#commitment-form [name=course]").selectOption({index:1});
  await a.locator("#commitment-form [name=count]").fill("9");
  await a.locator("#commitment-form [name=confirm]").check();
  await a.locator("#commitment-save").click();await wait(a,"تعهد قطعی ثبت شد");
  await a.locator("#commitment-current").filter({hasText:"تعهدات نیازمند اصلاح: 1"}).waitFor();
  await a.locator("#commitment-form [name=instructor]").selectOption(ti);
  await a.locator("#commitment-read").click();await wait(a,"تعهدات استاد خوانده شد");
  await a.locator("#commitment-form [name=course]").selectOption({index:1});
  assert.equal(await a.locator("#commitment-form [name=count]").inputValue(),"9");
  await a.locator("#commitment-form [name=confirm]").check();await a.locator("#commitment-release").click();await wait(a,"تعهد آزاد شد");
  await a.locator("#commitment-current").filter({hasText:"تمام تعهدات ثبت‌شده"}).waitFor();
  let afterCommitment=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr);
  assert.equal(afterCommitment.revision,corrected.revision+2);
  // Actual browser portfolio save/read/clear across both eligible files; use a
  // deliberately unmet category to exercise diagnostic and explicit clearing.
  await a.locator("#choice-form [name=instructor]").selectOption(ti);
  await a.locator("#choice-read").click();await wait(a,"سبد استاد خوانده شد");
  await a.locator("#choice-form [name=minCourses]").fill("2");
  await a.locator("#choice-add").click();
  const qr=a.locator("#choice-rows fieldset").first();
  await qr.locator('[data-choice=label]').fill("Synthetic laboratory quota");
  await qr.locator('[data-choice=category]').selectOption("laboratory");
  await qr.locator('[data-choice=min]').fill("1");
  await qr.locator('[data-choice=max]').fill("1");
  await a.locator("#choice-form [name=confirm]").check();
  await a.locator("#choice-save").click();await wait(a,"سبد تدریس ثبت شد");
  await a.locator("#choice-current").filter({hasText:"Synthetic laboratory quota"}).waitFor();
  const conflict=a.locator("#choice-status [role=alert] li").filter({hasText:"درس‌های مجاز برای این شرط کافی نیستند"});
  await conflict.waitFor();assert.match(await conflict.textContent(),/Synthetic laboratory quota/);
  await a.locator("#choice-form [name=instructor]").selectOption("");
  assert.equal(await conflict.count(),0);
  await a.locator("#choice-form [name=instructor]").selectOption(ti);
  await a.locator("#choice-read").click();await wait(a,"سبد استاد خوانده شد");
  await conflict.waitFor();
  assert.equal(await a.locator("#choice-form [name=minCourses]").inputValue(),"2");
  assert.equal(await qr.locator('[data-choice=category]').inputValue(),"laboratory");
  await qr.getByRole("button",{name:"حذف شرط"}).click();
  await a.locator("#choice-form [name=minCourses]").fill("");
  await a.locator("#choice-form [name=confirm]").check();
  await a.locator("#choice-save").click();await wait(a,"سبد تدریس ثبت شد");
  assert.equal(await a.locator("#choice-current").textContent(),"");
  assert.equal(await conflict.count(),0);
  afterCommitment=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr);
  // Cross-file resource repair: give an eligible second-file instructor the exact
  // same existing shared session. Other sessions and time/component stay intact.
  const secondFile=await call("file/read",{space:space.id,term:term.id,id:bb.id},mgr);
  const secondTeacher=await call("catalog/instructor/create",{stamp:{space:space.id,term:term.id,file:bb.id,expectedRevision:afterCommitment.revision,expectedTermRevision:afterCommitment.termRevision,expectedFileRevision:secondFile.file.revision},name:"Synthetic cross-file repair teacher",appointment:"visiting",max100:500,external:false,department:null},mgr);
  const secondRule=await call("teaching/rules/create",{space:space.id,term:term.id,context:beforePolicyCtx.context.id,expectedRevision:secondTeacher.revision,expectedTermRevision:afterCommitment.termRevision,files:[{file:aa.id,expectedFileRevision:afterCommitment.file.revision},{file:bb.id,expectedFileRevision:secondTeacher.fileRevision}],instructorFile:bb.id,instructor:secondTeacher.instructor.id,eligible:[{file:aa.id,course:ca2},{file:bb.id,course:cb2}],availability:[{day:0,startMinute:480,endMinute:960},{day:1,startMinute:480,endMinute:960}],maxOccupiedMinutes:300},mgr);
  const repairAt={space:space.id,term:term.id,context:beforePolicyCtx.context.id,expectedRevision:secondRule.revision,expectedTermRevision:afterCommitment.termRevision,limit:100,after:null};
  const beforeRepair=(await call("teaching/sessions",repairAt,mgr)).items;
  const targetRepair=beforeRepair.find(x=>x.offering===splitId&&x.instructor===ti&&x.state==="draft"&&!x.locked);assert.ok(targetRepair);
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,aa.id);
  if(await a.locator("#move-board").getAttribute("open")===null)await a.locator("#move-board summary").click();
  await a.locator("#move-load").click();await wait(a,"برنامه هفتگی خوانده شد");
  await a.locator("#move-mode").selectOption("teacher");
  await a.locator("#move-week [data-move-session='"+targetRepair.id+"']").click();await wait(a,"مقصدهای مجاز بررسی شدند");
  const alternate=a.locator("#move-week [data-move-option]").filter({hasText:"Synthetic cross-file repair teacher"});assert.equal(await alternate.count(),1);
  await alternate.click();await a.locator("#move-confirm").click();await wait(a,"جلسه ویرایش شد");
  const repairedFile=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr);
  assert.equal(repairedFile.revision,secondRule.revision+1);
  const afterRepair=(await call("teaching/sessions",{...repairAt,expectedRevision:repairedFile.revision},mgr)).items;
  assert.equal(afterRepair.length,beforeRepair.length);
  for(const old of beforeRepair){const current=afterRepair.find(x=>x.id===old.id);assert.ok(current);if(old.id!==targetRepair.id){assert.deepEqual(current,old);continue;}assert.equal(current.instructor,secondTeacher.instructor.id);assert.equal(current.instructorFile,bb.id);assert.equal(current.revision,old.revision+1);for(const field of ["offering","component","day","startMinute","endMinute","room"])assert.equal(current[field],old[field]);}
  // Actual HTTP fixture: more than 200 additional files, traverse every revision-pinned page,
  // then return to the previous page, filter a Persian/mixed-script name and verify a stale cursor.
  let listRev=repairedFile.revision;
  const created=new Set();for(let i=0;i<205;i++){const v=await call("file/create",{space:space.id,term:term.id,expectedRevision:listRev,expectedTermRevision:corrected.termRevision,name:"پرونده مصنوعی "+String(i).padStart(3,"0")+" کد"},mgr);listRev=v.revision;created.add(v.file.id);}
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a);
  const seen=new Set(),pageIDs=()=>a.locator("#files option").evaluateAll(xs=>xs.map(x=>x.value).filter(Boolean));let pages=0,prior=[];
  for(;;){const ids=await pageIDs();assert.ok(ids.length<=50);for(const id of ids){assert.ok(!seen.has(id));seen.add(id);}pages++;if(!(await a.locator("#more-files").isVisible()))break;prior=ids;await a.locator("#more-files").click();await wait(a,"انجام شد");}
  assert.ok(pages>=5);assert.ok([...created].every(id=>seen.has(id)));await a.locator("#previous-files").click();await wait(a,"انجام شد");assert.deepEqual(await pageIDs(),prior);
  // Select an explicitly created active fixture, not whichever random UUID sorts first.
  const filterFixture=await a.locator("#files option").evaluateAll(xs=>xs.map(x=>({id:x.value,label:x.textContent})).find(x=>x.label.includes("پرونده مصنوعی")&&x.label.includes("کد")));assert.ok(filterFixture&&created.has(filterFixture.id));
  const filterName=filterFixture.label.replace(/ک/g,"ك");await a.locator("#file-search").fill(filterName);assert.deepEqual(await pageIDs(),[filterFixture.id]);await a.locator("#file-search").fill("no synthetic match !");assert.equal((await pageIDs()).length,0);await a.locator("#file-search").fill("");assert.deepEqual(await pageIDs(),prior);
  // The archived display label must also be searchable, regardless of UUID page order.
  await a.locator("#first-files").click();await wait(a,"انجام شد");let archivedPage=0;
  for(;;){archivedPage++;if((await pageIDs()).includes(id))break;assert.ok(archivedPage<pages&&await a.locator("#more-files").isVisible());await a.locator("#more-files").click();await wait(a,"انجام شد");}
  const archiveLabel=await a.locator("#files option[value=\'"+id+"\']").textContent();assert.ok(archiveLabel.includes("(بایگانی)"));const beforeArchiveFilter=await pageIDs();await a.locator("#file-search").fill(archiveLabel.replace(/ی/g,"ي"));assert.ok((await pageIDs()).includes(id));await a.locator("#file-search").fill("");assert.deepEqual(await pageIDs(),beforeArchiveFilter);
  // Return to the penultimate page so the stale previous-page request remains valid.
  await a.locator("#first-files").click();await wait(a,"انجام شد");for(let i=1;i<pages-1;i++){await a.locator("#more-files").click();await wait(a,"انجام شد");}assert.deepEqual(await pageIDs(),prior);
  await call("file/create",{space:space.id,term:term.id,expectedRevision:listRev,expectedTermRevision:corrected.termRevision,name:"Synthetic concurrent file page"},mgr);
  await a.locator("#previous-files").click();await wait(a,"اطلاعات تغییر کرده");assert.equal((await pageIDs()).length,0);assert.equal(await a.locator("#file-search").inputValue(),"");assert.equal(await a.locator("#details").isVisible(),false);
  await a.locator("#logout").click();await wait(a,"خروج انجام شد");assert.ok(!(await managerContext.cookies()).some(c=>c.name==="__Host-vahedchi-research"));
  await managerContext.close();await repContext.close();
  console.log("Actual scoped functional browser: manager/representative discovery, file/catalog/demand, stale and revoked denial, student PNG/education XLSX downloads and logout passed.");
 }finally{if(browser)await browser.close();if(renderer)await renderer.close();proxy.closeAllConnections();if(proxy.listening)await new Promise(ok=>proxy.close(ok));await stop();}
};
