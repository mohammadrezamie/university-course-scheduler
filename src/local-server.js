"use strict";

const http=require("node:http");
const {readFileSync}=require("node:fs");
const {join}=require("node:path");
const {randomBytes,timingSafeEqual}=require("node:crypto");
const {openLocalWorkspace}=require("./local-workspace");
const {openAccounts}=require("./local-accounts");
const {accountPage}=require("./account-page");
const MAX_REQUEST=2_000_000;
function clientScript(token,identity=null){
 return `<script>
 window.localPilot=true;
 window.localAccountMode=${JSON.stringify(!!identity)};
 if(window.localAccountMode)document.addEventListener("DOMContentLoaded",()=>{const bar=document.createElement("div");bar.style.cssText="padding:8px;text-align:center";const out=document.createElement("button");out.textContent="خروج";out.onclick=async()=>{await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json","X-Vahedchin-Local":${JSON.stringify(token)}},body:JSON.stringify({method:"accountLogout",args:[]})});location.replace("/");};bar.append(out);if(${JSON.stringify(identity?.role==="root")}){const a=document.createElement("a");a.href="/accounts";a.textContent="مدیریت حساب‌ها";bar.append(a);}document.body.prepend(bar);});
 window.pilotDemo=new Proxy({}, {get(_target,name){return async (...args)=>{
  const response=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json","X-Vahedchin-Local":${JSON.stringify(token)}},body:JSON.stringify({method:name,args,revision:window.localRevision??null})});
  const data=await response.json();
  if(response.status===401){location.replace("/");throw Error("نشست پایان یافته است.");}
  if(!response.ok)throw Error(data.error||"ارتباط محلی ناموفق است.");
  window.localRevision=data.revision;
  return data.result;
 };}});
 </script>`;
}
// Shared synthetic pilot trusts only an explicitly configured same-host TLS proxy.
function sharedConfig(shared,accountsFile){
 if(shared==null)return null;
 if(!accountsFile||typeof shared.origin!=="string"||typeof shared.proxySecret!=="string"||!/^[a-f0-9]{64}$/.test(shared.proxySecret))throw Error("Shared mode requires an account database and a private 256-bit proxy secret.");
 let u;
 try{u=new URL(shared.origin);}catch{throw Error("Invalid shared HTTPS origin.");}
 if(u.protocol!=="https:"||u.origin!==shared.origin||u.username||u.password||u.hostname==="localhost"||u.hostname==="127.0.0.1"||u.hostname==="[::1]")throw Error("Shared mode requires a canonical non-loopback HTTPS origin.");
 return {origin:u.origin,host:u.host,proxySecret:shared.proxySecret};
}
function matchesSecret(value,secret){
 return typeof value==="string"&&/^[a-f0-9]{64}$/.test(value)&&timingSafeEqual(Buffer.from(value),Buffer.from(secret));
}
async function startLocalServer(file,{port=0,accountsFile=null,shared=null}={}){
 const trusted=sharedConfig(shared,accountsFile);
 const cookieName=trusted?"__Host-vchsession":"vchsession";
 const cookie=(value,maxAge)=>cookieName+"="+value+"; HttpOnly; SameSite=Strict; Path=/; Max-Age="+maxAge+(trusted?"; Secure":"");
 const workspace=openLocalWorkspace(file);
 let accounts;
 try{accounts=accountsFile?openAccounts(accountsFile):null;}catch(e){workspace.close();throw e;}
 const token=randomBytes(32).toString("hex");
 const ui=readFileSync(join(__dirname,"../web/Index.html"),"utf8");
 const fontStyle=ui.match(/<style id="vahedchin-font">[\s\S]*?<\/style>/)?.[0]||"";
 const footer=ui.match(/<footer class="identity-footer"[\s\S]*?<\/footer>/)?.[0];
 if(!footer||(footer.match(/class="brand-partner"/g)||[]).length!==6){accounts?.close();workspace.close();throw Error("Missing six partner marks.");}
 const html=ui.replace("<!-- DEMO_RUNTIME -->",()=>clientScript(token));
 if(html===ui){accounts?.close();workspace.close();throw Error("Missing UI runtime marker.");}
 let origin=trusted?.origin;
 const server=http.createServer(async(req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Frame-Options","DENY");
  if(trusted)res.setHeader("Strict-Transport-Security","max-age=86400");
  const reply=(status,value)=>{res.writeHead(status,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(value));};
  // Never derive identity or public origin from untrusted forwarded headers.
  if(trusted&&(!matchesSecret(req.headers["x-vahedchin-proxy"],trusted.proxySecret)||req.socket.remoteAddress!=="127.0.0.1")){reply(403,{error:"دسترسی درگاه نامعتبر است."});return;}
  if(req.headers.host!==new URL(origin).host){reply(403,{error:"دسترسی محلی نامعتبر است."});return;}
  if(req.method==="GET"&&req.url==="/healthz"&&trusted){reply(200,{ok:true,mode:"synthetic-shared"});return;}
  const session=(req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(cookieName+"="))?.slice(cookieName.length+1);
  if(req.method==="GET"&&["/","/accounts"].includes(req.url)){
   if(req.headers["sec-fetch-site"]==="cross-site"){reply(403,{error:"دسترسی محلی نامعتبر است."});return;}
   const who=accounts?.identity(session);if(req.url==="/accounts"&&who?.role!=="root"){reply(403,{error:"دسترسی ندارید."});return;}
   res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});
   res.end(accounts?(who?(req.url==="/accounts"?accountPage(token,true,fontStyle,footer):ui.replace("<!-- DEMO_RUNTIME -->",()=>clientScript(token,who))):accountPage(token,false,fontStyle,footer)):html);return;
  }
  if(req.method!=="POST"||req.url!=="/rpc"){reply(404,{error:"مسیر نامعتبر است."});return;}
  const supplied=req.headers["x-vahedchin-local"];
  if(req.headers.origin!==origin||!matchesSecret(supplied,token)||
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
   if(!request||typeof request.method!=="string"||!Array.isArray(request.args)||request.args.length>5){reply(400,{error:"درخواست نامعتبر است."});return;}
   if(accounts&&request.method==="accountLogin"){const value=accounts.login(...request.args);accounts.logout(session);res.setHeader("Set-Cookie",cookie(value,28800));reply(200,{result:{ok:true}});return;}
   const who=accounts?.identity(session);
   if(accounts&&!who){reply(401,{error:"ابتدا وارد حساب شوید."});return;}
   if(accounts&&request.method==="accountLogout"){accounts.logout(session);res.setHeader("Set-Cookie",cookie("",0));reply(200,{result:{ok:true}});return;}
   if(accounts&&request.method==="accountManage"){reply(200,{result:accounts.manage(session,...(request.args||[]))});return;}
   const result=workspace.call(request.method,request.args,request.revision,who||null);
   reply(200,result);
  }catch(error){
   // Do not leak database paths or stack traces to the client.
   const message=typeof error.message==="string"&&/^[\u0600-\u06ff]/.test(error.message)?error.message:"ذخیره یا خواندن اطلاعات ناموفق بود.";
   reply(error.code==="STALE_REVISION"?409:error.code==="DENIED"?403:error.code==="RATE_LIMIT"?429:400,{error:message});
  }
 });
 server.requestTimeout=15000;
 server.headersTimeout=10000;
 try{
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(port,"127.0.0.1",resolve);});
 }catch(error){accounts?.close();workspace.close();throw error;}
 const localUrl="http://127.0.0.1:"+server.address().port;
 if(!trusted)origin=localUrl;
 return {url:localUrl,origin,close:()=>new Promise((resolve,reject)=>server.close(error=>{accounts?.close();workspace.close();error?reject(error):resolve();}))};
}
module.exports={startLocalServer};
