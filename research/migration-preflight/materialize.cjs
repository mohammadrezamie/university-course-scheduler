"use strict";
// Reusable synthetic transaction, not a live importer. Caller must hold a fresh, stopped, private target.
// Only use an independently restored source and a verified stage. No credential/grant activation.
const assert=require("node:assert/strict"),{randomUUID}=require("node:crypto");
const {catalogPlan}=require("./catalog-plan.cjs");
const {teachingPlan}=require("./teaching-plan.cjs");
const {reconciledRows}=require("./staging.cjs");
function materializeSynthetic(db,stage,workspace,accounts,request,options){
 assert.equal(options?.syntheticOnly,true);
 const archive=reconciledRows(stage,workspace,accounts,request,options);
 const plan=catalogPlan(workspace,accounts,request),teaching=teachingPlan(workspace,accounts,request);
 const root=db.prepare("SELECT id FROM auth_accounts WHERE role='root'").get()?.id;
 assert.ok(root);assert.equal(db.prepare("SELECT count(*) n FROM auth_accounts").get().n,1);
 const revision=new Map();
 function event(space,term,rev,op,id,after){
  db.prepare("INSERT INTO scope_events VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(randomUUID(),space,term,rev,root,"root",op,id,"null",JSON.stringify(after),JSON.stringify(Object.keys(after).sort()),new Date().toISOString());
 }
 function bump(space){const next=revision.get(space)+1;revision.set(space,next);return next;}
 function materialize(){
  db.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;");
  try{
   for(const table of ["scope_spaces","scope_terms","scope_files","scope_events","scoped_courses","scoped_instructors","scoped_course_demand","scoped_legacy_manifest","scoped_legacy_records"])assert.equal(db.prepare("SELECT count(*) n FROM "+table).get().n,0);
   revision.clear();
   for(const x of plan.workspaces){db.prepare("INSERT INTO scope_spaces VALUES(?,?,1)").run(x.id,x.name);revision.set(x.id,1);event(x.id,null,1,"migrationCreateWorkspace",x.id,x);}
   for(const t of plan.terms){db.prepare("INSERT INTO scope_terms VALUES(?,?,?,1)").run(t.id,t.name,Number(t.archived));event(null,t.id,1,"migrationRecordTerm",t.id,t);}
   for(const f of plan.files){db.prepare("INSERT INTO scope_files(space,term,id,name,revision,archived) VALUES(?,?,?,?,1,0)").run(f.space,f.term,f.file,f.name);event(f.space,f.term,bump(f.space),"migrationCreateFile",f.file,f);}
   for(const c of plan.courses){db.prepare("INSERT INTO scoped_courses VALUES(?,?,?,?,?,?,?,?)").run(c.space,c.term,c.file,c.id,c.code,c.name,c.theory100,c.practical100);event(c.space,c.term,bump(c.space),"migrationCatalogCourse",c.id,c);}
   for(const i of plan.instructors){db.prepare("INSERT INTO scoped_instructors VALUES(?,?,?,?,?,?,?,?,?)").run(i.space,i.term,i.file,i.id,i.name,i.appointment,i.department,Number(i.external),i.max100);event(i.space,i.term,bump(i.space),"migrationCatalogInstructor",i.id,i);}
   for(const d of plan.demand){if(d.requested===null)continue;db.prepare("INSERT INTO scoped_course_demand(space,term,file,course,requested,revision) VALUES(?,?,?,?,?,1)").run(d.space,d.term,d.file,d.course,d.requested);event(d.space,d.term,bump(d.space),"migrationCatalogDemand",d.course,d);}
   for(const c of teaching.contexts){
    db.prepare("INSERT INTO scoped_teaching_contexts VALUES(?,?,?,?)").run(c.space,c.term,c.id,c.name);
    db.prepare("INSERT INTO scoped_context_files VALUES(?,?,?,?)").run(c.space,c.term,c.id,c.file);
    event(c.space,c.term,bump(c.space),"migrationTeachingContext",c.id,c);
   }
   for(const room of teaching.rooms.filter(x=>x.materialize)){
    db.prepare("INSERT INTO scoped_context_rooms VALUES(?,?,?,?,?,?)").run(room.space,room.term,room.context,room.id,room.name,room.capacity);
    event(room.space,room.term,bump(room.space),"migrationRoom",room.id,room);
   }
   for(const rule of teaching.rules.filter(x=>x.materialize)){
    db.prepare("INSERT INTO scoped_teacher_rules VALUES(?,?,?,?,?,?,?,?)").run(rule.space,rule.term,rule.context,rule.file,rule.instructor,JSON.stringify(rule.eligible),JSON.stringify(rule.availability),null);
    event(rule.space,rule.term,bump(rule.space),"migrationTeacherRules",rule.instructor,rule);
   }
   for(const o of teaching.offerings){
    db.prepare("INSERT INTO scoped_offerings(space,term,id,capacity,cancelled,revision) VALUES(?,?,?,?,?,1)").run(o.space,o.term,o.id,null,Number(o.cancelled));
    db.prepare("INSERT INTO scoped_participations VALUES(?,?,?,?,?,'main',NULL,'pending',NULL,NULL,'Unresolved','Unresolved')").run(o.space,o.term,o.id,o.file,o.course);
    db.prepare("INSERT INTO scoped_offering_components VALUES(?,?,?,?,?,?,NULL)").run(o.space,o.term,o.id,o.component,o.theory100,o.practical100);
    db.prepare("INSERT INTO scoped_component_participations VALUES(?,?,?,?,?,?)").run(o.space,o.term,o.id,o.component,o.file,o.course);
    event(o.space,o.term,bump(o.space),"migrationDraftOffering",o.id,o);
   }
   for(const s of teaching.sessions){
    db.prepare("INSERT INTO scoped_draft_sessions(space,term,context,id,offering,instructor_file,instructor,room,day,start_minute,end_minute,rules_checked,occupied_limit_known,cancelled,locked,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,1,0,0,?,?)").run(s.space,s.term,s.context,s.id,s.offering,s.file,s.instructor,s.room,s.day,s.startMinute,s.endMinute,Number(s.locked),s.revision);
    db.prepare("INSERT INTO scoped_session_components VALUES(?,?,?,?,?,?)").run(s.space,s.term,s.context,s.id,s.offering,s.component);
    event(s.space,s.term,bump(s.space),"migrationDraftSession",s.id,s);
   }
   const insert=db.prepare("INSERT INTO scoped_legacy_records VALUES(?,?,?,?,?,?,?)"),offsets=new Map();
   for(const x of archive){const scope=JSON.stringify([x.workspace,x.term,x.file]),local=offsets.get(scope)??0;offsets.set(scope,local+1);insert.run(x.ordinal,local,x.key,x.workspace,x.term,x.file,x.body);}
   db.prepare("INSERT INTO scoped_legacy_manifest VALUES(1,?,?,?)").run(archive.length,workspace.checksum,workspace.revision);
   const readback=db.prepare("SELECT ordinal,record_key AS key,space AS workspace,term,file,body FROM scoped_legacy_records ORDER BY ordinal").all().map(x=>({...x}));
   assert.deepEqual(readback,archive);
   for(const [space,rev] of revision)db.prepare("UPDATE scope_spaces SET revision=? WHERE id=?").run(rev,space);
   assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);
   db.exec("COMMIT");
  }catch(e){db.exec("ROLLBACK");throw e;}
 }

 materialize();return {revision,archive,plan,teaching};
}
module.exports={materializeSynthetic};
