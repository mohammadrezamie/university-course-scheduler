// Authenticated, revision-pinned export projection. Test-only, no public student endpoint.
use super::*;
pub(super) mod details;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ExportRequest{space:String,term:String,file:String,expected_revision:i64,expected_term_revision:i64,expected_file_revision:i64,audience:String}
pub(super) async fn snapshot(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ExportRequest=request.parse()?;
 laravel::abort_unless(matches!(input.audience.as_str(),"education"|"student"),422)?;
 let education=input.audience=="education";let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;
  let file=file_value(tx,&input.space,&input.term,&input.file).await?;
  let term=tx.query("SELECT name,revision,archived FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?.expect("file term");
  let tr:i64=term.try_get("revision")?;let fr=file["revision"].as_i64().expect("file revision");
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision&&fr==input.expected_file_revision,409)?;
  let rows=tx.query("SELECT o.id FROM scoped_offerings o WHERE o.space=? AND o.term=? AND o.cancelled=0 AND EXISTS(SELECT 1 FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id AND p.file=?) ORDER BY o.id LIMIT 1001").bind(&input.space).bind(&input.term).bind(&input.file).select().await?;
  laravel::abort_unless(rows.len()<=1000,422)?;
  let mut offerings=Vec::new();let mut total_sessions=0usize;let mut total_parts=0usize;
  for row in rows{
   let id:String=row.try_get("id")?;
   // Never forward the full offering response: its private evidence/approver fields are excluded.
   let o=offerings::value(tx,&input.space,&input.term,&id).await?;
   let (detail_revision,detail)=if education{details::detail(tx,&input.space,&input.term,&id).await?}else{(0,Value::Null)};
   let parts=o["participants"].as_array().expect("parts");
   let components=o["components"].as_array().expect("components");
   let mut public_parts=Vec::new();
   for part in parts{
    if !education&&part["file"]!=input.file{continue}
    let mut v=json!({"file":part["file"],"course":part["course"],"name":part["name"],"theory100":part["theory100"],"practical100":part["practical100"],"cohortLabel":part["cohortLabel"]});
    if education{
     v["kind"]=part["kind"].clone();v["seats"]=part["seats"].clone();v["code"]=part["code"].clone();v["programLabel"]=part["programLabel"].clone();
     if part["kind"]=="main"{v["officialTitle"]=detail["officialTitle"].clone();}
     else if let Some(e)=detail["equivalents"].as_array().and_then(|a|a.iter().find(|e|e["file"]==part["file"]&&e["course"]==part["course"])){
      for key in ["officialTitle","equivalentType","programCode"]{v[key]=e[key].clone();}
     }
    }
    public_parts.push(v);
   }
   total_parts+=public_parts.len();laravel::abort_unless(total_parts<=3000,422)?;
   let rows=tx.query("SELECT s.id,s.day,s.start_minute,s.end_minute,i.name AS instructor,r.name AS room,l.component FROM scoped_draft_sessions s JOIN scoped_instructors i ON i.space=s.space AND i.term=s.term AND i.file=s.instructor_file AND i.id=s.instructor JOIN scoped_context_rooms r ON r.space=s.space AND r.term=s.term AND r.context=s.context AND r.id=s.room LEFT JOIN scoped_session_components l ON l.space=s.space AND l.term=s.term AND l.context=s.context AND l.session=s.id WHERE s.space=? AND s.term=? AND s.offering=? AND s.cancelled=0 ORDER BY s.day,s.start_minute,s.id LIMIT 3001").bind(&input.space).bind(&input.term).bind(&id).select().await?;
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
    let mut session=json!({"id":s.try_get::<String>("id")?,"day":s.try_get::<i64>("day")?,"startMinute":s.try_get::<i64>("start_minute")?,"endMinute":s.try_get::<i64>("end_minute")?,"instructor":s.try_get::<String>("instructor")?,"room":s.try_get::<String>("room")?,"component":component,"courses":links,"coverageUnknown":component.is_none()});
    if education{if let Some(n)=detail["names"].as_array().and_then(|a|a.iter().find(|n|n["session"]==session["id"])){session["givenName"]=n["givenName"].clone();session["familyName"]=n["familyName"].clone();}}
    sessions.push(session);
   }
   let mut group=json!({"id":id,"participants":public_parts,"sessions":sessions});
   if education{
    group["education"]=json!({"revision":detail_revision,"notes":detail["notes"],"examDate":detail["examDate"],"examTime":detail["examTime"],"physicalCapacity":o["capacity"]["physicalCapacity"]});
    group["components"]=json!(components.iter().map(|c|json!({"id":c["id"],"theory100":c["theory100"],"practical100":c["practical100"],"participants":c["participants"],"activeDraftSessions":c["activeDraftSessions"]})).collect::<Vec<_>>());
   }
   offerings.push(group);
  }
  let mut demand=Vec::new();
  if education{
   let rows=tx.query("SELECT c.id,c.name,c.theory100,c.practical100,d.requested FROM scoped_courses c LEFT JOIN scoped_course_demand d ON d.space=c.space AND d.term=c.term AND d.file=c.file AND d.course=c.id WHERE c.space=? AND c.term=? AND c.file=? ORDER BY c.id LIMIT 3001").bind(&input.space).bind(&input.term).bind(&input.file).select().await?;
   laravel::abort_unless(rows.len()<=3000,422)?;
   for row in rows{let course:String=row.try_get("id")?;let theory:i64=row.try_get("theory100")?;let practical:i64=row.try_get("practical100")?;
    let pending=details::pending(tx,&input.space,&input.term,&input.file,&course,theory,practical).await?;
    demand.push(json!({"course":course,"name":row.try_get::<String>("name")?,"theory100":theory,"practical100":practical,"requested":row.try_get::<Option<i64>>("requested")?,"pendingEducation":pending}));}
  }
  let mut v=json!({"schema":"scoped-report-v1","audience":input.audience,"space":input.space,"term":input.term,"termLabel":term.try_get::<String>("name")?,"file":input.file,"fileLabel":file["name"],"revision":rev,"termRevision":tr,"fileRevision":fr,"archived":term.try_get::<i64>("archived")?==1||file["archived"]==true,"publicationAllowed":false,"offerings":offerings,"demand":demand});
  if education{v["educationHeader"]=details::header(tx,&input.space,&input.term,&input.file).await?;}
  laravel::abort_unless(serde_json::to_vec(&v)?.len()<=4*1024*1024,422)?;
  Ok(v)
 }).await?;Ok(reply(value))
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
 let invite=post!(&root,"/scoped/v1/invite",json!({"space":b,"expectedRevision":1,"role":"manager","name":"Other"}));invite.assert_ok();let invite=invite.json();let other=accounts::login_token(&app,invite["username"].as_str().unwrap(),invite["secret"].as_str().unwrap()).await;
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
 let mut cancelled=String::new();let mut active_sessions=Vec::new();
 for (component,start,end) in [(shared,480,600),(extra,600,720),(shared,720,840)]{
  let res=post!(&root,"/scoped/v1/teaching/session/create",json!({"space":a,"term":t,"context":cid,"expectedRevision":rev,"expectedTermRevision":1,"files":pins(fr1,fr2),"offering":oid,"component":component,"instructorFile":f1,"instructor":instructor,"room":room,"day":0,"startMinute":start,"endMinute":end}));res.assert_ok();rev+=1;fr1+=1;fr2+=1;cancelled=res.json()["session"]["id"].as_str().unwrap().to_owned();active_sessions.push(cancelled.clone());
 }
 post!(&root,"/scoped/v1/teaching/session/change",json!({"space":a,"term":t,"context":cid,"id":cancelled,"expectedRevision":rev,"expectedTermRevision":1,"expectedSessionRevision":1,"files":pins(fr1,fr2),"operation":"cancel"})).assert_ok();rev+=1;fr1+=1;fr2+=1;
 let header=|r:i64,f:i64,rr:i64|json!({"stamp":stamp(f1,r,f),"expectedRecordRevision":rr,"major":"Synthetic major","degree":"Bachelor","track":"","programCode":"001-A","headName":"Synthetic head"});
 post!(&other,"/scoped/v1/report/header/save",header(rev,fr1,0)).assert_status(404);
 post!(&root,"/scoped/v1/report/header/save",header(rev,fr1,0)).assert_ok();rev+=1;fr1+=1;
 post!(&root,"/scoped/v1/report/header/save",header(rev,fr1,0)).assert_status(409);
 let pending=json!({"stamp":stamp(f1,rev,fr1),"course":ca,"expectedRecordRevision":0,"notes":"ADMIN_ONLY_PENDING","proposedCapacity":0});
 post!(&root,"/scoped/v1/report/pending/save",pending).assert_ok();rev+=1;fr1+=1;
 let mut detail=json!({"space":a,"term":t,"offering":oid,"expectedRevision":rev,"expectedTermRevision":1,"expectedOfferingRevision":c["offering"]["revision"],"expectedRecordRevision":0,"files":pins(fr1,fr2),"officialTitle":"=Main <course>","notes":"ADMIN_ONLY_NOTE","examDate":"1405/01/01","examTime":"09:30","equivalents":[{"file":f2,"course":cb,"officialTitle":"Equivalent official","equivalentType":"Theory","programCode":"002-B"}],"names":[{"session":active_sessions[0],"givenName":"Synthetic given","familyName":"Synthetic family"},{"session":active_sessions[1],"givenName":"Second given","familyName":"Second family"}]});
 let mut invalid=detail.clone();invalid["examTime"]=json!("25:00");post!(&root,"/scoped/v1/report/detail/save",invalid).assert_status(422);
 let mut invalid=detail.clone();invalid["files"]=json!([{"file":f1,"expectedFileRevision":fr1}]);post!(&root,"/scoped/v1/report/detail/save",invalid).assert_status(422);
 let mut invalid=detail.clone();invalid["names"][0]["session"]=json!(cancelled);post!(&root,"/scoped/v1/report/detail/save",invalid).assert_status(422);
 db.query("CREATE TRIGGER reject_education_audit BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,\'synthetic rollback\'); END").statement().await?;
 post!(&root,"/scoped/v1/report/detail/save",detail.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_education_audit").statement().await?;
 post!(&root,"/scoped/v1/report/detail/save",detail.clone()).assert_ok();rev+=1;fr1+=1;fr2+=1;
 detail["expectedRevision"]=json!(rev);detail["files"]=pins(fr1,fr2);post!(&root,"/scoped/v1/report/detail/save",detail).assert_status(409);
 let req=|file:&str,fr:i64,tr:i64,audience:&str|json!({"space":a,"term":t,"file":file,"expectedRevision":rev,"expectedTermRevision":tr,"expectedFileRevision":fr,"audience":audience});
 post!(&other,"/scoped/v1/report/snapshot",req(f1,fr1,1,"student")).assert_status(404);
 post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1-1,1,"student")).assert_status(409);
 post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,1,"invalid")).assert_status(422);
 let e=post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,1,"education"));e.assert_ok();let e=e.json();
 let s=post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,1,"student"));s.assert_ok();let s=s.json();
 let s2=post!(&root,"/scoped/v1/report/snapshot",req(f2,fr2,1,"student"));s2.assert_ok();let s2=s2.json();
 assert_eq!(e["educationHeader"]["body"]["programCode"],"001-A");assert_eq!(e["offerings"][0]["education"]["revision"],1);assert_eq!(e["offerings"][0]["education"]["physicalCapacity"],30);assert_eq!(e["offerings"][0]["sessions"][0]["familyName"],"Synthetic family");assert_eq!(e["demand"][0]["pendingEducation"]["body"]["proposedCapacity"],0);
 assert!(s.get("educationHeader").is_none());assert!(s["offerings"][0].get("education").is_none());assert!(s["offerings"][0]["sessions"][0].get("familyName").is_none());
 assert_eq!(e["offerings"][0]["sessions"].as_array().unwrap().len(),2);
 assert_eq!(s["offerings"][0]["sessions"].as_array().unwrap().len(),1);
 assert_eq!(s2["offerings"][0]["sessions"].as_array().unwrap().len(),2);
 assert!(s["offerings"][0]["participants"][0].get("seats").is_none());
 for v in [&e,&s,&s2]{let text=serde_json::to_string(v)?;assert!(!text.contains("PRIVATE_")&&!text.contains(&cancelled));}
 assert!(!serde_json::to_string(&s)?.contains("Equivalent course"));
 post!(&root,"/scoped/v1/term/archive",json!({"term":t,"expectedRevision":1})).assert_ok();
 let archived=post!(&root,"/scoped/v1/report/snapshot",req(f1,fr1,2,"student"));archived.assert_ok();assert_eq!(archived.json()["archived"],true);
 let mut archived_header=header(rev,fr1,1);archived_header["stamp"]["expectedTermRevision"]=json!(2);post!(&root,"/scoped/v1/report/header/save",archived_header).assert_status(403);
 // CI supplies the exact Node version; never pass operational data to this synthetic test.
 if std::env::var("VAHEDCHI_TEST_EXPORT_BRIDGE").as_deref()==Ok("1"){
  use std::io::Write;
  let script=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tests/scoped-export-bridge.test.js");
  let mut child=std::process::Command::new("node").arg(script).arg("--http-snapshot").stdin(std::process::Stdio::piped()).spawn()?;
  child.stdin.take().expect("pipe").write_all(&serde_json::to_vec(&json!({"education":e,"student":s,"student2":s2}))?)?;
  assert!(child.wait()?.success(),"existing export generators rejected the actual HTTP projection");
 }
 db.close().await;Ok(())
}
