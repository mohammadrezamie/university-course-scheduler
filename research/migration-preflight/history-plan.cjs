"use strict";
// Historical provenance only. No account activation or fabrication of target audit generations.
const {scopePlan}=require("./scope-plan.cjs");
const {createHash}=require("node:crypto");
const fail=()=>{throw Error("Legacy history mapping refused.");};
const check=v=>{if(!v)fail();};
const key=parts=>createHash("sha256").update(JSON.stringify(parts)).digest("hex");
function historyPlan(workspace,accounts,request){
 const scope=scopePlan(workspace,accounts,request),p=JSON.parse(workspace.payload).payload;
 const terms=new Map(scope.terms.map(t=>[t.sourceTerm,t]));
 const identities=new Map(accounts.accounts.map(a=>[a.id,a]));
 const names=new Map(accounts.accounts.map(a=>[a.username,a.id]));
 const seen=new Set(),events=[];
 function add(kind,ordinal,event,term,target=null){
  const m=term===null?null:terms.get(term);
  check(term===null||m);
  const id=key([kind,term,ordinal]);check(!seen.has(id));seen.add(id);
  const actorId=identities.has(event.actor)?event.actor:null;
  // A missing actor is preserved as an unresolved historical identity, never mapped to root.
  const actorKind=actorId!==null?"legacy-account":kind==="account"&&event.actor==="offline-operator"?"offline-operator":"unresolved";
  events.push({id,kind,ordinal,space:m?.workspaceId??null,term,file:m?.fileId??null,
   sourceActor:event.actor,actorKind,sourceAccountId:actorId,sourceTargetId:target,
   event:structuredClone(event)});
 }
 p.events.forEach((e,i)=>add("registry",i,e,e.term));
 for(const s of p.stores)s.state.audit.forEach((e,i)=>add("term",i,e,s.term));
 accounts.audit.forEach((e,i)=>{const target=names.get(e.target);check(target);add("account",i,e,null,target);});
 check(events.length===p.events.length+p.stores.reduce((n,s)=>n+s.state.audit.length,0)+accounts.audit.length);
 const grantsByActor=new Map();
 for(const g of scope.grants){if(!grantsByActor.has(g.actorId))grantsByActor.set(g.actorId,[]);grantsByActor.get(g.actorId).push({workspaceId:g.workspaceId,role:g.role});}
 const accountCrosswalk=accounts.accounts.map(a=>({sourceId:a.id,sourceUsername:a.username,sourceRole:a.role,sourceActive:a.active===1,
  sourceGeneration:a.generation,targetAccountId:null,activationAllowed:false,
  disposition:a.role==="root"?"separate-root-bootstrap":a.active===1?"requires-explicit-reinvitation":"retain-disabled-history",
  requestedGrants:grantsByActor.get(a.id)||[]}));
 return {version:1,source:scope.source,accountCrosswalk,events,importAllowed:false};
}
module.exports={historyPlan};
