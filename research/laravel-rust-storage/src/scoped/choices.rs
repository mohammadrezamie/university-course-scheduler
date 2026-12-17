//! Flexible teaching choices: separate course and physical-group bounds.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::FileRevision;

#[derive(Clone,Debug,Default,Deserialize,Serialize,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct Limits {
 pub min_courses:Option<usize>,
 pub max_courses:Option<usize>,
 pub max_groups:Option<usize>,
}
impl Limits {
 pub fn valid(&self)->bool {
  [self.min_courses,self.max_courses,self.max_groups].into_iter().flatten().all(|v|v<=100)
   && self.min_courses.unwrap_or(0)<=self.max_courses.unwrap_or(100)
 }
 pub fn excess(&self,courses:usize,groups:usize)->usize {
  courses.saturating_sub(self.max_courses.unwrap_or(usize::MAX))
   +groups.saturating_sub(self.max_groups.unwrap_or(usize::MAX))
 }
 pub fn deficit(&self,courses:usize)->usize {self.min_courses.unwrap_or(0).saturating_sub(courses)}
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Read{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,instructor_file:String,instructor:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Save{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,files:Vec<FileRevision>,instructor_file:String,instructor:String,expected_choice_revision:i64,limits:Limits}

async fn identity(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,id:&str)->laravel::Result<()>{
 laravel::abort_unless(tx.query("SELECT i.id FROM scoped_instructors i JOIN scoped_context_files f ON f.space=i.space AND f.term=i.term AND f.file=i.file WHERE i.space=? AND i.term=? AND f.context=? AND i.file=? AND i.id=?").bind(space).bind(term).bind(context).bind(file).bind(id).select_one().await?.is_some(),404)?;
 Ok(())
}
async fn record(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,id:&str)->laravel::Result<(Limits,i64)>{
 let row=tx.query("SELECT limits,revision FROM scoped_teaching_choices WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(space).bind(term).bind(context).bind(file).bind(id).select_one().await?;
 if let Some(row)=row {
  let limits:Limits=serde_json::from_str(&row.try_get::<String>("limits")?)?;
  laravel::abort_unless(limits.valid(),409)?;
  Ok((limits,row.try_get("revision")?))
 }else{Ok((Limits::default(),0))}
}
pub(super) async fn load(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str)->laravel::Result<BTreeMap<String,Limits>>{
 let rows=tx.query("SELECT instructor,limits FROM scoped_teaching_choices WHERE space=? AND term=? AND context=? ORDER BY instructor").bind(space).bind(term).bind(context).select().await?;
 let mut out=BTreeMap::new();
 for row in rows {
  let limits:Limits=serde_json::from_str(&row.try_get::<String>("limits")?)?;
  laravel::abort_unless(limits.valid(),409)?;
  if limits!=Limits::default(){laravel::abort_unless(out.insert(row.try_get("instructor")?,limits).is_none(),409)?;}
 }
 Ok(out)
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Read=request.parse()?;let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|{
  let (_,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"|"representative"),403)?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  identity(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let (limits,choice_revision)=record(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  Ok(json!({"revision":rev,"termRevision":tr,"choiceRevision":choice_revision,"limits":limits,"manualEnforced":false,"publicationAllowed":false}))
 }).await?;Ok(reply(value))
}
pub(super) async fn save(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Save=request.parse()?;
 laravel::abort_unless(input.limits.valid()&&(0..MAX_REV).contains(&input.expected_choice_revision),422)?;
 let files=teaching::revisions(&input.files)?;let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"|"representative"),403)?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  identity(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let required=rows.iter().map(|r|r.try_get::<String>("file")).collect::<Result<BTreeSet<_>,_>>()?;
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  let (before,after)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  let (old,prior)=record(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  laravel::abort_unless(prior==input.expected_choice_revision,409)?;
  laravel::abort_unless(old!=input.limits,422)?;
  let encoded=serde_json::to_string(&input.limits)?;
  if prior==0{
   tx.query("INSERT INTO scoped_teaching_choices(space,term,context,instructor_file,instructor,limits,revision) VALUES(?,?,?,?,?,?,1)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).bind(encoded).insert().await?;
  }else{
   let n=tx.query("UPDATE scoped_teaching_choices SET limits=?,revision=revision+1 WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=? AND revision=?").bind(encoded).bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).bind(prior).update().await?;
   laravel::abort_unless(n==1,409)?;
  }
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;
  teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"saveTeachingChoice",&input.instructor,json!({"files":before,"limits":old,"choiceRevision":prior}),json!({"files":after,"limits":input.limits,"choiceRevision":prior+1})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"limits":input.limits,"choiceRevision":prior+1,"manualEnforced":false,"publicationAllowed":false}))
 }).await?;Ok(reply(value))
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test]
 fn optional_bounds_keep_distinct_units_and_zero(){
  let exact=Limits{min_courses:Some(2),max_courses:Some(2),max_groups:None};
  assert!(exact.valid());assert_eq!(exact.excess(2,3),0);assert_eq!(exact.deficit(1),1);assert_eq!(exact.excess(3,3),1);
  let separate=Limits{min_courses:None,max_courses:Some(2),max_groups:Some(2)};
  assert_eq!(separate.excess(1,3),1);assert_eq!(separate.deficit(0),0);
  assert_eq!(Limits::default().excess(101,101),0);
  assert_eq!(Limits{max_courses:Some(0),..Limits::default()}.excess(1,1),1);
  assert!(!Limits{min_courses:Some(3),max_courses:Some(2),max_groups:None}.valid());
 }
}
