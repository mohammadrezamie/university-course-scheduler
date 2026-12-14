"use strict";
const {resolve}=require("node:path");
const {initializeLocalWorkspace}=require("../src/local-workspace");
const {startLocalServer}=require("../src/local-server");
async function main(){
 const [command,file]=process.argv.slice(2);
 if(!file||!["init","serve"].includes(command)||process.argv.length!==4){
  throw Error("Usage: node scripts/local-workspace.js init|serve /private/path/workspace.sqlite");
 }
 const path=resolve(file);
 if(command==="init"){initializeLocalWorkspace(path);console.log("Synthetic local database initialized.");return;}
 const server=await startLocalServer(path,{port:0});
 console.log("Synthetic local workspace (fictional data only): "+server.url);
 for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>server.close().catch(()=>{process.exitCode=1;}));
}
main().catch(error=>{console.error(error.code||"LOCAL_WORKSPACE_ERROR");process.exitCode=1;});
