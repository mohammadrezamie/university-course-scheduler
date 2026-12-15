"use strict";
// Read-only first-install gate. No systemctl mutation, port binding, secrets, or external traffic.
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
const ROOTS=["/opt/vahedchi-scheduler/releases","/var/lib/vahedchi-scheduler","/etc/vahedchi-scheduler"];
const MIN_AVAILABLE_MIB=768,MIN_DISK_MIB=2048,MIN_INODES=10000;
function supportedNode(version){const m=/^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);return !!m&&((+m[1]===22&&+m[2]>=24)||(+m[1]===26&&+m[2]>=15));}
function availableMemory(text){const match=/^MemAvailable:\s+(\d+)\s+kB$/m.exec(text);return match?Number(match[1])/1024:NaN;}
function listeningPort(text,port){
 // ss -H -ltn: state, receive queue, send queue, local endpoint, peer endpoint.
 return text.split("\n").some(l=>{const cols=l.trim().split(/\s+/);return cols[0]==="LISTEN"&&cols[3]?.endsWith(":"+port);});
}
function inspectPath(p){
 // Refuse symlink ancestors even if the leaf has not yet been provisioned.
 let current="/";
 for(const part of p.split("/").filter(Boolean)){current=path.join(current,part);let st;
  try{st=fs.lstatSync(current);}catch(e){if(e.code==="ENOENT")return {safe:true,exists:false,ancestor:path.dirname(current)};throw e;}
  if(st.isSymbolicLink()||!st.isDirectory())return {safe:false,exists:false,ancestor:current};
 }
 return {safe:true,exists:true,ancestor:p};
}
function filesystem(p){const s=fs.statfsSync(p,{bigint:true});return {freeMiB:Number(s.bavail*s.bsize/1048576n),inodes:Number(s.ffree)};}
function evaluate(s){
 const out=[],add=(name,ok)=>out.push({name,ok:!!ok});
 add("linux-host",s.platform==="linux");add("supported-node",supportedNode(s.node));
 add("non-root-operator",Number.isInteger(s.uid)&&s.uid!==0);
 add("memory-headroom",Number.isFinite(s.availableMiB)&&s.availableMiB>=MIN_AVAILABLE_MIB);
 add("listener-inventory",s.ssOk===true);
 add("candidate-port-free",s.ssOk===true&&!s.portBusy);
 add("dedicated-paths",s.paths.length===ROOTS.length&&s.paths.every(p=>p.safe));
 add("filesystem-headroom",s.paths.length===ROOTS.length&&s.paths.every(p=>p.safe&&p.freeMiB>=MIN_DISK_MIB&&p.inodes>=MIN_INODES));
 add("service-status-inventory",s.unitKnown===true);
 add("no-existing-active-service",s.unitKnown===true&&!s.unitActive);
 return out;
}
function collect(){
 const port=Number(process.env.VAHEDCHIN_PORT||8765);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid candidate port");
 const ss=spawnSync("ss",["-H","-ltn"],{encoding:"utf8",timeout:5000,maxBuffer:1024*1024});
 const unit=spawnSync("systemctl",["show","vahedchi-scheduler.service","--property=LoadState","--property=ActiveState"],{encoding:"utf8",timeout:5000,maxBuffer:16384});
 const load=/^LoadState=(\S+)$/m.exec(unit.stdout||"")?.[1],active=/^ActiveState=(\S+)$/m.exec(unit.stdout||"")?.[1];
 // A known inactive/nonexistent unit is acceptable; unknown state is not.
 const unitKnown=!unit.error&&typeof load==="string"&&["loaded","not-found"].includes(load)&&typeof active==="string";
 const paths=ROOTS.map(p=>{const info=inspectPath(p);return info.safe?{...info,...filesystem(info.ancestor)}:info;});
 return {platform:process.platform,node:process.version,uid:process.getuid?.(),availableMiB:availableMemory(fs.readFileSync("/proc/meminfo","utf8")),ssOk:ss.status===0&&!ss.error,portBusy:listeningPort(ss.stdout||"",port),paths,unitKnown,unitActive:active!=="inactive",port};
}
if(require.main===module){
 try{
  const s=collect(),checks=evaluate(s);
  for(const x of checks)console.log("["+ (x.ok?"OK":"FAIL")+"] "+x.name);
  console.log("Candidate port: "+s.port+"; available memory MiB: "+Math.floor(s.availableMiB));
  console.log("Read-only first-install gate; no runtime, proxy, database, or other application changed.");
  console.log("Manual gates: owner approval, current other-service health, maintenance coordination, DNS/TLS and Iran reachability, private backup/restore.");
  if(checks.some(x=>!x.ok))process.exitCode=1;
 }catch{console.error("HOST_PREFLIGHT_FAILED");process.exitCode=1;}
}
module.exports={ROOTS,supportedNode,availableMemory,listeningPort,inspectPath,evaluate};
