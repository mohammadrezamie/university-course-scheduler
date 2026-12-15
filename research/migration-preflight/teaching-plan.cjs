"use strict";
// Private legacy teaching projection. No invented room, workload, approval or component scheduling.
const {catalogPlan}=require("./catalog-plan.cjs");
const {parseWorkspace}=require("../../src/sheets-adapter");
const {createScheduler}=require("../../src/scheduler");
const {createHash}=require("node:crypto");
const fail=()=>{throw Error("Legacy teaching mapping refused.");};
const check=v=>{if(!v)fail();};
const stable=(kind,f,id)=>"legacy-"+createHash("sha256").update(JSON.stringify([kind,f.space,f.term,f.file,id])).digest("hex");
const days=["Saturday","Sunday","Monday","Tuesday","Wednesday","Thursday","Friday"];
const minute=v=>{check(typeof v==="string"&&/^\d{2}:\d{2}$/.test(v));const [h,m]=v.split(":").map(Number);check(h<=23&&m<60);return h*60+m;};
function teachingPlan(workspace,accounts,request){
 const catalog=catalogPlan(workspace,accounts,request),p=JSON.parse(workspace.payload).payload;
 const contexts=[],rules=[],rooms=[],offerings=[],sections=[],sessions=[],quality=[];
 for(const f of catalog.files){
  const stamp={space:f.space,term:f.term,file:f.file},store=p.stores.find(s=>s.term===f.term);
  check(store);const w=parseWorkspace(store.state.data,f.term,{demo:true}),context=stable("context",f,f.file);
  const cMap=new Map(catalog.courses.filter(x=>x.file===f.file).map(x=>[x.sourceId,x]));
  const iMap=new Map(catalog.instructors.filter(x=>x.file===f.file).map(x=>[x.sourceId,x]));
  const slots=new Map(w.profile.slots.map(x=>[x.id,x]));
  contexts.push({...stamp,id:context,name:f.name});
  const roomMap=new Map(),audits=new Map(createScheduler(w).audit().map(a=>[a.id,a]));
  for(const r of w.rooms){
   const materialize=typeof r.name==="string"&&r.name.length>0&&r.name.length<=120&&!/[\x00-\x1f\x7f-\x9f]/.test(r.name)&&(r.capacity===null||Number.isSafeInteger(r.capacity)&&r.capacity>=0&&r.capacity<=1000000);
   const mapped={...stamp,context,id:stable("room",f,r.id),sourceId:r.id,name:r.name,capacity:r.capacity,types:r.types,availability:r.availability,materialize};
   rooms.push(mapped);roomMap.set(r.id,mapped);
  }
  for(const i of w.instructors){
   const teacher=iMap.get(i.id);check(teacher);
   const eligible=i.eligible.map(c=>{check(cMap.has(c));return [f.file,cMap.get(c).id];}).sort((a,b)=>a[1]<b[1]?-1:a[1]>b[1]?1:0);
   const availability=i.availability.filter(a=>a.confirmed).map(a=>{const day=days.indexOf(a.day),start=minute(a.start),end=minute(a.end);check(day>=0&&start<end);return [day,start,end];});
   const windows=[...new Map(availability.map(x=>[JSON.stringify(x),x])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
   check(eligible.length<=1000&&windows.length<=200);
   // Empty evidence is unknown, not an explicit rule forbidding every course/time.
   rules.push({...stamp,context,instructor:teacher.id,sourceId:i.id,eligible,availability:windows,maxOccupiedMinutes:null,sourceMax100:teacher.max100,materialize:eligible.length>0&&windows.length>0,syntheticOnly:true});
  }
  for(const s of w.sections){
   const c=cMap.get(s.course),i=iMap.get(s.instructor),slot=slots.get(s.slot);
   check(c&&i&&slot&&days.includes(s.day));
   const id=stable("offering",f,s.id),component=stable("component",f,s.id);
   // Each legacy section is its own source record. A group label alone is not equivalence approval.
   // Preserve approved rows historically; never promote them to a new approval.
   const materialize=s.state==="draft"||s.state==="cancelled";
   const room=roomMap.get(s.room),audit=audits.get(s.id),rule=rules.find(x=>x.file===f.file&&x.instructor===i.id);
   const day=days.indexOf(s.day),startMinute=minute(slot.start),endMinute=minute(slot.end);
   const blockers=[];
   if(s.state!=="draft")blockers.push("non-active-draft");
   if(!room?.materialize)blockers.push("missing-or-unmappable-room");
   if(!audit?.ok)blockers.push("source-validation-required");
   if(!rule?.materialize)blockers.push("teacher-evidence-required");
   if(!Number.isSafeInteger(s.revision)||s.revision<1)blockers.push("invalid-source-revision");
   const sessionMaterialized=materialize&&blockers.length===0;
   const sessionId=sessionMaterialized?stable("session",f,s.id):null;
   sections.push({...stamp,sourceId:s.id,sourceGroup:s.group,sourceState:s.state,sourceRevision:s.revision,sourceLocked:s.locked,offering:materialize?id:null,session:sessionId,course:c.id,instructor:i.id,sourceSlot:s.slot,sourceRoom:s.room,day,startMinute,endMinute,teachingSegments:slot.segments,sourceErrors:audit?.errors.map(e=>e.code)??[],sourceWarnings:audit?.warnings.map(e=>e.code)??[],sessionBlockers:blockers,reviewRequired:true});
   if(materialize)offerings.push({...stamp,id,component,sourceId:s.id,course:c.id,theory100:c.theory100,practical100:c.practical100,cancelled:s.state==="cancelled",sourceLocked:s.locked,capacity:null,coverage:"pending",sessionMaterialized});
   if(sessionMaterialized)sessions.push({...stamp,context,id:sessionId,offering:id,component,instructor:i.id,room:room.id,day,startMinute,endMinute,locked:s.locked,revision:s.revision,rulesChecked:true,occupiedLimitKnown:false,publicationAllowed:false,resourceBooking:false});

  }
  // Aggregate survey evidence is not a manual assessment: preserve all original rows, mapped identities and source term.
  const [header,...rows]=store.state.qualityTabs["ارزیابی تجمیعی"];
  for(const [ordinal,row] of rows.entries()){
   const x=Object.fromEntries(header.map((k,j)=>[k,row[j]])),c=cMap.get(String(x["شناسه درس"]).trim()),i=iMap.get(String(x["شناسه استاد"]).trim());
   quality.push({...stamp,ordinal,course:c?.id??null,instructor:i?.id??null,sourceTerm:x["شناسه ترم"],sourceCriterion:x["شناسه معیار"],row:structuredClone(row),manualAssessment:false});
  }
 }
 return {contexts,rules,rooms,offerings,sections,sessions,quality,publicationAllowed:false,importAllowed:false};
}
module.exports={teachingPlan};
