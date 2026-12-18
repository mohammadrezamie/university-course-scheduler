// Reviewed room classification and capacity changes, preserving stable room IDs.
use super::*;
use std::collections::BTreeSet;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Change{space:String,term:String,context:String,room:String,expected_revision:i64,expected_term_revision:i64,files:Vec<teaching::FileRevision>,expected_room_revision:i64,class:String,capacity:i64,confirmed:bool}
pub(super) fn check_class(class:&str,capacity:Option<i64>)->laravel::Result<()>{
 let ceiling=match class{"small"=>30,"medium"=>45,"large"=>55,_=>0};
 laravel::abort_unless(capacity.is_some_and(|c|c>0&&c<=ceiling),422)?;Ok(())
}
pub(super) fn value(id:&str,name:&str,capacity:Option<i64>,class:Option<&str>,revision:i64)->Value{
 let mut v=json!({"id":id,"name":name,"capacity":capacity});
 if let Some(class)=class{v["class"]=json!(class);v["roomRevision"]=json!(revision);}
 v
}
pub(super) async fn change(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Change=request.parse()?;
 laravel::abort_unless(input.confirmed,422)?;check_class(&input.class,Some(input.capacity))?;
 let files=teaching::revisions(&input.files)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"),403)?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=?").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let mut required=BTreeSet::new();for row in rows{required.insert(row.try_get::<String>("file")?);}
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  let (before_files,after_files)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  let row=tx.query("SELECT r.name,r.capacity,c.class,c.revision FROM scoped_context_rooms r LEFT JOIN scoped_room_classes c ON c.space=r.space AND c.term=r.term AND c.context=r.context AND c.room=r.id WHERE r.space=? AND r.term=? AND r.context=? AND r.id=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.room).select_one().await?;
  laravel::abort_unless(row.is_some(),404)?;let row=row.expect("room");
  let name:String=row.try_get("name")?;let capacity:Option<i64>=row.try_get("capacity")?;let class:Option<String>=row.try_get("class")?;let rr=row.try_get::<Option<i64>>("revision")?.unwrap_or(0);
  laravel::abort_unless(rr==input.expected_room_revision&&rr<MAX_REV,409)?;
  laravel::abort_unless(capacity!=Some(input.capacity)||class.as_deref()!=Some(input.class.as_str()),422)?;
  // Never reduce a room below any active physical offering or linked allocation.
  // Unknown allocated seats are not a proof of safety on a reduction.
  let sessions=tx.query("SELECT DISTINCT o.id,o.capacity,(SELECT coalesce(sum(p.seats),0) FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id) AS known,(SELECT count(*) FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id AND p.seats IS NULL) AS unknown FROM scoped_draft_sessions s JOIN scoped_offerings o ON o.space=s.space AND o.term=s.term AND o.id=s.offering WHERE s.space=? AND s.term=? AND s.context=? AND s.room=? AND s.cancelled=0").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.room).select().await?;
  for row in sessions{let cap:Option<i64>=row.try_get("capacity")?;let known:i64=row.try_get("known")?;let unknown:i64=row.try_get("unknown")?;
   laravel::abort_unless(known<=input.capacity&&cap.is_none_or(|n|n<=input.capacity),409)?;
   if capacity.is_none_or(|old|input.capacity<old){laravel::abort_unless(cap.is_some()&&unknown==0,409)?;}
  }
  let before=value(&input.room,&name,capacity,class.as_deref(),rr);
  let after=value(&input.room,&name,Some(input.capacity),Some(&input.class),rr+1);
  tx.query("UPDATE scoped_context_rooms SET capacity=? WHERE space=? AND term=? AND context=? AND id=?").bind(input.capacity).bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.room).update().await?;
  tx.query("INSERT INTO scoped_room_classes VALUES(?,?,?,?,?,?) ON CONFLICT(space,term,context,room) DO UPDATE SET class=excluded.class,revision=excluded.revision").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.room).bind(&input.class).bind(rr+1).insert().await?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"changeTeachingRoom",&input.room,json!({"files":before_files,"room":before}),json!({"files":after_files,"room":after})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after_files,"room":after,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn validate_persisted(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let rows=tx.query("SELECT c.space,c.term,c.context,c.room,c.class,c.revision,r.capacity,r.name FROM scoped_room_classes c JOIN scoped_context_rooms r ON r.space=c.space AND r.term=c.term AND r.context=c.context AND r.id=c.room").select().await?;
 for row in rows{
  let space:String=row.try_get("space")?;let term:String=row.try_get("term")?;let context:String=row.try_get("context")?;let id:String=row.try_get("room")?;let class:String=row.try_get("class")?;let rr:i64=row.try_get("revision")?;let cap:Option<i64>=row.try_get("capacity")?;let name:String=row.try_get("name")?;
  laravel::abort_unless(check_class(&class,cap).is_ok(),409)?;
  let current=value(&id,&name,cap,Some(&class),rr);
  let audit=tx.query("SELECT after_value FROM scope_events WHERE space=? AND term=? AND operation='changeTeachingRoom' AND entity=? ORDER BY revision DESC LIMIT 1").bind(&space).bind(&term).bind(&id).select_one().await?;
  if let Some(audit)=audit{let v:Value=serde_json::from_str(&audit.try_get::<String>("after_value")?)?;laravel::abort_unless(v["room"]==current,409)?;}
  else{let audit=tx.query("SELECT after_value FROM scope_events WHERE space=? AND term=? AND operation='createTeachingContext' AND entity=?").bind(&space).bind(&term).bind(&context).select_one().await?;laravel::abort_unless(audit.is_some()&&rr==1,409)?;let v:Value=serde_json::from_str(&audit.expect("context audit").try_get::<String>("after_value")?)?;laravel::abort_unless(v["context"]["rooms"].as_array().is_some_and(|a|a.contains(&current)),409)?;}
 }
 // Missing metadata must not turn a classified room back into a legacy room.
 laravel::abort_unless(tx.query("SELECT 1 FROM scope_events e WHERE e.operation='changeTeachingRoom' AND NOT EXISTS(SELECT 1 FROM scoped_room_classes c WHERE c.space=e.space AND c.term=e.term AND c.room=e.entity) LIMIT 1").select_one().await?.is_none(),409)?;
 laravel::abort_unless(tx.query("SELECT 1 FROM scope_events e,json_each(e.after_value,'$.context.rooms') j WHERE e.operation='createTeachingContext' AND json_type(j.value,'$.class')='text' AND NOT EXISTS(SELECT 1 FROM scoped_room_classes c WHERE c.space=e.space AND c.term=e.term AND c.context=e.entity AND c.room=json_extract(j.value,'$.id')) LIMIT 1").select_one().await?.is_none(),409)?;
 Ok(())
}
#[cfg(test)]
#[test]
fn actual_class_capacity_boundaries(){
 for (class,ceiling) in [("small",30),("medium",45),("large",55)]{
  assert!(check_class(class,Some(1)).is_ok());assert!(check_class(class,Some(ceiling)).is_ok());assert!(check_class(class,Some(ceiling+1)).is_err());assert!(check_class(class,Some(0)).is_err());assert!(check_class(class,None).is_err());
 }
 assert!(check_class("unknown",Some(1)).is_err());
}
