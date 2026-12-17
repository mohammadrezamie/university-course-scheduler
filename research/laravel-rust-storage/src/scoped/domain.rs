// Synthetic integrated intake inside the isolated scoped HTTP test app.
use super::*;
pub(super) mod catalog_edit;
pub(super) mod report_meta;
pub(super) mod external;
pub(super) mod discovery;
use std::collections::BTreeMap;
const MANUAL_POLICY:&str="research-manual-100-v1";
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Stamp{space:String,term:String,file:String,expected_revision:i64,expected_term_revision:i64,expected_file_revision:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CourseCreate{stamp:Stamp,code:String,name:String,theory100:i64,practical100:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct InstructorCreate{stamp:Stamp,name:String,appointment:String,department:Option<String>,external:bool,max100:Option<i64>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CatalogPage{stamp:Stamp,kind:String,limit:i64,after:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Rating{criterion:String,score:Option<i64>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct EvaluationSave{stamp:Stamp,instructor:String,course:String,expected_evaluation_revision:i64,scores:Vec<Rating>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct EvaluationRead{stamp:Stamp,instructor:String,course:String}

async fn context(tx:&mut db::Transaction<'_>,token:&str,s:&Stamp,write:bool)->laravel::Result<(String,String,i64,i64,bool)>{
 if write{writer(tx).await?;}
 let (actor,role,rev)=access(tx,token,&s.space).await?;
 let file=file_value(tx,&s.space,&s.term,&s.file).await?;
 let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(&s.term).select_one().await?.expect("file term FK");
 let tr:i64=row.try_get("revision")?;let fr=file["revision"].as_i64().expect("file revision");
 let archived=row.try_get::<i64>("archived")?==1||file["archived"]==true;
 laravel::abort_unless(!write||!archived,403)?;
 laravel::abort_unless(rev==s.expected_revision&&tr==s.expected_term_revision&&fr==s.expected_file_revision,409)?;
 Ok((actor,role,rev,fr,archived))
}
async fn advance(tx:&mut db::Transaction<'_>,s:&Stamp,rev:i64,fr:i64)->laravel::Result<i64>{
 laravel::abort_unless(fr<MAX_REV,409)?;
 let next=bump(tx,&s.space,rev,s.expected_revision).await?;
 let n=tx.query("UPDATE scope_files SET revision=revision+1 WHERE space=? AND term=? AND id=? AND revision=? AND archived=0").bind(&s.space).bind(&s.term).bind(&s.file).bind(fr).update().await?;
 laravel::abort_unless(n==1,409)?;Ok(next)
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct DemandSave{stamp:Stamp,course:String,expected_demand_revision:i64,requested:Option<i64>,mode:Option<String>,requested_students:Option<i64>,confirm_mode_change:Option<bool>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct DemandPage{stamp:Stamp,limit:i64,after:Option<String>}

pub(super) async fn save_demand(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:DemandSave=request.parse()?;let s=&input.stamp;
 let mode=input.mode.as_deref().unwrap_or("groups");
 laravel::abort_unless(input.requested.is_none_or(|v|(0..=1000000).contains(&v))&&input.requested_students.is_none_or(|v|(0..=1000000).contains(&v))&&((mode=="groups"&&input.requested_students.is_none())||(mode=="students"&&input.requested.is_none())),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).select_one().await?.is_some(),404)?;
  let old=tx.query("SELECT requested,revision,demand_mode,requested_students FROM scoped_course_demand WHERE space=? AND term=? AND file=? AND course=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).select_one().await?;
  let (before,dr)=if let Some(row)=old{
   let prior:Option<i64>=row.try_get("requested")?;let dr:i64=row.try_get("revision")?;
   let prior_mode:String=row.try_get("demand_mode")?;let prior_students:Option<i64>=row.try_get("requested_students")?;
   laravel::abort_unless(dr==input.expected_demand_revision,409)?;
   laravel::abort_unless(prior_mode==mode||(input.mode.is_some()&&input.confirm_mode_change==Some(true)),409)?;
   laravel::abort_unless(prior!=input.requested||prior_students!=input.requested_students||prior_mode!=mode,422)?;
   (json!({"course":input.course,"requested":prior,"requestedStudents":prior_students,"mode":prior_mode,"revision":dr}),dr)
  }else{(Value::Null,0)};
  laravel::abort_unless(dr==input.expected_demand_revision&&dr<MAX_REV,409)?;
  let next=advance(tx,s,rev,fr).await?;
  tx.query("INSERT INTO scoped_course_demand(space,term,file,course,requested,revision,requested_students,demand_mode) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(space,term,file,course) DO UPDATE SET requested=excluded.requested,revision=excluded.revision,requested_students=excluded.requested_students,demand_mode=excluded.demand_mode").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).bind(input.requested).bind(dr+1).bind(input.requested_students).bind(mode).insert().await?;
  let after=json!({"course":input.course,"requested":input.requested,"requestedStudents":input.requested_students,"mode":mode,"revision":dr+1});
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"saveCourseDemand",&input.course,json!({"file":s.file,"fileRevision":fr,"record":before}),json!({"file":s.file,"fileRevision":fr+1,"record":after})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"demand":after}))
 }).await?;Ok(reply(v))
}
pub(super) async fn demand_page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:DemandPage=request.parse()?;let s=&input.stamp;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  laravel::abort_unless((1..=100).contains(&input.limit),422)?;
  if let Some(after)=&input.after{laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(after).select_one().await?.is_some(),422)?;}
  let rows=tx.query("WITH page AS (SELECT space,term,file,id,code,name FROM scoped_courses WHERE space=? AND term=? AND file=? AND id>? ORDER BY id LIMIT ?) SELECT c.id,c.code,c.name,d.requested,d.revision AS demand_revision,coalesce(d.demand_mode,\'groups\') AS demand_mode,d.requested_students,coalesce(sum(CASE WHEN o.id IS NOT NULL THEN p.seats END),0) AS known_seats,coalesce(sum(CASE WHEN o.id IS NOT NULL AND p.seats IS NULL THEN 1 ELSE 0 END),0) AS unknown_seat_groups,count(o.id) AS draft_groups,coalesce(sum(CASE WHEN o.id IS NOT NULL AND EXISTS (SELECT 1 FROM scoped_draft_sessions s WHERE s.space=p.space AND s.term=p.term AND s.offering=p.offering AND s.cancelled=0) THEN 1 ELSE 0 END),0) AS groups_with_session,coalesce(sum(CASE WHEN o.id IS NOT NULL AND EXISTS (SELECT 1 FROM scoped_offering_components k WHERE k.space=o.space AND k.term=o.term AND k.offering=o.id) AND NOT EXISTS (SELECT 1 FROM scoped_offering_components k WHERE k.space=o.space AND k.term=o.term AND k.offering=o.id AND NOT EXISTS (SELECT 1 FROM scoped_session_components l JOIN scoped_draft_sessions s ON s.space=l.space AND s.term=l.term AND s.context=l.context AND s.id=l.session WHERE l.space=k.space AND l.term=k.term AND l.offering=k.offering AND l.component=k.id AND s.cancelled=0)) AND NOT EXISTS (SELECT 1 FROM scoped_draft_sessions s WHERE s.space=o.space AND s.term=o.term AND s.offering=o.id AND s.cancelled=0 AND NOT EXISTS (SELECT 1 FROM scoped_session_components l WHERE l.space=s.space AND l.term=s.term AND l.context=s.context AND l.session=s.id)) THEN 1 ELSE 0 END),0) AS groups_all_components FROM page c LEFT JOIN scoped_course_demand d ON d.space=c.space AND d.term=c.term AND d.file=c.file AND d.course=c.id LEFT JOIN scoped_participations p ON p.space=c.space AND p.term=c.term AND p.file=c.file AND p.course=c.id LEFT JOIN scoped_offerings o ON o.space=p.space AND o.term=p.term AND o.id=p.offering AND o.cancelled=0 GROUP BY c.id,c.code,c.name,d.requested,d.revision,d.demand_mode,d.requested_students ORDER BY c.id").bind(&s.space).bind(&s.term).bind(&s.file).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for row in rows.iter().take(input.limit as usize){
   let requested:Option<i64>=row.try_get("requested")?;
   let demand_revision:Option<i64>=row.try_get("demand_revision")?;
   let drafts:i64=row.try_get("draft_groups")?;let sessions:i64=row.try_get("groups_with_session")?;
   let mode:String=row.try_get("demand_mode")?;let students:Option<i64>=row.try_get("requested_students")?;let known_seats:i64=row.try_get("known_seats")?;let unknown_seat_groups:i64=row.try_get("unknown_seat_groups")?;
   items.push(json!({"id":row.try_get::<String>("id")?,"code":row.try_get::<String>("code")?,"name":row.try_get::<String>("name")?,"requested":requested,"requestedStudents":students,"mode":mode,"knownSeats":known_seats,"unknownSeatGroups":unknown_seat_groups,"remainingStudents":students.filter(|_|unknown_seat_groups==0).map(|n|(n-known_seats).max(0)),"demandRevision":demand_revision,"draftGroups":drafts,"groupsWithDraftSession":sessions,"groupsWithAllComponentsScheduled":row.try_get::<i64>("groups_all_components")?,"groupsWithoutDraftSession":drafts-sessions,"remainingDraftGroups":requested.map(|n|(n-drafts).max(0)),"excessDraftGroups":requested.map(|n|(drafts-n).max(0)),"fulfilledGroups":null}));
  }
  let after=if more{items.last().expect("page")["id"].clone()}else{Value::Null};
  Ok(json!({"revision":rev,"fileRevision":fr,"archived":archived,"items":items,"nextAfter":after,"requiresRevalidation":true,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
fn course_json(id:&str,code:&str,name:&str,t:i64,p:i64)->Value{
 json!({"id":id,"code":code,"name":name,"theory100":t,"practical100":p,"type":if t>0&&p>0{"mixed"}else if t>0{"theory"}else{"practical"}})
}
fn instructor_json(id:&str,name:&str,appointment:&str,department:&str,external:bool,max:Option<i64>)->Value{
 json!({"id":id,"name":name,"appointment":appointment,"department":department,"external":external,"max100":max})
}
pub(super) async fn create_course(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:CourseCreate=request.parse()?;
 let code=crate::catalog_text::text(&input.code,false)?;let name=crate::catalog_text::text(&input.name,true)?;
 let t=input.theory100;let p=input.practical100;
 laravel::abort_unless((0..=1000000).contains(&t)&&(0..=1000000).contains(&p)&&t+p>0,422)?;
 let s=&input.stamp;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let id=accounts::random();let value=course_json(&id,&code,&name,t,p);
  tx.query("INSERT INTO scoped_courses VALUES(?,?,?,?,?,?,?,?)").bind(&s.space).bind(&s.term).bind(&s.file).bind(&id).bind(&code).bind(&name).bind(t).bind(p).insert().await?;
  let next=advance(tx,s,rev,fr).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"createCourse",&id,json!({"file":s.file,"fileRevision":fr,"record":null}),json!({"file":s.file,"fileRevision":fr+1,"record":value})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"course":value}))
 }).await?;Ok(reply(v))
}
pub(super) async fn create_instructor(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:InstructorCreate=request.parse()?;
 let name=crate::catalog_text::text(&input.name,true)?;let department=crate::catalog_text::text(input.department.as_deref().unwrap_or(""),false)?;
 laravel::abort_unless(matches!(input.appointment.as_str(),"faculty"|"visiting"|"assistant"|"unknown")&&input.max100.is_none_or(|v|(0..=1000000).contains(&v))&&(!input.external||!department.is_empty()),422)?;
 let s=&input.stamp;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let id=accounts::random();let value=instructor_json(&id,&name,&input.appointment,&department,input.external,input.max100);
  tx.query("INSERT INTO scoped_instructors VALUES(?,?,?,?,?,?,?,?,?)").bind(&s.space).bind(&s.term).bind(&s.file).bind(&id).bind(&name).bind(&input.appointment).bind(&department).bind(i64::from(input.external)).bind(input.max100).insert().await?;
  let next=advance(tx,s,rev,fr).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"createInstructor",&id,json!({"file":s.file,"fileRevision":fr,"record":null}),json!({"file":s.file,"fileRevision":fr+1,"record":value})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"instructor":value}))
 }).await?;Ok(reply(v))
}
pub(super) async fn catalog_page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:CatalogPage=request.parse()?;let s=&input.stamp;
 laravel::abort_unless(matches!(input.kind.as_str(),"course"|"instructor")&&(1..=100).contains(&input.limit),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  let is_course=input.kind=="course";
  let (lookup,query)=if is_course{
   ("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?","SELECT id,code,name,theory100,practical100 FROM scoped_courses WHERE space=? AND term=? AND file=? AND id>? ORDER BY id LIMIT ?")
  }else{
   ("SELECT id FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?","SELECT id,name,appointment,department,external,max100 FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id>? ORDER BY id LIMIT ?")
  };
  if let Some(after)=&input.after{laravel::abort_unless(tx.query(lookup).bind(&s.space).bind(&s.term).bind(&s.file).bind(after).select_one().await?.is_some(),422)?;}
  let rows=tx.query(query).bind(&s.space).bind(&s.term).bind(&s.file).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for row in rows.iter().take(input.limit as usize){
   let id:String=row.try_get("id")?;let name:String=row.try_get("name")?;
   items.push(if is_course{course_json(&id,&row.try_get::<String>("code")?,&name,row.try_get("theory100")?,row.try_get("practical100")?)}else{
    instructor_json(&id,&name,&row.try_get::<String>("appointment")?,&row.try_get::<String>("department")?,row.try_get::<i64>("external")?==1,row.try_get("max100")?)
   });
  }
  let after=if more{items.last().expect("page")["id"].clone()}else{Value::Null};
  Ok(json!({"revision":rev,"fileRevision":fr,"archived":archived,"items":items,"nextAfter":after}))
 }).await?;Ok(reply(v))
}
async fn refs(tx:&mut db::Transaction<'_>,s:&Stamp,instructor:&str,course:&str)->laravel::Result<()>{
 laravel::abort_unless(tx.query("SELECT id FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(instructor).select_one().await?.is_some(),404)?;
 laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(course).select_one().await?.is_some(),404)?;
 Ok(())
}
fn manual_score(scores:&BTreeMap<String,Option<i64>>)->laravel::Result<Option<f64>>{
 match crate::faculty_quality::manual_score(scores){Ok(v)=>Ok(v),Err(_)=>{laravel::abort_unless(false,422)?;unreachable!()}}
}
fn assessment(i:&str,c:&str,rev:i64,scores:&BTreeMap<String,Option<i64>>)->laravel::Result<Value>{
 Ok(json!({"instructor":i,"course":c,"policy":MANUAL_POLICY,"source":"manual-assessment","revision":rev,"scores":scores,"directScore":manual_score(scores)?}))
}
pub(super) async fn save_evaluation(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:EvaluationSave=request.parse()?;let s=&input.stamp;
 laravel::abort_unless(input.scores.len()==6,422)?;
 let mut scores=BTreeMap::new();
 for x in &input.scores{laravel::abort_unless(scores.insert(x.criterion.clone(),x.score).is_none(),422)?;}
 manual_score(&scores)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  refs(tx,s,&input.instructor,&input.course).await?;
  let row=tx.query("SELECT scores,revision FROM scoped_manual_evaluations WHERE space=? AND term=? AND file=? AND instructor=? AND course=? AND policy=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.instructor).bind(&input.course).bind(MANUAL_POLICY).select_one().await?;
  let (old,er)=if let Some(row)=row{
   let prior:BTreeMap<String,Option<i64>>=serde_json::from_str(&row.try_get::<String>("scores")?)?;
   let er:i64=row.try_get("revision")?;
   laravel::abort_unless(er==input.expected_evaluation_revision,409)?;
   laravel::abort_unless(prior!=scores,422)?;
   (assessment(&input.instructor,&input.course,er,&prior)?,er)
  }else{(Value::Null,0)};
  laravel::abort_unless(er==input.expected_evaluation_revision&&er<MAX_REV,409)?;
  let after=assessment(&input.instructor,&input.course,er+1,&scores)?;
  tx.query("INSERT INTO scoped_manual_evaluations VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(space,term,file,instructor,course,policy) DO UPDATE SET scores=excluded.scores,revision=excluded.revision").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.instructor).bind(&input.course).bind(MANUAL_POLICY).bind(serde_json::to_string(&scores)?).bind(er+1).insert().await?;
  let next=advance(tx,s,rev,fr).await?;
  let entity=format!("{}:{}:{}",input.instructor,input.course,MANUAL_POLICY);
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"saveManualEvaluation",&entity,json!({"file":s.file,"fileRevision":fr,"record":old}),json!({"file":s.file,"fileRevision":fr+1,"record":after})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"evaluation":after}))
 }).await?;Ok(reply(v))
}
pub(super) async fn read_evaluation(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:EvaluationRead=request.parse()?;let s=&input.stamp;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  refs(tx,s,&input.instructor,&input.course).await?;
  let rows=tx.query("SELECT course,scores,revision FROM scoped_manual_evaluations WHERE space=? AND term=? AND file=? AND instructor=? AND policy=? ORDER BY course LIMIT 10001").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.instructor).bind(MANUAL_POLICY).select().await?;
  laravel::abort_unless(rows.len()<=10000,409)?; // no silently truncated average
  let mut total=0.0;let mut count=0_i64;let mut direct=Value::Null;
  for row in rows{
   let course:String=row.try_get("course")?;let scores:BTreeMap<String,Option<i64>>=serde_json::from_str(&row.try_get::<String>("scores")?)?;
   let value=assessment(&input.instructor,&course,row.try_get("revision")?,&scores)?;
   if let Some(v)=value["directScore"].as_f64(){total+=v;count+=1;}
   if course==input.course{direct=value;}
  }
  let overall=if count==0{None}else{Some(total/count as f64)};
  let measured=direct["directScore"].as_f64();
  let (effective,status)=if measured.is_some(){(measured,"measured")}else if overall.is_some(){(overall,"estimated")}else{(None,"unknown")};
  Ok(json!({"revision":rev,"fileRevision":fr,"archived":archived,"policy":MANUAL_POLICY,"evaluation":direct,"directScore":measured,"overallScore":overall,"evaluatedCourses":count,"effectiveScore":effective,"status":status,"syntheticOnly":true}))
 }).await?;Ok(reply(v))
}

