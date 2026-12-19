// File-local report annotations; preserve superseded data in audit and suppress stale projections.
use super::*;
use std::collections::BTreeSet;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Read{stamp:Stamp,kind:String,entity:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Save{stamp:Stamp,kind:String,entity:Option<String>,expected_record_revision:i64,fields:Value}
fn key(kind:&str,id:Option<&str>)->laravel::Result<String>{
 let id=id.unwrap_or("");
 laravel::abort_unless((kind=="header"&&id.is_empty())||(matches!(kind,"offering"|"session"|"pending")&&!id.is_empty()&&id.len()<=250),422)?;
 Ok(id.to_owned())
}
fn exact(v:&Value,keys:&[&str])->laravel::Result<()>{
 laravel::abort_unless(v.as_object().is_some_and(|o|o.len()==keys.len()&&keys.iter().all(|k|o.contains_key(*k))),422)?;Ok(())
}
fn optional(v:&Value)->laravel::Result<Value>{
 if v.is_null(){return Ok(Value::Null)}
 laravel::abort_unless(v.is_string(),422)?;
 Ok(json!(crate::catalog_text::text(v.as_str().expect("text"),true)?))
}
fn clock(v:&Value)->laravel::Result<Value>{
 let x=optional(v)?;
 if let Some(s)=x.as_str(){
  let b=s.as_bytes();laravel::abort_unless(b.len()==5&&b[2]==b':'&&b.iter().enumerate().all(|(i,c)|i==2||c.is_ascii_digit()),422)?;
  laravel::abort_unless(s[..2].parse::<u8>().unwrap_or(99)<24&&s[3..].parse::<u8>().unwrap_or(99)<60,422)?;
 }
 Ok(x)
}
async fn signature(tx:&mut db::Transaction<'_>,s:&Stamp,kind:&str,id:&str)->laravel::Result<Value>{
 match kind{
  "header"=>Ok(json!({"file":s.file})),
  "pending"=>{
   let row=tx.query("SELECT theory100,practical100 FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(id).select_one().await?;
   laravel::abort_unless(row.is_some(),404)?;let row=row.expect("course");
   Ok(json!({"theory100":row.try_get::<i64>("theory100")?,"practical100":row.try_get::<i64>("practical100")?}))
  },
  "offering"=>{
   let row=tx.query("SELECT o.revision FROM scoped_offerings o WHERE o.space=? AND o.term=? AND o.id=? AND o.cancelled=0 AND EXISTS(SELECT 1 FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id AND p.file=?)").bind(&s.space).bind(&s.term).bind(id).bind(&s.file).select_one().await?;
   laravel::abort_unless(row.is_some(),404)?;Ok(json!({"offeringRevision":row.expect("offering").try_get::<i64>("revision")?}))
  },
  "session"=>{
   let row=tx.query("SELECT d.revision,d.instructor,d.instructor_file,o.revision AS offering_revision FROM scoped_draft_sessions d JOIN scoped_offerings o ON o.space=d.space AND o.term=d.term AND o.id=d.offering WHERE d.space=? AND d.term=? AND d.id=? AND d.cancelled=0 AND o.cancelled=0 AND EXISTS(SELECT 1 FROM scoped_participations p WHERE p.space=d.space AND p.term=d.term AND p.offering=d.offering AND p.file=?)").bind(&s.space).bind(&s.term).bind(id).bind(&s.file).select_one().await?;
   laravel::abort_unless(row.is_some(),404)?;let row=row.expect("session");
   Ok(json!({"sessionRevision":row.try_get::<i64>("revision")?,"offeringRevision":row.try_get::<i64>("offering_revision")?,"instructor":row.try_get::<String>("instructor")?,"instructorFile":row.try_get::<String>("instructor_file")?}))
  },
  _=>{laravel::abort_unless(false,422)?;unreachable!()}
 }
}
async fn fields(tx:&mut db::Transaction<'_>,s:&Stamp,kind:&str,id:&str,v:&Value)->laravel::Result<Value>{
 match kind{
  "header"=>{
   exact(v,&["major","degree","track","programCode","headName"])?;
   Ok(json!({"major":optional(&v["major"])?,"degree":optional(&v["degree"])?,"track":optional(&v["track"])?,"programCode":optional(&v["programCode"])?,"headName":optional(&v["headName"])?}))
  },
  "pending"=>{
   exact(v,&["notes","capacity"])?;
   laravel::abort_unless(v["capacity"].is_null()||v["capacity"].as_i64().is_some_and(|n|(0..=1000000).contains(&n)),422)?;
   Ok(json!({"notes":optional(&v["notes"])?,"capacity":v["capacity"]}))
  },
  "session"=>{
   exact(v,&["givenName","familyName"])?;
   Ok(json!({"givenName":optional(&v["givenName"])?,"familyName":optional(&v["familyName"])?}))
  },
  "offering"=>{
   exact(v,&["notes","examDate","examTime","groupNumber","equivalents"])?;
   let entries=v["equivalents"].as_array();laravel::abort_unless(entries.is_some_and(|e|e.len()<=100),422)?;
   let mut seen=BTreeSet::new();let mut eq=Vec::new();
   for e in entries.expect("equivalents"){
    exact(e,&["file","course","type","programCode"])?;
    let f=e["file"].as_str().unwrap_or("");let c=e["course"].as_str().unwrap_or("");
    laravel::abort_unless(!f.is_empty()&&!c.is_empty()&&seen.insert((f,c)),422)?;
    laravel::abort_unless(tx.query("SELECT 1 FROM scoped_participations WHERE space=? AND term=? AND offering=? AND file=? AND course=? AND kind='equivalent'").bind(&s.space).bind(&s.term).bind(id).bind(f).bind(c).select_one().await?.is_some(),404)?;
    eq.push(json!({"file":f,"course":c,"type":optional(&e["type"])?,"programCode":optional(&e["programCode"])?}));
   }
   eq.sort_by_key(|e|(e["file"].as_str().unwrap_or("").to_owned(),e["course"].as_str().unwrap_or("").to_owned()));
   Ok(json!({"notes":optional(&v["notes"])?,"examDate":optional(&v["examDate"])?,"examTime":clock(&v["examTime"])?,"groupNumber":optional(&v["groupNumber"])?,"equivalents":eq}))
  },
  _=>{laravel::abort_unless(false,422)?;unreachable!()}
 }
}
// Institution-specific code series are opaque instructions, not academic codes.
const REGISTRATION_FIELDS:[&str;2]=["registrationCodeSeries","registrationInstruction"];
// HTTP middleware trims strings and converts empty strings to null. A bounded
// sequence of UTF-16 units preserves the exact browser value, including blank.
fn registration_input(v:&Value)->laravel::Result<Value>{
 if !v.is_object(){return registration_text(v)}
 exact(v,&["utf16"])?;
 let units=v["utf16"].as_array();
 laravel::abort_unless(units.is_some_and(|a|a.len()<=250),422)?;
 let codes=units.expect("checked units").iter()
  .map(|x|x.as_u64().and_then(|n|u16::try_from(n).ok())).collect::<Option<Vec<_>>>();
 let decoded=codes.and_then(|c|String::from_utf16(&c).ok());
 laravel::abort_unless(decoded.is_some(),422)?;
 registration_text(&Value::String(decoded.expect("checked UTF-16")))
}
fn registration_text(v:&Value)->laravel::Result<Value>{
 if v.is_null(){return Ok(Value::Null)}
 let s=v.as_str().unwrap_or("");
 laravel::abort_unless(v.is_string()&&s.encode_utf16().count()<=250&&!s.chars().any(|c|c.is_control()),422)?;
 Ok(v.clone())
}
async fn record(tx:&mut db::Transaction<'_>,space:&str,term:&str,file:&str,kind:&str,id:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT revision,signature,body FROM scoped_report_details WHERE space=? AND term=? AND file=? AND kind=? AND entity=?").bind(space).bind(term).bind(file).bind(kind).bind(id).select_one().await?;
 if let Some(row)=row{
  Ok(json!({"revision":row.try_get::<i64>("revision")?,"signature":serde_json::from_str::<Value>(&row.try_get::<String>("signature")?)?,"fields":serde_json::from_str::<Value>(&row.try_get::<String>("body")?)?}))
 }else{Ok(Value::Null)}
}
// The caller has already authorized the exact snapshot and supplies the current identity signature.
pub(crate) async fn projected(tx:&mut db::Transaction<'_>,space:&str,term:&str,file:&str,kind:&str,id:&str,sig:Value)->laravel::Result<Value>{
 let row=record(tx,space,term,file,kind,id).await?;
 Ok(if row["signature"]==sig{row["fields"].clone()}else{Value::Null})
}
pub(crate) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Read=request.parse()?;let s=&input.stamp;let id=key(&input.kind,input.entity.as_deref())?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  let sig=signature(tx,s,&input.kind,&id).await?;let row=record(tx,&s.space,&s.term,&s.file,&input.kind,&id).await?;
  Ok(json!({"revision":rev,"fileRevision":fr,"archived":archived,"record":row,"current":row["signature"]==sig}))
 }).await?;Ok(reply(v))
}
pub(crate) async fn save(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Save=request.parse()?;let s=&input.stamp;let id=key(&input.kind,input.entity.as_deref())?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  let sig=signature(tx,s,&input.kind,&id).await?;
  let before=record(tx,&s.space,&s.term,&s.file,&input.kind,&id).await?;let rr=before["revision"].as_i64().unwrap_or(0);
  // Old clients omit these optional fields; omission must not silently erase them.
  let mut base=input.fields.clone();let mut extension=serde_json::Map::new();
  if matches!(input.kind.as_str(),"header"|"offering"){
   if let Some(obj)=base.as_object_mut(){for k in REGISTRATION_FIELDS{
    if let Some(value)=obj.remove(k){extension.insert(k.to_owned(),registration_input(&value)?);}
    else if let Some(value)=before["fields"].get(k){extension.insert(k.to_owned(),registration_text(value)?);}
   }}
  }
  let mut f=fields(tx,s,&input.kind,&id,&base).await?;
  if let Some(obj)=f.as_object_mut(){obj.extend(extension);}
  laravel::abort_unless(rr==input.expected_record_revision&&rr<MAX_REV,409)?;
  laravel::abort_unless(before["signature"]!=sig||before["fields"]!=f,422)?;
  tx.query("INSERT INTO scoped_report_details VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(space,term,file,kind,entity) DO UPDATE SET revision=excluded.revision,signature=excluded.signature,body=excluded.body").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.kind).bind(&id).bind(rr+1).bind(serde_json::to_string(&sig)?).bind(serde_json::to_string(&f)?).insert().await?;
  let next=advance(tx,s,rev,fr).await?;let after=json!({"revision":rr+1,"signature":sig,"fields":f});
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"saveReportDetails",&id,json!({"file":s.file,"kind":input.kind,"fileRevision":fr,"record":before}),json!({"file":s.file,"kind":input.kind,"fileRevision":fr+1,"record":after})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"record":after,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
