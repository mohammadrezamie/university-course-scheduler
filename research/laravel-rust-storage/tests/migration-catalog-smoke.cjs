"use strict";
// Actual candidate process rehearsal, called only by process-smoke in its disposable directory.
// Never accepts an operator-supplied target or writes a live database. No source credentials/grants activated.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{DatabaseSync}=require("node:sqlite"),{randomUUID}=require("node:crypto");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../../../src/local-workspace");
const {initializeAccounts,openAccounts,exportAccountRecord}=require("../../../src/local-accounts");
const {exportSnapshotRecord,openSnapshotStore}=require("../../../src/transactional-store");
const {binding}=require("../../migration-preflight/scope-plan.cjs");
const {catalogPlan}=require("../../migration-preflight/catalog-plan.cjs");
const {createStage,verifyStage}=require("../../migration-preflight/staging.cjs");
const {historyPlan}=require("../../migration-preflight/history-plan.cjs");
const {teachingPlan}=require("../../migration-preflight/teaching-plan.cjs");
const {createCoordinatedBackup,restoreCoordinatedBackup}=require("../../../src/encrypted-backup");
module.exports=async function rehearsal({temp,cli,start,stop,post,login,acceptFixture}){
 const sourceDir=path.join(temp,"migration-source");fs.mkdirSync(sourceDir,{mode:0o700});
 const source=path.join(sourceDir,"legacy.sqlite"),account=path.join(sourceDir,"account.sqlite");
 initializeLocalWorkspace(source);const legacyRoot=initializeAccounts(account,"root");
 const legacyAuth=openAccounts(account);
 try{
  const session=legacyAuth.login(legacyRoot.username,legacyRoot.secret);
  legacyAuth.manage(session,"create","legacy-active");legacyAuth.manage(session,"create","legacy-disabled");legacyAuth.manage(session,"disable","legacy-disabled");
 }finally{legacyAuth.close();}
 // The old public intake has no room editor. Seed a synthetic room through the validated snapshot transaction.
 const seedStore=openSnapshotStore(source,codec);
 try{
  const initial=seedStore.read(),state=initial.api.exportState();
  state.stores[0].state.data["کلاس‌ها و منابع"].push(["R1","Synthetic room","نظری",40,"تأیید آزمایشی"]);
  assert.equal(seedStore.commit(0,{exportState:()=>state}),1);
 }finally{seedStore.close();}
 const accounts=exportAccountRecord(account),actor={id:accounts.accounts.find(x=>x.role==="root").id,role:"root"};
 const w=openLocalWorkspace(source);
 try{
  const term=w.call("schedulerPilotTerms",[],null).result[0];
  const intake=w.call("schedulerIntakeRead",[term],1).result;
  const d=intake.tables.demand.rows[0];
  let rev=w.call("schedulerIntakeSave",[term,{table:"demand",row:d.row,values:[d.values[0],"0"],revision:intake.revision}],1,actor).revision;
  const first=w.call("schedulerCommand",[{term,action:"create",assignment:{course:"C02",instructor:"I02",day:"Monday",slot:"S1",room:"R1"}}],rev,actor);
  assert.equal(first.result.ok,true);rev=first.revision;
  const locked=w.call("schedulerCommand",[{term,action:"lock",id:first.result.section.id,expectedRevision:1}],rev,actor);assert.equal(locked.result.ok,true);rev=locked.revision;
  const second=w.call("schedulerCommand",[{term,action:"create",assignment:{course:"C02",instructor:"I02",day:"Monday",slot:"S3",room:null}}],rev,actor);
  assert.equal(second.result.ok,true);rev=second.revision;
  const cancelled=w.call("schedulerCommand",[{term,action:"cancel",id:second.result.section.id,expectedRevision:1}],rev,actor);assert.equal(cancelled.result.ok,true);rev=cancelled.revision;
  const unresolved=w.call("schedulerCommand",[{term,action:"create",assignment:{course:"C02",instructor:"I02",day:"Monday",slot:"S4",room:null}}],rev,actor);
  assert.equal(unresolved.result.ok,true);rev=unresolved.revision;
  rev=w.call("schedulerAcademicSave",[term,{action:"createTerm",name:"Synthetic copied catalog",copyCatalog:true}],rev,actor).revision;
  w.call("schedulerAcademicSave",[term,{action:"archiveTerm"}],rev,actor);
 }finally{w.close();}
 const snapshot=exportSnapshotRecord(source,codec),terms=JSON.parse(snapshot.payload).payload.registry.terms;
 const req={source:binding(snapshot,accounts),workspaces:[{id:"MIG-A",name:"Migration A"},{id:"MIG-B",name:"Migration B"}],terms:terms.map((t,i)=>({sourceTerm:t.id,workspaceId:i?"MIG-B":"MIG-A",fileId:"MIG-F"+i})),grants:[{workspaceId:"MIG-A",actorId:accounts.accounts.find(x=>x.username==="legacy-active").id,role:"manager"}]};
 const stage=path.join(sourceDir,"stage"),opts={syntheticOnly:true};
 const key=require("node:crypto").randomBytes(32),backup=path.join(sourceDir,"source.vch"),copy=path.join(sourceDir,"source-copy");
 let restoredSnapshot,restoredAccounts;
 try{
  createCoordinatedBackup(source,account,backup,key,codec);
  restoreCoordinatedBackup(backup,copy,key,codec);
  restoredSnapshot=exportSnapshotRecord(path.join(copy,"workspace.sqlite"),codec);
  restoredAccounts=exportAccountRecord(path.join(copy,"accounts.sqlite"));
  assert.deepEqual(restoredSnapshot,snapshot);assert.deepEqual(restoredAccounts,accounts);
 }finally{key.fill(0);}
 // All migration inputs now come from the restored copy, never the original database.
 createStage(stage,restoredSnapshot,restoredAccounts,req,opts);
 const plan=catalogPlan(restoredSnapshot,restoredAccounts,req);
 const teaching=teachingPlan(restoredSnapshot,restoredAccounts,req);
 assert.equal(teaching.offerings.length,3);assert.equal(teaching.offerings.filter(x=>x.cancelled).length,1);
 assert.equal(teaching.sections.filter(x=>x.sourceLocked).length,1);
 assert.equal(teaching.rooms.filter(x=>x.materialize).length,1);
 assert.equal(teaching.sessions.length,1);
 assert.equal(teaching.sessions[0].locked,true);assert.equal(teaching.sessions[0].revision,2);
 assert.equal(teaching.sessions[0].endMinute-teaching.sessions[0].startMinute,150);
 assert.ok(teaching.sections.every(x=>x.reviewRequired));
 assert.equal(teaching.sections.filter(x=>x.sourceState==="draft"&&x.sourceRoom===null&&x.session===null).length,1);
 assert.equal(teaching.offerings.filter(x=>x.sessionMaterialized).length,1);
 assert.ok(teaching.offerings.every(x=>x.theory100===300&&x.practical100===0));
 assert.equal(teaching.rules.filter(x=>x.materialize).length,3);
 assert.ok(teaching.quality.length>0&&teaching.quality.every(x=>!x.manualAssessment));
 assert.deepEqual(historyPlan(restoredSnapshot,restoredAccounts,req),historyPlan(snapshot,accounts,req));
 assert.equal(plan.courses.length,6);assert.equal(new Set(plan.courses.map(x=>x.id)).size,6);
 assert.ok(plan.courses.every(x=>x.id!==x.sourceId));
 assert.equal(plan.courses.reduce((n,x)=>n+x.theory100+x.practical100,0),1600);
 assert.equal(plan.demand.filter(x=>x.requested===0).length,1);
 assert.equal(plan.demand.filter(x=>x.requested===null).length,3);
 assert.deepEqual(plan,catalogPlan(snapshot,accounts,req));
 const target=path.join(temp,"migration-target"),env={VAHEDCHI_DATA_DIR:target};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const db=new DatabaseSync(path.join(target,"scope.sqlite"));
 const root=db.prepare("SELECT id FROM auth_accounts WHERE role='root'").get().id;
 const secret=fs.readFileSync(path.join(target,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(target,"root-credential"));
 let revision,archive;
 const {materializeSynthetic}=require("../../migration-preflight/materialize.cjs");
 const materialize=()=>materializeSynthetic(db,stage,restoredSnapshot,restoredAccounts,req,opts);
 try{
  // Fail after prior rows have been inserted; no partial scoped data or audit survives.
  db.exec("CREATE TRIGGER reject_migration_course BEFORE INSERT ON scoped_courses BEGIN SELECT RAISE(ABORT,'synthetic migration fault'); END");
  assert.throws(materialize);
  for(const table of ["scope_spaces","scope_terms","scope_files","scope_events","scoped_courses"])assert.equal(db.prepare("SELECT count(*) n FROM "+table).get().n,0);
  db.exec("DROP TRIGGER reject_migration_course");({revision,archive}=materialize());assert.throws(materialize);
  assert.throws(()=>db.exec("UPDATE scoped_legacy_records SET body='null' WHERE ordinal=0"));
  assert.throws(()=>db.exec("DELETE FROM scoped_legacy_records WHERE ordinal=0"));
  assert.equal(db.prepare("SELECT count(*) n FROM auth_accounts").get().n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM scope_memberships").get().n,0);
 }finally{db.close();}
 async function compareTarget(targetEnv,retiredToken){
 await start(targetEnv);
 if(retiredToken)await post("/scoped/v1/terms",{space:plan.workspaces[0].id},retiredToken,401);
 const token=await login("root",secret);
 async function archivePage(route,body,expected){
  const found=[];let after=null;
  do{
   const page=(await post(route,{...body,limit:10,after},token)).value;
   assert.equal(page.historical,true);assert.equal(page.imported,true);
   found.push(...page.items);after=page.nextAfter;
  }while(after!==null);
  assert.deepEqual(found,expected.map((x,ordinal)=>({ordinal,key:JSON.parse(x.key),body:JSON.parse(x.body)})));
 }
 await archivePage("/scoped/v1/legacy/global/page",{},archive.filter(x=>x.workspace===null));
 await post("/scoped/v1/legacy/global/page",{limit:10,after:null},undefined,401);
 for(const f of plan.files){
  const stamp={space:f.space,term:f.term,file:f.file,expectedRevision:revision.get(f.space),expectedTermRevision:1,expectedFileRevision:1};
  const key={space:f.space,term:f.term,file:f.file,expectedRevision:revision.get(f.space)};
  await archivePage("/scoped/v1/legacy/file/page",key,archive.filter(x=>x.workspace===f.space&&x.term===f.term&&x.file===f.file));
  await post("/scoped/v1/legacy/file/page",{...key,limit:10,after:null,expectedRevision:0},token,409);
  const foreign=plan.files.find(x=>x.file!==f.file);
  await post("/scoped/v1/legacy/file/page",{...key,file:foreign.file,limit:10,after:null},token,404);
  await post("/scoped/v1/legacy/file/page",{...key,limit:10,after:{space:foreign.space,term:foreign.term,file:foreign.file,after:0}},token,422);
  const c=(await post("/scoped/v1/catalog/page",{stamp,kind:"course",limit:100,after:null},token)).value;
  const i=(await post("/scoped/v1/catalog/page",{stamp,kind:"instructor",limit:100,after:null},token)).value;
  assert.equal(c.archived,f.archived);assert.equal(c.items.length,3);assert.equal(i.items.length,3);
  for(const x of c.items){const p=plan.courses.find(y=>y.id===x.id);assert.ok(p&&p.file===f.file);for(const k of ["code","name","theory100","practical100"])assert.equal(x[k],p[k]);}
  const demand=(await post("/scoped/v1/demand/page",{stamp,limit:100,after:null},token)).value;
  for(const x of demand.items){
   assert.equal(x.requested,plan.demand.find(y=>y.course===x.id).requested);
   assert.equal(x.draftGroups,teaching.offerings.filter(o=>o.course===x.id&&!o.cancelled).length);
   assert.equal(x.groupsWithDraftSession,teaching.offerings.filter(o=>o.course===x.id&&o.sessionMaterialized).length);
  }
  const report=(await post("/scoped/v1/report/snapshot",{space:f.space,term:f.term,file:f.file,expectedRevision:revision.get(f.space),expectedTermRevision:1,expectedFileRevision:1,audience:"education"},token)).value;
  assert.equal(report.offerings.length,teaching.offerings.filter(o=>o.file===f.file&&!o.cancelled).length);
  for(const o of report.offerings){
   const expected=teaching.sessions.filter(s=>s.offering===o.id);
   assert.equal(o.sessions.length,expected.length);assert.equal(o.components[0].theory100,300);
   for(const s of o.sessions){const p=expected.find(x=>x.id===s.id);assert.ok(p);for(const k of ["day","startMinute","endMinute","component"])assert.equal(s[k],p[k]);assert.equal(s.room,"Synthetic room");}
  }
  const context=teaching.contexts.find(c=>c.file===f.file);
  const sessions=(await post("/scoped/v1/teaching/sessions",{space:f.space,term:f.term,context:context.id,expectedRevision:revision.get(f.space),expectedTermRevision:1,limit:100,after:null},token)).value;
  assert.equal(sessions.items.length,teaching.sessions.filter(s=>s.file===f.file).length);
  for(const s of sessions.items){
   const p=teaching.sessions.find(x=>x.id===s.id);assert.ok(p);
   for(const k of ["offering","component","instructor","room","day","startMinute","endMinute","locked","revision"])assert.equal(s[k],p[k]);
   assert.equal(s.eligibilityAvailabilityChecked,true);assert.equal(s.officialWorkloadChecked,false);assert.equal(s.occupiedLimitKnown,false);
  }
  for(const x of i.items){
   const p=plan.instructors.find(y=>y.id===x.id);assert.ok(p&&p.file===f.file);
   for(const k of ["name","appointment","department","external","max100"])assert.equal(x[k],p[k]);
  }
  if(f.archived){
   // Nonempty code is required by request validation; use a valid payload to reach archive authorization.
   await post("/scoped/v1/catalog/course/create",{stamp,code:"999",name:"Denied",theory100:100,practical100:0},token,403);
   const unchanged=(await post("/scoped/v1/catalog/page",{stamp,kind:"course",limit:100,after:null},token)).value;
   assert.deepEqual(unchanged,c);
  }
 }
 await stop();
 const checkDb=new DatabaseSync(path.join(targetEnv.VAHEDCHI_DATA_DIR,"scope.sqlite"),{readOnly:true});
 try{
  assert.equal(checkDb.prepare("SELECT count(*) n FROM scoped_teacher_rules").get().n,3);
  assert.equal(checkDb.prepare("SELECT count(*) n FROM scoped_offerings").get().n,3);
  assert.equal(checkDb.prepare("SELECT count(*) n FROM scoped_draft_sessions").get().n,1);
  assert.equal(checkDb.prepare("SELECT count(*) n FROM scoped_context_rooms").get().n,1);
  assert.equal(checkDb.prepare("SELECT count(*) n FROM scoped_manual_evaluations").get().n,0);
 }finally{checkDb.close();}
 return token;
 }
 const previousSession=await compareTarget(env);
 // The actual scoped backup/restore CLI must preserve the migrated target and retire sessions.
 const keyDir=path.join(temp,"migration-keys"),backupDir=path.join(temp,"migration-backups");
 fs.mkdirSync(keyDir,{mode:0o700});fs.mkdirSync(backupDir,{mode:0o700});
 const targetBackup={...env,VAHEDCHI_KEY_PATH:path.join(keyDir,"target.key"),VAHEDCHI_BACKUP_PATH:path.join(backupDir,"target.vch")};
 cli(["keygen"],true,targetBackup);cli(["backup"],true,targetBackup);cli(["verify-backup"],true,targetBackup);
 const restoredTarget={...targetBackup,VAHEDCHI_DATA_DIR:path.join(temp,"migration-target-restored")};
 cli(["restore"],true,restoredTarget);cli(["restore"],false,restoredTarget);
 await compareTarget(restoredTarget,previousSession);
 // Fresh fixture identity tests scope authorization; legacy accounts remain historical and inactive in target.
 await start(restoredTarget);
 const restoredRoot=await login("root",secret),f=plan.files[0],foreign=plan.files[1];
 const invited=(await post("/scoped/v1/invite",{space:f.space,expectedRevision:revision.get(f.space),role:"manager",name:"Synthetic archive reader"},restoredRoot)).value;
 const member=await login(invited.username,await acceptFixture(invited));
 const memberPage=(await post("/scoped/v1/legacy/file/page",{space:f.space,term:f.term,file:f.file,expectedRevision:invited.revision,limit:10,after:null},member)).value;
 assert.equal(memberPage.items[0].ordinal,0);assert.ok(!Object.hasOwn(memberPage,"manifest"));
 await post("/scoped/v1/legacy/global/page",{limit:10,after:null},member,403);
 await post("/scoped/v1/legacy/file/page",{space:foreign.space,term:foreign.term,file:foreign.file,expectedRevision:revision.get(foreign.space),limit:10,after:null},member,404);
 await post("/scoped/v1/revoke",{space:f.space,expectedRevision:invited.revision,target:invited.membership.actor},restoredRoot);
 await post("/scoped/v1/legacy/file/page",{space:f.space,term:f.term,file:f.file,expectedRevision:invited.revision+1,limit:10,after:null},member,404);
 await stop();
 // The original source and independent staging history must still reconcile after target recovery.
 verifyStage(stage,snapshot,accounts,req,opts);
 assert.deepEqual(exportSnapshotRecord(source,codec),snapshot);assert.deepEqual(exportAccountRecord(account),accounts);
 console.log("Actual migration catalog rehearsal: copied identities, exact credits, zero/unknown demand, atomic rollback, archived denial, restart and HTTP readback passed.");
};
