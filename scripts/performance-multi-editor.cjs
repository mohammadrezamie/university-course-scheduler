"use strict";
// Disposable synthetic HTTP benchmark. Never accepts a URL, DB path or external data.
const assert=require("node:assert/strict");
const {performance}=require("node:perf_hooks");
const {spawnSync}=require("node:child_process");
const {mkdtempSync,rmSync,statSync}=require("node:fs");
const {tmpdir}=require("node:os"),{join}=require("node:path");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../src/local-workspace");
const {initializeSnapshotStore,exportSnapshotRecord}=require("../src/transactional-store");
const {initializeAccounts,openAccounts}=require("../src/local-accounts");
const {startLocalServer}=require("../src/local-server");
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
async function runProfile([name,courses,instructors]){
 const dir=mkdtempSync(join(tmpdir(),"vch-http-perf-"));let server,accounts,workspace;
 try{
  const {file,term}=fixture(dir,courses,instructors),accountsFile=join(dir,"accounts.sqlite");
  const owner=initializeAccounts(accountsFile,"synthetic-root");accounts=openAccounts(accountsFile);
  const root=accounts.login(owner.username,owner.secret),members=Array.from({length:5},(_,i)=>accounts.manage(root,"create","synthetic-editor-"+i));
  const ids=new Map(accounts.manage(root,"list").map(a=>[a.username,a.id]));accounts.close();accounts=null;
  server=await startLocalServer(file,{accountsFile});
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
  const resources={memoryScope:"fresh benchmark child including fixture and loopback client/server",elapsedMs:round(performance.now()-started),cpuUserMs:round(process.cpuUsage(cpu).user/1000),cpuSystemMs:round(process.cpuUsage(cpu).system/1000),processPeakRssKiB:process.resourceUsage().maxRSS,dbBytes:statSync(file).size};
  await server.close();server=null;workspace=openLocalWorkspace(file);
  const reopened=workspace.call("schedulerBootstrap",[term],revision,{id:ids.get(members[0].username),role:"member"});assert.equal(reopened.revision,15);assert.ok(reopened.result.intake.educationHeader.major.startsWith("Synthetic 5-4-"));
  console.log(JSON.stringify({profile:name,courses,instructors,assigned:courses,pending:courses,revision,studentImageWidthPx:width,firstBootstrapMs:round(first.ms),results,exports,resources,scope:"loopback HTTP and real synthetic authentication, single process, same-revision header-write contention; no planner or browser timing; small samples descriptive only"},null,0));
 }finally{if(server)await server.close();accounts?.close();workspace?.close();rmSync(dir,{recursive:true,force:true});}
}
(async()=>{
 assert.equal(process.platform,"linux","Run on isolated Linux QA; RSS units are platform-specific");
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
