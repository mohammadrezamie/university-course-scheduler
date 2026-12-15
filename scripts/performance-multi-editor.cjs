"use strict";
// Disposable synthetic HTTP benchmark. Never accepts a URL, DB path or external data.
const assert=require("node:assert/strict");
const {performance}=require("node:perf_hooks");
const {spawnSync,fork}=require("node:child_process");
const {mkdtempSync,rmSync,statSync}=require("node:fs");
const {tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../src/local-workspace");
const {initializeSnapshotStore,exportSnapshotRecord}=require("../src/transactional-store");
const {initializeAccounts,openAccounts}=require("../src/local-accounts");
// Load the real service only in its dedicated child, with no fixture or client work.
const {buildStudentTimetable}=require("../src/student-export");
const profiles=[["small",30,15],["medium",150,60],["stress",500,200]];
const days=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"];
const round=n=>Math.round(n*100)/100;
const observation=({ms,bytes})=>({ms,bytes});
function stats(samples){
 const sorted=samples.map(s=>s.ms).sort((a,b)=>a-b),q=p=>round(sorted[Math.ceil(sorted.length*p)-1]);
 return {n:sorted.length,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),maxMs:q(1),maxResponseBytes:Math.max(...samples.map(s=>s.bytes))};
}
function fixture(dir,courses,instructors){
 const seed=join(dir,"seed.sqlite"),file=join(dir,"workspace.sqlite");
 initializeLocalWorkspace(seed,{initialTermName:"Synthetic capacity term"});
 const state=codec.decode(exportSnapshotRecord(seed,codec).payload).exportState(),term=state.stores[0].term,s=state.stores[0].state,t=s.data;
 for(let i=0;i<instructors;i++){
  const id="I"+i;t["استادان"].push([id,"Synthetic instructor "+i,"مدعو","","","خیر"]);
  for(const day of days)t["حضور استادان"].push([term,id,day,"08:00","18:30","تأیید آزمایشی"]);
 }
 for(let i=0;i<courses;i++){
  const id="C"+i,teacher="I"+(i%instructors),position=Math.floor(i/instructors);
  t["دروس"].push([id,String(i),"Synthetic course "+i,3,0,"نظری"]);
  t["نیازسنجی"].push([term,id,2]);
  t["دروس استادان"].push([teacher,id,"تأیید آزمایشی",""]);
  t["تخصیص‌ها"].push(["SEC"+(i+1),term,id,teacher,days[Math.floor(position/4)],"S"+(position%4+1),"","پیش‌نویس","خیر",1,"1"]);
 }
 s.seq=courses;
 const api=codec.decode(codec.encode({exportState:()=>state}));
 const store=initializeSnapshotStore(file,codec,api);store.close();
 return {file,term};
}
async function startServiceChild(file,accountsFile){
 const child=fork(__filename,["--service-child"],{stdio:["ignore","ignore","inherit","ipc"]});
 function exchange(message,kind){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>finish(Error("Service child "+kind+" timed out")),90000);
   const onMessage=m=>{if(m?.kind==="error")finish(Error("Synthetic service child failed"));else if(m?.kind===kind)finish(null,m);};
   const onExit=code=>finish(Error("Service child exited before "+kind+": "+code));
   const onError=e=>finish(e);
   function finish(error,value){clearTimeout(timer);child.off("message",onMessage);child.off("exit",onExit);child.off("error",onError);error?reject(error):resolve(value);}
   child.on("message",onMessage);child.once("exit",onExit);child.once("error",onError);
   child.send(message,error=>{if(error)finish(error);});
  });
 }
 try{
  const ready=await exchange({kind:"start",file,accountsFile},"ready");
  assert.match(ready.url,/^http:\/\/127\.0\.0\.1:[0-9]+$/);
  let closed=false;
  return {url:ready.url,async close(){
   if(closed)return null;closed=true;
   try{const data=await exchange({kind:"stop"},"stopped");return data.resources;}
   finally{if(child.connected)child.disconnect();if(child.exitCode===null&&child.signalCode===null)child.kill();}
  }};
 }catch(error){child.kill();throw error;}
}
function serviceChild(){
 assert.ok(process.send&&process.connected,"Service child requires a parent IPC channel");
 let server=null,busy=false;
 const send=m=>new Promise((resolve,reject)=>process.send(m,e=>e?reject(e):resolve()));
 process.on("disconnect",()=>{if(server)server.close().finally(()=>process.exit(0));else process.exit(0);});
 process.on("message",async m=>{
  if(busy)return;busy=true;
  try{
   if(m?.kind==="start"&&!server){
    // Only the disposable harness creates paths; no external URL, network bind or live data.
    const {dirname,basename}=require("node:path"),{realpathSync,lstatSync}=require("node:fs");
    const dir=dirname(m.file);
    assert.equal(dirname(m.accountsFile),dir);assert.match(basename(dir),/^vch-http-perf-/);
    assert.equal(dirname(realpathSync(dir)),realpathSync(tmpdir()));
    assert.equal(basename(m.file),"workspace.sqlite");assert.equal(basename(m.accountsFile),"accounts.sqlite");
    assert.ok(lstatSync(m.file).isFile()&&lstatSync(m.accountsFile).isFile());
    server=await require("../src/local-server").startLocalServer(m.file,{accountsFile:m.accountsFile});
    await send({kind:"ready",url:server.url});
   }else if(m?.kind==="stop"&&server){
    await server.close();server=null;
    const cpu=process.cpuUsage(),mem=process.memoryUsage();
    await send({kind:"stopped",resources:{peakRssKiB:process.resourceUsage().maxRSS,finalRssBytes:mem.rss,finalHeapUsedBytes:mem.heapUsed,cpuUserMs:round(cpu.user/1000),cpuSystemMs:round(cpu.system/1000)}});
    process.disconnect();
   }else throw Error("Invalid service lifecycle");
  }catch{if(process.connected)await send({kind:"error"}).catch(()=>{});if(server)await server.close().catch(()=>{});process.exit(1);}
  finally{busy=false;}
 });
}
async function runProfile([name,courses,instructors]){
 const dir=mkdtempSync(join(tmpdir(),"vch-http-perf-"));let server,accounts,workspace;
 try{
  const {file,term}=fixture(dir,courses,instructors),accountsFile=join(dir,"accounts.sqlite");
  const owner=initializeAccounts(accountsFile,"synthetic-root");accounts=openAccounts(accountsFile);
  const root=accounts.login(owner.username,owner.secret),members=Array.from({length:5},(_,i)=>accounts.manage(root,"create","synthetic-editor-"+i));
  const ids=new Map(accounts.manage(root,"list").map(a=>[a.username,a.id]));accounts.close();accounts=null;
  server=await startServiceChild(file,accountsFile);
  const html=await(await fetch(server.url,{signal:AbortSignal.timeout(90000)})).text(),csrf=html.match(/"X-Vahedchin-Local":"([a-f0-9]{64})"/)?.[1];assert.ok(csrf);
  async function rpc(method,args,revision,cookie=""){
   const start=performance.now();
   const res=await fetch(server.url+"/rpc",{method:"POST",headers:{"Content-Type":"application/json","Origin":server.url,"X-Vahedchin-Local":csrf,"Cookie":cookie},body:JSON.stringify({method,args,revision}),signal:AbortSignal.timeout(90000)});
   const raw=await res.text(),ms=performance.now()-start;
   const body=JSON.parse(raw);
   if(![200,409].includes(res.status))console.log(JSON.stringify({profile:name,operation:method,format:method==="schedulerStudentExportFile"?args[1]:undefined,status:res.status,error:body.error||"Unspecified error"}));
   return {status:res.status,body,ms,bytes:Buffer.byteLength(raw),cookie:res.headers.get("set-cookie")?.split(";")[0]};
  }
  const cookies=[];for(const m of members){const login=await rpc("accountLogin",[m.username,m.secret],null);assert.equal(login.status,200);assert.ok(login.cookie);cookies.push(login.cookie);}
  let revision=0;
  const first=await rpc("schedulerBootstrap",[null],null,cookies[0]);assert.equal(first.status,200);assert.equal(first.body.revision,revision);
  const intake=first.body.result.intake;assert.equal(intake.workspace.courses.length,courses);assert.equal(intake.workspace.instructors.length,instructors);assert.equal(intake.workspace.sections.length,courses);
  assert.equal(intake.demand.reduce((n,x)=>n+x.remaining,0),courses);assert.ok(intake.audit.every(x=>x.ok));
  const cpu=process.cpuUsage(),started=performance.now(),results=[];
  for(const editors of [1,3,5]){
   const reads=[],accepted=[],conflicts=[];
   // Five rounds per editor count: 5/15/25 read observations. Writes race on the same revision.
   for(let cycle=0;cycle<5;cycle++){
    const batch=await Promise.all(cookies.slice(0,editors).map(c=>rpc("schedulerBootstrap",[term],revision,c)));
    for(const row of batch){assert.equal(row.status,200);assert.equal(row.body.revision,revision);reads.push(observation(row));}
    const writes=await Promise.all(cookies.slice(0,editors).map((c,i)=>rpc("schedulerEducationHeaderSave",[term,{major:"Synthetic "+editors+"-"+cycle+"-"+i}],revision,c)));
    assert.equal(writes.filter(x=>x.status===200).length,1);assert.equal(writes.filter(x=>x.status===409).length,editors-1);
    const winner=writes.findIndex(x=>x.status===200);assert.equal(writes[winner].body.result.ok,true);revision++;
    assert.equal(writes[winner].body.revision,revision);
    accepted.push(observation(writes[winner]));conflicts.push(...writes.filter(x=>x.status===409).map(observation));
    const verify=await rpc("schedulerBootstrap",[term],revision,cookies[0]);assert.equal(verify.status,200);assert.equal(verify.body.result.intake.educationHeader.major,"Synthetic "+editors+"-"+cycle+"-"+winner);
    const history=await rpc("schedulerHistory",[term],revision,cookies[0]);assert.equal(history.status,200);assert.ok(history.body.result.events.some(e=>e.actor===ids.get(members[winner].username)&&e.action==="ویرایش سربرگ آموزش"));
   }
   results.push({editors,bootstrap:stats(reads),durableHeaderWrite:stats(accepted),expectedStaleConflicts:conflicts.length,staleResponse:conflicts.length?stats(conflicts):null,unexpectedErrors:0});
  }
  const exports={};
  const model=buildStudentTimetable(intake.workspace),width=124+230*model.days.reduce((n,d)=>n+Math.max(1,d.lanes),0);
  assert.equal(width>24000,name==="stress","Fixture must exercise the documented image-width boundary only in stress profile.");
  for(const [key,method,args] of [["studentSvg","schedulerStudentExportFile",[term,"svg",false]],["studentXlsx","schedulerStudentExportFile",[term,"xlsx",false]],["educationXlsx","schedulerEducationReportFile",[term,{}]]]){
   const samples=[];
   for(let i=0;i<3;i++){
    const out=await rpc(method,args,revision,cookies[0]);
    if(key==="studentSvg"&&width>24000){
     assert.equal(out.status,400,"Oversized image must be refused");
     assert.equal(out.body.error,"تصویر برنامه بیش از حد عریض است؛ خروجی اکسل یا HTML را دریافت کنید.");
    }else{
     assert.equal(out.status,200,name+" "+key+" "+(out.body.error||""));assert.equal(out.body.revision,revision);
     if(key==="studentSvg")assert.ok(out.body.result.text.includes("<svg"));else assert.deepEqual(out.body.result.bytes.slice(0,2),[80,75]);
    }
    samples.push(observation(out));
   }
   exports[key]={...stats(samples),outcome:key==="studentSvg"&&width>24000?"expected-size-refusal":"success"};
  }
  const htmlExport=await rpc("schedulerStudentExport",[term,false],revision,cookies[0]);
  assert.equal(htmlExport.status,200);assert.equal(htmlExport.body.revision,revision);assert.ok(htmlExport.body.result.includes("Synthetic course "+(courses-1)));
  exports.studentHtml={...stats([htmlExport]),outcome:"success"};
  const resources={memoryScope:"separate service and fixture/client processes; service peak includes startup and shutdown",elapsedMs:round(performance.now()-started),cpuUserMs:round(process.cpuUsage(cpu).user/1000),cpuSystemMs:round(process.cpuUsage(cpu).system/1000),clientFixturePeakRssKiB:process.resourceUsage().maxRSS,dbBytes:statSync(file).size};
  resources.service=await server.close();server=null;
  assert.ok(Number.isSafeInteger(resources.service.peakRssKiB)&&resources.service.peakRssKiB>0);
  resources.serviceWithinProposed512MiB=resources.service.peakRssKiB<=512*1024;
  workspace=openLocalWorkspace(file);
  const reopened=workspace.call("schedulerBootstrap",[term],revision,{id:ids.get(members[0].username),role:"member"});assert.equal(reopened.revision,15);assert.ok(reopened.result.intake.educationHeader.major.startsWith("Synthetic 5-4-"));
  console.log(JSON.stringify({profile:name,courses,instructors,assigned:courses,pending:courses,revision,studentImageWidthPx:width,firstBootstrapMs:round(first.ms),results,exports,resources,scope:"loopback HTTP and real synthetic authentication, separate service and client processes, same-revision header-write contention; no planner or browser timing; small samples descriptive only"},null,0));
 }finally{if(server)await server.close();accounts?.close();workspace?.close();rmSync(dir,{recursive:true,force:true});}
}
(async()=>{
 assert.equal(process.platform,"linux","Run on isolated Linux QA; RSS units are platform-specific");
 if(process.argv.length===3&&process.argv[2]==="--service-child"){serviceChild();return;}
 if(process.argv.length===4&&process.argv[2]==="--profile"){
  const profile=profiles.find(p=>p[0]===process.argv[3]);assert.ok(profile,"Unknown synthetic profile");await runProfile(profile);return;
 }
 assert.equal(process.argv.length,2,"No external benchmark arguments");
 console.log(JSON.stringify({node:process.version,v8:process.versions.v8,sqlite:process.versions.sqlite,platform:process.platform,arch:process.arch}));
 for(const p of profiles){
  const child=spawnSync(process.execPath,[__filename,"--profile",p[0]],{stdio:"inherit",timeout:180000});
  if(child.error)throw child.error;assert.equal(child.status,0,"Profile failed: "+p[0]);
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
