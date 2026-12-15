// Revision-pinned review/provenance of existing physical offering identities.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::FileRevision;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Decision{file:String,course:String,seats:Option<i64>,coverage:String,approval_ref:Option<String>,approver:Option<String>,source_department:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Review{space:String,term:String,offering:String,expected_revision:i64,expected_term_revision:i64,expected_offering_revision:i64,files:Vec<FileRevision>,capacity:Option<i64>,responsible_department:Option<String>,participants:Vec<Decision>}
fn optional(v:&Option<String>)->laravel::Result<Option<String>>{v.as_deref().map(|x|crate::catalog_text::text(x,true)).transpose()}
fn bounded(v:Option<i64>)->bool{v.is_none_or(|x|(0..=1_000_000).contains(&x))}
pub(super) async fn value(tx:&mut db::Transaction<'_>,space:&str,term:&str,offering:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT body FROM scoped_offering_review WHERE space=? AND term=? AND offering=?").bind(space).bind(term).bind(offering).select_one().await?;
 Ok(if let Some(row)=row{serde_json::from_str::<Value>(&row.try_get::<String>("body")?)?}else{Value::Null})
}
pub(super) async fn save(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Review=request.parse()?;
 laravel::abort_unless((1..=20).contains(&input.participants.len())&&bounded(input.capacity),422)?;
 let mut decisions=BTreeMap::new();let mut known=0_i64;
 for p in &input.participants{
  laravel::abort_unless(bounded(p.seats),422)?;
  let reference=optional(&p.approval_ref)?;let approver=optional(&p.approver)?;
  laravel::abort_unless(match p.coverage.as_str(){"pending"=>reference.is_none()&&approver.is_none(),"common"|"additional-required"=>reference.is_some()&&approver.is_some(),_=>false},422)?;
  known+=p.seats.unwrap_or(0);
  laravel::abort_unless(decisions.insert((p.file.clone(),p.course.clone()),json!({"seats":p.seats,"coverage":p.coverage,"approvalRef":reference,"approver":approver,"sourceDepartment":optional(&p.source_department)?})).is_none(),422)?;
 }
 laravel::abort_unless(input.capacity.is_none_or(|n|known<=n),422)?;
 let responsible=optional(&input.responsible_department)?;let files=teaching::revisions(&input.files)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  let before=offerings::value(tx,&input.space,&input.term,&input.offering).await?;
  let rr=before["revision"].as_i64().expect("offering revision");
  laravel::abort_unless(before["state"]=="draft",403)?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision&&rr==input.expected_offering_revision&&rr<MAX_REV,409)?;
  let parts=before["participants"].as_array().expect("participants");
  let mut required=BTreeSet::new();let mut sources=Vec::new();let mut allocation_changed=before["capacity"]["physicalCapacity"]!=json!(input.capacity);let mut changed=allocation_changed;
  laravel::abort_unless(parts.len()==decisions.len(),422)?;
  for p in parts{
   let f=p["file"].as_str().expect("file");let c=p["course"].as_str().expect("course");
   let k=(f.to_owned(),c.to_owned());let d=decisions.get(&k);
   laravel::abort_unless(d.is_some(),404)?;let d=d.expect("explicit participant");
   required.insert(f.to_owned());
   allocation_changed|=p["seats"]!=d["seats"];
   changed|=["seats","coverage","approvalRef","approver"].iter().any(|k|p[*k]!=d[*k]);
   sources.push(json!({"file":f,"course":c,"sourceDepartment":d["sourceDepartment"]}));
  }
  let instructors=tx.query("SELECT DISTINCT instructor_file FROM scoped_draft_sessions WHERE space=? AND term=? AND offering=? AND cancelled=0").bind(&input.space).bind(&input.term).bind(&input.offering).select().await?;
  for row in &instructors{required.insert(row.try_get::<String>("instructor_file")?);}
  // Do not change physical seat constraints underneath any active/locked session.
  laravel::abort_unless(!allocation_changed||instructors.is_empty(),409)?;
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  let (before_files,after_files)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  let review=json!({"responsibleDepartment":responsible,"participants":sources,"institutionApproved":false});
  laravel::abort_unless(changed||before["review"]!=review,422)?;
  for ((f,c),d) in &decisions{
   let n=tx.query("UPDATE scoped_participations SET seats=?,coverage=?,approval_ref=?,approver=? WHERE space=? AND term=? AND offering=? AND file=? AND course=?").bind(d["seats"].as_i64()).bind(d["coverage"].as_str().expect("coverage")).bind(d["approvalRef"].as_str()).bind(d["approver"].as_str()).bind(&input.space).bind(&input.term).bind(&input.offering).bind(f).bind(c).update().await?;
   laravel::abort_unless(n==1,409)?;
  }
  tx.query("INSERT INTO scoped_offering_review VALUES(?,?,?,?) ON CONFLICT(space,term,offering) DO UPDATE SET body=excluded.body").bind(&input.space).bind(&input.term).bind(&input.offering).bind(serde_json::to_string(&review)?).insert().await?;
  let n=tx.query("UPDATE scoped_offerings SET capacity=?,revision=revision+1 WHERE space=? AND term=? AND id=? AND revision=? AND cancelled=0").bind(input.capacity).bind(&input.space).bind(&input.term).bind(&input.offering).bind(rr).update().await?;
  laravel::abort_unless(n==1,409)?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  let after=offerings::value(tx,&input.space,&input.term,&input.offering).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"reviewSharedOffering",&input.offering,json!({"files":before_files,"offering":before}),json!({"files":after_files,"offering":after})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after_files,"offering":after,"institutionApproved":false,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
