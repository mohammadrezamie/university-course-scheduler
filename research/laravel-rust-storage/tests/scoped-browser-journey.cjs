"use strict";
// Local HTTPS gateway for synthetic functional UI only. Never serve on a public host.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),https=require("node:https"),{spawnSync}=require("node:child_process"),{once}=require("node:events"),{chromium}=require("playwright");
const {createScopedExportHandler}=require("../../../src/scoped-export-http.cjs"),{pngSize}=require("../../../src/scoped-student-png.cjs");
const {credits100,nullableInt,splitComponents,planDeltas,parseRuleWindows,shiftTemplate}=require("../browser/client");
const {educationFiles}=require("../../../src/scoped-export-bridge"),{verifyEducationDownload}=require("./scoped-report-workbook.cjs");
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
 const staticFiles=new Map([["/",[path.join(browserRoot,"index.html"),"text/html; charset=utf-8"]],...["client.js","ui.js","style.css"].map(n=>["/rehearsal/"+n,[path.join(browserRoot,n),n.endsWith(".js")?"text/javascript; charset=utf-8":"text/css; charset=utf-8"]]),...["vahedchi-icon.svg","aidarc.webp","azad-university.webp","science-research-branch.webp","takin.webp","takinpro.webp","takintech.webp"].map(n=>["/assets/branding/"+n,[path.join(assets,"branding",n),n.endsWith(".svg")?"image/svg+xml":"image/webp"]]),["/assets/fonts/estedad/Estedad-variable.woff2",[path.join(assets,"fonts/estedad/Estedad-variable.woff2"),"font/woff2"]]]);
 const typedDir=process.env.VAHEDCHI_TYPED_UI_DIR;if(typedDir){for(const [name,type] of [["typed-views.js","text/javascript; charset=utf-8"],["typed-views.css","text/css; charset=utf-8"]]){const file=path.join(typedDir,name);assert.ok(fs.statSync(file).isFile());staticFiles.set("/rehearsal/"+name,[file,type]);}}
 const routes=new Set(["/research/v1/auth/login","/research/v1/auth/logout",...["auth/accept-invitation","workspace/create","workspace/members/page","term/publish","term/archive","invite","revoke","account/page","account/read","account/change","grant-existing","workspace/page","term/page","files","file/read","file/create","catalog/page","catalog/detail","catalog/copy","catalog/course/change","catalog/instructor/change","catalog/course/create","catalog/instructor/create","demand/page","demand/save","evaluation/read","evaluation/save","report/snapshot","report/details/read","report/details/save","teaching/context/read","history","offering/page","offering/read","offering/create","offering/components","teaching/context/create","teaching/rules/read","teaching/rules/create","teaching/rules/change","teaching/policy/read","teaching/policy/save","teaching/sessions","teaching/session/create","teaching/session/edit","teaching/session/change","plan/preview","plan/apply","file/change"].map(r=>"/scoped/v1/"+r)]);
 const observations=[];let browser,renderer,handle;
 const response=(res,code,body,type="application/json")=>{res.writeHead(code,{"content-type":type,"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});res.end(body);};
 const upstream=(route,body,headers)=>new Promise((resolve,reject)=>{const h={host:"example.invalid",origin:"https://example.invalid",accept:"application/json","content-type":"application/json","content-length":Buffer.byteLength(body)};if(headers.cookie)h.cookie=headers.cookie;const req=http.request({hostname:"127.0.0.1",port:getPort(),path:route,method:"POST",headers:h,timeout:10000},r=>{let chunks=[],size=0;r.on("data",b=>{size+=b.length;if(size>8*1024*1024)r.destroy(Error("response bound"));else chunks.push(b);});r.on("error",reject);r.on("end",()=>resolve({status:r.statusCode,headers:r.headers,body:Buffer.concat(chunks)}));});req.on("error",reject);req.on("timeout",()=>req.destroy(Error("timeout")));req.end(body);});
 const proxy=https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)},async(req,res)=>{
  try{if(handle&&await handle(req,res))return;if(req.headers.host!=="example.invalid")return response(res,404,"{}");
   if(req.method==="GET"&&staticFiles.has(req.url)){const [file,type]=staticFiles.get(req.url);const bytes=fs.readFileSync(file);if(typedDir&&req.url==="/"){const original=bytes.toString("utf8"),html=original.replace('<script defer src="/rehearsal/ui.js"></script>','<link rel="stylesheet" href="/rehearsal/typed-views.css"><script defer src="/rehearsal/typed-views.js"></script><script defer src="/rehearsal/ui.js"></script>');assert.notEqual(html,original,"Typed asset injection anchor changed");return response(res,200,html,type);}return response(res,200,bytes,type);}
   if(req.method!=="POST"||req.headers.origin!=="https://example.invalid"||req.headers["content-type"]!=="application/json")return response(res,403,"{}");
   if(!routes.has(req.url))return response(res,404,"{}");
   let parts=[],size=0;for await(const b of req){size+=b.length;if(size>64*1024)return response(res,413,"{}");parts.push(b);}const body=Buffer.concat(parts);
   const result=await upstream(req.url,body,req.headers);observations.push({path:req.url,status:result.status});if(result.status===200)assert.equal(result.headers["cache-control"],"no-store");const headers={"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"};if(result.headers["set-cookie"])headers["set-cookie"]=result.headers["set-cookie"];res.writeHead(result.status,headers);res.end(result.body);
  }catch{if(!res.headersSent)response(res,500,"{}");else res.destroy();}
 });
 try{
  renderer=await chromium.launch({headless:true});handle=createScopedExportHandler({backendPort:getPort(),browser:renderer,syntheticOnly:true});proxy.requestTimeout=15000;proxy.headersTimeout=10000;
  proxy.listen(0,"127.0.0.1");await once(proxy,"listening");browser=await chromium.launch({headless:true,args:["--no-proxy-server","--host-resolver-rules=MAP example.invalid 127.0.0.1:"+proxy.address().port]});
  const managerContext=await browser.newContext({ignoreHTTPSErrors:true,acceptDownloads:true}),repContext=await browser.newContext({ignoreHTTPSErrors:true,acceptDownloads:true});
  const a=await managerContext.newPage(),b=await repContext.newPage();const wait=async(page,txt)=>{try{await page.locator("#status").filter({hasText:txt}).waitFor();}catch(e){const state=await page.locator("#status").getAttribute("data-state").catch(()=>null);throw Error("Synthetic browser expected status "+txt+"; state="+state+"; recent HTTP route/status="+JSON.stringify(observations.slice(-8)),{cause:e});}};
  async function loginUI(page,user,pass){await page.goto("https://example.invalid/");await page.locator("#signin input[name=username]").fill(user);await page.locator("#signin input[name=secret]").fill(pass);await page.locator("#signin button").click();await wait(page,"ورود موفق");assert.equal(await page.locator("#spaces option").count(),2);assert.ok(!(await page.locator("#spaces").textContent()).includes(other.name));assert.equal(await page.locator("#signin input[name=secret]").inputValue(),"");}
  async function select(page,id){await page.locator("#spaces").selectOption(space.id);await page.locator("#terms option[value='"+term.id+"']").waitFor({state:"attached"});await page.locator("#terms").selectOption(term.id);if(id){await page.locator("#files option[value='"+id+"']").waitFor({state:"attached"});await page.locator("#files").selectOption(id);await page.locator("#details").waitFor();await wait(page,"انجام شد");}else await wait(page,"انجام شد");}
  const submit=async(page,form,values,msg)=>{for(const [name,value] of Object.entries(values)){const input=page.locator("#"+form+" [name="+name+"]");if(await input.evaluate(e=>e.tagName==="SELECT"))await input.selectOption(value);else await input.fill(value);}await page.locator("#"+form+" button:not([type=button])").click();await wait(page,msg);};
  // Root UI in a separate cookie context, never impersonating a manager; invitation secrets never captured.
  // Actual rendered accessibility checks, not a claim of full WCAG conformance.
  async function checkSurface(page,kind,selector){
   const initial=page.viewportSize();await page.emulateMedia({reducedMotion:"reduce"});
   for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});await page.locator(selector).scrollIntoViewIfNeeded();
    const evidence=await page.evaluate(async({selector,kind})=>{
     await document.fonts.ready;const el=document.querySelector(selector);
     const parse=s=>{const m=s.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);return m?[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]:null;};
     const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
     const bg=e=>{for(let x=e;x;x=x.parentElement){const c=parse(getComputedStyle(x).backgroundColor);if(c&&c[3]===1)return c;}return [255,255,255,1];};
     const controls=[...el.querySelectorAll("button:not(:disabled), input:not(:disabled):not([type=checkbox]), select:not(:disabled)")].filter(x=>x.getClientRects().length);
     const buttons=controls.filter(x=>x.tagName==="BUTTON");const ratios=buttons.map(x=>{const f=parse(getComputedStyle(x).color),b=bg(x);if(!f)return 0;const a=lum(f),z=lum(b);return (Math.max(a,z)+.05)/(Math.min(a,z)+.05);});
     return {rtl:document.documentElement.dir==="rtl",lang:document.documentElement.lang,font:document.fonts.check("16px Estedad"),overflow:document.documentElement.scrollWidth>innerWidth+2,marks:[...document.querySelectorAll("header img,footer img")].every(i=>i.complete&&i.naturalWidth>0),markCount:document.querySelectorAll("header img,footer img").length,minButtonContrast:ratios.length?Math.min(...ratios):null,targets:buttons.every(x=>x.getBoundingClientRect().height>=44),motion:buttons.every(x=>getComputedStyle(x).transitionDuration.split(",").every(v=>parseFloat(v)===0)),labels:controls.every(x=>x.tagName==="BUTTON"?!!x.textContent.trim():!!x.labels?.length)};
    },{selector,kind});
    assert.equal(evidence.rtl,true);assert.equal(evidence.lang,"fa");assert.equal(evidence.font,true);assert.equal(evidence.overflow,false,kind+" document overflow at "+width);assert.equal(evidence.marks,true);assert.equal(evidence.markCount,8);assert.ok(evidence.minButtonContrast===null||evidence.minButtonContrast>=4.5,kind+" enabled button contrast at "+width+": "+evidence.minButtonContrast);assert.equal(evidence.targets,true);assert.equal(evidence.motion,true);assert.equal(evidence.labels,true);
    if(process.env.VAHEDCHI_REPORT_ARTIFACTS){fs.mkdirSync(process.env.VAHEDCHI_REPORT_ARTIFACTS,{recursive:true});assert.equal(await page.locator("#one-time-secret").isVisible(),false);await page.screenshot({path:path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"ui-"+kind+"-"+width+".png")});}
   }if(initial)await page.setViewportSize(initial);await page.emulateMedia({reducedMotion:"no-preference"});
  }
  const rc=await browser.newContext({ignoreHTTPSErrors:true}),rp=await rc.newPage();
  try{
   await rp.goto("https://example.invalid/");await checkSurface(rp,"landing","#signin");await rp.keyboard.press("Tab");assert.equal(await rp.locator(".skip").evaluate(e=>e===document.activeElement),true);await rp.keyboard.press("Enter");assert.equal(await rp.locator("#main").evaluate(e=>e===document.activeElement),true);await rp.locator("#signin [name=username]").fill("root");await rp.locator("#signin [name=secret]").fill(secret);await rp.locator("#signin button").click();await wait(rp,"ورود موفق");assert.equal(await rp.locator("#root-admin").isVisible(),true);assert.equal(await rp.locator("#file-choice").isVisible(),false);assert.equal(await rp.locator("#details").isVisible(),false);await checkSurface(rp,"root","#root-admin");
   await submit(rp,"create-workspace",{name:"Synthetic root UI workspace"},"فضا ایجاد شد");await rp.locator("#refresh").click();await wait(rp,"انجام شد");const newSpace=await rp.locator("#spaces option").filter({hasText:"Synthetic root UI workspace"}).getAttribute("value");assert.ok(newSpace);await rp.locator("#spaces").selectOption(newSpace);await wait(rp,"انجام شد");
   await submit(rp,"publish-term",{name:"Synthetic root UI term"},"نیمسال ایجاد شد");await rp.locator("#first-terms").click();await wait(rp,"انجام شد");const rootTerm=await rp.locator("#terms option").filter({hasText:"Synthetic root UI term"}).getAttribute("value");assert.ok(rootTerm);await rp.locator("#terms").selectOption(rootTerm);await wait(rp,"انجام شد");assert.equal(await rp.locator("#details").isVisible(),false);rp.once("dialog",d=>d.accept());await rp.locator("#archive-term").click();await wait(rp,"نیمسال بایگانی شد");
   await submit(rp,"invite-member",{name:"Synthetic delegated UI manager",role:"manager"},"دعوت ایجاد شد");const issued={username:await rp.locator("#one-time-user").inputValue(),invitation:await rp.locator("#one-time-value").inputValue()};assert.ok(issued.username&&issued.invitation);await rp.locator("#dismiss-secret").click();assert.equal(await rp.locator("#one-time-value").inputValue(),"");
   const ic=await browser.newContext({ignoreHTTPSErrors:true}),ip=await ic.newPage(),pw=require("node:crypto").randomBytes(24).toString("base64url");
   try{await ip.goto("https://example.invalid/");await ip.locator("#accept-panel summary").click();await submit(ip,"accept-invite",{username:issued.username,invitation:issued.invitation,password:pw,confirm:pw},"حساب فعال شد");assert.equal(await ip.locator("#accept-invite [name=invitation]").inputValue(),"");await loginUI(ip,issued.username,pw);await ip.locator("#spaces").selectOption(newSpace);await wait(ip,"انجام شد");assert.equal(await ip.locator("#root-admin").isVisible(),false);assert.equal(await ip.locator("#member-admin").isVisible(),true);assert.equal(await ip.locator("#invite-member [name=role] option[value=manager]").isDisabled(),true);
    await submit(ip,"invite-member",{name:"Synthetic representative created by manager",role:"representative"},"دعوت ایجاد شد");await ip.locator("#dismiss-secret").click();await ip.locator("#members-first").click();await wait(ip,"اعضا خوانده شدند");const target=await ip.locator("#revoke-member option").filter({hasText:"Synthetic representative created by manager"}).getAttribute("value");assert.ok(target);await ip.locator("#revoke-member").selectOption(target);ip.once("dialog",d=>d.accept());await ip.locator("#member-revoke").click();await wait(ip,"عضویت لغو شد");await ip.locator("#logout").click();await wait(ip,"خروج انجام شد");
   }finally{await ic.close();}
   await rp.locator("#account-first").click();await wait(rp,"حساب‌ها خوانده شدند");if(typedDir)assert.equal(await rp.locator("#admin-accounts").getAttribute("data-renderer"),"react");const account=await rp.locator("#admin-account option").filter({hasText:issued.username}).getAttribute("value");assert.ok(account);await rp.locator("#admin-account").selectOption(account);await rp.locator("#account-read").click();await wait(rp,"حساب خوانده شد");rp.once("dialog",d=>d.accept());await rp.locator("#account-disable").click();await wait(rp,"حساب تغییر کرد");await rp.locator("#account-first").click();await wait(rp,"حساب‌ها خوانده شدند");await rp.locator("#admin-account").selectOption(account);await rp.locator("#account-read").click();await wait(rp,"حساب خوانده شد");assert.equal(await rp.locator("#account-enable").isEnabled(),true);rp.once("dialog",d=>d.accept());await rp.locator("#account-enable").click();await wait(rp,"حساب تغییر کرد");
   await rp.locator("#logout").click();await wait(rp,"خروج انجام شد");assert.equal(await rp.locator("#admin-panel").isVisible(),false);assert.equal(await rp.locator("#admin-accounts tr").count(),0);
  }finally{await rc.close();}

  await loginUI(a,g.username,password);await select(a);await checkSurface(a,"manager-scope","#workspace");
  await submit(a,"new-file",{name:"Synthetic UI file"},"پرونده ثبت شد");const id=await a.locator("#files").inputValue();assert.ok(id);
  await submit(a,"new-course",{code:"001",name:"Synthetic UI mixed course",theory:"۱٫۵",practical:"۰٫۵"},"درس ثبت شد");
  await submit(a,"new-teacher",{name:"Synthetic UI teacher",cap:"5"},"استاد ثبت شد");const course=await a.locator("#demand select option").nth(1).getAttribute("value");assert.ok(course);
  // Explicit versioned catalog edits before demand/assignment; retain stable course identity.
  await a.locator("#catalog-course-editor summary").click();await a.locator("#edit-course [name=id]").selectOption(course);await a.locator("#course-read").click();await wait(a,"رکورد خوانده شد");assert.equal(await a.locator("#edit-course [name=code]").inputValue(),"001");await a.locator("#edit-course [name=major]").fill("Synthetic program");await a.locator("#edit-course [name=aliasTitle]").fill("Synthetic prior title");await a.locator("#edit-course [name=aliasCurriculum]").fill("Synthetic prior curriculum");await a.locator("#edit-course [name=aliasFrom]").fill("۱۴۰۱");await a.locator("#edit-course [name=confirm]").check();await a.locator("#course-change").click();await wait(a,"اصلاح درس ثبت شد");
  await a.locator("#edit-course [name=id]").selectOption(course);await a.locator("#course-read").click();await wait(a,"رکورد خوانده شد");assert.equal(await a.locator("#edit-course [name=major]").inputValue(),"Synthetic program");assert.match(await a.locator("#course-aliases").textContent(),/Synthetic prior title/);assert.match(await a.locator("#course-aliases").textContent(),/در انتظار بررسی/);
  await a.locator("#catalog-instructor-editor summary").click();const editTeacher=await a.locator("#edit-instructor [name=id] option").nth(1).getAttribute("value");await a.locator("#edit-instructor [name=id]").selectOption(editTeacher);await a.locator("#instructor-read").click();await wait(a,"رکورد خوانده شد");await a.locator("#edit-instructor [name=department]").fill("Synthetic department");await a.locator("#edit-instructor [name=confirm]").check();await a.locator("#instructor-change").click();await wait(a,"اصلاح استاد ثبت شد");await a.locator("#edit-instructor [name=id]").selectOption(editTeacher);await a.locator("#instructor-read").click();await wait(a,"رکورد خوانده شد");assert.equal(await a.locator("#edit-instructor [name=department]").inputValue(),"Synthetic department");
  await submit(a,"demand",{course,requested:"2"},"تقاضا ثبت شد");
  await loginUI(b,rep.username,repPassword);await select(b,id);assert.ok((await b.locator("#courses").textContent()).includes("Synthetic UI mixed course"));
  await submit(b,"demand",{course,requested:"۰"},"تقاضا ثبت شد");
  await submit(a,"demand",{course,requested:"4"},"اطلاعات تغییر کرده");assert.equal(await a.locator("#details").isVisible(),false);assert.equal(await a.locator("#courses tr").count(),0);assert.equal(await a.locator("#demand input[name=requested]").inputValue(),"");
  assert.ok(observations.some(x=>x.path==="/scoped/v1/demand/save"&&x.status===409));
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,id);assert.match(await a.locator("#courses tr").textContent(),/0/);
  const read=await call("file/read",{space:space.id,term:term.id,id},mgr),stamp={space:space.id,term:term.id,file:id,expectedRevision:read.revision,expectedTermRevision:read.termRevision,expectedFileRevision:read.file.revision};
  const teachers=await call("catalog/page",{stamp,kind:"instructor",limit:10,after:null},mgr);assert.equal(teachers.items.length,1);const demand=await call("demand/page",{stamp,limit:10,after:null},mgr);assert.equal(demand.items[0].requested,0);assert.equal(demand.items[0].demandRevision,2);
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
  await submit(a,"manual-session",{component,instructor:teacher,room,day:"0",start:"08:00",end:"10:35"},"جلسه ثبت شد");
  const sessionId=await a.locator("#edit-session [name=id] option").nth(1).getAttribute("value");assert.ok(sessionId);
  const pickSession=async(id=sessionId)=>{await a.locator("#edit-session [name=id]").selectOption(id);};
  await pickSession();await a.locator("#session-lock").click();await wait(a,"وضعیت جلسه ثبت شد");await pickSession();assert.equal(await a.locator("#session-edit").isDisabled(),true);
  await a.locator("#session-unlock").click();await wait(a,"وضعیت جلسه ثبت شد");await pickSession();
  await submit(a,"edit-session",{id:sessionId,instructor:teacher,room,day:"1",start:"08:00",end:"10:35"},"جلسه ویرایش شد");
  await pickOffering();await submit(a,"auto-plan",{newGroups:"1"},"پیشنهاد آماده است");const proposal=await a.locator("#proposals option").nth(1).getAttribute("value");assert.ok(proposal);await a.locator("#proposals").selectOption(proposal);await a.locator("#apply-plan").click();await wait(a,"پیشنهاد ثبت شد");
  assert.equal(await a.locator("#sessions tr").count(),2);
  // Actual education metadata entry and student-safe separation, including explicit zero and leading zeros.
  await a.locator("#education-editor summary").click();
  const readMeta=async(kind,entity)=>{await a.locator("#report-detail [name=kind]").selectOption(kind);if(entity)await a.locator("#report-detail [name=entity]").selectOption(entity);await a.locator("#report-detail-read").click();await wait(a,"اطلاعات آموزش خوانده شد");};
  await readMeta("header");await submit(a,"report-detail",{major:"Synthetic major",degree:"Bachelor",track:"Synthetic track",programCode:"0017",headName:"Synthetic head"},"اطلاعات آموزش ثبت شد");
  await readMeta("offering",offering);await submit(a,"report-detail",{notes:"SYNTHETIC_OFFICE_ONLY",examDate:"1405/10/20",examTime:"09:30",groupNumber:"007"},"اطلاعات آموزش ثبت شد");
  await readMeta("session",sessionId);await submit(a,"report-detail",{givenName:"Synthetic given",familyName:"Synthetic family"},"اطلاعات آموزش ثبت شد");
  await readMeta("pending",course);await submit(a,"report-detail",{notes:"Synthetic pending",capacity:"0"},"اطلاعات آموزش ثبت شد");
  const latest=await call("file/read",{space:space.id,term:term.id,id},mgr),pin={space:space.id,term:term.id,file:id,expectedRevision:latest.revision,expectedTermRevision:latest.termRevision,expectedFileRevision:latest.file.revision};
  const official=await call("report/snapshot",{...pin,audience:"education"},mgr),studentSafe=await call("report/snapshot",{...pin,audience:"student"},mgr);
  assert.equal(official.header.programCode,"0017");assert.equal(official.header.headName,"Synthetic head");
  assert.ok(JSON.stringify(official).includes("SYNTHETIC_OFFICE_ONLY"));assert.ok(!JSON.stringify(studentSafe).includes("SYNTHETIC_OFFICE_ONLY"));assert.ok(!JSON.stringify(studentSafe).includes("Synthetic head"));
  const pendingMeta=(await call("report/details/read",{stamp:pin,kind:"pending",entity:course},mgr)).record;assert.equal(pendingMeta.fields.capacity,0);
  assert.equal(official.offerings.find(x=>x.id===offering).details.examTime,"09:30");assert.equal(official.offerings.find(x=>x.id===offering).sessions.find(x=>x.id===sessionId).details.familyName,"Synthetic family");
  const ctx=await call("teaching/context/read",{stamp:pin},mgr),at={space:space.id,term:term.id,context:ctx.context.id,expectedRevision:latest.revision,expectedTermRevision:latest.termRevision};
  const sessions=await call("teaching/sessions",{...at,limit:10,after:null},mgr);assert.equal(sessions.items.length,2);assert.equal(sessions.totalPhysicalOccupiedMinutes,310);
  const original=sessions.items.find(x=>x.id===sessionId),clone=sessions.items.find(x=>x.id!==sessionId);assert.equal(original.day,1);assert.equal(original.revision,4);assert.equal(clone.day,0);assert.ok(sessions.items.every(x=>x.policyTiming.teachingMinutes===125&&x.policyTiming.occupiedMinutes===155));
  const readback=await call("evaluation/read",{stamp:pin,instructor:teacher,course},mgr);assert.equal(readback.directScore,80);const progress=await call("demand/page",{stamp:pin,limit:10,after:null},mgr);assert.equal(progress.items[0].draftGroups,2);assert.equal(progress.items[0].remainingDraftGroups,0);
  await a.locator("#report").click();await wait(a,"گزارش پیش‌نویس دریافت شد");
  assert.equal(await a.locator("#agenda").isVisible(),true);if(typedDir){assert.equal(await a.locator("#agenda-grid").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#agenda-list").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#overview-metrics").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#courses").getAttribute("data-renderer"),"react");assert.equal(await a.locator("#teachers").getAttribute("data-renderer"),"react");}assert.equal(await a.locator("#agenda-grid .agenda-col").count(),7);assert.ok(await a.locator("#agenda-list li").count()>=7);await a.locator("#agenda-day").selectOption("0");assert.equal(await a.locator("#agenda-grid .agenda-col").count(),1);await a.locator("#agenda-day").selectOption("all");await checkSurface(a,"manager-agenda","#agenda");const instructorOptions=await a.locator("#agenda-instructor option").allTextContents();assert.ok(instructorOptions.length>1);await a.locator("#agenda-instructor").selectOption({index:1});assert.ok(await a.locator("#agenda-list li strong").count()>0);await a.locator("#agenda-instructor").selectOption("");await a.locator("#report-summary").filter({hasText:"2 جلسه"}).waitFor();
  // Responsive visual/keyboard evidence uses synthetic data only and retains all original routes.
  const oldViewport=a.viewportSize();for(const width of [320,390,768,1440]){await a.setViewportSize({width,height:900});await a.locator("#overview").scrollIntoViewIfNeeded();assert.equal(await a.locator("footer img").count(),7);assert.equal(await a.locator("#overview-metrics > div").count(),4);assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),"Unexpected document horizontal overflow at "+width);await a.locator("#agenda-heading").scrollIntoViewIfNeeded();await a.locator(".timeline-scroll").focus();assert.equal(await a.locator(".timeline-scroll").evaluate(e=>e===document.activeElement),true);if(process.env.VAHEDCHI_REPORT_ARTIFACTS){fs.mkdirSync(process.env.VAHEDCHI_REPORT_ARTIFACTS,{recursive:true});await a.screenshot({path:path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"workspace-agenda-"+width+".png")});}}if(oldViewport)await a.setViewportSize(oldViewport);
  for(const [button,name] of [["png","vahedchi-student-r"+latest.revision+".png"],["mobile-png","vahedchi-student-r"+latest.revision+".zip"],["xlsx","vahedchi-education-r"+latest.revision+".xlsx"]]){const event=a.waitForEvent("download");await a.locator("#"+button).click();const d=await event;assert.equal(d.suggestedFilename(),name);assert.equal(await d.failure(),null);const bytes=fs.readFileSync(await d.path());if(button==="png")assert.ok(pngSize(bytes).width>=1800);else if(button==="xlsx"){const sheet=verifyEducationDownload(bytes,educationFiles(official).xlsx());for(const value of ["0017","007","09:30","Synthetic family","Synthetic given","SYNTHETIC_OFFICE_ONLY"])assert.ok(sheet.includes(value),value);if(process.env.VAHEDCHI_REPORT_ARTIFACTS){fs.mkdirSync(process.env.VAHEDCHI_REPORT_ARTIFACTS,{recursive:true});fs.writeFileSync(path.join(process.env.VAHEDCHI_REPORT_ARTIFACTS,"browser-edited-education.xlsx"),bytes);}}else assert.deepEqual([...bytes.slice(0,4)],[80,75,3,4]);await wait(a,"فایل دریافت شد");}
  // Lock/unlock changes the identity signature: historical names must not silently project.
  await pickSession();await a.locator("#session-lock").click();await wait(a,"وضعیت جلسه ثبت شد");await pickSession();await a.locator("#session-unlock").click();await wait(a,"وضعیت جلسه ثبت شد");
  await readMeta("session",sessionId);assert.equal(await a.locator("#report-detail-save").isDisabled(),true);assert.equal(await a.locator("#report-stale-label").isVisible(),true);await a.locator("#report-detail [name=confirmStale]").check();assert.equal(await a.locator("#report-detail-save").isEnabled(),true);await submit(a,"report-detail",{givenName:"Synthetic revised given",familyName:"Synthetic revised family"},"اطلاعات آموزش ثبت شد");
  await pickSession(clone.id);a.once("dialog",d=>d.accept());await a.locator("#session-cancel").click();await wait(a,"وضعیت جلسه ثبت شد");
  await a.locator("#history").click();await wait(a,"تاریخچه خوانده شد");assert.match(await a.locator("#history-list").textContent(),/editDraftSession/);assert.match(await a.locator("#history-list").textContent(),/cancelDraftSession/);
  a.once("dialog",d=>d.accept());await a.locator("#archive").click();await wait(a,"پرونده بایگانی شد");assert.equal(await a.locator("#new-course button").isDisabled(),true);await a.locator("#edit-course [name=id]").selectOption(course);await a.locator("#course-read").click();await wait(a,"رکورد خوانده شد");assert.equal(await a.locator("#course-change").isDisabled(),true);await readMeta("header");assert.equal(await a.locator("#report-detail-save").isDisabled(),true);
  await a.locator("#report").click();await wait(a,"گزارش پیش‌نویس دریافت شد");await a.locator("#report-summary").filter({hasText:"1 جلسه"}).waitFor();
  const archived=await call("file/read",{space:space.id,term:term.id,id},mgr);assert.equal(archived.file.archived,true);const rev=archived.revision;
  await call("revoke",{space:space.id,target:rep.membership.actor,expectedRevision:rev},mgr);
  assert.equal(await b.locator("#root-admin").isVisible(),false);assert.equal(await b.locator("#member-admin").isVisible(),false);await b.locator("#new-course input[name=name]").fill("Synthetic unsaved private input");await b.locator("#report").click();await wait(b,"دسترسی برقرار نیست");assert.equal(await b.locator("#details").isVisible(),false);assert.equal(await b.locator("#courses tr").count(),0);assert.equal(await b.locator("#agenda-list li").count(),0);assert.equal(await b.locator("#overview-metrics > div").count(),0);assert.equal(await b.locator("#new-course input[name=name]").inputValue(),"");
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(await a.evaluate(()=>document.cookie.includes("__Host-vahedchi-research")),false);
  // A second file with more than one real page, independent catalog/demand cursors,
  // then a concurrent revision change while page two is selected.
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a);await submit(a,"new-file",{name:"Synthetic explicit reuse destination"},"پرونده ثبت شد");const reuseTarget=await a.locator("#files").inputValue();assert.notEqual(reuseTarget,id);
  await a.locator("#reuse-editor summary").click();await a.locator("#reuse-form [name=term]").selectOption(term.id);await a.locator("#reuse-files").click();await wait(a,"مبدأ خوانده شد");await a.locator("#reuse-form [name=source]").selectOption(id);await a.locator("#reuse-read").click();await wait(a,"فهرست مبدأ خوانده شد");await a.locator("#reuse-form [name=courses]").selectOption(course);await a.locator("#reuse-form [name=instructors]").selectOption(teacher);await a.locator("#reuse-preview").click();await wait(a,"پیش‌نمایش انتقال آماده شد");assert.equal(await a.locator("#reuse-records li").count(),2);await a.locator("#reuse-form [name=confirm]").check();await a.locator("#reuse-apply").click();await wait(a,"انتقال ثبت شد");assert.equal(await a.locator("#courses tr").count(),1);assert.equal(await a.locator("#teachers li").count(),1);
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
  // Explicit two-file draft delivery; identity, capacity and physical session remain separate.
  let cur=await call("file/read",{space:space.id,term:term.id,id:large.file.id},mgr);
  const make=async name=>{const f=await call("file/create",{space:space.id,term:term.id,expectedRevision:cur.revision,expectedTermRevision:cur.termRevision,name},mgr);cur={...cur,revision:f.revision};return f.file;};
  const left=await make("Synthetic shared A"),right=await make("Synthetic shared B");
  const add=async(f,code)=>{const v=await call("catalog/course/create",{stamp:{space:space.id,term:term.id,file:f.id,expectedRevision:cur.revision,expectedTermRevision:cur.termRevision,expectedFileRevision:f.revision},code,name:"Synthetic "+code,theory100:100,practical100:0},mgr);cur={...cur,revision:v.revision};f.revision=v.fileRevision;return v.course.id;};
  const ca=await add(left,"SH-A"),cb=await add(right,"SH-B");
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,left.id);
  await submit(a,"new-teacher",{name:"Synthetic shared teacher",cap:"4"},"استاد ثبت شد");
  const readPeer=async()=>{await a.locator("#peer-files").click();await wait(a,"انجام شد");await a.locator("#peer-file").selectOption(right.id);await wait(a,"پرونده دوم خوانده شد");};
  await readPeer();
  await submit(a,"shared-offering",{main:ca,other:cb,capacity:"30",seats:"12",otherSeats:"18",program:"A",cohort:"A",otherProgram:"B",otherCohort:"B"},"گروه مشترک ثبت شد");
  await readPeer();await submit(a,"shared-context",{name:"Shared room context",room:"Shared room",capacity:"30"},"محیط مشترک ثبت شد");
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
  await a.locator("#batch-plan [name=targets]").selectOption([splitId,localId]);await submit(a,"batch-plan",{newGroups:"0"},"پیشنهاد آماده است");
  const prop=await a.locator("#proposals option").nth(1).getAttribute("value");assert.ok(prop);await a.locator("#proposals").selectOption(prop);await a.locator("#apply-plan").click();await wait(a,"پیشنهاد ثبت شد");
  const la=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr),lb=await call("file/read",{space:space.id,term:term.id,id:bb.id},mgr),p2={space:space.id,term:term.id,expectedRevision:la.revision,expectedTermRevision:la.termRevision};
  const split=await call("offering/read",{...p2,id:splitId},mgr);assert.equal(split.offering.components.length,2);assert.ok(split.offering.components.every(x=>x.activeDraftSessions===1));
  assert.deepEqual(split.offering.components.map(x=>[x.theory100,x.practical100,x.participants.length]).sort(),[[0,50,1],[100,0,2]]);
  assert.equal(la.file.revision,preA.file.revision+3);assert.equal(lb.file.revision,preB.file.revision+2);
  const localRead=await call("offering/read",{...p2,id:localId},mgr);assert.equal(localRead.offering.components[0].activeDraftSessions,1);
  for(const [f,n] of [[la.file,1],[lb.file,2]]){const v=await call("report/snapshot",{...p2,file:f.id,expectedFileRevision:f.revision,audience:"student"},mgr);assert.equal(v.offerings.find(x=>x.id===splitId).sessions.length,n);assert.equal(v.offerings.length,f.id===aa.id?2:1);assert.equal(v.publicationAllowed,false);}
  // Correct the previously checked rule after planning without losing eligible links.
  assert.equal(await a.locator("#append-policy button").isDisabled(),true);
  const ruleAt={...p2,context:beforePolicyCtx.context.id,instructorFile:aa.id,instructor:ti};
  const oldRule=(await call("teaching/rules/read",ruleAt,mgr)).rules;
  await a.locator("#edit-rule [name=instructor]").selectOption(ti);await a.locator("#edit-rule-read").click();await wait(a,"شرایط فعلی خوانده شد");
  assert.equal(await a.locator("#edit-rule [name=remove] option").count(),2);
  await a.locator("#edit-rule [name=confirm]").check();await submit(a,"edit-rule",{cap:"300"},"اصلاح شرایط ثبت شد");
  const corrected=await call("file/read",{space:space.id,term:term.id,id:aa.id},mgr),newRule=(await call("teaching/rules/read",{...ruleAt,expectedRevision:corrected.revision},mgr)).rules;
  assert.deepEqual(newRule.eligible,oldRule.eligible);assert.deepEqual(newRule.availability,oldRule.availability);assert.equal(newRule.maxOccupiedMinutes,300);
  await a.locator("#logout").click();await wait(a,"خروج انجام شد");assert.ok(!(await managerContext.cookies()).some(c=>c.name==="__Host-vahedchi-research"));
  await managerContext.close();await repContext.close();
  console.log("Actual scoped functional browser: manager/representative discovery, file/catalog/demand, stale and revoked denial, student PNG/education XLSX downloads and logout passed.");
 }finally{if(browser)await browser.close();if(renderer)await renderer.close();proxy.closeAllConnections();if(proxy.listening)await new Promise(ok=>proxy.close(ok));await stop();}
};
