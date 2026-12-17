// File-local catalog versioning and explicit reuse, never inferred equivalence.
use super::*;
use std::collections::BTreeSet;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Metadata{major:Option<String>,degree:Option<String>,track:Option<String>,cohort:Option<String>,curriculum:Option<String>,#[serde(default)] teaching_categories:Option<Vec<String>>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Alias{title:String,curriculum:String,entry_from:Option<String>,entry_through:Option<String>,state:String,evidence:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CourseChange{stamp:Stamp,id:String,expected_record_revision:i64,code:String,name:String,theory100:i64,practical100:i64,metadata:Metadata,aliases:Vec<Alias>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct InstructorChange{stamp:Stamp,id:String,expected_record_revision:i64,name:String,appointment:String,department:Option<String>,external:bool,max100:Option<i64>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Detail{stamp:Stamp,kind:String,id:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Pick{id:String,expected_record_revision:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct CopyRequest{source:Stamp,target:Stamp,courses:Vec<Pick>,instructors:Vec<Pick>}
fn optional(v:&Option<String>)->laravel::Result<Option<String>>{
 v.as_deref().map(|s|crate::catalog_text::text(s,true)).transpose()
}
fn blank_metadata()->Value{json!({"major":null,"degree":null,"track":null,"cohort":null,"curriculum":null})}
fn metadata(m:&Metadata)->laravel::Result<Value>{
 Ok(json!({"major":optional(&m.major)?,"degree":optional(&m.degree)?,"track":optional(&m.track)?,"cohort":optional(&m.cohort)?,"curriculum":optional(&m.curriculum)?}))
}
fn entry(v:&Option<String>)->laravel::Result<Option<String>>{
 let n=optional(v)?;
 laravel::abort_unless(n.as_ref().is_none_or(|s|s.len()==4&&s.bytes().all(|b|b.is_ascii_digit())),422)?;
 Ok(n)
}
fn aliases(values:&[Alias])->laravel::Result<Value>{
 laravel::abort_unless(values.len()<=20,422)?;
 let mut seen=BTreeSet::new();let mut result=Vec::new();
 for a in values{
  let title=crate::catalog_text::text(&a.title,true)?;let curriculum=crate::catalog_text::text(&a.curriculum,true)?;
  let from=entry(&a.entry_from)?;let through=entry(&a.entry_through)?;let evidence=optional(&a.evidence)?;
  laravel::abort_unless(from.as_ref().zip(through.as_ref()).is_none_or(|(a,b)|a<=b),422)?;
  laravel::abort_unless(matches!(a.state.as_str(),"pending"|"confirmed"|"rejected")&&(a.state!="confirmed"||evidence.is_some()),422)?;
  laravel::abort_unless(seen.insert((title.clone(),curriculum.clone(),from.clone(),through.clone())),422)?;
  result.push(json!({"title":title,"curriculum":curriculum,"entryFrom":from,"entryThrough":through,"state":a.state,"evidence":evidence}));
 }
 Ok(json!(result))
}
async fn course(tx:&mut db::Transaction<'_>,s:&Stamp,id:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT c.code,c.name,c.theory100,c.practical100,m.revision,m.metadata,m.aliases,m.source_term,m.source_file,m.source_id,m.source_revision FROM scoped_courses c LEFT JOIN scoped_course_meta m ON m.space=c.space AND m.term=c.term AND m.file=c.file AND m.course=c.id WHERE c.space=? AND c.term=? AND c.file=? AND c.id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(id).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("course");
 let mut value=course_json(id,&row.try_get::<String>("code")?,&row.try_get::<String>("name")?,row.try_get("theory100")?,row.try_get("practical100")?);
 value["recordRevision"]=json!(row.try_get::<Option<i64>>("revision")?.unwrap_or(1));
 value["metadata"]=match row.try_get::<Option<String>>("metadata")?{Some(v)=>serde_json::from_str(&v)?,None=>blank_metadata()};
 value["aliases"]=match row.try_get::<Option<String>>("aliases")?{Some(v)=>serde_json::from_str(&v)?,None=>json!([])};
 value["origin"]=if let Some(source)=row.try_get::<Option<String>>("source_id")?{json!({"term":row.try_get::<String>("source_term")?,"file":row.try_get::<String>("source_file")?,"id":source,"recordRevision":row.try_get::<i64>("source_revision")?})}else{Value::Null};
 Ok(value)
}
async fn instructor(tx:&mut db::Transaction<'_>,s:&Stamp,id:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT i.name,i.appointment,i.department,i.external,i.max100,m.revision,m.source_term,m.source_file,m.source_id,m.source_revision FROM scoped_instructors i LEFT JOIN scoped_instructor_meta m ON m.space=i.space AND m.term=i.term AND m.file=i.file AND m.instructor=i.id WHERE i.space=? AND i.term=? AND i.file=? AND i.id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(id).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("teacher");
 let mut value=instructor_json(id,&row.try_get::<String>("name")?,&row.try_get::<String>("appointment")?,&row.try_get::<String>("department")?,row.try_get::<i64>("external")?==1,row.try_get("max100")?);
 value["recordRevision"]=json!(row.try_get::<Option<i64>>("revision")?.unwrap_or(1));
 value["origin"]=if let Some(source)=row.try_get::<Option<String>>("source_id")?{json!({"term":row.try_get::<String>("source_term")?,"file":row.try_get::<String>("source_file")?,"id":source,"recordRevision":row.try_get::<i64>("source_revision")?})}else{Value::Null};
 Ok(value)
}
pub(crate) async fn detail(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Detail=request.parse()?;let s=&input.stamp;
 laravel::abort_unless(matches!(input.kind.as_str(),"course"|"instructor"),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  let record=if input.kind=="course"{course(tx,s,&input.id).await?}else{instructor(tx,s,&input.id).await?};
  Ok(json!({"revision":rev,"fileRevision":fr,"archived":archived,"record":record,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(crate) async fn change_course(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:CourseChange=request.parse()?;let s=&input.stamp;
 let code=crate::catalog_text::text(&input.code,false)?;let name=crate::catalog_text::text(&input.name,true)?;
 let (t,p)=(input.theory100,input.practical100);let mut meta=metadata(&input.metadata)?;let a=aliases(&input.aliases)?;
 laravel::abort_unless((0..=1000000).contains(&t)&&(0..=1000000).contains(&p)&&t+p>0,422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let before=course(tx,s,&input.id).await?;
  if let Some(cats)=&input.metadata.teaching_categories{let unique=cats.iter().collect::<BTreeSet<_>>();laravel::abort_unless(cats.len()<=7&&unique.len()==cats.len()&&cats.iter().all(|c|super::super::choices::category_valid(c)),422)?;meta["teachingCategories"]=json!(unique);}else if let Some(cats)=before["metadata"].get("teachingCategories"){meta["teachingCategories"]=cats.clone();}
  let rr=before["recordRevision"].as_i64().expect("record revision");
  laravel::abort_unless(rr==input.expected_record_revision&&rr<MAX_REV,409)?;
  let mut after=course_json(&input.id,&code,&name,t,p);
  let base_changed=before["code"]!=after["code"]||before["name"]!=after["name"]||before["theory100"]!=after["theory100"]||before["practical100"]!=after["practical100"];
  // A category change must not reinterpret a live generated-policy session.
  let category_changed=before["metadata"].get("teachingCategories").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])!=after["metadata"].get("teachingCategories").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[]);
  if category_changed{
   let used=tx.query("SELECT 1 FROM scoped_participations p JOIN scoped_draft_sessions s ON s.space=p.space AND s.term=p.term AND s.offering=p.offering AND s.cancelled=0 WHERE p.space=? AND p.term=? AND p.file=? AND p.course=? AND EXISTS(SELECT 1 FROM scoped_teaching_policies q WHERE q.space=s.space AND q.term=s.term AND q.context=s.context AND json_type(q.body,'$.generation')='object' AND q.revision=(SELECT max(v.revision) FROM scoped_teaching_policies v WHERE v.space=q.space AND v.term=q.term AND v.context=q.context)) LIMIT 1").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).select_one().await?;
   laravel::abort_unless(used.is_none(),409)?;
  }
  if base_changed{
   // Historical participants, evaluation, demand and eligibility retain their identity/signature.
   let used=tx.query("SELECT 1 WHERE EXISTS(SELECT 1 FROM scoped_participations WHERE space=?1 AND term=?2 AND file=?3 AND course=?4) OR EXISTS(SELECT 1 FROM scoped_manual_evaluations WHERE space=?1 AND term=?2 AND file=?3 AND course=?4) OR EXISTS(SELECT 1 FROM scoped_course_demand WHERE space=?1 AND term=?2 AND file=?3 AND course=?4) OR EXISTS(SELECT 1 FROM scoped_teacher_rules r,json_each(r.eligible) j WHERE r.space=?1 AND r.term=?2 AND json_extract(j.value,'$[0]')=?3 AND json_extract(j.value,'$[1]')=?4)").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).select_one().await?;
   laravel::abort_unless(used.is_none(),409)?;
  }
  after["metadata"]=meta.clone();after["aliases"]=a.clone();after["origin"]=before["origin"].clone();after["recordRevision"]=json!(rr);
  laravel::abort_unless(before!=after,422)?;
  tx.query("UPDATE scoped_courses SET code=?,name=?,theory100=?,practical100=? WHERE space=? AND term=? AND file=? AND id=?").bind(&code).bind(&name).bind(t).bind(p).bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).update().await?;
  tx.query("INSERT INTO scoped_course_meta(space,term,file,course,revision,metadata,aliases) VALUES(?,?,?,?,?,?,?) ON CONFLICT(space,term,file,course) DO UPDATE SET revision=excluded.revision,metadata=excluded.metadata,aliases=excluded.aliases").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).bind(rr+1).bind(serde_json::to_string(&meta)?).bind(serde_json::to_string(&a)?).insert().await?;
  let next=advance(tx,s,rev,fr).await?;after["recordRevision"]=json!(rr+1);
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"changeCourse",&input.id,json!({"file":s.file,"fileRevision":fr,"record":before}),json!({"file":s.file,"fileRevision":fr+1,"record":after})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"record":after,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(crate) async fn change_instructor(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:InstructorChange=request.parse()?;let s=&input.stamp;
 let name=crate::catalog_text::text(&input.name,true)?;let department=crate::catalog_text::text(input.department.as_deref().unwrap_or(""),false)?;
 laravel::abort_unless(matches!(input.appointment.as_str(),"faculty"|"visiting"|"assistant"|"unknown")&&input.max100.is_none_or(|v|(0..=1000000).contains(&v))&&(!input.external||!department.is_empty()),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let before=instructor(tx,s,&input.id).await?;let rr=before["recordRevision"].as_i64().expect("record revision");
  laravel::abort_unless(rr==input.expected_record_revision&&rr<MAX_REV,409)?;
  let mut after=instructor_json(&input.id,&name,&input.appointment,&department,input.external,input.max100);
  if before["name"]!=after["name"]{
   let used=tx.query("SELECT 1 WHERE EXISTS(SELECT 1 FROM scoped_draft_sessions WHERE space=?1 AND term=?2 AND instructor_file=?3 AND instructor=?4) OR EXISTS(SELECT 1 FROM scoped_manual_evaluations WHERE space=?1 AND term=?2 AND file=?3 AND instructor=?4) OR EXISTS(SELECT 1 FROM scoped_teacher_rules WHERE space=?1 AND term=?2 AND instructor_file=?3 AND instructor=?4)").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).select_one().await?;
   laravel::abort_unless(used.is_none(),409)?;
  }
  after["origin"]=before["origin"].clone();after["recordRevision"]=json!(rr);
  laravel::abort_unless(before!=after,422)?;
  tx.query("UPDATE scoped_instructors SET name=?,appointment=?,department=?,external=?,max100=? WHERE space=? AND term=? AND file=? AND id=?").bind(&name).bind(&input.appointment).bind(&department).bind(i64::from(input.external)).bind(input.max100).bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).update().await?;
  tx.query("INSERT INTO scoped_instructor_meta(space,term,file,instructor,revision) VALUES(?,?,?,?,?) ON CONFLICT(space,term,file,instructor) DO UPDATE SET revision=excluded.revision").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.id).bind(rr+1).insert().await?;
  let next=advance(tx,s,rev,fr).await?;after["recordRevision"]=json!(rr+1);
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"changeInstructor",&input.id,json!({"file":s.file,"fileRevision":fr,"record":before}),json!({"file":s.file,"fileRevision":fr+1,"record":after})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"record":after,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(crate) async fn copy(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:CopyRequest=request.parse()?;let s=&input.source;let t=&input.target;
 laravel::abort_unless(s.space==t.space&&s.file!=t.file&&(1..=40).contains(&(input.courses.len()+input.instructors.len())),422)?;
 for picks in [&input.courses,&input.instructors]{let mut ids=BTreeSet::new();for p in picks{laravel::abort_unless(ids.insert(&p.id),422)?;}}
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,t,true).await?;
  context(tx,&token,s,false).await?; // archived source is readable, target must be active
  let mut courses=Vec::new();let mut instructors=Vec::new();
  for pick in &input.courses{
   let src=course(tx,s,&pick.id).await?;
   laravel::abort_unless(src["recordRevision"]==pick.expected_record_revision,409)?;
   laravel::abort_unless(tx.query("SELECT course FROM scoped_course_meta WHERE space=? AND term=? AND file=? AND source_term=? AND source_file=? AND source_id=?").bind(&t.space).bind(&t.term).bind(&t.file).bind(&s.term).bind(&s.file).bind(&pick.id).select_one().await?.is_none(),409)?;
   let id=accounts::random();let code=src["code"].as_str().expect("code");let name=src["name"].as_str().expect("name");let theory=src["theory100"].as_i64().expect("credit");let practical=src["practical100"].as_i64().expect("credit");
   tx.query("INSERT INTO scoped_courses VALUES(?,?,?,?,?,?,?,?)").bind(&t.space).bind(&t.term).bind(&t.file).bind(&id).bind(code).bind(name).bind(theory).bind(practical).insert().await?;
   let mut a=src["aliases"].clone();for alias in a.as_array_mut().expect("aliases"){alias["state"]=json!("pending");alias["evidence"]=Value::Null;}
   tx.query("INSERT INTO scoped_course_meta VALUES(?,?,?,?,1,?,?,?,?,?,?)").bind(&t.space).bind(&t.term).bind(&t.file).bind(&id).bind(serde_json::to_string(&src["metadata"])?).bind(serde_json::to_string(&a)?).bind(&s.term).bind(&s.file).bind(&pick.id).bind(pick.expected_record_revision).insert().await?;
   courses.push(course(tx,t,&id).await?);
  }
  for pick in &input.instructors{
   let src=instructor(tx,s,&pick.id).await?;
   laravel::abort_unless(src["recordRevision"]==pick.expected_record_revision,409)?;
   laravel::abort_unless(tx.query("SELECT instructor FROM scoped_instructor_meta WHERE space=? AND term=? AND file=? AND source_term=? AND source_file=? AND source_id=?").bind(&t.space).bind(&t.term).bind(&t.file).bind(&s.term).bind(&s.file).bind(&pick.id).select_one().await?.is_none(),409)?;
   let id=accounts::random();
   tx.query("INSERT INTO scoped_instructors VALUES(?,?,?,?,?,?,?,?,NULL)").bind(&t.space).bind(&t.term).bind(&t.file).bind(&id).bind(src["name"].as_str().expect("name")).bind(src["appointment"].as_str().expect("appointment")).bind(src["department"].as_str().expect("department")).bind(i64::from(src["external"].as_bool().expect("external"))).insert().await?;
   tx.query("INSERT INTO scoped_instructor_meta VALUES(?,?,?,?,1,?,?,?,?)").bind(&t.space).bind(&t.term).bind(&t.file).bind(&id).bind(&s.term).bind(&s.file).bind(&pick.id).bind(pick.expected_record_revision).insert().await?;
   instructors.push(instructor(tx,t,&id).await?);
  }
  let next=advance(tx,t,rev,fr).await?;
  event(tx,Some(&t.space),Some(&t.term),next,&actor,&role,"copyExplicitCatalog",&t.file,json!({"file":t.file,"fileRevision":fr}),json!({"file":t.file,"fileRevision":fr+1,"sourceTerm":s.term,"sourceFile":s.file,"courses":courses,"instructors":instructors})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"courses":courses,"instructors":instructors,"termSpecificDataCopied":false,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
