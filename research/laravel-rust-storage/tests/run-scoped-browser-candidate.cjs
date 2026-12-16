"use strict";
// Execute the packaged binary and actual packaged browser journey only in fresh disposable storage.
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),http=require("node:http"),net=require("node:net"),{spawn,spawnSync}=require("node:child_process"),{once}=require("node:events");
assert.equal(process.versions.node,"26.15.0");assert.equal(require("playwright/package.json").version,"1.66.0");
delete process.env.VAHEDCHI_REPORT_ARTIFACTS;
const root=path.resolve(__dirname,"../../..");require("../../../scripts/scoped-candidate-artifact.cjs").verify(root);
const args=process.argv.slice(2);assert.ok(args.length===0||args.length===1&&args[0]==="--native");delete process.env.VAHEDCHI_TYPED_UI_DIR;if(!args.length)process.env.VAHEDCHI_TYPED_UI_DIR=path.join(root,"research/laravel-rust-storage/typed-ui/dist");
const binary=path.join(root,"bin/vahedchi-laravel-storage-research");
const temp=fs.mkdtempSync(path.join(os.tmpdir(),"vahedchi-process-")),dir=path.join(temp,"candidate");
const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith("VAHEDCHI_"))),VAHEDCHI_SYNTHETIC_ONLY:"1",VAHEDCHI_DATA_DIR:dir};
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
 return {rssKiB:kib("VmRSS"),peakRssKiB:kib("VmHWM"),cpuTicks:Number(stat[11])+Number(stat[12])};
}
async function stop(){if(proc&&proc.exitCode===null&&proc.signalCode===null){const exited=once(proc,"exit");proc.kill("SIGTERM");const timer=setTimeout(()=>proc?.kill("SIGKILL"),5000);try{const [code,signal]=await exited;assert.equal(code,0,"non-graceful shutdown "+signal)}finally{clearTimeout(timer)}}proc=null;}
async function post(route,body,cookie,status=200,origin){const r=await request(route,body,cookie,origin);assert.equal(r.status,status,route+" status");if(status===200)assert.equal(r.headers["cache-control"],"no-store");return r}
async function login(username,secret){const r=await post("/research/v1/auth/login",{username,secret});const set=r.headers["set-cookie"][0];for(const flag of ["secure","httponly","samesite=strict","path=/"])assert.ok(set.toLowerCase().includes(flag));assert.ok(!set.toLowerCase().includes("domain="));return set.split(";")[0]}

const acceptFixture=async invite=>{const password=require("node:crypto").randomBytes(24).toString("base64url");assert.ok(invite.invitation);await post("/scoped/v1/auth/accept-invitation",{username:invite.username,invitation:invite.invitation,password});return password;};
(async()=>{try{await require("./scoped-browser-journey.cjs")({temp,cli,start,stop,post,login,acceptFixture,getPort:()=>port});console.log("Packaged executable and actual scoped browser journey passed in fresh disposable storage.");}finally{try{await stop();}finally{fs.rmSync(temp,{recursive:true,force:true});}}})().catch(e=>{console.error(e.message);process.exitCode=1;});
