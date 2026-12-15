"use strict";
// Operator-only synthetic rehearsal. No web route, automatic restore, or service operation.
const {resolve}=require("node:path"),{openSync,fstatSync,readSync,closeSync,constants}=require("node:fs");
const {codec}=require("../src/local-workspace");
const {createCoordinatedBackup,verifyCoordinatedBackup,restoreCoordinatedBackup}=require("../src/encrypted-backup");
const {exportAccountRecord,recoverRootOffline}=require("../src/local-accounts");
function readKey(path){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));
 try{const st=fstatSync(fd);if(!st.isFile()||st.size!==32||(process.platform!=="win32"&&(st.mode&0o077)!==0))throw Error("Invalid private key file.");const key=Buffer.alloc(32);if(readSync(fd,key,0,32,null)!==32||readSync(fd,Buffer.alloc(1),0,1,null)!==0){key.fill(0);throw Error("Invalid private key.");}return key;}finally{closeSync(fd);}
}
function main(){
 const [command,...args]=process.argv.slice(2);
 if(command==="root-id"&&args.length===2&&args[1]==="--offline"&&process.stdout.isTTY){const r=exportAccountRecord(resolve(args[0]));console.log("Private protected root ID: "+r.accounts.find(x=>x.role==="root").id);return;}
 if(command==="root-recover"&&args.length===3&&args[2]==="--offline"&&process.stdout.isTTY){const r=recoverRootOffline(resolve(args[0]),args[1]);console.log("Copy this one-time credential privately: "+r.secret);return;}
 if(!["create","verify","restore"].includes(command)||args.length!==({create:5,verify:2,restore:3}[command])||(command==="create"&&args[4]!=="--offline"))throw Error("Invalid recovery invocation.");
 const key=readKey(resolve(args[0]));
 try{
  if(command==="create")createCoordinatedBackup(resolve(args[1]),resolve(args[2]),resolve(args[3]),key,codec);
  else if(command==="verify")verifyCoordinatedBackup(resolve(args[1]),key,codec);
  else restoreCoordinatedBackup(resolve(args[1]),resolve(args[2]),key,codec);
  console.log("Recovery operation verified; no service or active database replaced.");
 }finally{key.fill(0);}
}
try{main();}catch{console.error("RECOVERY_OPERATION_FAILED");process.exitCode=1;}
