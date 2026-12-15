// Revision-pinned file catalog editing/reuse. Historical credit signatures never change in place.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CourseEdit{stamp:Stamp,id:String,expected_record_revision:i64,code:String,name:String,theory100:i64,practical100:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct InstructorEdit{stamp:Stamp,id:String,expected_record_revision:i64,name:String,appointment:String,department:Option<String>,external:bool,max100:Option<i64>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct AliasSave{stamp:Stamp,id:Option<String>,expected_record_revision:i64,course:String,alias:String,curriculum:String,entry_from:Option<i64>,entry_through:Option<i64>,active:bool}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ProgramSave{stamp:Stamp,id:Option<String>,expected_record_revision:i64,major:String,degree:String,track:String,cohort:String,active:bool}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct MetadataPage{stamp:Stamp,kind:String,limit:i64,after:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct CopyCatalog{source:Stamp,target:Stamp}
pub(in crate::scoped) async fn record_revision(tx:&mut db::Transaction<'_>,s:&Stamp,kind:&str,id:&str)->laravel::Result<i64>{
 Ok(tx.query("SELECT revision FROM scoped_catalog_versions WHERE space=? AND term=? AND file=? AND kind=? AND entity=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(kind).bind(id).scalar::<i64>().await?.unwrap_or(1))
}
async fn advance_record(tx:&mut db::Transaction<'_>,s:&Stamp,kind:&str,id:&str,expected:i64)->laravel::Result<i64>{
 let old=record_revision(tx,s,kind,id).await?;
 laravel::abort_unless(old==expected&&old<MAX_REV,409)?;
 tx.query("INSERT INTO scoped_catalog_versions VALUES(?,?,?,?,?,?) ON CONFLICT(space,term,file,kind,entity) DO UPDATE SET revision=excluded.revision").bind(&s.space).bind(&s.term).bind(&s.file).bind(kind).bind(id).bind(old+1).insert().await?;
 Ok(old+1)
}
async fn audit_edit(tx:&mut db::Transaction<'_>,s:&Stamp,rev:i64,fr:i64,actor:&str,role:&str,op:&str,id:&str,before:Value,after:Value)->laravel::Result<i64>{
 let next=advance(tx,s,rev,fr).await?;
 event(tx,Some(&s.space),Some(&s.term),next,actor,role,op,id,json!({"file":s.file,"fileRevision":fr,"record":before}),json!({"file":s.file,"fileRevision":fr+1,"record":after})).await?;
 Ok(next)
}
pub(in crate::scoped) async fn edit_course(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:CourseEdit=request.parse()?;let s=&input.stamp;
 let code=crate::catalog_text::text(&input.code,false)?;let name=crate::catalog_text::text(&input.name,true)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let row=tx.query("SELECT code,name,theory100,practical100 FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).select_one().await?;
  laravel::abort_unless(row.is_some(),404)?;let row=row.expect("course");
  let t:i64=row.try_get("theory100")?;let p:i64=row.try_get("practical100")?;
  // Changed credits/type require a distinct course identity; never rewrite historical delivery components.
  laravel::abort_unless(t==input.theory100&&p==input.practical100,422)?;
  let old=record_revision(tx,s,"course",&input.id).await?;
  let mut before=course_json(&input.id,&row.try_get::<String>("code")?,&row.try_get::<String>("name")?,t,p);
  let mut after=course_json(&input.id,&code,&name,t,p);
  laravel::abort_unless(before!=after,422)?;
  let rr=advance_record(tx,s,"course",&input.id,input.expected_record_revision).await?;
  before["recordRevision"]=json!(old);after["recordRevision"]=json!(rr);
  tx.query("UPDATE scoped_courses SET code=?,name=? WHERE space=? AND term=? AND file=? AND id=?").bind(&code).bind(&name).bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).update().await?;
  let next=audit_edit(tx,s,rev,fr,&actor,&role,"editCourse",&input.id,before,after.clone()).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"course":after}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn edit_instructor(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:InstructorEdit=request.parse()?;let s=&input.stamp;
 let name=crate::catalog_text::text(&input.name,true)?;let department=crate::catalog_text::text(input.department.as_deref().unwrap_or(""),false)?;
 laravel::abort_unless(matches!(input.appointment.as_str(),"faculty"|"visiting"|"assistant"|"unknown")&&input.max100.is_none_or(|v|(0..=1000000).contains(&v))&&(!input.external||!department.is_empty()),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let row=tx.query("SELECT name,appointment,department,external,max100 FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).select_one().await?;
  laravel::abort_unless(row.is_some(),404)?;let row=row.expect("instructor");
  let old=record_revision(tx,s,"instructor",&input.id).await?;
  let mut before=instructor_json(&input.id,&row.try_get::<String>("name")?,&row.try_get::<String>("appointment")?,&row.try_get::<String>("department")?,row.try_get::<i64>("external")?==1,row.try_get("max100")?);
  let mut after=instructor_json(&input.id,&name,&input.appointment,&department,input.external,input.max100);
  laravel::abort_unless(before!=after,422)?;
  let rr=advance_record(tx,s,"instructor",&input.id,input.expected_record_revision).await?;
  before["recordRevision"]=json!(old);after["recordRevision"]=json!(rr);
  tx.query("UPDATE scoped_instructors SET name=?,appointment=?,department=?,external=?,max100=? WHERE space=? AND term=? AND file=? AND id=?").bind(&name).bind(&input.appointment).bind(&department).bind(i64::from(input.external)).bind(input.max100).bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).update().await?;
  let next=audit_edit(tx,s,rev,fr,&actor,&role,"editInstructor",&input.id,before,after.clone()).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"instructor":after,"requiresRevalidation":true}))
 }).await?;Ok(reply(v))
}
fn alias_value(id:&str,course:&str,alias:&str,curriculum:&str,from:Option<i64>,through:Option<i64>,active:bool,revision:i64)->Value{
 json!({"id":id,"course":course,"alias":alias,"curriculum":curriculum,"entryFrom":from,"entryThrough":through,"active":active,"revision":revision,"equivalenceApproved":false})
}
fn program_value(id:&str,major:&str,degree:&str,track:&str,cohort:&str,active:bool,revision:i64)->Value{
 json!({"id":id,"major":major,"degree":degree,"track":track,"cohort":cohort,"active":active,"revision":revision})
}
pub(in crate::scoped) async fn save_alias(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:AliasSave=request.parse()?;let s=&input.stamp;
 let alias=crate::catalog_text::text(&input.alias,true)?;let curriculum=crate::catalog_text::text(&input.curriculum,false)?;
 laravel::abort_unless(input.entry_from.is_none_or(|n|(0..=9999).contains(&n))&&input.entry_through.is_none_or(|n|(0..=9999).contains(&n))&&input.entry_from.zip(input.entry_through).is_none_or(|(a,b)|a<=b),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).select_one().await?.is_some(),404)?;
  let id=input.id.clone().unwrap_or_else(accounts::random);
  let row=tx.query("SELECT course,alias,curriculum,entry_from,entry_through,active,revision FROM scoped_course_aliases WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&id).select_one().await?;
  let (old,before)=if let Some(row)=row{
   let rr:i64=row.try_get("revision")?;let course:String=row.try_get("course")?;
   laravel::abort_unless(course==input.course,422)?;
   (rr,alias_value(&id,&course,&row.try_get::<String>("alias")?,&row.try_get::<String>("curriculum")?,row.try_get("entry_from")?,row.try_get("entry_through")?,row.try_get::<i64>("active")?==1,rr))
  }else{laravel::abort_unless(input.id.is_none()&&input.active,404)?;(0,Value::Null)};
  laravel::abort_unless(old==input.expected_record_revision&&old<MAX_REV,409)?;
  // Never infer equivalence. Reject overlapping ambiguous aliases even for same-name distinct courses.
  if input.active{
   laravel::abort_unless(tx.query("SELECT id FROM scoped_course_aliases WHERE space=? AND term=? AND file=? AND active=1 AND alias=? AND (curriculum=? OR curriculum='' OR ?='') AND id<>? AND coalesce(entry_from,0)<=coalesce(?,9999) AND coalesce(entry_through,9999)>=coalesce(?,0) LIMIT 1").bind(&s.space).bind(&s.term).bind(&s.file).bind(&alias).bind(&curriculum).bind(&curriculum).bind(&id).bind(input.entry_through).bind(input.entry_from).select_one().await?.is_none(),409)?;
  }
  let after=alias_value(&id,&input.course,&alias,&curriculum,input.entry_from,input.entry_through,input.active,old+1);
  tx.query("INSERT INTO scoped_course_aliases VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(space,term,file,id) DO UPDATE SET alias=excluded.alias,curriculum=excluded.curriculum,entry_from=excluded.entry_from,entry_through=excluded.entry_through,active=excluded.active,revision=excluded.revision").bind(&s.space).bind(&s.term).bind(&s.file).bind(&id).bind(&input.course).bind(&alias).bind(&curriculum).bind(input.entry_from).bind(input.entry_through).bind(i64::from(input.active)).bind(old+1).insert().await?;
  let next=audit_edit(tx,s,rev,fr,&actor,&role,"saveCourseAlias",&id,before,after.clone()).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"alias":after}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn save_program(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ProgramSave=request.parse()?;let s=&input.stamp;
 let major=crate::catalog_text::text(&input.major,true)?;let degree=crate::catalog_text::text(&input.degree,true)?;let track=crate::catalog_text::text(&input.track,false)?;let cohort=crate::catalog_text::text(&input.cohort,false)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let id=input.id.clone().unwrap_or_else(accounts::random);
  let row=tx.query("SELECT major,degree,track,cohort,active,revision FROM scoped_file_programs WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&id).select_one().await?;
  let (old,before)=if let Some(row)=row{
   let rr:i64=row.try_get("revision")?;
   (rr,program_value(&id,&row.try_get::<String>("major")?,&row.try_get::<String>("degree")?,&row.try_get::<String>("track")?,&row.try_get::<String>("cohort")?,row.try_get::<i64>("active")?==1,rr))
  }else{laravel::abort_unless(input.id.is_none()&&input.active,404)?;(0,Value::Null)};
  laravel::abort_unless(old==input.expected_record_revision&&old<MAX_REV,409)?;
  let after=program_value(&id,&major,&degree,&track,&cohort,input.active,old+1);
  tx.query("INSERT INTO scoped_file_programs VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(space,term,file,id) DO UPDATE SET major=excluded.major,degree=excluded.degree,track=excluded.track,cohort=excluded.cohort,active=excluded.active,revision=excluded.revision").bind(&s.space).bind(&s.term).bind(&s.file).bind(&id).bind(&major).bind(&degree).bind(&track).bind(&cohort).bind(i64::from(input.active)).bind(old+1).insert().await?;
  let next=audit_edit(tx,s,rev,fr,&actor,&role,"saveFileProgram",&id,before,after.clone()).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"program":after}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn metadata_page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:MetadataPage=request.parse()?;let s=&input.stamp;
 laravel::abort_unless(matches!(input.kind.as_str(),"alias"|"program")&&(1..=100).contains(&input.limit),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  let alias=input.kind=="alias";
  let (lookup,query)=if alias{("SELECT id FROM scoped_course_aliases WHERE space=? AND term=? AND file=? AND id=?","SELECT id,course,alias,curriculum,entry_from,entry_through,active,revision FROM scoped_course_aliases WHERE space=? AND term=? AND file=? AND id>? ORDER BY id LIMIT ?")}else{("SELECT id FROM scoped_file_programs WHERE space=? AND term=? AND file=? AND id=?","SELECT id,major,degree,track,cohort,active,revision FROM scoped_file_programs WHERE space=? AND term=? AND file=? AND id>? ORDER BY id LIMIT ?")};
  if let Some(after)=&input.after{laravel::abort_unless(tx.query(lookup).bind(&s.space).bind(&s.term).bind(&s.file).bind(after).select_one().await?.is_some(),422)?;}
  let rows=tx.query(query).bind(&s.space).bind(&s.term).bind(&s.file).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let mut items=Vec::new();for row in rows.iter().take(input.limit as usize){
   let id:String=row.try_get("id")?;let active=row.try_get::<i64>("active")?==1;let rr:i64=row.try_get("revision")?;
   items.push(if alias{alias_value(&id,&row.try_get::<String>("course")?,&row.try_get::<String>("alias")?,&row.try_get::<String>("curriculum")?,row.try_get("entry_from")?,row.try_get("entry_through")?,active,rr)}else{program_value(&id,&row.try_get::<String>("major")?,&row.try_get::<String>("degree")?,&row.try_get::<String>("track")?,&row.try_get::<String>("cohort")?,active,rr)});
  }
  let after=if rows.len()>input.limit as usize{items.last().expect("page")["id"].clone()}else{Value::Null};
  Ok(json!({"revision":rev,"fileRevision":fr,"archived":archived,"items":items,"nextAfter":after}))
 }).await?;Ok(reply(v))
}
async fn lineage(tx:&mut db::Transaction<'_>,src:&Stamp,dst:&Stamp,kind:&str,old:&str,new:&str,rr:i64)->laravel::Result<Value>{
 tx.query("INSERT INTO scoped_catalog_lineage VALUES(?,?,?,?,?,?,?,?,?)").bind(&dst.space).bind(&dst.term).bind(&dst.file).bind(kind).bind(new).bind(&src.term).bind(&src.file).bind(old).bind(rr).insert().await?;
 Ok(json!({"kind":kind,"sourceId":old,"targetId":new,"sourceRecordRevision":rr}))
}
pub(in crate::scoped) async fn copy_catalog(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:CopyCatalog=request.parse()?;let src=&input.source;let dst=&input.target;
 laravel::abort_unless(src.space==dst.space&&src.file!=dst.file,422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,dst,true).await?;
  context(tx,&token,src,false).await?;
  for sql in ["SELECT count(*) FROM scoped_courses WHERE space=? AND term=? AND file=?","SELECT count(*) FROM scoped_instructors WHERE space=? AND term=? AND file=?","SELECT count(*) FROM scoped_course_aliases WHERE space=? AND term=? AND file=?"]{
   laravel::abort_unless(tx.query(sql).bind(&dst.space).bind(&dst.term).bind(&dst.file).scalar::<i64>().await?==Some(0),409)?;
  }
  let courses=tx.query("SELECT id,code,name,theory100,practical100 FROM scoped_courses WHERE space=? AND term=? AND file=? ORDER BY id LIMIT 1001").bind(&src.space).bind(&src.term).bind(&src.file).select().await?;
  let teachers=tx.query("SELECT id,name,appointment,department,external,max100 FROM scoped_instructors WHERE space=? AND term=? AND file=? ORDER BY id LIMIT 1001").bind(&src.space).bind(&src.term).bind(&src.file).select().await?;
  let aliases=tx.query("SELECT id,course,alias,curriculum,entry_from,entry_through,revision FROM scoped_course_aliases WHERE space=? AND term=? AND file=? AND active=1 ORDER BY id LIMIT 2001").bind(&src.space).bind(&src.term).bind(&src.file).select().await?;
  laravel::abort_unless(courses.len()<=1000&&teachers.len()<=1000&&aliases.len()<=2000&&(!courses.is_empty()||!teachers.is_empty()),422)?;
  let mut map=BTreeMap::new();let mut mapping=Vec::new();
  for row in courses{
   let old:String=row.try_get("id")?;let id=accounts::random();
   tx.query("INSERT INTO scoped_courses VALUES(?,?,?,?,?,?,?,?)").bind(&dst.space).bind(&dst.term).bind(&dst.file).bind(&id).bind(row.try_get::<String>("code")?).bind(row.try_get::<String>("name")?).bind(row.try_get::<i64>("theory100")?).bind(row.try_get::<i64>("practical100")?).insert().await?;
   let rr=record_revision(tx,src,"course",&old).await?;mapping.push(lineage(tx,src,dst,"course",&old,&id,rr).await?);map.insert(old,id);
  }
  for row in teachers{
   let old:String=row.try_get("id")?;let id=accounts::random();
   tx.query("INSERT INTO scoped_instructors VALUES(?,?,?,?,?,?,?,?,?)").bind(&dst.space).bind(&dst.term).bind(&dst.file).bind(&id).bind(row.try_get::<String>("name")?).bind(row.try_get::<String>("appointment")?).bind(row.try_get::<String>("department")?).bind(row.try_get::<i64>("external")?).bind(row.try_get::<Option<i64>>("max100")?).insert().await?;
   let rr=record_revision(tx,src,"instructor",&old).await?;mapping.push(lineage(tx,src,dst,"instructor",&old,&id,rr).await?);
  }
  for row in aliases{
   let old:String=row.try_get("id")?;let id=accounts::random();let course:String=row.try_get("course")?;
   tx.query("INSERT INTO scoped_course_aliases VALUES(?,?,?,?,?,?,?,?,?,1,1)").bind(&dst.space).bind(&dst.term).bind(&dst.file).bind(&id).bind(map.get(&course).expect("course FK")).bind(row.try_get::<String>("alias")?).bind(row.try_get::<String>("curriculum")?).bind(row.try_get::<Option<i64>>("entry_from")?).bind(row.try_get::<Option<i64>>("entry_through")?).insert().await?;
   mapping.push(lineage(tx,src,dst,"alias",&old,&id,row.try_get("revision")?).await?);
  }
  let next=advance(tx,dst,rev,fr).await?;
  let after=json!({"sourceTerm":src.term,"sourceFile":src.file,"sourceFileRevision":src.expected_file_revision,"targetFile":dst.file,"targetFileRevision":fr+1,"mapping":mapping,"termSpecificDataCopied":false});
  event(tx,Some(&dst.space),Some(&dst.term),next,&actor,&role,"copyCatalog",&dst.file,Value::Null,after.clone()).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"copy":after}))
 }).await?;Ok(reply(v))
}
