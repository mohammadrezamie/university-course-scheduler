// Authenticated, revision-pinned export projection. Test-only, no public student endpoint.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct ExportRequest{pub(super) space:String,pub(super) term:String,pub(super) file:String,pub(super) expected_revision:i64,pub(super) expected_term_revision:i64,pub(super) expected_file_revision:i64,pub(super) audience:String}
pub(super) async fn snapshot(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ExportRequest=request.parse()?;
 let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|project(tx,&token,&input).await).await?;Ok(reply(value))
}
// Reuse the exact audience privacy boundary inside a caller-owned transaction.
pub(super) async fn project(tx:&mut db::Transaction<'_>,token:&str,input:&ExportRequest)->laravel::Result<Value>{
 laravel::abort_unless(matches!(input.audience.as_str(),"education"|"student"),422)?;
 let education=input.audience=="education";
  let (_,_,rev)=access(tx,token,&input.space).await?;
  let file=file_value(tx,&input.space,&input.term,&input.file).await?;
  let term=tx.query("SELECT name,revision,archived FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?.expect("file term");
  let tr:i64=term.try_get("revision")?;let fr=file["revision"].as_i64().expect("file revision");
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision&&fr==input.expected_file_revision,409)?;
  let header=domain::report_meta::projected(tx,&input.space,&input.term,&input.file,"header","",json!({"file":input.file})).await?;
  let rows=tx.query("SELECT o.id FROM scoped_offerings o WHERE o.space=? AND o.term=? AND o.cancelled=0 AND EXISTS(SELECT 1 FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id AND p.file=?) ORDER BY o.id LIMIT 1001").bind(&input.space).bind(&input.term).bind(&input.file).select().await?;
  laravel::abort_unless(rows.len()<=1000,422)?;
  let mut offerings=Vec::new();let mut total_sessions=0usize;let mut total_parts=0usize;
  for row in rows{
   let id:String=row.try_get("id")?;
   // Never forward the full offering response: its private evidence/approver fields are excluded.
   let o=offerings::value(tx,&input.space,&input.term,&id).await?;
   let details=domain::report_meta::projected(tx,&input.space,&input.term,&input.file,"offering",&id,json!({"offeringRevision":o["revision"]})).await?;
   let parts=o["participants"].as_array().expect("parts");
   let components=o["components"].as_array().expect("components");
   let mut public_parts=Vec::new();
   for part in parts{
    if !education&&part["file"]!=input.file{continue}
    let mut v=json!({"file":part["file"],"course":part["course"],"name":part["name"],"theory100":part["theory100"],"practical100":part["practical100"],"cohortLabel":part["cohortLabel"]});
    if education{v["sourceDepartment"]=o["review"]["participants"].as_array().and_then(|a|a.iter().find(|x|x["file"]==part["file"]&&x["course"]==part["course"])).map(|x|x["sourceDepartment"].clone()).unwrap_or(Value::Null);v["kind"]=part["kind"].clone();v["seats"]=part["seats"].clone();v["code"]=part["code"].clone();v["programLabel"]=part["programLabel"].clone();}
    public_parts.push(v);
   }
   total_parts+=public_parts.len();laravel::abort_unless(total_parts<=3000,422)?;
   let rows=tx.query("SELECT s.id,s.context,s.revision,s.instructor AS instructor_id,s.instructor_file,s.day,s.start_minute,s.end_minute,i.name AS instructor,r.name AS room,l.component FROM scoped_draft_sessions s JOIN scoped_instructors i ON i.space=s.space AND i.term=s.term AND i.file=s.instructor_file AND i.id=s.instructor JOIN scoped_context_rooms r ON r.space=s.space AND r.term=s.term AND r.context=s.context AND r.id=s.room LEFT JOIN scoped_session_components l ON l.space=s.space AND l.term=s.term AND l.context=s.context AND l.session=s.id WHERE s.space=? AND s.term=? AND s.offering=? AND s.cancelled=0 ORDER BY s.day,s.start_minute,s.id LIMIT 3001").bind(&input.space).bind(&input.term).bind(&id).select().await?;
   total_sessions+=rows.len();laravel::abort_unless(total_sessions<=3000,422)?;
   let mut sessions=Vec::new();
   for s in rows{
    let component:Option<String>=s.try_get("component")?;
    let links=if let Some(component)=&component{
     components.iter().find(|c|c["id"]==component.as_str()).expect("component FK")["participants"].as_array().expect("links").iter().filter(|l|education||l["file"]==input.file).map(|l|json!({"file":l["file"],"course":l["course"]})).collect::<Vec<_>>()
    }else{
     public_parts.iter().map(|l|json!({"file":l["file"],"course":l["course"]})).collect()
    };
    if links.is_empty(){continue}
    let sid:String=s.try_get("id")?;let context:String=s.try_get("context")?;
    let timing=policy::evidence(tx,&input.space,&input.term,&context,&sid).await?;
    let mut session=json!({"id":sid,"day":s.try_get::<i64>("day")?,"startMinute":s.try_get::<i64>("start_minute")?,"endMinute":s.try_get::<i64>("end_minute")?,"instructor":s.try_get::<String>("instructor")?,"room":s.try_get::<String>("room")?,"component":component,"courses":links,"coverageUnknown":component.is_none(),"teachingSegments":timing["template"]["segments"],"teachingMinutes":timing["teachingMinutes"]});
    if education{session["details"]=domain::report_meta::projected(tx,&input.space,&input.term,&input.file,"session",&sid,json!({"sessionRevision":s.try_get::<i64>("revision")?,"offeringRevision":o["revision"],"instructor":s.try_get::<String>("instructor_id")?,"instructorFile":s.try_get::<String>("instructor_file")?})).await?;}
    sessions.push(session);
   }
   let mut group=json!({"id":id,"participants":public_parts,"sessions":sessions});
   group["groupNumber"]=details["groupNumber"].clone();
   if education{
    group["details"]=details;
    group["physicalCapacity"]=o["capacity"]["physicalCapacity"].clone();
    group["responsibleDepartment"]=o["review"]["responsibleDepartment"].clone();
    group["components"]=json!(components.iter().map(|c|json!({"id":c["id"],"theory100":c["theory100"],"practical100":c["practical100"],"participants":c["participants"],"activeDraftSessions":c["activeDraftSessions"]})).collect::<Vec<_>>());
   }
   offerings.push(group);
  }
  let mut demand=Vec::new();
  if education{
   let rows=tx.query("SELECT c.id,c.name,c.theory100,c.practical100,d.requested,d.requested_students,coalesce(d.demand_mode,\'groups\') AS demand_mode,(SELECT coalesce(sum(p.seats),0) FROM scoped_participations p JOIN scoped_offerings o ON o.space=p.space AND o.term=p.term AND o.id=p.offering AND o.cancelled=0 WHERE p.space=c.space AND p.term=c.term AND p.file=c.file AND p.course=c.id) AS known_seats,(SELECT count(*) FROM scoped_participations p JOIN scoped_offerings o ON o.space=p.space AND o.term=p.term AND o.id=p.offering AND o.cancelled=0 WHERE p.space=c.space AND p.term=c.term AND p.file=c.file AND p.course=c.id AND p.seats IS NULL) AS unknown_seat_groups FROM scoped_courses c LEFT JOIN scoped_course_demand d ON d.space=c.space AND d.term=c.term AND d.file=c.file AND d.course=c.id WHERE c.space=? AND c.term=? AND c.file=? ORDER BY c.id LIMIT 3001").bind(&input.space).bind(&input.term).bind(&input.file).select().await?;
   laravel::abort_unless(rows.len()<=3000,422)?;
   for row in rows{let id:String=row.try_get("id")?;let t:i64=row.try_get("theory100")?;let p:i64=row.try_get("practical100")?;let details=domain::report_meta::projected(tx,&input.space,&input.term,&input.file,"pending",&id,json!({"theory100":t,"practical100":p})).await?;demand.push(json!({"course":id,"name":row.try_get::<String>("name")?,"theory100":t,"practical100":p,"requested":row.try_get::<Option<i64>>("requested")?,"requestedStudents":row.try_get::<Option<i64>>("requested_students")?,"mode":row.try_get::<String>("demand_mode")?,"knownSeats":row.try_get::<i64>("known_seats")?,"unknownSeatGroups":row.try_get::<i64>("unknown_seat_groups")?,"details":details}));}
  }
  let safe_header=if education{header}else{json!({"major":header["major"],"degree":header["degree"],"track":header["track"]})};
  let external=domain::external::projection(tx,&input.space,&input.term,&input.file,education).await?;
  let semester=semesters::read(tx,&input.term).await?;
  let original_name:String=term.try_get("name")?;
  let label=semester["label"].as_str().unwrap_or(&original_name);
  let mut v=json!({"externalDeliveries":external,"header":safe_header,"schema":"scoped-report-v1","audience":input.audience,"space":input.space,"term":input.term,"termLabel":label,"file":input.file,"fileLabel":file["name"],"revision":rev,"termRevision":tr,"fileRevision":fr,"archived":term.try_get::<i64>("archived")?==1||file["archived"]==true,"publicationAllowed":false,"offerings":offerings,"demand":demand});
  if !semester.is_null(){v["termSemester"]=semester;}
  laravel::abort_unless(serde_json::to_vec(&v)?.len()<=4*1024*1024,422)?;
  Ok(v)
}
#[cfg(test)]
#[tokio::test]
async fn scoped_export_snapshot_and_existing_generators()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=post!(&root,"/scoped/v1/invite",json!({"space":b,"expectedRevision":1,"role":"manager","name":"Other"}));invite.assert_ok();let invite=invite.json();let other=auth::fixture_accept_login(&app,&invite).await;
 let mut rev=1;
 let mut files=Vec::new();
 for name in ["Program A","Program B"]{
  let res=post!(&root,"/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":name}));res.assert_ok();rev+=1;files.push(res.json()["file"]["id"].as_str().unwrap().to_owned());
 }
 let (f1,f2)=(&files[0],&files[1]);let mut fr1=1;let mut fr2=1;
 let stamp=|file:&str,r:i64,fr:i64|json!({"space":a,"term":t,"file":file,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":fr});
 let mut courses=Vec::new();
 for (file,name,credits) in [(f1,"=Main <course>",100),(f2,"Equivalent course",150)]{
  let res=post!(&root,"/scoped/v1/catalog/course/create",json!({"stamp":stamp(file,rev,1),"code":"001","name":name,"theory100":credits,"practical100":0}));res.assert_ok();rev+=1;courses.push(res.json()["course"]["id"].as_str().unwrap().to_owned());
 }fr1+=1;fr2+=1;
 let (ca,cb)=(&courses[0],&courses[1]);
 let ins=post!(&root,"/scoped/v1/catalog/instructor/create",json!({"stamp":stamp(f1,rev,fr1),"name":"Synthetic teacher","appointment":"faculty","department":null,"external":false,"max100":null}));ins.assert_ok();rev+=1;fr1+=1;let instructor=ins.json()["instructor"]["id"].as_str().unwrap().to_owned();
 post!(&root,"/scoped/v1/demand/save",json!({"stamp":stamp(f1,rev,fr1),"course":ca,"expectedDemandRevision":0,"requested":2})).assert_ok();rev+=1;fr1+=1;
 let o=post!(&root,"/scoped/v1/offering/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"capacity":30,"participants":[{"file":f1,"course":ca,"expectedFileRevision":fr1,"kind":"main","seats":0,"coverage":"common","approvalRef":"PRIVATE_APPROVAL","approver":"PRIVATE_APPROVER","programLabel":"Program A","cohortLabel":"Entry A"},{"file":f2,"course":cb,"expectedFileRevision":fr2,"kind":"equivalent","seats":null,"coverage":"pending","approvalRef":null,"approver":null,"programLabel":"Program B","cohortLabel":"Entry B"}]}));o.assert_ok();rev+=1;fr1+=1;fr2+=1;let oid=o.json()["offering"]["id"].as_str().unwrap().to_owned();
 let pins=|x:i64,y:i64|json!([{"file":f1,"expectedFileRevision":x},{"file":f2,"expectedFileRevision":y}]);
 let c=post!(&root,"/scoped/v1/offering/components",json!({"space":a,"term":t,"offering":oid,"expectedRevision":rev,"expectedTermRevision":1,"expectedOfferingRevision":1,"files":pins(fr1,fr2),"components":[{"theory100":100,"practical100":0,"participants":[{"file":f1,"course":ca},{"file":f2,"course":cb}],"evidenceRef":"PRIVATE_EVIDENCE"},{"theory100":50,"practical100":0,"participants":[{"file":f2,"course":cb}],"evidenceRef":null}]}));c.assert_ok();rev+=1;fr1+=1;fr2+=1;
 let c=c.json();let cs=c["offering"]["components"].as_array().unwrap();let shared=cs.iter().find(|c|c["theory100"]==100).unwrap()["id"].as_str().unwrap();let extra=cs.iter().find(|c|c["theory100"]==50).unwrap()["id"].as_str().unwrap();
 let ctx=post!(&root,"/scoped/v1/teaching/context/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":"Context","files":pins(fr1,fr2),"rooms":[{"name":"Room A","capacity":30}]}));ctx.assert_ok();rev+=1;fr1+=1;fr2+=1;let ctx=ctx.json();let cid=ctx["context"]["id"].as_str().unwrap();let room=ctx["context"]["rooms"][0]["id"].as_str().unwrap();
 let mut cancelled=String::new();let mut session_ids=Vec::new();
 for (component,start,end) in [(shared,480,600),(extra,600,720),(shared,720,840)]{
  let res=post!(&root,"/scoped/v1/teaching/session/create",json!({"space":a,"term":t,"context":cid,"expectedRevision":rev,"expectedTermRevision":1,"files":pins(fr1,fr2),"offering":oid,"component":component,"instructorFile":f1,"instructor":instructor,"room":room,"day":0,"startMinute":start,"endMinute":end}));res.assert_ok();rev+=1;fr1+=1;fr2+=1;cancelled=res.json()["session"]["id"].as_str().unwrap().to_owned();session_ids.push(cancelled.clone());
 }
 post!(&root,"/scoped/v1/teaching/session/change",json!({"space":a,"term":t,"context":cid,"id":cancelled,"expectedRevision":rev,"expectedTermRevision":1,"expectedSessionRevision":1,"files":pins(fr1,fr2),"operation":"cancel"})).assert_ok();rev+=1;fr1+=1;fr2+=1;
 let meta=|kind:&str,entity:Value,fields:Value,rev:i64,fr:i64,rr:i64|json!({"stamp":stamp(f1,rev,fr),"kind":kind,"entity":entity,"fields":fields,"expectedRecordRevision":rr});
 let header=json!({"major":"Engineering","degree":"Bachelor","track":"Systems","programCode":"0017","headName":"Synthetic Head","registrationCodeSeries":"00X-۰۱","registrationInstruction":"Synthetic series instruction"});
 post!(&other,"/scoped/v1/report/details/save",meta("header",Value::Null,header.clone(),rev,fr1,0)).assert_status(404);
 post!(&root,"/scoped/v1/report/details/save",meta("header",Value::Null,header.clone(),rev,fr1,0)).assert_ok();rev+=1;fr1+=1;
 post!(&root,"/scoped/v1/report/details/save",meta("header",Value::Null,header.clone(),rev,fr1,0)).assert_status(409);
 let mut invalid=header.clone();invalid["registrationCodeSeries"]=json!(1234);
 post!(&root,"/scoped/v1/report/details/save",meta("header",Value::Null,invalid,rev,fr1,1)).assert_status(422);
 let mut legacy=header.clone();legacy.as_object_mut().unwrap().remove("registrationCodeSeries");legacy.as_object_mut().unwrap().remove("registrationInstruction");legacy["headName"]=json!("Synthetic Head Revised");
 let legacy_save=post!(&root,"/scoped/v1/report/details/save",meta("header",Value::Null,legacy,rev,fr1,1));legacy_save.assert_ok();assert_eq!(legacy_save.json()["record"]["fields"]["registrationCodeSeries"],"00X-۰۱");rev+=1;fr1+=1;
 let group=json!({"notes":"Synthetic administrative note","examDate":"1405/10/20","examTime":"09:30","groupNumber":"007","registrationCodeSeries":"00Y","registrationInstruction":null,"equivalents":[{"file":f2,"course":cb,"type":"Theory","programCode":"0009"}]});
 for invalid in [json!({"utf16":[55296]}),json!({"utf16":[65536]}),json!({"utf16":[10]}),json!({"utf16":[65],"extra":true}),json!({"utf16":vec![65;251]})]{
  let mut bad=group.clone();bad["registrationInstruction"]=invalid;
  post!(&root,"/scoped/v1/report/details/save",meta("offering",json!(oid),bad,rev,fr1,0)).assert_status(422);
 }
 let mut bad=group.clone();bad["examTime"]=json!("25:00");post!(&root,"/scoped/v1/report/details/save",meta("offering",json!(oid),bad,rev,fr1,0)).assert_status(422);
 let mut bad=group.clone();bad["equivalents"][0]["course"]=json!(ca);post!(&root,"/scoped/v1/report/details/save",meta("offering",json!(oid),bad,rev,fr1,0)).assert_status(404);
 let mut wire=group.clone();
 wire["registrationCodeSeries"]=json!({"utf16":[48,48,89]});
 wire["registrationInstruction"]=json!({"utf16":[]});
 let saved=post!(&root,"/scoped/v1/report/details/save",meta("offering",json!(oid),wire,rev,fr1,0));
 saved.assert_ok();assert_eq!(saved.json()["record"]["fields"]["registrationInstruction"],"");rev+=1;fr1+=1;
 let names=json!({"givenName":"Synthetic Given","familyName":"Synthetic Family"});
 post!(&root,"/scoped/v1/report/details/save",meta("session",json!(session_ids[0]),names.clone(),rev,fr1,0)).assert_ok();rev+=1;fr1+=1;
 post!(&root,"/scoped/v1/report/details/save",meta("session",json!(session_ids[1]),names.clone(),rev,fr1,0)).assert_ok();rev+=1;fr1+=1;
 // A changed session pin suppresses old annotation, retaining its original record for review.
 post!(&root,"/scoped/v1/teaching/session/change",json!({"space":a,"term":t,"context":cid,"id":session_ids[1],"expectedRevision":rev,"expectedTermRevision":1,"expectedSessionRevision":1,"files":pins(fr1,fr2),"operation":"lock"})).assert_ok();rev+=1;fr1+=1;fr2+=1;
 let stale=post!(&root,"/scoped/v1/report/details/read",json!({"stamp":stamp(f1,rev,fr1),"kind":"session","entity":session_ids[1]}));stale.assert_ok();assert_eq!(stale.json()["current"],false);assert_eq!(stale.json()["record"]["fields"],names);
 post!(&root,"/scoped/v1/report/details/save",meta("pending",json!(ca),json!({"notes":"Pending synthetic note","capacity":0}),rev,fr1,0)).assert_ok();rev+=1;fr1+=1;
 let req=|file:&str,fr:i64,tr:i64,audience:&str|json!({"space":a,"term":t,"file":file,"expectedRevision":rev,"expectedTermRevision":tr,"expectedFileRevision":fr,"audience":audience});
 post!(&other,"/scoped/v1/report/snapshot",req(f1,fr1,1,"student")).assert_status(404);
 post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1-1,1,"student")).assert_status(409);
 post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,1,"invalid")).assert_status(422);
 let e=post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,1,"education"));e.assert_ok();let e=e.json();
 let s=post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,1,"student"));s.assert_ok();let s=s.json();
 let s2=post!(&root,"/scoped/v1/report/snapshot",req(f2,fr2,1,"student"));s2.assert_ok();let s2=s2.json();
 assert_eq!(e["offerings"][0]["sessions"].as_array().unwrap().len(),2);
 assert_eq!(s["offerings"][0]["sessions"].as_array().unwrap().len(),1);
 assert_eq!(s2["offerings"][0]["sessions"].as_array().unwrap().len(),2);
 assert_eq!(e["offerings"][0]["physicalCapacity"],30);
 assert!(s["offerings"][0].get("physicalCapacity").is_none());
 assert!(s["offerings"][0]["participants"][0].get("seats").is_none());
 for v in [&e,&s,&s2]{let text=serde_json::to_string(v)?;assert!(!text.contains("PRIVATE_")&&!text.contains(&cancelled));}
 assert!(!serde_json::to_string(&s)?.contains("Equivalent course"));
 assert_eq!(e["header"]["registrationCodeSeries"],"00X-۰۱");assert_eq!(e["offerings"][0]["details"]["registrationCodeSeries"],"00Y");assert!(s["header"].get("registrationCodeSeries").is_none());assert!(!serde_json::to_string(&s)?.contains("Synthetic series instruction"));assert_eq!(e["header"]["programCode"],"0017");assert_eq!(e["offerings"][0]["sessions"][0]["details"]["familyName"],"Synthetic Family");assert!(e["offerings"][0]["sessions"][1]["details"].is_null());assert_eq!(e["demand"][0]["details"]["capacity"],0);assert_eq!(s["offerings"][0]["groupNumber"],"007");assert!(s["header"].get("headName").is_none());assert!(s["offerings"][0].get("details").is_none());assert!(s["offerings"][0]["sessions"][0].get("details").is_none());assert!(!serde_json::to_string(&s)?.contains("Synthetic administrative note"));
 post!(&root,"/scoped/v1/term/archive",json!({"term":t,"expectedRevision":1})).assert_ok();
 let archived=post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,2,"student"));archived.assert_ok();assert_eq!(archived.json()["archived"],true);
 let mut archive_write=meta("header",Value::Null,header,rev,fr1,1);archive_write["stamp"]["expectedTermRevision"]=json!(2);post!(&root,"/scoped/v1/report/details/save",archive_write).assert_status(403);
 // CI supplies the exact Node version; never pass operational data to this synthetic test.
 if std::env::var("VAHEDCHI_TEST_EXPORT_BRIDGE").as_deref()==Ok("1"){
  use std::io::Write;
  let script=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/scoped-export-bridge.test.js");
  let mut child=std::process::Command::new("node").arg(script).arg("--http-snapshot").stdin(std::process::Stdio::piped()).spawn()?;
  child.stdin.take().expect("pipe").write_all(&serde_json::to_vec(&json!({"education":e,"student":s,"student2":s2}))?)?;
  assert!(child.wait()?.success(),"existing export generators rejected the actual HTTP projection");
  if std::env::var("VAHEDCHI_TEST_REPORT_RENDER").as_deref()==Ok("1"){
   let script=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/scoped-report-render.cjs");
   let mut child=std::process::Command::new("node").arg(script).stdin(std::process::Stdio::piped()).spawn()?;
   child.stdin.take().expect("pipe").write_all(&serde_json::to_vec(&json!({"education":e,"student":s,"student2":s2}))?)?;
   assert!(child.wait()?.success(),"actual report PNG/workbook rendering failed");
  }
 }
 db.close().await;Ok(())
}
