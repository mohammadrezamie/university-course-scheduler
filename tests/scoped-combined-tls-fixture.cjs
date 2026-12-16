"use strict";
// Disposable loopback-only TLS fixture for real combined native/renderer services.
// Never activate the repository template or access public DNS/host configuration.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),https=require("node:https");
const {spawn,execFileSync}=require("node:child_process"),{once}=require("node:events");
const {setTimeout:sleep}=require("node:timers/promises");
const ORIGIN="https://vahedchi.ir";
const POLICY={"cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer",
 "x-frame-options":"DENY","permissions-policy":"camera=(), microphone=(), geolocation=()",
 "cross-origin-resource-policy":"same-origin"};
function policy(res){
  const values=name=>res.rawHeaders.filter((_,i)=>i%2===1&&res.rawHeaders[i-1].toLowerCase()===name);
  for(const [name,value] of Object.entries(POLICY))assert.deepEqual(values(name),[value],"Noncanonical TLS policy "+name);
  const csp=values("content-security-policy");assert.equal(csp.length,1);assert.ok(csp[0].includes("frame-ancestors 'none'"));
}
async function start({source,work,backend,gateway,port}){
  assert.ok(process.platform==="linux"&&process.getuid()>0);
  assert.equal(new Set([backend,gateway,port]).size,3);
  for(const p of [backend,gateway,port])assert.ok(Number.isInteger(p)&&p>=1024&&p<=65535);
  const root=path.join(work,"combined-tls");fs.mkdirSync(root,{mode:0o700});
  // nginx path directives below are limited to ordinary disposable CI paths.
  assert.match(root,/^\/[A-Za-z0-9_./-]+$/);
  const cert=path.join(root,"cert"),key=path.join(root,"key"),config=path.join(root,"nginx.conf");
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1",
    "-addext","subjectAltName=IP:127.0.0.1","-keyout",key,"-out",cert],{stdio:"ignore",timeout:20000});
  fs.chmodSync(key,0o600);
  const template="deploy/scoped/vahedchi.ir.conf.template";
  const original=execFileSync("git",["show","HEAD:"+template],{cwd:source,encoding:"utf8"});
  assert.equal(original,fs.readFileSync(path.join(source,template),"utf8"));
  let rendered=original;
  for(const [old,next,count] of [["listen 443 ssl;", "listen 127.0.0.1:"+port+" ssl;",1],
    ["<REVIEWED_CERTIFICATE_PATH>",cert,1],["<REVIEWED_KEY_PATH>",key,1],
    ["127.0.0.1:18765","127.0.0.1:"+backend,3],["127.0.0.1:18766","127.0.0.1:"+gateway,3],
    ["deny all;","allow 127.0.0.1; deny all;",1]]){
    assert.equal(rendered.split(old).length-1,count,"Unexpected TLS template boundary");
    // All substitutions happen only in a private temporary config.
    rendered=rendered.split(old).join(next);
  }
  fs.writeFileSync(config,"pid "+root+"/nginx.pid; error_log "+root+"/error.log; worker_processes 1; "+
    "events { worker_connections 32; } http { "+["client_body","proxy","fastcgi","uwsgi","scgi"].map(k=>k+"_temp_path "+root+"/"+k+";").join(" ")+
    "\n"+rendered+"\n}",{mode:0o600,flag:"wx"});
  const args=["-p",root+"/","-c",config];
  execFileSync("nginx",[...args,"-t"],{stdio:"ignore",timeout:10000});
  const ca=fs.readFileSync(cert);
  const child=spawn("nginx",[...args,"-g","daemon off;"],{stdio:"ignore"});
  const exited=once(child,"exit");exited.catch(()=>{});
  async function stop(){
    if(child.exitCode===null&&child.signalCode===null)child.kill("SIGTERM");
    const timer=setTimeout(()=>child.kill("SIGKILL"),5000);
    try{assert.deepEqual(await exited,[0,null],"TLS proxy did not stop gracefully");}finally{clearTimeout(timer);}
  }
  function request(method,route,body,cookie,requestOrigin=ORIGIN,host="vahedchi.ir"){
    return new Promise((resolve,reject)=>{
      const data=body===undefined?undefined:Buffer.from(JSON.stringify(body));
      const headers={host,origin:requestOrigin,"x-forwarded-proto":"http","x-forwarded-host":"fixture.invalid","x-forwarded-for":"192.0.2.1"};
      if(data){headers["content-type"]="application/json";headers["content-length"]=data.length;}
      if(cookie)headers.cookie=cookie;
      const req=https.request({hostname:"127.0.0.1",port,path:route,method,headers,ca,rejectUnauthorized:true,
        servername:"",checkServerIdentity:(_name,peer)=>require("node:tls").checkServerIdentity("127.0.0.1",peer),
        signal:AbortSignal.timeout(70000)},res=>{
        try{policy(res);}catch(e){reject(e);res.destroy();return;}
        const chunks=[];let size=0;
        res.on("data",chunk=>{size+=chunk.length;if(size>65*1024*1024)res.destroy(Error("TLS response bound"));else chunks.push(chunk);});
        res.on("error",reject);res.on("aborted",()=>reject(Error("Interrupted TLS response")));
        res.on("end",()=>{if(!res.complete)return reject(Error("Incomplete TLS response"));resolve({status:res.statusCode,headers:res.headers,bytes:Buffer.concat(chunks)});});
      });
      req.on("error",reject);req.end(data);
    });
  }
  async function probe(){
    const checks=[["/","vahedchi.ir",200],["/login","vahedchi.ir",200],
      ["/rehearsal/typed-views.js","vahedchi.ir",200],["/rehearsal/typed-views.css","vahedchi.ir",200],
      ["/health","vahedchi.ir",404],["/scope.sqlite","vahedchi.ir",404],["/root-credential","vahedchi.ir",404],
      ["/","example.invalid",421]];
    for(const [route,host,status] of checks){
      const res=await request("GET",route,undefined,null,ORIGIN,host);assert.equal(res.status,status,route);
      assert.equal(res.headers["set-cookie"],undefined);assert.equal(res.headers["content-disposition"],undefined);
      if(status===200)assert.ok(res.bytes.length>0);
    }
    return checks.length;
  }
  try{
    let ready=false;
    for(let i=0;i<50;i++){
      assert.equal(child.exitCode,null,"TLS proxy exited early");assert.equal(child.signalCode,null);
      try{if((await request("GET","/health")).status===404){ready=true;break;}}catch{}
      await sleep(100);
    }
    assert.ok(ready,"TLS proxy readiness failed");
    return {port,probe,stop,post:(p,route,body,cookie,o)=>{assert.equal(p,port);return request("POST",route,body,cookie,o);}};
  }catch(e){await stop();throw e;}
}
module.exports={start};
