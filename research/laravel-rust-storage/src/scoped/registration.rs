// Internal checkpoint lifecycle. No external publication, schedule restoration or public student endpoint.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
const MAX_FILES:usize=250;
const MAX_CHECKPOINT_BYTES:usize=super::file_recovery::MAX_DB;
const MAX_TERM_BYTES:i64=super::file_recovery::MAX_DB as i64;
// Never let this new feature produce a database the existing backup path refuses.
pub(super) async fn recoverable_size(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let pages=tx.query("PRAGMA page_count").scalar::<i64>().await?.unwrap_or(i64::MAX);
 let size=tx.query("PRAGMA page_size").scalar::<i64>().await?.unwrap_or(i64::MAX);
 laravel::abort_unless(pages>0&&size>0&&pages.checked_mul(size).is_some_and(|n|n<=MAX_TERM_BYTES),422)?;Ok(())
}
#[derive(Clone,Debug,PartialEq,Eq,Deserialize,Serialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Round{id:String,phase:String,label:String,date:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Scope{space:String,term:String,expected_revision:i64,expected_term_revision:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Configure{scope:Scope,expected_plan_revision:i64,rounds:Vec<Round>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct OpenRound{scope:Scope,expected_plan_revision:i64,expected_finalized_seq:i64,round_id:String,correction:bool,confirmed:bool}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Capture{scope:Scope,expected_plan_revision:i64,expected_previous:i64,round_id:String,correction:bool,files:Vec<teaching::FileRevision>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Confirm{capture:Capture,review_digest:String,confirmed:bool}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct History{scope:Scope,before:Option<i64>,limit:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Snapshot{space:String,term:String,seq:i64,file:String,audience:String,baseline_for:Option<i64>}
fn rounds_valid(rounds:&[Round])->bool{
 let mut ids=BTreeSet::new();let mut phase=0;
 !rounds.is_empty()&&rounds.len()<=1000&&rounds.iter().all(|r|{
  let p=match r.phase.as_str(){"main"=>0,"supplementary"=>1,"addDrop"=>2,_=>return false};
  let valid=p>=phase&&!r.id.is_empty()&&r.id.len()<=64&&r.id.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'||c==b'_')&&ids.insert(r.id.as_str())
   &&label(&r.label).is_ok()&&r.date.as_ref().is_none_or(|d|!d.trim().is_empty()&&d.encode_utf16().count()<=40&&!d.chars().any(|c|c.is_control()));
  phase=p;valid
 })
}
async fn pins(tx:&mut db::Transaction<'_>,token:&str,s:&Scope,write:bool)->laravel::Result<(String,String,i64)>{
 if write{writer(tx).await?;}
 let (actor,role,rev)=access(tx,token,&s.space).await?;
 let tr=teaching::term_revision(tx,&s.term,write).await?;
 laravel::abort_unless(rev==s.expected_revision&&tr==s.expected_term_revision,409)?;
 Ok((actor,role,rev))
}
async fn plan(tx:&mut db::Transaction<'_>,s:&Scope)->laravel::Result<(i64,Vec<Round>)>{
 let row=tx.query("SELECT revision,rounds FROM scoped_registration_plans WHERE space=? AND term=?").bind(&s.space).bind(&s.term).select_one().await?;
 if let Some(row)=row{let rounds:Vec<Round>=serde_json::from_str(&row.try_get::<String>("rounds")?)?;laravel::abort_unless(rounds_valid(&rounds),409)?;Ok((row.try_get("revision")?,rounds))}else{Ok((0,Vec::new()))}
}
async fn latest(tx:&mut db::Transaction<'_>,s:&Scope)->laravel::Result<Option<(i64,i64,i64)>>{
 let row=tx.query("SELECT seq,round_index,edition FROM scoped_registration_editions WHERE space=? AND term=? ORDER BY seq DESC LIMIT 1").bind(&s.space).bind(&s.term).select_one().await?;
 if let Some(row)=row{Ok(Some((row.try_get("seq")?,row.try_get("round_index")?,row.try_get("edition")?)))}else{Ok(None)}
}
// The append-only workspace audit is the durable source of explicit round opening.
pub(super) async fn active_round(tx:&mut db::Transaction<'_>,space:&str,term:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT f.seq,f.revision,e.round_index,e.round_id FROM scoped_registration_finalizations f JOIN scoped_registration_editions e ON e.space=f.space AND e.term=f.term AND e.seq=f.seq WHERE f.space=? AND f.term=? ORDER BY f.seq DESC LIMIT 1").bind(space).bind(term).select_one().await?;
 let Some(row)=row else{return Ok(json!({"state":"unmanaged"}))};
 let seq:i64=row.try_get("seq")?;let rev:i64=row.try_get("revision")?;let index:i64=row.try_get("round_index")?;let id:String=row.try_get("round_id")?;
 let events=tx.query("SELECT after_value FROM scope_events WHERE space=? AND term=? AND operation='openRegistrationRound' AND revision>? ORDER BY revision LIMIT 2").bind(space).bind(term).bind(rev).select().await?;
 laravel::abort_unless(events.len()<=1,409)?;
 if let Some(event)=events.first(){
  let v:Value=serde_json::from_str(&event.try_get::<String>("after_value")?)?;
  laravel::abort_unless(v["state"]=="draft"&&v["finalizedSeq"]==seq&&v["finalizedRoundIndex"]==index&&v["openedRevision"].as_i64().is_some_and(|n|n>rev),409)?;
  return Ok(v)
 }
 Ok(json!({"state":"finalized","finalizedSeq":seq,"finalizedRoundIndex":index,"roundId":id,"finalizedRevision":rev}))
}
// Validate transition audit on recovery, including open events followed by no capture.
pub(super) async fn validate_active_rounds(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let opens=tx.query("SELECT space,term,revision,entity,before_value,after_value FROM scope_events WHERE operation='openRegistrationRound' ORDER BY space,term,revision").select().await?;
 for row in opens{
  let space:String=row.try_get("space")?;let term:String=row.try_get("term")?;let revision:i64=row.try_get("revision")?;let entity:String=row.try_get("entity")?;
  let before:Value=serde_json::from_str(&row.try_get::<String>("before_value")?)?;let after:Value=serde_json::from_str(&row.try_get::<String>("after_value")?)?;
  let last=tx.query("SELECT f.seq,f.revision,e.round_index,e.round_id FROM scoped_registration_finalizations f JOIN scoped_registration_editions e ON e.space=f.space AND e.term=f.term AND e.seq=f.seq WHERE f.space=? AND f.term=? AND f.revision<? ORDER BY f.revision DESC LIMIT 1").bind(&space).bind(&term).bind(revision).select_one().await?;
  laravel::abort_unless(last.is_some(),409)?;let last=last.expect("prior finalization");
  let seq:i64=last.try_get("seq")?;let fr:i64=last.try_get("revision")?;let index:i64=last.try_get("round_index")?;let id:String=last.try_get("round_id")?;
  let correction=after["correction"].as_bool();laravel::abort_unless(correction.is_some(),409)?;let selected=index+if correction==Some(true){0}else{1};
  laravel::abort_unless(before==json!({"state":"finalized","finalizedSeq":seq,"finalizedRoundIndex":index,"roundId":id,"finalizedRevision":fr})&&after==json!({"state":"draft","finalizedSeq":seq,"finalizedRoundIndex":index,"roundId":entity,"roundIndex":selected,"correction":correction,"openedRevision":revision}),409)?;
  let scope=Scope{space:space.clone(),term:term.clone(),expected_revision:revision,expected_term_revision:1};
  let (_,rounds)=plan(tx,&scope).await?;laravel::abort_unless(rounds.get(selected as usize).is_some_and(|r|r.id==entity),409)?;
  let previous=tx.query("SELECT count(*) FROM scope_events WHERE space=? AND term=? AND operation='openRegistrationRound' AND revision>? AND revision<?").bind(&space).bind(&term).bind(fr).bind(revision).scalar::<i64>().await?;
  laravel::abort_unless(previous==Some(0),409)?;
 }
 // Every scoped mutation after any finalization must follow an opening, with
 // only future configuration and lifecycle transitions exempt.
 laravel::abort_unless(tx.query("SELECT 1 FROM scope_events e WHERE e.space IS NOT NULL AND e.term IS NOT NULL AND e.operation NOT IN ('configureRegistrationRounds','openRegistrationRound','finalizeRegistrationEdition') AND EXISTS(SELECT 1 FROM scoped_registration_finalizations f WHERE f.space=e.space AND f.term=e.term AND f.revision<e.revision AND NOT EXISTS(SELECT 1 FROM scope_events o WHERE o.space=e.space AND o.term=e.term AND o.operation='openRegistrationRound' AND o.revision>f.revision AND o.revision<e.revision)) LIMIT 1").select_one().await?.is_none(),409)?;
 Ok(())
}
pub(super) async fn guard_event(tx:&mut db::Transaction<'_>,space:&str,term:&str,operation:&str)->laravel::Result<()>{
 // Configuration of future rounds, opening and finalization have their own
 // explicit transition validators. Membership and global term administration
 // do not pass through this scoped schedule guard.
 if matches!(operation,"configureRegistrationRounds"|"openRegistrationRound"|"finalizeRegistrationEdition"){return Ok(())}
 let state=active_round(tx,space,term).await?;
 laravel::abort_unless(state["state"]!="finalized",409)?;Ok(())
}
pub(super) async fn open_round(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:OpenRound=request.parse()?;let s=&input.scope;
 laravel::abort_unless(input.confirmed,422)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev)=pins(tx,&token,s,true).await?;
  let (pr,rounds)=plan(tx,s).await?;let state=active_round(tx,&s.space,&s.term).await?;
  laravel::abort_unless(pr>0&&pr==input.expected_plan_revision&&state["state"]=="finalized"&&state["finalizedSeq"]==input.expected_finalized_seq,409)?;
  let (seq,index,_)=latest(tx,s).await?.expect("finalized edition");
  laravel::abort_unless(seq==input.expected_finalized_seq&&state["finalizedRoundIndex"]==index,409)?;
  let selected=index+if input.correction{0}else{1};
  laravel::abort_unless(rounds.get(selected as usize).is_some_and(|r|r.id==input.round_id),409)?;
  let next=bump(tx,&s.space,rev,s.expected_revision).await?;
  let after=json!({"state":"draft","finalizedSeq":seq,"finalizedRoundIndex":index,"roundId":input.round_id,"roundIndex":selected,"correction":input.correction,"openedRevision":next});
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"openRegistrationRound",&input.round_id,state,after.clone()).await?;
  recoverable_size(tx).await?;
  Ok(json!({"revision":next,"termRevision":s.expected_term_revision,"activeRound":after,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let s:Scope=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  pins(tx,&token,&s,false).await?;let (revision,rounds)=plan(tx,&s).await?;let last=latest(tx,&s).await?;
  Ok(json!({"revision":s.expected_revision,"termRevision":s.expected_term_revision,"planRevision":revision,"rounds":rounds,"latest":last.map(|(seq,index,edition)|json!({"seq":seq,"roundIndex":index,"edition":edition})),"activeRound":active_round(tx,&s.space,&s.term).await?,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn configure(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Configure=request.parse()?;let s=&input.scope;
 laravel::abort_unless(rounds_valid(&input.rounds),422)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev)=pins(tx,&token,s,true).await?;let (prior,old)=plan(tx,s).await?;
  laravel::abort_unless(prior==input.expected_plan_revision&&prior<MAX_REV,409)?;
  laravel::abort_unless(old!=input.rounds,422)?;
  if let Some((_,index,_))=latest(tx,s).await?{let state=active_round(tx,&s.space,&s.term).await?;let frozen=index.max(state["roundIndex"].as_i64().unwrap_or(index)) as usize+1;laravel::abort_unless(old.get(..frozen).is_some()&&old.get(..frozen)==input.rounds.get(..frozen),409)?;}
  tx.query("INSERT INTO scoped_registration_plans(space,term,revision,rounds) VALUES(?,?,?,?) ON CONFLICT(space,term) DO UPDATE SET revision=excluded.revision,rounds=excluded.rounds").bind(&s.space).bind(&s.term).bind(prior+1).bind(serde_json::to_string(&input.rounds)?).insert().await?;
  let next=bump(tx,&s.space,rev,s.expected_revision).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"configureRegistrationRounds",&s.term,json!({"planRevision":prior,"rounds":old}),json!({"planRevision":prior+1,"rounds":input.rounds})).await?;
  recoverable_size(tx).await?;
  Ok(json!({"revision":next,"termRevision":s.expected_term_revision,"planRevision":prior+1,"rounds":input.rounds,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
struct Body{file:String,audience:String,text:String,digest:String}
struct Review{manifest:Value,text:String,digest:String,bodies:Vec<Body>,seq:i64,index:i64,edition:i64}
async fn review(tx:&mut db::Transaction<'_>,token:&str,input:&Capture)->laravel::Result<Review>{
 let s=&input.scope;pins(tx,token,s,false).await?;
 let (pr,rounds)=plan(tx,s).await?;laravel::abort_unless(pr>0&&pr==input.expected_plan_revision,409)?;
 let last=latest(tx,s).await?;let (previous,index,edition)=if let Some((seq,index,edition))=last{
  if input.correction{(seq,index,edition+1)}else{(seq,index+1,1)}
 }else{laravel::abort_unless(!input.correction,422)?;(0,0,1)};
 laravel::abort_unless(previous==input.expected_previous&&previous<MAX_REV,409)?;
 let round=rounds.get(index as usize);laravel::abort_unless(round.is_some_and(|r|r.id==input.round_id),409)?;let round=round.expect("checked round");
 let state=active_round(tx,&s.space,&s.term).await?;
 if state["state"]!="unmanaged"{laravel::abort_unless(state["state"]=="draft"&&state["roundIndex"]==index&&state["roundId"]==input.round_id&&if state["finalizedSeq"]==previous{state["correction"]==input.correction}else{input.correction},409)?;}
 // All active files in the workspace/term must participate, even shared groups across files.
 laravel::abort_unless(!input.files.is_empty()&&input.files.len()<=MAX_FILES,422)?;
 let mut requested=BTreeMap::new();for f in &input.files{laravel::abort_unless(requested.insert(f.file.clone(),f.expected_file_revision).is_none(),422)?;}
 let rows=tx.query("SELECT id,revision FROM scope_files WHERE space=? AND term=? AND archived=0 ORDER BY id LIMIT 251").bind(&s.space).bind(&s.term).select().await?;
 let mut current=BTreeMap::new();for row in rows{current.insert(row.try_get::<String>("id")?,row.try_get::<i64>("revision")?);}
 laravel::abort_unless(current.len()<=MAX_FILES&&current==requested,409)?;
 let mut bodies=Vec::new();let mut entries=Vec::new();let mut bytes=0usize;
 for (file,fr) in current{let mut hashes=serde_json::Map::new();
  for audience in ["education","student"]{
   let req=report::ExportRequest{space:s.space.clone(),term:s.term.clone(),file:file.clone(),expected_revision:s.expected_revision,expected_term_revision:s.expected_term_revision,expected_file_revision:fr,audience:audience.to_owned()};
   let value=report::project(tx,token,&req).await?;laravel::abort_unless(value["archived"]==false,409)?;
   let text=serde_json::to_string(&value)?;bytes+=text.len();laravel::abort_unless(bytes<=MAX_CHECKPOINT_BYTES,422)?;
   let hash=digest(&text);hashes.insert(audience.to_owned(),json!(hash));bodies.push(Body{file:file.clone(),audience:audience.to_owned(),text,digest:hash});
  }
  entries.push(json!({"file":file,"fileRevision":fr,"digests":hashes}));
 }
 let manifest=json!({"schema":"registration-checkpoint-v1","space":s.space,"term":s.term,"sourceRevision":s.expected_revision,"termRevision":s.expected_term_revision,"planRevision":pr,"seq":previous+1,"previous":previous,"round":round,"roundIndex":index,"edition":edition,"correction":input.correction,"files":entries,"status":"internal-review-checkpoint","publicationAllowed":false});
 let text=serde_json::to_string(&manifest)?;let hash=digest(&text);
 Ok(Review{manifest,text,digest:hash,bodies,seq:previous+1,index,edition})
}
pub(super) async fn preview(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Capture=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{let r=review(tx,&token,&input).await?;Ok(json!({"manifest":r.manifest,"reviewDigest":r.digest,"publicationAllowed":false}))}).await?;Ok(reply(v))
}
pub(super) async fn checkpoint(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Confirm=request.parse()?;let s=&input.capture.scope;
 laravel::abort_unless(input.confirmed&&input.review_digest.len()==64,422)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev)=pins(tx,&token,s,true).await?;let r=review(tx,&token,&input.capture).await?;
  laravel::abort_unless(r.digest==input.review_digest,409)?;
  let old=tx.query("SELECT coalesce(sum(length(CAST(body AS BLOB))),0) FROM scoped_registration_snapshots WHERE space=? AND term=?").bind(&s.space).bind(&s.term).scalar::<i64>().await?.unwrap_or(0);
  let added=r.bodies.iter().map(|b|b.text.len() as i64).sum::<i64>();laravel::abort_unless(old<=MAX_TERM_BYTES-added,422)?;
  tx.query("INSERT INTO scoped_registration_editions VALUES(?,?,?,?,?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(&s.space).bind(&s.term).bind(r.seq).bind(&input.capture.round_id).bind(r.index).bind(r.edition).bind(&actor).bind(s.expected_revision).bind(s.expected_term_revision).bind(input.capture.expected_plan_revision).bind(&r.text).bind(&r.digest).insert().await?;
  for b in &r.bodies{tx.query("INSERT INTO scoped_registration_snapshots VALUES(?,?,?,?,?,?,?)").bind(&s.space).bind(&s.term).bind(r.seq).bind(&b.file).bind(&b.audience).bind(&b.text).bind(&b.digest).insert().await?;}
  let next=bump(tx,&s.space,rev,s.expected_revision).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"captureRegistrationCheckpoint",&input.capture.round_id,Value::Null,json!({"seq":r.seq,"manifestDigest":r.digest,"roundIndex":r.index,"edition":r.edition})).await?;
  recoverable_size(tx).await?;
  Ok(json!({"revision":next,"termRevision":s.expected_term_revision,"manifest":r.manifest,"reviewDigest":r.digest,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn history(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:History=request.parse()?;let s=&input.scope;
 laravel::abort_unless((1..=20).contains(&input.limit)&&input.before.is_none_or(|n|n>0),422)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  pins(tx,&token,s,false).await?;
  let rows=tx.query("SELECT seq,manifest,manifest_digest,created_at FROM scoped_registration_editions WHERE space=? AND term=? AND seq<? ORDER BY seq DESC LIMIT ?").bind(&s.space).bind(&s.term).bind(input.before.unwrap_or(MAX_REV)).bind(input.limit+1).select().await?;
  let mut items=Vec::new();for row in rows.iter().take(input.limit as usize){
   let body:String=row.try_get("manifest")?;let hash:String=row.try_get("manifest_digest")?;laravel::abort_unless(digest(&body)==hash,409)?;
   let seq:i64=row.try_get("seq")?;let mut item=json!({"seq":seq,"manifest":serde_json::from_str::<Value>(&body)?,"reviewDigest":hash,"createdAt":row.try_get::<String>("created_at")?});let status=finalization::record(tx,&s.space,&s.term,seq).await?;if !status.is_null(){item["finalization"]=status;}items.push(item);
  }
  let next=if rows.len()>input.limit as usize{items.last().expect("page")["seq"].clone()}else{Value::Null};
  Ok(json!({"revision":s.expected_revision,"termRevision":s.expected_term_revision,"items":items,"nextBefore":next,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn snapshot(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Snapshot=request.parse()?;laravel::abort_unless(input.seq>0&&input.baseline_for.is_none_or(|target|target>input.seq)&&matches!(input.audience.as_str(),"education"|"student"),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  access(tx,&token,&input.space).await?;
  let row=tx.query("SELECT s.body,s.body_digest,e.manifest,e.manifest_digest FROM scoped_registration_snapshots s JOIN scoped_registration_editions e ON e.space=s.space AND e.term=s.term AND e.seq=s.seq WHERE s.space=? AND s.term=? AND s.seq=? AND s.file=? AND s.audience=?").bind(&input.space).bind(&input.term).bind(input.seq).bind(&input.file).bind(&input.audience).select_one().await?;
  // Absence is an explicit, authenticated historical fact, never a fallback
  // for a revoked scope, unknown edition or corrupt listed snapshot.
  if row.is_none(){
   let Some(target)=input.baseline_for else{laravel::abort_unless(false,404)?;unreachable!()};
   let prior=tx.query("SELECT manifest,manifest_digest FROM scoped_registration_editions WHERE space=? AND term=? AND seq=?").bind(&input.space).bind(&input.term).bind(input.seq).select_one().await?;
   laravel::abort_unless(prior.is_some(),404)?;let prior=prior.expect("baseline");
   let text:String=prior.try_get("manifest")?;let hash:String=prior.try_get("manifest_digest")?;laravel::abort_unless(digest(&text)==hash,409)?;
   let m:Value=serde_json::from_str(&text)?;
   laravel::abort_unless(m["schema"]=="registration-checkpoint-v1"&&m["status"]=="internal-review-checkpoint"&&m["space"]==input.space.as_str()&&m["term"]==input.term.as_str()&&m["seq"]==input.seq&&m["publicationAllowed"]==false&&m["files"].as_array().is_some_and(|files|!files.iter().any(|f|f["file"]==input.file.as_str())),409)?;
   let later=tx.query("SELECT s.body,s.body_digest,e.manifest,e.manifest_digest FROM scoped_registration_snapshots s JOIN scoped_registration_editions e ON e.space=s.space AND e.term=s.term AND e.seq=s.seq WHERE s.space=? AND s.term=? AND s.seq=? AND s.file=? AND s.audience=?").bind(&input.space).bind(&input.term).bind(target).bind(&input.file).bind(&input.audience).select_one().await?;
   laravel::abort_unless(later.is_some(),404)?;let later=later.expect("target snapshot");
   let body:String=later.try_get("body")?;let bh:String=later.try_get("body_digest")?;let manifest:String=later.try_get("manifest")?;let mh:String=later.try_get("manifest_digest")?;
   laravel::abort_unless(digest(&body)==bh&&digest(&manifest)==mh,409)?;
   let t:Value=serde_json::from_str(&manifest)?;let b:Value=serde_json::from_str(&body)?;
   laravel::abort_unless(t["schema"]=="registration-checkpoint-v1"&&t["status"]=="internal-review-checkpoint"&&t["space"]==input.space.as_str()&&t["term"]==input.term.as_str()&&t["seq"]==target&&t["publicationAllowed"]==false&&t["files"].as_array().is_some_and(|files|files.iter().any(|f|f["file"]==input.file.as_str()&&f["digests"][input.audience.as_str()]==bh.as_str()&&f["fileRevision"]==b["fileRevision"]))&&b["schema"]=="scoped-report-v1"&&b["space"]==input.space.as_str()&&b["term"]==input.term.as_str()&&b["file"]==input.file.as_str()&&b["audience"]==input.audience.as_str()&&b["publicationAllowed"]==false,409)?;
   return Ok(json!({"manifest":m,"reviewDigest":hash,"snapshot":null,"snapshotDigest":null,"baselineFileAbsent":true,"baselineFor":target,"publicationAllowed":false}));
  }
  let row=row.expect("snapshot");let body:String=row.try_get("body")?;let hash:String=row.try_get("body_digest")?;let manifest:String=row.try_get("manifest")?;let mh:String=row.try_get("manifest_digest")?;
  laravel::abort_unless(digest(&body)==hash&&digest(&manifest)==mh,409)?;
  let m:Value=serde_json::from_str(&manifest)?;let b:Value=serde_json::from_str(&body)?;
  laravel::abort_unless(m["files"].as_array().is_some_and(|files|files.iter().any(|f|f["file"]==input.file.as_str()&&f["digests"][input.audience.as_str()]==hash.as_str()&&f["fileRevision"]==b["fileRevision"]))&&b["space"]==input.space.as_str()&&b["term"]==input.term.as_str()&&b["file"]==input.file.as_str()&&b["audience"]==input.audience.as_str()&&b["publicationAllowed"]==false,409)?;
  let mut out=json!({"manifest":m,"reviewDigest":mh,"snapshot":b,"snapshotDigest":hash,"publicationAllowed":false});let status=finalization::record(tx,&input.space,&input.term,input.seq).await?;if !status.is_null(){out["finalization"]=status;}Ok(out)
 }).await?;Ok(reply(v))
}

// Recovery validates the immutable chain, manifest membership and exact body hashes.
// Load one body at a time; historical snapshots never become live schedules here.
pub(super) async fn validate_persisted(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let plans=tx.query("SELECT space,term,revision,rounds FROM scoped_registration_plans ORDER BY space,term").select().await?;
 for p in plans{
  let space:String=p.try_get("space")?;let term:String=p.try_get("term")?;let pr:i64=p.try_get("revision")?;
  let rounds:Vec<Round>=serde_json::from_str(&p.try_get::<String>("rounds")?)?;laravel::abort_unless(rounds_valid(&rounds),409)?;
  let mut previous=0;let mut index=0;let mut edition=0;let mut bytes=0i64;let mut source=0;
  loop{
   let rows=tx.query("SELECT seq,round_id,round_index,edition,source_revision,term_revision,plan_revision,manifest,manifest_digest,actor FROM scoped_registration_editions WHERE space=? AND term=? AND seq>? ORDER BY seq LIMIT 20").bind(&space).bind(&term).bind(previous).select().await?;
   if rows.is_empty(){break}
   for row in rows{
    let seq:i64=row.try_get("seq")?;let ri:i64=row.try_get("round_index")?;let ed:i64=row.try_get("edition")?;let rid:String=row.try_get("round_id")?;
    let sr:i64=row.try_get("source_revision")?;let tr:i64=row.try_get("term_revision")?;let epr:i64=row.try_get("plan_revision")?;
    let manifest:String=row.try_get("manifest")?;let mh:String=row.try_get("manifest_digest")?;let actor:String=row.try_get("actor")?;
    laravel::abort_unless(seq==previous+1&&sr>source&&(1..=pr).contains(&epr)&&tr>0&&digest(&manifest)==mh,409)?;
    let correction=previous>0&&ri==index;
    laravel::abort_unless((previous==0&&ri==0&&ed==1)||(previous>0&&((correction&&ed==edition+1)||(ri==index+1&&ed==1))),409)?;
    let round=rounds.get(ri as usize);laravel::abort_unless(round.is_some_and(|r|r.id==rid),409)?;
    let m:Value=serde_json::from_str(&manifest)?;
    laravel::abort_unless(m["schema"]=="registration-checkpoint-v1"&&m["space"]==space.as_str()&&m["term"]==term.as_str()&&m["seq"]==seq&&m["previous"]==previous&&m["roundIndex"]==ri&&m["edition"]==ed&&m["sourceRevision"]==sr&&m["termRevision"]==tr&&m["planRevision"]==epr&&m["correction"]==correction&&m["round"]==serde_json::to_value(round.expect("round"))?&&m["status"]=="internal-review-checkpoint"&&m["publicationAllowed"]==false,409)?;
    let files=m["files"].as_array();laravel::abort_unless(files.is_some_and(|f|!f.is_empty()&&f.len()<=MAX_FILES),409)?;let files=files.expect("files");
    let count=tx.query("SELECT count(*) FROM scoped_registration_snapshots WHERE space=? AND term=? AND seq=?").bind(&space).bind(&term).bind(seq).scalar::<i64>().await?;
    laravel::abort_unless(count==Some((files.len()*2) as i64),409)?;
    let mut seen=BTreeSet::new();let mut edition_bytes=0usize;
    for f in files{
     let file=f["file"].as_str();laravel::abort_unless(file.is_some_and(|id|!id.is_empty()&&seen.insert(id)),409)?;let file=file.expect("file");
     for audience in ["education","student"]{
      let row=tx.query("SELECT body,body_digest FROM scoped_registration_snapshots WHERE space=? AND term=? AND seq=? AND file=? AND audience=?").bind(&space).bind(&term).bind(seq).bind(file).bind(audience).select_one().await?;
      laravel::abort_unless(row.is_some(),409)?;let row=row.expect("body");let body:String=row.try_get("body")?;let hash:String=row.try_get("body_digest")?;
      edition_bytes+=body.len();laravel::abort_unless(edition_bytes<=MAX_CHECKPOINT_BYTES&&body.len()<=4*1024*1024&&digest(&body)==hash&&f["digests"][audience]==hash.as_str(),409)?;
      let b:Value=serde_json::from_str(&body)?;
      laravel::abort_unless(b["schema"]=="scoped-report-v1"&&b["space"]==space.as_str()&&b["term"]==term.as_str()&&b["file"]==file&&b["audience"]==audience&&b["revision"]==sr&&b["termRevision"]==tr&&b["fileRevision"]==f["fileRevision"]&&b["archived"]==false&&b["publicationAllowed"]==false,409)?;
     }
    }
    bytes+=edition_bytes as i64;laravel::abort_unless(bytes<=MAX_TERM_BYTES,409)?;
    let audit=tx.query("SELECT id FROM scope_events WHERE space=? AND term=? AND revision=? AND actor=? AND operation='captureRegistrationCheckpoint' AND json_extract(after_value,'$.seq')=? AND json_extract(after_value,'$.manifestDigest')=?").bind(&space).bind(&term).bind(sr+1).bind(&actor).bind(seq).bind(&mh).select_one().await?;
    laravel::abort_unless(audit.is_some(),409)?;
    previous=seq;index=ri;edition=ed;source=sr;
   }
  }
 }
 Ok(())
}

#[cfg(test)]
#[tokio::test]
async fn registration_checkpoint_preserves_two_audiences_and_prior_rounds()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"4051"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=post!(&root,"/scoped/v1/invite",json!({"space":b,"expectedRevision":1,"role":"manager","name":"Other"}));invite.assert_ok();let other=auth::fixture_accept_login(&app,&invite.json()).await;
 let mut rev=1;let mut files=Vec::new();
 for name in ["Program A","Program B"]{let v=post!(&root,"/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":name}));v.assert_ok();rev+=1;files.push(v.json()["file"]["id"].as_str().unwrap().to_owned());}
 let scope=|r:i64|json!({"space":a,"term":t,"expectedRevision":r,"expectedTermRevision":1});
 let stamp=|f:&str,r:i64,fr:i64|json!({"space":a,"term":t,"file":f,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":fr});
 let rounds=json!([{"id":"m1","phase":"main","label":"Main 1","date":null},{"id":"m2","phase":"main","label":"Main 2","date":null},{"id":"s1","phase":"supplementary","label":"Supplementary 1","date":null},{"id":"s2","phase":"supplementary","label":"Supplementary 2","date":null},{"id":"a1","phase":"addDrop","label":"Add/drop 1","date":null},{"id":"a2","phase":"addDrop","label":"Add/drop 2","date":null}]);
 let config=|r:i64,pr:i64,rounds:Value|json!({"scope":scope(r),"expectedPlanRevision":pr,"rounds":rounds});
 post!(&other,"/scoped/v1/registration/configure",config(rev,0,rounds.clone())).assert_status(404);
 let mut invalid=rounds.clone();invalid.as_array_mut().unwrap().swap(0,4);post!(&root,"/scoped/v1/registration/configure",config(rev,0,invalid)).assert_status(422);
 post!(&root,"/scoped/v1/registration/configure",config(rev,0,rounds.clone())).assert_ok();rev+=1;
 let fields=json!({"major":"Engineering","degree":"Bachelor","track":null,"programCode":"0017","headName":"Synthetic Head","registrationCodeSeries":"00X","registrationInstruction":"PRIVATE_TEST_MARKER"});
 post!(&root,"/scoped/v1/report/details/save",json!({"stamp":stamp(&files[0],rev,1),"kind":"header","entity":null,"expectedRecordRevision":0,"fields":fields})).assert_ok();rev+=1;
 let capture=|r:i64,previous:i64,round:&str,correction:bool,fr:i64|json!({"scope":scope(r),"expectedPlanRevision":1,"expectedPrevious":previous,"roundId":round,"correction":correction,"files":[{"file":files[0],"expectedFileRevision":fr},{"file":files[1],"expectedFileRevision":1}]});
 let read=|seq:i64,aud:&str|json!({"space":a,"term":t,"seq":seq,"file":files[0],"audience":aud});
 let first=capture(rev,0,"m1",false,2);
 let mut missing=first.clone();missing["files"].as_array_mut().unwrap().pop();post!(&root,"/scoped/v1/registration/preview",missing).assert_status(409);
 post!(&root,"/scoped/v1/registration/preview",capture(rev,0,"s1",false,2)).assert_status(409);
 let p=post!(&root,"/scoped/v1/registration/preview",first.clone());p.assert_ok();let p=p.json();assert_eq!(p["manifest"]["files"].as_array().unwrap().len(),2);
 let body=json!({"capture":first,"reviewDigest":p["reviewDigest"],"confirmed":true});
 let mut forged=body.clone();forged["reviewDigest"]=json!("0".repeat(64));post!(&root,"/scoped/v1/registration/checkpoint",forged).assert_status(409);
 let mut not_confirmed=body.clone();not_confirmed["confirmed"]=json!(false);post!(&root,"/scoped/v1/registration/checkpoint",not_confirmed).assert_status(422);
 db.query("CREATE TRIGGER reject_checkpoint_audit BEFORE INSERT ON scope_events WHEN NEW.operation='captureRegistrationCheckpoint' BEGIN SELECT RAISE(ABORT,'synthetic'); END").statement().await?;
 post!(&root,"/scoped/v1/registration/checkpoint",body.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_checkpoint_audit").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_registration_snapshots").scalar::<i64>().await?,Some(0));
 post!(&root,"/scoped/v1/registration/checkpoint",body.clone()).assert_ok();rev+=1;
 post!(&root,"/scoped/v1/registration/checkpoint",body).assert_status(409);
 post!(&other,"/scoped/v1/registration/snapshot",read(1,"student")).assert_status(404);
 let e=post!(&root,"/scoped/v1/registration/snapshot",read(1,"education"));e.assert_ok();let e=e.json();assert_eq!(e["snapshot"]["header"]["registrationInstruction"],"PRIVATE_TEST_MARKER");
 let s=post!(&root,"/scoped/v1/registration/snapshot",read(1,"student"));s.assert_ok();let s=s.json();assert!(!serde_json::to_string(&s)?.contains("PRIVATE_TEST_MARKER"));
 let mut changed=rounds.clone();changed[0]["label"]=json!("Changed");post!(&root,"/scoped/v1/registration/configure",config(rev,1,changed)).assert_status(409);
 let mut fields=fields;fields["registrationInstruction"]=json!("Synthetic correction");
 post!(&root,"/scoped/v1/report/details/save",json!({"stamp":stamp(&files[0],rev,2),"kind":"header","entity":null,"expectedRecordRevision":1,"fields":fields})).assert_ok();rev+=1;
 for (previous,round,correction) in [(1,"m1",true),(2,"m2",false),(3,"s1",false),(4,"s2",false),(5,"a1",false),(6,"a2",false)]{
  let c=capture(rev,previous,round,correction,3);let p=post!(&root,"/scoped/v1/registration/preview",c.clone());p.assert_ok();
  post!(&root,"/scoped/v1/registration/checkpoint",json!({"capture":c,"reviewDigest":p.json()["reviewDigest"],"confirmed":true})).assert_ok();rev+=1;
 }
 let e2=post!(&root,"/scoped/v1/registration/snapshot",read(1,"education"));e2.assert_ok();assert_eq!(e2.json(),e);
 let latest=post!(&root,"/scoped/v1/registration/snapshot",read(7,"education"));latest.assert_ok();assert_eq!(latest.json()["snapshot"]["header"]["registrationInstruction"],"Synthetic correction");
 let h=post!(&root,"/scoped/v1/registration/history",json!({"scope":scope(rev),"before":null,"limit":2}));h.assert_ok();assert_eq!(h.json()["nextBefore"],6);
 assert_eq!(db.query("SELECT count(*) FROM scoped_registration_snapshots").scalar::<i64>().await?,Some(28));
 // A file introduced in a later edition has an explicit absent baseline.
 let third=post!(&root,"/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":"Program C"}));third.assert_ok();rev+=1;
 let third=third.json()["file"]["id"].as_str().unwrap().to_owned();
 let mut next=capture(rev,7,"a2",true,3);next["files"].as_array_mut().unwrap().push(json!({"file":third,"expectedFileRevision":1}));
 let p=post!(&root,"/scoped/v1/registration/preview",next.clone());p.assert_ok();
 post!(&root,"/scoped/v1/registration/checkpoint",json!({"capture":next,"reviewDigest":p.json()["reviewDigest"],"confirmed":true})).assert_ok();
 for audience in ["education","student"]{
  let q=json!({"space":a,"term":t,"seq":7,"file":third,"audience":audience});
  post!(&root,"/scoped/v1/registration/snapshot",q.clone()).assert_status(404);
  let mut q=q;q["baselineFor"]=json!(8);
  let v=post!(&root,"/scoped/v1/registration/snapshot",q.clone());v.assert_ok();let v=v.json();assert_eq!(v["baselineFileAbsent"],true);assert_eq!(v["baselineFor"],8);assert_eq!(v["snapshot"],Value::Null);assert_eq!(v["snapshotDigest"],Value::Null);
  post!(&other,"/scoped/v1/registration/snapshot",q.clone()).assert_status(404);
  q["baselineFor"]=json!(9);post!(&root,"/scoped/v1/registration/snapshot",q.clone()).assert_status(404);
  q["baselineFor"]=json!(7);post!(&root,"/scoped/v1/registration/snapshot",q).assert_status(422);
 }
 // Finalize the exact latest immutable empty-schedule checkpoint only after review.
 rev+=1;
 let target=json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"seq":8,"manifestDigest":p.json()["reviewDigest"]});
 post!(&other,"/scoped/v1/registration/finalize-preview",target.clone()).assert_status(404);
 let mut stale=target.clone();stale["expectedRevision"]=json!(rev-1);post!(&root,"/scoped/v1/registration/finalize-preview",stale).assert_status(409);
 let mut forged=target.clone();forged["manifestDigest"]=json!("0".repeat(64));post!(&root,"/scoped/v1/registration/finalize-preview",forged).assert_status(409);
 let check=post!(&root,"/scoped/v1/registration/finalize-preview",target.clone());check.assert_ok();let check=check.json();assert_eq!(check["review"]["ready"],true);
 let confirm=json!({"target":target,"reviewDigest":check["reviewDigest"],"confirmed":true});
 let mut wrong=confirm.clone();wrong["reviewDigest"]=json!("0".repeat(64));post!(&root,"/scoped/v1/registration/finalize",wrong).assert_status(409);
 let mut wrong=confirm.clone();wrong["confirmed"]=json!(false);post!(&root,"/scoped/v1/registration/finalize",wrong).assert_status(422);
 db.query("CREATE TRIGGER reject_finalization_audit BEFORE INSERT ON scope_events WHEN NEW.operation='finalizeRegistrationEdition' BEGIN SELECT RAISE(ABORT,'synthetic'); END").statement().await?;
 post!(&root,"/scoped/v1/registration/finalize",confirm.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_finalization_audit").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_registration_finalizations").scalar::<i64>().await?,Some(0));
 let finalization=post!(&root,"/scoped/v1/registration/finalize",confirm.clone());finalization.assert_ok();let finalization=finalization.json();assert_eq!(finalization["finalization"]["status"],"finalized-internal");assert_eq!(finalization["publicationAllowed"],false);
 post!(&root,"/scoped/v1/registration/finalize",confirm).assert_status(409);
 let frozen=post!(&root,"/scoped/v1/registration/snapshot",read(8,"education"));frozen.assert_ok();assert_eq!(frozen.json()["finalization"],finalization["finalization"]);
 let prior=post!(&root,"/scoped/v1/registration/snapshot",read(1,"education"));prior.assert_ok();assert_eq!(prior.json(),e);
 rev+=1;
 // Finalized scope is read-only until an explicit, revision-pinned opening.
 let file_request=json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":"After freeze"});
 post!(&root,"/scoped/v1/file/create",file_request.clone()).assert_status(409);
 let mut blocked=capture(rev,8,"a2",true,3);blocked["files"].as_array_mut().unwrap().push(json!({"file":third,"expectedFileRevision":1}));
 post!(&root,"/scoped/v1/registration/preview",blocked).assert_status(409);
 let open=json!({"scope":scope(rev),"expectedPlanRevision":1,"expectedFinalizedSeq":8,"roundId":"a2","correction":true,"confirmed":true});
 post!(&other,"/scoped/v1/registration/open-round",open.clone()).assert_status(404);
 let mut bad=open.clone();bad["correction"]=json!(false);post!(&root,"/scoped/v1/registration/open-round",bad).assert_status(409);
 let mut bad=open.clone();bad["confirmed"]=json!(false);post!(&root,"/scoped/v1/registration/open-round",bad).assert_status(422);
 let opened=post!(&root,"/scoped/v1/registration/open-round",open.clone());opened.assert_ok();assert_eq!(opened.json()["activeRound"]["state"],"draft");rev+=1;
 post!(&root,"/scoped/v1/registration/open-round",open).assert_status(409);
 let mut next_file=file_request;next_file["expectedRevision"]=json!(rev);post!(&root,"/scoped/v1/file/create",next_file).assert_ok();
 let prior=post!(&root,"/scoped/v1/registration/snapshot",read(8,"education"));prior.assert_ok();assert_eq!(prior.json(),frozen.json());
 assert!(db.query("DELETE FROM scoped_registration_finalizations").delete().await.is_err());
 db.transaction(async |tx|finalization::validate_persisted(tx).await).await?;
 assert!(db.query("UPDATE scoped_registration_snapshots SET body='{}'").update().await.is_err());
 assert!(db.query("DELETE FROM scoped_registration_editions").delete().await.is_err());
 db.transaction(async |tx|validate_persisted(tx).await).await?;
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();
 let db=connection(&reopened).await?;db.transaction(async |tx|{validate_persisted(tx).await?;finalization::validate_persisted(tx).await}).await?;
 db.close().await;Ok(())
}
