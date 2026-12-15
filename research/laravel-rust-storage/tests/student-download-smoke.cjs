"use strict";
// Actual report records, audit rollback, restart and authenticated backup on disposable data.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs"),{DatabaseSync}=require("node:sqlite");
const bridge=require("../../../src/scoped-export-bridge");
module.exports=async function studentDownload({temp,cli,start,stop,post,login}){
 const dir=path.join(temp,"student-download"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);let root=await login("root",secret);
 const call=async(route,body,status=200)=>(await post("/scoped/v1/"+route,body,root,status)).value;
 const space=await call("workspace/create",{name:"Report workspace"}),term=await call("term/publish",{name:"Synthetic semester"});let rev=space.revision,fr=1;
 const file=await call("file/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Synthetic program"});rev=file.revision;
 const stamp=()=>({space:space.id,term:term.id,file:file.file.id,expectedRevision:rev,expectedTermRevision:1,expectedFileRevision:fr});
 function advance(x){rev=x.revision;fr=x.fileRevision;return x;}
 const course=advance(await call("catalog/course/create",{stamp:stamp(),code:"001",name:"Synthetic mixed course",theory100:150,practical100:50})).course;
 const teacher=advance(await call("catalog/instructor/create",{stamp:stamp(),name:"Synthetic display teacher",appointment:"visiting",department:"Synthetic home",external:true,max100:null})).instructor;
 const teacher2=advance(await call("catalog/instructor/create",{stamp:stamp(),name:"Synthetic second teacher",appointment:"faculty",department:null,external:false,max100:null})).instructor;
 advance(await call("demand/save",{stamp:stamp(),course:course.id,expectedDemandRevision:0,requested:2}));
 const off=await call("offering/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,capacity:40,participants:[{file:file.file.id,course:course.id,expectedFileRevision:fr,kind:"main",seats:0,coverage:"pending",approvalRef:null,approver:null,programLabel:"Program A",cohortLabel:"1405"}]});rev=off.revision;fr++;
 const off2=await call("offering/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,capacity:40,participants:[{file:file.file.id,course:course.id,expectedFileRevision:fr,kind:"main",seats:20,coverage:"pending",approvalRef:null,approver:null,programLabel:"Program A",cohortLabel:"1405"}]});rev=off2.revision;fr++;
 const pins=()=>[{file:file.file.id,expectedFileRevision:fr}];
 const ctx=await call("teaching/context/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Context",files:pins(),rooms:[{name:"Room A",capacity:40},{name:"Room B",capacity:40}]});rev=ctx.revision;fr++;
 const session=await call("teaching/session/create",{space:space.id,term:term.id,context:ctx.context.id,expectedRevision:rev,expectedTermRevision:1,files:pins(),offering:off.offering.id,instructorFile:file.file.id,instructor:teacher.id,room:ctx.context.rooms[0].id,day:0,startMinute:480,endMinute:600});rev=session.revision;fr++;
 const session2=await call("teaching/session/create",{space:space.id,term:term.id,context:ctx.context.id,expectedRevision:rev,expectedTermRevision:1,files:pins(),offering:off2.offering.id,instructorFile:file.file.id,instructor:teacher2.id,room:ctx.context.rooms[1].id,day:0,startMinute:495,endMinute:615});rev=session2.revision;fr++;
 const meta=(kind,entity,fields,expectedRecordRevision)=>({stamp:stamp(),kind,entity,fields,expectedRecordRevision});
 const header={major:"Engineering",degree:"Bachelor",track:"Systems",programCode:"001-A",headName:"Synthetic head"};
 advance(await call("report/details/save",meta("header",null,header,0)));
 const pending={notes:"ADMIN_PENDING",capacity:0};
 advance(await call("report/details/save",meta("pending",course.id,pending,0)));
 const group={notes:"ADMIN_NOTES",examDate:"1405/01/01",examTime:"09:30",groupNumber:"007",equivalents:[]};
 advance(await call("report/details/save",meta("offering",off.offering.id,group,0)));
 advance(await call("report/details/save",meta("offering",off2.offering.id,{...group,groupNumber:"008"},0)));
 const names={givenName:"Synthetic given",familyName:"Synthetic family"};
 advance(await call("report/details/save",meta("session",session.session.id,names,0)));
 await call("report/details/save",meta("header",null,header,0),409);
 const request=audience=>({...stamp(),audience});
 const read=async()=>{const e=await call("report/snapshot",request("education")),s=await call("report/snapshot",request("student"));
  assert.equal(e.header.programCode,"001-A");
  const educationGroup=e.offerings.find(x=>x.id===off.offering.id);
  assert.equal(educationGroup.groupNumber,"007");assert.equal(educationGroup.details.examTime,"09:30");assert.equal(educationGroup.participants[0].seats,0);assert.equal(educationGroup.sessions[0].details.familyName,"Synthetic family");
  assert.ok(!JSON.stringify(s).includes("ADMIN_")&&!JSON.stringify(s).includes("Synthetic family")&&!JSON.stringify(s).includes("001-A"));
  const model=bridge.studentModel(s),day=model.days[0];assert.equal(model.scope,"Engineering · Bachelor · Systems");assert.equal(day.lanes,2);assert.equal(day.classes.length,2);
  assert.deepEqual(day.classes.map(x=>x.group),["007","008"]);assert.ok(day.classes.every(x=>x.theoryCredits===1.5&&x.practicalCredits===.5&&!x.groupProvisional));
  assert.deepEqual(day.classes.map(x=>[x.start,x.end]),[["08:00","10:00"],["08:15","10:15"]]);assert.notEqual(day.classes[0].lane,day.classes[1].lane);return {e,s};
 };
 const before=await read();
 if(process.env.VAHEDCHI_TEST_REPORT_RENDER==="1"){
  const {chromium}=require("playwright"),{studentPng,pngSize}=require("../../../src/scoped-student-png.cjs"),{createHash}=require("node:crypto");
  const browser=await chromium.launch({headless:true});try{
   const out=process.env.VAHEDCHI_REPORT_ARTIFACTS||"/tmp/vch-scoped-report";fs.mkdirSync(out,{recursive:true});
   const weekly=await studentPng(browser,before.s),mobile=await studentPng(browser,before.s,{format:"mobile"});
   assert.equal(weekly.mode,"weekly");assert.equal(weekly.files.length,1);assert.equal(mobile.files.length,7);
   await assert.rejects(studentPng(browser,before.e),/Invalid scoped report/);
   const context=await browser.newContext({acceptDownloads:true});try{
    const page=await context.newPage();await page.route("**/*",route=>route.abort());await page.setContent('<button type="button">Download synthetic PNG</button>');
    const manifest=[];for(const image of [...weekly.files,...mobile.files]){
     const name="actual-http-"+image.name;
     await page.evaluate(({name,bytes})=>{document.querySelector("button").onclick=()=>{const a=document.createElement("a");const blob=new Blob([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],{type:"image/png"});a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();};},{name,bytes:image.bytes.toString("base64")});
     const event=page.waitForEvent("download");await page.getByRole("button").click();const download=await event;assert.equal(download.suggestedFilename(),name);assert.equal(await download.failure(),null);
     const target=path.join(out,name);await download.saveAs(target);const saved=fs.readFileSync(target);assert.deepEqual(saved,image.bytes);assert.deepEqual(pngSize(saved),{width:image.width,height:image.height});
     manifest.push({name,width:image.width,height:image.height,bytes:saved.length,sha256:createHash("sha256").update(saved).digest("hex")});
    }
    fs.writeFileSync(path.join(out,"actual-http-downloads.json"),JSON.stringify({syntheticOnly:true,revision:before.s.revision,termRevision:before.s.termRevision,fileRevision:before.s.fileRevision,groupCount:2,files:manifest},null,2));
   }finally{await context.close();}
  }finally{await browser.close();}
 }
 await stop();
 const check=new DatabaseSync(path.join(dir,"scope.sqlite"));
 try{
  assert.equal(check.prepare("SELECT count(*) n FROM scoped_report_details").get().n,5);
  assert.equal(check.prepare("SELECT count(*) n FROM scope_events WHERE operation='saveReportDetails'").get().n,5);
  check.exec("CREATE TRIGGER reject_report_audit BEFORE INSERT ON scope_events WHEN NEW.operation='saveReportDetails' BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END");
 }finally{check.close();}
 await start(env);root=await login("root",secret);
 await call("report/details/save",meta("header",null,{...header,headName:"Rejected edit"},1),500);
 assert.deepEqual(await read(),before);await stop();
 const clean=new DatabaseSync(path.join(dir,"scope.sqlite"));clean.exec("DROP TRIGGER reject_report_audit");clean.close();
 const keyDir=path.join(temp,"student-download-keys"),backupDir=path.join(temp,"student-download-backups");fs.mkdirSync(keyDir,{mode:0o700});fs.mkdirSync(backupDir,{mode:0o700});
 const opts={...env,VAHEDCHI_KEY_PATH:path.join(keyDir,"key"),VAHEDCHI_BACKUP_PATH:path.join(backupDir,"report.vch")};
 cli(["keygen"],true,opts);cli(["backup"],true,opts);cli(["verify-backup"],true,opts);
 const recovered={...opts,VAHEDCHI_DATA_DIR:path.join(temp,"student-download-recovered")};cli(["restore"],true,recovered);
 await start(recovered);await post("/scoped/v1/report/snapshot",request("education"),root,401);root=await login("root",secret);assert.deepEqual(await read(),before);await stop();
 console.log("Actual student report: real overlapping HTTP groups, scoped metadata, exact PNG downloads, audit rollback, session retirement and encrypted restore passed.");
};
