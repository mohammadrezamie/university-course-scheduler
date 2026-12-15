"use strict";
// Actual disposable runtime, report persistence, privacy, encrypted restore and XLSX readback.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs"),{DatabaseSync}=require("node:sqlite");
const bridge=require("../../../src/scoped-export-bridge");
module.exports=async function educationReport({temp,cli,start,stop,post,login}){
 const dir=path.join(temp,"education-journey"),env={VAHEDCHI_DATA_DIR:dir};
 for(const args of [["init"],["migrate","--force"],["bootstrap"]])cli(args,true,env);
 const secret=fs.readFileSync(path.join(dir,"root-credential"),"utf8").trim();fs.unlinkSync(path.join(dir,"root-credential"));
 await start(env);let root=await login("root",secret);
 const call=async(route,body,status=200)=>(await post("/scoped/v1/"+route,body,root,status)).value;
 const space=await call("workspace/create",{name:"Education scope"});
 const term=await call("term/publish",{name:"Synthetic term"});let rev=space.revision,fr=1;
 const f=await call("file/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Program A"});rev=f.revision;
 const stamp=()=>({space:space.id,term:term.id,file:f.file.id,expectedRevision:rev,expectedTermRevision:1,expectedFileRevision:fr});
 function advance(x){rev=x.revision;fr=x.fileRevision;return x;}
 const course=advance(await call("catalog/course/create",{stamp:stamp(),code:"001",name:"Synthetic course",theory100:150,practical100:50})).course;
 const teacher=advance(await call("catalog/instructor/create",{stamp:stamp(),name:"Synthetic display name",appointment:"faculty",department:"",external:false,max100:null})).instructor;
 advance(await call("demand/save",{stamp:stamp(),course:course.id,expectedDemandRevision:0,requested:2}));
 const offering=await call("offering/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,capacity:40,participants:[{file:f.file.id,course:course.id,expectedFileRevision:fr,kind:"main",seats:0,coverage:"pending",approvalRef:null,approver:null,programLabel:"Program A",cohortLabel:"1405"}]});rev=offering.revision;fr++;
 const ctx=await call("teaching/context/create",{space:space.id,term:term.id,expectedRevision:rev,expectedTermRevision:1,name:"Context",files:[{file:f.file.id,expectedFileRevision:fr}],rooms:[{name:"Room A",capacity:40}]});rev=ctx.revision;fr++;
 const session=await call("teaching/session/create",{space:space.id,term:term.id,context:ctx.context.id,expectedRevision:rev,expectedTermRevision:1,files:[{file:f.file.id,expectedFileRevision:fr}],offering:offering.offering.id,instructorFile:f.file.id,instructor:teacher.id,room:ctx.context.rooms[0].id,day:0,startMinute:480,endMinute:600});rev=session.revision;fr++;
 advance(await call("report/header/save",{stamp:stamp(),expectedRecordRevision:0,major:"Engineering",degree:"Bachelor",track:"Systems",programCode:"001-A",headName:"Synthetic head"}));
 advance(await call("report/pending/save",{stamp:stamp(),course:course.id,expectedRecordRevision:0,notes:"ADMIN_PENDING",proposedCapacity:0}));
 const detail={space:space.id,term:term.id,offering:offering.offering.id,expectedRevision:rev,expectedTermRevision:1,expectedOfferingRevision:offering.offering.revision,expectedRecordRevision:0,files:[{file:f.file.id,expectedFileRevision:fr}],officialTitle:"Synthetic official title",notes:"ADMIN_NOTES",examDate:"1405/01/01",examTime:"09:30",equivalents:[],names:[{session:session.session.id,givenName:"Synthetic given",familyName:"Synthetic family"}]};
 const saved=await call("report/detail/save",detail);rev=saved.revision;fr=saved.files[0].revision;
 await call("report/detail/save",detail,409);
 const request=audience=>({...stamp(),audience});
 const read=async()=>{const e=await call("report/snapshot",request("education")),s=await call("report/snapshot",request("student"));
  const model=bridge.educationModel(e),wb=bridge.educationFiles(e),sheet=wb.workbookParts().get("xl/worksheets/sheet2.xml");
  assert.equal(model.metadata.programCode,"001-A");assert.equal(model.rows.length,2);
  assert.equal(model.rows[0].course,"Synthetic official title");assert.equal(model.rows[0].offerings[0].givenName,"Synthetic given");assert.equal(model.rows[0].offerings[0].familyName,"Synthetic family");
  assert.equal(model.rows[0].offerings[0].examTime,"09:30");assert.equal(model.rows[0].offerings[0].mainCapacity,0);
  assert.equal(model.rows[1].offerings[0].mainCapacity,0);assert.ok(sheet.includes("ADMIN_NOTES")&&sheet.includes("ADMIN_PENDING"));
  assert.ok(sheet.includes('orientation="landscape"')&&sheet.includes('mergeCell ref="H1:I1"')&&sheet.includes('r="H3" s="2"><v>0</v>'));
  assert.ok(!JSON.stringify(s).includes("ADMIN_")&&!JSON.stringify(s).includes("Synthetic family")&&!JSON.stringify(s).includes("001-A"));
  assert.deepEqual([...wb.xlsx().slice(0,4)],[80,75,3,4]);return e;
 };
 const before=await read();await stop();
 const check=new DatabaseSync(path.join(dir,"scope.sqlite"),{readOnly:true});
 try{
  for(const table of ["scoped_education_headers","scoped_education_pending","scoped_education_details"])assert.equal(check.prepare("SELECT count(*) n FROM "+table).get().n,1);
  assert.equal(check.prepare("SELECT count(*) n FROM scope_events WHERE operation IN ('saveEducationHeader','saveEducationPending','saveEducationDetail')").get().n,3);
 }finally{check.close();}
 await start(env);root=await login("root",secret);assert.deepEqual(await read(),before);await stop();
 const keys=path.join(temp,"education-keys"),backups=path.join(temp,"education-backups");fs.mkdirSync(keys,{mode:0o700});fs.mkdirSync(backups,{mode:0o700});
 const opts={...env,VAHEDCHI_KEY_PATH:path.join(keys,"key"),VAHEDCHI_BACKUP_PATH:path.join(backups,"report.vch")};
 cli(["keygen"],true,opts);cli(["backup"],true,opts);cli(["verify-backup"],true,opts);
 const recovered={...opts,VAHEDCHI_DATA_DIR:path.join(temp,"education-recovered")};cli(["restore"],true,recovered);
 await start(recovered);await post("/scoped/v1/report/snapshot",request("education"),root,401);root=await login("root",secret);assert.deepEqual(await read(),before);await stop();
 console.log("Actual education report: exact persisted names/header/exam/pending, zero, scoped XLSX, student redaction, audit, restart and authenticated backup/restore passed.");
};
