"use strict";
// Actual candidate process rehearsal, called only by process-smoke in its disposable directory.
// Never accepts an operator-supplied target or writes a live database. No source credentials/grants activated.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{DatabaseSync}=require("node:sqlite"),{randomUUID}=require("node:crypto");
const {initializeLocalWorkspace,openLocalWorkspace,codec}=require("../../../src/local-workspace");
const {initializeAccounts,exportAccountRecord}=require("../../../src/local-accounts");
const {exportSnapshotRecord}=require("../../../src/transactional-store");
const {binding}=require("../../migration-preflight/scope-plan.cjs");
const {catalogPlan}=require("../../migration-preflight/catalog-plan.cjs");
const {createStage,verifyStage}=require("../../migration-preflight/staging.cjs");
const {historyPlan}=require("../../migration-preflight/history-plan.cjs");
const {createCoordinatedBackup,restoreCoordinatedBackup}=require("../../../src/encrypted-backup");
module.exports=async function rehearsal({temp,cli,start,stop,post,login}){
 const sourceDir=path.join(temp,"migration-source");fs.mkdirSync(sourceDir,{mode:0o700});
 const source=path.join(sourceDir,"legacy.sqlite"),account=path.join(sourceDir,"account.sqlite");
 initializeLocalWorkspace(source);initializeAccounts(account,"root");
 const accounts=exportAccountRecord(account),actor={id:accounts.accounts[0].id,role:"root"};
 const w=openLocalWorkspace(source);
 try{
  const term=w.call("schedulerPilotTerms",[],null).result[0];
  const intake=w.call("schedulerIntakeRead",[term],0).result;
  const d=intake.tables.demand.rows[0];
  let rev=w.call("schedulerIntakeSave",[term,{table:"demand",row:d.row,values:[d.values[0],"0"],revision:intake.revision}],0,actor).revision;
  rev=w.call("schedulerAcademicSave",[term,{action:"createTerm",name:"Synthetic copied catalog",copyCatalog:true}],rev,actor).revision;
  w.call("schedulerAcademicSave",[term,{action:"archiveTerm"}],rev,actor);
 }finally{w.close();}
 const snapshot=exportSnapshotRecord(source,codec),terms=JSON.parse(snapshot.payload).payload.registry.terms;
 const req={source:binding(snapshot,accounts),workspaces:[{id:"MIG-A",name:"Migration A"},{id:"MIG-B",name:"Migration B"}],terms:terms.map((t,i)=>({sourceTerm:t.id,workspaceId:i?"MIG-B":"MIG-A",fileId:"MIG-F"+i})),grants:[]};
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
 const revision=new Map();
 function event(space,term,rev,op,id,after){
  db.prepare("INSERT INTO scope_events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(randomUUID(),space,term,rev,root,"root",op,id,"null",JSON.stringify(after),JSON.stringify(Object.keys(after).sort()),new Date().toISOString());
 }
 function bump(space){const next=revision.get(space)+1;revision.set(space,next);return next;}
 function materialize(){
  db.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;");
  try{
   for(const table of ["scope_spaces","scope_terms","scope_files","scope_events","scoped_courses","scoped_instructors","scoped_course_demand"])assert.equal(db.prepare("SELECT count(*) n FROM "+table).get().n,0);
   revision.clear();
   for(const x of plan.workspaces){db.prepare("INSERT INTO scope_spaces VALUES(?,?,1)").run(x.id,x.name);revision.set(x.id,1);event(x.id,null,1,"migrationCreateWorkspace",x.id,x);}
   for(const t of plan.terms){db.prepare("INSERT INTO scope_terms VALUES(?,?,?,1)").run(t.id,t.name,Number(t.archived));event(null,t.id,1,"migrationRecordTerm",t.id,t);}
   for(const f of plan.files){db.prepare("INSERT INTO scope_files(space,term,id,name,revision,archived) VALUES(?,?,?,?,1,0)").run(f.space,f.term,f.file,f.name);event(f.space,f.term,bump(f.space),"migrationCreateFile",f.file,f);}
   for(const c of plan.courses){db.prepare("INSERT INTO scoped_courses VALUES(?,?,?,?,?,?,?,?)").run(c.space,c.term,c.file,c.id,c.code,c.name,c.theory100,c.practical100);event(c.space,c.term,bump(c.space),"migrationCatalogCourse",c.id,c);}
   for(const i of plan.instructors){db.prepare("INSERT INTO scoped_instructors VALUES(?,?,?,?,?,?,?,?,?)").run(i.space,i.term,i.file,i.id,i.name,i.appointment,i.department,Number(i.external),i.max100);event(i.space,i.term,bump(i.space),"migrationCatalogInstructor",i.id,i);}
   for(const d of plan.demand){if(d.requested===null)continue;db.prepare("INSERT INTO scoped_course_demand VALUES(?,?,?,?,?,1)").run(d.space,d.term,d.file,d.course,d.requested);event(d.space,d.term,bump(d.space),"migrationCatalogDemand",d.course,d);}
   for(const [space,rev] of revision)db.prepare("UPDATE scope_spaces SET revision=? WHERE id=?").run(rev,space);
   assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);
   db.exec("COMMIT");
  }catch(e){db.exec("ROLLBACK");throw e;}
 }
 try{
  // Fail after prior rows have been inserted; no partial scoped data or audit survives.
  db.exec("CREATE TRIGGER reject_migration_course BEFORE INSERT ON scoped_courses BEGIN SELECT RAISE(ABORT,'synthetic migration fault'); END");
  assert.throws(materialize);
  for(const table of ["scope_spaces","scope_terms","scope_files","scope_events","scoped_courses"])assert.equal(db.prepare("SELECT count(*) n FROM "+table).get().n,0);
  db.exec("DROP TRIGGER reject_migration_course");materialize();assert.throws(materialize);
  assert.equal(db.prepare("SELECT count(*) n FROM auth_accounts").get().n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM scope_memberships").get().n,0);
 }finally{db.close();}
 async function compareTarget(targetEnv,retiredToken){
 await start(targetEnv);
 if(retiredToken)await post("/scoped/v1/terms",{space:plan.workspaces[0].id},retiredToken,401);
 const token=await login("root",secret);
 for(const f of plan.files){
  const stamp={space:f.space,term:f.term,file:f.file,expectedRevision:revision.get(f.space),expectedTermRevision:1,expectedFileRevision:1};
  const c=(await post("/scoped/v1/catalog/page",{stamp,kind:"course",limit:100,after:null},token)).value;
  const i=(await post("/scoped/v1/catalog/page",{stamp,kind:"instructor",limit:100,after:null},token)).value;
  assert.equal(c.archived,f.archived);assert.equal(c.items.length,3);assert.equal(i.items.length,3);
  for(const x of c.items){const p=plan.courses.find(y=>y.id===x.id);assert.ok(p&&p.file===f.file);for(const k of ["code","name","theory100","practical100"])assert.equal(x[k],p[k]);}
  const demand=(await post("/scoped/v1/demand/page",{stamp,limit:100,after:null},token)).value;
  for(const x of demand.items)assert.equal(x.requested,plan.demand.find(y=>y.course===x.id).requested);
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
 // The original source and independent staging history must still reconcile after target recovery.
 verifyStage(stage,snapshot,accounts,req,opts);
 assert.deepEqual(exportSnapshotRecord(source,codec),snapshot);assert.deepEqual(exportAccountRecord(account),accounts);
 console.log("Actual migration catalog rehearsal: copied identities, exact credits, zero/unknown demand, atomic rollback, archived denial, restart and HTTP readback passed.");
};