#[cfg(test)]
#[tokio::test]
async fn scoped_fractional_catalog_and_private_manual_evaluation()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
 app.command("migrate").await.assert_successful();app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
 let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"Term"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=|space:&str,rev:i64,role:&str|json!({"space":space,"expectedRevision":rev,"role":role,"name":"Synthetic"});
 let m=post!(&root,"/scoped/v1/invite",invite(&a,1,"manager"));m.assert_ok();let m=m.json();
 let manager=auth::fixture_accept_login(&app,&m).await;
 let rep=post!(&manager,"/scoped/v1/invite",invite(&a,2,"representative"));rep.assert_ok();let rep=rep.json();
 let rep_token=auth::fixture_accept_login(&app,&rep).await;
 let other=post!(&root,"/scoped/v1/invite",invite(&b,1,"manager"));other.assert_ok();let other=other.json();
 let other_token=auth::fixture_accept_login(&app,&other).await;
 let file=post!(&manager,"/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":3,"expectedTermRevision":1,"name":"F"}));file.assert_ok();let file=file.json()["file"]["id"].as_str().unwrap().to_owned();
 let foreign=post!(&other_token,"/scoped/v1/file/create",json!({"space":b,"term":t,"expectedRevision":2,"expectedTermRevision":1,"name":"F"}));foreign.assert_ok();let foreign=foreign.json()["file"]["id"].as_str().unwrap().to_owned();
 let stamp=|space:&str,file:&str,rev:i64,fr:i64|json!({"space":space,"term":t,"file":file,"expectedRevision":rev,"expectedTermRevision":1,"expectedFileRevision":fr});
 let course=|st:Value,th:i64,pr:i64|json!({"stamp":st,"code":"۰۰۱","name":"Same title","theory100":th,"practical100":pr});
 post!(&other_token,"/scoped/v1/catalog/course/create",course(stamp(&a,&file,4,1),50,50)).assert_status(404);
 post!(&manager,"/scoped/v1/catalog/course/create",course(stamp(&a,&file,4,1),0,0)).assert_status(422);
 let c1=post!(&manager,"/scoped/v1/catalog/course/create",course(stamp(&a,&file,4,1),50,50));c1.assert_ok();c1.assert_json(json!({"revision":5,"fileRevision":2,"course":{"code":"001","theory100":50,"practical100":50,"type":"mixed"}}));let c1=c1.json()["course"]["id"].as_str().unwrap().to_owned();
 let c2=post!(&rep_token,"/scoped/v1/catalog/course/create",course(stamp(&a,&file,5,2),200,0));c2.assert_ok();let c2=c2.json()["course"]["id"].as_str().unwrap().to_owned();
 let c3=post!(&manager,"/scoped/v1/catalog/course/create",course(stamp(&a,&file,6,3),100,0));c3.assert_ok();let c3=c3.json()["course"]["id"].as_str().unwrap().to_owned();
 assert_ne!(c1,c2);
 let outside=post!(&other_token,"/scoped/v1/catalog/course/create",course(stamp(&b,&foreign,3,1),50,50));outside.assert_ok();let outside=outside.json()["course"]["id"].as_str().unwrap().to_owned();
 let ins=|st:Value,department:Option<&str>,max:Option<i64>,external:bool|json!({"stamp":st,"name":"Synthetic instructor","appointment":"assistant","department":department,"external":external,"max100":max});
 post!(&manager,"/scoped/v1/catalog/instructor/create",ins(stamp(&a,&file,7,4),None,None,true)).assert_status(422);
 let i=post!(&rep_token,"/scoped/v1/catalog/instructor/create",ins(stamp(&a,&file,7,4),Some("Synthetic department"),None,true));i.assert_ok();i.assert_json(json!({"instructor":{"appointment":"assistant","external":true,"max100":null}}));let i=i.json()["instructor"]["id"].as_str().unwrap().to_owned();
 let zero=post!(&manager,"/scoped/v1/catalog/instructor/create",ins(stamp(&a,&file,8,5),None,Some(0),false));zero.assert_ok().assert_json(json!({"instructor":{"max100":0}}));
 let scores=|values:[Option<i64>;6]|values.into_iter().enumerate().map(|(n,v)|json!({"criterion":format!("K{:02}",n+1),"score":v})).collect::<Vec<_>>();
 let save=|st:Value,c:&str,er:i64,values:[Option<i64>;6]|json!({"stamp":st,"instructor":i,"course":c,"expectedEvaluationRevision":er,"scores":scores(values)});
 let read=|st:Value,c:&str|json!({"stamp":st,"instructor":i,"course":c});
 post!(&manager,"/scoped/v1/evaluation/read",read(stamp(&a,&file,9,6),&c3)).assert_ok().assert_json(json!({"status":"unknown","effectiveScore":null}));
 post!(&manager,"/scoped/v1/evaluation/save",save(stamp(&a,&file,9,6),&outside,0,[Some(90);6])).assert_status(404);
 let s1=post!(&manager,"/scoped/v1/evaluation/save",save(stamp(&a,&file,9,6),&c1,0,[Some(100),Some(80),Some(60),Some(40),Some(20),Some(0)]));s1.assert_ok().assert_json(json!({"revision":10,"fileRevision":7,"evaluation":{"directScore":66.0,"source":"manual-assessment"}}));
 let s2=post!(&rep_token,"/scoped/v1/evaluation/save",save(stamp(&a,&file,10,7),&c2,0,[Some(100);6]));s2.assert_ok();
 let s3=post!(&manager,"/scoped/v1/evaluation/save",save(stamp(&a,&file,11,8),&c3,0,[None,Some(100),Some(100),Some(100),Some(100),Some(100)]));s3.assert_ok();
 post!(&rep_token,"/scoped/v1/evaluation/read",read(stamp(&a,&file,12,9),&c1)).assert_ok().assert_json(json!({"directScore":66.0,"overallScore":83.0,"effectiveScore":66.0,"status":"measured","evaluatedCourses":2}));
 post!(&manager,"/scoped/v1/evaluation/read",read(stamp(&a,&file,12,9),&c3)).assert_ok().assert_json(json!({"directScore":null,"overallScore":83.0,"effectiveScore":83.0,"status":"estimated","evaluatedCourses":2}));
 post!(&other_token,"/scoped/v1/evaluation/read",read(stamp(&a,&file,12,9),&c1)).assert_status(404);
 post!(&manager,"/scoped/v1/evaluation/save",save(stamp(&a,&file,12,9),&c1,0,[Some(0);6])).assert_status(409);
 db.query("CREATE TRIGGER reject_domain_audit BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/evaluation/save",save(stamp(&a,&file,12,9),&c1,1,[Some(0);6])).assert_status(500);
 db.query("DROP TRIGGER reject_domain_audit").statement().await?;
 post!(&manager,"/scoped/v1/evaluation/read",read(stamp(&a,&file,12,9),&c1)).assert_ok().assert_json(json!({"directScore":66.0}));
 post!(&manager,"/scoped/v1/evaluation/save",save(stamp(&a,&file,12,9),&c1,1,[Some(0);6])).assert_ok().assert_json(json!({"revision":13,"fileRevision":10,"evaluation":{"directScore":0.0,"revision":2}}));
 post!(&manager,"/scoped/v1/evaluation/read",read(stamp(&a,&file,13,10),&c3)).assert_ok().assert_json(json!({"overallScore":50.0,"effectiveScore":50.0,"status":"estimated"}));
 let page=post!(&manager,"/scoped/v1/catalog/page",json!({"stamp":stamp(&a,&file,13,10),"kind":"course","limit":2}));page.assert_ok();let after=page.json()["nextAfter"].clone();assert!(!after.is_null());
 post!(&manager,"/scoped/v1/catalog/page",json!({"stamp":stamp(&a,&file,13,10),"kind":"course","limit":2,"after":outside})).assert_status(422);
 let event=db.query("SELECT actor,before_value,after_value FROM scope_events WHERE space=? AND revision=13").bind(&a).select_one().await?.unwrap();
 let before:Value=serde_json::from_str(&event.try_get::<String>("before_value")?)?;let after_value:Value=serde_json::from_str(&event.try_get::<String>("after_value")?)?;
 assert_eq!(before["record"]["directScore"],66.0);assert_eq!(after_value["record"]["directScore"],0.0);
 assert_eq!(event.try_get::<String>("actor")?,m["membership"]["actor"].as_str().unwrap());
 post!(&root,"/scoped/v1/term/archive",json!({"term":t,"expectedRevision":1})).assert_ok();
 let mut archived=stamp(&a,&file,13,10);archived["expectedTermRevision"]=json!(2);
 post!(&manager,"/scoped/v1/evaluation/save",save(archived.clone(),&c1,2,[Some(10);6])).assert_status(403);
 post!(&manager,"/scoped/v1/evaluation/read",read(archived.clone(),&c1)).assert_ok().assert_json(json!({"archived":true,"directScore":0.0}));
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();
 let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
 let manager=auth::fixture_login(&reopened,&m).await;
 browser(&reopened,"/scoped/v1/evaluation/read").cookie(SESSION_COOKIE,&manager).json(read(archived,&c3)).await.assert_ok().assert_json(json!({"archived":true,"overallScore":50.0,"effectiveScore":50.0}));
 db.close().await;Ok(())
}

