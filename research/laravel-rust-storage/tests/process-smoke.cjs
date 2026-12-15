"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),http=require("node:http"),net=require("node:net"),{spawn,spawnSync}=require("node:child_process"),{once}=require("node:events"),{DatabaseSync}=require("node:sqlite");
const binary=path.resolve(process.argv[2]);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"vahedchi-process-")),dir=path.join(temp,"candidate");
const env={...process.env,VAHEDCHI_SYNTHETIC_ONLY:"1",VAHEDCHI_DATA_DIR:dir};
const cli=(args,expected,extra={})=>{const r=spawnSync(binary,args,{env:{...env,...extra},stdio:"ignore",timeout:20000});assert.equal(r.error,undefined,"CLI process failed");assert.equal(r.status===0,expected,"Unexpected CLI exit: "+args[0]);};
const freePort=async()=>{const s=net.createServer();s.listen(0,"127.0.0.1");await once(s,"listening");const p=s.address().port;await new Promise(ok=>s.close(ok));return p};
const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
let proc=null,port=0;
function request(route,body,cookie,origin="https://example.invalid"){
 return new Promise((ok,no)=>{
  const data=body===undefined?undefined:JSON.stringify(body),headers={host:"example.invalid",accept:"application/json"};
  if(data!==undefined)Object.assign(headers,{"content-type":"application/json","content-length":Buffer.byteLength(data),origin});
  if(cookie)headers.cookie=cookie;
  const req=http.request({hostname:"127.0.0.1",port,path:route,method:data===undefined?"GET":"POST",headers,timeout:3000},res=>{
   let text="";res.setEncoding("utf8");res.on("data",s=>text+=s);res.on("end",()=>{let value;try{value=JSON.parse(text)}catch{}ok({status:res.statusCode,value,headers:res.headers})});
  });req.on("error",no);req.on("timeout",()=>req.destroy(new Error("timeout")));req.end(data);
 });
}
async function start(){
 port=await freePort();proc=spawn(binary,["serve"],{env:{...env,VAHEDCHI_PORT:String(port)},stdio:"ignore"});
 for(let i=0;i<100;i++){assert.equal(proc.exitCode,null,"candidate exited before health");try{const res=await request("/health");if(res.status===200){assert.deepEqual(res.value,{ok:true,syntheticOnly:true,publicationAllowed:false});assert.equal(res.headers["cache-control"],"no-store");return}}catch{}await wait(100);}
 throw Error("candidate did not reach health");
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
  await start();
  cli(["migrate","--force"],false);cli(["serve"],false,{VAHEDCHI_PORT:String(await freePort())});
  await post("/scoped/v1/terms",{},undefined,401);
  await post("/research/v1/auth/login",{username:"root",secret:rootSecret},undefined,403,"https://wrong.invalid");
  const root=await login("root",rootSecret);
  const a=(await post("/scoped/v1/workspace/create",{name:"Synthetic A"},root)).value;
  const b=(await post("/scoped/v1/workspace/create",{name:"Synthetic B"},root)).value;
  const term=(await post("/scoped/v1/term/publish",{name:"Synthetic term"},root)).value;
  const invited=(await post("/scoped/v1/invite",{space:a.id,expectedRevision:a.revision,role:"manager",name:"Synthetic manager"},root)).value;
  const manager=await login(invited.username,invited.secret);
  const file=(await post("/scoped/v1/file/create",{space:a.id,term:term.id,expectedRevision:invited.revision,expectedTermRevision:1,name:"Synthetic program"},manager)).value;
  const stamp={space:a.id,term:term.id,file:file.file.id,expectedRevision:file.revision,expectedTermRevision:1,expectedFileRevision:1};
  const course=(await post("/scoped/v1/catalog/course/create",{stamp,code:"001",name:"Synthetic course",theory100:150,practical100:50},manager)).value;
  await post("/scoped/v1/catalog/course/create",{stamp,code:"002",name:"Stale",theory100:100,practical100:0},manager,409);
  await post("/scoped/v1/files",{space:b.id,term:term.id,expectedRevision:b.revision,expectedTermRevision:1,limit:10,cursor:null},manager,404);
  await post("/research/v1/header/read",{term:term.id},root,404);
  await stop();await start();
  await post("/scoped/v1/terms",{space:a.id},root,401);await post("/scoped/v1/terms",{space:a.id},manager,401);
  const next=await login(invited.username,invited.secret);
  const read=(await post("/scoped/v1/file/read",{space:a.id,term:term.id,id:file.file.id},next)).value;
  assert.equal(read.file.id,file.file.id);assert.equal(read.file.revision,course.fileRevision);assert.equal(read.revision,course.revision);
  const report=(await post("/scoped/v1/report/snapshot",{space:a.id,term:term.id,file:file.file.id,expectedRevision:course.revision,expectedTermRevision:1,expectedFileRevision:course.fileRevision,audience:"education"},next)).value;
  assert.equal(report.demand[0].theory100,150);assert.equal(report.demand[0].practical100,50);
  await stop();
  const db=new DatabaseSync(path.join(dir,"scope.sqlite"));db.exec("INSERT INTO migrations(migration,batch) VALUES ('unknown_schema',99)");db.close();
  cli(["serve"],false,{VAHEDCHI_PORT:String(await freePort())});cli(["migrate","--force"],false);
  const corrupt=path.join(temp,"corrupt");cli(["init"],true,{VAHEDCHI_DATA_DIR:corrupt});fs.writeFileSync(path.join(corrupt,"scope.sqlite"),"not sqlite");
  cli(["serve"],false,{VAHEDCHI_DATA_DIR:corrupt,VAHEDCHI_PORT:String(await freePort())});cli(["migrate","--force"],false,{VAHEDCHI_DATA_DIR:corrupt});
  const loose=path.join(temp,"loose");cli(["init"],true,{VAHEDCHI_DATA_DIR:loose});fs.chmodSync(loose,0o755);cli(["migrate","--force"],false,{VAHEDCHI_DATA_DIR:loose});
  console.log("Actual scoped process: initialization/migration/bootstrap, health, writer exclusion, HTTP scope/stale denial, graceful restart/session retirement, schema and corruption refusal passed.");
 }finally{if(proc&&proc.exitCode===null&&proc.signalCode===null){proc.kill("SIGKILL");await once(proc,"exit")}fs.rmSync(temp,{recursive:true,force:true})}
})().catch(error=>{console.error(error.message);process.exitCode=1});
