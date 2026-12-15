// Immutable draft offering intake; no teaching, demand, workload or room booking.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Part{file:String,course:String,expected_file_revision:i64,kind:String,seats:Option<i64>,coverage:String,approval_ref:Option<String>,approver:Option<String>,program_label:String,cohort_label:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Create{space:String,term:String,expected_revision:i64,expected_term_revision:i64,capacity:Option<i64>,participants:Vec<Part>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ReadOffering{space:String,term:String,id:String,expected_revision:i64,expected_term_revision:i64}
fn bounded(n:Option<i64>)->bool{n.is_none_or(|v|(0..=1000000).contains(&v))}
fn totals(capacity:Option<i64>,parts:&[Value])->Value{
 let known:i64=parts.iter().filter_map(|p|p["seats"].as_i64()).sum();
 let unknown=parts.iter().filter(|p|p["seats"].is_null()).count();
 json!({"physicalCapacity":capacity,"knownAllocated":known,"unknownAllocations":unknown,"unallocated":if unknown==0{capacity.map(|c|c-known)}else{None}})
}
async fn term(tx:&mut db::Transaction<'_>,id:&str)->laravel::Result<(i64,bool)>{
 let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(id).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
 Ok((row.try_get("revision")?,row.try_get::<i64>("archived")?==1))
}
pub(super) async fn value(tx:&mut db::Transaction<'_>,space:&str,term:&str,id:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT capacity,cancelled,revision FROM scoped_offerings WHERE space=? AND term=? AND id=?").bind(space).bind(term).bind(id).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("offering");let capacity:Option<i64>=row.try_get("capacity")?;let cancelled=row.try_get::<i64>("cancelled")?==1;let revision:i64=row.try_get("revision")?;
 let rows=tx.query("SELECT p.file,p.course,p.kind,p.seats,p.coverage,p.approval_ref,p.approver,p.program_label,p.cohort_label,c.code,c.name,c.theory100,c.practical100 FROM scoped_participations p JOIN scoped_courses c ON c.space=p.space AND c.term=p.term AND c.file=p.file AND c.id=p.course WHERE p.space=? AND p.term=? AND p.offering=? ORDER BY CASE p.kind WHEN 'main' THEN 0 ELSE 1 END,p.file,p.course").bind(space).bind(term).bind(id).select().await?;
 let mut parts=Vec::new();
 for row in rows{
  parts.push(json!({"file":row.try_get::<String>("file")?,"course":row.try_get::<String>("course")?,"kind":row.try_get::<String>("kind")?,"seats":row.try_get::<Option<i64>>("seats")?,"coverage":row.try_get::<String>("coverage")?,"approvalRef":row.try_get::<Option<String>>("approval_ref")?,"approver":row.try_get::<Option<String>>("approver")?,"programLabel":row.try_get::<String>("program_label")?,"cohortLabel":row.try_get::<String>("cohort_label")?,"code":row.try_get::<String>("code")?,"name":row.try_get::<String>("name")?,"theory100":row.try_get::<i64>("theory100")?,"practical100":row.try_get::<i64>("practical100")?}));
 }
 let rows=tx.query("SELECT id,theory100,practical100,evidence_ref FROM scoped_offering_components WHERE space=? AND term=? AND offering=? ORDER BY id").bind(space).bind(term).bind(id).select().await?;
 let mut components=Vec::new();
 for row in rows{
  let component:String=row.try_get("id")?;let theory:i64=row.try_get("theory100")?;let practical:i64=row.try_get("practical100")?;
  let links=tx.query("SELECT file,course FROM scoped_component_participations WHERE space=? AND term=? AND offering=? AND component=? ORDER BY file,course").bind(space).bind(term).bind(id).bind(&component).select().await?;
  let mut linked=Vec::new();for link in links{linked.push(json!({"file":link.try_get::<String>("file")?,"course":link.try_get::<String>("course")?}));}
  let count=tx.query("SELECT count(*) FROM scoped_session_components c JOIN scoped_draft_sessions s ON s.space=c.space AND s.term=c.term AND s.context=c.context AND s.id=c.session WHERE c.space=? AND c.term=? AND c.offering=? AND c.component=? AND s.cancelled=0").bind(space).bind(term).bind(id).bind(&component).scalar::<i64>().await?.unwrap_or(0);
  let minutes=tx.query("SELECT COALESCE(sum(s.end_minute-s.start_minute),0) FROM scoped_session_components c JOIN scoped_draft_sessions s ON s.space=c.space AND s.term=c.term AND s.context=c.context AND s.id=c.session WHERE c.space=? AND c.term=? AND c.offering=? AND c.component=? AND s.cancelled=0").bind(space).bind(term).bind(id).bind(&component).scalar::<i64>().await?.unwrap_or(0);
  components.push(json!({"id":component,"theory100":theory,"practical100":practical,"kind":if theory>0&&practical>0{"mixed"}else if theory>0{"theory"}else{"practical"},"participants":linked,"activeDraftSessions":count,"occupiedMinutes":minutes,"officialTeachingMinutes":null,"evidenceReference":row.try_get::<Option<String>>("evidence_ref")?,"reviewState":"pending","institutionApproved":false}));
 }
 let unbound=tx.query("SELECT count(*) FROM scoped_draft_sessions s WHERE s.space=? AND s.term=? AND s.offering=? AND s.cancelled=0 AND NOT EXISTS(SELECT 1 FROM scoped_session_components c WHERE c.space=s.space AND c.term=s.term AND c.context=s.context AND c.session=s.id)").bind(space).bind(term).bind(id).scalar::<i64>().await?.unwrap_or(0);
 let unscheduled=components.iter().filter(|c|c["activeDraftSessions"]==0).count();
 let component_status=if components.is_empty(){"missing"}else{"pending"};
 let summary=totals(capacity,&parts);
 let review=offering_review::value(tx,space,term,id).await?;
 Ok(json!({"review":review,"id":id,"term":term,"state":if cancelled{"cancelled"}else{"draft"},"revision":revision,"physicalOfferings":1,"capacity":summary,"participants":parts,"components":components,"componentCoverageStatus":component_status,"unboundDraftSessions":unbound,"unscheduledComponents":unscheduled,"institutionApproved":false,"publicationAllowed":false,"resourceBooking":false}))
}
pub(super) async fn create(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Create=request.parse()?;
 laravel::abort_unless((1..=20).contains(&input.participants.len())&&bounded(input.capacity),422)?;
 let mut keys=BTreeSet::new();let mut revisions=BTreeMap::new();let mut known=0_i64;let mut mains=0;
 for p in &input.participants{
  laravel::abort_unless(keys.insert((p.file.clone(),p.course.clone()))&&matches!(p.kind.as_str(),"main"|"equivalent")&&bounded(p.seats),422)?;
  if p.kind=="main"{mains+=1;}
  known+=p.seats.unwrap_or(0);
  if let Some(old)=revisions.insert(p.file.clone(),p.expected_file_revision){laravel::abort_unless(old==p.expected_file_revision,422)?;}
  label(&p.program_label)?;label(&p.cohort_label)?;
  match (p.coverage.as_str(),p.approval_ref.as_deref(),p.approver.as_deref()){
   ("pending",None,None)=>{},
   ("common"|"additional-required",Some(r),Some(a))=>{label(r)?;label(a)?;},
   _=>{laravel::abort_unless(false,422)?;}
  }
 }
 laravel::abort_unless(mains==1&&input.capacity.is_none_or(|c|known<=c),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  let (tr,archived)=term(tx,&input.term).await?;
  laravel::abort_unless(!archived,403)?;
  // Resolve every file/course within the authorized workspace and term before any writes.
  let mut before_files=Vec::new();let mut after_files=Vec::new();
  for (file,expected) in &revisions{
   let f=file_value(tx,&input.space,&input.term,file).await?;
   laravel::abort_unless(f["archived"]==false,403)?;
   let fr=f["revision"].as_i64().expect("file revision");
   laravel::abort_unless(fr==*expected&&fr<MAX_REV,409)?;
   before_files.push(json!({"file":file,"revision":fr}));after_files.push(json!({"file":file,"revision":fr+1}));
  }
  for p in &input.participants{
   laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&p.file).bind(&p.course).select_one().await?.is_some(),404)?;
  }
  laravel::abort_unless(tr==input.expected_term_revision,409)?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;
  let id=accounts::random();
  tx.query("INSERT INTO scoped_offerings(space,term,id,capacity) VALUES(?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(input.capacity).insert().await?;
  for p in &input.participants{
   tx.query("INSERT INTO scoped_participations VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(&p.file).bind(&p.course).bind(&p.kind).bind(p.seats).bind(&p.coverage).bind(p.approval_ref.as_deref()).bind(p.approver.as_deref()).bind(&p.program_label).bind(&p.cohort_label).insert().await?;
  }
  for (file,expected) in &revisions{
   let n=tx.query("UPDATE scope_files SET revision=revision+1 WHERE space=? AND term=? AND id=? AND revision=? AND archived=0").bind(&input.space).bind(&input.term).bind(file).bind(*expected).update().await?;
   laravel::abort_unless(n==1,409)?;
  }
  let offering=value(tx,&input.space,&input.term,&id).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"createDraftOffering",&id,json!({"files":before_files,"offering":null}),json!({"files":after_files,"offering":offering})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after_files,"offering":offering}))
 }).await?;Ok(reply(v))
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ReadOffering=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;
  let offering=value(tx,&input.space,&input.term,&input.id).await?;
  let (tr,archived)=term(tx,&input.term).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  Ok(json!({"revision":rev,"termRevision":tr,"termArchived":archived,"offering":offering}))
 }).await?;Ok(reply(v))
}
#[cfg(test)]
#[tokio::test]
async fn consolidated_draft_capacity_scope_and_atomic_file_revisions()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
 app.command("migrate").await.assert_successful();app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
 let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=|space:&str,rev:i64,role:&str|json!({"space":space,"expectedRevision":rev,"role":role,"name":"Synthetic"});
 let m=post!(&root,"/scoped/v1/invite",invite(&a,1,"manager"));m.assert_ok();let m=m.json();
 let manager=accounts::login_token(&app,m["username"].as_str().unwrap(),m["secret"].as_str().unwrap()).await;
 let rep=post!(&manager,"/scoped/v1/invite",invite(&a,2,"representative"));rep.assert_ok();let rep=rep.json();
 let rep_token=accounts::login_token(&app,rep["username"].as_str().unwrap(),rep["secret"].as_str().unwrap()).await;
 let other=post!(&root,"/scoped/v1/invite",invite(&b,1,"manager"));other.assert_ok();let other=other.json();
 let other_token=accounts::login_token(&app,other["username"].as_str().unwrap(),other["secret"].as_str().unwrap()).await;
 let file=|s:&str,rev:i64|json!({"space":s,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":"Synthetic file"});
 let f1=post!(&manager,"/scoped/v1/file/create",file(&a,3));f1.assert_ok();let f1=f1.json()["file"]["id"].as_str().unwrap().to_owned();
 let f2=post!(&rep_token,"/scoped/v1/file/create",file(&a,4));f2.assert_ok();let f2=f2.json()["file"]["id"].as_str().unwrap().to_owned();
 let f3=post!(&other_token,"/scoped/v1/file/create",file(&b,2));f3.assert_ok();let f3=f3.json()["file"]["id"].as_str().unwrap().to_owned();
 let course=|s:&str,f:&str,rev:i64,fr:i64,th:i64,pr:i64|json!({"stamp":{"space":s,"term":t,"file":f,"expectedRevision":rev,"expectedTermRevision":1,"expectedFileRevision":fr},"code":"001","name":"Same title","theory100":th,"practical100":pr});
 let c1=post!(&manager,"/scoped/v1/catalog/course/create",course(&a,&f1,5,1,200,0));c1.assert_ok();let c1=c1.json()["course"]["id"].as_str().unwrap().to_owned();
 let c2=post!(&rep_token,"/scoped/v1/catalog/course/create",course(&a,&f2,6,1,150,50));c2.assert_ok();let c2=c2.json()["course"]["id"].as_str().unwrap().to_owned();
 let c3=post!(&other_token,"/scoped/v1/catalog/course/create",course(&b,&f3,3,1,200,0));c3.assert_ok();let c3=c3.json()["course"]["id"].as_str().unwrap().to_owned();
 let part=|f:&str,c:&str,fr:i64,kind:&str,seats:Option<i64>|json!({"file":f,"course":c,"expectedFileRevision":fr,"kind":kind,"seats":seats,"coverage":"pending","approvalRef":null,"approver":null,"programLabel":"Synthetic program","cohortLabel":"Synthetic cohort"});
 let mut p2=part(&f2,&c2,2,"equivalent",Some(15));p2["coverage"]=json!("common");p2["approvalRef"]=json!("Synthetic approval");p2["approver"]=json!("Synthetic reviewer");
 let mut body=json!({"space":a,"term":t,"expectedRevision":7,"expectedTermRevision":1,"capacity":60,"participants":[part(&f1,&c1,2,"main",Some(30)),p2]});
 let mut bad=body.clone();bad["capacity"]=json!(40);post!(&manager,"/scoped/v1/offering/create",bad).assert_status(422);
 let mut bad=body.clone();bad["participants"][1]["kind"]=json!("main");post!(&manager,"/scoped/v1/offering/create",bad).assert_status(422);
 let mut bad=body.clone();bad["participants"][1]["approvalRef"]=Value::Null;post!(&manager,"/scoped/v1/offering/create",bad).assert_status(422);
 let mut bad=body.clone();bad["participants"][1]=part(&f3,&c3,2,"equivalent",Some(15));post!(&manager,"/scoped/v1/offering/create",bad).assert_status(404);
 let mut bad=body.clone();bad["participants"][1]["course"]=json!(c1);post!(&manager,"/scoped/v1/offering/create",bad).assert_status(404);
 post!(&other_token,"/scoped/v1/offering/create",body.clone()).assert_status(404);
 let mut bad=body.clone();bad["participants"][1]["expectedFileRevision"]=json!(1);post!(&manager,"/scoped/v1/offering/create",bad).assert_status(409);
 db.query("CREATE TRIGGER reject_offering_event BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'audit failure'); END").statement().await?;
 post!(&rep_token,"/scoped/v1/offering/create",body.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_offering_event").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(0));
 assert_eq!(db.query("SELECT count(*) FROM scoped_participations").scalar::<i64>().await?,Some(0));
 let created=post!(&rep_token,"/scoped/v1/offering/create",body.clone());created.assert_ok();created.assert_json(json!({"revision":8,"offering":{"physicalOfferings":1,"capacity":{"physicalCapacity":60,"knownAllocated":45,"unknownAllocations":0,"unallocated":15},"publicationAllowed":false,"resourceBooking":false}}));
 let offering=created.json()["offering"].clone();let oid=offering["id"].as_str().unwrap().to_owned();
 assert_eq!(offering["participants"][0]["theory100"],200);
 assert_eq!(offering["participants"][1]["theory100"],150);assert_eq!(offering["participants"][1]["practical100"],50);
 let read=|s:&str,id:&str,rev:i64|json!({"space":s,"term":t,"id":id,"expectedRevision":rev,"expectedTermRevision":1});
 post!(&other_token,"/scoped/v1/offering/read",read(&a,&oid,8)).assert_status(404);
 post!(&other_token,"/scoped/v1/offering/read",read(&b,&oid,4)).assert_status(404);
 post!(&manager,"/scoped/v1/offering/create",body.clone()).assert_status(409);
 body["expectedRevision"]=json!(8);body["participants"][0]["expectedFileRevision"]=json!(3);body["participants"][1]["expectedFileRevision"]=json!(3);
 body["participants"][0]["seats"]=json!(0);body["participants"][1]["seats"]=Value::Null;
 let second=post!(&manager,"/scoped/v1/offering/create",body);second.assert_ok().assert_json(json!({"revision":9,"offering":{"capacity":{"knownAllocated":0,"unknownAllocations":1,"unallocated":null}}}));
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(2));
 assert_eq!(db.query("SELECT count(*) FROM scoped_participations").scalar::<i64>().await?,Some(4));
 assert_eq!(db.query("SELECT count(*) FROM scope_files WHERE space=? AND revision=4").bind(&a).scalar::<i64>().await?,Some(2));
 let audit=db.query("SELECT actor,after_value FROM scope_events WHERE space=? AND revision=8").bind(&a).select_one().await?.unwrap();
 assert_eq!(audit.try_get::<String>("actor")?,rep["membership"]["actor"].as_str().unwrap());
 let after:Value=serde_json::from_str(&audit.try_get::<String>("after_value")?)?;assert_eq!(after["offering"],offering);
 let stamp=|s:&str,f:&str,r:i64,fr:i64|json!({"space":s,"term":t,"file":f,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":fr});
 let page=|s:&str,f:&str,r:i64,fr:i64|json!({"stamp":stamp(s,f,r,fr),"limit":10});
 let demand=|s:&str,f:&str,c:&str,r:i64,fr:i64,dr:i64,n:Option<i64>|json!({"stamp":stamp(s,f,r,fr),"course":c,"expectedDemandRevision":dr,"requested":n});
 post!(&manager,"/scoped/v1/demand/page",page(&a,&f1,9,4)).assert_ok().assert_json(json!({"items":[{"id":c1,"requested":null,"demandRevision":null,"draftGroups":2,"groupsWithDraftSession":0,"groupsWithoutDraftSession":2,"remainingDraftGroups":null,"excessDraftGroups":null,"fulfilledGroups":null}]}));
 post!(&other_token,"/scoped/v1/demand/page",page(&a,&f1,9,4)).assert_status(404);
 post!(&manager,"/scoped/v1/demand/save",demand(&a,&f1,&c3,9,4,0,Some(3))).assert_status(404);
 post!(&manager,"/scoped/v1/demand/save",demand(&a,&f1,&c1,9,4,0,Some(-1))).assert_status(422);
 post!(&rep_token,"/scoped/v1/demand/save",demand(&a,&f1,&c1,9,4,0,Some(5))).assert_ok().assert_json(json!({"revision":10,"fileRevision":5,"demand":{"requested":5,"revision":1}}));
 post!(&manager,"/scoped/v1/demand/page",page(&a,&f1,10,5)).assert_ok().assert_json(json!({"items":[{"id":c1,"draftGroups":2,"remainingDraftGroups":3,"excessDraftGroups":0}]}));
 post!(&manager,"/scoped/v1/demand/page",page(&a,&f2,10,4)).assert_ok().assert_json(json!({"items":[{"id":c2,"draftGroups":2,"requested":null}]}));
 post!(&manager,"/scoped/v1/demand/save",demand(&a,&f2,&c2,10,4,0,Some(0))).assert_ok();
 post!(&manager,"/scoped/v1/demand/page",page(&a,&f2,11,5)).assert_ok().assert_json(json!({"items":[{"id":c2,"requested":0,"remainingDraftGroups":0,"excessDraftGroups":2}]}));
 post!(&manager,"/scoped/v1/demand/save",demand(&a,&f1,&c1,11,5,0,Some(1))).assert_status(409);
 db.query("CREATE TRIGGER reject_demand_event BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/demand/save",demand(&a,&f1,&c1,11,5,1,Some(1))).assert_status(500);
 db.query("DROP TRIGGER reject_demand_event").statement().await?;
 post!(&manager,"/scoped/v1/demand/page",page(&a,&f1,11,5)).assert_ok().assert_json(json!({"items":[{"requested":5,"demandRevision":1}]}));
 post!(&manager,"/scoped/v1/demand/save",demand(&a,&f1,&c1,11,5,1,Some(1))).assert_ok();
 post!(&manager,"/scoped/v1/demand/page",page(&a,&f1,12,6)).assert_ok().assert_json(json!({"items":[{"requested":1,"draftGroups":2,"excessDraftGroups":1,"remainingDraftGroups":0}]}));
 let mut foreign_cursor=page(&a,&f1,12,6);foreign_cursor["after"]=json!(c3);
 post!(&manager,"/scoped/v1/demand/page",foreign_cursor).assert_status(422);
 let audit=db.query("SELECT before_value,after_value FROM scope_events WHERE space=? AND revision=12").bind(&a).select_one().await?.unwrap();
 let before:Value=serde_json::from_str(&audit.try_get::<String>("before_value")?)?;let after:Value=serde_json::from_str(&audit.try_get::<String>("after_value")?)?;
 assert_eq!(before["record"]["requested"],5);assert_eq!(after["record"]["requested"],1);
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();
 let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
 let manager=accounts::login_token(&reopened,m["username"].as_str().unwrap(),m["secret"].as_str().unwrap()).await;
 let res=browser(&reopened,"/scoped/v1/offering/read").cookie(SESSION_COOKIE,&manager).json(read(&a,&oid,12)).await;res.assert_ok();assert_eq!(res.json()["offering"],offering);
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(2));
 browser(&reopened,"/scoped/v1/demand/page").cookie(SESSION_COOKIE,&manager).json(page(&a,&f1,12,6)).await.assert_ok().assert_json(json!({"items":[{"requested":1,"excessDraftGroups":1,"demandRevision":2}]}));
 db.close().await;Ok(())
}
