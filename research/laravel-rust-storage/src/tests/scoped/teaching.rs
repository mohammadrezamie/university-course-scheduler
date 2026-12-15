// Explicit draft teaching context, identity-scoped interval conflicts and capacity.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct FileRevision{file:String,expected_file_revision:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct RoomInput{name:String,capacity:Option<i64>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ContextCreate{space:String,term:String,expected_revision:i64,expected_term_revision:i64,name:String,files:Vec<FileRevision>,rooms:Vec<RoomInput>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct SessionCreate{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,files:Vec<FileRevision>,offering:String,instructor_file:String,instructor:String,room:String,day:i64,start_minute:i64,end_minute:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct SessionPage{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,limit:i64,after:Option<String>}
fn revisions(files:&[FileRevision])->laravel::Result<BTreeMap<String,i64>>{
 laravel::abort_unless((1..=100).contains(&files.len()),422)?;
 let mut map=BTreeMap::new();
 for f in files{laravel::abort_unless(map.insert(f.file.clone(),f.expected_file_revision).is_none(),422)?;}
 Ok(map)
}
async fn term_revision(tx:&mut db::Transaction<'_>,term:&str,write:bool)->laravel::Result<i64>{
 let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(term).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
 laravel::abort_unless(!write||row.try_get::<i64>("archived")?==0,403)?;
 Ok(row.try_get("revision")?)
}
async fn check_files(tx:&mut db::Transaction<'_>,space:&str,term:&str,files:&BTreeMap<String,i64>)->laravel::Result<(Vec<Value>,Vec<Value>)>{
 let mut before=Vec::new();let mut after=Vec::new();
 for (file,expected) in files{
  let f=file_value(tx,space,term,file).await?;
  laravel::abort_unless(f["archived"]==false,403)?;
  let rev=f["revision"].as_i64().expect("file revision");
  laravel::abort_unless(rev==*expected&&rev<MAX_REV,409)?;
  before.push(json!({"file":file,"revision":rev}));after.push(json!({"file":file,"revision":rev+1}));
 }
 Ok((before,after))
}
async fn bump_files(tx:&mut db::Transaction<'_>,space:&str,term:&str,files:&BTreeMap<String,i64>)->laravel::Result<()>{
 for (file,expected) in files{
  let n=tx.query("UPDATE scope_files SET revision=revision+1 WHERE space=? AND term=? AND id=? AND revision=? AND archived=0").bind(space).bind(term).bind(file).bind(*expected).update().await?;
  laravel::abort_unless(n==1,409)?;
 }Ok(())
}
async fn context_exists(tx:&mut db::Transaction<'_>,space:&str,term:&str,id:&str)->laravel::Result<()>{
 laravel::abort_unless(tx.query("SELECT id FROM scoped_teaching_contexts WHERE space=? AND term=? AND id=?").bind(space).bind(term).bind(id).select_one().await?.is_some(),404)?;Ok(())
}
pub(super) async fn create_context(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ContextCreate=request.parse()?;let name=label(&input.name)?;let files=revisions(&input.files)?;
 laravel::abort_unless(input.rooms.len()<=100,422)?;
 let mut rooms=Vec::new();
 for room in &input.rooms{
  laravel::abort_unless(room.capacity.is_none_or(|v|(0..=1000000).contains(&v)),422)?;
  rooms.push((accounts::random(),label(&room.name)?,room.capacity));
 }
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  let tr=term_revision(tx,&input.term,true).await?;
  let (before,after)=check_files(tx,&input.space,&input.term,&files).await?;
  for file in files.keys(){
   laravel::abort_unless(tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND file=?").bind(&input.space).bind(&input.term).bind(file).select_one().await?.is_none(),409)?;
  }
  laravel::abort_unless(tr==input.expected_term_revision,409)?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;let id=accounts::random();
  tx.query("INSERT INTO scoped_teaching_contexts VALUES(?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(&name).insert().await?;
  for file in files.keys(){tx.query("INSERT INTO scoped_context_files VALUES(?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(file).insert().await?;}
  for (rid,name,capacity) in &rooms{tx.query("INSERT INTO scoped_context_rooms VALUES(?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(rid).bind(name).bind(*capacity).insert().await?;}
  bump_files(tx,&input.space,&input.term,&files).await?;
  let context=json!({"id":id,"name":name,"files":files.keys().collect::<Vec<_>>(),"rooms":rooms.iter().map(|(id,name,cap)|json!({"id":id,"name":name,"capacity":cap})).collect::<Vec<_>>(),"state":"draft"});
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"createTeachingContext",&id,json!({"files":before,"context":null}),json!({"files":after,"context":context})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"context":context}))
 }).await?;Ok(reply(v))
}
pub(super) async fn create_session(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:SessionCreate=request.parse()?;let files=revisions(&input.files)?;
 laravel::abort_unless((0..=6).contains(&input.day)&&(0..1440).contains(&input.start_minute)&&(1..=1440).contains(&input.end_minute)&&input.start_minute<input.end_minute,422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=term_revision(tx,&input.term,true).await?;
  let row=tx.query("SELECT capacity FROM scoped_offerings WHERE space=? AND term=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.offering).select_one().await?;
  laravel::abort_unless(row.is_some(),404)?;let capacity:Option<i64>=row.expect("offering").try_get("capacity")?;
  let rows=tx.query("SELECT file,seats FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(&input.space).bind(&input.term).bind(&input.offering).select().await?;
  laravel::abort_unless(!rows.is_empty(),409)?;
  let mut required=BTreeSet::new();let mut known=0_i64;let mut unknown=false;
  for row in rows{required.insert(row.try_get::<String>("file")?);let seats:Option<i64>=row.try_get("seats")?;known+=seats.unwrap_or(0);unknown|=seats.is_none();}
  required.insert(input.instructor_file.clone());
  for file in &required{
   laravel::abort_unless(tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? AND file=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(file).select_one().await?.is_some(),404)?;
  }
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  let (before,after)=check_files(tx,&input.space,&input.term,&files).await?;
  laravel::abort_unless(tx.query("SELECT id FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.instructor_file).bind(&input.instructor).select_one().await?.is_some(),404)?;
  let room=tx.query("SELECT capacity FROM scoped_context_rooms WHERE space=? AND term=? AND context=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.room).select_one().await?;
  laravel::abort_unless(room.is_some(),404)?;let room_capacity:Option<i64>=room.expect("room").try_get("capacity")?;
  laravel::abort_unless(room_capacity.is_none_or(|c|known<=c&&capacity.is_none_or(|v|v<=c)),422)?;
  laravel::abort_unless(tr==input.expected_term_revision&&rev==input.expected_revision,409)?;
  // Half-open occupied intervals: touching boundaries are allowed. No inferred identity from names.
  laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND day=? AND start_minute<? AND end_minute>? AND (instructor=? OR room=? OR offering=?) LIMIT 1").bind(&input.space).bind(&input.term).bind(&input.context).bind(input.day).bind(input.end_minute).bind(input.start_minute).bind(&input.instructor).bind(&input.room).bind(&input.offering).select_one().await?.is_none(),409)?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;let id=accounts::random();
  tx.query("INSERT INTO scoped_draft_sessions VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&id).bind(&input.offering).bind(&input.instructor_file).bind(&input.instructor).bind(&input.room).bind(input.day).bind(input.start_minute).bind(input.end_minute).insert().await?;
  bump_files(tx,&input.space,&input.term,&files).await?;
  let session=json!({"id":id,"context":input.context,"offering":input.offering,"instructorFile":input.instructor_file,"instructor":input.instructor,"room":input.room,"day":input.day,"startMinute":input.start_minute,"endMinute":input.end_minute,"occupiedMinutes":input.end_minute-input.start_minute,"capacityUnresolved":unknown||capacity.is_none()||room_capacity.is_none(),"state":"draft","publicationAllowed":false,"resourceBooking":false});
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"createDraftSession",&id,json!({"files":before,"session":null}),json!({"files":after,"session":session})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"session":session}))
 }).await?;Ok(reply(v))
}
pub(super) async fn sessions(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:SessionPage=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  laravel::abort_unless((1..=100).contains(&input.limit),422)?;
  if let Some(after)=&input.after{laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(after).select_one().await?.is_some(),422)?;}
  let rows=tx.query("SELECT id,offering,instructor_file,instructor,room,day,start_minute,end_minute FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND id>? ORDER BY id LIMIT ?").bind(&input.space).bind(&input.term).bind(&input.context).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for row in rows.iter().take(input.limit as usize){
   let start:i64=row.try_get("start_minute")?;let end:i64=row.try_get("end_minute")?;
   items.push(json!({"id":row.try_get::<String>("id")?,"offering":row.try_get::<String>("offering")?,"instructorFile":row.try_get::<String>("instructor_file")?,"instructor":row.try_get::<String>("instructor")?,"room":row.try_get::<String>("room")?,"day":row.try_get::<i64>("day")?,"startMinute":start,"endMinute":end,"occupiedMinutes":end-start}));
  }
  let total=tx.query("SELECT COALESCE(sum(end_minute-start_minute),0) FROM scoped_draft_sessions WHERE space=? AND term=? AND context=?").bind(&input.space).bind(&input.term).bind(&input.context).scalar::<i64>().await?.unwrap_or(0);
  let after=if more{items.last().expect("page")["id"].clone()}else{Value::Null};
  Ok(json!({"revision":rev,"termRevision":tr,"context":input.context,"items":items,"nextAfter":after,"totalPhysicalOccupiedMinutes":total,"publicationAllowed":false,"resourceBooking":false}))
 }).await?;Ok(reply(v))
}

