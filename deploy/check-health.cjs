"use strict";
// Read-only health probe; never print credentials or response payload.
const {request}=require("node:http");
const {readFileSync,lstatSync}=require("node:fs");
function healthConfig(env){
 const origin=env.VAHEDCHIN_HTTPS_ORIGIN,port=Number(env.VAHEDCHIN_PORT||8765),file=env.VAHEDCHIN_PROXY_SECRET_FILE;
 if(!origin||!file||!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid configuration");
 const u=new URL(origin);
 if(u.protocol!=="https:"||u.origin!==origin)throw Error("Invalid origin");
 const st=lstatSync(file);
 if(!st.isFile()||st.size>128||(process.platform!=="win32"&&(st.mode&0o077)!==0))throw Error("Invalid secret file");
 const secret=readFileSync(file,"utf8").trim();
 if(!/^[a-f0-9]{64}$/.test(secret))throw Error("Invalid secret");
 return {host:u.host,port,secret};
}
function probe(config){
 return new Promise((resolve,reject)=>{
  const req=request({hostname:"127.0.0.1",port:config.port,path:"/healthz",method:"GET",headers:{Host:config.host,"X-Vahedchin-Proxy":config.secret},timeout:3000},res=>{
   let raw="";res.setEncoding("utf8");res.on("data",x=>{raw+=x;if(raw.length>1024)req.destroy(Error("Oversized health response"));});
   res.on("error",reject);res.on("end",()=>{try{const v=JSON.parse(raw);if(res.statusCode!==200||v.ok!==true||v.mode!=="synthetic-shared")throw Error("Unhealthy");resolve(true);}catch(e){reject(e);}});
  });req.on("timeout",()=>req.destroy(Error("Timeout")));req.on("error",reject);req.end();
 });
}
if(require.main===module)Promise.resolve().then(()=>probe(healthConfig(process.env))).then(()=>console.log("Synthetic upstream health verified.")).catch(()=>{console.error("HEALTH_CHECK_FAILED");process.exitCode=1;});
module.exports={healthConfig,probe};