#[cfg(test)]
#[tokio::test]
async fn demand_modes_keep_original_values_and_audit_scope()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"4051"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=post!(&root,"/scoped/v1/invite",json!({"space":b,"expectedRevision":1,"role":"manager","name":"Other"}));invite.assert_ok();let other=auth::fixture_accept_login(&app,&invite.json()).await;
 let file=post!(&root,"/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":1,"expectedTermRevision":1,"name":"F"}));file.assert_ok();let file=file.json()["file"]["id"].as_str().unwrap().to_owned();
 let stamp=|r:i64,fr:i64|json!({"space":a,"term":t,"file":file,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":fr});
 let course=post!(&root,"/scoped/v1/catalog/course/create",json!({"stamp":stamp(2,1),"code":"001","name":"Synthetic course","theory100":100,"practical100":0}));course.assert_ok();let course=course.json()["course"]["id"].as_str().unwrap().to_owned();
 let body=|r:i64,fr:i64,dr:i64,mode:&str,groups:Option<i64>,students:Option<i64>,confirm:bool|json!({"stamp":stamp(r,fr),"course":course,"expectedDemandRevision":dr,"mode":mode,"requested":groups,"requestedStudents":students,"confirmModeChange":confirm});
 post!(&other,"/scoped/v1/demand/save",body(3,2,0,"students",None,Some(70),false)).assert_status(404);
 post!(&root,"/scoped/v1/demand/save",body(3,2,0,"students",Some(2),Some(70),false)).assert_status(422);
 post!(&root,"/scoped/v1/demand/save",body(3,2,0,"groups",Some(2),None,false)).assert_ok();
 post!(&root,"/scoped/v1/demand/save",body(4,3,1,"students",None,Some(70),false)).assert_status(409);
 post!(&root,"/scoped/v1/demand/save",body(4,3,1,"students",None,Some(70),true)).assert_ok().assert_json(json!({"demand":{"mode":"students","requested":null,"requestedStudents":70,"revision":2}}));
 post!(&root,"/scoped/v1/demand/save",body(4,3,1,"students",None,Some(80),false)).assert_status(409);
 post!(&root,"/scoped/v1/demand/save",json!({"stamp":stamp(5,4),"course":course,"expectedDemandRevision":2,"requested":1})).assert_status(409);
 let offering=post!(&root,"/scoped/v1/offering/create",json!({"space":a,"term":t,"expectedRevision":5,"expectedTermRevision":1,"capacity":30,"participants":[{"file":file,"course":course,"expectedFileRevision":4,"kind":"main","seats":30,"coverage":"common","approvalRef":"Synthetic","approver":"Synthetic","programLabel":"Program","cohortLabel":"Cohort"}]}));offering.assert_ok();
 let page=post!(&root,"/scoped/v1/demand/page",json!({"stamp":stamp(6,5),"limit":10,"after":null}));page.assert_ok();
 assert_eq!(page.json()["items"][0]["remainingStudents"],40);
 assert_eq!(page.json()["items"][0]["knownSeats"],30);
 assert_eq!(page.json()["items"][0]["draftGroups"],1);
 let snapshot=|audience:&str|json!({"space":a,"term":t,"file":file,"expectedRevision":6,"expectedTermRevision":1,"expectedFileRevision":5,"audience":audience});
 let e=post!(&root,"/scoped/v1/report/snapshot",snapshot("education"));e.assert_ok();assert_eq!(e.json()["demand"][0]["requestedStudents"],70);
 let s=post!(&root,"/scoped/v1/report/snapshot",snapshot("student"));s.assert_ok();assert_eq!(s.json()["demand"],json!([]));
 post!(&root,"/scoped/v1/demand/save",body(6,5,2,"students",None,Some(0),false)).assert_ok();
 post!(&root,"/scoped/v1/demand/save",body(7,6,3,"students",None,None,false)).assert_ok();
 let event=db.query("SELECT before_value,after_value FROM scope_events WHERE space=? AND revision=8").bind(&a).select_one().await?.unwrap();
 let before:Value=serde_json::from_str(&event.try_get::<String>("before_value")?)?;let after:Value=serde_json::from_str(&event.try_get::<String>("after_value")?)?;
 assert_eq!(before["record"]["requestedStudents"],0);assert!(after["record"]["requestedStudents"].is_null());
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();let db=connection(&reopened).await?;
 let row=db.query("SELECT demand_mode,requested_students,requested,revision FROM scoped_course_demand WHERE space=? AND term=? AND file=? AND course=?").bind(&a).bind(&t).bind(&file).bind(&course).select_one().await?.unwrap();
 assert_eq!(row.try_get::<String>("demand_mode")?,"students");assert_eq!(row.try_get::<Option<i64>>("requested_students")?,None);assert_eq!(row.try_get::<Option<i64>>("requested")?,None);assert_eq!(row.try_get::<i64>("revision")?,4);
 db.close().await;Ok(())
}
