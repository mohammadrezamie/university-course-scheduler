// Administrative data, explicit references and no inferred official identities.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Stamp{space:String,term:String,file:String,expected_revision:i64,expected_term_revision:i64,expected_file_revision:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct HeaderSave{stamp:Stamp,expected_record_revision:i64,major:String,degree:String,track:String,program_code:String,head_name:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct PendingSave{stamp:Stamp,course:String,expected_record_revision:i64,notes:String,proposed_capacity:Option<i64>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Equivalent{file:String,course:String,official_title:String,equivalent_type:String,program_code:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Name{session:String,given_name:String,family_name:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct DetailSave{space:String,term:String,offering:String,expected_revision:i64,expected_term_revision:i64,expected_offering_revision:i64,expected_record_revision:i64,files:Vec<teaching::FileRevision>,official_title:String,notes:String,exam_date:String,exam_time:String,equivalents:Vec<Equivalent>,names:Vec<Name>}
fn text(s:&str)->laravel::Result<String>{crate::catalog_text::text(s,false)}
fn notes(s:&str)->laravel::Result<String>{
 let s=s.trim_matches(js_space);laravel::abort_unless(s.encode_utf16().count()<=1000&&!s.chars().any(|c|c.is_control()&&c!='\n'&&c!='\r'&&c!='\t'),422)?;Ok(s.to_owned())
}
fn exam_time(s:&str)->laravel::Result<String>{
 let s=text(s)?;let b=s.as_bytes();
 laravel::abort_unless(s.is_empty()||(b.len()==5&&b[2]==b':'&&b[0..2].iter().chain(b[3..5].iter()).all(|c|c.is_ascii_digit())&&s[0..2].parse::<u8>().is_ok_and(|n|n<24)&&s[3..5].parse::<u8>().is_ok_and(|n|n<60)),422)?;Ok(s)
}
async fn file_context(tx:&mut db::Transaction<'_>,token:&str,s:&Stamp)->laravel::Result<(String,String,i64,BTreeMap<String,i64>)>{
 writer(tx).await?;let (actor,role,rev)=access(tx,token,&s.space).await?;
 let tr=teaching::term_revision(tx,&s.term,true).await?;
 laravel::abort_unless(rev==s.expected_revision&&tr==s.expected_term_revision,409)?;
 let files=BTreeMap::from([(s.file.clone(),s.expected_file_revision)]);teaching::check_files(tx,&s.space,&s.term,&files).await?;
 Ok((actor,role,rev,files))
}
async fn old_record(tx:&mut db::Transaction<'_>,table:&str,space:&str,term:&str,id:&str,course:Option<&str>)->laravel::Result<(i64,Value)>{
 // All SQL table names are hard-coded internal call sites.
 let row=if let Some(c)=course{
  tx.query("SELECT revision,body FROM scoped_education_pending WHERE space=? AND term=? AND file=? AND course=?").bind(space).bind(term).bind(id).bind(c).select_one().await?
 }else if table=="header"{
  tx.query("SELECT revision,body FROM scoped_education_headers WHERE space=? AND term=? AND file=?").bind(space).bind(term).bind(id).select_one().await?
 }else{
  tx.query("SELECT revision,body FROM scoped_education_details WHERE space=? AND term=? AND offering=?").bind(space).bind(term).bind(id).select_one().await?
 };
 if let Some(row)=row{let revision:i64=row.try_get("revision")?;let body:Value=serde_json::from_str(&row.try_get::<String>("body")?)?;Ok((revision,body))}else{Ok((0,Value::Null))}
}
fn revision(old:i64,expected:i64)->laravel::Result<i64>{laravel::abort_unless(old==expected&&old<MAX_REV,409)?;Ok(old+1)}
pub(in crate::scoped) async fn save_header(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:HeaderSave=request.parse()?;let s=&input.stamp;
 let body=json!({"major":text(&input.major)?,"degree":text(&input.degree)?,"track":text(&input.track)?,"programCode":text(&input.program_code)?,"headName":text(&input.head_name)?});
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,files)=file_context(tx,&token,s).await?;
  let (old,before)=old_record(tx,"header",&s.space,&s.term,&s.file,None).await?;let rr=revision(old,input.expected_record_revision)?;
  tx.query("INSERT INTO scoped_education_headers VALUES(?,?,?,?,?) ON CONFLICT(space,term,file) DO UPDATE SET revision=excluded.revision,body=excluded.body").bind(&s.space).bind(&s.term).bind(&s.file).bind(rr).bind(serde_json::to_string(&body)?).insert().await?;
  let next=bump(tx,&s.space,rev,s.expected_revision).await?;teaching::bump_files(tx,&s.space,&s.term,&files).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"saveEducationHeader",&s.file,json!({"file":s.file,"recordRevision":old,"record":before}),json!({"file":s.file,"recordRevision":rr,"record":body})).await?;
  Ok(json!({"revision":next,"fileRevision":s.expected_file_revision+1,"recordRevision":rr,"header":body}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn save_pending(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:PendingSave=request.parse()?;let s=&input.stamp;
 let note=notes(&input.notes)?;laravel::abort_unless(input.proposed_capacity.is_none_or(|n|(0..=1000000).contains(&n)),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,files)=file_context(tx,&token,s).await?;
  let course=tx.query("SELECT theory100,practical100 FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).select_one().await?;
  laravel::abort_unless(course.is_some(),404)?;let c=course.expect("course");
  let body=json!({"notes":note,"proposedCapacity":input.proposed_capacity,"theory100":c.try_get::<i64>("theory100")?,"practical100":c.try_get::<i64>("practical100")?});
  let (old,before)=old_record(tx,"pending",&s.space,&s.term,&s.file,Some(&input.course)).await?;let rr=revision(old,input.expected_record_revision)?;
  tx.query("INSERT INTO scoped_education_pending VALUES(?,?,?,?,?,?) ON CONFLICT(space,term,file,course) DO UPDATE SET revision=excluded.revision,body=excluded.body").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).bind(rr).bind(serde_json::to_string(&body)?).insert().await?;
  let next=bump(tx,&s.space,rev,s.expected_revision).await?;teaching::bump_files(tx,&s.space,&s.term,&files).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"saveEducationPending",&input.course,json!({"file":s.file,"recordRevision":old,"record":before}),json!({"file":s.file,"recordRevision":rr,"record":body})).await?;
  Ok(json!({"revision":next,"fileRevision":s.expected_file_revision+1,"recordRevision":rr,"pending":body}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn save_detail(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:DetailSave=request.parse()?;
 let files=teaching::revisions(&input.files)?;
 laravel::abort_unless(input.equivalents.len()<=20&&input.names.len()<=100,422)?;
 let mut eq=Vec::new();let mut eq_keys=BTreeSet::new();
 for x in &input.equivalents{
  laravel::abort_unless(eq_keys.insert((x.file.clone(),x.course.clone())),422)?;
  eq.push(json!({"file":x.file,"course":x.course,"officialTitle":text(&x.official_title)?,"equivalentType":text(&x.equivalent_type)?,"programCode":text(&x.program_code)?}));
 }
 let mut names=Vec::new();let mut session_ids=BTreeSet::new();
 for x in &input.names{
  laravel::abort_unless(session_ids.insert(x.session.clone()),422)?;
  names.push(json!({"session":x.session,"givenName":text(&x.given_name)?,"familyName":text(&x.family_name)?}));
 }
 let body=json!({"officialTitle":text(&input.official_title)?,"notes":notes(&input.notes)?,"examDate":text(&input.exam_date)?,"examTime":exam_time(&input.exam_time)?,"equivalents":eq,"names":names});
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let o=offerings::value(tx,&input.space,&input.term,&input.offering).await?;
  laravel::abort_unless(o["state"]=="draft",403)?;
  laravel::abort_unless(o["revision"]==input.expected_offering_revision,409)?;
  let parts=o["participants"].as_array().expect("participants");
  let required=parts.iter().map(|p|p["file"].as_str().expect("file").to_owned()).collect::<BTreeSet<_>>();
  laravel::abort_unless(required==files.keys().cloned().collect::<BTreeSet<_>>(),422)?;
  let (before_files,after_files)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  for (file,course) in &eq_keys{laravel::abort_unless(parts.iter().any(|p|p["file"]==file.as_str()&&p["course"]==course.as_str()&&p["kind"]=="equivalent"),422)?;}
  for id in &session_ids{
   laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND offering=? AND id=? AND cancelled=0").bind(&input.space).bind(&input.term).bind(&input.offering).bind(id).select_one().await?.is_some(),422)?;
  }
  let (old,before)=old_record(tx,"detail",&input.space,&input.term,&input.offering,None).await?;let rr=revision(old,input.expected_record_revision)?;
  tx.query("INSERT INTO scoped_education_details VALUES(?,?,?,?,?) ON CONFLICT(space,term,offering) DO UPDATE SET revision=excluded.revision,body=excluded.body").bind(&input.space).bind(&input.term).bind(&input.offering).bind(rr).bind(serde_json::to_string(&body)?).insert().await?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"saveEducationDetail",&input.offering,json!({"files":before_files,"recordRevision":old,"record":before}),json!({"files":after_files,"recordRevision":rr,"record":body})).await?;
  Ok(json!({"revision":next,"files":after_files,"recordRevision":rr,"detail":body}))
 }).await?;Ok(reply(v))
}
pub(super) async fn header(tx:&mut db::Transaction<'_>,space:&str,term:&str,file:&str)->laravel::Result<Value>{
 let (r,body)=old_record(tx,"header",space,term,file,None).await?;Ok(json!({"revision":r,"body":body}))
}
pub(super) async fn pending(tx:&mut db::Transaction<'_>,space:&str,term:&str,file:&str,course:&str,theory:i64,practical:i64)->laravel::Result<Value>{
 let (r,body)=old_record(tx,"pending",space,term,file,Some(course)).await?;
 let valid=r>0&&body["theory100"]==theory&&body["practical100"]==practical;
 Ok(json!({"revision":r,"reviewRequired":r>0&&!valid,"body":if valid{body}else{Value::Null}}))
}
pub(super) async fn detail(tx:&mut db::Transaction<'_>,space:&str,term:&str,offering:&str)->laravel::Result<(i64,Value)>{
 old_record(tx,"detail",space,term,offering,None).await
}
