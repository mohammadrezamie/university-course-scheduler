// Explicit draft teaching context, identity-scoped interval conflicts and capacity.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct FileRevision{pub(super) file:String,pub(super) expected_file_revision:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct RoomInput{name:String,capacity:Option<i64>,class:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ContextCreate{space:String,term:String,expected_revision:i64,expected_term_revision:i64,name:String,files:Vec<FileRevision>,rooms:Vec<RoomInput>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct SessionCreate{pub(super) space:String,pub(super) term:String,pub(super) context:String,pub(super) expected_revision:i64,pub(super) expected_term_revision:i64,pub(super) files:Vec<FileRevision>,pub(super) offering:String,pub(super) component:Option<String>,pub(super) instructor_file:String,pub(super) instructor:String,pub(super) room:String,pub(super) day:i64,pub(super) start_minute:i64,pub(super) end_minute:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct SessionEdit{id:String,expected_session_revision:i64,session:SessionCreate}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct SessionPage{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,limit:i64,after:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Eligible{file:String,course:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Window{day:i64,start_minute:i64,end_minute:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct RulesCreate{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,files:Vec<FileRevision>,instructor_file:String,instructor:String,eligible:Vec<Eligible>,availability:Vec<Window>,max_occupied_minutes:Option<i64>}

