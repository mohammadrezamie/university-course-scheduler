// Official semester codes are separate from immutable term IDs and legacy names.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Assign{term:String,code:String,expected_revision:i64,confirmed:bool}
fn metadata(code:&str,year:i64,season:i64)->Value{
 let season_label=match season{1=>"نیمسال اول",2=>"نیمسال دوم",3=>"تابستان",_=>unreachable!("validated semester season")};
 json!({"code":code,"academicYear":year,"nextYear":year+1,"season":season,"label":format!("{code} — {season_label} {year}–{}",year+1)})
}
fn decode(code:&str)->laravel::Result<(i64,i64)>{
 laravel::abort_unless(semester_code(code).as_deref()==Some(code),422)?;
 let year=1000+code[..3].parse::<i64>().expect("validated digits");let season=code[3..].parse::<i64>().expect("validated season");
 Ok((year,season))
}
pub(super) async fn read(tx:&mut db::Transaction<'_>,id:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT code,academic_year,season FROM scoped_term_semesters WHERE term=?").bind(id).select_one().await?;
 if let Some(row)=row{let code:String=row.try_get("code")?;let year:i64=row.try_get("academic_year")?;let season:i64=row.try_get("season")?;laravel::abort_unless(decode(&code).ok()==Some((year,season)),409)?;Ok(metadata(&code,year,season))}else{Ok(Value::Null)}
}
pub(super) async fn available(tx:&mut db::Transaction<'_>,code:&str,except:Option<&str>)->laravel::Result<()>{
 laravel::abort_unless(tx.query("SELECT term FROM scoped_term_semesters WHERE code=?").bind(code).select_one().await?.is_none(),409)?;
 // Do not steal a code-like legacy name from another term, even if unassigned.
 for row in tx.query("SELECT id,name FROM scope_terms WHERE length(name)=4").select().await?{
  let id:String=row.try_get("id")?;let name:String=row.try_get("name")?;
  laravel::abort_unless(except==Some(id.as_str())||semester_code(&name).as_deref()!=Some(code),409)?;
 }Ok(())
}
pub(super) async fn insert(tx:&mut db::Transaction<'_>,id:&str,code:&str,revision:i64)->laravel::Result<Value>{
 let (year,season)=decode(code)?;
 tx.query("INSERT INTO scoped_term_semesters VALUES(?,?,?,?,?)").bind(id).bind(code).bind(year).bind(season).bind(revision).insert().await?;
 Ok(metadata(code,year,season))
}
pub(super) async fn assign(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Assign=request.parse()?;
 laravel::abort_unless(input.confirmed,422)?;let code=semester_code(&label(&input.code)?);laravel::abort_unless(code.is_some(),422)?;let code=code.expect("code");
 let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
  let row=tx.query("SELECT name,archived,revision FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?;
  laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");let rev:i64=row.try_get("revision")?;let name:String=row.try_get("name")?;
  laravel::abort_unless(rev==input.expected_revision&&rev<MAX_REV&&row.try_get::<i64>("archived")?==0&&read(tx,&input.term).await?.is_null(),409)?;
  // A code-like legacy name can only be confirmed as that exact code, not contradicted.
  laravel::abort_unless(semester_code(&name).is_none_or(|prior|prior==code),422)?;
  available(tx,&code,Some(&input.term)).await?;
  let before=json!({"id":input.term,"name":name,"revision":rev,"archived":false});
  let mut after=before.clone();after["revision"]=json!(rev+1);after["semester"]=insert(tx,&input.term,&code,rev+1).await?;
  let n=tx.query("UPDATE scope_terms SET revision=revision+1 WHERE id=? AND revision=?").bind(&input.term).bind(rev).update().await?;laravel::abort_unless(n==1,409)?;
  event(tx,None,Some(&input.term),rev+1,&actor,&role,"assignTermSemester",&input.term,before,after.clone()).await?;
  Ok(after)
 }).await?;Ok(reply(value))
}
pub(super) async fn validate_persisted(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let rows=tx.query("SELECT m.term,m.code,m.academic_year,m.season,m.assigned_revision,t.name,t.revision FROM scoped_term_semesters m JOIN scope_terms t ON t.id=m.term").select().await?;
 for row in rows{
  let id:String=row.try_get("term")?;let code:String=row.try_get("code")?;let year:i64=row.try_get("academic_year")?;let season:i64=row.try_get("season")?;let assigned:i64=row.try_get("assigned_revision")?;let rev:i64=row.try_get("revision")?;let name:String=row.try_get("name")?;
  laravel::abort_unless(decode(&code).ok()==Some((year,season))&&(1..=rev).contains(&assigned)&&semester_code(&name).is_none_or(|prior|prior==code),409)?;
  let operation=if assigned==1{"publishTerm"}else{"assignTermSemester"};
  let audit=tx.query("SELECT after_value FROM scope_events WHERE space IS NULL AND term=? AND entity=? AND revision=? AND role='root' AND operation=?").bind(&id).bind(&id).bind(assigned).bind(operation).select_one().await?;
  laravel::abort_unless(audit.is_some(),409)?;let a:Value=serde_json::from_str(&audit.expect("semester audit").try_get::<String>("after_value")?)?;
  laravel::abort_unless(a["semester"]==metadata(&code,year,season)&&a["id"]==id&&a["name"]==name&&a["revision"]==assigned&&a["archived"]==false,409)?;
 }
 laravel::abort_unless(tx.query("SELECT 1 FROM scope_events e WHERE e.space IS NULL AND e.operation IN ('publishTerm','assignTermSemester') AND json_type(e.after_value,'$.semester')='object' AND NOT EXISTS(SELECT 1 FROM scoped_term_semesters m WHERE m.term=e.term AND m.assigned_revision=e.revision AND m.code=json_extract(e.after_value,'$.semester.code')) LIMIT 1").select_one().await?.is_none(),409)?;
 Ok(())
}
