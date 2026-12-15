"use strict";
// Local HTTPS gateway for synthetic functional UI only. Never serve on a public host.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),https=require("node:https"),{spawnSync}=require("node:child_process"),{once}=require("node:events"),{chromium}=require("playwright");
const {createScopedExportHandler}=require("../../../src/scoped-export-http.cjs"),{pngSize}=require("../../../src/scoped-student-png.cjs");
const {credits100,nullableInt}=require("../browser/client");
module.exports=async function journey({temp,cli,start,stop,post,login,acceptFixture,getPort}){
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
 const routes=new Set(["/research/v1/auth/login","/research/v1/auth/logout",...["workspace/page","term/page","files","file/read","file/create","catalog/page","catalog/course/create","catalog/instructor/create","demand/page","demand/save","evaluation/read","evaluation/save","report/snapshot","teaching/context/read","history","offering/page","offering/read","offering/create","offering/components","teaching/context/create","teaching/rules/read","teaching/rules/create","teaching/rules/change","teaching/policy/read","teaching/policy/save","teaching/sessions","teaching/session/create","teaching/session/edit","teaching/session/change","plan/preview","plan/apply","file/change"].map(r=>"/scoped/v1/"+r)]);
 const observations=[];let browser,renderer,handle;
 const response=(res,code,body,type="application/json")=>{res.writeHead(code,{"content-type":type,"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer","content-security-policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});res.end(body);};
 const upstream=(route,body,headers)=>new Promise((resolve,reject)=>{const h={host:"example.invalid",origin:"https://example.invalid",accept:"application/json","content-type":"application/json","content-length":Buffer.byteLength(body)};if(headers.cookie)h.cookie=headers.cookie;const req=http.request({hostname:"127.0.0.1",port:getPort(),path:route,method:"POST",headers:h,timeout:10000},r=>{let chunks=[],size=0;r.on("data",b=>{size+=b.length;if(size>8*1024*1024)r.destroy(Error("response bound"));else chunks.push(b);});r.on("error",reject);r.on("end",()=>resolve({status:r.statusCode,headers:r.headers,body:Buffer.concat(chunks)}));});req.on("error",reject);req.on("timeout",()=>req.destroy(Error("timeout")));req.end(body);});
 const proxy=https.createServer({key:fs.readFileSync(key),cert:fs.readFileSync(cert)},async(req,res)=>{
  try{if(handle&&await handle(req,res))return;if(req.headers.host!=="example.invalid")return response(res,404,"{}");
   if(req.method==="GET"&&staticFiles.has(req.url)){const [file,type]=staticFiles.get(req.url);return response(res,200,fs.readFileSync(file),type);}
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
  const a=await managerContext.newPage(),b=await repContext.newPage();const wait=async(page,txt)=>page.locator("#status").filter({hasText:txt}).waitFor();
  async function loginUI(page,user,pass){await page.goto("https://example.invalid/");await page.locator("#signin input[name=username]").fill(user);await page.locator("#signin input[name=secret]").fill(pass);await page.locator("#signin button").click();await wait(page,"ورود موفق");assert.equal(await page.locator("#spaces option").count(),2);assert.ok(!(await page.locator("#spaces").textContent()).includes(other.name));assert.equal(await page.locator("#signin input[name=secret]").inputValue(),"");}
  async function select(page,id){await page.locator("#spaces").selectOption(space.id);await page.locator("#terms option[value='"+term.id+"']").waitFor({state:"attached"});await page.locator("#terms").selectOption(term.id);if(id){await page.locator("#files option[value='"+id+"']").waitFor({state:"attached"});await page.locator("#files").selectOption(id);await page.locator("#details").waitFor();await wait(page,"انجام شد");}else await wait(page,"انجام شد");}
  const submit=async(page,form,values,msg)=>{for(const [name,value] of Object.entries(values)){const input=page.locator("#"+form+" [name="+name+"]");if(await input.evaluate(e=>e.tagName==="SELECT"))await input.selectOption(value);else await input.fill(value);}await page.locator("#"+form+" button").click();await wait(page,msg);};
  await loginUI(a,g.username,password);await select(a);
  await submit(a,"new-file",{name:"Synthetic UI file"},"پرونده ثبت شد");const id=await a.locator("#files").inputValue();assert.ok(id);
  await submit(a,"new-course",{code:"001",name:"Synthetic UI mixed course",theory:"۱٫۵",practical:"۰٫۵"},"درس ثبت شد");
  await submit(a,"new-teacher",{name:"Synthetic UI teacher",cap:"3"},"استاد ثبت شد");const course=await a.locator("#demand select option").nth(1).getAttribute("value");assert.ok(course);
  await submit(a,"demand",{course,requested:"2"},"تقاضا ثبت شد");
  await loginUI(b,rep.username,repPassword);await select(b,id);assert.ok((await b.locator("#courses").textContent()).includes("Synthetic UI mixed course"));
  await submit(b,"demand",{course,requested:"۰"},"تقاضا ثبت شد");
  await submit(a,"demand",{course,requested:"4"},"اطلاعات تغییر کرده");assert.equal(await a.locator("#details").isVisible(),false);assert.equal(await a.locator("#courses tr").count(),0);assert.equal(await a.locator("#demand input[name=requested]").inputValue(),"");
  assert.ok(observations.some(x=>x.path==="/scoped/v1/demand/save"&&x.status===409));
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,id);assert.match(await a.locator("#courses tr").textContent(),/0/);
  const read=await call("file/read",{space:space.id,term:term.id,id},mgr),stamp={space:space.id,term:term.id,file:id,expectedRevision:read.revision,expectedTermRevision:read.termRevision,expectedFileRevision:read.file.revision};
  const teachers=await call("catalog/page",{stamp,kind:"instructor",limit:10,after:null},mgr);assert.equal(teachers.items.length,1);const demand=await call("demand/page",{stamp,limit:10,after:null},mgr);assert.equal(demand.items[0].requested,0);assert.equal(demand.items[0].demandRevision,2);
  // Create a real draft with the existing backend; UI scheduling controls remain separate work.
  let rev=stamp.expectedRevision,fr=stamp.expectedFileRevision;const base=()=>({space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:stamp.expectedTermRevision}),pins=()=>[{file:id,expectedFileRevision:fr}];
  const off=await call("offering/create",{...base(),capacity:20,participants:[{file:id,course,expectedFileRevision:fr,kind:"main",seats:20,coverage:"pending",approvalRef:null,approver:null,programLabel:"Synthetic",cohortLabel:"Synthetic cohort"}]},mgr);rev=off.revision;fr++;
  const ctx=await call("teaching/context/create",{...base(),name:"Synthetic UI context",files:pins(),rooms:[{name:"Room",capacity:20}]},mgr);rev=ctx.revision;fr++;
  const session=await call("teaching/session/create",{...base(),context:ctx.context.id,files:pins(),offering:off.offering.id,instructorFile:id,instructor:teachers.items[0].id,room:ctx.context.rooms[0].id,day:0,startMinute:480,endMinute:600},mgr);rev=session.revision;fr++;
  await a.locator("#refresh").click();await wait(a,"انجام شد");await select(a,id);await a.locator("#report").click();await wait(a,"گزارش پیش‌نویس دریافت شد");await a.locator("#report-summary").filter({hasText:"1 جلسه"}).waitFor();
  for(const [button,name] of [["png","vahedchi-student-r"+rev+".png"],["xlsx","vahedchi-education-r"+rev+".xlsx"]]){const event=a.waitForEvent("download");await a.locator("#"+button).click();const d=await event;assert.equal(d.suggestedFilename(),name);assert.equal(await d.failure(),null);const bytes=fs.readFileSync(await d.path());if(button==="png")assert.ok(pngSize(bytes).width>=1800);else assert.deepEqual([...bytes.slice(0,4)],[80,75,3,4]);await wait(a,"فایل دریافت شد");}
  await call("revoke",{space:space.id,target:rep.membership.actor,expectedRevision:rev},mgr);
  await b.locator("#new-course input[name=name]").fill("Synthetic unsaved private input");await b.locator("#report").click();await wait(b,"دسترسی برقرار نیست");assert.equal(await b.locator("#details").isVisible(),false);assert.equal(await b.locator("#courses tr").count(),0);assert.equal(await b.locator("#new-course input[name=name]").inputValue(),"");
  assert.equal(await a.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(await a.evaluate(()=>document.cookie.includes("__Host-vahedchi-research")),false);
  await a.locator("#logout").click();await wait(a,"خروج انجام شد");assert.ok(!(await managerContext.cookies()).some(c=>c.name==="__Host-vahedchi-research"));
  await managerContext.close();await repContext.close();
  console.log("Actual scoped functional browser: manager/representative discovery, file/catalog/demand, stale and revoked denial, student PNG/education XLSX downloads and logout passed.");
 }finally{if(browser)await browser.close();if(renderer)await renderer.close();proxy.closeAllConnections();if(proxy.listening)await new Promise(ok=>proxy.close(ok));await stop();}
};
