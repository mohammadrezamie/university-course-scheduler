// Explicit internal finalization, not proof of external delivery or public access.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Target{space:String,term:String,expected_revision:i64,expected_term_revision:i64,seq:i64,manifest_digest:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Confirm{target:Target,review_digest:String,confirmed:bool}
pub(super) async fn record(tx:&mut db::Transaction<'_>,space:&str,term:&str,seq:i64)->laravel::Result<Value>{
 let row=tx.query("SELECT revision,manifest_digest,review_digest,created_at FROM scoped_registration_finalizations WHERE space=? AND term=? AND seq=?").bind(space).bind(term).bind(seq).select_one().await?;
 Ok(if let Some(row)=row{json!({"seq":seq,"revision":row.try_get::<i64>("revision")?,"manifestDigest":row.try_get::<String>("manifest_digest")?,"reviewDigest":row.try_get::<String>("review_digest")?,"createdAt":row.try_get::<String>("created_at")?,"status":"finalized-internal"})}else{Value::Null})
}
async fn review(tx:&mut db::Transaction<'_>,token:&str,t:&Target,write:bool)->laravel::Result<(String,String,Value,String)>{
 let (actor,role,rev)=access(tx,token,&t.space).await?;let tr=teaching::term_revision(tx,&t.term,true).await?;
 laravel::abort_unless(rev==t.expected_revision&&tr==t.expected_term_revision&&t.seq>0,409)?;
 if write{laravel::abort_unless(rev<MAX_REV,409)?;}
 let row=tx.query("SELECT seq,source_revision,term_revision,manifest,manifest_digest FROM scoped_registration_editions WHERE space=? AND term=? ORDER BY seq DESC LIMIT 1").bind(&t.space).bind(&t.term).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("checkpoint");
 let source:i64=row.try_get("source_revision")?;let hash:String=row.try_get("manifest_digest")?;let raw:String=row.try_get("manifest")?;
 laravel::abort_unless(row.try_get::<i64>("seq")?==t.seq&&row.try_get::<i64>("term_revision")?==tr&&source.checked_add(1)==Some(rev)&&hash==t.manifest_digest&&digest(&raw)==hash&&record(tx,&t.space,&t.term,t.seq).await?.is_null(),409)?;
 let m:Value=serde_json::from_str(&raw)?;
 // All immutable bodies and exact historical membership/audit must be valid.
 registration::validate_persisted(tx).await?;
 let mut blockers=Vec::new();
 let rows=tx.query("SELECT id FROM scoped_teaching_contexts WHERE space=? AND term=? ORDER BY id LIMIT 251").bind(&t.space).bind(&t.term).select().await?;
 laravel::abort_unless(rows.len()<=250,422)?;
 for row in rows{
  let id:String=row.try_get("id")?;
  let schedule=teaching::schedule_review(tx,&t.space,&t.term,&id).await?;
  if schedule["checkedSessions"].as_u64().unwrap_or(0)>0&&schedule["valid"]!=true{blockers.push(json!({"context":id,"code":"schedule-review","details":schedule["issues"]}));}
  let commitments=optimizer::current_commitments(tx,&t.space,&t.term,&id).await?;
  if commitments.iter().any(|c|c["satisfied"]!=true){blockers.push(json!({"context":id,"code":"commitments-incomplete"}));}
  let choices=choices::review_change(tx,&t.space,&t.term,&id,None).await?;
  if choices.iter().any(|c|c["satisfied"]!=true){blockers.push(json!({"context":id,"code":"teaching-choices-incomplete"}));}
 }
 // No unassigned components, missing capacity or unresolved shared allocations.
 let incomplete=tx.query("SELECT o.id FROM scoped_offerings o WHERE o.space=? AND o.term=? AND o.cancelled=0 AND (o.capacity IS NULL OR EXISTS(SELECT 1 FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id AND p.seats IS NULL) OR (SELECT coalesce(sum(p.seats),0) FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id)>o.capacity OR NOT EXISTS(SELECT 1 FROM scoped_offering_components c WHERE c.space=o.space AND c.term=o.term AND c.offering=o.id) OR EXISTS(SELECT 1 FROM scoped_offering_components c WHERE c.space=o.space AND c.term=o.term AND c.offering=o.id AND NOT EXISTS(SELECT 1 FROM scoped_session_components l JOIN scoped_draft_sessions s ON s.space=l.space AND s.term=l.term AND s.context=l.context AND s.id=l.session WHERE l.space=c.space AND l.term=c.term AND l.offering=c.offering AND l.component=c.id AND s.cancelled=0))) ORDER BY o.id LIMIT 1001").bind(&t.space).bind(&t.term).select().await?;
 laravel::abort_unless(incomplete.len()<=1000,422)?;
 for row in incomplete{blockers.push(json!({"offering":row.try_get::<String>("id")?,"code":"offering-incomplete"}));}
 let capacity=tx.query("SELECT s.id FROM scoped_draft_sessions s JOIN scoped_context_rooms r ON r.space=s.space AND r.term=s.term AND r.context=s.context AND r.id=s.room JOIN scoped_offerings o ON o.space=s.space AND o.term=s.term AND o.id=s.offering WHERE s.space=? AND s.term=? AND s.cancelled=0 AND (r.capacity IS NULL OR o.capacity IS NULL OR o.capacity>r.capacity OR (SELECT coalesce(sum(p.seats),0) FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id)>r.capacity) ORDER BY s.id LIMIT 1001").bind(&t.space).bind(&t.term).select().await?;
 laravel::abort_unless(capacity.len()<=1000,422)?;
 for row in capacity{blockers.push(json!({"session":row.try_get::<String>("id")?,"code":"capacity-unresolved"}));}
 let v=json!({"schema":"registration-finalization-review-v1","space":t.space,"term":t.term,"seq":t.seq,"revision":rev,"termRevision":tr,"manifestDigest":hash,"round":m["round"],"ready":blockers.is_empty(),"blockers":blockers,"publicationAllowed":false});
 let text=serde_json::to_string(&v)?;laravel::abort_unless(text.len()<=1024*1024,422)?;let hash=digest(&text);Ok((actor,role,v,hash))
}
pub(super) async fn preview(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let t:Target=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{let (_,_,review,hash)=review(tx,&token,&t,false).await?;Ok(json!({"review":review,"reviewDigest":hash,"publicationAllowed":false}))}).await?;Ok(reply(v))
}
pub(super) async fn finalize(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Confirm=request.parse()?;laravel::abort_unless(input.confirmed,422)?;let t=&input.target;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,v,hash)=review(tx,&token,t,true).await?;
  laravel::abort_unless(v["ready"]==true&&hash==input.review_digest,409)?;
  let next=bump(tx,&t.space,t.expected_revision,t.expected_revision).await?;
  tx.query("INSERT INTO scoped_registration_finalizations VALUES(?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(&t.space).bind(&t.term).bind(t.seq).bind(next).bind(&actor).bind(&t.manifest_digest).bind(serde_json::to_string(&v)?).bind(&hash).insert().await?;
  let finalized=record(tx,&t.space,&t.term,t.seq).await?;
  event(tx,Some(&t.space),Some(&t.term),next,&actor,&role,"finalizeRegistrationEdition",&t.seq.to_string(),Value::Null,finalized.clone()).await?;
  registration::recoverable_size(tx).await?;
  Ok(json!({"revision":next,"termRevision":t.expected_term_revision,"finalization":finalized,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn validate_persisted(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let rows=tx.query("SELECT f.space,f.term,f.seq,f.revision,f.actor,f.review,f.review_digest,f.manifest_digest,e.source_revision,e.term_revision,e.manifest_digest AS checkpoint_digest FROM scoped_registration_finalizations f JOIN scoped_registration_editions e ON e.space=f.space AND e.term=f.term AND e.seq=f.seq").select().await?;
 for row in rows{
  let space:String=row.try_get("space")?;let term:String=row.try_get("term")?;let seq:i64=row.try_get("seq")?;let rev:i64=row.try_get("revision")?;let actor:String=row.try_get("actor")?;let raw:String=row.try_get("review")?;let hash:String=row.try_get("review_digest")?;let mh:String=row.try_get("manifest_digest")?;
  let v:Value=serde_json::from_str(&raw)?;
  laravel::abort_unless(digest(&raw)==hash&&mh==row.try_get::<String>("checkpoint_digest")?&&row.try_get::<i64>("source_revision")?.checked_add(2)==Some(rev)&&v["schema"]=="registration-finalization-review-v1"&&v["space"]==space&&v["term"]==term&&v["seq"]==seq&&v["revision"]==rev-1&&v["termRevision"]==row.try_get::<i64>("term_revision")?&&v["manifestDigest"]==mh&&v["ready"]==true&&v["blockers"]==json!([])&&v["publicationAllowed"]==false,409)?;
  let audit=tx.query("SELECT after_value FROM scope_events WHERE space=? AND term=? AND revision=? AND actor=? AND operation='finalizeRegistrationEdition' AND entity=?").bind(&space).bind(&term).bind(rev).bind(&actor).bind(seq.to_string()).select_one().await?;
  laravel::abort_unless(audit.is_some(),409)?;let audit:Value=serde_json::from_str(&audit.expect("audit").try_get::<String>("after_value")?)?;
  laravel::abort_unless(audit==record(tx,&space,&term,seq).await?,409)?;
 }
 registration::validate_active_rounds(tx).await?;
 laravel::abort_unless(tx.query("SELECT 1 FROM scope_events e WHERE e.operation='finalizeRegistrationEdition' AND NOT EXISTS(SELECT 1 FROM scoped_registration_finalizations f WHERE f.space=e.space AND f.term=e.term AND f.revision=e.revision AND CAST(f.seq AS TEXT)=e.entity) LIMIT 1").select_one().await?.is_none(),409)?;
 Ok(())
}
