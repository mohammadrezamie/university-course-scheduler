"use strict";

const http=require("node:http");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const {randomBytes,timingSafeEqual}=require("node:crypto");
const {openLocalWorkspace}=require("./local-workspace");
const MAX_REQUEST=2_000_000;
function clientScript(token){
 return `<script>
 window.localPilot=true;
 window.pilotDemo=new Proxy({}, {get(_target,name){return async (...args)=>{
  const response=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json","X-Vahedchin-Local":${JSON.stringify(token)}},body:JSON.stringify({method:name,args,revision:window.localRevision??null})});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||"ارتباط محلی ناموفق است.");
  window.localRevision=data.revision;
  return data.result;
 };}});
 </script>`;
}
async function startLocalServer(file,{port=0}={}){
 const workspace=openLocalWorkspace(file);
 const token=randomBytes(32).toString("hex");
 const ui=readFileSync(join(__dirname,"../web/Index.html"),"utf8");
 const html=ui.replace("<!-- DEMO_RUNTIME -->",()=>clientScript(token));
 if(html===ui){workspace.close();throw Error("Missing UI runtime marker.");}
 let origin;
 const server=http.createServer(async(req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Frame-Options","DENY");
  const reply=(status,value)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(value));};
  if(req.headers.host!==new URL(origin).host){reply(403,{error:"دسترسی محلی نامعتبر است."});return;}
  if(req.method==="GET"&&req.url==="/"){
   if(req.headers["sec-fetch-site"]==="cross-site"){reply(403,{error:"دسترسی محلی نامعتبر است."});return;}
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(html);return;
  }
  if(req.method!=="POST"||req.url!=="/rpc"){reply(404,{error:"مسیر نامعتبر است."});return;}
  const supplied=req.headers["x-vahedchin-local"];
  if(req.headers.origin!==origin||typeof supplied!=="string"||!/^[a-f0-9]{64}$/.test(supplied)||
     !timingSafeEqual(Buffer.from(supplied),Buffer.from(token))||
     req.headers["content-type"]!=="application/json"){
   reply(403,{error:"دسترسی محلی نامعتبر است."});return;
  }
  try{
   const chunks=[];let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    if(size>MAX_REQUEST){reply(413,{error:"حجم درخواست بیش از حد مجاز است."});return;}
    chunks.push(chunk);
   }
   let request;
   try{request=JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{reply(400,{error:"درخواست نامعتبر است."});return;}
   if(!request||typeof request.method!=="string"){reply(400,{error:"درخواست نامعتبر است."});return;}
   const result=workspace.call(request.method,request.args,request.revision);
   reply(200,result);
  }catch(error){
   // Do not leak database paths or stack traces to the client.
   const message=typeof error.message==="string"&&/^[\u0600-\u06ff]/.test(error.message)?error.message:"ذخیره یا خواندن اطلاعات ناموفق بود.";
   reply(error.code==="STALE_REVISION"?409:400,{error:message});
  }
 });
 server.requestTimeout=15000;
 server.headersTimeout=10000;
 try{
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",resolve);});
 }catch(error){workspace.close();throw error;}
 origin="http://127.0.0.1:"+server.address().port;
 return {url:origin,close:()=>new Promise((resolve,reject)=>server.close(error=>{workspace.close();error?reject(error):resolve();}))};
}
module.exports={startLocalServer};