pub(super) fn covers(windows:&[(i64,i64,i64)],day:i64,start:i64,end:i64)->bool{
 let mut ranges=windows.iter().filter(|w|w.0==day).map(|w|(w.1,w.2)).collect::<Vec<_>>();
 ranges.sort_unstable();let mut reached=start;
 for (a,b) in ranges{
  if a>reached{break}
  reached=reached.max(b);
  if reached>=end{return true}
 }
 false
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct RulesRead{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,instructor_file:String,instructor:String}
async fn read_rule(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,instructor:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT eligible,availability,max_occupied_minutes FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(space).bind(term).bind(context).bind(file).bind(instructor).select_one().await?;
 Ok(if let Some(row)=row{
  json!({"context":context,"instructorFile":file,"instructor":instructor,"eligible":serde_json::from_str::<Value>(&row.try_get::<String>("eligible")?)?,"availability":serde_json::from_str::<Value>(&row.try_get::<String>("availability")?)?,"maxOccupiedMinutes":row.try_get::<Option<i64>>("max_occupied_minutes")?,"syntheticOnly":true})
 }else{Value::Null})
}
pub(super) async fn read_rules(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:RulesRead=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(tx.query("SELECT i.id FROM scoped_instructors i JOIN scoped_context_files f ON f.space=i.space AND f.term=i.term AND f.file=i.file WHERE i.space=? AND i.term=? AND f.context=? AND i.file=? AND i.id=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).select_one().await?.is_some(),404)?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let record=read_rule(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  Ok(json!({"revision":rev,"termRevision":tr,"rules":record,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn create_rules(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:RulesCreate=request.parse()?;
 save_rules(&token,&input,false).await
}
pub(super) async fn change_rules(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:RulesCreate=request.parse()?;
 save_rules(&token,&input,true).await
}
async fn save_rules(token:&str,input:&RulesCreate,change:bool)->laravel::Result<Response>{
 let files=revisions(&input.files)?;
 laravel::abort_unless(input.eligible.len()<=1000&&input.availability.len()<=200&&input.max_occupied_minutes.is_none_or(|v|(0..=10080).contains(&v)),422)?;
 let mut eligible=BTreeSet::new();
 for x in &input.eligible{laravel::abort_unless(eligible.insert((x.file.clone(),x.course.clone())),422)?;}
 let mut windows=BTreeSet::new();
 for w in &input.availability{
  laravel::abort_unless((0..=6).contains(&w.day)&&(0..1440).contains(&w.start_minute)&&(1..=1440).contains(&w.end_minute)&&w.start_minute<w.end_minute&&windows.insert((w.day,w.start_minute,w.end_minute)),422)?;
 }
 let windows=windows.into_iter().collect::<Vec<_>>();
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,token,&input.space).await?;
  context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=term_revision(tx,&input.term,true).await?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let mut required=BTreeSet::new();for row in rows{required.insert(row.try_get::<String>("file")?);}
  laravel::abort_unless(required.contains(&input.instructor_file),404)?;
  laravel::abort_unless(tx.query("SELECT id FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.instructor_file).bind(&input.instructor).select_one().await?.is_some(),404)?;
  for (file,course) in &eligible{
   laravel::abort_unless(required.contains(file),404)?;
   laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(file).bind(course).select_one().await?.is_some(),404)?;
  }
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  let (before,after)=check_files(tx,&input.space,&input.term,&files).await?;
  laravel::abort_unless(tr==input.expected_term_revision&&rev==input.expected_revision,409)?;
  let prior=read_rule(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let rules=json!({"context":input.context,"instructorFile":input.instructor_file,"instructor":input.instructor,"eligible":eligible,"availability":windows,"maxOccupiedMinutes":input.max_occupied_minutes,"syntheticOnly":true});
  let operation=if change{
   laravel::abort_unless(!prior.is_null(),404)?;
   laravel::abort_unless(prior!=rules,422)?;
   // Keep previously checked active sessions valid; never silently upgrade their
   // historical checked/known-limit flags or rewrite their audit.
   let active=tx.query("SELECT d.id,d.offering,d.day,d.start_minute,d.end_minute,d.rules_checked,d.occupied_limit_known,c.component FROM scoped_draft_sessions d LEFT JOIN scoped_session_components c ON c.space=d.space AND c.term=d.term AND c.context=d.context AND c.session=d.id WHERE d.space=? AND d.term=? AND d.context=? AND d.instructor_file=? AND d.instructor=? AND d.cancelled=0 ORDER BY d.id LIMIT 1001").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).select().await?;
   laravel::abort_unless(active.len()<=1000,422)?;
   let mut used=0_i64;
   for row in active{
    let day:i64=row.try_get("day")?;let start:i64=row.try_get("start_minute")?;let end:i64=row.try_get("end_minute")?;
    laravel::abort_unless(row.try_get::<i64>("rules_checked")?==1&&row.try_get::<i64>("occupied_limit_known")?==i64::from(input.max_occupied_minutes.is_some())&&covers(&windows,day,start,end),409)?;
    used+=end-start;
    let offering:String=row.try_get("offering")?;let component:Option<String>=row.try_get("component")?;
    let links=if let Some(component)=component{policy::links(tx,&input.space,&input.term,&offering,&component).await?}else{
     let rows=tx.query("SELECT file,course FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(&input.space).bind(&input.term).bind(&offering).select().await?;
     let mut links=Vec::new();for row in rows{links.push((row.try_get::<String>("file")?,row.try_get::<String>("course")?));}links
    };
    laravel::abort_unless(!links.is_empty()&&links.iter().all(|l|eligible.contains(l)),409)?;
   }
   laravel::abort_unless(input.max_occupied_minutes.is_none_or(|cap|used<=cap),409)?;
   let n=tx.query("UPDATE scoped_teacher_rules SET eligible=?,availability=?,max_occupied_minutes=? WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(serde_json::to_string(&eligible)?).bind(serde_json::to_string(&windows)?).bind(input.max_occupied_minutes).bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).update().await?;
   laravel::abort_unless(n==1,409)?;"changeDraftTeacherRules"
  }else{
   laravel::abort_unless(prior.is_null(),409)?;
   // Preserve the original create-only rule for historical unchecked sessions.
   laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND instructor=? LIMIT 1").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor).select_one().await?.is_none(),409)?;
   tx.query("INSERT INTO scoped_teacher_rules VALUES(?,?,?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).bind(serde_json::to_string(&eligible)?).bind(serde_json::to_string(&windows)?).bind(input.max_occupied_minutes).insert().await?;
   "createDraftTeacherRules"
  };
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;bump_files(tx,&input.space,&input.term,&files).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,operation,&input.instructor,json!({"files":before,"rules":prior}),json!({"files":after,"rules":rules})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"rules":rules,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
async fn teacher_checks(tx:&mut db::Transaction<'_>,input:&SessionCreate,excluding:&str)->laravel::Result<(bool,bool)>{
 let row=tx.query("SELECT eligible,availability,max_occupied_minutes FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).select_one().await?;
 let Some(row)=row else{return Ok((false,false))};
 let eligible:BTreeSet<(String,String)>=serde_json::from_str(&row.try_get::<String>("eligible")?)?;
 let windows:Vec<(i64,i64,i64)>=serde_json::from_str(&row.try_get::<String>("availability")?)?;
 let links=if let Some(component)=&input.component{
  tx.query("SELECT file,course FROM scoped_component_participations WHERE space=? AND term=? AND offering=? AND component=?").bind(&input.space).bind(&input.term).bind(&input.offering).bind(component).select().await?
 }else{
  tx.query("SELECT file,course FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(&input.space).bind(&input.term).bind(&input.offering).select().await?
 };
 laravel::abort_unless(!links.is_empty(),409)?;
 for link in links{
  let key=(link.try_get::<String>("file")?,link.try_get::<String>("course")?);
  laravel::abort_unless(eligible.contains(&key),422)?;
 }
 laravel::abort_unless(covers(&windows,input.day,input.start_minute,input.end_minute),422)?;
 let limit:Option<i64>=row.try_get("max_occupied_minutes")?;
 if let Some(cap)=limit{
  let used=tx.query("SELECT COALESCE(sum(end_minute-start_minute),0) FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND instructor=? AND cancelled=0 AND id<>?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor).bind(excluding).scalar::<i64>().await?.unwrap_or(0);
  laravel::abort_unless(used.checked_add(input.end_minute-input.start_minute).is_some_and(|v|v<=cap),422)?;
 }
 Ok((true,limit.is_some()))
}

pub(super) fn revisions(files:&[FileRevision])->laravel::Result<BTreeMap<String,i64>>{
 laravel::abort_unless((1..=100).contains(&files.len()),422)?;
 let mut map=BTreeMap::new();
 for f in files{laravel::abort_unless(map.insert(f.file.clone(),f.expected_file_revision).is_none(),422)?;}
 Ok(map)
}
pub(super) async fn term_revision(tx:&mut db::Transaction<'_>,term:&str,write:bool)->laravel::Result<i64>{
 let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(term).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
 laravel::abort_unless(!write||row.try_get::<i64>("archived")?==0,403)?;
 Ok(row.try_get("revision")?)
}
pub(super) async fn check_files(tx:&mut db::Transaction<'_>,space:&str,term:&str,files:&BTreeMap<String,i64>)->laravel::Result<(Vec<Value>,Vec<Value>)>{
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
pub(super) async fn bump_files(tx:&mut db::Transaction<'_>,space:&str,term:&str,files:&BTreeMap<String,i64>)->laravel::Result<()>{
 for (file,expected) in files{
  let n=tx.query("UPDATE scope_files SET revision=revision+1 WHERE space=? AND term=? AND id=? AND revision=? AND archived=0").bind(space).bind(term).bind(file).bind(*expected).update().await?;
  laravel::abort_unless(n==1,409)?;
 }Ok(())
}
pub(super) async fn context_exists(tx:&mut db::Transaction<'_>,space:&str,term:&str,id:&str)->laravel::Result<()>{
 laravel::abort_unless(tx.query("SELECT id FROM scoped_teaching_contexts WHERE space=? AND term=? AND id=?").bind(space).bind(term).bind(id).select_one().await?.is_some(),404)?;Ok(())
}
pub(super) async fn create_context(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ContextCreate=request.parse()?;let name=label(&input.name)?;let files=revisions(&input.files)?;
 laravel::abort_unless(input.rooms.len()<=100,422)?;
 let mut rooms=Vec::new();
 for room in &input.rooms{
  laravel::abort_unless(room.capacity.is_none_or(|v|(0..=1000000).contains(&v)),422)?;
  if let Some(class)=&room.class{rooms::check_class(class,room.capacity)?;}
  rooms.push((accounts::random(),label(&room.name)?,room.capacity,room.class.clone()));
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
  for (rid,name,capacity,class) in &rooms{tx.query("INSERT INTO scoped_context_rooms VALUES(?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(rid).bind(name).bind(*capacity).insert().await?;if let Some(class)=class{tx.query("INSERT INTO scoped_room_classes VALUES(?,?,?,?,?,1)").bind(&input.space).bind(&input.term).bind(&id).bind(rid).bind(class).insert().await?;}}
  bump_files(tx,&input.space,&input.term,&files).await?;
  let context=json!({"id":id,"name":name,"files":files.keys().collect::<Vec<_>>(),"rooms":rooms.iter().map(|(id,name,cap,class)|rooms::value(id,name,*cap,class.as_deref(),if class.is_some(){1}else{0})).collect::<Vec<_>>(),"state":"draft"});
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"createTeachingContext",&id,json!({"files":before,"context":null}),json!({"files":after,"context":context})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"context":context}))
 }).await?;Ok(reply(v))
}
pub(super) async fn create_session(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:SessionCreate=request.parse()?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{insert_session(tx,&token,&input).await}).await?;
 Ok(reply(v))
}
pub(super) async fn insert_session(tx:&mut db::Transaction<'_>,token:&str,input:&SessionCreate)->laravel::Result<Value>{
 save_session(tx,token,input,None,false).await
}
pub(super) async fn edit_session(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:SessionEdit=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{save_session(tx,&token,&input.session,Some((&input.id,input.expected_session_revision)),false).await}).await?;
 Ok(reply(v))
}
pub(super) async fn preview_session(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;
 let input:SessionCreate=request.parse()?;
 let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|{
  save_session(tx,&token,&input,None,true).await
 }).await?;
 Ok(reply(value))
}
// The edit preview uses the same validator and self-exclusion as the write, without acquiring the writer or mutating state.
pub(super) async fn preview_edit_session(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:SessionEdit=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{save_session(tx,&token,&input.session,Some((&input.id,input.expected_session_revision)),true).await}).await?;
 Ok(reply(v))
}
async fn save_session(tx:&mut db::Transaction<'_>,token:&str,input:&SessionCreate,edit:Option<(&str,i64)>,preview:bool)->laravel::Result<Value>{
 save_session_inner(tx,token,input,edit,preview,None,None).await
}
// A batch temporarily removes only its selected active rows from occupancy
// inside the same transaction. The original snapshots remain the audit source.
pub(super) async fn save_session_inner(tx:&mut db::Transaction<'_>,token:&str,input:&SessionCreate,edit:Option<(&str,i64)>,preview:bool,staged_prior:Option<Value>,restoration:Option<Value>)->laravel::Result<Value>{
 let staged=staged_prior.is_some();
 laravel::abort_unless(!staged||(edit.is_some()&&!preview),409)?;
 let files=revisions(&input.files)?;
 laravel::abort_unless((0..=6).contains(&input.day)&&(0..1440).contains(&input.start_minute)&&(1..=1440).contains(&input.end_minute)&&input.start_minute<input.end_minute,422)?;
  if !preview {writer(tx).await?;}
  let (actor,role,rev)=access(tx,token,&input.space).await?;
  context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=term_revision(tx,&input.term,true).await?;
  let prior=if let Some((id,sr))=edit{
   let old=if let Some(value)=staged_prior{value}else{lifecycle::session_value(tx,&input.space,&input.term,&input.context,id).await?};
   laravel::abort_unless(old["state"]=="draft",403)?;
   laravel::abort_unless(old["locked"]==false&&old["revision"]==sr&&sr<MAX_REV,409)?;
   // Stable academic/physical identity; edits change only assignment fields.
   laravel::abort_unless(old["offering"]==input.offering&&old["component"]==json!(input.component),422)?;
   laravel::abort_unless(old["instructorFile"]!=input.instructor_file||old["instructor"]!=input.instructor||old["room"]!=input.room||old["day"]!=input.day||old["startMinute"]!=input.start_minute||old["endMinute"]!=input.end_minute,422)?;
   old
  }else{Value::Null};
  let excluding=edit.map(|(id,_)|id).unwrap_or("");
  let row=tx.query("SELECT capacity,cancelled FROM scoped_offerings WHERE space=? AND term=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.offering).select_one().await?;
  laravel::abort_unless(row.is_some(),404)?;let row=row.expect("offering");laravel::abort_unless(row.try_get::<i64>("cancelled")?==0,403)?;let capacity:Option<i64>=row.try_get("capacity")?;
  let component_count=tx.query("SELECT count(*) FROM scoped_offering_components WHERE space=? AND term=? AND offering=?").bind(&input.space).bind(&input.term).bind(&input.offering).scalar::<i64>().await?.unwrap_or(0);
  if let Some(component)=&input.component{
   laravel::abort_unless(tx.query("SELECT id FROM scoped_offering_components WHERE space=? AND term=? AND offering=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.offering).bind(component).select_one().await?.is_some(),404)?;
  }else{laravel::abort_unless(component_count==0,422)?;}
  let rows=tx.query("SELECT file,seats FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(&input.space).bind(&input.term).bind(&input.offering).select().await?;
  laravel::abort_unless(!rows.is_empty(),409)?;
  let mut required=BTreeSet::new();let mut known=0_i64;let mut unknown=false;
  for row in rows{required.insert(row.try_get::<String>("file")?);let seats:Option<i64>=row.try_get("seats")?;known+=seats.unwrap_or(0);unknown|=seats.is_none();}
  required.insert(input.instructor_file.clone());
  if let Some(file)=prior["instructorFile"].as_str(){required.insert(file.to_owned());}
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
  laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND day=? AND cancelled=0 AND id<>? AND start_minute<? AND end_minute>? AND (instructor=? OR room=? OR offering=?) LIMIT 1").bind(&input.space).bind(&input.term).bind(&input.context).bind(input.day).bind(excluding).bind(input.end_minute).bind(input.start_minute).bind(&input.instructor).bind(&input.room).bind(&input.offering).select_one().await?.is_none(),409)?;
  let (rules_checked,limit_known)=teacher_checks(tx,input,excluding).await?;
  let policy_evidence=policy::check_session(tx,input,rules_checked,edit.map(|(id,_)|id)).await?;
  let choice_before=choices::review_change(tx,&input.space,&input.term,&input.context,None).await?;
  let choice_after=choices::review_change(tx,&input.space,&input.term,&input.context,Some((excluding,input))).await?;
  laravel::abort_unless(staged||!choices::worsens_upper(&choice_before,&choice_after),409)?;
  if preview {
   let commitment_impact=if let Some((id,_))=edit{Some(optimizer::review_commitment_change(tx,&input.space,&input.term,&input.context,Some((id,input))).await?)}else{None};
   return Ok(json!({
    "portfolioImpact":choices::repair_impact(&choice_before,&choice_after),
    "commitmentImpact":commitment_impact,"teachingChoiceReview":choice_after,
    "revision":rev,"termRevision":tr,"publicationAllowed":false,"resourceBooking":false,
    "capacityUnresolved":unknown||capacity.is_none()||room_capacity.is_none(),
    "eligibilityAvailabilityChecked":rules_checked,"occupiedLimitKnown":limit_known,
    "occupiedMinutes":input.end_minute-input.start_minute,
    "policyTiming":policy_evidence.map(|(_,_,_,body)|body)
   }));
  }
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;
  let (id,session_revision,operation)=if let Some((id,sr))=edit{
   let n=tx.query("UPDATE scoped_draft_sessions SET instructor_file=?,instructor=?,room=?,day=?,start_minute=?,end_minute=?,rules_checked=?,occupied_limit_known=?,revision=revision+1,cancelled=0 WHERE space=? AND term=? AND context=? AND id=? AND revision=? AND cancelled=? AND locked=0").bind(&input.instructor_file).bind(&input.instructor).bind(&input.room).bind(input.day).bind(input.start_minute).bind(input.end_minute).bind(i64::from(rules_checked)).bind(i64::from(limit_known)).bind(&input.space).bind(&input.term).bind(&input.context).bind(id).bind(sr).bind(i64::from(staged)).update().await?;
   laravel::abort_unless(n==1,409)?;(id.to_owned(),sr+1,"editDraftSession")
  }else{
   let id=accounts::random();
   tx.query("INSERT INTO scoped_draft_sessions(space,term,context,id,offering,instructor_file,instructor,room,day,start_minute,end_minute,rules_checked,occupied_limit_known) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&id).bind(&input.offering).bind(&input.instructor_file).bind(&input.instructor).bind(&input.room).bind(input.day).bind(input.start_minute).bind(input.end_minute).bind(i64::from(rules_checked)).bind(i64::from(limit_known)).insert().await?;
  if let Some(component)=&input.component{
   tx.query("INSERT INTO scoped_session_components VALUES(?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&id).bind(&input.offering).bind(component).insert().await?;
  }
   (id,1,"createDraftSession")
  };
  if let Some((rr,t,p,body))=&policy_evidence{
   tx.query("INSERT INTO scoped_session_policy VALUES(?,?,?,?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&id).bind(session_revision).bind(*rr).bind(*t).bind(*p).bind(serde_json::to_string(body)?).insert().await?;
  }
  bump_files(tx,&input.space,&input.term,&files).await?;
  let mut session=json!({"id":id,"context":input.context,"offering":input.offering,"component":input.component,"instructorFile":input.instructor_file,"instructor":input.instructor,"room":input.room,"day":input.day,"startMinute":input.start_minute,"endMinute":input.end_minute,"occupiedMinutes":input.end_minute-input.start_minute,"capacityUnresolved":unknown||capacity.is_none()||room_capacity.is_none(),"eligibilityAvailabilityChecked":rules_checked,"occupiedLimitKnown":limit_known,"officialWorkloadChecked":false,"state":"draft","revision":session_revision,"locked":false,"publicationAllowed":false,"resourceBooking":false});
  session["policyTiming"]=policy_evidence.map(|(_,_,_,body)|body).unwrap_or(Value::Null);
  let mut audit=json!({"files":after,"session":session,"teachingChoiceReview":choice_after});
  if let Some(source)=restoration{audit["restoration"]=source;}
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,operation,&id,json!({"files":before,"session":prior}),audit).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"session":session}))

}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct RepairChange{pub(super) id:String,pub(super) expected_session_revision:i64,pub(super) instructor_file:String,pub(super) instructor:String,pub(super) room:String,pub(super) day:i64,pub(super) start_minute:i64,pub(super) end_minute:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct RepairBatch{pub(super) space:String,pub(super) term:String,pub(super) context:String,pub(super) expected_revision:i64,pub(super) expected_term_revision:i64,pub(super) files:Vec<FileRevision>,pub(super) changes:Vec<RepairChange>}
pub(super) async fn preview_repair_batch(request:Request)->laravel::Result<Response>{
 repair_batch(request,true).await
}
pub(super) async fn apply_repair_batch(request:Request)->laravel::Result<Response>{
 repair_batch(request,false).await
}
async fn repair_batch(request:Request,preview:bool)->laravel::Result<Response>{
 let token=session(&request)?;let input:RepairBatch=request.parse()?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|execute_repair_batch(tx,&token,&input,preview,None).await).await?;
 Ok(reply(v))
}

// Historical corrections and manual repairs share the same staged swap and audit logic.
pub(super) async fn execute_repair_batch(tx:&mut db::Transaction<'_>,token:&str,input:&RepairBatch,preview:bool,restoration:Option<Value>)->laravel::Result<Value>{
 laravel::abort_unless((2..=8).contains(&input.changes.len()),422)?;
 let mut pins=revisions(&input.files)?;
  writer(tx).await?;
  let (_,role,rev)=access(tx,token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"|"representative"),403)?;
  context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=term_revision(tx,&input.term,true).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let required=rows.iter().map(|r|r.try_get::<String>("file")).collect::<Result<BTreeSet<_>,_>>()?;
  laravel::abort_unless(pins.keys().eq(required.iter()),422)?;
  check_files(tx,&input.space,&input.term,&pins).await?;
  let mut seen=BTreeSet::new();let mut snapshots=Vec::new();
  for c in &input.changes{
   laravel::abort_unless(seen.insert(c.id.clone())&&required.contains(&c.instructor_file),422)?;
   let old=lifecycle::session_value(tx,&input.space,&input.term,&input.context,&c.id).await?;
   laravel::abort_unless(old["state"]=="draft"&&old["locked"]==false&&old["revision"]==c.expected_session_revision,409)?;
   snapshots.push(old);
  }
  let commitments_before=optimizer::current_commitments(tx,&input.space,&input.term,&input.context).await?;
  let choices_before=choices::review_change(tx,&input.space,&input.term,&input.context,None).await?;
  if preview{tx.query("SAVEPOINT repair_preview").statement().await?;}
  // Stage all rows before validation so swaps do not collide with their own
  // old occupancy. All rows are restored or the entire transaction rolls back.
  for c in &input.changes{
   let n=tx.query("UPDATE scoped_draft_sessions SET cancelled=1 WHERE space=? AND term=? AND context=? AND id=? AND revision=? AND cancelled=0 AND locked=0").bind(&input.space).bind(&input.term).bind(&input.context).bind(&c.id).bind(c.expected_session_revision).update().await?;
   laravel::abort_unless(n==1,409)?;
  }
  let mut next=rev;let mut results=Vec::new();
  for (c,old) in input.changes.iter().zip(snapshots){
   let offering=old["offering"].as_str().expect("offering").to_owned();
   let component=old["component"].as_str().map(str::to_owned);
   let rows=tx.query("SELECT file FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(&input.space).bind(&input.term).bind(&offering).select().await?;
   let mut affected=rows.iter().map(|r|r.try_get::<String>("file")).collect::<Result<BTreeSet<_>,_>>()?;
   affected.insert(old["instructorFile"].as_str().expect("file").to_owned());affected.insert(c.instructor_file.clone());
   laravel::abort_unless(affected.iter().all(|f|pins.contains_key(f)),422)?;
   let files=affected.iter().map(|f|FileRevision{file:f.clone(),expected_file_revision:pins[f]}).collect();
   let session=SessionCreate{space:input.space.clone(),term:input.term.clone(),context:input.context.clone(),expected_revision:next,expected_term_revision:tr,files,offering,component,instructor_file:c.instructor_file.clone(),instructor:c.instructor.clone(),room:c.room.clone(),day:c.day,start_minute:c.start_minute,end_minute:c.end_minute};
   let result=save_session_inner(tx,token,&session,Some((&c.id,c.expected_session_revision)),false,Some(old),restoration.clone()).await?;
   next=result["revision"].as_i64().expect("revision");
   for f in affected{*pins.get_mut(&f).expect("pin")+=1;}
   results.push(result["session"].clone());
  }
  let commitments_after=optimizer::current_commitments(tx,&input.space,&input.term,&input.context).await?;
  let choices_after=choices::review_change(tx,&input.space,&input.term,&input.context,None).await?;
  let portfolio_impact=choices::repair_impact(&choices_before,&choices_after);
  laravel::abort_unless(portfolio_impact["worsens"]==false,409)?;
  let (worsens,improves)=optimizer::commitment_delta(&commitments_before,&commitments_after);
  laravel::abort_unless(!worsens,409)?;
  let files=pins.iter().map(|(file,revision)|json!({"file":file,"revision":revision})).collect::<Vec<_>>();
  if preview{tx.query("ROLLBACK TO SAVEPOINT repair_preview").statement().await?;tx.query("RELEASE SAVEPOINT repair_preview").statement().await?;}
  Ok(json!({"revision":if preview{rev}else{next},"termRevision":tr,"preview":preview,"resultRevision":next,"resultFiles":files,"sessions":results,"portfolioImpact":portfolio_impact,"teachingChoiceReview":choices_after,"commitmentImpact":{"before":commitments_before,"after":commitments_after,"worsens":false,"improves":improves},"publicationAllowed":false,"resourceBooking":false}))
}
// Recompute mutable teacher rules and policy against the entire active context,
// independently of historical checked flags and current page. Never mutate evidence.
pub(super) async fn schedule_review(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str)->laravel::Result<Value>{
 let rows=tx.query("SELECT d.id,d.offering,d.instructor_file,d.instructor,d.room,d.day,d.start_minute,d.end_minute,c.component FROM scoped_draft_sessions d LEFT JOIN scoped_session_components c ON c.space=d.space AND c.term=d.term AND c.context=d.context AND c.session=d.id WHERE d.space=? AND d.term=? AND d.context=? AND d.cancelled=0 ORDER BY d.id LIMIT 1001").bind(space).bind(term).bind(context).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;
 let mut rules=BTreeMap::new();let mut used=BTreeMap::<(String,String),i64>::new();let mut facts=Vec::new();
 for row in rows{
  let key=(row.try_get::<String>("instructor_file")?,row.try_get::<String>("instructor")?);
  let start:i64=row.try_get("start_minute")?;let end:i64=row.try_get("end_minute")?;
  *used.entry(key.clone()).or_default()+=end-start;
  if !rules.contains_key(&key){
   let rule=tx.query("SELECT eligible,availability,max_occupied_minutes FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(space).bind(term).bind(context).bind(&key.0).bind(&key.1).select_one().await?;
   let rule=if let Some(row)=rule{Some((serde_json::from_str::<BTreeSet<(String,String)>>(&row.try_get::<String>("eligible")?)?,serde_json::from_str::<Vec<(i64,i64,i64)>>(&row.try_get::<String>("availability")?)?,row.try_get::<Option<i64>>("max_occupied_minutes")?))}else{None};
   rules.insert(key.clone(),rule);
  }
  let offering:String=row.try_get("offering")?;let component:Option<String>=row.try_get("component")?;
  let links=if let Some(component)=component{policy::links(tx,space,term,&offering,&component).await?}else{
   let rows=tx.query("SELECT file,course FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(space).bind(term).bind(&offering).select().await?;
   let mut links=Vec::new();for row in rows{links.push((row.try_get::<String>("file")?,row.try_get::<String>("course")?));}links
  };
  facts.push((row.try_get::<String>("id")?,key,offering,row.try_get::<String>("room")?,row.try_get::<i64>("day")?,start,end,links));
 }
 let mut issues=BTreeMap::<String,BTreeSet<String>>::new();
 for (i,(id,key,offering,room,day,start,end,links)) in facts.iter().enumerate(){
  let codes=issues.entry(id.clone()).or_default();
  match &rules[key]{
   None=>{codes.insert("teacher-rules-unknown".into());},
   Some((eligible,windows,cap))=>{
    if links.is_empty()||!links.iter().all(|l|eligible.contains(l)){codes.insert("teacher-ineligible".into());}
    if !covers(windows,*day,*start,*end){codes.insert("teacher-unavailable".into());}
    match cap{None=>{codes.insert("occupied-limit-unknown".into());},Some(cap) if used[key]>*cap=>{codes.insert("occupied-limit-exceeded".into());},_=>{}}
   }
  }
  for (j,(_,other_key,other_offering,other_room,other_day,other_start,other_end,_)) in facts.iter().enumerate(){
   if i==j||day!=other_day||start>=other_end||end<=other_start{continue}
   if key==other_key{codes.insert("teacher-overlap".into());}
   if room==other_room{codes.insert("room-overlap".into());}
   if offering==other_offering{codes.insert("offering-overlap".into());}
  }
 }
 let mut policy_status="not-configured";
 if let Some(p)=policy::load(tx,space,term,context).await?{
  let stale=tx.query("SELECT s.id FROM scoped_draft_sessions s LEFT JOIN scoped_session_components c ON c.space=s.space AND c.term=s.term AND c.context=s.context AND c.session=s.id LEFT JOIN scoped_session_policy e ON e.space=s.space AND e.term=s.term AND e.context=s.context AND e.session=s.id AND e.evidence_revision=(SELECT max(v.evidence_revision) FROM scoped_session_policy v WHERE v.space=s.space AND v.term=s.term AND v.context=s.context AND v.session=s.id) WHERE s.space=? AND s.term=? AND s.context=? AND s.cancelled=0 AND (c.component IS NULL OR e.policy_revision IS NULL OR e.policy_revision<>?) ORDER BY s.id LIMIT 1001").bind(space).bind(term).bind(context).bind(p.revision).select().await?;
  if stale.is_empty(){
   let current=policy::active(tx,space,term,context,&p).await?;
   for item in policy::review_active(tx,space,term,&p,&current).await?{
    let id=item["session"].as_str().expect("session").to_owned();
    for code in item["codes"].as_array().expect("codes"){issues.entry(id.clone()).or_default().insert(code.as_str().expect("code").to_owned());}
   }
   policy_status="checked";
  }else{
   policy_status="incomplete-evidence";
   for row in stale{issues.entry(row.try_get("id")?).or_default().insert("policy-evidence-stale".into());}
  }
 }
 let issues=issues.into_iter().filter(|(_,codes)|!codes.is_empty()).map(|(session,codes)|json!({"session":session,"codes":codes})).collect::<Vec<_>>();
 Ok(json!({"checkedSessions":facts.len(),"policyStatus":policy_status,"issues":issues,"valid":issues.is_empty()&&policy_status=="checked","publicationAllowed":false}))
}
pub(super) async fn sessions(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:SessionPage=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  laravel::abort_unless((1..=100).contains(&input.limit),422)?;
  if let Some(after)=&input.after{laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(after).select_one().await?.is_some(),422)?;}
  let rows=tx.query("SELECT id,offering,instructor_file,instructor,room,day,start_minute,end_minute,rules_checked,occupied_limit_known,cancelled,locked,revision,(SELECT c.component FROM scoped_session_components c WHERE c.space=scoped_draft_sessions.space AND c.term=scoped_draft_sessions.term AND c.context=scoped_draft_sessions.context AND c.session=scoped_draft_sessions.id) AS component FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND id>? ORDER BY id LIMIT ?").bind(&input.space).bind(&input.term).bind(&input.context).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for row in rows.iter().take(input.limit as usize){
   let start:i64=row.try_get("start_minute")?;let end:i64=row.try_get("end_minute")?;
   let mut item=json!({"id":row.try_get::<String>("id")?,"offering":row.try_get::<String>("offering")?,"component":row.try_get::<Option<String>>("component")?,"instructorFile":row.try_get::<String>("instructor_file")?,"instructor":row.try_get::<String>("instructor")?,"room":row.try_get::<String>("room")?,"day":row.try_get::<i64>("day")?,"startMinute":start,"endMinute":end,"occupiedMinutes":end-start,"eligibilityAvailabilityChecked":row.try_get::<i64>("rules_checked")?==1,"occupiedLimitKnown":row.try_get::<i64>("occupied_limit_known")?==1,"officialWorkloadChecked":false,"state":if row.try_get::<i64>("cancelled")?==1{"cancelled"}else{"draft"},"locked":row.try_get::<i64>("locked")?==1,"revision":row.try_get::<i64>("revision")?});
   let sid:String=row.try_get("id")?;item["policyTiming"]=policy::evidence(tx,&input.space,&input.term,&input.context,&sid).await?;items.push(item);
  }
  let total=tx.query("SELECT COALESCE(sum(end_minute-start_minute),0) FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND cancelled=0").bind(&input.space).bind(&input.term).bind(&input.context).scalar::<i64>().await?.unwrap_or(0);
  let after=if more{items.last().expect("page")["id"].clone()}else{Value::Null};
  let commitments=if input.after.is_none(){Some(optimizer::current_commitments(tx,&input.space,&input.term,&input.context).await?)}else{None};
  let choices=if input.after.is_none(){Some(choices::review_change(tx,&input.space,&input.term,&input.context,None).await?)}else{None};
  let review=if input.after.is_none(){Some(schedule_review(tx,&input.space,&input.term,&input.context).await?)}else{None};
  Ok(json!({"revision":rev,"termRevision":tr,"context":input.context,"commitmentReview":commitments,"teachingChoiceReview":choices,"scheduleReview":review,"items":items,"nextAfter":after,"totalPhysicalOccupiedMinutes":total,"publicationAllowed":false,"resourceBooking":false}))
 }).await?;Ok(reply(v))
}

#[cfg(test)]
#[tokio::test]
async fn explicit_context_draft_sessions_conflicts_and_single_occupancy()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
 app.command("migrate").await.assert_successful();app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
 let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"Term"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=|space:&str|json!({"space":space,"expectedRevision":1,"role":"manager","name":"Synthetic"});
 let m=post!(&root,"/scoped/v1/invite",invite(&a));m.assert_ok();let m=m.json();
 let manager=auth::fixture_accept_login(&app,&m).await;
 let other=post!(&root,"/scoped/v1/invite",invite(&b));other.assert_ok();let other=other.json();
 let other_token=auth::fixture_accept_login(&app,&other).await;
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
 let rules=|r:i64,f1r:i64,f2r:i64,teacher:&str,eligible:Vec<Value>,cap:Option<i64>|json!({"space":a,"term":t,"context":cid,"expectedRevision":r,"expectedTermRevision":1,"files":[fr(f1,f1r),fr(f2,f2r)],"instructorFile":f1,"instructor":teacher,"eligible":eligible,"availability":[{"day":0,"startMinute":480,"endMinute":540},{"day":0,"startMinute":540,"endMinute":720}],"maxOccupiedMinutes":cap});
 let eligible=vec![json!({"file":f1,"course":cs[0]}),json!({"file":f2,"course":cs[1]})];
 let rule=rules(rev,6,5,&teachers[0],eligible.clone(),Some(150));
 post!(&other_token,"/scoped/v1/teaching/rules/create",rule.clone()).assert_status(404);
 let mut bad=rule.clone();bad["eligible"][1]["file"]=json!(f3);post!(&manager,"/scoped/v1/teaching/rules/create",bad).assert_status(404);
 let saved=post!(&manager,"/scoped/v1/teaching/rules/create",rule);saved.assert_ok();saved.assert_json(json!({"revision":rev+1,"termRevision":1,"publicationAllowed":false}));rev+=1;
 // Teacher 2 is explicitly eligible for one course only, and has zero occupied-minute budget.
 post!(&manager,"/scoped/v1/teaching/rules/create",rules(rev,7,6,&teachers[1],vec![eligible[0].clone()],Some(0))).assert_ok();rev+=1;
 let first=session(rev,cid,&one,f1,&teachers[0],room1,480,570,vec![fr(f1,8),fr(f2,7)]);
 let mut bad=first.clone();bad["startMinute"]=json!(470);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(422);
 let mut bad=first.clone();bad["instructor"]=json!(teachers[1]);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(422);
 post!(&other_token,"/scoped/v1/teaching/session/create",first.clone()).assert_status(404);
 let mut bad=first.clone();bad["room"]=json!(small);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(422);
 let mut bad=first.clone();bad["files"]=json!([fr(f1,8)]);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(422);
 let mut bad=first.clone();bad["context"]=json!(aid);post!(&manager,"/scoped/v1/teaching/session/create",bad).assert_status(404);
 db.query("CREATE TRIGGER reject_teaching_event BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/teaching/session/create",first.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_teaching_event").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(0));
 let first_created=post!(&manager,"/scoped/v1/teaching/session/create",first);first_created.assert_ok().assert_json(json!({"session":{"occupiedMinutes":90,"eligibilityAvailabilityChecked":true,"occupiedLimitKnown":true,"officialWorkloadChecked":false,"resourceBooking":false,"publicationAllowed":false}}));rev+=1;
 let sid=first_created.json()["session"]["id"].as_str().unwrap().to_owned();
 // A room cannot be reduced below its live offering, even if the category permits it.
 let change=json!({"space":a,"term":t,"context":cid,"room":room1,"expectedRevision":rev,"expectedTermRevision":1,"files":[fr(f1,9),fr(f2,8)],"expectedRoomRevision":0,"class":"medium","capacity":45,"confirmed":true});
 post!(&other_token,"/scoped/v1/teaching/room/change",change.clone()).assert_status(404);
 post!(&manager,"/scoped/v1/teaching/room/change",change.clone()).assert_status(409);
 let mut bad=change.clone();bad["capacity"]=json!(46);post!(&manager,"/scoped/v1/teaching/room/change",bad).assert_status(422);
 let mut bad=change;bad["confirmed"]=json!(false);post!(&manager,"/scoped/v1/teaching/room/change",bad).assert_status(422);
 let conflict=|teacher:&str,room:&str,start:i64,end:i64|session(rev,cid,&two,f1,teacher,room,start,end,vec![fr(f1,9),fr(f2,8)]);
 post!(&manager,"/scoped/v1/teaching/session/create",conflict(&teachers[0],room2,500,600)).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/session/create",conflict(&teachers[1],room1,500,600)).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/session/create",conflict(&teachers[0],room1,570,630)).assert_ok();rev+=1;
 post!(&manager,"/scoped/v1/teaching/session/create",session(rev,cid,&two,f1,&teachers[0],room2,630,631,vec![fr(f1,10),fr(f2,9)])).assert_status(422);
 // A preview excludes only the edited session and never writes an audit event or changes the session.
 let edit=json!({"id":sid,"expectedSessionRevision":1,"session":session(rev,cid,&one,f1,&teachers[0],room1,630,720,vec![fr(f1,10),fr(f2,9)])});
 let events=db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?;
 post!(&manager,"/scoped/v1/teaching/session/edit-preview",edit.clone()).assert_ok().assert_json(json!({"revision":rev,"occupiedMinutes":90,"publicationAllowed":false}));
 post!(&other_token,"/scoped/v1/teaching/session/edit-preview",edit.clone()).assert_status(404);
 let mut stale=edit.clone();stale["expectedSessionRevision"]=json!(2);post!(&manager,"/scoped/v1/teaching/session/edit-preview",stale).assert_status(409);
 let mut conflict=edit.clone();conflict["session"]["startMinute"]=json!(540);conflict["session"]["endMinute"]=json!(630);post!(&manager,"/scoped/v1/teaching/session/edit-preview",conflict).assert_status(409);
 let mut unavailable=edit.clone();unavailable["session"]["day"]=json!(1);post!(&manager,"/scoped/v1/teaching/session/edit-preview",unavailable).assert_status(422);
 assert_eq!(db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?,events);
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE id=? AND revision=1 AND day=0 AND start_minute=480 AND end_minute=570").bind(&sid).scalar::<i64>().await?,Some(1));
 let altroom=alt["rooms"][0]["id"].as_str().unwrap();
 post!(&manager,"/scoped/v1/teaching/session/create",session(rev,aid,&three,f3,&teachers[2],altroom,480,570,vec![fr(f3,5)])).assert_ok().assert_json(json!({"session":{"eligibilityAvailabilityChecked":false,"occupiedLimitKnown":false,"officialWorkloadChecked":false}}));rev+=1;
 let page=|context:&str,after:Value|json!({"space":a,"term":t,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"limit":1,"after":after});
 let p=post!(&manager,"/scoped/v1/teaching/sessions",page(cid,Value::Null));p.assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":150,"scheduleReview":{"checkedSessions":2,"policyStatus":"not-configured","issues":[],"valid":false}}));let p=p.json();let after=p["nextAfter"].clone();assert!(!after.is_null());
 // Deliberately inject drift in the isolated synthetic database only, to verify
 // current review does not trust historical rules_checked flags or visible page.
 let events_before=db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?;
 db.query("UPDATE scoped_teacher_rules SET availability=?,max_occupied_minutes=? WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind("[[0,480,570]]").bind(90_i64).bind(&a).bind(&t).bind(cid).bind(f1).bind(&teachers[0]).update().await?;
 let drift=post!(&manager,"/scoped/v1/teaching/sessions",page(cid,Value::Null));drift.assert_ok();let drift=drift.json();
 assert_eq!(drift["scheduleReview"]["checkedSessions"],2);
 let issues=drift["scheduleReview"]["issues"].as_array().expect("issues");
 assert_eq!(issues.len(),2);
 assert!(issues.iter().all(|i|i["codes"].as_array().expect("codes").contains(&json!("occupied-limit-exceeded"))));
 assert_eq!(issues.iter().filter(|i|i["codes"].as_array().expect("codes").contains(&json!("teacher-unavailable"))).count(),1);
 assert_eq!(db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?,events_before);
 db.query("UPDATE scoped_teacher_rules SET availability=?,max_occupied_minutes=? WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind("[[0,480,540],[0,540,720]]").bind(150_i64).bind(&a).bind(&t).bind(cid).bind(f1).bind(&teachers[0]).update().await?;
 post!(&manager,"/scoped/v1/teaching/sessions",page(cid,Value::Null)).assert_ok().assert_json(json!({"scheduleReview":{"checkedSessions":2,"issues":[]}}));
 post!(&manager,"/scoped/v1/teaching/sessions",page(aid,after.clone())).assert_status(422);
 post!(&manager,"/scoped/v1/teaching/sessions",page(cid,after)).assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":150,"nextAfter":null}));
 post!(&manager,"/scoped/v1/teaching/sessions",page(aid,Value::Null)).assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":90,"scheduleReview":{"checkedSessions":1,"policyStatus":"not-configured","valid":false,"issues":[{"codes":["teacher-rules-unknown"]}]}}));
 post!(&other_token,"/scoped/v1/teaching/sessions",page(cid,Value::Null)).assert_status(404);
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(3));
 let progress=|file:&str,r:i64,fr:i64|json!({"stamp":stamp(file,r,fr),"limit":10});
 post!(&manager,"/scoped/v1/demand/page",progress(f1,rev,10)).assert_ok().assert_json(json!({"items":[{"id":cs[0],"draftGroups":1,"groupsWithDraftSession":1,"fulfilledGroups":null}]}));
 post!(&manager,"/scoped/v1/demand/page",progress(f2,rev,9)).assert_ok().assert_json(json!({"items":[{"id":cs[1],"draftGroups":2,"groupsWithDraftSession":2,"fulfilledGroups":null}]}));
 post!(&manager,"/scoped/v1/teaching/session/create",session(rev,aid,&three,f3,&teachers[2],altroom,570,630,vec![fr(f3,6)])).assert_ok();
 let final_rev=rev+1;
 post!(&manager,"/scoped/v1/demand/page",progress(f3,final_rev,7)).assert_ok().assert_json(json!({"items":[{"id":cs[2],"draftGroups":1,"groupsWithDraftSession":1,"groupsWithoutDraftSession":0,"fulfilledGroups":null}]}));
 let commitment=json!({"space":a,"term":t,"context":cid,"expectedRevision":final_rev,"expectedTermRevision":1,"files":[fr(f1,10),fr(f2,9)],"instructorFile":f1,"instructor":teachers[0],"courseFile":f1,"course":cs[0],"expectedCommitmentRevision":0,"groupCount":3,"fixedSlots":[{"group":1,"day":0,"startMinute":480,"endMinute":570}]});
 post!(&other_token,"/scoped/v1/teaching/commitments/save",commitment.clone()).assert_status(404);
 let mut invalid=commitment.clone();invalid["fixedSlots"][0]["group"]=json!(4);post!(&manager,"/scoped/v1/teaching/commitments/save",invalid).assert_status(422);
 post!(&manager,"/scoped/v1/teaching/commitments/save",commitment.clone()).assert_ok().assert_json(json!({"commitment":{"groupCount":3,"active":true,"revision":1},"solverEnforced":false}));
 post!(&manager,"/scoped/v1/teaching/commitments/save",commitment).assert_status(409);
 let final_rev=final_rev+1;
 let audit_before=db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?;
 // The two authorized editors must derive the same live diagnostics after rule drift.
 let read_promises=json!({"space":a,"term":t,"context":cid,"expectedRevision":final_rev,"expectedTermRevision":1,"instructorFile":f1,"instructor":teachers[0]});
 db.query("UPDATE scoped_teacher_rules SET availability=?,max_occupied_minutes=? WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind("[[0,600,720]]").bind(60_i64).bind(&a).bind(&t).bind(cid).bind(f1).bind(&teachers[0]).update().await?;
 for path in ["/scoped/v1/teaching/choices/read","/scoped/v1/teaching/commitments/read"]{
  post!(&other_token,path,read_promises.clone()).assert_status(404);
  let response=post!(&manager,path,read_promises.clone());response.assert_ok();
  assert_eq!(response.json()["warnings"],json!(["commitment-outside-availability","fixed-commitments-exceed-time-cap"]));
 }
 db.query("UPDATE scoped_teacher_rules SET availability=?,max_occupied_minutes=? WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind("[[0,480,540],[0,540,720]]").bind(150_i64).bind(&a).bind(&t).bind(cid).bind(f1).bind(&teachers[0]).update().await?;
 post!(&manager,"/scoped/v1/teaching/commitments/read",read_promises).assert_ok().assert_json(json!({"warnings":[]}));
 let repair=json!({"id":sid,"expectedSessionRevision":1,"session":session(final_rev,cid,&one,f1,&teachers[0],room1,630,720,vec![fr(f1,11),fr(f2,10)])});
 post!(&manager,"/scoped/v1/teaching/session/edit-preview",repair.clone()).assert_ok().assert_json(json!({"commitmentImpact":{"worsens":true,"improves":false,"before":[{"assignedGroups":1,"matchedFixedGroups":1}],"after":[{"assignedGroups":1,"matchedFixedGroups":0}]}}));
 post!(&other_token,"/scoped/v1/teaching/session/edit-preview",repair).assert_status(404);
 // A room-only replacement preserves a fixed commitment; an undersized room
 // and a teacher without adequate eligibility/workload are not feasible repairs.
 let room_repair=json!({"id":sid,"expectedSessionRevision":1,"session":session(final_rev,cid,&one,f1,&teachers[0],room2,480,570,vec![fr(f1,11),fr(f2,10)])});
 post!(&manager,"/scoped/v1/teaching/session/edit-preview",room_repair.clone()).assert_ok().assert_json(json!({"commitmentImpact":{"worsens":false,"improves":false,"after":[{"assignedGroups":1,"matchedFixedGroups":1}]}}));
 let mut undersized=room_repair.clone();undersized["session"]["room"]=json!(small);post!(&manager,"/scoped/v1/teaching/session/edit-preview",undersized).assert_status(422);
 let mut instructor_repair=room_repair;instructor_repair["session"]["instructor"]=json!(teachers[1]);post!(&manager,"/scoped/v1/teaching/session/edit-preview",instructor_repair).assert_status(422);
 let second_id=db.query("SELECT id FROM scoped_draft_sessions WHERE context=? AND offering=? AND cancelled=0").bind(cid).bind(&two).scalar::<String>().await?.expect("second session");
 let change=|id:&str,start:i64,end:i64|json!({"id":id,"expectedSessionRevision":1,"instructorFile":f1,"instructor":teachers[0],"room":room1,"day":0,"startMinute":start,"endMinute":end});
 let mut swap=json!({"space":a,"term":t,"context":cid,"expectedRevision":final_rev,"expectedTermRevision":1,"files":[fr(f1,11),fr(f2,10)],"changes":[change(&sid,570,630),change(&second_id,480,570)]});
 post!(&other_token,"/scoped/v1/teaching/repair/preview",swap.clone()).assert_status(404);
 // Even a collision-free swap must not break the fixed promise.
 post!(&manager,"/scoped/v1/teaching/repair/preview",swap.clone()).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/repair/apply",swap.clone()).assert_status(409);
 assert_eq!(db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?,audit_before);
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE id=? AND revision=1 AND start_minute=480 AND end_minute=570").bind(&sid).scalar::<i64>().await?,Some(1));
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(4));
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
 let manager=auth::fixture_login(&reopened,&m).await;
 browser(&reopened,"/scoped/v1/teaching/sessions").cookie(SESSION_COOKIE,&manager).json(json!({"space":a,"term":t,"context":cid,"expectedRevision":final_rev,"expectedTermRevision":1,"limit":1})).await.assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":150,"commitmentReview":[{"requiredGroups":3,"assignedGroups":1,"remainingGroups":2,"satisfied":false}]}));
 browser(&reopened,"/scoped/v1/teaching/commitments/read").cookie(SESSION_COOKIE,&manager).json(json!({"space":a,"term":t,"context":cid,"expectedRevision":final_rev,"expectedTermRevision":1,"instructorFile":f1,"instructor":teachers[0]})).await.assert_ok().assert_json(json!({"items":[{"groupCount":3,"active":true,"revision":1}],"solverEnforced":false}));
 browser(&reopened,"/scoped/v1/teaching/commitments/save").cookie(SESSION_COOKIE,&manager).json(json!({"space":a,"term":t,"context":cid,"expectedRevision":final_rev,"expectedTermRevision":1,"files":[fr(f1,11),fr(f2,10)],"instructorFile":f1,"instructor":teachers[0],"courseFile":f1,"course":cs[0],"expectedCommitmentRevision":1,"groupCount":0,"fixedSlots":[]})).await.assert_ok().assert_json(json!({"commitment":{"groupCount":0,"active":false,"revision":2}}));
 swap["expectedRevision"]=json!(final_rev+1);swap["files"]=json!([fr(f1,12),fr(f2,11)]);
 let before=db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?;
 macro_rules! batch {($route:expr,$body:expr)=>{browser(&reopened,$route).cookie(SESSION_COOKIE,&manager).json($body).await};}
 let mut stale=swap.clone();stale["changes"][0]["expectedSessionRevision"]=json!(2);batch!("/scoped/v1/teaching/repair/preview",stale).assert_status(409);
 let mut duplicate=swap.clone();duplicate["changes"][1]["id"]=json!(sid);batch!("/scoped/v1/teaching/repair/preview",duplicate).assert_status(422);
 db.query("UPDATE scoped_draft_sessions SET locked=1 WHERE id=?").bind(&second_id).update().await?;
 batch!("/scoped/v1/teaching/repair/preview",swap.clone()).assert_status(409);
 db.query("UPDATE scoped_draft_sessions SET locked=0 WHERE id=?").bind(&second_id).update().await?;
 // A no-op is malformed, not an occupancy conflict. In either case the
 // first staged edit and its audit must roll back with the second denial.
 let unchanged=|id:&str,start:i64,end:i64| (id.to_owned(),start,end);
 let original=[unchanged(&sid,480,570),unchanged(&second_id,570,630)];
 let mut no_op=swap.clone();no_op["changes"][1]["startMinute"]=json!(570);no_op["changes"][1]["endMinute"]=json!(630);
 let mut collision=swap.clone();collision["changes"][1]["startMinute"]=json!(571);collision["changes"][1]["endMinute"]=json!(631);
 for (body,status) in [(no_op,422),(collision,409)]{
  batch!("/scoped/v1/teaching/repair/apply",body).assert_status(status);
  for (id,start,end) in &original{
   assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE id=? AND revision=1 AND start_minute=? AND end_minute=? AND cancelled=0").bind(id).bind(*start).bind(*end).scalar::<i64>().await?,Some(1));
  }
  assert_eq!(db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?,before);
 }
 batch!("/scoped/v1/teaching/repair/preview",swap.clone()).assert_ok().assert_json(json!({"revision":final_rev+1,"resultRevision":final_rev+3,"preview":true,"portfolioImpact":{"worsens":false,"improves":false},"commitmentImpact":{"worsens":false}}));
 assert_eq!(db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?,before);
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE id=? AND revision=1 AND start_minute=480 AND cancelled=0").bind(&sid).scalar::<i64>().await?,Some(1));
 batch!("/scoped/v1/teaching/repair/apply",swap.clone()).assert_ok().assert_json(json!({"revision":final_rev+3,"preview":false,"portfolioImpact":{"worsens":false,"improves":false},"commitmentImpact":{"worsens":false}}));
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE id=? AND revision=2 AND start_minute=570 AND end_minute=630 AND cancelled=0").bind(&sid).scalar::<i64>().await?,Some(1));
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE id=? AND revision=2 AND start_minute=480 AND end_minute=570 AND cancelled=0").bind(&second_id).scalar::<i64>().await?,Some(1));
 assert_eq!(db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?,before.map(|v|v+2));
 batch!("/scoped/v1/teaching/repair/apply",swap).assert_status(409);
 db.close().await;Ok(())
}

#[cfg(test)]
#[test]
fn availability_covers_entire_interval_without_bridging_gaps(){
 assert!(covers(&[(0,540,600),(0,480,540)],0,480,600));
 assert!(!covers(&[(0,480,539),(0,540,600)],0,480,600));
 assert!(!covers(&[(1,480,600)],0,480,600));
 assert!(!covers(&[],0,480,600));
}
