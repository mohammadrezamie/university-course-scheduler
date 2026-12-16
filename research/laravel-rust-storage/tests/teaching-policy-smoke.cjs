"use strict";
// Actual process: identical explicit policy across manual, beam preview/apply, report and encrypted recovery.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs"),{DatabaseSync}=require("node:sqlite"),bridge=require("../../../src/scoped-export-bridge");
module.exports=async function teachingPolicy({temp,cli,start,stop,post,login,acceptFixture}){
 const dir=path.join(temp,"teaching-policy"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);let root=await login("root",secret);
 const call=async(route,body,status=200,cookie=root)=>(await post("/scoped/v1/"+route,body,cookie,status)).value;
 const space=await call("workspace/create",{name:"Policy workspace"}),other=await call("workspace/create",{name:"Foreign workspace"}),term=await call("term/publish",{name:"Synthetic semester"});
 const foreign=await call("invite",{space:other.id,expectedRevision:other.revision,role:"manager",name:"Foreign manager"}),oc=await login(foreign.username,await acceptFixture(foreign));
 let rev=space.revision,fr=1;const f=await call("file/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Program A"});rev=f.revision;const file=f.file.id;
 const base=()=>({space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1}),stamp=()=>({...base(),file,expectedFileRevision:fr}),pins=()=>[{file,expectedFileRevision:fr}];
 function adopt(x){rev=x.revision;if(x.fileRevision!==undefined)fr=x.fileRevision;else if(Array.isArray(x.files))fr=x.files[0].revision;else fr=x.files[file];return x;}
 const courses=[];for(const [name,t,p] of [["Mixed A",150,50],["Theory B",100,0],["Theory C",100,0]]){
  const c=adopt(await call("catalog/course/create",{stamp:stamp(),code:String(courses.length+1),name,theory100:t,practical100:p})).course;courses.push(c);
  adopt(await call("demand/save",{stamp:stamp(),course:c.id,expectedDemandRevision:0,requested:1}));
 }
 const teachers=[];for(const [name,cap] of [["Teacher A",200],["Teacher B",300],["Unknown teacher",300]]){
  teachers.push(adopt(await call("catalog/instructor/create",{stamp:stamp(),name,appointment:"faculty",department:null,external:false,max100:cap})).instructor);
 }
 const ratings=n=>Array.from({length:6},(_,i)=>({criterion:"K0"+(i+1),score:n}));
 for(const [i,t] of teachers.entries())for(const [j,c] of courses.entries())if(i!==2){
  adopt(await call("evaluation/save",{stamp:stamp(),instructor:t.id,course:c.id,expectedEvaluationRevision:0,scores:ratings(i===1&&j===0?40:80)}));
 }
 const groups=[];for(const c of courses){
  let x=adopt(await call("offering/create",{...base(),capacity:20,participants:[{file,course:c.id,expectedFileRevision:fr,kind:"main",seats:20,coverage:"pending",approvalRef:null,approver:null,programLabel:"Program A",cohortLabel:"Synthetic descriptive"}]}));
  const oid=x.offering.id;
  x=adopt(await call("offering/components",{...base(),offering:oid,expectedOfferingRevision:1,files:pins(),components:[{theory100:c.theory100,practical100:c.practical100,participants:[{file,course:c.id}],evidenceRef:null}]}));
  groups.push({id:oid,component:x.offering.components[0].id});
 }
 const ctx=adopt(await call("teaching/context/create",{...base(),name:"Context",files:pins(),rooms:[{name:"Room A",capacity:20},{name:"Room B",capacity:20}]})).context;
 const at=()=>({...base(),context:ctx.id}),eligible=courses.map(c=>({file,course:c.id}));
 for(const t of teachers)adopt(await call("teaching/rules/create",{...at(),files:pins(),instructorFile:file,instructor:t.id,eligible,availability:[{day:0,startMinute:600,endMinute:900},{day:1,startMinute:600,endMinute:900}],maxOccupiedMinutes:420}));
 const mixed=day=>({day,startMinute:630,endMinute:785,theory100:150,practical100:50,segments:[{startMinute:630,endMinute:705,kind:"theory"},{startMinute:735,endMinute:785,kind:"practical"}],breaks:[{startMinute:705,endMinute:735}]});
 const theory=(startMinute)=>({day:0,startMinute,endMinute:startMinute+50,theory100:100,practical100:0,segments:[{startMinute,endMinute:startMinute+50,kind:"theory"}],breaks:[]});
 const config={evidenceReference:"PRIVATE_SYNTHETIC_POLICY",minutesPerTheoryCredit:50,minutesPerPracticalCredit:100,requireKnownCreditCap:true,minimumDirectQuality:60,templates:[mixed(0),mixed(1),theory(630),theory(680),theory(785)],cohorts:[{file,course:courses[0].id,cohort:"C-hard",mode:"hard"},{file,course:courses[1].id,cohort:"C-hard",mode:"soft"},{file,course:courses[0].id,cohort:"C-soft",mode:"soft"},{file,course:courses[2].id,cohort:"C-soft",mode:"soft"}]};
 const save=(policy=config,expectedPolicyRevision=0)=>({...at(),files:pins(),expectedPolicyRevision,policy});
 await call("teaching/policy/save",save(),404,oc);
 const invalid=structuredClone(config);invalid.templates[0].breaks=[];await call("teaching/policy/save",save(invalid),422);
 const fraction=structuredClone(config);fraction.templates[0].theory100=149;await call("teaching/policy/save",save(fraction),422);
 adopt(await call("teaching/policy/save",save()));
 await call("teaching/policy/save",save(),409);
 const timing=(g,t,room,day,startMinute,endMinute)=>({...at(),files:pins(),offering:groups[g].id,component:groups[g].component,instructorFile:file,instructor:teachers[t].id,room:ctx.rooms[room].id,day,startMinute,endMinute});
 await call("teaching/session/create",timing(0,1,1,0,630,785),422); // known low direct quality
 await call("teaching/session/create",timing(0,2,1,0,630,785),422); // missing evidence
 await call("teaching/session/create",timing(0,0,0,0,630,784),422); // arbitrary duration
 const trial=timing(0,0,0,0,630,785);
 await call("teaching/session/preview",trial,404,oc);
 await call("teaching/session/preview",timing(0,1,1,0,630,785),422);
 const pageInput={plan:{...at(),files:pins(),targets:[{offering:trial.offering,newGroups:0}],
  slots:[{day:0,startMinute:630,endMinute:785}]},component:trial.component,offset:0};
 await call("plan/options",pageInput,404,oc);
 await call("plan/options",{...pageInput,offset:1},422);
 await call("plan/options",{...pageInput,component:"foreign"},404);
 const choices=await call("plan/options",pageInput);
 assert.ok(choices.items.some(x=>x.instructor===trial.instructor&&x.room===trial.room));
 assert.ok(choices.items.every(x=>x.instructor===trial.instructor&&!Object.hasOwn(x,"quality")));
 assert.equal(choices.publicationAllowed,false);
 assert.equal(choices.resourceBooking,false);
 assert.deepEqual(await call("plan/options",pageInput),choices);
 const checked=await call("teaching/session/preview",trial);
 assert.equal(checked.revision,trial.expectedRevision);
 assert.equal(checked.resourceBooking,false);
 assert.equal(checked.policyTiming.teachingMinutes,125);
 assert.equal(checked.occupiedMinutes,155);
 assert.deepEqual(await call("teaching/session/preview",trial),checked);
 const first=adopt(await call("teaching/session/create",timing(0,0,0,0,630,785))).session;
 await call("teaching/session/preview",trial,409);
 assert.equal(first.policyTiming.teachingMinutes,125);assert.equal(first.policyTiming.occupiedMinutes,155);assert.equal(first.policyTiming.template.theory100,150);assert.equal(first.policyTiming.template.practical100,50);
 assert.equal(first.officialWorkloadChecked,false);assert.equal(first.policyTiming.institutionApproved,false);
 const edit=(day,teacher=0,room=0,sr=1)=>({id:first.id,expectedSessionRevision:sr,session:timing(0,teacher,room,day,630,785)});
 const reportNow=()=>call("report/snapshot",{...stamp(),audience:"student"});
 const beforeEdit=await reportNow();
 await call("teaching/session/edit",edit(1),404,oc);
 await call("teaching/session/edit",edit(1,1),422); // quality threshold
 await call("teaching/session/edit",edit(0),422); // no-op
 assert.deepEqual(await reportNow(),beforeEdit);
 const lock=(operation,sr)=>({...at(),id:first.id,expectedSessionRevision:sr,files:pins(),operation});
 adopt(await call("teaching/session/change",lock("lock",1)));
 await call("teaching/session/edit",edit(1,0,0,2),409);
 adopt(await call("teaching/session/change",lock("unlock",2)));
 const moved=adopt(await call("teaching/session/edit",edit(1,0,1,3))).session;
 assert.equal(moved.id,first.id);assert.equal(moved.revision,4);assert.equal(moved.day,1);assert.equal(moved.policyTiming.teachingMinutes,125);
 await call("teaching/session/edit",edit(0,0,0,3),409);
 const movedReport=await reportNow();assert.equal(movedReport.offerings.find(x=>x.id===groups[0].id).sessions[0].day,1);
 const returned=adopt(await call("teaching/session/edit",edit(0,0,0,4))).session;assert.equal(returned.id,first.id);assert.equal(returned.revision,5);assert.equal(returned.policyTiming.occupiedMinutes,155);
 const ruleKey=()=>({...at(),instructorFile:file,instructor:teachers[0].id});
 const windows=[{day:0,startMinute:600,endMinute:900},{day:1,startMinute:600,endMinute:900}];
 const ruleEdit=(availability=windows,maxOccupiedMinutes=420,courses=eligible)=>({...ruleKey(),files:pins(),eligible:courses,availability,maxOccupiedMinutes});
 const readRules=()=>call("teaching/rules/read",ruleKey());
 const oldRules=await readRules();assert.equal(oldRules.rules.maxOccupiedMinutes,420);
 await call("teaching/rules/read",ruleKey(),404,oc);
 await call("teaching/rules/change",ruleEdit(windows,420),422);
 await call("teaching/rules/change",ruleEdit(windows.slice(1)),409); // existing day zero
 await call("teaching/rules/change",ruleEdit(windows,154),409); // occupied 155
 await call("teaching/rules/change",ruleEdit(windows,null),409); // known-limit history
 await call("teaching/rules/change",ruleEdit(windows,420,eligible.slice(1)),409);
 assert.deepEqual(await readRules(),oldRules);
 const extended=[...windows,{day:2,startMinute:600,endMinute:900}];
 const changedRules=adopt(await call("teaching/rules/change",ruleEdit(extended,400)));
 assert.equal(changedRules.rules.maxOccupiedMinutes,400);
 assert.deepEqual((await readRules()).rules,changedRules.rules);
 await call("teaching/session/create",timing(0,0,0,1,630,785),409); // same component twice
 await call("teaching/session/create",timing(1,1,1,0,630,680),409); // explicit hard cohort, different room/teacher
 await call("teaching/session/create",timing(1,0,0,0,785,835),422); // credit cap reached, occupied cap still available
 const changed=structuredClone(config);changed.minimumDirectQuality=65;await call("teaching/policy/save",save(changed,1),409);
 const review=()=>call("teaching/policy/revalidate",at());
 assert.deepEqual((await review()).issues,[]);
 await call("teaching/policy/revalidate",at(),404,oc);
 const editRating=(score,expectedEvaluationRevision)=>call("evaluation/save",{stamp:stamp(),instructor:teachers[0].id,course:courses[0].id,expectedEvaluationRevision,scores:ratings(score)});
 adopt(await editRating(40,1));
 const invalidBase=await review();assert.equal(invalidBase.valid,false);assert.equal(invalidBase.checkedSessions,1);
 assert.deepEqual(invalidBase.issues,[{session:first.id,codes:["direct-quality-below-threshold"]}]);assert.deepEqual(await review(),invalidBase);
 await call("teaching/session/create",timing(2,1,1,0,630,680),409);
 const blockedPlan={...at(),files:pins(),targets:[{offering:groups[2].id,newGroups:0}],slots:[{day:0,startMinute:630,endMinute:680}]};
 await call("plan/preview",blockedPlan,409);
 adopt(await editRating(80,2));assert.equal((await review()).valid,true);
 const plan={...at(),files:pins(),targets:[{offering:groups[1].id,newGroups:0},{offering:groups[2].id,newGroups:0}],slots:[{day:0,startMinute:630,endMinute:680},{day:0,startMinute:680,endMinute:730},{day:0,startMinute:785,endMinute:835}]};
 await call("plan/preview",plan,404,oc);
 const preview=await call("plan/preview",plan);assert.deepEqual(await call("plan/preview",plan),preview);
 const proposal=preview.proposals[0];assert.equal(proposal.assignments.length,2);assert.equal(proposal.softCohortConflicts,1);
 const b=proposal.assignments.find(a=>a.template===groups[1].id).assignment,c=proposal.assignments.find(a=>a.template===groups[2].id).assignment;
 assert.equal(b.slot.startMinute,785);assert.equal(b.instructor,teachers[1].id);assert.equal(c.instructor,teachers[1].id);
 assert.ok(c.slot.startMinute<785);assert.equal(c.policyTiming.softCohortConflicts,1);
 const result=adopt(await call("plan/apply",{plan,proposal:proposal.proposal}));assert.equal(result.sessions.length,2);
 assert.equal(result.sessions.reduce((n,s)=>n+s.policyTiming.softCohortConflicts,0),proposal.softCohortConflicts);
 const bSession=result.sessions.find(s=>s.offering===groups[1].id);
 const cSession=result.sessions.find(s=>s.offering===groups[2].id);
 const beforeConflict=await reportNow();
 await call("teaching/session/edit",{id:bSession.id,expectedSessionRevision:1,session:timing(1,1,1,0,cSession.startMinute,cSession.endMinute)},409);
 assert.deepEqual(await reportNow(),beforeConflict);
 assert.ok(result.sessions.every(s=>s.policyTiming.teachingMinutes===50));assert.ok(result.sessions.some(s=>s.policyTiming.softCohortConflicts===1));await call("plan/apply",{plan,proposal:proposal.proposal},409);
 const details=(kind,entity,fields)=>({stamp:stamp(),kind,entity,fields,expectedRecordRevision:0});
 adopt(await call("report/details/save",details("header",null,{major:"Engineering",degree:"Bachelor",track:"Systems",programCode:"0017",headName:"PRIVATE_SYNTHETIC_HEAD"})));
 adopt(await call("report/details/save",details("offering",groups[0].id,{notes:"PRIVATE_SYNTHETIC_REPORT",examDate:null,examTime:"09:30",groupNumber:"007",equivalents:[]})));
 adopt(await call("report/details/save",details("session",first.id,{givenName:"Synthetic Given",familyName:"Synthetic Family"})));
 const page=()=>call("teaching/sessions",{...at(),limit:100,after:null});
 const report=audience=>call("report/snapshot",{...stamp(),audience});
 const read=async()=>{const p=await page(),e=await report("education"),s=await report("student");
  assert.equal(p.items.filter(x=>x.state==="draft").length,3);assert.equal(p.totalPhysicalOccupiedMinutes,255);
  const local=s.offerings.find(x=>x.id===groups[0].id).sessions[0];assert.equal(local.teachingMinutes,125);assert.equal(local.teachingSegments.length,2);
  assert.ok(!JSON.stringify(s).includes("PRIVATE_SYNTHETIC_POLICY")&&!JSON.stringify(s).includes("minimumDirectQuality")&&!JSON.stringify(s).includes("creditCapKnown"));
  assert.deepEqual(bridge.studentModel(s).days[0].classes.find(x=>x.id===first.id).segments,[["10:30","11:45"],["12:15","13:05"]]);
  const group=bridge.studentModel(s).days[0].classes.find(x=>x.id===first.id);
  assert.equal(group.group,"007");assert.equal(group.groupProvisional,false);assert.equal(s.header.major,"Engineering");
  assert.ok(!JSON.stringify(s).includes("PRIVATE_SYNTHETIC_HEAD")&&!JSON.stringify(s).includes("PRIVATE_SYNTHETIC_REPORT")&&!JSON.stringify(s).includes("Synthetic Family"));
  const workbook=bridge.educationFiles(e),sheet=workbook.workbookParts().get("xl/worksheets/sheet2.xml");
  assert.ok(sheet.includes("PRIVATE_SYNTHETIC_REPORT")&&sheet.includes("Synthetic Family")&&sheet.includes("09:30")&&sheet.includes("10:30–11:45")&&sheet.includes("12:15–13:05")&&sheet.includes('paperSize="9"')&&sheet.includes('mergeCell ref="H6:I6"'));
  assert.ok(workbook.xlsx().length>0);return {p,e,s,policy:await call("teaching/policy/read",at()),review:await review(),rules:await readRules()};
 };
 const editCap=(max100,expectedRecordRevision)=>call("catalog/instructor/change",{stamp:stamp(),id:teachers[0].id,expectedRecordRevision,name:"Teacher A",appointment:"faculty",department:null,external:false,max100});
 adopt(await editCap(100,1));const overloaded=await review();assert.equal(overloaded.valid,false);assert.deepEqual(overloaded.issues,[{session:first.id,codes:["credit-cap-exceeded"]}]);
 adopt(await editCap(200,2));assert.equal((await review()).valid,true);
 const before=await read();
 if(process.env.VAHEDCHI_TEST_REPORT_RENDER==="1"){
  const {chromium}=require("playwright"),{studentPng}=require("../../../src/scoped-student-png.cjs");
  const browser=await chromium.launch({headless:true});
  try{
   const rendered=await studentPng(browser,before.s),out=process.env.VAHEDCHI_REPORT_ARTIFACTS||"/tmp/vch-scoped-report";
   fs.mkdirSync(out,{recursive:true});assert.ok(rendered.files.length>0);
   for(const image of rendered.files)fs.writeFileSync(path.join(out,"policy-"+image.name),image.bytes);
   fs.writeFileSync(path.join(out,"policy-education.xlsx"),bridge.educationFiles(before.e).xlsx());
  }finally{await browser.close();}
 }
 await stop();
 // Writable only in the stopped, disposable synthetic fixture: install rollback trigger below.
 const check=new DatabaseSync(path.join(dir,"scope.sqlite"));
 try{assert.equal(check.prepare("SELECT count(*) n FROM scoped_teaching_policies").get().n,1);assert.equal(check.prepare("SELECT count(*) n FROM scoped_session_policy").get().n,5);assert.deepEqual(check.prepare("SELECT evidence_revision n FROM scoped_session_policy WHERE session=? ORDER BY evidence_revision").all(first.id).map(x=>x.n),[1,4,5]);assert.equal(check.prepare("SELECT count(*) n FROM scope_events WHERE operation='editDraftSession'").get().n,2);assert.equal(check.prepare("SELECT count(*) n FROM scope_events WHERE operation='changeDraftTeacherRules'").get().n,1);assert.equal(check.prepare("SELECT count(*) n FROM scope_events WHERE operation='saveDraftTeachingPolicy'").get().n,1);
  check.exec("CREATE TRIGGER reject_assignment_edit BEFORE INSERT ON scope_events WHEN NEW.operation IN ('editDraftSession','changeDraftTeacherRules') BEGIN SELECT RAISE(ABORT,'synthetic edit audit rollback'); END");
 }finally{check.close();}
 await start(env);root=await login("root",secret);assert.deepEqual(await read(),before);
 await call("teaching/session/edit",edit(1,0,1,5),500);assert.deepEqual(await read(),before);
 await call("teaching/rules/change",ruleEdit(extended,410),500);assert.deepEqual(await read(),before);await stop();
 const clean=new DatabaseSync(path.join(dir,"scope.sqlite"));
 try{clean.exec("DROP TRIGGER reject_assignment_edit");assert.equal(clean.prepare("SELECT count(*) n FROM scoped_session_policy").get().n,5);assert.equal(clean.prepare("SELECT revision FROM scoped_draft_sessions WHERE id=?").get(first.id).revision,5);}finally{clean.close();}
 const keyDir=path.join(temp,"policy-keys"),backupDir=path.join(temp,"policy-backups");fs.mkdirSync(keyDir,{mode:0o700});fs.mkdirSync(backupDir,{mode:0o700});
 const opts={...env,VAHEDCHI_KEY_PATH:path.join(keyDir,"key"),VAHEDCHI_BACKUP_PATH:path.join(backupDir,"policy.vch")};cli(["keygen"],true,opts);cli(["backup"],true,opts);cli(["verify-backup"],true,opts);
 const recovered={...opts,VAHEDCHI_DATA_DIR:path.join(temp,"policy-restored")};cli(["restore"],true,recovered);
 await start(recovered);await post("/scoped/v1/teaching/policy/read",at(),root,401);root=await login("root",secret);assert.deepEqual(await read(),before);await stop();
 console.log("Actual teaching policy: exact fractional segments/breaks, explicit cohorts, direct quality, credit caps, deterministic manual/auto parity, student-safe output and encrypted restore passed.");
};
