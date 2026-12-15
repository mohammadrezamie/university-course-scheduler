"use strict";
const assert=require("node:assert/strict");
const {mkdtempSync,rmSync}=require("node:fs");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {createHash}=require("node:crypto");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../../src/local-workspace");
const {exportSnapshotRecord}=require("../../src/transactional-store");
const {initializeAccounts,openAccounts,exportAccountRecord}=require("../../src/local-accounts");
const {inventory}=require("./inventory.cjs");
const dir=mkdtempSync(join(tmpdir(),"vch-migration-preflight-")),file=join(dir,"workspace.sqlite"),accountFile=join(dir,"accounts.sqlite");
let w,accounts;
try{
 initializeLocalWorkspace(file);
 const root=initializeAccounts(accountFile,"root");
 accounts=openAccounts(accountFile);
 const session=accounts.login(root.username,root.secret);
 const member=accounts.manage(session,"create","member");
 accounts.manage(session,"disable","member");
 const accountRecord=exportAccountRecord(accountFile);
 const actor={id:accountRecord.accounts.find(a=>a.role==="root").id,role:"root"};
 w=openLocalWorkspace(file);
 const t=w.call("schedulerPilotTerms",[],null).result[0];
 let rev=0;
 rev=w.call("schedulerEducationHeaderSave",[t,{major:"نمونه",programCode:"001"}],rev,actor).revision;
 rev=w.call("schedulerAcademicSave",[t,{action:"createProgram",major:"مهندسی برق",degree:"کارشناسی",track:""}],rev,actor).revision;
 const next=w.call("schedulerAcademicSave",[t,{action:"createTerm",name:"Synthetic next term"}],rev,actor);rev=next.revision;
 rev=w.call("schedulerAcademicSave",[t,{action:"archiveTerm"}],rev,actor).revision;
 const before=exportSnapshotRecord(file,codec);
 const report=inventory(before,accountRecord);
 assert.equal(report.importAllowed,false);
 assert.equal(report.source.revision,4);
 assert.equal(report.source.domainSchema,3);
 assert.equal(report.counts.terms,2);assert.equal(report.counts.archivedTerms,1);
 assert.equal(report.counts.programs,1);assert.equal(report.counts.educationHeaders,1);
 assert.equal(report.counts.accounts,2);assert.equal(report.counts.inactiveAccounts,1);
 assert.equal(report.counts.accountAudit,2);
 assert.ok(report.counts.schedulingRows["دروس"]>0);
 assert.ok(report.counts.evaluationRows["ارزیابی تجمیعی"]>0);
 const encoded=JSON.stringify(report);
 for(const value of [root.secret,member.secret,session,actor.id,...accountRecord.accounts.flatMap(a=>[a.salt,a.digest])])assert.ok(!encoded.includes(value));
 assert.ok(!encoded.includes("Synthetic next term")&&!encoded.includes("001"));
 assert.throws(()=>inventory({...before,revision:-1},accountRecord));
 assert.throws(()=>inventory({...before,payload:before.payload+" "},accountRecord));
 assert.throws(()=>inventory({...before,extra:true},accountRecord));
 assert.throws(()=>inventory(before,{...accountRecord,version:99}));
 // Re-sign only the non-authenticated synthetic checksums to demonstrate unknown-field refusal.
 const envelope=JSON.parse(before.payload);
 const {stableJson}=require("../../src/proposal-service");
 const checksum=text=>{let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,"0");};
 function altered(edit){const b=structuredClone(envelope);edit(b.payload);b.checksum=checksum(stableJson(b.payload));const payload=JSON.stringify(b);return {...before,payload,checksum:createHash("sha256").update(payload).digest("hex")};}
 assert.throws(()=>inventory(altered(p=>p.futureUnknown={value:1}),accountRecord));
 assert.throws(()=>inventory(altered(p=>p.stores[0].state.data["futureUnknown"]=[["x"],["y"]]),accountRecord));
 // Explicit scope mapping on actual validated source records; no target database.
 const {binding,scopePlan}=require("./scope-plan.cjs");
 const source=binding(before,accountRecord),termIds=envelope.payload.registry.terms.map(t=>t.id);
 const memberId=accountRecord.accounts.find(a=>a.role==="member").id;
 const plan={source,workspaces:[{id:"W-A",name:"Synthetic A"},{id:"W-B",name:"Synthetic B"}],
  terms:termIds.map((sourceTerm,i)=>({sourceTerm,workspaceId:i?"W-B":"W-A",fileId:"F-"+i})),grants:[]};
 const result=scopePlan(before,accountRecord,plan);
 assert.equal(result.importAllowed,false);assert.equal(result.preservesWholeTerm,true);
 assert.equal(result.terms.length,2);assert.equal(result.terms.filter(t=>t.state==="archived").length,1);
 assert.equal(result.terms.reduce((n,t)=>n+t.programCount,0),report.counts.programs);
 assert.equal(result.terms.reduce((n,t)=>n+t.registryEventCount,0),report.counts.registryEvents);
 assert.equal(result.terms.reduce((n,t)=>n+t.termAuditCount,0),report.counts.termAudit);
 assert.deepEqual(result.grants,[]);assert.ok(result.terms.every(t=>!Object.hasOwn(t,"name")));
 const bad=edit=>{const p=structuredClone(plan);edit(p);assert.throws(()=>scopePlan(before,accountRecord,p),/Invalid or ambiguous scope mapping/);};
 bad(p=>p.terms.pop());bad(p=>p.terms.push({...p.terms[0]}));
 bad(p=>p.terms[1].fileId=p.terms[0].fileId);
 bad(p=>p.terms[0].workspaceId="unknown");bad(p=>p.terms[0].sourceTerm="unknown");
 bad(p=>p.workspaces.push({...p.workspaces[0]}));bad(p=>p.source.revision--);
 bad(p=>p.source.checksum="0".repeat(64));bad(p=>p.source.accountState="0".repeat(64));
 bad(p=>p.grants.push({workspaceId:"W-A",actorId:memberId,role:"manager"})); // disabled
 bad(p=>p.grants.push({workspaceId:"W-A",actorId:actor.id,role:"manager"})); // root not a member
 bad(p=>p.grants.push({workspaceId:"W-A",actorId:"missing",role:"manager"}));
 bad(p=>p.terms[0].program="guessed");bad(p=>p.grants.push({workspaceId:"W-A",actorId:memberId,role:"owner"}));
 // Explicit active grants; re-enabling changes binding and invalidates the old plan.
 accounts.manage(session,"enable","member");
 const enabled=exportAccountRecord(accountFile);
 assert.throws(()=>scopePlan(before,enabled,plan),/Invalid or ambiguous scope mapping/);
 const enabledPlan={...structuredClone(plan),source:binding(before,enabled),grants:[
  {workspaceId:"W-A",actorId:memberId,role:"manager"},{workspaceId:"W-B",actorId:memberId,role:"representative"}]};
 const granted=scopePlan(before,enabled,enabledPlan);
 assert.deepEqual(granted.grants,enabledPlan.grants);
 assert.throws(()=>scopePlan(before,enabled,{...enabledPlan,grants:[...enabledPlan.grants,enabledPlan.grants[0]]}),/Invalid or ambiguous scope mapping/);
 assert.throws(()=>scopePlan(before,enabled,{...enabledPlan,grants:[{...enabledPlan.grants[0],role:"owner"}]}),/Invalid or ambiguous scope mapping/);
 const privatePlan=JSON.stringify(granted);
 for(const value of [root.secret,member.secret,session,...enabled.accounts.flatMap(a=>[a.salt,a.digest])])assert.ok(!privatePlan.includes(value));
 assert.ok(!privatePlan.includes("Synthetic next term")&&!privatePlan.includes("001"));
 assert.deepEqual(exportAccountRecord(accountFile),enabled);
 console.log("Scope migration plan: 2 complete term stores, explicit multi-scope grants, stale/ambiguous/disabled refusal, original histories untouched, import blocked.");
 assert.deepEqual(exportSnapshotRecord(file,codec),before);
 console.log("Migration preflight inventory: source unchanged, unknown fields refused, sensitive values excluded, import blocked.");
}finally{w?.close();accounts?.close();rmSync(dir,{recursive:true,force:true});}
