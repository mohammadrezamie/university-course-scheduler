// Exact per-participant component coverage; recorded references never imply institutional approval.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::FileRevision;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Link{file:String,course:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ComponentInput{theory100:i64,practical100:i64,participants:Vec<Link>,evidence_ref:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Configure{space:String,term:String,offering:String,expected_revision:i64,expected_term_revision:i64,expected_offering_revision:i64,files:Vec<FileRevision>,components:Vec<ComponentInput>}
pub(super) async fn configure(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Configure=request.parse()?;
 laravel::abort_unless((1..=50).contains(&input.components.len()),422)?;
 let mut link_count=0_usize;
 for component in &input.components{
  laravel::abort_unless((0..=1_000_000).contains(&component.theory100)&&(0..=1_000_000).contains(&component.practical100)&&component.theory100+component.practical100>0&&!component.participants.is_empty(),422)?;
  link_count=link_count.checked_add(component.participants.len()).unwrap_or(usize::MAX);
  if let Some(reference)=&component.evidence_ref{label(reference)?;}
 }
 laravel::abort_unless(link_count<=200,422)?;
 let files=teaching::revisions(&input.files)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  let before=offerings::value(tx,&input.space,&input.term,&input.offering).await?;
  laravel::abort_unless(before["state"]=="draft",403)?;
  let offering_revision=before["revision"].as_i64().expect("offering revision");
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision&&offering_revision==input.expected_offering_revision&&offering_revision<MAX_REV,409)?;
  laravel::abort_unless(tx.query("SELECT id FROM scoped_offering_components WHERE space=? AND term=? AND offering=? LIMIT 1").bind(&input.space).bind(&input.term).bind(&input.offering).select_one().await?.is_none(),409)?;
  let rows=tx.query("SELECT p.file,p.course,c.theory100,c.practical100 FROM scoped_participations p JOIN scoped_courses c ON c.space=p.space AND c.term=p.term AND c.file=p.file AND c.id=p.course WHERE p.space=? AND p.term=? AND p.offering=? ORDER BY p.file,p.course").bind(&input.space).bind(&input.term).bind(&input.offering).select().await?;
  laravel::abort_unless(!rows.is_empty(),409)?;
  let mut expected=BTreeMap::new();let mut required_files=BTreeSet::new();
  for row in rows{
   let file:String=row.try_get("file")?;let course:String=row.try_get("course")?;
   let theory:i64=row.try_get("theory100")?;let practical:i64=row.try_get("practical100")?;
   required_files.insert(file.clone());
   laravel::abort_unless(expected.insert((file,course),(theory,practical)).is_none(),409)?;
  }
  laravel::abort_unless(files.keys().eq(required_files.iter()),422)?;
  let (before_files,after_files)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  let mut allocated:BTreeMap<(String,String),(i64,i64)>=BTreeMap::new();
  for component in &input.components{
   let mut seen=BTreeSet::new();
   for link in &component.participants{
    let key=(link.file.clone(),link.course.clone());
    laravel::abort_unless(expected.contains_key(&key),404)?;
    laravel::abort_unless(seen.insert(key.clone()),422)?;
    let total=allocated.entry(key).or_insert((0,0));
    let theory=total.0.checked_add(component.theory100);let practical=total.1.checked_add(component.practical100);
    laravel::abort_unless(theory.is_some_and(|v|v<=1_000_000)&&practical.is_some_and(|v|v<=1_000_000),422)?;
    total.0=theory.expect("bounded theory");total.1=practical.expect("bounded practical");
   }
  }
  laravel::abort_unless(allocated.len()==expected.len(),422)?;
  for (key,credits) in &expected{laravel::abort_unless(allocated.get(key)==Some(credits),422)?;}
  let mut component_ids=Vec::new();
  for component in &input.components{
   let id=accounts::random();
   tx.query("INSERT INTO scoped_offering_components(space,term,offering,id,theory100,practical100,evidence_ref) VALUES(?,?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.offering).bind(&id).bind(component.theory100).bind(component.practical100).bind(component.evidence_ref.as_deref()).insert().await?;
   let mut seen=BTreeSet::new();
   for link in &component.participants{
    if seen.insert((&link.file,&link.course)){
     tx.query("INSERT INTO scoped_component_participations VALUES(?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.offering).bind(&id).bind(&link.file).bind(&link.course).insert().await?;
    }
   }
   component_ids.push(id);
  }
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;
  teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  let updated=tx.query("UPDATE scoped_offerings SET revision=revision+1 WHERE space=? AND term=? AND id=? AND revision=? AND cancelled=0").bind(&input.space).bind(&input.term).bind(&input.offering).bind(offering_revision).update().await?;
  laravel::abort_unless(updated==1,409)?;
  let after=offerings::value(tx,&input.space,&input.term,&input.offering).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"configureDraftComponents",&input.offering,json!({"files":before_files,"offering":before}),json!({"files":after_files,"offering":after})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after_files,"componentIds":component_ids,"offering":after,"institutionApproved":false,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
#[cfg(test)]
#[tokio::test]
async fn scoped_delivery_components_reconcile_shared_and_fractional_credit_exactly()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let wa=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));wa.assert_ok();let wa=wa.json();let a=wa["id"].as_str().unwrap().to_owned();let mut rev=wa["revision"].as_i64().unwrap();
 let wb=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));wb.assert_ok();let wb=wb.json();let b=wb["id"].as_str().unwrap().to_owned();let rev_b=wb["revision"].as_i64().unwrap();
 let term=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic"}));term.assert_ok();let term=term.json()["id"].as_str().unwrap().to_owned();
 let ia=post!(&root,"/scoped/v1/invite",json!({"space":a,"expectedRevision":rev,"role":"manager","name":"Manager A"}));ia.assert_ok();let ia=ia.json();rev=ia["revision"].as_i64().unwrap();
 let manager=accounts::login_token(&app,ia["username"].as_str().unwrap(),ia["secret"].as_str().unwrap()).await;
 let ib=post!(&root,"/scoped/v1/invite",json!({"space":b,"expectedRevision":rev_b,"role":"manager","name":"Manager B"}));ib.assert_ok();let ib=ib.json();
 let manager_b=accounts::login_token(&app,ib["username"].as_str().unwrap(),ib["secret"].as_str().unwrap()).await;
 let f1=post!(&manager,"/scoped/v1/file/create",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Program A"}));f1.assert_ok();let f1=f1.json();rev=f1["revision"].as_i64().unwrap();let file1=f1["file"]["id"].as_str().unwrap().to_owned();let mut fr1=1;
 let f2=post!(&manager,"/scoped/v1/file/create",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Program B"}));f2.assert_ok();let f2=f2.json();rev=f2["revision"].as_i64().unwrap();let file2=f2["file"]["id"].as_str().unwrap().to_owned();let mut fr2=1;
 let course=|file:&str,fr:i64,code:&str,t:i64,p:i64,revision:i64|json!({"stamp":{"space":a,"term":term,"file":file,"expectedRevision":revision,"expectedTermRevision":1,"expectedFileRevision":fr},"code":code,"name":"Physics","theory100":t,"practical100":p});
 let ca=post!(&manager,"/scoped/v1/catalog/course/create",course(&file1,fr1,"PHY-A",200,100,rev));ca.assert_ok();let ca=ca.json();rev=ca["revision"].as_i64().unwrap();fr1=ca["fileRevision"].as_i64().unwrap();let ca=ca["course"]["id"].as_str().unwrap().to_owned();
 let cb=post!(&manager,"/scoped/v1/catalog/course/create",course(&file2,fr2,"PHY-B",300,100,rev));cb.assert_ok();let cb=cb.json();rev=cb["revision"].as_i64().unwrap();fr2=cb["fileRevision"].as_i64().unwrap();let cb=cb["course"]["id"].as_str().unwrap().to_owned();
 let cc=post!(&manager,"/scoped/v1/catalog/course/create",course(&file2,fr2,"PHY-C",50,50,rev));cc.assert_ok();let cc=cc.json();rev=cc["revision"].as_i64().unwrap();fr2=cc["fileRevision"].as_i64().unwrap();let cc=cc["course"]["id"].as_str().unwrap().to_owned();
 assert_ne!(ca,cb);assert_ne!(cb,cc);
 let offering=post!(&manager,"/scoped/v1/offering/create",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"capacity":30,"participants":[
  {"file":file1,"course":ca,"expectedFileRevision":fr1,"kind":"main","seats":10,"coverage":"pending","approvalRef":null,"approver":null,"programLabel":"Program A","cohortLabel":"Entry A"},
  {"file":file2,"course":cb,"expectedFileRevision":fr2,"kind":"equivalent","seats":10,"coverage":"pending","approvalRef":null,"approver":null,"programLabel":"Program B","cohortLabel":"Entry B"},
  {"file":file2,"course":cc,"expectedFileRevision":fr2,"kind":"equivalent","seats":10,"coverage":"pending","approvalRef":null,"approver":null,"programLabel":"Program C","cohortLabel":"Entry C"}
 ]}));offering.assert_ok();let offering=offering.json();rev=offering["revision"].as_i64().unwrap();fr1+=1;fr2+=1;let oid=offering["offering"]["id"].as_str().unwrap().to_owned();
 let files=json!([{"file":file1,"expectedFileRevision":fr1},{"file":file2,"expectedFileRevision":fr2}]);
 let components=json!([
  {"theory100":200,"practical100":100,"participants":[{"file":file1,"course":ca},{"file":file2,"course":cb}],"evidenceRef":"synthetic-common"},
  {"theory100":100,"practical100":0,"participants":[{"file":file2,"course":cb}],"evidenceRef":"synthetic-additional"},
  {"theory100":50,"practical100":50,"participants":[{"file":file2,"course":cc}],"evidenceRef":"synthetic-half-credit"}
 ]);
 let body=json!({"space":a,"term":term,"offering":oid,"expectedRevision":rev,"expectedTermRevision":1,"expectedOfferingRevision":1,"files":files,"components":components});
 let foreign=post!(&manager_b,"/scoped/v1/offering/components",body.clone());foreign.assert_status(404);
 let mut under=body.clone();under["components"][1]["theory100"]=json!(99);
 post!(&manager,"/scoped/v1/offering/components",under).assert_status(422);
 assert_eq!(db.query("SELECT count(*) FROM scoped_offering_components").scalar::<i64>().await?,Some(0));
 db.query("CREATE TRIGGER reject_component_event BEFORE INSERT ON scope_events WHEN NEW.operation='configureDraftComponents' BEGIN SELECT RAISE(ABORT,'synthetic component audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/offering/components",body.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_component_event").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_offering_components").scalar::<i64>().await?,Some(0));
 assert_eq!(db.query("SELECT revision FROM scope_spaces WHERE id=?").bind(&a).scalar::<i64>().await?,Some(rev));
 assert_eq!(db.query("SELECT revision FROM scoped_offerings WHERE id=?").bind(&oid).scalar::<i64>().await?,Some(1));
 let configured=post!(&manager,"/scoped/v1/offering/components",body.clone());configured.assert_ok();let configured=configured.json();rev=configured["revision"].as_i64().unwrap();
 assert_eq!(configured["offering"]["componentCoverageStatus"],"pending");assert_eq!(configured["offering"]["institutionApproved"],false);
 let rows=configured["offering"]["components"].as_array().unwrap();assert_eq!(rows.len(),3);
 assert_eq!(rows.iter().find(|x|x["theory100"]==200&&x["practical100"]==100).unwrap()["participants"].as_array().unwrap().len(),2);
 assert!(rows.iter().all(|x|x["reviewState"]=="pending"&&x["institutionApproved"]==false));
 let links=db.query("SELECT count(*) FROM scoped_component_participations").scalar::<i64>().await?;assert_eq!(links,Some(4));
 let read=post!(&manager,"/scoped/v1/offering/read",json!({"space":a,"term":term,"id":oid,"expectedRevision":rev,"expectedTermRevision":1}));read.assert_ok();assert_eq!(read.json()["offering"]["components"],configured["offering"]["components"]);
 let duplicate=post!(&manager,"/scoped/v1/offering/components",body.clone());duplicate.assert_status(409);
 let mut stale=body.clone();stale["expectedRevision"]=json!(rev-1);stale["expectedOfferingRevision"]=json!(1);post!(&manager,"/scoped/v1/offering/components",stale).assert_status(409);
 let event=db.query("SELECT operation,actor FROM scope_events WHERE entity=? AND operation='configureDraftComponents'").bind(&oid).select_one().await?.expect("component audit");
 assert_eq!(event.try_get::<String>("operation")?,"configureDraftComponents");assert_eq!(event.try_get::<String>("actor")?,ia["membership"]["actor"].as_str().unwrap());
 fr1+=1;fr2+=1;
 let shared=rows.iter().find(|c|c["theory100"]==200).unwrap()["id"].as_str().unwrap().to_owned();
 let additional=rows.iter().find(|c|c["theory100"]==100).unwrap()["id"].as_str().unwrap().to_owned();
 let half=rows.iter().find(|c|c["theory100"]==50).unwrap()["id"].as_str().unwrap().to_owned();
 let ins=post!(&manager,"/scoped/v1/catalog/instructor/create",json!({"stamp":{"space":a,"term":term,"file":file1,"expectedRevision":rev,"expectedTermRevision":1,"expectedFileRevision":fr1},"name":"Synthetic teacher","appointment":"faculty","department":null,"external":false,"max100":null}));ins.assert_ok();rev+=1;fr1+=1;
 let instructor=ins.json()["instructor"]["id"].as_str().unwrap().to_owned();
 let files=|x:i64,y:i64|json!([{"file":file1,"expectedFileRevision":x},{"file":file2,"expectedFileRevision":y}]);
 let context=post!(&manager,"/scoped/v1/teaching/context/create",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Synthetic context","files":files(fr1,fr2),"rooms":[{"name":"Room","capacity":30}]}));context.assert_ok();rev+=1;fr1+=1;fr2+=1;
 let context=context.json();let cid=context["context"]["id"].as_str().unwrap();let room=context["context"]["rooms"][0]["id"].as_str().unwrap();
 post!(&manager,"/scoped/v1/teaching/rules/create",json!({"space":a,"term":term,"context":cid,"expectedRevision":rev,"expectedTermRevision":1,"files":files(fr1,fr2),"instructorFile":file1,"instructor":instructor,"eligible":[{"file":file1,"course":ca},{"file":file2,"course":cb}],"availability":[{"day":0,"startMinute":480,"endMinute":720}],"maxOccupiedMinutes":240})).assert_ok();rev+=1;fr1+=1;fr2+=1;
 let session=|component:Option<&str>,start:i64,r:i64,x:i64,y:i64|json!({"space":a,"term":term,"context":cid,"expectedRevision":r,"expectedTermRevision":1,"files":files(x,y),"offering":oid,"component":component,"instructorFile":file1,"instructor":instructor,"room":room,"day":0,"startMinute":start,"endMinute":start+60});
 post!(&manager_b,"/scoped/v1/teaching/session/create",session(Some(&shared),480,rev,fr1,fr2)).assert_status(404);
 post!(&manager,"/scoped/v1/teaching/session/create",session(None,480,rev,fr1,fr2)).assert_status(422);
 post!(&manager,"/scoped/v1/teaching/session/create",session(Some("not-component"),480,rev,fr1,fr2)).assert_status(404);
 post!(&manager,"/scoped/v1/teaching/session/create",session(Some(&half),480,rev,fr1,fr2)).assert_status(422);
 db.query("CREATE TRIGGER reject_binding_event BEFORE INSERT ON scope_events WHEN NEW.operation='createDraftSession' BEGIN SELECT RAISE(ABORT,'synthetic binding audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/teaching/session/create",session(Some(&shared),480,rev,fr1,fr2)).assert_status(500);
 db.query("DROP TRIGGER reject_binding_event").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_session_components").scalar::<i64>().await?,Some(0));
 let s=post!(&manager,"/scoped/v1/teaching/session/create",session(Some(&shared),480,rev,fr1,fr2));s.assert_ok();rev+=1;fr1+=1;fr2+=1;
 let s=s.json();assert_eq!(s["session"]["component"],shared);let sid=s["session"]["id"].as_str().unwrap();
 post!(&manager,"/scoped/v1/teaching/session/create",session(Some(&additional),500,rev,fr1,fr2)).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/session/create",session(Some(&additional),540,rev,fr1,fr2)).assert_ok();rev+=1;fr1+=1;fr2+=1;
 let read=post!(&manager,"/scoped/v1/offering/read",json!({"space":a,"term":term,"id":oid,"expectedRevision":rev,"expectedTermRevision":1}));read.assert_ok();let read=read.json();
 assert_eq!(read["offering"]["unscheduledComponents"],1);assert_eq!(read["offering"]["unboundDraftSessions"],0);
 let active=read["offering"]["components"].as_array().unwrap();assert_eq!(active.iter().find(|c|c["id"]==shared).unwrap()["occupiedMinutes"],60);
 let change=post!(&manager,"/scoped/v1/teaching/session/change",json!({"space":a,"term":term,"context":cid,"id":sid,"expectedRevision":rev,"expectedTermRevision":1,"expectedSessionRevision":1,"files":files(fr1,fr2),"operation":"cancel"}));change.assert_ok();rev+=1;
 assert_eq!(change.json()["session"]["component"],shared);
 let read=post!(&manager,"/scoped/v1/offering/read",json!({"space":a,"term":term,"id":oid,"expectedRevision":rev,"expectedTermRevision":1}));read.assert_ok();assert_eq!(read.json()["offering"]["unscheduledComponents"],2);
 assert_eq!(db.query("SELECT count(*) FROM scoped_session_components").scalar::<i64>().await?,Some(2));
 fr1+=1;fr2+=1;
 for (file,course) in [(&file1,&ca),(&file2,&cb),(&file2,&cc)]{
  let fr=if file==&file1{&mut fr1}else{&mut fr2};
  post!(&manager,"/scoped/v1/demand/save",json!({"stamp":{"space":a,"term":term,"file":file,"expectedRevision":rev,"expectedTermRevision":1,"expectedFileRevision":*fr},"course":course,"expectedDemandRevision":0,"requested":2})).assert_ok();rev+=1;*fr+=1;
 }
 let ins=post!(&manager,"/scoped/v1/catalog/instructor/create",json!({"stamp":{"space":a,"term":term,"file":file2,"expectedRevision":rev,"expectedTermRevision":1,"expectedFileRevision":fr2},"name":"Synthetic half-credit teacher","appointment":"faculty","department":null,"external":false,"max100":null}));ins.assert_ok();rev+=1;fr2+=1;
 let half_teacher=ins.json()["instructor"]["id"].as_str().unwrap().to_owned();
 post!(&manager,"/scoped/v1/teaching/rules/create",json!({"space":a,"term":term,"context":cid,"expectedRevision":rev,"expectedTermRevision":1,"files":files(fr1,fr2),"instructorFile":file2,"instructor":half_teacher,"eligible":[{"file":file2,"course":cc}],"availability":[{"day":0,"startMinute":480,"endMinute":900}],"maxOccupiedMinutes":240})).assert_ok();rev+=1;fr1+=1;fr2+=1;
 let plan=|r:i64,x:i64,y:i64,new_groups:i64,slots:Vec<Value>|json!({"space":a,"term":term,"context":cid,"expectedRevision":r,"expectedTermRevision":1,"files":files(x,y),"targets":[{"offering":oid,"newGroups":new_groups}],"slots":slots});
 let slot=|start:i64|json!({"day":0,"startMinute":start,"endMinute":start+60});
 let too_short=plan(rev,fr1,fr2,0,vec![slot(480)]);
 let result=post!(&manager,"/scoped/v1/plan/preview",too_short);result.assert_ok();assert_eq!(result.json()["proposals"],json!([]));
 let existing=plan(rev,fr1,fr2,0,vec![slot(480),slot(720)]);
 post!(&manager_b,"/scoped/v1/plan/preview",existing.clone()).assert_status(404);
 let result=post!(&manager,"/scoped/v1/plan/preview",existing.clone());result.assert_ok();let result=result.json();
 let proposal=&result["proposals"][0];assert_eq!(proposal["rank"][0],1);assert_eq!(proposal["assignments"].as_array().unwrap().len(),2);
 let apply=json!({"plan":existing,"proposal":proposal["proposal"]});
 db.query("CREATE TRIGGER reject_second_bundle BEFORE INSERT ON scope_events WHEN NEW.operation='createDraftSession' AND (SELECT count(*) FROM scoped_session_components)=4 BEGIN SELECT RAISE(ABORT,'synthetic bundle audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/plan/apply",apply.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_second_bundle").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_session_components").scalar::<i64>().await?,Some(2));
 let result=post!(&manager,"/scoped/v1/plan/apply",apply.clone());result.assert_ok();let result=result.json();
 assert_eq!(result["createdOfferings"],json!([]));assert_eq!(result["sessions"].as_array().unwrap().len(),2);rev+=2;fr1+=2;fr2+=2;
 post!(&manager,"/scoped/v1/plan/apply",apply).assert_status(409);
 let read=post!(&manager,"/scoped/v1/offering/read",json!({"space":a,"term":term,"id":oid,"expectedRevision":rev,"expectedTermRevision":1}));read.assert_ok();assert_eq!(read.json()["offering"]["unscheduledComponents"],0);
 let impossible=plan(rev,fr1,fr2,1,vec![slot(600),slot(660)]);
 let result=post!(&manager,"/scoped/v1/plan/preview",impossible);result.assert_ok();assert_eq!(result.json()["proposals"],json!([]));
 let new_plan=plan(rev,fr1,fr2,1,vec![slot(600),slot(660),slot(780)]);
 let result=post!(&manager,"/scoped/v1/plan/preview",new_plan.clone());result.assert_ok();let result=result.json();let proposal=&result["proposals"][0];assert_eq!(proposal["rank"][0],1);assert_eq!(proposal["assignments"].as_array().unwrap().len(),3);
 let result=post!(&manager,"/scoped/v1/plan/apply",json!({"plan":new_plan,"proposal":proposal["proposal"]}));result.assert_ok();let result=result.json();
 assert_eq!(result["createdOfferings"].as_array().unwrap().len(),1);assert_eq!(result["sessions"].as_array().unwrap().len(),3);
 let clone=result["createdOfferings"][0].as_str().unwrap();
 assert!(result["sessions"].as_array().unwrap().iter().all(|s|s["offering"]==clone&&s["component"].is_string()));
 rev+=4;
 let read=post!(&manager,"/scoped/v1/offering/read",json!({"space":a,"term":term,"id":clone,"expectedRevision":rev,"expectedTermRevision":1}));read.assert_ok();let read=read.json();assert_eq!(read["offering"]["unscheduledComponents"],0);
 assert!(read["offering"]["components"].as_array().unwrap().iter().all(|c|c["evidenceReference"].is_null()&&c["activeDraftSessions"]==1));
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(2));
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
 let manager=accounts::login_token(&reopened,ia["username"].as_str().unwrap(),ia["secret"].as_str().unwrap()).await;
 let read=browser(&reopened,"/scoped/v1/offering/read").cookie(SESSION_COOKIE,&manager).json(json!({"space":a,"term":term,"id":oid,"expectedRevision":rev,"expectedTermRevision":1})).await;
 read.assert_ok();assert_eq!(read.json()["offering"]["components"].as_array().unwrap().len(),3);
 assert_eq!(read.json()["offering"]["unscheduledComponents"],0);
 assert_eq!(db.query("SELECT count(*) FROM scoped_session_components").scalar::<i64>().await?,Some(7));
 assert_eq!(db.query("SELECT count(*) FROM scoped_component_participations").scalar::<i64>().await?,Some(8));
 db.close().await;Ok(())
}
