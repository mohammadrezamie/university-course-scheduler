"use strict";
// Explicit opt-in rehearsal. This does not provision infrastructure or activate TLS.
const {resolve}=require("node:path");
const {readFileSync,lstatSync}=require("node:fs");
const {startLocalServer}=require("../src/local-server");
async function main(){
 const [workspace,accounts]=process.argv.slice(2);
 const origin=process.env.VAHEDCHIN_HTTPS_ORIGIN;
 const secretPath=process.env.VAHEDCHIN_PROXY_SECRET_FILE;
 const port=Number(process.env.VAHEDCHIN_PORT||8765);
 if(process.argv.length!==4||!workspace||!accounts||!origin||!secretPath||!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid shared pilot configuration.");
 const stat=lstatSync(secretPath);
 if(!stat.isFile()||stat.size>128||(process.platform!=="win32"&&(stat.mode&0o077)!==0))throw Error("Proxy secret must be a restricted regular file.");
 const proxySecret=readFileSync(secretPath,"utf8").trim();
 const server=await startLocalServer(resolve(workspace),{accountsFile:resolve(accounts),port,shared:{origin,proxySecret}});
 console.log("Synthetic shared-mode upstream listening on "+server.url+"; configured HTTPS origin: "+server.origin);
 console.log("No public listener or TLS certificate is provisioned. Fictional data only.");
 for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>server.close().catch(()=>{process.exitCode=1;}));
}
main().catch(error=>{console.error(error.code||"SHARED_PILOT_CONFIGURATION_ERROR");process.exitCode=1;});