#[tokio::test]
async fn explicit_context_draft_sessions_conflicts_and_single_occupancy()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true);
 app.command("migrate").await.assert_successful();app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
 let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"Term"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=|space:&str|json!({"space":space,"expectedRevision":1,"role":"manager","name":"Synthetic"});
 let m=post!(&root,"/scoped/v1/invite",invite(&a));m.assert_ok();let m=m.json();
 let manager=accounts::login_token(&app,m["username"].as_str().unwrap(),m["secret"].as_str().unwrap()).await;
 let other=post!(&root,"/scoped/v1/invite",invite(&b));other.assert_ok();let other=other.json();
 let other_token=accounts::login_token(&app,other["username"].as_str().unwrap(),other["secret"].as_str().unwrap()).await;
 let mut rev=2;
 let mut fs=Vec::new();
 for _ in 0..3{
  let f=post!(&manager,"/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":"File"}));f.assert_ok();rev+=1;fs.push(f.json()["file"]["id"].as_str().unwrap().to_owned());
 }
 let (f1,f2,f3)=(&fs[0],&fs[1],&fs[2]);
 let stamp=|f:&str,r:i64,fr:i64|json!({"space":a,"term":t,"file":f,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":fr});
 let mut cs=Vec::new();
 for f in &fs{
  let c=post!(&manager,"/scoped/v1/catalog/course/create",json!({"stamp":stamp(f,rev,1),"code":"001","name":"Course","theory100":150,"practical100":50}));c.assert_ok();rev+=1;cs.push(c.json()["course"]["id"].as_str().unwrap().to_owned());
 }
 let mut teachers=Vec::new();
 for (n,f) in [f1,f1,f3].into_iter().enumerate(){
  let fr=if n==1{3}else{2};
  let i=post!(&manager,"/scoped/v1/catalog/instructor/create",json!({"stamp":stamp(f,rev,fr),"name":"Same display name","appointment":"faculty","department":null,"external":false,"max100":null}));i.assert_ok();rev+=1;teachers.push(i.json()["instructor"]["id"].as_str().unwrap().to_owned());
 }
 let part=|f:&str,c:&str,fr:i64,kind:&str|json!({"file":f,"course":c,"expectedFileRevision":fr,"kind":kind,"seats":20,"coverage":"pending","approvalRef":null,"approver":null,"programLabel":"Program","cohortLabel":"Cohort"});
 let make=|r:i64,parts:Vec<Value>|json!({"space":a,"term":t,"expectedRevision":r,"expectedTermRevision":1,"capacity":50,"participants":parts});
 let one=post!(&manager,"/scoped/v1/offering/create",make(rev,vec![part(f1,&cs[0],4,"main"),part(f2,&cs[1],2,"equivalent")]));one.assert_ok();rev+=1;let one=one.json()["offering"]["id"].as_str().unwrap().to_owned();
 let two=post!(&manager,"/scoped/v1/offering/create",make(rev,vec![part(f2,&cs[1],3,"main")]));two.assert_ok();rev+=1;let two=two.json()["offering"]["id"].as_str().unwrap().to_owned();
 let three=post!(&manager,"/scoped/v1/offering/create",make(rev,vec![part(f3,&cs[2],3,"main")]));three.assert_ok();rev+=1;let three=three.json()["offering"]["id"].as_str().unwrap().to_owned();
 let fr=|f:&str,r:i64|json!({"file":f,"expectedFileRevision":r});
 let context_body=|r:i64,files:Vec<Value>|json!({"space":a,"term":t,"expectedRevision":r,"expectedTermRevision":1,"name":"Context","files":files,"rooms":[{"name":"Room A","capacity":60},{"name":"Room B","capacity":60},{"name":"Small","capacity":30}]});
 let ctx=post!(&manager,"/scoped/v1/teaching/context/create",context_body(rev,vec![fr(f1,5),fr(f2,4)]));ctx.assert_ok();rev+=1;let ctx=ctx.json()["context"].clone();
 let alt=post!(&manager,"/scoped/v1/teaching/context/create",context_body(rev,vec![fr(f3,4)]));alt.assert_ok();rev+=1;let alt=alt.json()["context"].clone();
 let cid=ctx["id"].as_str().unwrap();let aid=alt["id"].as_str().unwrap();
 let room1=ctx["rooms"][0]["id"].as_str().unwrap();let room2=ctx["rooms"][1]["id"].as_str().unwrap();let small=ctx["rooms"][2]["id"].as_str().unwrap();
 post!(&manager,"/scoped/v1/teaching/context/create",context_body(rev,vec![fr(f1,6)])).assert_status(409);
 let session=|r:i64,context:&str,offering:&str,teacher_file:&str,teacher:&str,room:&str,start:i64,end:i64,files:Vec<Value>|json!({"space":a,"term":t,"context":context,"expectedRevision":r,"expectedTermRevision":1,"offering":offering,"instructorFile":teacher_file,"instructor":teacher,"room":room,"day":0,"startMinute":start,"endMinute":end,"files":files});
 let first=session(rev,cid,&one,f1,&teachers[0],room1,480,570,vec![fr(f1,6),fr(f2,5)]);
 post!(&other_token,"/scoped/v1/teaching/session/create",first.clone()).assert_status(404);
 let mut bad=first.clone();bad["room"]=json!(small);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(422);
 let mut bad=first.clone();bad["files"]=json!([fr(f1,6)]);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(422);
 let mut bad=first.clone();bad["context"]=json!(aid);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(404);
 db.query("CREATE TRIGGER reject_teaching_event BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/teaching/session/create",first.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_teaching_event").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(0));
 post!(&manager,"/scoped/v1/teaching/session/create",first).assert_ok().assert_json(json!({"session":{"occupiedMinutes":90,"resourceBooking":false,"publicationAllowed":false}}));rev+=1;
 let conflict=|teacher:&str,room:&str,start:i64,end:i64|session(rev,cid,&two,f1,teacher,room,start,end,vec![fr(f1,7),fr(f2,6)]);
 post!(&manager,"/scoped/v1/teaching/session/create",conflict(&teachers[0],room2,500,600)).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/session/create",conflict(&teachers[1],room1,500,600)).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/session/create",conflict(&teachers[0],room1,570,630)).assert_ok();rev+=1;
 let altroom=alt["rooms"][0]["id"].as_str().unwrap();
 post!(&manager,"/scoped/v1/teaching/session/create",session(rev,aid,&three,f3,&teachers[2],altroom,480,570,vec![fr(f3,5)])).assert_ok();rev+=1;
 let page=|context:&str,after:Value|json!({"space":a,"term":t,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"limit":1,"after":after});
 let p=post!(&manager,"/scoped/v1/teaching/sessions",page(cid,Value::Null));p.assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":150}));let p=p.json();let after=p["nextAfter"].clone();assert!(!after.is_null());
 post!(&manager,"/scoped/v1/teaching/sessions",page(aid,after.clone())).assert_status(422);
 post!(&manager,"/scoped/v1/teaching/sessions",page(cid,after)).assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":150,"nextAfter":null}));
 post!(&manager,"/scoped/v1/teaching/sessions",page(aid,Value::Null)).assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":90}));
 post!(&other_token,"/scoped/v1/teaching/sessions",page(cid,Value::Null)).assert_status(404);
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(3));
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false);reopened.command("migrate").await.assert_successful();let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
 let manager=accounts::login_token(&reopened,m["username"].as_str().unwrap(),m["secret"].as_str().unwrap()).await;
 browser(&reopened,"/scoped/v1/teaching/sessions").cookie(SESSION_COOKIE,&manager).json(page(cid,Value::Null)).await.assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":150}));
 db.close().await;Ok(())
}
