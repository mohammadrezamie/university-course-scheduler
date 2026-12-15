"use strict";
// Read-only synthetic migration planning. No account/session authority or importer.
const {createHash}=require("node:crypto");
const {inventory}=require("./inventory.cjs");
const fail=()=>{throw Error("Invalid or ambiguous scope mapping.");};
const check=v=>{if(!v)fail();};
const shape=(x,keys)=>check(x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)));
const id=x=>{check(typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x));return x;};
const label=x=>{check(typeof x==="string"&&x.length>=1&&x.length<=120&&x===x.trim()&&!/[\u0000-\u001f]/.test(x));return x;};
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
// Bind to the complete validated source domain payload and non-secret account lifecycle metadata.
// No verifier, salt, token, username or password enters the plan or account binding.
function binding(workspace,accounts){
 inventory(workspace,accounts);
 return {revision:workspace.revision,checksum:workspace.checksum,
  accountState:hash(accounts.accounts.map(a=>[a.id,a.role,a.active,a.generation]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0))};
}
function scopePlan(workspace,accounts,request){
 const source=binding(workspace,accounts);
 shape(request,["source","workspaces","terms","grants"]);
 shape(request.source,["revision","checksum","accountState"]);
 check(Object.keys(source).every(k=>source[k]===request.source[k]));
 check(Array.isArray(request.workspaces)&&request.workspaces.length>=1&&request.workspaces.length<=1000);
 check(Array.isArray(request.terms)&&Array.isArray(request.grants)&&request.grants.length<=100000);
 const p=JSON.parse(workspace.payload).payload;
 const termIds=new Set(p.registry.terms.map(t=>t.id));
 const ws=new Map(),files=new Set(),terms=new Map(),grants=new Map();
 for(const w of request.workspaces){
  shape(w,["id","name"]);id(w.id);label(w.name);check(!ws.has(w.id));
  ws.set(w.id,{id:w.id,name:w.name});
 }
 // Preserve each entire legacy term store. No implicit split by program or title.
 for(const t of request.terms){
  shape(t,["sourceTerm","workspaceId","fileId"]);
  id(t.sourceTerm);id(t.workspaceId);id(t.fileId);
  check(termIds.has(t.sourceTerm)&&ws.has(t.workspaceId)&&!terms.has(t.sourceTerm)&&!files.has(t.fileId));
  terms.set(t.sourceTerm,{sourceTerm:t.sourceTerm,workspaceId:t.workspaceId,fileId:t.fileId});files.add(t.fileId);
 }
 check(terms.size===termIds.size);
 const accountById=new Map(accounts.accounts.map(a=>[a.id,a]));
 for(const g of request.grants){
  shape(g,["workspaceId","actorId","role"]);id(g.workspaceId);id(g.actorId);
  const a=accountById.get(g.actorId);
  check(ws.has(g.workspaceId)&&a&&a.active===1&&a.role==="member"&&["manager","representative"].includes(g.role));
  const key=JSON.stringify([g.workspaceId,g.actorId]);check(!grants.has(key));grants.set(key,{...g});
 }
 // Legacy history is not a membership source. Historical unknown actors stay unresolved.
 const historicalActors=new Set();
 function inspectEvents(rows,term){
  for(const e of rows){
   check(e&&typeof e==="object"&&typeof e.actor==="string"&&e.actor.length>0);
   if(term===null)check(typeof e.term==="string"&&terms.has(e.term));
   historicalActors.add(e.actor);
  }
 }
 inspectEvents(p.events,null);
 const storeByTerm=new Map(p.stores.map(s=>[s.term,s]));
 for(const s of p.stores){check(terms.has(s.term));inspectEvents(s.state.audit,s.term);}
 for(const prog of p.registry.programs)check(terms.has(prog.term));
 for(const link of p.registry.links)check(terms.has(link.term));
 const planned=p.registry.terms.map(t=>{
  const m=terms.get(t.id),s=storeByTerm.get(t.id);check(s);
  // Only reference original identities and checksum. Do not copy records or audit into report.
  return {...m,state:t.archived?"archived":"active",
   programCount:p.registry.programs.filter(x=>x.term===t.id).length,
   sectionLinkCount:p.registry.links.filter(x=>x.term===t.id).length,
   termAuditCount:s.state.audit.length,
   registryEventCount:p.events.filter(x=>x.term===t.id).length};
 });
 return {format:"vahedchi-scope-plan",version:1,source,workspaces:[...ws.values()],terms:planned,grants:[...grants.values()],
  unresolvedHistoricalActorCount:[...historicalActors].filter(a=>!accountById.has(a)).length,
  preservesWholeTerm:true,importAllowed:false,
  blockers:["operator-approved-ownership-and-grants","target-session-scope-and-term-registry","full-identity-and-audit-byte-mapping","credential-and-history-reconciliation","consolidated-offering-and-fractional-credit-mapping","verified-paired-backup-and-isolated-restore"]};
}
module.exports={binding,scopePlan};
