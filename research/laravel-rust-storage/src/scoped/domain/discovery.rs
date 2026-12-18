// Authorized discovery for the scoped manager interface. No credentials, evaluation scores
// or cross-workspace identifiers. Every local detail is pinned to current revisions.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct WorkspacePage{limit:i64,after:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ScopePage{space:String,expected_revision:i64,limit:i64,after:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct FilePage{stamp:Stamp,limit:i64,after:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct ContextRead{stamp:Stamp}
fn bounds(limit:i64,after:&Option<String>,maximum:i64)->laravel::Result<()>{
 laravel::abort_unless((1..=maximum).contains(&limit)&&after.as_ref().is_none_or(|a|!a.is_empty()&&a.len()<=128),422)?;Ok(())
}
fn next(items:&[Value],more:bool,key:&str)->Value{if more{items.last().expect("nonempty page")[key].clone()}else{Value::Null}}
pub(in crate::scoped) async fn workspaces(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:WorkspacePage=request.parse()?;bounds(input.limit,&input.after,100)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (id,global)=actor(tx,&token).await?;
  // A continuation cursor must itself belong to the currently visible set.
  if let Some(after)=&input.after{laravel::abort_unless(tx.query("SELECT s.id FROM scope_spaces s LEFT JOIN scope_memberships g ON g.space=s.id AND g.actor=? AND g.active=1 WHERE s.id=? AND (?='root' OR g.actor IS NOT NULL)").bind(&id).bind(after).bind(&global).select_one().await?.is_some(),422)?;}
  let rows=tx.query("SELECT s.id,s.name,s.revision,CASE WHEN ?='root' THEN 'root' ELSE g.role END AS role FROM scope_spaces s LEFT JOIN scope_memberships g ON g.space=s.id AND g.actor=? AND g.active=1 WHERE (?='root' OR g.actor IS NOT NULL) AND s.id>? ORDER BY s.id LIMIT ?").bind(&global).bind(&id).bind(&global).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for r in rows.iter().take(input.limit as usize){items.push(json!({"id":r.try_get::<String>("id")?,"name":r.try_get::<String>("name")?,"revision":r.try_get::<i64>("revision")?,"role":r.try_get::<String>("role")?}));}
  let after=next(&items,more,"id");
  // There is no global membership revision; this page is explicitly live, not a pinned whole list.
  Ok(json!({"globalRole":global,"snapshotPinned":false,"items":items,"nextAfter":after}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn terms(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ScopePage=request.parse()?;bounds(input.limit,&input.after,100)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,role,rev)=access(tx,&token,&input.space).await?;laravel::abort_unless(rev==input.expected_revision,409)?;
  if let Some(after)=&input.after{laravel::abort_unless(tx.query("SELECT id FROM scope_terms WHERE id=?").bind(after).select_one().await?.is_some(),422)?;}
  let rows=tx.query("SELECT id,name,revision,archived FROM scope_terms WHERE id>? ORDER BY id LIMIT ?").bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for r in rows.iter().take(input.limit as usize){let id:String=r.try_get("id")?;let mut item=json!({"id":id,"name":r.try_get::<String>("name")?,"revision":r.try_get::<i64>("revision")?,"archived":r.try_get::<i64>("archived")?==1});let semester=super::super::semesters::read(tx,&id).await?;if !semester.is_null(){item["semester"]=semester;}items.push(item);}
  let after=next(&items,more,"id");Ok(json!({"revision":rev,"role":role,"snapshotPinned":false,"items":items,"nextAfter":after}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn members(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ScopePage=request.parse()?;bounds(input.limit,&input.after,100)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (id,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"),403)?;laravel::abort_unless(rev==input.expected_revision,409)?;
  if let Some(after)=&input.after{laravel::abort_unless(tx.query("SELECT actor FROM scope_memberships WHERE space=? AND actor=? AND (?='root' OR role='representative' OR actor=?)").bind(&input.space).bind(after).bind(&role).bind(&id).select_one().await?.is_some(),422)?;}
  let rows=tx.query("SELECT g.actor,g.label,g.role,g.active,m.active AS account_active,CASE WHEN i.account IS NULL THEN 'none' WHEN i.accepted_at IS NOT NULL THEN 'accepted' WHEN i.cancelled_at IS NOT NULL THEN 'cancelled' WHEN i.expires_at<=unixepoch() THEN 'expired' WHEN im.active<>1 OR a.generation<>i.issuer_generation OR g.active<>1 OR g.role<>i.role OR (a.role<>'root' AND (ig.actor IS NULL OR ig.active<>1 OR ig.role<>'manager' OR i.role<>'representative')) THEN 'invalid' ELSE 'pending' END AS acceptance FROM scope_memberships g JOIN members m ON m.id=g.actor LEFT JOIN scoped_invitations i ON i.account=g.actor AND i.space=g.space LEFT JOIN auth_accounts a ON a.id=i.issuer LEFT JOIN members im ON im.id=i.issuer LEFT JOIN scope_memberships ig ON ig.space=i.space AND ig.actor=i.issuer WHERE g.space=? AND (?='root' OR g.role='representative' OR g.actor=?) AND g.actor>? ORDER BY g.actor LIMIT ?").bind(&input.space).bind(&role).bind(&id).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for r in rows.iter().take(input.limit as usize){items.push(json!({"actor":r.try_get::<String>("actor")?,"name":r.try_get::<String>("label")?,"role":r.try_get::<String>("role")?,"membershipActive":r.try_get::<i64>("active")?==1,"accountActive":r.try_get::<i64>("account_active")?==1,"acceptanceState":r.try_get::<String>("acceptance")?}));}
  let after=next(&items,more,"actor");
  // Account activation/expiry can change without a workspace revision, so membership pins
  // structural grant changes but not a whole-page invitation-status snapshot.
  Ok(json!({"revision":rev,"snapshotPinned":false,"items":items,"nextAfter":after}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn teaching_context(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:ContextRead=request.parse()?;let s=&input.stamp;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  let row=tx.query("SELECT c.id,c.name FROM scoped_context_files f JOIN scoped_teaching_contexts c ON c.space=f.space AND c.term=f.term AND c.id=f.context WHERE f.space=? AND f.term=? AND f.file=?").bind(&s.space).bind(&s.term).bind(&s.file).select_one().await?;
  let value=if let Some(row)=row{
   let id:String=row.try_get("id")?;let name:String=row.try_get("name")?;
   let rows=tx.query("SELECT f.file,s.name,s.revision,s.archived FROM scoped_context_files f JOIN scope_files s ON s.space=f.space AND s.term=f.term AND s.id=f.file WHERE f.space=? AND f.term=? AND f.context=? ORDER BY f.file LIMIT 101").bind(&s.space).bind(&s.term).bind(&id).select().await?;
   laravel::abort_unless(rows.len()<=100,409)?;let mut files=Vec::new();
   for r in rows{files.push(json!({"file":r.try_get::<String>("file")?,"name":r.try_get::<String>("name")?,"revision":r.try_get::<i64>("revision")?,"archived":r.try_get::<i64>("archived")?==1}));}
   let rows=tx.query("SELECT r.id,r.name,r.capacity,c.class,c.revision FROM scoped_context_rooms r LEFT JOIN scoped_room_classes c ON c.space=r.space AND c.term=r.term AND c.context=r.context AND c.room=r.id WHERE r.space=? AND r.term=? AND r.context=? ORDER BY r.id LIMIT 101").bind(&s.space).bind(&s.term).bind(&id).select().await?;
   laravel::abort_unless(rows.len()<=100,409)?;let mut rooms=Vec::new();
   for r in rows{let class:Option<String>=r.try_get("class")?;rooms.push(super::super::rooms::value(&r.try_get::<String>("id")?,&r.try_get::<String>("name")?,r.try_get::<Option<i64>>("capacity")?,class.as_deref(),r.try_get::<Option<i64>>("revision")?.unwrap_or(0)));}
   json!({"id":id,"name":name,"files":files,"rooms":rooms,"state":"draft"})
  }else{Value::Null};
  Ok(json!({"revision":rev,"termRevision":s.expected_term_revision,"fileRevision":fr,"archived":archived,"context":value,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(in crate::scoped) async fn offerings(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:FilePage=request.parse()?;let s=&input.stamp;bounds(input.limit,&input.after,50)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev,fr,archived)=context(tx,&token,s,false).await?;
  if let Some(after)=&input.after{laravel::abort_unless(tx.query("SELECT offering FROM scoped_participations WHERE space=? AND term=? AND file=? AND offering=? LIMIT 1").bind(&s.space).bind(&s.term).bind(&s.file).bind(after).select_one().await?.is_some(),422)?;}
  let rows=tx.query("SELECT o.id,o.capacity,o.revision,o.cancelled,(SELECT count(*) FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id) AS parts,(SELECT count(*) FROM scoped_draft_sessions d WHERE d.space=o.space AND d.term=o.term AND d.offering=o.id AND d.cancelled=0) AS sessions,(SELECT count(*) FROM scoped_offering_components c WHERE c.space=o.space AND c.term=o.term AND c.offering=o.id) AS components FROM scoped_offerings o WHERE o.space=? AND o.term=? AND EXISTS(SELECT 1 FROM scoped_participations p WHERE p.space=o.space AND p.term=o.term AND p.offering=o.id AND p.file=?) AND o.id>? ORDER BY o.id LIMIT ?").bind(&s.space).bind(&s.term).bind(&s.file).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
  let more=rows.len()>input.limit as usize;let mut items=Vec::new();
  for row in rows.iter().take(input.limit as usize){
   let id:String=row.try_get("id")?;
   let linked=tx.query("SELECT p.course,p.kind,p.seats,p.coverage,c.code,c.name,c.theory100,c.practical100 FROM scoped_participations p JOIN scoped_courses c ON c.space=p.space AND c.term=p.term AND c.file=p.file AND c.id=p.course WHERE p.space=? AND p.term=? AND p.file=? AND p.offering=? ORDER BY p.course LIMIT 21").bind(&s.space).bind(&s.term).bind(&s.file).bind(&id).select().await?;
   laravel::abort_unless(!linked.is_empty()&&linked.len()<=20,409)?;let mut courses=Vec::new();
   for r in linked{courses.push(json!({"course":r.try_get::<String>("course")?,"kind":r.try_get::<String>("kind")?,"seats":r.try_get::<Option<i64>>("seats")?,"coverage":r.try_get::<String>("coverage")?,"code":r.try_get::<String>("code")?,"name":r.try_get::<String>("name")?,"theory100":r.try_get::<i64>("theory100")?,"practical100":r.try_get::<i64>("practical100")?}));}
   items.push(json!({"id":id,"revision":row.try_get::<i64>("revision")?,"physicalCapacity":row.try_get::<Option<i64>>("capacity")?,"state":if row.try_get::<i64>("cancelled")?==1{"cancelled"}else{"draft"},"shared":row.try_get::<i64>("parts")?>1,"activeDraftSessions":row.try_get::<i64>("sessions")?,"componentCount":row.try_get::<i64>("components")?,"courses":courses}));
  }
  let after=next(&items,more,"id");Ok(json!({"revision":rev,"termRevision":s.expected_term_revision,"fileRevision":fr,"archived":archived,"items":items,"nextAfter":after,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
