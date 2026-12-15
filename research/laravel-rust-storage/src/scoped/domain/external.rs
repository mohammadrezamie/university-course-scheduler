// Explicit reported external coordination. No foreign tenant identifier or resource booking.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Details{
 source_department:String,responsible_department:Option<String>,status:String,requested_seats:Option<i64>,reserved_seats:Option<i64>,
 reported_instructor:Option<String>,reported_appointment:Option<String>,reported_home_department:Option<String>,group_number:Option<String>,
 day:Option<i64>,start_minute:Option<i64>,end_minute:Option<i64>,reviewer:Option<String>,evidence_ref:Option<String>,
 local_offering:Option<String>,expected_offering_revision:Option<i64>
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Save{stamp:Stamp,id:Option<String>,course:String,direction:String,expected_record_revision:i64,details:Details}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Page{stamp:Stamp,limit:i64,after:Option<String>}
fn optional(v:&Option<String>)->laravel::Result<Option<String>>{v.as_deref().map(|x|crate::catalog_text::text(x,true)).transpose()}
fn bounded(v:Option<i64>)->bool{v.is_none_or(|x|(0..=1_000_000).contains(&x))}
fn normalize(d:&Details)->laravel::Result<Value>{
 let dept=crate::catalog_text::text(&d.source_department,true)?;let responsible=optional(&d.responsible_department)?;
 let reviewer=optional(&d.reviewer)?;let evidence=optional(&d.evidence_ref)?;
 laravel::abort_unless(matches!(d.status.as_str(),"pending"|"confirmed"|"rejected"|"cancelled")&&bounded(d.requested_seats)&&bounded(d.reserved_seats),422)?;
 laravel::abort_unless(if matches!(d.status.as_str(),"confirmed"|"rejected"){reviewer.is_some()&&evidence.is_some()}else{reviewer.is_none()&&evidence.is_none()},422)?;
 laravel::abort_unless(d.status=="confirmed"||d.reserved_seats.is_none(),422)?;
 laravel::abort_unless(d.status!="confirmed"||responsible.is_some(),422)?;
 laravel::abort_unless(d.requested_seats.zip(d.reserved_seats).is_none_or(|(a,b)|b<=a),422)?;
 laravel::abort_unless(d.reported_appointment.as_deref().is_none_or(|v|matches!(v,"faculty"|"visiting"|"assistant"|"unknown")),422)?;
 laravel::abort_unless(match (d.day,d.start_minute,d.end_minute){(None,None,None)=>true,(Some(day),Some(start),Some(end))=>(0..=6).contains(&day)&&(0..=1439).contains(&start)&&(1..=1440).contains(&end)&&start<end,_=>false},422)?;
 laravel::abort_unless(d.local_offering.is_some()==d.expected_offering_revision.is_some(),422)?;
 Ok(json!({"sourceDepartment":dept,"responsibleDepartment":responsible,"status":d.status,"requestedSeats":d.requested_seats,"reservedSeats":d.reserved_seats,
 "reportedInstructor":optional(&d.reported_instructor)?,"reportedAppointment":d.reported_appointment,"reportedHomeDepartment":optional(&d.reported_home_department)?,
 "groupNumber":optional(&d.group_number)?,"day":d.day,"startMinute":d.start_minute,"endMinute":d.end_minute,"reviewer":reviewer,"evidenceRef":evidence}))
}
async fn one(tx:&mut db::Transaction<'_>,s:&Stamp,id:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT id,course,revision,direction,body,offering,offering_revision FROM scoped_external_deliveries WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(id).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("external request");
 Ok(json!({"id":row.try_get::<String>("id")?,"course":row.try_get::<String>("course")?,"revision":row.try_get::<i64>("revision")?,"direction":row.try_get::<String>("direction")?,"details":serde_json::from_str::<Value>(&row.try_get::<String>("body")?)?,"localOffering":row.try_get::<Option<String>>("offering")?,"offeringRevision":row.try_get::<Option<i64>>("offering_revision")?}))
}
pub(crate) async fn save(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Save=request.parse()?;let s=&input.stamp;
 laravel::abort_unless(matches!(input.direction.as_str(),"inbound"|"outbound"),422)?;
 let body=normalize(&input.details)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev,fr,_)=context(tx,&token,s,true).await?;
  laravel::abort_unless(tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).select_one().await?.is_some(),404)?;
  let (id,before,rr)=if let Some(id)=&input.id{
   let before=one(tx,s,id).await?;let rr=before["revision"].as_i64().expect("external revision");
   laravel::abort_unless(before["course"]==input.course&&before["direction"]==input.direction&&before["details"]["status"]!="cancelled",409)?;
   (id.clone(),before,rr)
  }else{
   laravel::abort_unless(matches!(input.details.status.as_str(),"pending"|"confirmed"),422)?;
   (accounts::random(),Value::Null,0)
  };
  laravel::abort_unless(rr==input.expected_record_revision&&rr<MAX_REV,409)?;
  if let Some(o)=&input.details.local_offering{
   laravel::abort_unless(input.direction=="inbound"&&input.details.status=="confirmed",422)?;
   let row=tx.query("SELECT o.revision,o.capacity,p.seats FROM scoped_offerings o JOIN scoped_participations p ON p.space=o.space AND p.term=o.term AND p.offering=o.id WHERE o.space=? AND o.term=? AND o.id=? AND o.cancelled=0 AND p.file=? AND p.course=?").bind(&s.space).bind(&s.term).bind(o).bind(&s.file).bind(&input.course).select_one().await?;
   laravel::abort_unless(row.is_some(),404)?;let row=row.expect("local link");
   laravel::abort_unless(Some(row.try_get::<i64>("revision")?)==input.details.expected_offering_revision,409)?;
   let reserved=input.details.reserved_seats;let seats:Option<i64>=row.try_get("seats")?;let capacity:Option<i64>=row.try_get("capacity")?;
   let pinned=input.details.expected_offering_revision;
   // Bound aggregate known current linked reservations, excluding this record on correction.
   let known=tx.query("SELECT coalesce(sum(CAST(json_extract(body,'$.reservedSeats') AS INTEGER)),0) FROM scoped_external_deliveries WHERE space=? AND term=? AND offering=? AND offering_revision=? AND id<>? AND json_extract(body,'$.status')='confirmed'").bind(&s.space).bind(&s.term).bind(o).bind(pinned).bind(&id).scalar::<i64>().await?.unwrap_or(0);
   let known_part=tx.query("SELECT coalesce(sum(CAST(json_extract(body,'$.reservedSeats') AS INTEGER)),0) FROM scoped_external_deliveries WHERE space=? AND term=? AND file=? AND course=? AND offering=? AND offering_revision=? AND id<>? AND json_extract(body,'$.status')='confirmed'").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).bind(o).bind(pinned).bind(&id).scalar::<i64>().await?.unwrap_or(0);
   let total=known.checked_add(reserved.unwrap_or(0));let part_total=known_part.checked_add(reserved.unwrap_or(0));
   laravel::abort_unless(total.is_some_and(|n|capacity.is_none_or(|c|n<=c))&&part_total.is_some_and(|n|seats.is_none_or(|c|n<=c)),422)?;
  }
  laravel::abort_unless(before.is_null()||before["details"]!=body||before["localOffering"]!=json!(input.details.local_offering)||before["offeringRevision"]!=json!(input.details.expected_offering_revision),422)?;
  tx.query("INSERT INTO scoped_external_deliveries VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(space,term,file,id) DO UPDATE SET revision=excluded.revision,body=excluded.body,offering=excluded.offering,offering_revision=excluded.offering_revision").bind(&s.space).bind(&s.term).bind(&s.file).bind(&input.course).bind(&id).bind(rr+1).bind(&input.direction).bind(serde_json::to_string(&body)?).bind(input.details.local_offering.as_deref()).bind(input.details.expected_offering_revision).insert().await?;
  let next=advance(tx,s,rev,fr).await?;let after=one(tx,s,&id).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"saveExternalDelivery",&id,json!({"file":s.file,"fileRevision":fr,"record":before}),json!({"file":s.file,"fileRevision":fr+1,"record":after})).await?;
  Ok(json!({"revision":next,"fileRevision":fr+1,"record":after,"resourceBooking":false,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(crate) async fn page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Page=request.parse()?;let s=&input.stamp;let conn=db::default_connection()?;
 laravel::abort_unless((1..=100).contains(&input.limit),422)?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  if let Some(a)=&input.after{laravel::abort_unless(tx.query("SELECT id FROM scoped_external_deliveries WHERE space=? AND term=? AND file=? AND id=?").bind(&s.space).bind(&s.term).bind(&s.file).bind(a).select_one().await?.is_some(),422)?;}
  let rows=tx.query("SELECT id FROM scoped_external_deliveries WHERE space=? AND term=? AND file=? AND id>? ORDER BY id LIMIT ?").bind(&s.space).bind(&s.term).bind(&s.file).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let mut items=Vec::new();for row in rows.iter().take(input.limit as usize){
   let id:String=row.try_get("id")?;let mut v=one(tx,s,&id).await?;
   let link=if let Some(o)=v["localOffering"].as_str(){tx.query("SELECT revision FROM scoped_offerings WHERE space=? AND term=? AND id=? AND cancelled=0").bind(&s.space).bind(&s.term).bind(o).scalar::<i64>().await?==v["offeringRevision"].as_i64()}else{false};
   v["localLinkCurrent"]=json!(link);items.push(v);
  }
  let next=if rows.len()>input.limit as usize{items.last().expect("page")["id"].clone()}else{Value::Null};
  Ok(json!({"revision":rev,"fileRevision":fr,"archived":archived,"items":items,"nextAfter":next,"resourceBooking":false}))
 }).await?;Ok(reply(v))
}
// Only sanitized report fields; no reviewer/evidence or foreign identity. Student only receives
// explicitly reported confirmed outbound intervals, separate from local physical sessions.
pub(crate) async fn projection(tx:&mut db::Transaction<'_>,space:&str,term:&str,file:&str,education:bool)->laravel::Result<Vec<Value>>{
 let rows=tx.query("SELECT d.id,d.course,d.direction,d.body,d.offering,d.offering_revision,o.revision AS current_offering,c.name,c.theory100,c.practical100 FROM scoped_external_deliveries d JOIN scoped_courses c ON c.space=d.space AND c.term=d.term AND c.file=d.file AND c.id=d.course LEFT JOIN scoped_offerings o ON o.space=d.space AND o.term=d.term AND o.id=d.offering AND o.cancelled=0 WHERE d.space=? AND d.term=? AND d.file=? AND json_extract(d.body,'$.status') IN ('pending','confirmed') ORDER BY d.id LIMIT 1001").bind(space).bind(term).bind(file).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;
 let mut out=Vec::new();
 for row in rows{
  let d:Value=serde_json::from_str(&row.try_get::<String>("body")?)?;let direction:String=row.try_get("direction")?;
  if !education&&(direction!="outbound"||d["status"]!="confirmed"||d["day"].is_null()){continue}
  let mut v=json!({"id":row.try_get::<String>("id")?,"course":row.try_get::<String>("course")?,"name":row.try_get::<String>("name")?,"theory100":row.try_get::<i64>("theory100")?,"practical100":row.try_get::<i64>("practical100")?,"direction":direction,"status":d["status"],"day":d["day"],"startMinute":d["startMinute"],"endMinute":d["endMinute"],"reportedInstructor":d["reportedInstructor"],"groupNumber":d["groupNumber"],"resourceBooking":false});
  if education{
   for k in ["sourceDepartment","responsibleDepartment","requestedSeats","reservedSeats","reportedAppointment","reportedHomeDepartment"]{v[k]=d[k].clone();}
   let pin:Option<i64>=row.try_get("offering_revision")?;let current:Option<i64>=row.try_get("current_offering")?;
   v["localLinkCurrent"]=json!(pin.is_some()&&pin==current);
  }
  out.push(v);
 }
 Ok(out)
}
