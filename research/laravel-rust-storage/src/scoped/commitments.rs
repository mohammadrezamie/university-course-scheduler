//! Explicit manager-confirmed teaching commitments. Inactive until solver/editor
//! integration: these endpoints record decisions, not a feasible or approved plan.
use super::*;
use std::collections::BTreeSet;
use teaching::FileRevision;

#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq,PartialOrd,Ord)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct FixedSlot{group:i64,pub(super) day:i64,pub(super) start_minute:i64,pub(super) end_minute:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Read{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,instructor_file:String,instructor:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Save{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,files:Vec<FileRevision>,instructor_file:String,instructor:String,course_file:String,course:String,expected_commitment_revision:i64,group_count:i64,fixed_slots:Vec<FixedSlot>}

pub(super) fn valid_slots(count:i64,slots:&[FixedSlot])->bool{
 (0..=100).contains(&count)&&slots.len()<=200&&slots.iter().enumerate().all(|(i,s)|
 (1..=count).contains(&s.group)&&(0..=6).contains(&s.day)&&(0..1440).contains(&s.start_minute)&&(1..=1440).contains(&s.end_minute)&&s.start_minute<s.end_minute
 &&!slots[..i].iter().any(|o|o.day==s.day&&o.start_minute<s.end_minute&&s.start_minute<o.end_minute))
}
async fn records(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,instructor:&str)->laravel::Result<Vec<Value>>{
 let rows=tx.query("SELECT course_file,course,group_count,fixed_slots,revision FROM scoped_teaching_commitments WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=? ORDER BY course_file,course LIMIT 1001").bind(space).bind(term).bind(context).bind(file).bind(instructor).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;
 let mut out=Vec::new();
 for row in rows{
  let count:i64=row.try_get("group_count")?;
  let slots:Vec<FixedSlot>=serde_json::from_str(&row.try_get::<String>("fixed_slots")?)?;
  laravel::abort_unless(valid_slots(count,&slots),409)?;
  out.push(json!({"courseFile":row.try_get::<String>("course_file")?,"course":row.try_get::<String>("course")?,"groupCount":count,"fixedSlots":slots,"revision":row.try_get::<i64>("revision")?,"active":count>0}));
 }
 Ok(out)
}
async fn instructor_exists(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,instructor:&str)->laravel::Result<()>{
 laravel::abort_unless(tx.query("SELECT i.id FROM scoped_instructors i JOIN scoped_context_files f ON f.space=i.space AND f.term=i.term AND f.file=i.file WHERE i.space=? AND i.term=? AND f.context=? AND i.file=? AND i.id=?").bind(space).bind(term).bind(context).bind(file).bind(instructor).select_one().await?.is_some(),404)?;
 Ok(())
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Read=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"|"representative"),403)?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,false).await?;
  instructor_exists(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let items=records(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let row=tx.query("SELECT eligible FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).select_one().await?;
  let eligible:BTreeSet<(String,String)>=if let Some(row)=row{serde_json::from_str(&row.try_get::<String>("eligible")?)?}else{BTreeSet::new()};
  let warnings=choices::commitment_warnings(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor,&eligible).await?;
  let mut choices=eligible.clone();for item in &items{choices.insert((item["courseFile"].as_str().expect("file").to_owned(),item["course"].as_str().expect("course").to_owned()));}
  laravel::abort_unless(choices.len()<=1000,422)?;
  let mut courses=Vec::new();for (file,course) in choices{let row=tx.query("SELECT name FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&file).bind(&course).select_one().await?;laravel::abort_unless(row.is_some(),409)?;courses.push(json!({"file":file,"course":course,"name":row.expect("course").try_get::<String>("name")?,"eligible":eligible.contains(&(file.clone(),course.clone()))}));}
  Ok(json!({"revision":rev,"termRevision":tr,"items":items,"courses":courses,"warnings":warnings,"solverEnforced":false,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn save(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Save=request.parse()?;
 laravel::abort_unless(valid_slots(input.group_count,&input.fixed_slots)&&(0..MAX_REV).contains(&input.expected_commitment_revision),422)?;
 let files=teaching::revisions(&input.files)?;
 let mut slots=input.fixed_slots.clone();slots.sort();
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"|"representative"),403)?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let required=rows.iter().map(|r|r.try_get::<String>("file")).collect::<Result<BTreeSet<_>,_>>()?;
  laravel::abort_unless(required.contains(&input.instructor_file)&&required.contains(&input.course_file),404)?;
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  instructor_exists(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&input.course_file).bind(&input.course).select_one().await?.is_some(),404)?;
  let (before,after)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  let existing=records(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let old=existing.iter().find(|r|r["courseFile"].as_str()==Some(input.course_file.as_str())&&r["course"].as_str()==Some(input.course.as_str())).cloned().unwrap_or(Value::Null);
  let prior=old["revision"].as_i64().unwrap_or(0);
  laravel::abort_unless(prior==input.expected_commitment_revision,409)?;
  laravel::abort_unless(input.group_count>0||prior>0,422)?;
  let value=json!({"courseFile":input.course_file,"course":input.course,"groupCount":input.group_count,"fixedSlots":slots,"revision":prior+1,"active":input.group_count>0});
  laravel::abort_unless(old["groupCount"]!=value["groupCount"]||old["fixedSlots"]!=value["fixedSlots"],422)?;
  if input.group_count>0{
   let row=tx.query("SELECT eligible,availability FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).select_one().await?;
   laravel::abort_unless(row.is_some(),422)?;let row=row.expect("teacher rule");
   let eligible:BTreeSet<(String,String)>=serde_json::from_str(&row.try_get::<String>("eligible")?)?;
   let windows:Vec<(i64,i64,i64)>=serde_json::from_str(&row.try_get::<String>("availability")?)?;
   laravel::abort_unless(eligible.contains(&(input.course_file.clone(),input.course.clone()))&&slots.iter().all(|s|teaching::covers(&windows,s.day,s.start_minute,s.end_minute)),422)?;
   // Refuse conflicting fixed promises for this physical teacher across courses.
   for other in existing.iter().filter(|v|v["active"]==true&&(v["courseFile"]!=value["courseFile"]||v["course"]!=value["course"])){
    let other_slots:Vec<FixedSlot>=serde_json::from_value(other["fixedSlots"].clone())?;
    laravel::abort_unless(!slots.iter().any(|s|other_slots.iter().any(|o|o.day==s.day&&o.start_minute<s.end_minute&&s.start_minute<o.end_minute)),409)?;
   }
  }
  if prior==0{
   laravel::abort_unless(existing.len()<1000,422)?;
   tx.query("INSERT INTO scoped_teaching_commitments VALUES(?,?,?,?,?,?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).bind(&input.course_file).bind(&input.course).bind(input.group_count).bind(serde_json::to_string(&slots)?).bind(prior+1).insert().await?;
  }else{
   let n=tx.query("UPDATE scoped_teaching_commitments SET group_count=?,fixed_slots=?,revision=revision+1 WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=? AND course_file=? AND course=? AND revision=?").bind(input.group_count).bind(serde_json::to_string(&slots)?).bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).bind(&input.course_file).bind(&input.course).bind(prior).update().await?;
   laravel::abort_unless(n==1,409)?;
  }
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,if input.group_count==0{"releaseTeachingCommitment"}else{"saveTeachingCommitment"},&input.instructor,json!({"files":before,"commitment":old}),json!({"files":after,"commitment":value})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"commitment":value,"solverEnforced":false,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
#[cfg(test)]
#[test]
fn exact_counts_and_slots_are_distinct_from_availability(){
 let s=FixedSlot{group:1,day:0,start_minute:480,end_minute:540};
 assert!(valid_slots(3,&[]));assert!(valid_slots(3,&[s.clone()]));
 assert!(!valid_slots(0,&[s.clone()]));assert!(!valid_slots(3,&[s.clone(),s.clone()]));
 assert!(!valid_slots(3,&[FixedSlot{group:4,..s.clone()}]));
 assert!(valid_slots(3,&[s.clone(),FixedSlot{group:2,start_minute:540,end_minute:600,..s}]));
}
