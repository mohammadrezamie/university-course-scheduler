"use strict";
const {resolve}=require("node:path");
const {initializeLocalWorkspace}=require("../src/local-workspace");
const {startLocalServer}=require("../src/local-server");
async function main(){
 const [command,file,extra]=process.argv.slice(2);
 if(command==="accounts-init"&&file&&extra&&process.argv.length===5){const result=require("../src/local-accounts").initializeAccounts(resolve(file),extra);console.log("Copy this one-time displayed credential privately: "+result.secret);return;}
 if(command==="init-empty"&&file&&extra&&process.argv.length===5){initializeLocalWorkspace(resolve(file),{initialTermName:extra});console.log("Empty synthetic rehearsal database initialized; no real records authorized.");return;}
 if(!file||!["init","serve"].includes(command)||(process.argv.length!==4&&!(command==="serve"&&process.argv.length===5))){
  throw Error("Usage: node scripts/local-workspace.js init|serve /private/path/workspace.sqlite");
 }
 const path=resolve(file);
 if(command==="init"){initializeLocalWorkspace(path);console.log("Synthetic local database initialized.");return;}
 const server=await startLocalServer(path,{port:0,accountsFile:extra?resolve(extra):null});
 console.log("Synthetic local workspace (fictional data only): "+server.url);
 for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>server.close().catch(()=>{process.exitCode=1;}));
}
main().catch(error=>{console.error(error.code||"LOCAL_WORKSPACE_ERROR");process.exitCode=1;});
