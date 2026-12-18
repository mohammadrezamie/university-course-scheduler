"use strict";
// Disposable process fixture: real startup script, transferred Node and Chromium,
// real browser assets, no real data, fake deny-only backend, loopback only.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const http = require("node:http"), net = require("node:net");
const {spawn} = require("node:child_process"), {once} = require("node:events");
const {setTimeout: sleep} = require("node:timers/promises");
const [source, renderer, work] = process.argv.slice(2);
async function listen(server) {
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  return server.address().port;
}
async function close(server) {
  if(server.listening) await new Promise(resolve=>server.close(resolve));
}
function request(port, route, host="vahedchi.ir") {
  return new Promise((resolve,reject)=>{
    const req=http.get({hostname:"127.0.0.1",port,path:route,headers:{Host:host},
      signal:AbortSignal.timeout(1500)},res=>{
      const chunks=[];let size=0;
      res.on("data",chunk=>{size+=chunk.length;if(size>8*1024*1024)req.destroy(Error("Response limit"));else chunks.push(chunk);});
      res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));
      res.on("error",reject);
    });
    req.on("error",reject);
  });
}
async function main(){
  assert.equal(process.argv.length,5);
  for(const p of [source,renderer,work])assert.equal(fs.realpathSync(p),p);
  const candidate=path.join(work,"entrypoint-fixture/version/vahedchi-scoped-candidate");
  const files=[
    "deploy/scoped/export-rehearsal.cjs",
    ...["scoped-export-http.cjs","scoped-student-png.cjs","scoped-export-bridge.js",
      "scoped-print-workbook.js","education-report.js","export-files.js","registration-rounds.js"].map(x=>"src/"+x),
    ...["client.js","ui.js","style.css","index.html"].map(x=>"research/laravel-rust-storage/browser/"+x),
    ...["typed-views.js","typed-views.css"].map(x=>"research/laravel-rust-storage/typed-ui/dist/"+x),
    ...["vahedchi-icon.svg","aidarc.webp","azad-university.webp","science-research-branch.webp",
      "takin.webp","takinpro.webp","takintech.webp"].map(x=>"assets/branding/"+x),
    "assets/fonts/estedad/Estedad-variable.woff2"
  ];
  for(const f of files){const dest=path.join(candidate,f);fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(source,f),dest);fs.chmodSync(dest,0o400);}
  const current=path.join(work,"entrypoint-fixture/current");
  fs.symlinkSync(path.dirname(candidate),current,"dir");
  const active=path.join(current,"vahedchi-scoped-candidate");
  let backendRequests=0, child, exited, logs="";
  const backend=http.createServer((req,res)=>{backendRequests++;res.writeHead(403).end();});
  const reserve=net.createServer();
  try{
    const backendPort=await listen(backend), gateway=await listen(reserve);
    await close(reserve);
    const env=Object.fromEntries(["PATH","HOME","TMPDIR","LANG","LC_ALL"].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
    Object.assign(env,{VAHEDCHI_SYNTHETIC_ONLY:"1",VAHEDCHI_REHEARSAL_ORIGIN:"https://vahedchi.ir",
      VAHEDCHI_PORT:String(backendPort),VAHEDCHI_EXPORT_PORT:String(gateway),
      VAHEDCHI_CANDIDATE_DIR:active,PLAYWRIGHT_BROWSERS_PATH:path.join(renderer,"browsers")});
    child=spawn(path.join(renderer,"node/bin/node"),[path.join(active,"deploy/scoped/export-rehearsal.cjs")],
      {env,stdio:["ignore","ignore","pipe"]});
    exited=once(child,"exit");exited.catch(()=>{});
    child.stderr.on("data",b=>{if(logs.length<4096)logs+=b.toString().slice(0,4096-logs.length);});
    let home;
    for(let i=0;i<100;i++){
      if(child.exitCode!==null||child.signalCode!==null)throw Error("Renderer exited: "+logs);
      try{home=await request(gateway,"/");break;}catch{await sleep(100);}
    }
    assert.equal(home?.status,200);
    assert.ok(home.body.includes(Buffer.from('id="public-landing" class="public-landing">')));
    const login=await request(gateway,"/login");
    assert.equal(login.status,200);
    assert.ok(login.body.includes(Buffer.from('id="public-landing" class="public-landing" hidden>')));
    const js=await request(gateway,"/rehearsal/typed-views.js");
    assert.equal(js.status,200);
    assert.deepEqual(js.body,fs.readFileSync(path.join(candidate,"research/laravel-rust-storage/typed-ui/dist/typed-views.js")));
    assert.equal((await request(gateway,"/","wrong.invalid")).status,403);
    assert.equal((await request(gateway,"/not-a-route")).status,404);
    assert.equal((await request(gateway,"/rehearsal/../src/scoped-export-http.cjs")).status,404);
    assert.equal(backendRequests,0);
    child.kill("SIGTERM");
    const result=await Promise.race([exited,sleep(10000).then(()=>{throw Error("Renderer stop timeout");})]);
    assert.deepEqual(result,[0,null]);
    console.log(JSON.stringify({syntheticOnly:true,publicationAllowed:false,packagedEntrypoint:true,
      loopbackOnly:true,probes:6,backendRequests,gracefulStop:true}));
  }finally{
    if(child&&child.exitCode===null&&child.signalCode===null){child.kill("SIGKILL");await exited.catch(()=>{});}
    await close(reserve);await close(backend);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
