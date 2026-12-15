"use strict";
// Read-only research. Receives already privately loaded records, never opens a target.
const {validateSnapshotRecord}=require("../../src/transactional-store");
const {validateAccountRecord}=require("../../src/local-accounts");
const {codec}=require("../../src/local-workspace");
const {isDeepStrictEqual}=require("node:util");
const required=["registry","stores","events","seq"];
const optional=["education","educationHeaders","pendingEducation"];
const sheets=["ترم‌ها","قوانین","بازه‌های کلاس","بخش‌های تدریس","کلاس‌ها و منابع","تخصیص‌ها","دروس","استادان","دروس استادان","حضور استادان","نیازسنجی","نام‌های جایگزین","قوانین واحدی"];
const quality=["معیارهای پیشنهادی","ارزیابی تجمیعی"];
const fail=()=>{throw Error("Unsupported or non-reconciling source record.");};
function keys(value,must,may=[]){
 if(!value||typeof value!=="object"||Array.isArray(value)||!must.every(k=>Object.hasOwn(value,k))||Object.keys(value).some(k=>!must.includes(k)&&!may.includes(k)))fail();
}
function rows(value){if(!Array.isArray(value)||value.length<1||!value.every(Array.isArray))fail();return value.length-1;}
function inventory(workspace,accounts){
 keys(workspace,["version","revision","checksum","payload","journal"]);
 validateSnapshotRecord(workspace,codec);validateAccountRecord(accounts);
 const original=JSON.parse(workspace.payload);
 keys(original,["format","schemaVersion","checksum","payload"]);
 const p=original.payload;keys(p,required,optional);keys(p.registry,["terms","programs","links"]);
 // The legacy codec may normalize or omit unknown data. Never silently accept a changed record.
 const decoded=codec.decode(workspace.payload).exportState();
 if(!isDeepStrictEqual(p,decoded))fail();
 const totals={};for(const k of sheets)totals[k]=0;
 const evaluation={};for(const k of quality)evaluation[k]=0;
 let audit=0;
 for(const store of p.stores){
  keys(store,["term","state"]);keys(store.state,["data","qualityTabs","seq","audit"]);
  keys(store.state.data,sheets);keys(store.state.qualityTabs,quality);
  if(!Array.isArray(store.state.audit))fail();
  audit+=store.state.audit.length;
  for(const k of sheets)totals[k]+=rows(store.state.data[k]);
  for(const k of quality)evaluation[k]+=rows(store.state.qualityTabs[k]);
 }
 // Counts are private operational metadata. Callers must not log or publish real outputs.
 // Explicitly block until every required mapping and security decision has evidence.
 return {
  format:"vahedchi-migration-preflight",version:1,
  source:{databaseSchema:workspace.version,domainSchema:original.schemaVersion,accountSchema:accounts.version,revision:workspace.revision},
  counts:{terms:p.registry.terms.length,archivedTerms:p.registry.terms.filter(t=>t.archived).length,programs:p.registry.programs.length,sectionProgramLinks:p.registry.links.length,termStores:p.stores.length,registryEvents:p.events.length,termAudit:audit,educationHeaders:(p.educationHeaders||[]).length,educationDetails:(p.education||[]).length,pendingEducation:(p.pendingEducation||[]).length,accounts:accounts.accounts.length,inactiveAccounts:accounts.accounts.filter(a=>!a.active).length,accountAudit:accounts.audit.length,schedulingRows:totals,evaluationRows:evaluation},
  blockers:[
   "full-academic-registry-and-term-store-mapping",
   "global-revision-is-not-header-event-count",
   "preserve-original-actor-identity-and-event-order",
   "credential-verifier-and-account-audit-shape-incompatible",
   "private-evaluation-and-report-field-mapping",
   "source-version-journal-and-sequence-preservation",
   "verified-paired-backup-and-stopped-writers",
   "isolated-target-import-and-export-equivalence"
  ],
  importAllowed:false
 };
}
module.exports={inventory};
