"use strict";
// Actual report records, audit rollback, restart and authenticated backup on disposable data.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs"),{DatabaseSync}=require("node:sqlite");
const bridge=require("../../../src/scoped-export-bridge");
module.exports=async function reportRecovery({temp,cli,start,stop,post,login,acceptFixture,getPort}){
 const dir=path.join(temp,"report-recovery"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);let root=await login("root",secret);
 const call=async(route,body,status=200)=>(await post("/scoped/v1/"+route,body,root,status)).value;
 const space=await call("workspace/create",{name:"Report workspace"}),term=await call("term/publish",{name:"Synthetic semester"});let rev=space.revision,fr=1;
 const grant=await call("invite",{space:space.id,expectedRevision:rev,role:"manager",name:"Synthetic export manager"});rev=grant.revision;const password=await acceptFixture(grant);
 const foreign=await call("workspace/create",{name:"Other report workspace"});const other=await call("invite",{space:foreign.id,expectedRevision:foreign.revision,role:"manager",name:"Synthetic other manager"}),otherPassword=await acceptFixture(other);
 const file=await call("file/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Synthetic program"});rev=file.revision;
 const stamp=()=>({space:space.id,term:term.id,file:file.file.id,expectedRevision:rev,expectedTermRevision:1,expectedFileRevision:fr});
 function advance(x){rev=x.revision;fr=x.fileRevision;return x;}
 const course=advance(await call("catalog/course/create",{stamp:stamp(),code:"001",name:"Synthetic mixed course",theory100:150,practical100:50})).course;
 const teacher=advance(await call("catalog/instructor/create",{stamp:stamp(),name:"Synthetic display teacher",appointment:"visiting",department:"Synthetic home",external:true,max100:null})).instructor;
 advance(await call("demand/save",{stamp:stamp(),course:course.id,expectedDemandRevision:0,requested:2}));
 const off=await call("offering/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,capacity:40,participants:[{file:file.file.id,course:course.id,expectedFileRevision:fr,kind:"main",seats:0,coverage:"pending",approvalRef:null,approver:null,programLabel:"Program A",cohortLabel:"1405"}]});rev=off.revision;fr++;
 const pins=()=>[{file:file.file.id,expectedFileRevision:fr}];
 const ctx=await call("teaching/context/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Context",files:pins(),rooms:[{name:"Room A",capacity:40}]});rev=ctx.revision;fr++;
 const session=await call("teaching/session/create",{space:space.id,term:term.id,context:ctx.context.id,expectedRevision:rev,expectedTermRevision:1,files:pins(),offering:off.offering.id,instructorFile:file.file.id,instructor:teacher.id,room:ctx.context.rooms[0].id,day:0,startMinute:480,endMinute:600});rev=session.revision;fr++;
 const meta=(kind,entity,fields,expectedRecordRevision)=>({stamp:stamp(),kind,entity,fields,expectedRecordRevision});
 const header={major:"Engineering",degree:"Bachelor",track:"Systems",programCode:"001-A",headName:"Synthetic head"};
 advance(await call("report/details/save",meta("header",null,header,0)));
 const pending={notes:"ADMIN_PENDING",capacity:0};
 advance(await call("report/details/save",meta("pending",course.id,pending,0)));
 const group={notes:"ADMIN_NOTES",examDate:null,examTime:null,groupNumber:"007",equivalents:[]};
 advance(await call("report/details/save",meta("offering",off.offering.id,group,0)));
 const names={givenName:"Synthetic given",familyName:"Synthetic family"};
 advance(await call("report/details/save",meta("session",session.session.id,names,0)));
 await call("report/details/save",meta("header",null,header,0),409);
 const request=audience=>({...stamp(),audience});
 const read=async()=>{const e=await call("report/snapshot",request("education")),s=await call("report/snapshot",request("student"));
  const model=bridge.educationModel(e),wb=bridge.educationFiles(e),sheet=wb.workbookParts().get("xl/worksheets/sheet2.xml");
  assert.equal(model.metadata.programCode,"001-A");assert.equal(model.rows.length,2);
  assert.equal(model.rows[0].offerings[0].givenName,"Synthetic given");assert.equal(model.rows[0].offerings[0].familyName,"Synthetic family");
  assert.equal(model.rows[0].offerings[0].examTime,"09:30");assert.equal(model.rows[0].offerings[0].mainCapacity,0);
  assert.equal(model.rows[1].offerings[0].mainCapacity,0);assert.ok(sheet.includes("ADMIN_NOTES")&&sheet.includes("ADMIN_PENDING"));
  assert.ok(sheet.includes('orientation="landscape"')&&sheet.includes('mergeCell ref="H6:I6"')&&sheet.includes('r="H8" s="4"><v>0</v>'));
  assert.ok(!JSON.stringify(s).includes("ADMIN_")&&!JSON.stringify(s).includes("Synthetic family")&&!JSON.stringify(s).includes("001-A"));
  assert.equal(bridge.studentModel(s).days[0].classes[0].group,"007");assert.equal(bridge.studentModel(s).days[0].classes[0].theoryCredits,1.5);
  assert.deepEqual([...wb.xlsx().slice(0,4)],[80,75,3,4]);return {e,s};
 };
 // Two immutable internal editions, including a public header change and a
 // private education-only instruction. Capture before and after independently.
 const scope=()=>({space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1});
 const rounds=[{id:"main1",phase:"main",label:"Synthetic main",date:null},{id:"supp1",phase:"supplementary",label:"Synthetic supplementary",date:null}];
 const configured=await call("registration/configure",{scope:scope(),expectedPlanRevision:0,rounds});rev=configured.revision;
 async function checkpoint(previous,roundId){
  const capture={scope:scope(),expectedPlanRevision:1,expectedPrevious:previous,roundId,correction:false,files:pins()};
  const preview=await call("registration/preview",capture),result=await call("registration/checkpoint",{capture,reviewDigest:preview.reviewDigest,confirmed:true});
  assert.equal(result.reviewDigest,preview.reviewDigest);rev=result.revision;return result.manifest;
 }
 const historicalRead=async(seq,audience)=>call("registration/snapshot",{space:space.id,term:term.id,file:file.file.id,seq,audience});
 const firstManifest=await checkpoint(0,"main1"),first={e:await historicalRead(1,"education"),s:await historicalRead(1,"student")};
 const blank=bridge.educationModel(first.e.snapshot);assert.equal(blank.rows[0].offerings[0].examDate,"");assert.equal(blank.rows[0].offerings[0].examTime,"");
 advance(await call("report/details/save",meta("offering",off.offering.id,{...group,examDate:"1405/01/01",examTime:"09:30"},1)));
 advance(await call("report/details/save",meta("header",null,{...header,major:"Engineering revised",registrationInstruction:"ADMIN_ROUND_CHANGE"},1)));
 const secondManifest=await checkpoint(1,"supp1"),second={e:await historicalRead(2,"education"),s:await historicalRead(2,"student")};
 assert.equal(first.e.snapshot.header.major,"Engineering");assert.equal(second.s.snapshot.header.major,"Engineering revised");assert.ok(!JSON.stringify(second.s).includes("ADMIN_ROUND_CHANGE"));
 assert.deepEqual(await historicalRead(1,"education"),first.e);
 let before=await read();
 if(process.env.VAHEDCHI_TEST_BROWSER_AUTH==="1"){
  await require("./export-http-browser-smoke.cjs")({port:getPort(),temp,username:grant.username,password,otherUsername:other.username,otherPassword,stamp:stamp(),expected:before,historical:{first,second,firstManifest,secondManifest},revokeManager:async()=>{const x=await call("revoke",{space:space.id,expectedRevision:rev,target:grant.membership.actor});rev=x.revision;}});
  before=await read();
 }
 await stop();
 const check=new DatabaseSync(path.join(dir,"scope.sqlite"));
 try{
  assert.equal(check.prepare("SELECT count(*) n FROM scoped_report_details").get().n,4);
  assert.equal(check.prepare("SELECT count(*) n FROM scope_events WHERE operation='saveReportDetails'").get().n,6);
  check.exec("CREATE TRIGGER reject_report_audit BEFORE INSERT ON scope_events WHEN NEW.operation='saveReportDetails' BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END");
 }finally{check.close();}
 await start(env);root=await login("root",secret);
 await call("report/details/save",meta("header",null,{...header,headName:"Rejected edit"},2),500);
 assert.deepEqual(await read(),before);await stop();
 const clean=new DatabaseSync(path.join(dir,"scope.sqlite"));clean.exec("DROP TRIGGER reject_report_audit");clean.close();
 const keyDir=path.join(temp,"report-keys"),backupDir=path.join(temp,"report-backups");fs.mkdirSync(keyDir,{mode:0o700});fs.mkdirSync(backupDir,{mode:0o700});
 const opts={...env,VAHEDCHI_KEY_PATH:path.join(keyDir,"key"),VAHEDCHI_BACKUP_PATH:path.join(backupDir,"report.vch")};
 cli(["keygen"],true,opts);cli(["backup"],true,opts);cli(["verify-backup"],true,opts);
 const recovered={...opts,VAHEDCHI_DATA_DIR:path.join(temp,"report-recovered")};cli(["restore"],true,recovered);
 await start(recovered);await post("/scoped/v1/report/snapshot",request("education"),root,401);root=await login("root",secret);assert.deepEqual(await read(),before);assert.deepEqual(await historicalRead(1,"education"),first.e);assert.deepEqual(await historicalRead(1,"student"),first.s);assert.deepEqual(await historicalRead(2,"education"),second.e);assert.deepEqual(await historicalRead(2,"student"),second.s);await stop();
 console.log("Actual report recovery: header/exam/names/pending/group, literal zero and fractional credits, audit rollback, session retirement, exact restart and encrypted restore passed.");
};
