// Scoped automatic draft planning: explicit templates/slots; no invented academic approval.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::{FileRevision,SessionCreate};
const WIDTH:usize=24;
const MAX_EXPANSIONS:usize=50_000;
type Course=(String,String);
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct TargetInput{offering:String,new_groups:i64}
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq,PartialOrd,Ord)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Slot{day:i64,start_minute:i64,end_minute:i64}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Plan{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,files:Vec<FileRevision>,targets:Vec<TargetInput>,slots:Vec<Slot>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Apply{plan:Plan,proposal:String}
#[derive(Clone)]
struct Target{template:String,new_group:bool,capacity:Option<i64>,courses:Vec<Course>,files:BTreeSet<String>,blocked:Option<&'static str>,coverage_pending:bool}
struct Teacher{file:String,id:String,eligible:BTreeSet<Course>,windows:Vec<(i64,i64,i64)>,cap:i64,direct:BTreeMap<String,i64>,overall:Option<i64>}
#[derive(Clone,Serialize)]
#[serde(rename_all="camelCase")]
struct Candidate{target:usize,instructor_file:String,instructor:String,room:String,slot:Slot,quality:Vec<Option<i64>>,estimated:Vec<bool>}
struct Occupied{instructor:String,room:String,slot:Slot}
#[derive(Clone,Default)]
struct Node{chosen:Vec<Candidate>}
struct Search{targets:Vec<Target>,proposals:Vec<Node>,quality_enabled:bool,pruned:bool,expansions:usize,diagnostics:Vec<Value>}
fn overlap(a:&Slot,b:&Slot)->bool{a.day==b.day&&a.start_minute<b.end_minute&&b.start_minute<a.end_minute}
fn duration(s:&Slot)->i64{s.end_minute-s.start_minute}
fn valid_slot(s:&Slot)->bool{(0..=6).contains(&s.day)&&(0..1440).contains(&s.start_minute)&&(1..=1440).contains(&s.end_minute)&&s.start_minute<s.end_minute}
fn compatible(c:&Candidate,n:&Node,t:&Teacher,base:&[Occupied])->bool{
 let mut used=duration(&c.slot);
 for b in base{
  if b.instructor==c.instructor{used+=duration(&b.slot);}
  if overlap(&c.slot,&b.slot)&&(b.instructor==c.instructor||b.room==c.room){return false}
 }
 for b in &n.chosen{
  if b.instructor==c.instructor{used+=duration(&b.slot);}
  if overlap(&c.slot,&b.slot)&&(b.instructor==c.instructor||b.room==c.room){return false}
 }
 used<=t.cap
}
// Scores use thousandths of a normalized point for deterministic ranking only.
// No evidence is imputed; the objective is disabled if any eligible candidate has unknown evidence.
fn metrics(n:&Node,targets:&[Target],quality:bool)->[i64;6]{
 let mut wanted:BTreeMap<&Course,i64>=BTreeMap::new();
 let mut allocated:BTreeMap<&Course,i64>=BTreeMap::new();
 let mut scores:BTreeMap<&Course,Vec<i64>>=BTreeMap::new();
 for t in targets{for c in &t.courses{*wanted.entry(c).or_default()+=1;}}
 for x in &n.chosen{
  for (i,c) in targets[x.target].courses.iter().enumerate(){
   *allocated.entry(c).or_default()+=1;
   if let Some(q)=x.quality[i]{scores.entry(c).or_default().push(q);}
  }
 }
 let coverage=wanted.iter().map(|(c,w)|allocated.get(c).copied().unwrap_or(0)*1_000_000/w).min().unwrap_or(0);
 let mut result=[n.chosen.len() as i64,coverage,0,0,0,0];
 if quality&&!scores.is_empty(){
  let means=scores.values().map(|v|v.iter().sum::<i64>()/v.len() as i64).collect::<Vec<_>>();
  let min=*means.iter().min().unwrap();let max=*means.iter().max().unwrap();
  let total=scores.values().flatten().sum::<i64>();let count=scores.values().map(Vec::len).sum::<usize>() as i64;
  let within=scores.values().map(|v|v.iter().max().unwrap()-v.iter().min().unwrap()).sum::<i64>();
  result[2]=min;result[3]=total/count;result[4]=min-max;result[5]=-within;
 }
 result
}
fn beam(targets:&[Target],candidates:&[Vec<Candidate>],teachers:&BTreeMap<String,Teacher>,base:&[Occupied],quality:bool)->(Vec<Node>,bool,usize){
 let mut frontier=vec![Node::default()];let mut pruned=false;let mut expansions=0;
 for list in candidates{
  let mut next=Vec::new();
  for n in &frontier{
   next.push(n.clone()); // preserve a partial plan if no feasible assignment
   for c in list{
    if expansions>=MAX_EXPANSIONS{pruned=true;break}
    expansions+=1;
    if compatible(c,n,&teachers[&c.instructor],base){let mut v=n.clone();v.chosen.push(c.clone());next.push(v);}
   }
  }
  // Stable sort retains deterministic encounter order for equal scores.
  next.sort_by_cached_key(|n|std::cmp::Reverse(metrics(n,targets,quality)));
  if next.len()>WIDTH{pruned=true;next.truncate(WIDTH);}
  frontier=next;
 }
 frontier.retain(|n|!n.chosen.is_empty());frontier.truncate(3);
 (frontier,pruned,expansions)
}
async fn load(tx:&mut db::Transaction<'_>,token:&str,p:&Plan)->laravel::Result<Search>{
 let (_,_,rev)=access(tx,token,&p.space).await?;
 teaching::context_exists(tx,&p.space,&p.term,&p.context).await?;
 let tr=teaching::term_revision(tx,&p.term,true).await?;
 laravel::abort_unless(rev==p.expected_revision&&tr==p.expected_term_revision,409)?;
 let files=teaching::revisions(&p.files)?;
 let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 let mut context_files=BTreeSet::new();for row in rows{context_files.insert(row.try_get::<String>("file")?);}
 laravel::abort_unless(files.keys().eq(context_files.iter()),422)?;
 teaching::check_files(tx,&p.space,&p.term,&files).await?;
 laravel::abort_unless((1..=12).contains(&p.targets.len())&&(1..=32).contains(&p.slots.len()),422)?;
 let slots=p.slots.iter().cloned().collect::<BTreeSet<_>>();
 laravel::abort_unless(slots.len()==p.slots.len()&&slots.iter().all(valid_slot),422)?;
 let mut seen=BTreeSet::new();let mut targets=Vec::new();let mut remaining:BTreeMap<Course,Option<i64>>=BTreeMap::new();
 for t in &p.targets{
  laravel::abort_unless(seen.insert(t.offering.clone())&&(0..=12).contains(&t.new_groups),422)?;
  let offering=offerings::value(tx,&p.space,&p.term,&t.offering).await?;
  let mut courses=Vec::new();let mut target_files=BTreeSet::new();
  let parts=offering["participants"].as_array().expect("participants");
  laravel::abort_unless(!parts.is_empty(),409)?;
  let capacity=offering["capacity"]["physicalCapacity"].as_i64();
  let capacity_known=capacity.is_some_and(|c|c>0)&&offering["capacity"]["unknownAllocations"]==0;
  let coverage_pending=parts.iter().any(|x|x["coverage"]!="common");
  let mut demand_known=true;let mut excess=false;
  for x in parts{
   let f=x["file"].as_str().expect("file").to_owned();let c=x["course"].as_str().expect("course").to_owned();
   laravel::abort_unless(context_files.contains(&f),404)?;
   target_files.insert(f.clone());let k=(f,c);
   if !remaining.contains_key(&k){
    let d=tx.query("SELECT requested FROM scoped_course_demand WHERE space=? AND term=? AND file=? AND course=?").bind(&p.space).bind(&p.term).bind(&k.0).bind(&k.1).select_one().await?;
    let requested=if let Some(row)=d{row.try_get::<Option<i64>>("requested")?}else{None};
    let count=tx.query("SELECT count(*) FROM scoped_participations WHERE space=? AND term=? AND file=? AND course=?").bind(&p.space).bind(&p.term).bind(&k.0).bind(&k.1).scalar::<i64>().await?.unwrap_or(0);
    remaining.insert(k.clone(),requested.map(|n|n-count));
   }
   let left=remaining[&k];demand_known&=left.is_some();excess|=left.is_some_and(|n|n<0);courses.push(k);
  }
  let has_session=tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND offering=? LIMIT 1").bind(&p.space).bind(&p.term).bind(&t.offering).select_one().await?.is_some();
  for _ in 0..t.new_groups.max(1){
   laravel::abort_unless(targets.len()<12,422)?;
   let blocked=if !capacity_known{Some("capacity-unknown-or-zero")}else if !demand_known{Some("demand-unknown")}else if excess{Some("existing-demand-excess")}else if t.new_groups==0&&has_session{Some("already-scheduled")}else if t.new_groups>0&&courses.iter().any(|k|remaining[k].is_none_or(|n|n<=0)){Some("no-remaining-demand")}else{None};
   if blocked.is_none()&&t.new_groups>0{for k in &courses{if let Some(n)=remaining.get_mut(k).and_then(Option::as_mut){*n-=1;}}}
   targets.push(Target{template:t.offering.clone(),new_group:t.new_groups>0,capacity,courses:courses.clone(),files:target_files.clone(),blocked,coverage_pending});
  }
 }
 let rows=tx.query("SELECT id,capacity FROM scoped_context_rooms WHERE space=? AND term=? AND context=? ORDER BY id LIMIT 101").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 laravel::abort_unless(rows.len()<=100,422)?;
 let mut rooms=Vec::new();
 for row in rows{if let Some(cap)=row.try_get::<Option<i64>>("capacity")?{rooms.push((row.try_get::<String>("id")?,cap));}}
 let rows=tx.query("SELECT instructor_file,instructor,eligible,availability,max_occupied_minutes FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? ORDER BY instructor LIMIT 101").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 laravel::abort_unless(rows.len()<=100,422)?;
 laravel::abort_unless(targets.len().saturating_mul(rows.len()).saturating_mul(rooms.len()).saturating_mul(slots.len())<=50_000,422)?;
 let mut teachers=BTreeMap::new();
 for row in rows{
  let Some(cap)=row.try_get::<Option<i64>>("max_occupied_minutes")? else{continue};
  let file:String=row.try_get("instructor_file")?;let id:String=row.try_get("instructor")?;
  let eligible:BTreeSet<Course>=serde_json::from_str(&row.try_get::<String>("eligible")?)?;
  let windows:Vec<(i64,i64,i64)>=serde_json::from_str(&row.try_get::<String>("availability")?)?;
  let evals=tx.query("SELECT course,scores FROM scoped_manual_evaluations WHERE space=? AND term=? AND file=? AND instructor=? AND policy='research-manual-100-v1' ORDER BY course LIMIT 1001").bind(&p.space).bind(&p.term).bind(&file).bind(&id).select().await?;
  laravel::abort_unless(evals.len()<=1000,422)?;
  let mut direct=BTreeMap::new();
  for e in evals{
   let scores:BTreeMap<String,Option<i64>>=serde_json::from_str(&e.try_get::<String>("scores")?)?;
   let v=crate::tests::faculty_quality::manual_score(&scores);
   laravel::abort_unless(v.is_ok(),409)?;
   if let Some(v)=v.expect("valid score"){direct.insert(e.try_get::<String>("course")?,(v*1000.0).round() as i64);}
  }
  let overall=if direct.is_empty(){None}else{Some(direct.values().sum::<i64>()/direct.len() as i64)};
  teachers.insert(id.clone(),Teacher{file,id,eligible,windows,cap,direct,overall});
 }
 let rows=tx.query("SELECT instructor,room,day,start_minute,end_minute FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? ORDER BY id LIMIT 1001").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;
 let mut base=Vec::new();for row in rows{base.push(Occupied{instructor:row.try_get("instructor")?,room:row.try_get("room")?,slot:Slot{day:row.try_get("day")?,start_minute:row.try_get("start_minute")?,end_minute:row.try_get("end_minute")?}});}
 // Do not generate against an already conflicting base; existing records are never edited.
 for (i,x) in base.iter().enumerate(){for y in base.iter().skip(i+1){laravel::abort_unless(!overlap(&x.slot,&y.slot)||(x.instructor!=y.instructor&&x.room!=y.room),409)?;}}
 let mut candidates=Vec::new();let mut diagnostics=Vec::new();let mut quality_enabled=true;
 for (i,t) in targets.iter().enumerate(){
  let mut list=Vec::new();
  if t.blocked.is_none(){
   for teacher in teachers.values(){
    if !t.courses.iter().all(|c|teacher.eligible.contains(c)){continue}
    let mut quality=Vec::new();let mut estimated=Vec::new();
    for (f,c) in &t.courses{
     let measured=if f==&teacher.file{teacher.direct.get(c).copied()}else{None};
     let v=measured.or(teacher.overall);quality.push(v);estimated.push(measured.is_none()&&v.is_some());
    }
    for (room,cap) in &rooms{
     if t.capacity.is_none_or(|c|c>*cap){continue}
     for slot in &slots{
      if !teaching::covers(&teacher.windows,slot.day,slot.start_minute,slot.end_minute){continue}
      let c=Candidate{target:i,instructor_file:teacher.file.clone(),instructor:teacher.id.clone(),room:room.clone(),slot:slot.clone(),quality:quality.clone(),estimated:estimated.clone()};
      if compatible(&c,&Node::default(),teacher,&base){quality_enabled&=c.quality.iter().all(Option::is_some);list.push(c);}
     }
    }
   }
  }
  diagnostics.push(json!({"target":i,"template":t.template,"newGroup":t.new_group,"candidates":list.len(),"reason":t.blocked.or(if list.is_empty(){Some("no-feasible-candidate")}else{None}),"coveragePending":t.coverage_pending,"officialWorkloadChecked":false}));
  candidates.push(list);
 }
 let (proposals,pruned,expansions)=beam(&targets,&candidates,&teachers,&base,quality_enabled);
 Ok(Search{targets,proposals,quality_enabled,pruned,expansions,diagnostics})
}
fn proposal_value(p:&Plan,s:&Search,n:&Node)->laravel::Result<Value>{
 let assigned=n.chosen.iter().map(|c|json!({"template":s.targets[c.target].template,"newGroup":s.targets[c.target].new_group,"coveragePending":s.targets[c.target].coverage_pending,"assignment":c})).collect::<Vec<_>>();
 let mut value=json!({"space":p.space,"term":p.term,"context":p.context,"revision":p.expected_revision,"termRevision":p.expected_term_revision,"assignments":assigned,"rank":metrics(n,&s.targets,s.quality_enabled),"qualityRankingEnabled":s.quality_enabled,"unassignedTargets":s.targets.len()-n.chosen.len(),"publicationAllowed":false,"officialWorkloadChecked":false});
 let id=digest(&serde_json::to_string(&value)?);value["proposal"]=json!(id);Ok(value)
}
pub(super) async fn preview(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let p:Plan=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let s=load(tx,&token,&p).await?;
  let proposals=s.proposals.iter().map(|n|proposal_value(&p,&s,n)).collect::<laravel::Result<Vec<_>>>()?;
  Ok(json!({"revision":p.expected_revision,"proposals":proposals,"targets":s.diagnostics,"qualityRankingEnabled":s.quality_enabled,"searchPruned":s.pruned,"expansions":s.expansions,"publicationAllowed":false,"syntheticOnly":true}))
 }).await?;Ok(reply(v))
}
pub(super) async fn apply(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Apply=request.parse()?;let p=&input.plan;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;
  let s=load(tx,&token,p).await?;
  let mut chosen=None;
  for n in &s.proposals{if proposal_value(p,&s,n)?["proposal"]==input.proposal.as_str(){chosen=Some(n);break}}
  laravel::abort_unless(chosen.is_some(),409)?;let n=chosen.expect("recomputed proposal");
  let (actor,role,mut rev)=access(tx,&token,&p.space).await?;
  let mut current=teaching::revisions(&p.files)?;let mut created=Vec::new();let mut sessions=Vec::new();
  for c in &n.chosen{
   let t=&s.targets[c.target];let mut id=t.template.clone();
   if t.new_group{
    let files=t.files.iter().map(|f|(f.clone(),current[f])).collect::<BTreeMap<_,_>>();
    let (before,after)=teaching::check_files(tx,&p.space,&p.term,&files).await?;
    id=accounts::random();
    tx.query("INSERT INTO scoped_offerings(space,term,id,capacity) VALUES(?,?,?,?)").bind(&p.space).bind(&p.term).bind(&id).bind(t.capacity).insert().await?;
    tx.query("INSERT INTO scoped_participations(space,term,offering,file,course,kind,seats,coverage,approval_ref,approver,program_label,cohort_label) SELECT space,term,?,file,course,kind,seats,coverage,approval_ref,approver,program_label,cohort_label FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(&id).bind(&p.space).bind(&p.term).bind(&t.template).insert().await?;
    let next=bump(tx,&p.space,rev,rev).await?;teaching::bump_files(tx,&p.space,&p.term,&files).await?;
    let offering=offerings::value(tx,&p.space,&p.term,&id).await?;
    event(tx,Some(&p.space),Some(&p.term),next,&actor,&role,"cloneDraftOffering",&id,json!({"files":before,"offering":null}),json!({"files":after,"offering":offering,"template":t.template,"proposal":input.proposal})).await?;
    for f in files.keys(){*current.get_mut(f).expect("file")+=1;}rev=next;created.push(id.clone());
   }
   let mut needed=t.files.clone();needed.insert(c.instructor_file.clone());
   let request=SessionCreate{space:p.space.clone(),term:p.term.clone(),context:p.context.clone(),expected_revision:rev,expected_term_revision:p.expected_term_revision,files:needed.iter().map(|f|FileRevision{file:f.clone(),expected_file_revision:current[f]}).collect(),offering:id,instructor_file:c.instructor_file.clone(),instructor:c.instructor.clone(),room:c.room.clone(),day:c.slot.day,start_minute:c.slot.start_minute,end_minute:c.slot.end_minute};
   let result=teaching::insert_session(tx,&token,&request).await?;
   rev=result["revision"].as_i64().expect("revision");
   for f in needed{*current.get_mut(&f).expect("file")+=1;}
   sessions.push(result["session"].clone());
  }
  Ok(json!({"revision":rev,"termRevision":p.expected_term_revision,"createdOfferings":created,"sessions":sessions,"files":current,"proposal":input.proposal,"publicationAllowed":false,"resourceBooking":false}))
 }).await?;Ok(reply(v))
}
