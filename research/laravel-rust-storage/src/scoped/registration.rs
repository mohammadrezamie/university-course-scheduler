// Internal checkpoint lifecycle. No external publication, schedule restoration or public student endpoint.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
const MAX_FILES:usize=250;
const MAX_CHECKPOINT_BYTES:usize=64*1024*1024;
const MAX_TERM_BYTES:i64=512*1024*1024;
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
struct Capture{scope:Scope,expected_plan_revision:i64,expected_previous:i64,round_id:String,correction:bool,files:Vec<teaching::FileRevision>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Confirm{capture:Capture,review_digest:String,confirmed:bool}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct History{scope:Scope,before:Option<i64>,limit:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Snapshot{space:String,term:String,seq:i64,file:String,audience:String}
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
pub(super) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let s:Scope=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  pins(tx,&token,&s,false).await?;let (revision,rounds)=plan(tx,&s).await?;let last=latest(tx,&s).await?;
  Ok(json!({"revision":s.expected_revision,"termRevision":s.expected_term_revision,"planRevision":revision,"rounds":rounds,"latest":last.map(|(seq,index,edition)|json!({"seq":seq,"roundIndex":index,"edition":edition})),"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn configure(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Configure=request.parse()?;let s=&input.scope;
 laravel::abort_unless(rounds_valid(&input.rounds),422)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (actor,role,rev)=pins(tx,&token,s,true).await?;let (prior,old)=plan(tx,s).await?;
  laravel::abort_unless(prior==input.expected_plan_revision&&prior<MAX_REV,409)?;
  laravel::abort_unless(old!=input.rounds,422)?;
  if let Some((_,index,_))=latest(tx,s).await?{let frozen=index as usize+1;laravel::abort_unless(old.get(..frozen).is_some()&&old.get(..frozen)==input.rounds.get(..frozen),409)?;}
  tx.query("INSERT INTO scoped_registration_plans(space,term,revision,rounds) VALUES(?,?,?,?) ON CONFLICT(space,term) DO UPDATE SET revision=excluded.revision,rounds=excluded.rounds").bind(&s.space).bind(&s.term).bind(prior+1).bind(serde_json::to_string(&input.rounds)?).insert().await?;
  let next=bump(tx,&s.space,rev,s.expected_revision).await?;
  event(tx,Some(&s.space),Some(&s.term),next,&actor,&role,"configureRegistrationRounds",&s.term,json!({"planRevision":prior,"rounds":old}),json!({"planRevision":prior+1,"rounds":input.rounds})).await?;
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
   items.push(json!({"seq":row.try_get::<i64>("seq")?,"manifest":serde_json::from_str::<Value>(&body)?,"reviewDigest":hash,"createdAt":row.try_get::<String>("created_at")?}));
  }
  let next=if rows.len()>input.limit as usize{items.last().expect("page")["seq"].clone()}else{Value::Null};
  Ok(json!({"revision":s.expected_revision,"termRevision":s.expected_term_revision,"items":items,"nextBefore":next,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn snapshot(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Snapshot=request.parse()?;laravel::abort_unless(input.seq>0&&matches!(input.audience.as_str(),"education"|"student"),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  access(tx,&token,&input.space).await?;
  let row=tx.query("SELECT s.body,s.body_digest,e.manifest,e.manifest_digest FROM scoped_registration_snapshots s JOIN scoped_registration_editions e ON e.space=s.space AND e.term=s.term AND e.seq=s.seq WHERE s.space=? AND s.term=? AND s.seq=? AND s.file=? AND s.audience=?").bind(&input.space).bind(&input.term).bind(input.seq).bind(&input.file).bind(&input.audience).select_one().await?;
  laravel::abort_unless(row.is_some(),404)?;let row=row.expect("snapshot");let body:String=row.try_get("body")?;let hash:String=row.try_get("body_digest")?;let manifest:String=row.try_get("manifest")?;let mh:String=row.try_get("manifest_digest")?;
  laravel::abort_unless(digest(&body)==hash&&digest(&manifest)==mh,409)?;
  let m:Value=serde_json::from_str(&manifest)?;let b:Value=serde_json::from_str(&body)?;
  laravel::abort_unless(m["files"].as_array().is_some_and(|files|files.iter().any(|f|f["file"]==input.file.as_str()&&f["digests"][input.audience.as_str()]==hash.as_str()&&f["fileRevision"]==b["fileRevision"]))&&b["space"]==input.space.as_str()&&b["term"]==input.term.as_str()&&b["file"]==input.file.as_str()&&b["audience"]==input.audience.as_str()&&b["publicationAllowed"]==false,409)?;
  Ok(json!({"manifest":m,"reviewDigest":mh,"snapshot":b,"snapshotDigest":hash,"publicationAllowed":false}))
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
