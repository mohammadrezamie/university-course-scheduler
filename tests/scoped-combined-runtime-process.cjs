"use strict";
// Disposable combined replay. Native debug archive has already been authenticated
// by the caller. Project only the needed verified files into a separate fixture;
// the gateway entrypoint and health tool are exact checkout bytes, not debug
// archive members. This is not a reviewed release or a deployment.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),net=require("node:net");
const crypto=require("node:crypto"),{spawn,spawnSync,execFileSync}=require("node:child_process"),{once}=require("node:events");
const {setTimeout:sleep}=require("node:timers/promises");
const [source,renderer,work,staged]=process.argv.slice(2);
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
async function port(){
  const s=net.createServer();s.listen(0,"127.0.0.1");await once(s,"listening");
  const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function ready(p,route,child){
  for(let i=0;i<100;i++){
    assert.equal(child.exitCode,null,"Service exited before readiness");
    assert.equal(child.signalCode,null,"Service signalled before readiness");
    const ok=await new Promise(resolve=>{
      const req=http.get({hostname:"127.0.0.1",port:p,path:route,headers:{Host:"vahedchi.ir"},
        signal:AbortSignal.timeout(1000)},res=>{res.resume();res.once("end",()=>resolve(res.statusCode===200));res.once("error",()=>resolve(false));});
      req.once("error",()=>resolve(false));
    });
    if(ok)return;await sleep(100);
  }
  throw Error("Service readiness timeout");
}
function launch(exe,args,env){
  const child=spawn(exe,args,{env,stdio:"ignore"});
  const exited=once(child,"exit");exited.catch(()=>{});
  return {child,exited};
}
async function stop(handle){
  if(!handle)return;
  const {child,exited}=handle;
  if(child.exitCode===null&&child.signalCode===null)child.kill("SIGTERM");
  const timer=setTimeout(()=>child.kill("SIGKILL"),10000);
  try{assert.deepEqual(await exited,[0,null],"Service did not stop gracefully");}finally{clearTimeout(timer);}
}
async function main(){
  assert.equal(process.argv.length,6);
  for(const p of [source,renderer,work,staged])assert.equal(fs.realpathSync(p),p);
  const manifest=require(path.join(source,"scripts/scoped-candidate-artifact.cjs")).verify(staged);
  const commit=execFileSync("git",["rev-parse","HEAD"],{cwd:source,encoding:"utf8"}).trim();
  assert.equal(manifest.testedCommit,commit);
  const candidate=path.join(work,"combined/version/vahedchi-scoped-candidate");
  const app="research/laravel-rust-storage/",bin="bin/vahedchi-laravel-storage-research";
  const selected=manifest.files.filter(x=>x.path===bin||x.path.startsWith("assets/")||
    x.path.startsWith("src/")||x.path.startsWith(app+"browser/")||x.path.startsWith(app+"typed-ui/dist/"));
  const write=(name,bytes,mode)=>{
    const dest=path.join(candidate,name);fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes,{flag:"wx",mode});fs.chmodSync(dest,mode);
  };
  for(const entry of selected){const bytes=fs.readFileSync(path.join(staged,entry.path));assert.equal(sha(bytes),entry.sha256);write(entry.path,bytes,entry.path===bin?0o500:0o400);}
  for(const file of ["deploy/scoped/export-rehearsal.cjs","deploy/scoped/check-health.cjs"]){
    const bytes=execFileSync("git",["show",commit+":"+file],{cwd:source,maxBuffer:1048576});
    assert.deepEqual(bytes,fs.readFileSync(path.join(source,file)));write(file,bytes,0o400);
  }
  const current=path.join(work,"combined/current");fs.symlinkSync(path.dirname(candidate),current,"dir");
  const active=path.join(current,"vahedchi-scoped-candidate"),binary=path.join(candidate,bin);
  const state=path.join(work,"combined-state");fs.mkdirSync(state,{mode:0o700});
  const env=Object.fromEntries(["PATH","HOME","TMPDIR","LANG","LC_ALL"].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
  const backend=await port();let gateway=await port();while(gateway===backend)gateway=await port();
  Object.assign(env,{VAHEDCHI_SYNTHETIC_ONLY:"1",VAHEDCHI_REHEARSAL_ORIGIN:"https://vahedchi.ir",
    VAHEDCHI_DATA_DIR:path.join(state,"store"),VAHEDCHI_PORT:String(backend),
    VAHEDCHI_EXPORT_PORT:String(gateway),VAHEDCHI_CANDIDATE_DIR:active,
    PLAYWRIGHT_BROWSERS_PATH:path.join(renderer,"browsers")});
  for(const args of [["init"],["migrate","--force"],["bootstrap"]]){
    const result=spawnSync(binary,args,{env,stdio:"ignore",timeout:30000});
    assert.equal(result.error,undefined);assert.equal(result.status,0,"Native setup failed");
  }
  const credential=path.join(env.VAHEDCHI_DATA_DIR,"root-credential");
  assert.equal(fs.statSync(credential).mode&0o777,0o600);
  const secret=fs.readFileSync(credential,"utf8").trim();assert.match(secret,/^[a-f0-9]{64}$/);
  fs.unlinkSync(credential);
  let native,render,proxy;
  try{
    native=launch(binary,["serve"],env);await ready(backend,"/health",native.child);
    render=launch(path.join(renderer,"node/bin/node"),[path.join(active,"deploy/scoped/export-rehearsal.cjs")],env);
    await ready(gateway,"/",render.child);
    const {verifyRehearsal}=require(path.join(candidate,"deploy/scoped/check-health.cjs"));
    await verifyRehearsal({backend,gateway,syntheticOnly:"1"});
    // A private loopback-only TLS proxy now fronts both actual services.
    // The shipped template remains deny-all; only its disposable copy allows loopback.
    proxy=await require("./scoped-combined-tls-fixture.cjs").start({source,work,backend,gateway,port:await port()});
    const tlsProbes=await proxy.probe();
    const reports=await require("./scoped-combined-report-fixture.cjs")({backend:proxy.port,gateway:proxy.port,candidate,secret,postRequest:proxy.post});
    await proxy.stop();proxy=null;
    await stop(render);render=null;await stop(native);native=null;
    for(const entry of selected)assert.equal(sha(fs.readFileSync(path.join(candidate,entry.path))),entry.sha256);
    console.log(JSON.stringify({testedCommit:commit,syntheticOnly:true,publicationAllowed:false,
      debugArchiveVerified:true,reviewedRelease:false,nativeAndTransferredRenderer:true,
      healthAndDenialProbes:13,tlsProxyProbes:tlsProbes,authenticatedReportsThroughVerifiedTls:true,gracefulStop:true,nativeSha256:sha(fs.readFileSync(binary)),reports}));
  }finally{
    try{if(proxy)await proxy.stop();}finally{try{await stop(render);}finally{await stop(native);}}
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
