"use strict";

// Local synthetic integration only. Not a production authentication or hosting layer.
const { randomBytes } = require("node:crypto");
const { createMultiTermDemoApi } = require("./demo-api");
const { createDemoBackupCodec } = require("./demo-backup");
const { initializeSnapshotStore, openSnapshotStore } = require("./transactional-store");
const deps = Object.assign({}, ...[
  "slot-rules", "sheets-adapter", "scheduler", "intake", "assignment-service",
  "proposal-service", "quality", "quality-sheets-adapter", "quality-intake",
  "planner", "student-export", "export-files", "academic-scope", "education-report"
].map(name => require("./" + name)));
const fresh = initialTermName => createMultiTermDemoApi(deps,null,{initialTermName});
const codec = createDemoBackupCodec({ stableJson: deps.stableJson, restore: p => createMultiTermDemoApi(deps,p) });
const readMethods = new Set([
  "schedulerBootstrap","schedulerPilotTerms","schedulerSession","schedulerAcademicRead","schedulerHistory",
  "schedulerAccessRead","schedulerIntakeRead","schedulerRead","schedulerQualityEntryRead",
  "schedulerQualityOverview","schedulerPendingEducationRead","schedulerEducationDetailsRead","schedulerEducationReport","schedulerEducationReportFile",
  "schedulerStudentExport","schedulerStudentExportFile","schedulerPropose"
]);
const writeMethods = new Set([
  "schedulerAcademicSave","schedulerIntakeSave","schedulerCustomSlotSave","schedulerCommand",
  "schedulerAcceptProposal","schedulerQualityEntrySave","schedulerEducationDetailsSave","schedulerEducationHeaderSave","schedulerPendingEducationSave"
]);
function fail(code,message){return Object.assign(new Error(message),{code});}
function initializeLocalWorkspace(file,{initialTermName=null}={}){const store=initializeSnapshotStore(file,codec,fresh(initialTermName));store.close();}
function openLocalWorkspace(file){
 const store=openSnapshotStore(file,codec);
 const tickets=new Map();
 function call(method,args,expected,identity=null){
  if(!readMethods.has(method)&&!writeMethods.has(method))throw fail("UNKNOWN_METHOD","عملیات نامعتبر است.");
  if(!Array.isArray(args)||args.length>5)throw fail("INVALID_ARGUMENTS","درخواست نامعتبر است.");
  const {revision,api:restored}=store.read();
  const initial=expected===null&&(method==="schedulerPilotTerms"||(method==="schedulerBootstrap"&&args.length===1&&args[0]===null));
  if(expected!==revision&&!initial){
   throw fail("STALE_REVISION","اطلاعات تغییر کرده است. صفحه را بازخوانی کنید.");
  }
  // One read snapshot for the full initial view or post-save refresh.
  // Read-only bootstrap needs no actor-specific reconstruction; role is derived server-side.
  if(method==="schedulerBootstrap"){
   if(args.length!==1||(args[0]!==null&&typeof args[0]!=="string"))throw fail("INVALID_ARGUMENTS","درخواست نامعتبر است.");
   const terms=restored.schedulerPilotTerms(),registry=restored.schedulerAcademicRead();
   const term=args[0]===null?(registry.terms.find(t=>!t.archived)?.id):args[0];
   if(!terms.includes(term))throw fail("INVALID_ARGUMENTS","ترم پیدا نشد.");
   const session=restored.schedulerSession(term);
   if(identity)session.role=identity.role==="root"?"admin":"member";
   return {revision,result:{term,session,academic:restored.schedulerAcademicRead(term),intake:restored.schedulerIntakeRead(term)}};
  }
  // The HTTP layer has already authenticated the caller. Equal member/root read scope.
  // Only writes and proposal issuance use actor-bound domain services. No shared cache.
  if(identity&&method==="schedulerAccessRead")throw fail("DENIED","مدیریت اعضا از صفحه حساب‌ها انجام می‌شود.");
  const actorBound=writeMethods.has(method)||method==="schedulerPropose";
  const api=identity&&actorBound?createMultiTermDemoApi({...deps,actorId:identity.id},restored.exportState()):restored;
  if(method==="schedulerAcceptProposal"){
   const entry=tickets.get(args[0]);
   if(!entry||entry.revision!==revision||entry.actor!==(identity?.id||null))throw fail("INVALID_TICKET","پیشنهاد منقضی یا نامعتبر است؛ دوباره پیشنهاد بگیرید.");
   args=[entry.ticket];
  }
  const result=api[method](...args);
  if(identity&&method==="schedulerSession")result.role=identity.role==="root"?"admin":"member";
  if(method==="schedulerPropose"){
   // Demo signatures are deliberately not cryptographic. Never accept client-supplied raw tickets.
   for(const p of result.proposals||[]){
    if(!p.ticket)continue;
    const id=randomBytes(24).toString("hex");
    tickets.set(id,{revision,ticket:p.ticket,actor:identity?.id||null});p.ticket=id;
   }
   while(tickets.size>100)tickets.delete(tickets.keys().next().value);
  }
  if(writeMethods.has(method)&&result?.ok!==false){
   const next=store.commit(revision,api);tickets.clear();
   return {revision:next,result};
  }
  return {revision,result};
 }
 return {call,close:()=>{tickets.clear();store.close();}};
}
module.exports={initializeLocalWorkspace,openLocalWorkspace,codec};
