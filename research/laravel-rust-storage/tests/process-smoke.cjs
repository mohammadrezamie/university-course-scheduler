"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),http=require("node:http"),net=require("node:net"),{spawn,spawnSync}=require("node:child_process"),{once}=require("node:events"),{DatabaseSync}=require("node:sqlite");
const binary=path.resolve(process.argv[2]);
const binaryProfile=path.basename(path.dirname(binary));
const build=["debug","release"].includes(binaryProfile)?binaryProfile:"external";
const binaryDigest=()=>{
 const fd=fs.openSync(binary,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{
  const stat=fs.fstatSync(fd);
  assert.ok(stat.isFile()&&stat.size>0&&stat.size<=512*1024*1024);
  const buffer=Buffer.alloc(1024*1024),hash=require("node:crypto").createHash("sha256");
  let remaining=stat.size;
  while(remaining){
   const count=fs.readSync(fd,buffer,0,Math.min(remaining,buffer.length),null);
   assert.ok(count>0);
   hash.update(buffer.subarray(0,count));remaining-=count;
  }
  assert.equal(fs.readSync(fd,buffer,0,1,null),0);
  return hash.digest("hex");
 }finally{fs.closeSync(fd);}
};
const binarySha256=binaryDigest();
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"vahedchi-process-")),dir=path.join(temp,"candidate");
const env={...process.env,VAHEDCHI_SYNTHETIC_ONLY:"1",VAHEDCHI_DATA_DIR:dir};
const clock=spawnSync("getconf",["CLK_TCK"],{encoding:"utf8"});assert.equal(clock.status,0,"cannot determine Linux process clock tick rate");
const cpuClockTicksPerSecond=Number(clock.stdout.trim());assert.ok(Number.isSafeInteger(cpuClockTicksPerSecond)&&cpuClockTicksPerSecond>0);
const cli=(args,expected,extra={},options={})=>{
 // Ordinary commands retain 20s. Only explicitly measured large offline
 // recovery commands may use the bounded 120s qualification watchdog.
 const timeout=options.timeout??20000;
 assert.ok(timeout===20000||(timeout===120000&&["backup","verify-backup","restore"].includes(args[0])),"invalid fixture command watchdog");
 const r=spawnSync(binary,args,{env:{...env,...extra},stdio:"ignore",timeout,killSignal:"SIGKILL"});
 assert.equal(r.error,undefined,"CLI process failed: "+args[0]);assert.equal(r.status===0,expected,"Unexpected CLI exit: "+args[0]);
};
const freePort=async()=>{const s=net.createServer();s.listen(0,"127.0.0.1");await once(s,"listening");const p=s.address().port;await new Promise(ok=>s.close(ok));return p};
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
let proc=null,port=0;
function request(route,body,cookie,origin="https://example.invalid"){
 return new Promise((ok,no)=>{
  const data=body===undefined?undefined:JSON.stringify(body),headers={host:"example.invalid",accept:"application/json"};
  if(data!==undefined)Object.assign(headers,{"content-type":"application/json","content-length":Buffer.byteLength(data),origin});
  if(cookie)headers.cookie=cookie;
  const req=http.request({hostname:"127.0.0.1",port,path:route,method:data===undefined?"GET":"POST",headers,timeout:10000},res=>{
   let text="";res.setEncoding("utf8");res.on("data",s=>text+=s);res.on("end",()=>{let value;try{value=JSON.parse(text)}catch{}ok({status:res.statusCode,value,headers:res.headers})});
  });req.on("error",no);req.on("timeout",()=>req.destroy(new Error("timeout")));req.end(data);
 });
}
async function start(overrides={}){
 port=await freePort();proc=spawn(binary,["serve"],{env:{...env,...overrides,VAHEDCHI_PORT:String(port)},stdio:"ignore"});
 for(let i=0;i<100;i++){assert.equal(proc.exitCode,null,"candidate exited before health");try{const res=await request("/health");if(res.status===200){assert.deepEqual(res.value,{ok:true,syntheticOnly:true,publicationAllowed:false});assert.equal(res.headers["cache-control"],"no-store");return}}catch{}await wait(100);}
 throw Error("candidate did not reach health");
}
function serviceResources(){
 if(!proc||!proc.pid)throw Error("No running scoped process");
 const status=fs.readFileSync("/proc/"+proc.pid+"/status","utf8"),stat=fs.readFileSync("/proc/"+proc.pid+"/stat","utf8").split(") ").at(-1).split(" ");
 const kib=k=>Number(status.match(new RegExp("^"+k+":\\s+(\\d+)","m"))?.[1]||0);
 return {rssKiB:kib("VmRSS"),peakRssKiB:kib("VmHWM"),cpuTicks:Number(stat[11])+Number(stat[12]),cpuClockTicksPerSecond};
}
async function stop(){if(proc&&proc.exitCode===null&&proc.signalCode===null){const exited=once(proc,"exit");proc.kill("SIGTERM");const timer=setTimeout(()=>proc?.kill("SIGKILL"),5000);try{const [code,signal]=await exited;assert.equal(code,0,"non-graceful shutdown "+signal)}finally{clearTimeout(timer)}}proc=null;}
async function post(route,body,cookie,status=200,origin){const r=await request(route,body,cookie,origin);assert.equal(r.status,status,route+" status");if(status===200)assert.equal(r.headers["cache-control"],"no-store");return r}
async function login(username,secret){const r=await post("/research/v1/auth/login",{username,secret});const set=r.headers["set-cookie"][0];for(const flag of ["secure","httponly","samesite=strict","path=/"])assert.ok(set.toLowerCase().includes(flag));assert.ok(!set.toLowerCase().includes("domain="));return set.split(";")[0]}
(async()=>{
 try{
  cli(["init"],false,{VAHEDCHI_SYNTHETIC_ONLY:"0"});assert.ok(!fs.existsSync(dir));
  cli(["serve"],false,{VAHEDCHI_PORT:"18080"});
  cli(["init"],true);cli(["init"],false);
  assert.equal(fs.statSync(dir).mode&0o777,0o700);assert.equal(fs.statSync(path.join(dir,"scope.sqlite")).mode&0o777,0o600);
  cli(["serve"],false,{VAHEDCHI_PORT:"18080"});
  assert.equal(fs.statSync(path.join(dir,"scope.sqlite")).size,0,"premature serve must not initialize a database");
  cli(["migrate","--force"],true);
  cli(["serve"],false,{VAHEDCHI_PORT:"18080"});
  cli(["bootstrap"],true);cli(["bootstrap"],false);
  const credential=path.join(dir,"root-credential");assert.equal(fs.statSync(credential).mode&0o777,0o600);const rootSecret=fs.readFileSync(credential,"utf8").trim();assert.match(rootSecret,/^[a-f0-9]{64}$/);fs.unlinkSync(credential);
  cli(["bootstrap"],false);assert.ok(!fs.existsSync(credential));
  cli(["migrate:fresh"],false);
  cli(["migrate","--force"],true);
  cli(["serve"],false,{VAHEDCHI_PORT:"18080",VAHEDCHI_REHEARSAL_ORIGIN:"https://other.invalid"});
  await start({VAHEDCHI_REHEARSAL_ORIGIN:"https://vahedchi.ir"});
  await post("/scoped/v1/terms",{},undefined,403);
  await post("/scoped/v1/terms",{},undefined,401,"https://vahedchi.ir");
  await stop();
  await start();
  cli(["migrate","--force"],false);cli(["serve"],false,{VAHEDCHI_PORT:String(await freePort())});
  await post("/scoped/v1/terms",{},undefined,401);
  await post("/research/v1/auth/login",{username:"root",secret:rootSecret},undefined,403,"https://wrong.invalid");
  const root=await login("root",rootSecret);
  const a=(await post("/scoped/v1/workspace/create",{name:"Synthetic A"},root)).value;
  const b=(await post("/scoped/v1/workspace/create",{name:"Synthetic B"},root)).value;
  const term=(await post("/scoped/v1/term/publish",{name:"Synthetic term"},root)).value;
  const invited=(await post("/scoped/v1/invite",{space:a.id,expectedRevision:a.revision,role:"manager",name:"Synthetic manager"},root)).value;
   const passwords=["Synthetic manager password only","Different synthetic contender password"];
   await post("/research/v1/auth/login",{username:invited.username,secret:invited.invitation},undefined,401);
   const attempts=await Promise.all(passwords.map(password=>request("/scoped/v1/auth/accept-invitation",{username:invited.username,invitation:invited.invitation,password})));
   assert.deepEqual(attempts.map(x=>x.status).sort((a,b)=>a-b),[200,401],"concurrent acceptance must have exactly one winner");
   const winner=attempts.findIndex(x=>x.status===200),password=passwords[winner];
   assert.equal(attempts[winner].headers["cache-control"],"no-store");
   await post("/research/v1/auth/login",{username:invited.username,secret:passwords[1-winner]},undefined,401);
   await post("/scoped/v1/auth/accept-invitation",{username:invited.username,invitation:invited.invitation,password},undefined,401);
  const manager=await login(invited.username,password);
  if(process.env.VAHEDCHI_TEST_BROWSER_AUTH==="1")await require("./browser-auth-smoke.cjs")({port,temp,username:invited.username,password,space:a.id,otherSpace:b.id});
  const file=(await post("/scoped/v1/file/create",{space:a.id,term:term.id,expectedRevision:invited.revision,expectedTermRevision:1,name:"Synthetic program"},manager)).value;
  const stamp={space:a.id,term:term.id,file:file.file.id,expectedRevision:file.revision,expectedTermRevision:1,expectedFileRevision:1};
  const course=(await post("/scoped/v1/catalog/course/create",{stamp,code:"001",name:"Synthetic course",theory100:150,practical100:50},manager)).value;
  await post("/scoped/v1/catalog/course/create",{stamp,code:"002",name:"Stale",theory100:100,practical100:0},manager,409);
  await post("/scoped/v1/files",{space:b.id,term:term.id,expectedRevision:b.revision,expectedTermRevision:1,limit:10,cursor:null},manager,404);
  await post("/research/v1/header/read",{term:term.id},root,404);
  const pending=(await post("/scoped/v1/invite",{space:b.id,expectedRevision:b.revision,role:"manager",name:"Pending restore fixture"},root)).value;
  await stop();await start();
  await post("/scoped/v1/terms",{space:a.id},root,401);await post("/scoped/v1/terms",{space:a.id},manager,401);
  const next=await login(invited.username,password);
  const read=(await post("/scoped/v1/file/read",{space:a.id,term:term.id,id:file.file.id},next)).value;
  assert.equal(read.file.id,file.file.id);assert.equal(read.file.revision,course.fileRevision);assert.equal(read.revision,course.revision);
  const report=(await post("/scoped/v1/report/snapshot",{space:a.id,term:term.id,file:file.file.id,expectedRevision:course.revision,expectedTermRevision:1,expectedFileRevision:course.fileRevision,audience:"education"},next)).value;
  assert.equal(report.demand[0].theory100,150);assert.equal(report.demand[0].practical100,50);
  await stop();
  const keyDir=path.join(temp,"keys"),backupDir=path.join(temp,"backups"),restored=path.join(temp,"restored"),badRestore=path.join(temp,"bad-restore");
  fs.mkdirSync(keyDir,{mode:0o700});fs.mkdirSync(backupDir,{mode:0o700});
  const key=path.join(keyDir,"key.bin"),wrong=path.join(keyDir,"wrong.bin"),bk=path.join(backupDir,"one.vch"),bk2=path.join(backupDir,"two.vch"),tamper=path.join(backupDir,"tamper.vch");
  const opts={VAHEDCHI_KEY_PATH:key,VAHEDCHI_BACKUP_PATH:bk};
  cli(["keygen"],true,opts);cli(["keygen"],false,opts);cli(["keygen"],true,{...opts,VAHEDCHI_KEY_PATH:wrong});
  assert.equal(fs.statSync(key).size,32);assert.equal(fs.statSync(key).mode&0o777,0o600);
  cli(["backup"],true,opts);const firstBackup=fs.readFileSync(bk);cli(["backup"],false,opts);assert.deepEqual(fs.readFileSync(bk),firstBackup);assert.equal(fs.statSync(bk).nlink,1);assert.deepEqual(fs.readdirSync(backupDir),["one.vch"]);cli(["verify-backup"],true,opts);
  cli(["backup"],true,{...opts,VAHEDCHI_BACKUP_PATH:bk2});
  assert.notDeepEqual(fs.readFileSync(bk),fs.readFileSync(bk2),"fresh authenticated encryption required");
  cli(["retention-check",bk,bk2],true,opts);cli(["retention-check",bk,bk],false,opts);
  assert.equal(fs.statSync(bk).mode&0o777,0o600);assert.ok(!fs.readFileSync(bk,"utf8").includes("Synthetic course"));
  const bytes=fs.readFileSync(bk);const tampered=Buffer.from(bytes);tampered[Math.floor(bytes.length/2)]^=1;fs.writeFileSync(tamper,tampered,{mode:0o600});
  cli(["verify-backup"],false,{...opts,VAHEDCHI_KEY_PATH:wrong});
  cli(["retention-check",bk,tamper],false,opts);
  cli(["restore"],false,{...opts,VAHEDCHI_KEY_PATH:wrong,VAHEDCHI_DATA_DIR:badRestore});assert.ok(!fs.existsSync(badRestore));
  cli(["restore"],false,{...opts,VAHEDCHI_BACKUP_PATH:tamper,VAHEDCHI_DATA_DIR:badRestore});assert.ok(!fs.existsSync(badRestore));
  cli(["restore"],true,{...opts,VAHEDCHI_DATA_DIR:restored});cli(["restore"],false,{...opts,VAHEDCHI_DATA_DIR:restored});
  const restoredDb=new DatabaseSync(path.join(restored,"scope.sqlite"),{readOnly:true});
  assert.equal(restoredDb.prepare("SELECT count(*) AS n FROM auth_sessions").get().n,0);
  assert.ok(restoredDb.prepare("SELECT cancelled_at FROM scoped_invitations WHERE account=?").get(pending.membership.actor).cancelled_at);
  assert.equal(restoredDb.prepare("SELECT theory100 FROM scoped_courses WHERE id=?").get(course.course.id).theory100,150);
  assert.equal(restoredDb.prepare("SELECT count(*) AS n FROM scope_spaces").get().n,2);restoredDb.close();
  await start({VAHEDCHI_DATA_DIR:restored});
  await post("/scoped/v1/auth/accept-invitation",{username:pending.username,invitation:pending.invitation,password:"Separate restored synthetic password"},undefined,401);
  await post("/scoped/v1/terms",{space:a.id},next,401);
  const restoredCookie=await login(invited.username,password);
  await post("/scoped/v1/file/read",{space:a.id,term:term.id,id:file.file.id},restoredCookie);
  await post("/scoped/v1/terms",{space:b.id},restoredCookie,404);
  const restoredReport=(await post("/scoped/v1/report/snapshot",{space:a.id,term:term.id,file:file.file.id,expectedRevision:course.revision,expectedTermRevision:1,expectedFileRevision:course.fileRevision,audience:"education"},restoredCookie)).value;
  assert.equal(restoredReport.demand[0].theory100,150);
  cli(["backup"],false,{...opts,VAHEDCHI_DATA_DIR:restored,VAHEDCHI_BACKUP_PATH:path.join(backupDir,"locked.vch")});
  await stop();
  // Same journal/table names are insufficient: reject the old evidence shape
  // rather than opening it and failing mid-workflow.
  const priorShape=new DatabaseSync(path.join(restored,"scope.sqlite"));
  try{priorShape.exec("ALTER TABLE scoped_session_policy RENAME COLUMN evidence_revision TO prior_revision");}finally{priorShape.close();}
  cli(["serve"],false,{VAHEDCHI_DATA_DIR:restored,VAHEDCHI_PORT:String(await freePort())});
  cli(["migrate","--force"],false,{VAHEDCHI_DATA_DIR:restored});
  const refusedBackup=path.join(backupDir,"old-shape.vch");
  cli(["backup"],false,{...opts,VAHEDCHI_DATA_DIR:restored,VAHEDCHI_BACKUP_PATH:refusedBackup});assert.ok(!fs.existsSync(refusedBackup));
  cli(["root-info"],true,opts);cli(["root-recover"],false,{...opts,VAHEDCHI_BACKUP_PATH:tamper});
  assert.ok(!fs.existsSync(path.join(dir,"root-recovery-credential")));
  const pin=JSON.parse(fs.readFileSync(path.join(dir,"root-identity"),"utf8"));
  fs.writeFileSync(path.join(dir,"root-identity"),JSON.stringify({...pin,generation:pin.generation+1}));
  cli(["root-recover"],false,opts);assert.ok(!fs.existsSync(path.join(dir,"root-recovery-credential")));
  fs.writeFileSync(path.join(dir,"root-identity"),JSON.stringify(pin));
  const blockedOutput=path.join(dir,"root-recovery-credential");
  fs.writeFileSync(blockedOutput,"reserved",{mode:0o600});
  cli(["root-recover"],false,opts);
  assert.equal(fs.readFileSync(blockedOutput,"utf8"),"reserved");fs.unlinkSync(blockedOutput);
  cli(["root-recover"],true,opts);
  const rotated=fs.readFileSync(path.join(dir,"root-recovery-credential"),"utf8");
  assert.match(rotated,/^[a-f0-9]{64}$/);assert.notEqual(rotated,rootSecret);
  assert.equal(fs.statSync(path.join(dir,"root-recovery-credential")).mode&0o777,0o600);
  fs.unlinkSync(path.join(dir,"root-recovery-credential"));
  cli(["root-recover"],false,opts);
  // The original private fixture store retains authentication quotas across
  // restarts. Random synthetic usernames can share the root hash bucket.
  // Reserve room for the two exact rotation assertions without clearing or
  // modifying any rate-limit row, credential, or runtime security setting.
  const rootBucket=require("node:crypto").createHash("sha256").update("root").digest()[0]+1;
  const rateDb=new DatabaseSync(path.join(dir,"scope.sqlite"),{readOnly:true});
  let rate;
  try{
   rate=rateDb.prepare("SELECT unixepoch() AS now, coalesce((SELECT attempts FROM scoped_auth_limits WHERE bucket=0 AND window=unixepoch()/60),0) AS globalAttempts, coalesce((SELECT attempts FROM scoped_auth_limits WHERE bucket=? AND window=unixepoch()/60),0) AS bucketAttempts").get(rootBucket);
  }finally{rateDb.close();}
  if(rate.globalAttempts>58||rate.bucketAttempts>8){
   const delay=(60-rate.now%60)*1000+100;
   assert.ok(delay>0&&delay<=60100);
   console.log("Synthetic root rotation: waiting for the existing authentication quota window to expire.");
   await wait(delay);
  }
  await start();
  cli(["backup"],false,{...opts,VAHEDCHI_BACKUP_PATH:path.join(backupDir,"locked-source.vch")});cli(["root-info"],false,opts);
  await post("/research/v1/auth/login",{username:"root",secret:rootSecret},undefined,401);
  const rotatedCookie=await login("root",rotated);
  await post("/scoped/v1/terms",{space:a.id},next,401);
  await post("/scoped/v1/file/read",{space:a.id,term:term.id,id:file.file.id},rotatedCookie);
  await stop();
  const auditDb=new DatabaseSync(path.join(dir,"scope.sqlite"),{readOnly:true});
  assert.equal(auditDb.prepare("SELECT count(*) AS n FROM root_recovery_audit").get().n,1);
  auditDb.close();
  assert.ok(fs.existsSync(bk)&&fs.existsSync(bk2),"retention rehearsal must not delete backups");
  console.log("Actual offline operator: exclusive encrypted backups, key/tamper rejection, retention check, isolated restore/session retirement, pinned root rotation and audit passed.");
  const db=new DatabaseSync(path.join(dir,"scope.sqlite"));db.exec("INSERT INTO migrations(migration,batch) VALUES ('unknown_schema',99)");db.close();
  cli(["serve"],false,{VAHEDCHI_PORT:String(await freePort())});cli(["migrate","--force"],false);
  const corrupt=path.join(temp,"corrupt");cli(["init"],true,{VAHEDCHI_DATA_DIR:corrupt});fs.writeFileSync(path.join(corrupt,"scope.sqlite"),"not sqlite");
  cli(["serve"],false,{VAHEDCHI_DATA_DIR:corrupt,VAHEDCHI_PORT:String(await freePort())});cli(["migrate","--force"],false,{VAHEDCHI_DATA_DIR:corrupt});
  const loose=path.join(temp,"loose");cli(["init"],true,{VAHEDCHI_DATA_DIR:loose});fs.chmodSync(loose,0o755);cli(["migrate","--force"],false,{VAHEDCHI_DATA_DIR:loose});
  const acceptFixture=async(invite)=>{const password=require("node:crypto").randomBytes(24).toString("base64url");assert.ok(invite.invitation);await post("/scoped/v1/auth/accept-invitation",{username:invite.username,invitation:invite.invitation,password});return password;};
  await require("./migration-catalog-smoke.cjs")({temp,cli,start,stop,post,login,acceptFixture});
  await require("./catalog-reuse-smoke.cjs")({temp,cli,start,stop,post,login,acceptFixture});
  await require("./external-review-smoke.cjs")({temp,cli,start,stop,post,login,acceptFixture});
  await require("./auth-race-smoke.cjs")({temp,cli,start,stop,post,login,request,acceptFixture});
  await require("./report-recovery-smoke.cjs")({temp,cli,start,stop,post,login,acceptFixture,getPort:()=>port});
  await require("./student-download-smoke.cjs")({temp,cli,start,stop,post,login});
  await require("./teaching-policy-smoke.cjs")({temp,cli,start,stop,post,login,acceptFixture});
  await require("./weighted-policy-smoke.cjs")({temp,cli,start,stop,post,login});
  await require("./planner-workload-smoke.cjs")({temp,cli,start,stop,post,login,request,serviceResources,acceptFixture,build,binarySha256});
  assert.equal(binaryDigest(),binarySha256,"Binary changed during qualification");
  if(process.env.VAHEDCHI_TEST_BROWSER_AUTH==="1")await require("./scoped-browser-journey.cjs")({temp,cli,start,stop,post,login,acceptFixture,getPort:()=>port});
  console.log("Actual scoped process: initialization/migration/bootstrap, health, writer exclusion, HTTP scope/stale denial, graceful restart/session retirement, schema and corruption refusal passed.");
 }finally{if(proc&&proc.exitCode===null&&proc.signalCode===null){proc.kill("SIGKILL");await once(proc,"exit")}fs.rmSync(temp,{recursive:true,force:true})}
})().catch(error=>{console.error(error.stack||error.message);process.exitCode=1});
