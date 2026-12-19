// Scoped automatic draft planning: explicit templates/slots; no invented academic approval.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::{FileRevision,SessionCreate};
const WIDTH:usize=24;
const MAX_EXPANSIONS:usize=50_000;
type Course=(String,String);
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct TargetInput{offering:String,new_groups:i64,#[serde(default)] auto_demand:bool,#[serde(default)] fit_rooms:bool}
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
struct ComponentTask{source:Option<String>,courses:Vec<Course>,signature:Option<(i64,i64)>,category:Option<String>}
#[derive(Clone)]
struct Target{template:String,new_group:bool,capacity:Option<i64>,courses:Vec<Course>,files:BTreeSet<String>,clone_limits:BTreeMap<Course,i64>,seat_costs:BTreeMap<Course,i64>,blocked:Option<&'static str>,coverage_pending:bool,component_count:i64,parts:Vec<ComponentTask>}
struct Teacher{file:String,id:String,faculty:bool,known_appointment:bool,eligible:BTreeSet<Course>,windows:Vec<(i64,i64,i64)>,cap:i64,credit_cap:Option<i64>,direct:BTreeMap<String,i64>,overall:Option<i64>}
#[derive(Clone,Serialize)]
#[serde(rename_all="camelCase")]
struct Candidate{#[serde(skip_serializing_if="Option::is_none")] sizing:Option<Sizing>,target:usize,part:usize,instructor_file:String,instructor:String,room:String,slot:Slot,quality:Vec<Option<i64>>,estimated:Vec<bool>,#[serde(skip_serializing_if="Option::is_none")] policy_timing:Option<Value>}
#[derive(Clone,Serialize)]
#[serde(rename_all="camelCase")]
struct Sizing{
 room_capacity:i64,seats:i64,
 #[serde(skip_serializing_if="Vec::is_empty")]
 shares:Vec<Share>,
}
#[derive(Clone,Serialize)]
struct Share{file:String,course:String,seats:i64}
struct Occupied{offering:String,instructor:String,room:String,slot:Slot,courses:Vec<Course>,quality:Vec<Option<i64>>}
#[derive(Clone,Default)]
struct Node{chosen:Vec<Candidate>,soft_conflicts:i64}
struct Search{targets:Vec<Target>,base:Vec<Occupied>,proposals:Vec<Node>,quality_enabled:bool,pruned:bool,expansions:usize,diagnostics:Vec<Value>,commitment_review:Vec<Value>,choice_review:Vec<Value>}
fn overlap(a:&Slot,b:&Slot)->bool{a.day==b.day&&a.start_minute<b.end_minute&&b.start_minute<a.end_minute}
fn duration(s:&Slot)->i64{s.end_minute-s.start_minute}
fn valid_slot(s:&Slot)->bool{(0..=6).contains(&s.day)&&(0..1440).contains(&s.start_minute)&&(1..=1440).contains(&s.end_minute)&&s.start_minute<s.end_minute}
// A new physical offering consumes demand once per linked course, not per component.
// A skipped template consumes nothing. Competing templates share the original snapshot budget.
// A group has one enrolment shared by all of its components.
// Beam expansion completes each target before starting another. Tighten earlier
// room assignments on this branch only if a later component has fewer seats.
fn fit_component(n:&mut Node,index:usize,size:&mut Sizing,budget:i64)->bool{
 let used=n.chosen.iter().filter(|x|x.target!=index&&x.part==0)
  .filter_map(|x|x.sizing.as_ref()).map(|x|x.seats).sum::<i64>();
 size.seats=size.room_capacity.min(budget-used);
 for c in n.chosen.iter().filter(|x|x.target==index){
  let Some(previous)=&c.sizing else{return false};
  size.seats=size.seats.min(previous.seats);
 }
 if size.seats<=0{return false}
 for c in n.chosen.iter_mut().filter(|x|x.target==index){
  if let Some(previous)=&mut c.sizing{previous.seats=size.seats;}
 }
 true
}
fn allocated(n:&Node,index:usize,course:&Course,fallback:i64)->i64{
 let Some(size)=n.chosen.iter().find(|c|c.target==index).and_then(|c|c.sizing.as_ref()) else{return fallback};
 if size.shares.is_empty(){return size.seats}
 size.shares.iter().find(|x|x.file==course.0&&x.course==course.1).map_or(0,|x|x.seats)
}
// Every linked course must receive a seat. Assign subsequent seats to the largest
// uncovered headcount, breaking ties in stable main/file/course order. The room
// ceiling of 55 bounds the loop. Never change the composition of a template.
fn split_seats(left:&[i64],seats:i64)->Option<Vec<i64>>{
 if left.is_empty()||left.iter().any(|n|*n<=0)||seats<left.len() as i64||seats>55{return None}
 let mut split=vec![1;left.len()];
 for _ in left.len() as i64..seats{
  let i=(0..left.len()).max_by_key(|i|(left[*i]-split[*i],std::cmp::Reverse(*i)))?;
  if split[i]>=left[i]{return None}
  split[i]+=1;
 }
 Some(split)
}
fn fit_participants(n:&mut Node,index:usize,size:&mut Sizing,t:&Target)->bool{
 if !fit_component(n,index,size,t.clone_limits.values().sum()){return false}
 if t.courses.len()==1{return true}
 let left=t.courses.iter().map(|course|{
  let used=n.chosen.iter().filter(|x|x.part==0&&x.target!=index)
   .map(|x|allocated(n,x.target,course,0)).sum::<i64>();
  t.clone_limits[course]-used
 }).collect::<Vec<_>>();
 let Some(split)=split_seats(&left,size.seats) else{return false};
 size.shares=t.courses.iter().zip(split).map(|((f,c),seats)|Share{file:f.clone(),course:c.clone(),seats}).collect();
 for prior in n.chosen.iter_mut().filter(|x|x.target==index){
  let Some(previous)=&mut prior.sizing else{return false};
  previous.shares.clone_from(&size.shares);
 }
 true
}
fn clone_budget_available(index:usize,n:&Node,targets:&[Target])->bool{
 let target=&targets[index];
 if !target.new_group||n.chosen.iter().any(|c|c.target==index){return true}
 let chosen=n.chosen.iter().map(|c|c.target).collect::<BTreeSet<_>>();
 target.courses.iter().all(|course|{
  let cost=target.seat_costs.get(course).copied().unwrap_or(1);
  let used=chosen.iter().filter(|i|targets[**i].new_group&&targets[**i].courses.contains(course)).map(|i|allocated(n,*i,course,targets[*i].seat_costs.get(course).copied().unwrap_or(1))).sum::<i64>();
  cost>0&&used<target.clone_limits.get(course).copied().unwrap_or(0)
 })
}
// Count only complete new offerings; count each participant seat allocation once.
fn seat_rank(n:&Node,targets:&[Target])->(i64,i64,i64){
 let mut counts=BTreeMap::<usize,usize>::new();for c in &n.chosen{*counts.entry(c.target).or_default()+=1;}
 let mut totals=BTreeMap::<&Course,(i64,i64)>::new();let mut headcount_only=0;
 for (i,count) in counts{let t=&targets[i];if !t.new_group||count!=t.parts.len(){continue}
  if !t.courses.is_empty()&&t.courses.iter().all(|c|t.seat_costs.contains_key(c)){headcount_only+=1;}
  for (course,cost) in &t.seat_costs{let entry=totals.entry(course).or_insert((t.clone_limits.get(course).copied().unwrap_or(0).max(0),0));entry.1+=allocated(n,i,course,*cost);}
 }
 let covered=totals.values().map(|(budget,used)|(*budget).min(*used)).sum();
 let excess=totals.values().map(|(budget,used)|(used-budget).max(0)).sum::<i64>();
 (covered,-excess,-headcount_only)
}
fn compatible(c:&Candidate,n:&Node,t:&Teacher,base:&[Occupied],targets:&[Target],configured:Option<&policy::Policy>,facts:&[policy::Fact])->bool{
 if !t.known_appointment{return false}
 let target=&targets[c.target];
 if !clone_budget_available(c.target,n,targets){return false}
 let gap=configured.map_or(0,|p|p.minimum_gap());
 let near=|a:&Slot,b:&Slot|policy::intervals_conflict((a.day,a.start_minute,a.end_minute),(b.day,b.start_minute,b.end_minute),gap);
 let mut used=duration(&c.slot);
 for b in base{
  let same_teacher=b.instructor==c.instructor;
  if same_teacher{used+=duration(&b.slot);}
  if near(&c.slot,&b.slot)&&(same_teacher||b.room==c.room||(!target.new_group&&b.offering==target.template)){return false}
 }
 for b in &n.chosen{
  let same_teacher=b.instructor==c.instructor;
  if same_teacher{used+=duration(&b.slot);}
  if near(&c.slot,&b.slot)&&(same_teacher||b.room==c.room||b.target==c.target){return false}
 }
 if used>t.cap{return false}
 if let Some(p)=configured{
  let task=&target.parts[c.part];let Some((theory,practical))=task.signature else{return false};
  let mut credits=theory+practical;
  for b in facts{
   if b.instructor==c.instructor{credits+=b.credits;}
   if !target.new_group&&b.offering==target.template&&task.source.as_deref()==Some(b.component.as_str()){return false}
   if policy::intervals_conflict((c.slot.day,c.slot.start_minute,c.slot.end_minute),(b.day,b.start,b.end),gap)&&p.conflicts(&task.courses,&b.courses).0{return false}
  }
  for b in &n.chosen{
   let other=&targets[b.target].parts[b.part];
   if b.instructor==c.instructor{let Some((t,p))=other.signature else{return false};credits+=t+p;}
   if near(&c.slot,&b.slot)&&p.conflicts(&task.courses,&other.courses).0{return false}
  }
  if !p.credit_cap_ok(t.credit_cap,credits){return false}
 }
 true
}
// Scores use thousandths of a normalized point for deterministic ranking only.
// No evidence is imputed; the objective is disabled if any eligible candidate has unknown evidence.
fn rounded_ratio(num:i128,den:i128)->i64{((num+den/2)/den) as i64}
fn metrics(n:&Node,targets:&[Target],base:&[Occupied],quality:bool)->[i64;5]{
 let mut wanted:BTreeMap<&Course,i64>=BTreeMap::new();
 let mut allocated:BTreeMap<&Course,i64>=BTreeMap::new();
 let mut active:BTreeMap<&Course,BTreeSet<&str>>=BTreeMap::new();
 let mut scores=BTreeMap::<&Course,Vec<i64>>::new();
 let mut counts=BTreeMap::<usize,usize>::new();
 for t in targets{for c in &t.courses{*wanted.entry(c).or_default()+=1;}}
 // Each active physical component is one section in the Node reference objective.
 // Do not average a multi-component offering before computing its course mean.
 for b in base{
  for (i,c) in b.courses.iter().enumerate(){
   // Count each physical baseline offering once per linked course. An
   // existing requested target must not also count as baseline coverage.
   if !targets.iter().any(|t|!t.new_group&&t.template==b.offering){
    active.entry(c).or_default().insert(b.offering.as_str());
   }
   if let Some(q)=b.quality.get(i).copied().flatten(){scores.entry(c).or_default().push(q);}
  }
 }
 for x in &n.chosen{
  *counts.entry(x.target).or_default()+=1;
  let target=&targets[x.target];
  for (i,c) in target.parts[x.part].courses.iter().enumerate(){
   if let Some(q)=x.quality[i]{scores.entry(c).or_default().push(q);}
  }
 }
 let complete=counts.iter().filter(|(i,count)|**count==targets[**i].parts.len()).map(|(i,_)|*i).collect::<BTreeSet<_>>();
 for i in &complete{for c in &targets[*i].courses{*allocated.entry(c).or_default()+=1;}}
 let coverage=wanted.iter().map(|(c,w)|{
  let already=active.get(c).map_or(0,|groups|groups.len() as i64);let total=already+*w;
  (already+allocated.get(c).copied().unwrap_or(0))*1_000_000/total
 }).min().unwrap_or(0);
 // A complete physical group equals one addition in the single-section
 // common domain. Multiple components must not inflate the group objective.
 let mut result=[complete.len() as i64,coverage,0,0,0];
 if quality&&!scores.is_empty(){
  let means=scores.values().map(|v|(v.iter().sum::<i64>() as i128,v.len() as i128)).collect::<Vec<_>>();
  let min=means.iter().min_by(|a,b|(a.0*b.1).cmp(&(b.0*a.1))).unwrap();
  let max=means.iter().max_by(|a,b|(a.0*b.1).cmp(&(b.0*a.1))).unwrap();
  let total=scores.values().flatten().sum::<i64>() as i128;let count=scores.values().map(Vec::len).sum::<usize>() as i128;
  result[2]=rounded_ratio(min.0,min.1);result[3]=rounded_ratio(total,count);
  result[4]=-rounded_ratio(max.0*min.1-min.0*max.1,max.1*min.1);
 }
 result
}
// VC-020: appointment priority applies to discretionary feasible choices, not
// permission to violate hard constraints or replace existing sessions. Preserve
// complete-group coverage before priority; retain comparable quality within tiers.
// Count distinct physical offerings per instructor/course participation, not meetings.
// An existing target shares its baseline offering key; each cloned target has its own key.
#[derive(Clone,Deserialize)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct FixedMeeting{group:i64,day:i64,start_minute:i64,end_minute:i64}
struct Commitment{instructor:String,course:Course,required:usize,fixed:BTreeMap<i64,BTreeSet<Slot>>}
type GroupKey=(bool,String);
fn augment_fixed(i:usize,edges:&[Vec<usize>],seen:&mut [bool],assigned:&mut [Option<usize>])->bool{
 for &j in &edges[i]{
  if seen[j]{continue}seen[j]=true;
  let previous=assigned[j];
  if previous.is_none_or(|k|augment_fixed(k,edges,seen,assigned)){assigned[j]=Some(i);return true}
 }
 false
}
fn commitment_counts(n:&Node,targets:&[Target],base:&[Occupied],c:&Commitment)->(usize,usize){
 let mut groups=BTreeMap::<GroupKey,BTreeSet<Slot>>::new();
 for b in base.iter().filter(|b|b.instructor==c.instructor&&b.courses.contains(&c.course)){
  groups.entry((false,b.offering.clone())).or_default().insert(b.slot.clone());
 }
 for a in n.chosen.iter().filter(|a|a.instructor==c.instructor&&targets[a.target].parts[a.part].courses.contains(&c.course)){
  let t=&targets[a.target];
  let key=if t.new_group{(true,a.target.to_string())}else{(false,t.template.clone())};
  groups.entry(key).or_default().insert(a.slot.clone());
 }
 // Match fixed group ordinals to distinct physical groups; a group cannot
 // satisfy two fixed ordinals even if it happens to contain both sets of meetings.
 let edges=c.fixed.values().map(|slots|groups.values().enumerate().filter_map(|(i,g)|slots.is_subset(g).then_some(i)).collect::<Vec<_>>()).collect::<Vec<_>>();
 let mut assigned=vec![None;groups.len()];let mut matched=0;
 for i in 0..edges.len(){if augment_fixed(i,&edges,&mut vec![false;groups.len()],&mut assigned){matched+=1;}}
 (groups.len(),matched)
}
fn commitment_penalty(n:&Node,targets:&[Target],base:&[Occupied],commitments:&[Commitment])->(usize,usize){
 let mut excess=0;let mut deficit=0;
 for c in commitments{let (count,fixed)=commitment_counts(n,targets,base,c);excess+=count.saturating_sub(c.required);deficit+=c.required.saturating_sub(count)+c.fixed.len()-fixed;}
 (excess,deficit)
}
fn commitment_review(n:&Node,targets:&[Target],base:&[Occupied],commitments:&[Commitment])->Vec<Value>{
 commitments.iter().map(|c|{let (count,fixed)=commitment_counts(n,targets,base,c);
 json!({"instructor":c.instructor,"courseFile":c.course.0,"course":c.course.1,"requiredGroups":c.required,"assignedGroups":count,"remainingGroups":c.required.saturating_sub(count),"excessGroups":count.saturating_sub(c.required),"requiredFixedGroups":c.fixed.len(),"matchedFixedGroups":fixed,"satisfied":count==c.required&&fixed==c.fixed.len()})
 }).collect()
}
async fn load_commitments(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str)->laravel::Result<Vec<Commitment>>{
 let rows=tx.query("SELECT instructor,course_file,course,group_count,fixed_slots FROM scoped_teaching_commitments WHERE space=? AND term=? AND context=? AND group_count>0 ORDER BY instructor,course_file,course LIMIT 101").bind(space).bind(term).bind(context).select().await?;
 laravel::abort_unless(rows.len()<=100,422)?;
 let mut out=Vec::new();
 for row in rows{
  let required:i64=row.try_get("group_count")?;let slots:Vec<FixedMeeting>=serde_json::from_str(&row.try_get::<String>("fixed_slots")?)?;
  laravel::abort_unless((1..=100).contains(&required)&&slots.len()<=200,409)?;
  let mut fixed=BTreeMap::<i64,BTreeSet<Slot>>::new();
  for s in slots{let slot=Slot{day:s.day,start_minute:s.start_minute,end_minute:s.end_minute};laravel::abort_unless((1..=required).contains(&s.group)&&valid_slot(&slot)&&fixed.entry(s.group).or_default().insert(slot),409)?;}
  out.push(Commitment{instructor:row.try_get("instructor")?,course:(row.try_get("course_file")?,row.try_get("course")?),required:required as usize,fixed});
 }
 Ok(out)
}
// Current schedule review uses the same counting and fixed-slot matching as preview.
// It is read-only and covers all active sessions, not only the current UI page.
pub(super) async fn current_commitments(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str)->laravel::Result<Vec<Value>>{
 Ok(review_commitment_change(tx,space,term,context,None).await?["after"].as_array().expect("review array").clone())
}
// Simulate only the selected session in memory. All other active sessions, including
// locked ones, are unchanged. This runs inside the existing revision-pinned validator.
pub(super) async fn review_commitment_change(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,edit:Option<(&str,&SessionCreate)>)->laravel::Result<Value>{
 let commitments=load_commitments(tx,space,term,context).await?;
 if commitments.is_empty(){return Ok(json!({"before":[],"after":[],"worsens":false,"improves":false}))}
 let rows=tx.query("SELECT d.id,d.offering,d.instructor,d.room,d.day,d.start_minute,d.end_minute,c.component FROM scoped_draft_sessions d LEFT JOIN scoped_session_components c ON c.space=d.space AND c.term=d.term AND c.context=d.context AND c.session=d.id WHERE d.space=? AND d.term=? AND d.context=? AND d.cancelled=0 ORDER BY d.id LIMIT 1001").bind(space).bind(term).bind(context).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;
 let mut base=Vec::new();let mut changed=Vec::new();
 for row in rows{
  let instructor:String=row.try_get("instructor")?;
  let id:String=row.try_get("id")?;
  let selected=edit.is_some_and(|(target,_)|target==id);
  if !selected&&!commitments.iter().any(|c|c.instructor==instructor){continue}
  let offering:String=row.try_get("offering")?;
  let component:Option<String>=row.try_get("component")?;
  let courses=if let Some(component)=component{policy::links(tx,space,term,&offering,&component).await?}else{
   let links=tx.query("SELECT file,course FROM scoped_participations WHERE space=? AND term=? AND offering=? ORDER BY file,course").bind(space).bind(term).bind(&offering).select().await?;
   let mut values=Vec::new();for link in links{values.push((link.try_get::<String>("file")?,link.try_get::<String>("course")?));}values
  };
  if let Some((_,input))=edit.filter(|_|selected){
   changed.push(Occupied{offering:offering.clone(),instructor:input.instructor.clone(),room:input.room.clone(),slot:Slot{day:input.day,start_minute:input.start_minute,end_minute:input.end_minute},courses:courses.clone(),quality:Vec::new()});
  }else{
   changed.push(Occupied{offering:offering.clone(),instructor:instructor.clone(),room:row.try_get("room")?,slot:Slot{day:row.try_get("day")?,start_minute:row.try_get("start_minute")?,end_minute:row.try_get("end_minute")?},courses:courses.clone(),quality:Vec::new()});
  }
  base.push(Occupied{offering,instructor,room:row.try_get("room")?,slot:Slot{day:row.try_get("day")?,start_minute:row.try_get("start_minute")?,end_minute:row.try_get("end_minute")?},courses,quality:Vec::new()});
 }
 let before=commitment_review(&Node::default(),&[],&base,&commitments);
 let after=commitment_review(&Node::default(),&[],&changed,&commitments);
 let (worsens,improves)=commitment_delta(&before,&after);
 Ok(json!({"before":before,"after":after,"worsens":worsens,"improves":improves}))
}
pub(super) fn commitment_delta(before:&[Value],after:&[Value])->(bool,bool){
 let mut worsens=false;let mut improves=false;
 for (a,b) in before.iter().zip(after){
  for key in ["remainingGroups","excessGroups"]{
   let old=a[key].as_u64().expect("count");let new=b[key].as_u64().expect("count");worsens|=new>old;improves|=new<old;
  }
  let old=a["matchedFixedGroups"].as_u64().expect("count");let new=b["matchedFixedGroups"].as_u64().expect("count");worsens|=new<old;improves|=new>old;
 }
 (worsens,improves)
}
#[cfg(test)]
#[test]
fn commitment_repair_cannot_trade_one_broken_promise_for_another(){
 let row=|remaining,excess,fixed|json!({"remainingGroups":remaining,"excessGroups":excess,"matchedFixedGroups":fixed});
 assert_eq!(commitment_delta(&[row(1,0,0),row(0,0,1)],&[row(0,0,1),row(1,0,0)]),(true,true));
 assert_eq!(commitment_delta(&[row(1,0,0)],&[row(0,0,1)]),(false,true));
 assert_eq!(commitment_delta(&[row(0,0,1)],&[row(0,0,1)]),(false,false));
}
fn faculty_assignments(n:&Node,teachers:&BTreeMap<String,Teacher>)->usize{
 n.chosen.iter().filter(|c|teachers.get(&c.instructor).is_some_and(|t|t.faculty)).count()
}
// Count stable academic identities and physical groups independently. Shared components
// count each explicit participation; repeated sessions do not inflate either count.
fn choice_workload(n:&Node,targets:&[Target],base:&[Occupied],teacher:&str)->choices::Workload{
 let mut w=choices::Workload::new();
 for b in base.iter().filter(|b|b.instructor==teacher){w.entry((false,b.offering.clone())).or_default().extend(b.courses.iter().cloned());}
 for c in n.chosen.iter().filter(|c|c.instructor==teacher){
  let t=&targets[c.target];let key=if t.new_group{(true,c.target.to_string())}else{(false,t.template.clone())};
  w.entry(key).or_default().extend(t.parts[c.part].courses.iter().cloned());
 }
 w
}
#[cfg(test)]
fn choice_counts(n:&Node,targets:&[Target],base:&[Occupied],teacher:&str)->(usize,usize){choices::Limits::counts(&choice_workload(n,targets,base,teacher))}
fn choice_penalty(n:&Node,targets:&[Target],base:&[Occupied],limits:&BTreeMap<String,choices::Limits>)->(usize,usize,usize){
 limits.iter().fold((0,0,0),|(e,d,s),(id,l)|{let (ce,cd,cs)=l.evaluate(&choice_workload(n,targets,base,id));(e+ce,d+cd,s+cs)})
}
fn choice_review(n:&Node,targets:&[Target],base:&[Occupied],limits:&BTreeMap<String,choices::Limits>)->Vec<Value>{
 limits.iter().map(|(id,l)|l.review(id,&choice_workload(n,targets,base,id))).collect()
}
fn trim(nodes:&mut Vec<Node>,targets:&[Target],base:&[Occupied],teachers:&BTreeMap<String,Teacher>,quality:bool,pruned:&mut bool,commitments:&[Commitment],limits:&BTreeMap<String,choices::Limits>){
 nodes.sort_by_cached_key(|n|{let m=metrics(n,targets,base,quality);let (excess,deficit)=commitment_penalty(n,targets,base,commitments);let (ce,cd,cs)=choice_penalty(n,targets,base,limits);std::cmp::Reverse((-(excess as i64),-(ce as i64),-(deficit as i64),-(cd as i64),(seat_rank(n,targets),m[0],m[1],-n.chosen.iter().filter_map(|c|c.sizing.as_ref()).map(|s|s.room_capacity-s.seats).sum::<i64>()),faculty_assignments(n,teachers),-n.soft_conflicts,-(cs as i64),m[2],m[3],m[4]))});
 if nodes.len()>WIDTH{*pruned=true;nodes.truncate(WIDTH);}
}
// Expose scarce courses before repeated parallel groups when quality is known.
fn target_order(targets:&[Target],candidates:&[Vec<Vec<Candidate>>],quality:bool)->Vec<usize>{
 let mut order=(0..targets.len()).filter(|&i|!candidates[i].is_empty()&&!candidates[i].iter().any(Vec::is_empty)).collect::<Vec<_>>();
 if quality{
  let mut frequency=BTreeMap::<Course,usize>::new();
  for &i in &order{for c in &targets[i].courses{*frequency.entry(c.clone()).or_default()+=1;}}
  order.sort_by_key(|&i|{
   let lists=&candidates[i];
   (lists.iter().map(Vec::len).min().unwrap_or(0),targets[i].courses.iter().map(|c|frequency.get(c).copied().unwrap_or(0)).min().unwrap_or(0),lists.iter().map(Vec::len).sum::<usize>(),i)
  });
 }
 order
}
fn beam_with_choices(targets:&[Target],candidates:&[Vec<Vec<Candidate>>],teachers:&BTreeMap<String,Teacher>,base:&[Occupied],quality:bool,configured:Option<&policy::Policy>,facts:&[policy::Fact],commitments:&[Commitment],limits:&BTreeMap<String,choices::Limits>)->(Vec<Node>,bool,usize){
 let mut frontier=vec![Node::default()];let mut pruned=false;let mut expansions=0;
 let mut order=target_order(targets,candidates,quality);
 order.sort_by_key(|&i|!targets[i].courses.iter().any(|course|commitments.iter().any(|c|&c.course==course)));
 for index in order{
  let lists=&candidates[index];
  // Preserve skip alternatives, but admit only complete bundles from this target.
  let mut partial=frontier.clone();
  for list in lists{
   let mut next=Vec::new();
   for n in &partial{
    for c in list{
     if expansions>=MAX_EXPANSIONS{pruned=true;break}
     expansions+=1;
     if compatible(c,n,&teachers[&c.instructor],base,targets,configured,facts){
      let mut v=n.clone();let mut candidate=c.clone();
      if let Some(size)=&mut candidate.sizing{
       let target=&targets[index];
       if !fit_participants(&mut v,index,size,target){continue}
      }
      if let Some(p)=configured{
       // Count each soft pair exactly once, in application order, including existing sessions.
       let extra=n.chosen.iter().filter(|b|overlap(&c.slot,&b.slot)&&p.conflicts(&targets[c.target].parts[c.part].courses,&targets[b.target].parts[b.part].courses).1).count() as i64;
       if let Some(timing)=&mut candidate.policy_timing{
        let count=timing["softCohortConflicts"].as_i64().unwrap_or(0)+extra;
        timing["softCohortConflicts"]=json!(count);v.soft_conflicts+=count;
       }
      }
      v.chosen.push(candidate);
      if let Some(l)=limits.get(&c.instructor){if l.evaluate(&choice_workload(&v,targets,base,&c.instructor)).0>0{continue}}
      next.push(v);
     }
    }
   }
   trim(&mut next,targets,base,teachers,quality,&mut pruned,commitments,limits);
   partial=next;
   if partial.is_empty(){break}
  }
  frontier.extend(partial);trim(&mut frontier,targets,base,teachers,quality,&mut pruned,commitments,limits);
 }
 frontier.retain(|n|!n.chosen.is_empty()||!commitments.is_empty()||!limits.is_empty());frontier.truncate(3);
 (frontier,pruned,expansions)
}
#[cfg(test)]
fn beam(targets:&[Target],candidates:&[Vec<Vec<Candidate>>],teachers:&BTreeMap<String,Teacher>,base:&[Occupied],quality:bool,configured:Option<&policy::Policy>,facts:&[policy::Fact],commitments:&[Commitment])->(Vec<Node>,bool,usize){beam_with_choices(targets,candidates,teachers,base,quality,configured,facts,commitments,&BTreeMap::new())}
async fn direct_scores(tx:&mut db::Transaction<'_>,space:&str,term:&str,file:&str,instructor:&str)->laravel::Result<BTreeMap<String,i64>>{
 let evals=tx.query("SELECT course,scores FROM scoped_manual_evaluations WHERE space=? AND term=? AND file=? AND instructor=? AND policy='research-manual-100-v1' ORDER BY course LIMIT 1001").bind(space).bind(term).bind(file).bind(instructor).select().await?;
 laravel::abort_unless(evals.len()<=1000,422)?;
 let mut direct=BTreeMap::new();
 for e in evals{
  let scores:BTreeMap<String,Option<i64>>=serde_json::from_str(&e.try_get::<String>("scores")?)?;
  let v=crate::faculty_quality::manual_score(&scores);
  laravel::abort_unless(v.is_ok(),409)?;
  if let Some(v)=v.expect("valid score"){direct.insert(e.try_get::<String>("course")?,(v*1000.0).round() as i64);}
 }
 Ok(direct)
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct OptionsPage{plan:Plan,component:String,offset:usize}

pub(super) async fn options(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;
 let input:OptionsPage=request.parse()?;
 let p=&input.plan;
 laravel::abort_unless(p.targets.len()==1&&p.targets[0].new_groups==0&&input.offset<50_000&&input.offset%25==0,422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let mut search=load_mode(tx,&token,p,Some((&input.component,input.offset))).await?;
  Ok(search.diagnostics.pop().expect("manual page"))
 }).await?;
 Ok(reply(v))
}

async fn load(tx:&mut db::Transaction<'_>,token:&str,p:&Plan)->laravel::Result<Search>{
 load_mode(tx,token,p,None).await
}

async fn load_mode(tx:&mut db::Transaction<'_>,token:&str,p:&Plan,manual:Option<(&str,usize)>)->laravel::Result<Search>{
 let (_,_,rev)=access(tx,token,&p.space).await?;
 teaching::context_exists(tx,&p.space,&p.term,&p.context).await?;
 let tr=teaching::term_revision(tx,&p.term,true).await?;
 laravel::abort_unless(rev==p.expected_revision&&tr==p.expected_term_revision,409)?;
 let files=teaching::revisions(&p.files)?;
 let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 let mut context_files=BTreeSet::new();for row in rows{context_files.insert(row.try_get::<String>("file")?);}
 laravel::abort_unless(files.keys().eq(context_files.iter()),422)?;
 teaching::check_files(tx,&p.space,&p.term,&files).await?;
 let configured=policy::load(tx,&p.space,&p.term,&p.context).await?;
 let facts=if let Some(c)=&configured{
  let facts=policy::active(tx,&p.space,&p.term,&p.context,c).await?;
  laravel::abort_unless(policy::review_active(tx,&p.space,&p.term,c,&facts).await?.is_empty(),409)?;facts
 }else{Vec::new()};
 laravel::abort_unless((1..=12).contains(&p.targets.len())&&(1..=32).contains(&p.slots.len()),422)?;
 let slots=p.slots.iter().cloned().collect::<BTreeSet<_>>();
 laravel::abort_unless(slots.len()==p.slots.len()&&slots.iter().all(valid_slot),422)?;
 let fit_rooms=p.targets.iter().any(|t|t.fit_rooms);
 laravel::abort_unless(!fit_rooms||(p.targets.len()==1&&p.targets[0].auto_demand&&manual.is_none()&&configured.is_some()),422)?;
 let mut seen=BTreeSet::new();let mut targets=Vec::new();let mut remaining:BTreeMap<Course,Option<i64>>=BTreeMap::new();let mut headcount=BTreeSet::<Course>::new();
 for t in &p.targets{
  laravel::abort_unless(seen.insert(t.offering.clone())&&(0..=12).contains(&t.new_groups)&&(!t.auto_demand||(p.targets.len()==1&&t.new_groups>0)),422)?;
  let offering=offerings::value(tx,&p.space,&p.term,&t.offering).await?;
  let mut courses=Vec::new();let mut target_files=BTreeSet::new();
  let parts=offering["participants"].as_array().expect("participants");
  laravel::abort_unless(!parts.is_empty(),409)?;
  let capacity=offering["capacity"]["physicalCapacity"].as_i64();let cancelled=offering["state"]=="cancelled";
  let capacity_known=capacity.is_some_and(|c|c>0)&&offering["capacity"]["unknownAllocations"]==0;
  let mut demand_known=true;let mut excess=false;let mut seat_costs=BTreeMap::<Course,i64>::new();
  for x in parts{
   let f=x["file"].as_str().expect("file").to_owned();let c=x["course"].as_str().expect("course").to_owned();
   laravel::abort_unless(context_files.contains(&f),404)?;
   target_files.insert(f.clone());let k=(f,c);
   if !remaining.contains_key(&k){
    let d=tx.query("SELECT requested,demand_mode,requested_students FROM scoped_course_demand WHERE space=? AND term=? AND file=? AND course=?").bind(&p.space).bind(&p.term).bind(&k.0).bind(&k.1).select_one().await?;
    let (students,requested)=if let Some(row)=d{let students=row.try_get::<String>("demand_mode")?=="students";(students,row.try_get::<Option<i64>>(if students{"requested_students"}else{"requested"})?)}else{(false,None)};
    let row=tx.query("SELECT count(*) AS groups,coalesce(sum(p.seats),0) AS seats,coalesce(sum(CASE WHEN p.seats IS NULL THEN 1 ELSE 0 END),0) AS unknown FROM scoped_participations p JOIN scoped_offerings o ON o.space=p.space AND o.term=p.term AND o.id=p.offering AND o.cancelled=0 WHERE p.space=? AND p.term=? AND p.file=? AND p.course=?").bind(&p.space).bind(&p.term).bind(&k.0).bind(&k.1).select_one().await?.expect("aggregate");
    if students{
     headcount.insert(k.clone());let seats:i64=row.try_get("seats")?;let unknown:i64=row.try_get("unknown")?;
     remaining.insert(k.clone(),requested.filter(|_|unknown==0).map(|n|(n-seats).max(0)));
    }else{let count:i64=row.try_get("groups")?;remaining.insert(k.clone(),requested.map(|n|n-count));}
   }
   let left=remaining[&k];demand_known&=left.is_some();excess|=left.is_some_and(|n|n<0);
   if headcount.contains(&k){seat_costs.insert(k.clone(),x["seats"].as_i64().unwrap_or(0));}
   courses.push(k);
  }
  let has_session=tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND offering=? AND cancelled=0 LIMIT 1").bind(&p.space).bind(&p.term).bind(&t.offering).select_one().await?.is_some();
  let components=offering["components"].as_array().expect("components");
  if let Some((id,_))=manual{
   laravel::abort_unless(components.iter().any(|c|c["id"]==id),404)?;
  }
  let component_count=components.len() as i64;
  let unbound=offering["unboundDraftSessions"].as_i64().expect("unbound count");
  let mut parts=Vec::new();
  for c in components{
   if manual.is_some_and(|(id,_)|c["id"]!=id){continue}
   if t.new_groups==0&&c["activeDraftSessions"].as_i64().unwrap_or(0)>0{continue}
   let linked=c["participants"].as_array().expect("component participants").iter().map(|l|(l["file"].as_str().expect("file").to_owned(),l["course"].as_str().expect("course").to_owned())).collect::<Vec<_>>();
   laravel::abort_unless(!linked.is_empty()&&linked.iter().all(|l|courses.contains(l)),409)?;
   let signature=(c["theory100"].as_i64().expect("theory"),c["practical100"].as_i64().expect("practical"));
   let category=if let Some(policy)=&configured{policy.timing_category(tx,&p.space,&p.term,&linked,signature).await?}else{None};
   parts.push(ComponentTask{source:Some(c["id"].as_str().expect("component").to_owned()),courses:linked,signature:Some(signature),category});
  }
  if component_count==0{parts.push(ComponentTask{source:None,courses:courses.clone(),signature:None,category:None});}
  let clone_limits=courses.iter().map(|k|(k.clone(),remaining[k].unwrap_or(0))).collect::<BTreeMap<_,_>>();
  // Auto mode derives the count from the exact pinned demand and template shares.
  // The caller's count remains a bounded ceiling; no room or teacher is invented.
  if fit_rooms{
   laravel::abort_unless((1..=32).contains(&component_count)&&demand_known&&capacity_known&&courses.iter().all(|k|headcount.contains(k)&&seat_costs[k]>0&&parts.iter().any(|p|p.courses.contains(k))),422)?;
  }
  let requested_clones=if fit_rooms{
   t.new_groups.min(clone_limits.values().copied().min().unwrap_or(0)).min(32/component_count)
  }else if t.auto_demand{
   let needed=courses.iter().map(|k|{let cost=seat_costs.get(k).copied().unwrap_or(1);let left=clone_limits[k].max(0);if cost>0{left/cost+if left%cost>0{1}else{0}}else{0}}).min().unwrap_or(0);
   needed.min(t.new_groups).min((32/parts.len().max(1)) as i64)
  }else{t.new_groups};
  for ordinal in 0..requested_clones.max(1){
   laravel::abort_unless(targets.len()<12,422)?;
   let blocked=if cancelled{Some("offering-cancelled")}else if configured.is_some()&&component_count==0{Some("policy-requires-components")}else if t.new_groups==0&&component_count>0&&unbound>0{Some("unbound-existing-session")}else if !capacity_known{Some("capacity-unknown-or-zero")}else if !demand_known{Some("demand-unknown")}else if excess{Some("existing-demand-excess")}else if t.new_groups==0&&((component_count==0&&has_session)||parts.is_empty()){Some("already-scheduled")}else if t.new_groups>0&&courses.iter().any(|k|{let cost=seat_costs.get(k).copied().unwrap_or(1);cost<=0||clone_limits[k]<=ordinal.saturating_mul(if fit_rooms{1}else{cost})}){Some("no-remaining-demand")}else{None};
   targets.push(Target{template:t.offering.clone(),new_group:t.new_groups>0,capacity,courses:courses.clone(),files:target_files.clone(),clone_limits:clone_limits.clone(),seat_costs:seat_costs.clone(),blocked,coverage_pending:true,component_count,parts:parts.clone()});
  }
 }
 let rows=tx.query("SELECT r.id,r.capacity,c.class FROM scoped_context_rooms r LEFT JOIN scoped_room_classes c ON c.space=r.space AND c.term=r.term AND c.context=r.context AND c.room=r.id WHERE r.space=? AND r.term=? AND r.context=? ORDER BY r.id LIMIT 101").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 laravel::abort_unless(rows.len()<=100,422)?;
 let room_count=rows.len();
 let mut rooms=Vec::new();
 for row in rows{if let Some(cap)=row.try_get::<Option<i64>>("capacity")?{
  if fit_rooms{
   let Some(class)=row.try_get::<Option<String>>("class")? else{continue};
   rooms::check_class(&class,Some(cap))?;
  }
  rooms.push((row.try_get::<String>("id")?,cap));}}
 let rows=tx.query("SELECT r.instructor_file,r.instructor,r.eligible,r.availability,r.max_occupied_minutes,i.max100,i.appointment FROM scoped_teacher_rules r JOIN scoped_instructors i ON i.space=r.space AND i.term=r.term AND i.file=r.instructor_file AND i.id=r.instructor WHERE r.space=? AND r.term=? AND r.context=? ORDER BY r.instructor LIMIT 101").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 laravel::abort_unless(rows.len()<=100,422)?;
 let task_count=targets.iter().map(|t|t.parts.len()).sum::<usize>();
 laravel::abort_unless(task_count<=32&&task_count.saturating_mul(rows.len()).saturating_mul(rooms.len()).saturating_mul(slots.len())<=50_000,422)?;
 let rule_count=rows.len();
 let mut teachers=BTreeMap::<String,Teacher>::new();
 for row in rows{
  let Some(cap)=row.try_get::<Option<i64>>("max_occupied_minutes")? else{continue};
  let file:String=row.try_get("instructor_file")?;let id:String=row.try_get("instructor")?;
  let eligible:BTreeSet<Course>=serde_json::from_str(&row.try_get::<String>("eligible")?)?;
  let windows:Vec<(i64,i64,i64)>=serde_json::from_str(&row.try_get::<String>("availability")?)?;
  let appointment:String=row.try_get("appointment")?;
  let known_appointment=matches!(appointment.as_str(),"faculty"|"visiting"|"assistant");
  let direct=direct_scores(tx,&p.space,&p.term,&file,&id).await?;
  let overall=if direct.is_empty(){None}else{Some(direct.values().sum::<i64>()/direct.len() as i64)};
  teachers.insert(id.clone(),Teacher{file,id,faculty:appointment=="faculty",known_appointment,eligible,windows,cap,credit_cap:row.try_get("max100")?,direct,overall});
 }
 let rows=tx.query("SELECT d.offering,d.instructor_file,d.instructor,d.room,d.day,d.start_minute,d.end_minute,c.component FROM scoped_draft_sessions d LEFT JOIN scoped_session_components c ON c.space=d.space AND c.term=d.term AND c.context=d.context AND c.session=d.id WHERE d.space=? AND d.term=? AND d.context=? AND d.cancelled=0 ORDER BY d.id LIMIT 1001").bind(&p.space).bind(&p.term).bind(&p.context).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;
 let mut base=Vec::new();
 let mut base_scores=BTreeMap::<(String,String),BTreeMap<String,i64>>::new();
 for row in rows{
  let offering:String=row.try_get("offering")?;
  let instructor_file:String=row.try_get("instructor_file")?;
  let instructor:String=row.try_get("instructor")?;
  let component:Option<String>=row.try_get("component")?;
  let courses=if let Some(component)=component{
   policy::links(tx,&p.space,&p.term,&offering,&component).await?
  }else{
   let links=tx.query("SELECT file,course FROM scoped_participations WHERE space=? AND term=? AND offering=? ORDER BY file,course").bind(&p.space).bind(&p.term).bind(&offering).select().await?;
   let mut links_out=Vec::new();for link in links{links_out.push((link.try_get::<String>("file")?,link.try_get::<String>("course")?));}links_out
  };
  let key=(instructor_file.clone(),instructor.clone());
  let direct=if let Some(teacher)=teachers.get(&instructor){teacher.direct.clone()}else if let Some(scores)=base_scores.get(&key){scores.clone()}else{
   let scores=direct_scores(tx,&p.space,&p.term,&instructor_file,&instructor).await?;
   base_scores.insert(key.clone(),scores.clone());scores
  };
  let quality=courses.iter().map(|(file,course)|if file==&instructor_file{direct.get(course).copied()}else{None}).collect::<Vec<_>>();
  base.push(Occupied{offering,instructor,room:row.try_get("room")?,slot:Slot{day:row.try_get("day")?,start_minute:row.try_get("start_minute")?,end_minute:row.try_get("end_minute")?},courses,quality});
 }
 // Do not generate against an already conflicting base; instructor IDs are globally unique across eligible files.
 for (i,x) in base.iter().enumerate(){for y in base.iter().skip(i+1){
  let same_teacher=x.instructor==y.instructor;
  laravel::abort_unless(!overlap(&x.slot,&y.slot)||(!same_teacher&&x.room!=y.room&&x.offering!=y.offering),409)?;
 }}
 let limits=choices::load(tx,&p.space,&p.term,&p.context).await?;
 let mut candidates=Vec::new();let mut diagnostics=Vec::new();let mut quality_enabled=true;let mut quality_relevant=false;
 for b in &base{
  quality_relevant=true;
  quality_enabled&=!b.courses.is_empty()&&b.quality.len()==b.courses.len()&&b.quality.iter().all(Option::is_some);
 }
 for (i,t) in targets.iter().enumerate(){
  let mut lists=Vec::new();let mut part_diagnostics=Vec::new();
  for (part,task) in t.parts.iter().enumerate(){
   let mut list=Vec::new();
   let mut rejected=BTreeMap::<&str,usize>::new();
   if t.blocked.is_none(){
    for teacher in teachers.values(){
     if !teacher.known_appointment{*rejected.entry("appointment-unresolved").or_default()+=1;continue}
     if !task.courses.iter().all(|c|teacher.eligible.contains(c)){*rejected.entry("teacher-ineligible").or_default()+=1;continue}
     let mut quality=Vec::new();let mut estimated=Vec::new();
     for (f,c) in &task.courses{
      let measured=if f==&teacher.file{teacher.direct.get(c).copied()}else{None};
      let v=measured.or(teacher.overall);quality.push(v);estimated.push(measured.is_none()&&v.is_some());
     }
     if configured.as_ref().and_then(|p|p.threshold()).is_some_and(|min|quality.iter().zip(&estimated).any(|(q,e)|*e||q.is_none_or(|v|v<min))){*rejected.entry("direct-quality-unavailable-or-below-threshold").or_default()+=1;continue}
     for (room,cap) in &rooms{
      if !fit_rooms&&t.capacity.is_none_or(|c|c>*cap){*rejected.entry("room-capacity").or_default()+=1;continue}
      for slot in &slots{
       if !teaching::covers(&teacher.windows,slot.day,slot.start_minute,slot.end_minute){*rejected.entry("teacher-unavailable").or_default()+=1;continue}
       let timing=if let Some(p)=&configured{
        let Some(t)=p.template(slot.day,slot.start_minute,slot.end_minute,task.signature,task.category.as_deref())else{*rejected.entry("timing-policy-mismatch").or_default()+=1;continue};
        let soft=facts.iter().filter(|b|slot.day==b.day&&slot.start_minute<b.end&&b.start<slot.end_minute&&p.conflicts(&task.courses,&b.courses).1).count();
        Some(p.evidence(t,teacher.credit_cap.is_some(),soft))
       }else{None};
       let c=Candidate{sizing:fit_rooms.then_some(Sizing{shares:Vec::new(),room_capacity:*cap,seats:*cap}),target:i,part,instructor_file:teacher.file.clone(),instructor:teacher.id.clone(),room:room.clone(),slot:slot.clone(),quality:quality.clone(),estimated:estimated.clone(),policy_timing:timing};
       if compatible(&c,&Node::default(),teacher,&base,&targets,configured.as_ref(),&facts){
        if let Some(l)=limits.get(&c.instructor){let probe=Node{chosen:vec![c.clone()],soft_conflicts:0};if l.evaluate(&choice_workload(&probe,&targets,&base,&c.instructor)).0>0{*rejected.entry("teaching-choice-upper-bound").or_default()+=1;continue}}
        quality_relevant=true;quality_enabled&=c.quality.iter().zip(&c.estimated).all(|(q,e)|q.is_some()&&!*e);list.push(c);}else{*rejected.entry("base-conflict-or-workload").or_default()+=1;}
      }
     }
    }
   }
   part_diagnostics.push(json!({"sourceComponent":task.source,"candidates":list.len(),"rejectedAtStage":rejected}));
   lists.push(list);
  }
  let candidate_count=lists.iter().map(Vec::len).sum::<usize>();
  let no_candidate=lists.is_empty()||lists.iter().any(Vec::is_empty);
  diagnostics.push(json!({"target":i,"template":t.template,"newGroup":t.new_group,"candidates":candidate_count,"reason":t.blocked.or(if no_candidate{Some("no-feasible-candidate")}else{None}),"headcountBudgets":t.seat_costs.iter().map(|(course,cost)|json!({"file":course.0,"course":course.1,"remainingStudents":remaining[course],"seatsPerClone":if fit_rooms{None}else{Some(cost)}})).collect::<Vec<_>>(),"requiredDraftSessions":t.parts.len(),"components":part_diagnostics,"coveragePending":t.coverage_pending,"componentCount":t.component_count,"componentPlanStatus":if t.component_count==0{"missing"}else{"pending"},"institutionApproved":false,"officialWorkloadChecked":false}));
  candidates.push(lists);
 }
 if let Some((component,offset))=manual{
  // Use only the selected component. Do not rank, reserve or expose assessment data.
  let list=candidates[0].first().map(Vec::as_slice).unwrap_or_default();
  laravel::abort_unless(offset==0||offset<list.len(),422)?;
  let mut items=Vec::new();
  for c in list.iter().skip(offset).take(25){
   let row=tx.query("SELECT name FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?")
    .bind(&p.space).bind(&p.term).bind(&c.instructor_file).bind(&c.instructor).select_one().await?;
   laravel::abort_unless(row.is_some(),409)?;
   let name:String=row.expect("known instructor").try_get("name")?;
   items.push(json!({"instructorFile":c.instructor_file,"instructor":c.instructor,"name":name,
    "room":c.room,"slot":c.slot,"softCohortConflicts":c.policy_timing.as_ref().map(|t|&t["softCohortConflicts"])}));
  }
  let demand=remaining.iter().map(|((file,course),left)|json!({"file":file,"course":course,
   "mode":if headcount.contains(&(file.clone(),course.clone())){"students"}else{"groups"},"remaining":left.map(|n|n.max(0)),"excess":left.map(|n|(-n).max(0))})).collect::<Vec<_>>();
  let next=(offset+items.len()<list.len()).then_some(offset+items.len());
  let result=json!({"revision":rev,"termRevision":tr,"component":component,"items":items,
   "nextOffset":next,"total":list.len(),"demand":demand,"diagnostic":diagnostics[0],
   "unknownRoomCapacity":room_count-rooms.len(),"unknownTimeLimit":rule_count-teachers.len(),
   "resourceBooking":false,"publicationAllowed":false});
  return Ok(Search{targets,base,proposals:Vec::new(),quality_enabled:false,pruned:false,
   expansions:0,diagnostics:vec![result],commitment_review:Vec::new(),choice_review:Vec::new()});
 }
 quality_enabled&=quality_relevant;
 let commitments=load_commitments(tx,&p.space,&p.term,&p.context).await?;
 let (mut proposals,pruned,expansions)=beam_with_choices(&targets,&candidates,&teachers,&base,quality_enabled,configured.as_ref(),&facts,&commitments,&limits);
 let empty=Node::default();
 let review=commitment_review(proposals.first().unwrap_or(&empty),&targets,&base,&commitments);
 // An unsatisfied commitment never becomes an applicable automatic proposal.
 // Bounded search failure is not proof of mathematical infeasibility.
 let choice_review=choice_review(proposals.first().unwrap_or(&empty),&targets,&base,&limits);
 proposals.retain(|n|!n.chosen.is_empty()&&commitment_penalty(n,&targets,&base,&commitments)==(0,0)&&{let (e,d,_)=choice_penalty(n,&targets,&base,&limits);e==0&&d==0});
 Ok(Search{targets,base,proposals,quality_enabled,pruned,expansions,diagnostics,commitment_review:review,choice_review})
}
fn proposal_value(p:&Plan,s:&Search,n:&Node)->laravel::Result<Value>{
 let assigned=n.chosen.iter().map(|c|json!({"template":s.targets[c.target].template,"newGroup":s.targets[c.target].new_group,"sourceComponent":s.targets[c.target].parts[c.part].source,"coveragePending":s.targets[c.target].coverage_pending,"componentCount":s.targets[c.target].component_count,"componentPlanStatus":if s.targets[c.target].component_count==0{"missing"}else{"pending"},"institutionApproved":false,"assignment":c})).collect::<Vec<_>>();
 let rank=metrics(n,&s.targets,&s.base,s.quality_enabled);
 let quality_metrics=if s.quality_enabled{json!({"enabled":true,"basis":"direct-measured-course-scores","minimumCourseMean":rank[2] as f64/1000.0,"overallMean":rank[3] as f64/1000.0,"crossCourseSpread":(-rank[4]) as f64/1000.0})}else{json!({"enabled":false,"basis":null,"minimumCourseMean":null,"overallMean":null,"crossCourseSpread":null,"withinCourseSpread":null})};
 let mut value=json!({"space":p.space,"term":p.term,"context":p.context,"revision":p.expected_revision,"termRevision":p.expected_term_revision,"assignments":assigned,"rank":rank,"studentCoverage":seat_rank(n,&s.targets).0,"studentSurplusSeats":-seat_rank(n,&s.targets).1,"qualityMetrics":quality_metrics,"softCohortConflicts":n.soft_conflicts,"qualityRankingEnabled":s.quality_enabled,"unassignedTargets":s.targets.len()-n.chosen.iter().map(|c|c.target).collect::<BTreeSet<_>>().len(),"publicationAllowed":false,"officialWorkloadChecked":false});
 if p.targets[0].fit_rooms{
  let t=&s.targets[0];
  value["unservedStudents"]=json!(t.clone_limits.values().sum::<i64>()-seat_rank(n,&s.targets).0);
 }
 let id=digest(&serde_json::to_string(&value)?);value["proposal"]=json!(id);Ok(value)
}
pub(super) async fn preview(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let p:Plan=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let s=load(tx,&token,&p).await?;
  let proposals=s.proposals.iter().map(|n|proposal_value(&p,&s,n)).collect::<laravel::Result<Vec<_>>>()?;
  let best=s.proposals.first();
  let outcomes=s.diagnostics.iter().enumerate().map(|(i,d)|{
   let assigned=best.is_some_and(|n|n.chosen.iter().any(|c|c.target==i));
   let reason=if assigned{"scheduled-in-best-proposal"}else if d["reason"].is_string(){d["reason"].as_str().expect("reason")}else if best.is_some_and(|n|!clone_budget_available(i,n,&s.targets)){"demand-reserved-by-best-proposal"}else if s.pruned{"not-selected-bounded-search"}else{"not-selected-joint-constraints"};
   json!({"target":i,"assigned":assigned,"reason":reason})
  }).collect::<Vec<_>>();
  Ok(json!({"teachingChoices":s.choice_review,"teachingChoicesSatisfied":s.choice_review.iter().all(|c|c["satisfied"]==true),"commitments":s.commitment_review,"commitmentsSatisfied":s.commitment_review.iter().all(|c|c["satisfied"]==true),"commitmentSearchStatus":if s.commitment_review.iter().all(|c|c["satisfied"]==true){"satisfied"}else if s.pruned{"not-satisfied-bounded-search"}else{"not-satisfied-in-selected-targets"},"bestProposalOutcomes":outcomes,"diagnosticCountsAreStageLocal":true,"revision":p.expected_revision,"proposals":proposals,"targets":s.diagnostics,"qualityRankingEnabled":s.quality_enabled,"searchPruned":s.pruned,"expansions":s.expansions,"publicationAllowed":false,"syntheticOnly":true}))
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
  let mut groups=BTreeMap::<usize,(String,BTreeMap<String,String>)>::new();
  for c in &n.chosen{
   let t=&s.targets[c.target];
   if !groups.contains_key(&c.target){
   let mut id=t.template.clone();let mut component_map=BTreeMap::new();
   if t.new_group{
    let files=t.files.iter().map(|f|(f.clone(),current[f])).collect::<BTreeMap<_,_>>();
    let (before,after)=teaching::check_files(tx,&p.space,&p.term,&files).await?;
    id=accounts::random();
    tx.query("INSERT INTO scoped_offerings(space,term,id,capacity) VALUES(?,?,?,?)").bind(&p.space).bind(&p.term).bind(&id).bind(c.sizing.as_ref().map(|x|x.seats).or(t.capacity)).insert().await?;
    if let Some(size)=c.sizing.as_ref().filter(|s|!s.shares.is_empty()){
     laravel::abort_unless(size.shares.len()==t.courses.len()&&size.shares.iter().map(|x|x.seats).sum::<i64>()==size.seats,409)?;
     for share in &size.shares{
      tx.query("INSERT INTO scoped_participations(space,term,offering,file,course,kind,seats,coverage,approval_ref,approver,program_label,cohort_label) SELECT space,term,?,file,course,kind,?,'pending',NULL,NULL,program_label,cohort_label FROM scoped_participations WHERE space=? AND term=? AND offering=? AND file=? AND course=?")
       .bind(&id).bind(share.seats).bind(&p.space).bind(&p.term).bind(&t.template).bind(&share.file).bind(&share.course).insert().await?;
     }
    }else{
    tx.query("INSERT INTO scoped_participations(space,term,offering,file,course,kind,seats,coverage,approval_ref,approver,program_label,cohort_label) SELECT space,term,?,file,course,kind,coalesce(?,seats),'pending',NULL,NULL,program_label,cohort_label FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(&id).bind(c.sizing.as_ref().map(|x|x.seats)).bind(&p.space).bind(&p.term).bind(&t.template).insert().await?;
    }
    let source_components=tx.query("SELECT id,theory100,practical100 FROM scoped_offering_components WHERE space=? AND term=? AND offering=? ORDER BY id").bind(&p.space).bind(&p.term).bind(&t.template).select().await?;
    for component in source_components{
     let source_id:String=component.try_get("id")?;let component_id=accounts::random();component_map.insert(source_id.clone(),component_id.clone());
     tx.query("INSERT INTO scoped_offering_components(space,term,offering,id,theory100,practical100,evidence_ref) VALUES(?,?,?,?,?,?,NULL)").bind(&p.space).bind(&p.term).bind(&id).bind(&component_id).bind(component.try_get::<i64>("theory100")?).bind(component.try_get::<i64>("practical100")?).insert().await?;
     let links=tx.query("SELECT file,course FROM scoped_component_participations WHERE space=? AND term=? AND offering=? AND component=? ORDER BY file,course").bind(&p.space).bind(&p.term).bind(&t.template).bind(&source_id).select().await?;
     for link in links{
      tx.query("INSERT INTO scoped_component_participations VALUES(?,?,?,?,?,?)").bind(&p.space).bind(&p.term).bind(&id).bind(&component_id).bind(link.try_get::<String>("file")?).bind(link.try_get::<String>("course")?).insert().await?;
     }
    }
    let next=bump(tx,&p.space,rev,rev).await?;teaching::bump_files(tx,&p.space,&p.term,&files).await?;
    let offering=offerings::value(tx,&p.space,&p.term,&id).await?;
    event(tx,Some(&p.space),Some(&p.term),next,&actor,&role,"cloneDraftOffering",&id,json!({"files":before,"offering":null}),json!({"files":after,"offering":offering,"template":t.template,"proposal":input.proposal})).await?;
    for f in files.keys(){*current.get_mut(f).expect("file")+=1;}rev=next;created.push(id.clone());
   }
   groups.insert(c.target,(id,component_map));
   }
   let (id,component_map)=&groups[&c.target];
   let mut needed=t.files.clone();needed.insert(c.instructor_file.clone());
   let source=t.parts[c.part].source.as_ref();
   let component=source.map(|source|if t.new_group{component_map.get(source).cloned()}else{Some(source.clone())}).flatten();
   laravel::abort_unless(t.component_count==0||component.is_some(),409)?;
   let request=SessionCreate{space:p.space.clone(),term:p.term.clone(),context:p.context.clone(),expected_revision:rev,expected_term_revision:p.expected_term_revision,files:needed.iter().map(|f|FileRevision{file:f.clone(),expected_file_revision:current[f]}).collect(),offering:id.clone(),component,instructor_file:c.instructor_file.clone(),instructor:c.instructor.clone(),room:c.room.clone(),day:c.slot.day,start_minute:c.slot.start_minute,end_minute:c.slot.end_minute};
   let result=teaching::insert_session(tx,&token,&request).await?;
   rev=result["revision"].as_i64().expect("revision");
   for f in needed{*current.get_mut(&f).expect("file")+=1;}
   sessions.push(result["session"].clone());
  }
  Ok(json!({"revision":rev,"termRevision":p.expected_term_revision,"createdOfferings":created,"sessions":sessions,"files":current,"proposal":input.proposal,"publicationAllowed":false,"resourceBooking":false}))
 }).await?;Ok(reply(v))
}

#[cfg(test)]
#[tokio::test]
async fn scoped_preview_balances_two_courses_and_applies_all_or_nothing()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
 app.command("migrate").await.assert_successful();let db=connection(&app).await?;
 let secret=accounts::seed(&db,"root-id","root","root").await?;
 let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let term=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic"}));term.assert_ok();let term=term.json()["id"].as_str().unwrap().to_owned();
 let invite=|space:&str,rev:i64,role:&str|json!({"space":space,"expectedRevision":rev,"role":role,"name":"Synthetic"});
 let m=post!(&root,"/scoped/v1/invite",invite(&a,1,"manager"));m.assert_ok();let m=m.json();
 let manager=auth::fixture_accept_login(&app,&m).await;
 let rep=post!(&manager,"/scoped/v1/invite",invite(&a,2,"representative"));rep.assert_ok();let rep=rep.json();
 let rep_token=auth::fixture_accept_login(&app,&rep).await;
 let other=post!(&root,"/scoped/v1/invite",invite(&b,1,"manager"));other.assert_ok();let other=other.json();
 let other_token=auth::fixture_accept_login(&app,&other).await;
 let file=post!(&manager,"/scoped/v1/file/create",json!({"space":a,"term":term,"expectedRevision":3,"expectedTermRevision":1,"name":"File"}));file.assert_ok();let file=file.json()["file"]["id"].as_str().unwrap().to_owned();
 let mut rev=4;let mut fr=1;
 let stamp=|r:i64,f:i64|json!({"space":a,"term":term,"file":file,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":f});
 let mut courses=Vec::new();
 for n in 0..2{
  let res=post!(&manager,"/scoped/v1/catalog/course/create",json!({"stamp":stamp(rev,fr),"code":format!("00{n}"),"name":"Synthetic course","theory100":100,"practical100":0}));res.assert_ok();rev+=1;fr+=1;
  courses.push(res.json()["course"]["id"].as_str().unwrap().to_owned());
 }
 let mut teachers=Vec::new();
 for _ in 0..2{
  let res=post!(&manager,"/scoped/v1/catalog/instructor/create",json!({"stamp":stamp(rev,fr),"name":"Synthetic","appointment":"faculty","department":null,"external":false,"max100":null}));res.assert_ok();rev+=1;fr+=1;
  teachers.push(res.json()["instructor"]["id"].as_str().unwrap().to_owned());
 }
 let mut templates=Vec::new();
 for course in &courses{
  post!(&manager,"/scoped/v1/demand/save",json!({"stamp":stamp(rev,fr),"course":course,"expectedDemandRevision":0,"requested":3})).assert_ok();rev+=1;fr+=1;
  let res=post!(&manager,"/scoped/v1/offering/create",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"capacity":30,"participants":[{"file":file,"course":course,"expectedFileRevision":fr,"kind":"main","seats":30,"coverage":"common","approvalRef":"Synthetic template","approver":"Synthetic reviewer","programLabel":"Program","cohortLabel":"Cohort"}]}));res.assert_ok();rev+=1;fr+=1;
  let template=res.json()["offering"]["id"].as_str().unwrap().to_owned();
  templates.push(template.clone());
  let component=post!(&manager,"/scoped/v1/offering/components",json!({"space":a,"term":term,"offering":template,"expectedRevision":rev,"expectedTermRevision":1,"expectedOfferingRevision":1,"files":[{"file":file,"expectedFileRevision":fr}],"components":[{"theory100":100,"practical100":0,"participants":[{"file":file,"course":course}],"evidenceRef":"synthetic-template-component"}]}));
  component.assert_ok();assert_eq!(component.json()["offering"]["componentCoverageStatus"],"pending");rev+=1;fr+=1;
 }
 let ratings=|score:i64|(1..=6).map(|i|json!({"criterion":format!("K{i:02}"),"score":score})).collect::<Vec<_>>();
 for (i,c,score) in [(0,0,100),(0,1,100),(1,0,40),(1,1,40)]{
  post!(&manager,"/scoped/v1/evaluation/save",json!({"stamp":stamp(rev,fr),"instructor":teachers[i],"course":courses[c],"expectedEvaluationRevision":0,"scores":ratings(score)})).assert_ok();rev+=1;fr+=1;
 }
 let files=|f:i64|json!([{"file":file,"expectedFileRevision":f}]);
 let context=post!(&manager,"/scoped/v1/teaching/context/create",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Context","files":files(fr),"rooms":[{"name":"Room","capacity":30}]}));context.assert_ok();rev+=1;fr+=1;
 let context=context.json()["context"]["id"].as_str().unwrap().to_owned();
 let eligible=courses.iter().map(|c|json!({"file":file,"course":c})).collect::<Vec<_>>();
 for teacher in &teachers{
  post!(&manager,"/scoped/v1/teaching/rules/create",json!({"space":a,"term":term,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"files":files(fr),"instructorFile":file,"instructor":teacher,"eligible":eligible,"availability":[{"day":0,"startMinute":480,"endMinute":720}],"maxOccupiedMinutes":120})).assert_ok();rev+=1;fr+=1;
 }
 let slots=(0..4).map(|i|json!({"day":0,"startMinute":480+i*60,"endMinute":540+i*60})).collect::<Vec<_>>();
 let plan=json!({"space":a,"term":term,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"files":files(fr),"targets":[{"offering":templates[0],"newGroups":2},{"offering":templates[1],"newGroups":2}],"slots":slots});
 post!(&other_token,"/scoped/v1/plan/preview",plan.clone()).assert_status(404);
 let mut invalid=plan.clone();invalid["slots"][0]["endMinute"]=json!(480);post!(&manager,"/scoped/v1/plan/preview",invalid).assert_status(422);
 let mut excessive=plan.clone();excessive["targets"][0]["newGroups"]=json!(3);
 let result=post!(&manager,"/scoped/v1/plan/preview",excessive);result.assert_ok();assert_eq!(result.json()["targets"][2]["reason"],"no-remaining-demand");
 let result=post!(&rep_token,"/scoped/v1/plan/preview",plan.clone());result.assert_ok();let result=result.json();
 assert_eq!(result["qualityRankingEnabled"],true);
 let proposals=result["proposals"].as_array().unwrap();assert_eq!(proposals.len(),3);
 let chosen=proposals[0].clone();
 assert_eq!(chosen["rank"][0],4);assert_eq!(chosen["rank"][2],70000);assert_eq!(chosen["rank"][3],70000);
 let assignments=chosen["assignments"].as_array().unwrap();
 assert!(assignments.iter().all(|a|a["coveragePending"]==true));
 assert!(assignments.iter().all(|a|a["componentCount"]==1&&a["componentPlanStatus"]=="pending"&&a["institutionApproved"]==false));
 assert!(assignments.iter().all(|a|a["assignment"]["estimated"][0]==false));
 let again=post!(&manager,"/scoped/v1/plan/preview",plan.clone());again.assert_ok();assert_eq!(again.json(),result);
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(2));
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(0));
 let body=json!({"plan":plan,"proposal":chosen["proposal"]});
 post!(&other_token,"/scoped/v1/plan/apply",body.clone()).assert_status(404);
 let mut forged=body.clone();forged["proposal"]=json!("not-returned");post!(&manager,"/scoped/v1/plan/apply",forged).assert_status(409);
 db.query("CREATE TRIGGER reject_second_generated_session BEFORE INSERT ON scope_events WHEN NEW.operation='createDraftSession' AND (SELECT count(*) FROM scoped_draft_sessions)=2 BEGIN SELECT RAISE(ABORT,'synthetic second-session audit failure'); END").statement().await?;
 post!(&rep_token,"/scoped/v1/plan/apply",body.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_second_generated_session").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(2));
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(0));
 assert_eq!(db.query("SELECT count(*) FROM scoped_session_components").scalar::<i64>().await?,Some(0));
 assert_eq!(db.query("SELECT revision FROM scope_spaces WHERE id=?").bind(&a).scalar::<i64>().await?,Some(rev));
 let accepted=post!(&rep_token,"/scoped/v1/plan/apply",body.clone());accepted.assert_ok();let accepted=accepted.json();
 assert_eq!(accepted["revision"],rev+8);assert_eq!(accepted["createdOfferings"].as_array().unwrap().len(),4);assert_eq!(accepted["sessions"].as_array().unwrap().len(),4);
 assert!(accepted["sessions"].as_array().unwrap().iter().all(|s|s["component"].is_string()));
 assert_eq!(db.query("SELECT count(*) FROM scoped_session_components").scalar::<i64>().await?,Some(4));
 post!(&manager,"/scoped/v1/plan/apply",body).assert_status(409);
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(6));
 assert_eq!(db.query("SELECT count(*) FROM scoped_offering_components").scalar::<i64>().await?,Some(6));
 assert_eq!(db.query("SELECT count(*) FROM scoped_component_participations").scalar::<i64>().await?,Some(6));
 assert_eq!(db.query("SELECT count(*) FROM scoped_participations WHERE coverage='pending' AND approval_ref IS NULL").scalar::<i64>().await?,Some(4));
 assert_eq!(db.query("SELECT count(*) FROM scope_events WHERE actor=? AND operation='createDraftSession'").bind(rep["membership"]["actor"].as_str().unwrap()).scalar::<i64>().await?,Some(4));
 let page=json!({"stamp":stamp(rev+8,fr+8),"limit":10});
 let progress=post!(&manager,"/scoped/v1/demand/page",page.clone());progress.assert_ok();
 for item in progress.json()["items"].as_array().unwrap(){assert_eq!(item["draftGroups"],3);assert_eq!(item["groupsWithDraftSession"],2);assert_eq!(item["groupsWithAllComponentsScheduled"],2);assert_eq!(item["remainingDraftGroups"],0);assert!(item["fulfilledGroups"].is_null());}
 // Complete the same manager workflow: lock, refuse destructive cancellation, unlock,
 // cancel and replan an existing group, then release demand and generate a replacement.
 let mut now=rev+8;let mut file_rev=fr+8;
 let sid=accepted["sessions"][0]["id"].as_str().unwrap().to_owned();
 let oid=accepted["sessions"][0]["offering"].as_str().unwrap().to_owned();
 let change=|id:&str,r:i64,f:i64,sr:i64,op:&str|json!({"space":a,"term":term,"context":context,"id":id,"expectedRevision":r,"expectedTermRevision":1,"expectedSessionRevision":sr,"files":files(f),"operation":op});
 let cancel=|r:i64,f:i64|json!({"space":a,"term":term,"id":oid,"expectedRevision":r,"expectedTermRevision":1,"expectedOfferingRevision":1,"files":files(f)});
 post!(&other_token,"/scoped/v1/teaching/session/change",change(&sid,now,file_rev,1,"lock")).assert_status(404);
 post!(&manager,"/scoped/v1/offering/cancel",cancel(now,file_rev)).assert_status(409);
 post!(&rep_token,"/scoped/v1/teaching/session/change",change(&sid,now,file_rev,1,"lock")).assert_ok().assert_json(json!({"session":{"id":sid,"locked":true,"revision":2}}));now+=1;file_rev+=1;
 post!(&manager,"/scoped/v1/teaching/session/change",change(&sid,now,file_rev,2,"cancel")).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/session/change",change(&sid,now,file_rev,1,"unlock")).assert_status(409);
 post!(&manager,"/scoped/v1/teaching/session/change",change(&sid,now,file_rev,2,"unlock")).assert_ok();now+=1;file_rev+=1;
 db.query("CREATE TRIGGER reject_cancel_event BEFORE INSERT ON scope_events WHEN NEW.operation='cancelDraftSession' BEGIN SELECT RAISE(ABORT,'synthetic cancellation audit failure'); END").statement().await?;
 post!(&manager,"/scoped/v1/teaching/session/change",change(&sid,now,file_rev,3,"cancel")).assert_status(500);
 db.query("DROP TRIGGER reject_cancel_event").statement().await?;
 assert_eq!(db.query("SELECT cancelled FROM scoped_draft_sessions WHERE id=?").bind(&sid).scalar::<i64>().await?,Some(0));
 post!(&manager,"/scoped/v1/teaching/session/change",change(&sid,now,file_rev,3,"cancel")).assert_ok().assert_json(json!({"session":{"state":"cancelled","revision":4,"locked":false}}));now+=1;file_rev+=1;
 let progress=post!(&manager,"/scoped/v1/demand/page",json!({"stamp":stamp(now,file_rev),"limit":10}));progress.assert_ok();
 let items=progress.json()["items"].as_array().unwrap().clone();
 assert_eq!(items.iter().map(|x|x["draftGroups"].as_i64().unwrap()).sum::<i64>(),6);
 assert_eq!(items.iter().map(|x|x["groupsWithDraftSession"].as_i64().unwrap()).sum::<i64>(),3);
 let sessions_page=post!(&manager,"/scoped/v1/teaching/sessions",json!({"space":a,"term":term,"context":context,"expectedRevision":now,"expectedTermRevision":1,"limit":10}));sessions_page.assert_ok().assert_json(json!({"totalPhysicalOccupiedMinutes":180}));
 assert_eq!(sessions_page.json()["items"].as_array().unwrap().iter().filter(|x|x["state"]=="cancelled").count(),1);
 let replan=|r:i64,f:i64,id:&str,new_groups:i64|json!({"space":a,"term":term,"context":context,"expectedRevision":r,"expectedTermRevision":1,"files":files(f),"targets":[{"offering":id,"newGroups":new_groups}],"slots":slots});
 let request=replan(now,file_rev,&oid,0);
 let proposed=post!(&manager,"/scoped/v1/plan/preview",request.clone());proposed.assert_ok();
 let digest=proposed.json()["proposals"][0]["proposal"].clone();assert!(!digest.is_null());
 let replanned=post!(&manager,"/scoped/v1/plan/apply",json!({"plan":request,"proposal":digest}));replanned.assert_ok();
 let replanned=replanned.json();assert_eq!(replanned["createdOfferings"],json!([]));assert_eq!(replanned["sessions"][0]["offering"],oid);
 let sid2=replanned["sessions"][0]["id"].as_str().unwrap().to_owned();now+=1;file_rev+=1;
 post!(&manager,"/scoped/v1/teaching/session/change",change(&sid2,now,file_rev,1,"cancel")).assert_ok();now+=1;file_rev+=1;
 post!(&manager,"/scoped/v1/offering/cancel",cancel(now,file_rev)).assert_ok().assert_json(json!({"offering":{"state":"cancelled","revision":2}}));now+=1;file_rev+=1;
 let progress=post!(&manager,"/scoped/v1/demand/page",json!({"stamp":stamp(now,file_rev),"limit":10}));progress.assert_ok();
 let items=progress.json()["items"].as_array().unwrap().clone();
 assert_eq!(items.iter().map(|x|x["remainingDraftGroups"].as_i64().unwrap()).sum::<i64>(),1);
 let blocked=post!(&manager,"/scoped/v1/plan/preview",replan(now,file_rev,&oid,1));blocked.assert_ok().assert_json(json!({"targets":[{"reason":"offering-cancelled"}],"proposals":[]}));
 let template=assignments[0]["template"].as_str().unwrap();
 let request=replan(now,file_rev,template,1);
 let proposed=post!(&manager,"/scoped/v1/plan/preview",request.clone());proposed.assert_ok();
 let digest=proposed.json()["proposals"][0]["proposal"].clone();assert!(!digest.is_null());
 post!(&rep_token,"/scoped/v1/plan/apply",json!({"plan":request,"proposal":digest})).assert_ok();now+=2;file_rev+=2;
 let page=json!({"stamp":stamp(now,file_rev),"limit":10});
 let progress=post!(&manager,"/scoped/v1/demand/page",page.clone());progress.assert_ok();
 for item in progress.json()["items"].as_array().unwrap(){assert_eq!(item["draftGroups"],3);assert_eq!(item["groupsWithDraftSession"],2);assert_eq!(item["remainingDraftGroups"],0);}
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(7));
 assert_eq!(db.query("SELECT count(*) FROM scoped_offering_components").scalar::<i64>().await?,Some(7));
 assert_eq!(db.query("SELECT count(*) FROM scoped_component_participations").scalar::<i64>().await?,Some(7));
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings WHERE cancelled=0").scalar::<i64>().await?,Some(6));
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE cancelled=1").scalar::<i64>().await?,Some(2));
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();
 let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
 let manager=auth::fixture_login(&reopened,&m).await;
 browser(&reopened,"/scoped/v1/demand/page").cookie(SESSION_COOKIE,&manager).json(page).await.assert_ok();
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(6));
 assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions WHERE cancelled=0").scalar::<i64>().await?,Some(4));
 db.close().await;Ok(())
}


#[cfg(test)]
#[test]
fn manual_quality_score_uses_immutable_weighted_contract(){
 let high:BTreeMap<String,Option<i64>>=[("K01",100),("K02",80),("K03",60),("K04",40),("K05",20),("K06",0)].into_iter().map(|(k,v)|(k.to_owned(),Some(v))).collect();
 let low:BTreeMap<String,Option<i64>>=[("K01",0),("K02",20),("K03",40),("K04",60),("K05",80),("K06",100)].into_iter().map(|(k,v)|(k.to_owned(),Some(v))).collect();
 assert_eq!(crate::faculty_quality::manual_score(&high).unwrap(),Some(66.0));
 assert_eq!(crate::faculty_quality::manual_score(&low).unwrap(),Some(34.0));
}

#[cfg(test)]
#[test]
fn quality_metrics_match_section_weighted_node_reference(){
 let a:Course=("file-a".to_owned(),"course-a".to_owned());
 let b:Course=("file-b".to_owned(),"course-b".to_owned());
 let slot=Slot{day:0,start_minute:480,end_minute:530};
 let base=vec![
  Occupied{offering:"O1".to_owned(),instructor:"I1".to_owned(),room:"R1".to_owned(),slot:slot.clone(),courses:vec![a.clone()],quality:vec![Some(100_000)]},
  Occupied{offering:"O1".to_owned(),instructor:"I2".to_owned(),room:"R2".to_owned(),slot:slot.clone(),courses:vec![a.clone()],quality:vec![Some(0)]},
  Occupied{offering:"O2".to_owned(),instructor:"I3".to_owned(),room:"R3".to_owned(),slot,courses:vec![b.clone()],quality:vec![Some(0)]}
 ];
 let rank=metrics(&Node::default(),&[],&base,true);
 // Course A: two sections at 100 and 0 => mean 50; course B: one section at 0.
 // The overall mean is section-weighted (100+0+0)/3, not group-weighted (50+0)/2.
 assert_eq!(rank[2],0);
 assert_eq!(rank[3],33_333);
 assert_eq!(rank[4],-50_000);
}

#[cfg(test)]
#[test]
fn ranking_counts_complete_groups_and_distinct_active_baseline_offerings(){
 let course:Course=("file-a".to_owned(),"course-a".to_owned());
 let make_target=|template:&str|Target{
  template:template.to_owned(),new_group:true,capacity:Some(20),courses:vec![course.clone()],
  files:["file-a".to_owned()].into_iter().collect(),clone_limits:[(course.clone(),2)].into_iter().collect(),seat_costs:BTreeMap::new(),
  blocked:None,coverage_pending:false,component_count:1,
  parts:vec![ComponentTask{source:None,courses:vec![course.clone()],signature:Some((100,0)),category:None}]
 };
 let targets=vec![make_target("T1"),make_target("T2")];
 let slot=Slot{day:0,start_minute:480,end_minute:530};
 let base=vec![Occupied{offering:"O0".to_owned(),instructor:"I0".to_owned(),room:"R0".to_owned(),slot:slot.clone(),courses:vec![course.clone()],quality:vec![None]}];
 let empty=metrics(&Node::default(),&targets,&base,false);
 assert_eq!(empty[0],0);assert_eq!(empty[1],333_333);
 let chosen=Candidate{sizing:None,target:0,part:0,instructor_file:"file-a".to_owned(),instructor:"I1".to_owned(),room:"R1".to_owned(),slot,quality:vec![None],estimated:vec![false],policy_timing:None};
 let partial=metrics(&Node{chosen:vec![chosen.clone()],soft_conflicts:0},&targets,&base,false);
 assert_eq!(partial[0],1);assert_eq!(partial[1],666_666);
 let mut multi=targets.clone();let extra=multi[0].parts[0].clone();multi[0].parts.push(extra);
 let component=Node{chosen:vec![chosen.clone()],soft_conflicts:0};
 assert_eq!(metrics(&component,&multi,&base,false)[0],0);
 let mut second=chosen;second.part=1;
 let bundle=Node{chosen:vec![component.chosen[0].clone(),second],soft_conflicts:0};
 assert_eq!(metrics(&bundle,&multi,&base,false)[0],1);
 let duplicate=(0..2).map(|i|Occupied{offering:"O0".into(),instructor:"I0".into(),room:"R0".into(),slot:Slot{day:0,start_minute:480+i*60,end_minute:530+i*60},courses:vec![course.clone()],quality:vec![None]}).collect::<Vec<_>>();
 assert_eq!(metrics(&Node::default(),&targets,&duplicate,false)[1],333_333);
 let mut existing=targets.clone();existing[0].new_group=false;existing[0].template="O0".into();
 assert_eq!(metrics(&Node::default(),&existing,&duplicate,false)[1],0);
}

#[cfg(test)]
#[test]
fn quality_metrics_round_like_node_at_thousandth_boundaries(){
 let a:Course=("file-a".to_owned(),"course-a".to_owned());
 let b:Course=("file-b".to_owned(),"course-b".to_owned());
 let slot=Slot{day:0,start_minute:480,end_minute:530};
 let base=vec![
  Occupied{offering:"O1".to_owned(),instructor:"I1".to_owned(),room:"R1".to_owned(),slot:slot.clone(),courses:vec![a.clone()],quality:vec![Some(66_500)]},
  Occupied{offering:"O1".to_owned(),instructor:"I2".to_owned(),room:"R2".to_owned(),slot:slot.clone(),courses:vec![a.clone()],quality:vec![Some(66_510)]},
  Occupied{offering:"O1".to_owned(),instructor:"I3".to_owned(),room:"R3".to_owned(),slot:slot.clone(),courses:vec![a],quality:vec![Some(66_510)]},
  Occupied{offering:"O2".to_owned(),instructor:"I4".to_owned(),room:"R4".to_owned(),slot,courses:vec![b],quality:vec![Some(66_510)]}
 ];
 let rank=metrics(&Node::default(),&[],&base,true);
 // These scores are reachable from the immutable manual policy (0.01 increments).
 // Node rounds the minimum, section-weighted mean and unrounded cross-course spread independently.
 assert_eq!(rank[2],66_507);
 assert_eq!(rank[3],66_508);
 assert_eq!(rank[4],-3);
}

#[cfg(test)]
#[test]
fn quality_search_reserves_strong_teacher_for_scarce_course(){
 let a:Course=("f".into(),"a".into());let b:Course=("f".into(),"b".into());
 let slots=(0..6).map(|i|Slot{day:i/3,start_minute:480+(i%3)*60,end_minute:530+(i%3)*60}).collect::<Vec<_>>();
 let base=vec![Occupied{offering:"existing-a".into(),instructor:"high".into(),room:"r1".into(),slot:slots[0].clone(),courses:vec![a.clone()],quality:vec![Some(66_000)]}];
 let teachers=["high","low"].into_iter().map(|id|(id.to_owned(),Teacher{file:"f".into(),id:id.into(),faculty:true,known_appointment:true,eligible:[a.clone(),b.clone()].into_iter().collect(),windows:vec![],cap:150,credit_cap:None,direct:BTreeMap::new(),overall:None})).collect::<BTreeMap<_,_>>();
 for courses in [vec![a.clone(),a.clone(),a.clone(),a.clone(),b.clone()],vec![b.clone(),a.clone(),a.clone(),a.clone(),a.clone()]]{
  let targets=courses.iter().map(|course|Target{template:course.1.clone(),new_group:true,capacity:Some(20),courses:vec![course.clone()],files:["f".to_owned()].into_iter().collect(),clone_limits:[(course.clone(),if course==&a{4}else{1})].into_iter().collect(),seat_costs:BTreeMap::new(),blocked:None,coverage_pending:true,component_count:1,parts:vec![ComponentTask{source:Some("component".into()),courses:vec![course.clone()],signature:Some((100,0)),category:None}]}).collect::<Vec<_>>();
  let mut candidates=Vec::new();
  for i in 0..targets.len(){
   let mut list=Vec::new();
   for id in ["high","low"]{for room in ["r1","r2"]{for slot in &slots{
    let c=Candidate{sizing:None,target:i,part:0,instructor_file:"f".into(),instructor:id.into(),room:room.into(),slot:slot.clone(),quality:vec![Some(if id=="high"{66_000}else{34_000})],estimated:vec![false],policy_timing:None};
    if compatible(&c,&Node::default(),&teachers[id],&base,&targets,None,&[]){list.push(c);}
   }}}
   candidates.push(vec![list]);
  }
  assert_eq!(targets[target_order(&targets,&candidates,true)[0]].courses,vec![b.clone()]);
  let (proposals,_,expansions)=beam(&targets,&candidates,&teachers,&base,true,None,&[],&[]);
  assert!(expansions<=MAX_EXPANSIONS);
  assert_eq!(metrics(&proposals[0],&targets,&base,true),[5,1_000_000,46_800,50_000,-19_200]);
 }
}

#[cfg(test)]
#[tokio::test]
async fn globally_unique_instructor_credit_cap_spans_eligible_files()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,&root).json($body).await};}
 let created=post!("/scoped/v1/workspace/create",json!({"name":"Synthetic cross-file instructor scope"}));created.assert_ok();let space=created.json()["id"].as_str().unwrap().to_owned();
 let term_result=post!("/scoped/v1/term/publish",json!({"name":"Synthetic cross-file instructor term"}));term_result.assert_ok();let term=term_result.json()["id"].as_str().unwrap().to_owned();
 let a=post!("/scoped/v1/file/create",json!({"space":space,"term":term,"expectedRevision":1,"expectedTermRevision":1,"name":"File A"}));a.assert_ok();let file_a=a.json()["file"]["id"].as_str().unwrap().to_owned();
 let b=post!("/scoped/v1/file/create",json!({"space":space,"term":term,"expectedRevision":2,"expectedTermRevision":1,"name":"File B"}));b.assert_ok();let file_b=b.json()["file"]["id"].as_str().unwrap().to_owned();
 macro_rules! revision {()=>{db.query("SELECT revision FROM scope_spaces WHERE id=?").bind(&space).scalar::<i64>().await?.unwrap()};}
 macro_rules! file_revision {($file:expr)=>{db.query("SELECT revision FROM scope_files WHERE space=? AND term=? AND id=?").bind(&space).bind(&term).bind($file).scalar::<i64>().await?.unwrap()};}
 macro_rules! pins {()=>{vec![
  json!({"file":file_a,"expectedFileRevision":file_revision!(&file_a)}),
  json!({"file":file_b,"expectedFileRevision":file_revision!(&file_b)})
 ]};}
 let ca=post!("/scoped/v1/catalog/course/create",json!({"stamp":{"space":space,"term":term,"file":file_a,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(&file_a)},"code":"A01","name":"Synthetic course A","theory100":100,"practical100":0}));ca.assert_ok();let course_a=ca.json()["course"]["id"].as_str().unwrap().to_owned();
 let cb=post!("/scoped/v1/catalog/course/create",json!({"stamp":{"space":space,"term":term,"file":file_b,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(&file_b)},"code":"B01","name":"Synthetic course B","theory100":100,"practical100":0}));cb.assert_ok();let course_b=cb.json()["course"]["id"].as_str().unwrap().to_owned();
 let teacher=post!("/scoped/v1/catalog/instructor/create",json!({"stamp":{"space":space,"term":term,"file":file_a,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(&file_a)},"name":"Synthetic globally unique instructor","appointment":"faculty","department":null,"external":false,"max100":150}));teacher.assert_ok();let instructor=teacher.json()["instructor"]["id"].as_str().unwrap().to_owned();
 for (file,course) in [(&file_a,&course_a),(&file_b,&course_b)]{
  post!("/scoped/v1/demand/save",json!({"stamp":{"space":space,"term":term,"file":file,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(file)},"course":course,"expectedDemandRevision":0,"requested":1})).assert_ok();
 }
 let oa=post!("/scoped/v1/offering/create",json!({"space":space,"term":term,"expectedRevision":revision!(),"expectedTermRevision":1,"capacity":30,"participants":[{"file":file_a,"course":course_a,"expectedFileRevision":file_revision!(&file_a),"kind":"main","seats":30,"coverage":"common","approvalRef":"Synthetic","approver":"Synthetic","programLabel":"Program A","cohortLabel":"Cohort A"}]}));oa.assert_ok();let offering_a=oa.json()["offering"]["id"].as_str().unwrap().to_owned();
 post!("/scoped/v1/offering/components",json!({"space":space,"term":term,"offering":offering_a,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedOfferingRevision":1,"files":[{"file":file_a,"expectedFileRevision":file_revision!(&file_a)}],"components":[{"theory100":100,"practical100":0,"participants":[{"file":file_a,"course":course_a}],"evidenceRef":"synthetic-A"}]})).assert_ok();
 let component_a=db.query("SELECT id FROM scoped_offering_components WHERE space=? AND term=? AND offering=?").bind(&space).bind(&term).bind(&offering_a).scalar::<String>().await?.unwrap();
 let ob=post!("/scoped/v1/offering/create",json!({"space":space,"term":term,"expectedRevision":revision!(),"expectedTermRevision":1,"capacity":30,"participants":[{"file":file_b,"course":course_b,"expectedFileRevision":file_revision!(&file_b),"kind":"main","seats":30,"coverage":"common","approvalRef":"Synthetic","approver":"Synthetic","programLabel":"Program B","cohortLabel":"Cohort B"}]}));ob.assert_ok();let offering_b=ob.json()["offering"]["id"].as_str().unwrap().to_owned();
 post!("/scoped/v1/offering/components",json!({"space":space,"term":term,"offering":offering_b,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedOfferingRevision":1,"files":[{"file":file_b,"expectedFileRevision":file_revision!(&file_b)}],"components":[{"theory100":100,"practical100":0,"participants":[{"file":file_b,"course":course_b}],"evidenceRef":"synthetic-B"}]})).assert_ok();
 let component_b=db.query("SELECT id FROM scoped_offering_components WHERE space=? AND term=? AND offering=?").bind(&space).bind(&term).bind(&offering_b).scalar::<String>().await?.unwrap();
 let context_result=post!("/scoped/v1/teaching/context/create",json!({"space":space,"term":term,"expectedRevision":revision!(),"expectedTermRevision":1,"name":"Shared synthetic context","files":pins!(),"rooms":[{"name":"Room A","capacity":30},{"name":"Room B","capacity":30}]}));context_result.assert_ok();let context_value=context_result.json();
 let context=context_value["context"]["id"].as_str().unwrap().to_owned();
 let room_a=context_value["context"]["rooms"][0]["id"].as_str().unwrap().to_owned();
 let room_b=context_value["context"]["rooms"][1]["id"].as_str().unwrap().to_owned();
 let saved_policy=post!("/scoped/v1/teaching/policy/save",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedPolicyRevision":0,"files":pins!(),"policy":{"evidenceReference":"Synthetic global instructor cap","minutesPerTheoryCredit":50,"minutesPerPracticalCredit":100,"requireKnownCreditCap":true,"minimumDirectQuality":null,"templates":[{"day":0,"startMinute":480,"endMinute":530,"theory100":100,"practical100":0,"segments":[{"startMinute":480,"endMinute":530,"kind":"theory"}],"breaks":[]},{"day":0,"startMinute":540,"endMinute":590,"theory100":100,"practical100":0,"segments":[{"startMinute":540,"endMinute":590,"kind":"theory"}],"breaks":[]}],"cohorts":[]}}));saved_policy.assert_ok();
 let rules=post!("/scoped/v1/teaching/rules/create",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":pins!(),"instructorFile":file_a,"instructor":instructor,"eligible":[{"file":file_a,"course":course_a},{"file":file_b,"course":course_b}],"availability":[{"day":0,"startMinute":480,"endMinute":600}],"maxOccupiedMinutes":100}));rules.assert_ok();
 let session_a=post!("/scoped/v1/teaching/session/create",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":[{"file":file_a,"expectedFileRevision":file_revision!(&file_a)}],"offering":offering_a,"component":component_a,"instructorFile":file_a,"instructor":instructor,"room":room_a,"day":0,"startMinute":480,"endMinute":530}));session_a.assert_ok();
 let cross_file_overlap=post!("/scoped/v1/teaching/session/create",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":pins!(),"offering":offering_b,"component":component_b,"instructorFile":file_a,"instructor":instructor,"room":room_b,"day":0,"startMinute":480,"endMinute":530}));cross_file_overlap.assert_status(409);
 let policy_review=post!("/scoped/v1/teaching/policy/revalidate",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1}));policy_review.assert_ok();assert_eq!(policy_review.json()["valid"],true);assert_eq!(policy_review.json()["checkedSessions"],1);
 let plan=json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":pins!(),"targets":[{"offering":offering_b,"newGroups":0}],"slots":[{"day":0,"startMinute":540,"endMinute":590}]});
 let preview=post!("/scoped/v1/plan/preview",plan);preview.assert_ok();let preview=preview.json();
 assert_eq!(preview["qualityRankingEnabled"],false);
 assert!(preview["proposals"].as_array().unwrap().is_empty(),"the global credit cap must include the same instructor's course in File A");
 let rejected=post!("/scoped/v1/teaching/session/create",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":pins!(),"offering":offering_b,"component":component_b,"instructorFile":file_a,"instructor":instructor,"room":room_b,"day":0,"startMinute":540,"endMinute":590}));rejected.assert_status(422);
 let page=post!("/scoped/v1/teaching/sessions",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"limit":10,"after":null}));page.assert_ok();let page_value=page.json();let sessions=page_value["items"].as_array().unwrap();
 assert_eq!(sessions.len(),1);assert_eq!(sessions[0]["instructorFile"],file_a);assert_eq!(sessions[0]["instructor"],instructor);assert_eq!(sessions[0]["offering"],offering_a);
 let policy_after=post!("/scoped/v1/teaching/policy/revalidate",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1}));policy_after.assert_ok();assert_eq!(policy_after.json()["valid"],true);assert_eq!(policy_after.json()["checkedSessions"],1);
 assert_eq!(db.query("SELECT count(*) FROM scoped_teacher_rules WHERE space=? AND term=? AND context=?").bind(&space).bind(&term).bind(&context).scalar::<i64>().await?,Some(1));
 db.close().await;Ok(())
}

#[cfg(test)]
#[tokio::test]
async fn competing_templates_reserve_only_selected_physical_groups()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();let db=connection(&app).await?;
 let secret=accounts::seed(&db,"root-id","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,&root).json($body).await};}
 let s=post!("/scoped/v1/workspace/create",json!({"name":"Synthetic"}));s.assert_ok();let space=s.json()["id"].as_str().unwrap().to_owned();
 let t=post!("/scoped/v1/term/publish",json!({"name":"Synthetic"}));t.assert_ok();let term=t.json()["id"].as_str().unwrap().to_owned();
 let f=post!("/scoped/v1/file/create",json!({"space":space,"term":term,"expectedRevision":1,"expectedTermRevision":1,"name":"Synthetic file"}));f.assert_ok();let file=f.json()["file"]["id"].as_str().unwrap().to_owned();
 let mut rev=2;let mut fr=1;
 let stamp=|r:i64,f:i64|json!({"space":space,"term":term,"file":file,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":f});
 let pins=|f:i64|json!([{"file":file,"expectedFileRevision":f}]);
 let c=post!("/scoped/v1/catalog/course/create",json!({"stamp":stamp(rev,fr),"code":"SYN","name":"Synthetic","theory100":100,"practical100":0}));c.assert_ok();let course=c.json()["course"]["id"].as_str().unwrap().to_owned();rev+=1;fr+=1;
 post!("/scoped/v1/demand/save",json!({"stamp":stamp(rev,fr),"course":course,"expectedDemandRevision":0,"requested":4})).assert_ok();rev+=1;fr+=1;
 let teacher=post!("/scoped/v1/catalog/instructor/create",json!({"stamp":stamp(rev,fr),"name":"Synthetic teacher","appointment":"faculty","department":null,"external":false,"max100":300}));teacher.assert_ok();let teacher=teacher.json()["instructor"]["id"].as_str().unwrap().to_owned();rev+=1;fr+=1;
 let mut templates=Vec::new();
 for capacity in [100,20,20]{
  let o=post!("/scoped/v1/offering/create",json!({"space":space,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"capacity":capacity,"participants":[{"file":file,"course":course,"expectedFileRevision":fr,"kind":"main","seats":capacity,"coverage":"pending","approvalRef":null,"approver":null,"programLabel":"Synthetic","cohortLabel":"Synthetic cohort"}]}));o.assert_ok();let oid=o.json()["offering"]["id"].as_str().unwrap().to_owned();rev+=1;fr+=1;
  post!("/scoped/v1/offering/components",json!({"space":space,"term":term,"offering":oid,"expectedRevision":rev,"expectedTermRevision":1,"expectedOfferingRevision":1,"files":pins(fr),"components":[{"theory100":100,"practical100":0,"participants":[{"file":file,"course":course}],"evidenceRef":null}]})).assert_ok();rev+=1;fr+=1;templates.push(oid);
 }
 let ctx=post!("/scoped/v1/teaching/context/create",json!({"space":space,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Synthetic context","files":pins(fr),"rooms":[{"name":"Room","capacity":20}]}));ctx.assert_ok();let context=ctx.json()["context"]["id"].as_str().unwrap().to_owned();rev+=1;fr+=1;
 post!("/scoped/v1/teaching/rules/create",json!({"space":space,"term":term,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"files":pins(fr),"instructorFile":file,"instructor":teacher,"eligible":[{"file":file,"course":course}],"availability":[{"day":0,"startMinute":480,"endMinute":660}],"maxOccupiedMinutes":150})).assert_ok();rev+=1;fr+=1;
 let read=post!("/scoped/v1/teaching/choices/read",json!({"space":space,"term":term,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"instructorFile":file,"instructor":teacher}));read.assert_ok();assert_eq!(read.json()["choiceRevision"],0);
 let body=json!({"space":space,"term":term,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"files":pins(fr),"instructorFile":file,"instructor":teacher,"expectedChoiceRevision":0,"limits":{"minCourses":1,"maxCourses":1,"minGroups":1,"maxGroups":1,"quotas":[{"label":"one credit","selector":{"total100":100},"unit":"courses","min":1,"max":1,"advisory":false}]}});
 let saved=post!("/scoped/v1/teaching/choices/save",body.clone());saved.assert_ok();assert_eq!(saved.json()["choiceRevision"],1);rev+=1;fr+=1;
 post!("/scoped/v1/teaching/choices/save",body).assert_status(409);
 let plan=json!({"space":space,"term":term,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"files":pins(fr),"targets":templates.iter().map(|o|json!({"offering":o,"newGroups":1})).collect::<Vec<_>>(),"slots":[{"day":0,"startMinute":480,"endMinute":530},{"day":0,"startMinute":540,"endMinute":590}]});
 let preview=post!("/scoped/v1/plan/preview",plan.clone());preview.assert_ok();let preview=preview.json();
 assert_eq!(preview["targets"][0]["reason"],"no-feasible-candidate");
 assert!(preview["targets"][1]["candidates"].as_u64().unwrap()>0);assert!(preview["targets"][2]["candidates"].as_u64().unwrap()>0);
 assert_eq!(preview["teachingChoicesSatisfied"],true);assert_eq!(preview["teachingChoices"][0]["quotas"][0]["assigned"],1);
 let proposals=preview["proposals"].as_array().unwrap();assert!(!proposals.is_empty());
 for p in proposals{assert_eq!(p["rank"][0],1);assert_eq!(p["assignments"].as_array().unwrap().len(),1);assert_ne!(p["assignments"][0]["template"],templates[0]);}
 let outcomes=preview["bestProposalOutcomes"].as_array().unwrap();
 assert_eq!(outcomes.iter().filter(|x|x["reason"]=="demand-reserved-by-best-proposal").count(),1);
 assert_eq!(outcomes.iter().filter(|x|x["assigned"]==true).count(),1);
 let again=post!("/scoped/v1/plan/preview",plan.clone());again.assert_ok();assert_eq!(again.json(),preview);
 let mut reversed=plan.clone();reversed["targets"].as_array_mut().unwrap().reverse();
 let alt=post!("/scoped/v1/plan/preview",reversed);alt.assert_ok();assert_eq!(alt.json()["proposals"][0]["rank"][0],1);
 let apply=post!("/scoped/v1/plan/apply",json!({"plan":plan,"proposal":proposals[0]["proposal"]}));apply.assert_ok();let applied=apply.json();
 assert_eq!(applied["createdOfferings"].as_array().unwrap().len(),1);assert_eq!(applied["sessions"].as_array().unwrap().len(),1);
 assert_eq!(db.query("SELECT count(*) FROM scoped_offerings WHERE cancelled=0").scalar::<i64>().await?,Some(4));
 let progress=post!("/scoped/v1/demand/page",json!({"stamp":stamp(rev+2,fr+2),"limit":10}));progress.assert_ok();
 assert_eq!(progress.json()["items"][0]["draftGroups"],4);assert_eq!(progress.json()["items"][0]["remainingDraftGroups"],0);
 db.close().await;Ok(())
}

#[cfg(test)]
#[test]
fn discretionary_appointment_priority_preserves_quality_and_hard_constraints(){
 let course:Course=("f".into(),"course".into());
 let targets=vec![Target{template:"course".into(),new_group:true,capacity:Some(20),courses:vec![course.clone()],files:["f".to_owned()].into_iter().collect(),clone_limits:[(course.clone(),1)].into_iter().collect(),seat_costs:BTreeMap::new(),blocked:None,coverage_pending:true,component_count:1,parts:vec![ComponentTask{source:Some("component".into()),courses:vec![course.clone()],signature:Some((100,0)),category:None}]}];
 let slot=Slot{day:0,start_minute:480,end_minute:530};
 let mut teachers=BTreeMap::new();let mut choices=Vec::new();
 for (id,faculty,score) in [("faculty75",true,75_000),("faculty90",true,90_000),("visiting95",false,95_000),("assistant85",false,85_000)]{
  teachers.insert(id.to_owned(),Teacher{file:"f".into(),id:id.into(),faculty,known_appointment:true,eligible:[course.clone()].into_iter().collect(),windows:vec![(0,480,530)],cap:50,credit_cap:None,direct:BTreeMap::new(),overall:None});
  choices.push(Candidate{sizing:None,target:0,part:0,instructor_file:"f".into(),instructor:id.into(),room:"room".into(),slot:slot.clone(),quality:vec![Some(score)],estimated:vec![false],policy_timing:None});
 }
 let pick=|options:Vec<Candidate>,pool:&BTreeMap<String,Teacher>,quality|beam(&targets,&[vec![options]],pool,&[],quality,None,&[],&[]).0[0].chosen[0].instructor.clone();
 assert_eq!(pick(choices.clone(),&teachers,true),"faculty90");
 assert_eq!(pick(vec![choices[0].clone(),choices[2].clone()],&teachers,true),"faculty75");
 assert_eq!(pick(choices[2..].to_vec(),&teachers,true),"visiting95");
 assert_eq!(pick(vec![choices[0].clone(),choices[2].clone()],&teachers,false),"faculty75");
 let mut missing=vec![choices[0].clone(),choices[2].clone()];for c in &mut missing{c.quality=vec![None];c.estimated=vec![false];}
 assert_eq!(pick(missing,&teachers,false),"faculty75","missing ratings must not fabricate a visiting advantage");
 teachers.get_mut("faculty75").unwrap().cap=0;teachers.get_mut("faculty90").unwrap().cap=0;
 assert_eq!(pick(choices,&teachers,true),"visiting95");
}

#[cfg(test)]
#[test]
fn unresolved_appointment_is_visible_but_never_automatically_assignable(){
 let course:Course=("f".into(),"course".into());
 let target=Target{template:"course".into(),new_group:true,capacity:Some(20),courses:vec![course.clone()],files:["f".to_owned()].into_iter().collect(),clone_limits:[(course.clone(),1)].into_iter().collect(),seat_costs:BTreeMap::new(),blocked:None,coverage_pending:true,component_count:1,parts:vec![ComponentTask{source:Some("component".into()),courses:vec![course.clone()],signature:Some((100,0)),category:None}]};
 let teacher=Teacher{file:"f".into(),id:"unknown".into(),faculty:false,known_appointment:false,eligible:[course.clone()].into_iter().collect(),windows:vec![(0,480,540)],cap:60,credit_cap:None,direct:BTreeMap::new(),overall:None};
 let candidate=Candidate{sizing:None,target:0,part:0,instructor_file:"f".into(),instructor:"unknown".into(),room:"room".into(),slot:Slot{day:0,start_minute:480,end_minute:530},quality:vec![None],estimated:vec![false],policy_timing:None};
 assert!(!compatible(&candidate,&Node::default(),&teacher,&[],&[target],None,&[]));
}

#[cfg(test)]
#[test]
fn exact_commitments_count_physical_groups_and_distinct_fixed_ordinals(){
 let course:Course=("f".into(),"c".into());let slot=|start|Slot{day:0,start_minute:start,end_minute:start+30};
 let fixed=[(1,[slot(480)].into_iter().collect()),(2,[slot(540)].into_iter().collect())].into_iter().collect();
 let c=Commitment{instructor:"teacher".into(),course:course.clone(),required:3,fixed};
 let row=|offering:&str,start|Occupied{offering:offering.into(),instructor:"teacher".into(),room:"room".into(),slot:slot(start),courses:vec![course.clone()],quality:vec![None]};
 let n=Node::default();
 let base=vec![row("one",480),row("one",540),row("two",600)];
 assert_eq!(commitment_counts(&n,&[],&base,&c),(2,1));
 let base=vec![row("one",480),row("two",540),row("three",600),row("three",660)];
 assert_eq!(commitment_counts(&n,&[],&base,&c),(3,2));
 assert_eq!(commitment_penalty(&n,&[],&base,&[c]),(0,0));
}

#[cfg(test)]
#[test]
fn three_confirmed_visiting_groups_precede_faculty_and_respect_fixed_time(){
 let course:Course=("f".into(),"course".into());
 let slots=(0..4).map(|i|Slot{day:0,start_minute:480+60*i,end_minute:530+60*i}).collect::<Vec<_>>();
 let targets=(0..4).map(|_|Target{template:"course".into(),new_group:true,capacity:Some(20),courses:vec![course.clone()],files:["f".to_owned()].into_iter().collect(),clone_limits:[(course.clone(),4)].into_iter().collect(),seat_costs:BTreeMap::new(),blocked:None,coverage_pending:true,component_count:1,parts:vec![ComponentTask{source:Some("component".into()),courses:vec![course.clone()],signature:Some((100,0)),category:None}]}).collect::<Vec<_>>();
 let teachers=[("faculty",true),("visiting",false)].into_iter().map(|(id,faculty)|(id.to_owned(),Teacher{file:"f".into(),id:id.into(),faculty,known_appointment:true,eligible:[course.clone()].into_iter().collect(),windows:vec![(0,480,800)],cap:200,credit_cap:None,direct:BTreeMap::new(),overall:None})).collect::<BTreeMap<_,_>>();
 let candidates=(0..targets.len()).map(|i|vec![["faculty","visiting"].into_iter().flat_map(|id|slots.iter().map(move |slot|Candidate{sizing:None,target:i,part:0,instructor_file:"f".into(),instructor:id.into(),room:"room".into(),slot:slot.clone(),quality:vec![Some(if id=="faculty"{95_000}else{75_000})],estimated:vec![false],policy_timing:None})).collect::<Vec<_>>()]).collect::<Vec<_>>();
 let commitments=[Commitment{instructor:"visiting".into(),course:course.clone(),required:3,fixed:[(1,[slots[0].clone()].into_iter().collect())].into_iter().collect()}];
 let (plans,_,_)=beam(&targets,&candidates,&teachers,&[],true,None,&[],&commitments);
 let best=&plans[0];assert_eq!(commitment_penalty(best,&targets,&[],&commitments),(0,0));
 assert_eq!(best.chosen.iter().filter(|a|a.instructor=="visiting").count(),3);
 assert_eq!(best.chosen.iter().filter(|a|a.instructor=="faculty").count(),1);
 assert!(best.chosen.iter().any(|a|a.instructor=="visiting"&&a.slot==slots[0]));
 let mut limited=teachers;limited.get_mut("visiting").unwrap().cap=100;
 let (plans,_,_)=beam(&targets,&candidates,&limited,&[],true,None,&[],&commitments);
 assert!(!plans.is_empty());
 assert!(plans.iter().all(|n|commitment_penalty(n,&targets,&[],&commitments)!=(0,0)));
 assert_eq!(commitment_review(&plans[0],&targets,&[],&commitments)[0]["remainingGroups"],1);
}

#[cfg(test)]
#[test]
fn flexible_choice_counts_distinct_courses_not_meetings_or_groups(){
 let course=("f".to_owned(),"c1".to_owned());let other=("f".to_owned(),"c2".to_owned());
 let occupied=|offering:&str,course:Course,start:i64|Occupied{offering:offering.into(),instructor:"t".into(),room:"r".into(),slot:Slot{day:0,start_minute:start,end_minute:start+30},courses:vec![course],quality:vec![None]};
 let base=vec![occupied("g1",course.clone(),480),occupied("g1",course.clone(),510),occupied("g2",course,540),occupied("g3",other,570)];
 assert_eq!(choice_counts(&Node::default(),&[],&base,"t"),(2,3));
 let limits=BTreeMap::from([("t".into(),choices::Limits{min_courses:Some(2),max_courses:Some(2),max_groups:None,..choices::Limits::default()})]);
 assert_eq!(choice_penalty(&Node::default(),&[],&base,&limits),(0,0,0));
 assert_eq!(choice_penalty(&Node::default(),&[],&base[..3],&limits),(0,1,0));
}

#[cfg(test)]
#[test]
fn flexible_teacher_can_choose_two_of_three_without_preselecting_titles(){
 let courses=(0..3).map(|i|("f".to_owned(),format!("c{i}"))).collect::<Vec<Course>>();
 let slots=(0..3).map(|i|Slot{day:4,start_minute:810+60*i,end_minute:860+60*i}).collect::<Vec<_>>();
 let targets=courses.iter().enumerate().map(|(i,c)|Target{template:format!("g{i}"),new_group:true,capacity:Some(20),courses:vec![c.clone()],files:["f".to_owned()].into_iter().collect(),clone_limits:[(c.clone(),1)].into_iter().collect(),seat_costs:BTreeMap::new(),blocked:None,coverage_pending:true,component_count:1,parts:vec![ComponentTask{source:Some(format!("part{i}")),courses:vec![c.clone()],signature:Some((100,0)),category:None}]}).collect::<Vec<_>>();
 let teachers=BTreeMap::from([("t".into(),Teacher{file:"f".into(),id:"t".into(),faculty:true,known_appointment:true,eligible:courses.iter().cloned().collect(),windows:vec![(4,810,990)],cap:150,credit_cap:None,direct:BTreeMap::new(),overall:None})]);
 let candidates=(0..3).map(|i|vec![slots.iter().map(|slot|Candidate{sizing:None,target:i,part:0,instructor_file:"f".into(),instructor:"t".into(),room:"r".into(),slot:slot.clone(),quality:vec![Some(80_000)],estimated:vec![false],policy_timing:None}).collect::<Vec<_>>()]).collect::<Vec<_>>();
 let limits=BTreeMap::from([("t".into(),choices::Limits{min_courses:Some(2),max_courses:Some(2),..choices::Limits::default()})]);
 let (plans,_,_)=beam_with_choices(&targets,&candidates,&teachers,&[],true,None,&[],&[],&limits);
 assert!(!plans.is_empty());assert_eq!(choice_counts(&plans[0],&targets,&[],"t"),(2,2));assert_eq!(choice_penalty(&plans[0],&targets,&[],&limits),(0,0,0));
 let preferred=BTreeMap::from([("t".into(),choices::Limits{max_courses:Some(2),advisory_courses:true,..choices::Limits::default()})]);
 let (plans,_,_)=beam_with_choices(&targets,&candidates,&teachers,&[],true,None,&[],&[],&preferred);
 assert_eq!(choice_counts(&plans[0],&targets,&[],"t"),(3,3));assert_eq!(choice_penalty(&plans[0],&targets,&[],&preferred),(0,0,1));
}

#[cfg(test)]
#[tokio::test]
async fn headcount_planning_uses_pinned_seats_and_prefers_less_surplus()->laravel::Result<()>{
 headcount_scenario(false,false,false).await
}
#[cfg(test)]
#[tokio::test]
async fn classified_rooms_limit_coverage_and_atomic_group_sizes()->laravel::Result<()>{
 headcount_scenario(true,false,false).await
}
#[cfg(test)]
#[tokio::test]
async fn fitted_groups_charge_headcount_once_across_components()->laravel::Result<()>{
 headcount_scenario(true,true,false).await
}
#[cfg(test)]
#[test]
fn later_component_tightens_group_and_releases_budget_for_next_group(){
 let mut n=Node::default();
 let mut add=|target:usize,part:usize,cap:i64|{
  let mut sizing=Sizing{shares:Vec::new(),room_capacity:cap,seats:cap};
  if !fit_component(&mut n,target,&mut sizing,70){return false}
  n.chosen.push(Candidate{sizing:Some(sizing),target,part,instructor_file:"f".into(),instructor:"t".into(),room:"r".into(),
   slot:Slot{day:0,start_minute:480,end_minute:540},quality:vec![None],estimated:vec![false],policy_timing:None});
  true
 };
 assert!(add(0,0,55)&&add(0,1,26)&&add(1,0,45)&&add(1,1,55));
 assert!(!add(2,0,30));
 assert_eq!(n.chosen.iter().map(|x|x.sizing.as_ref().unwrap().seats).collect::<Vec<_>>(),vec![26,26,44,44]);
}
#[cfg(test)]
#[test]
fn shared_group_split_rejects_unknown_exhausted_and_undersized_groups(){
 assert_eq!(split_seats(&[40,25],41),Some(vec![28,13]));
 assert_eq!(split_seats(&[40,25],26),Some(vec![21,5]));
 assert_eq!(split_seats(&[3,100],55),Some(vec![1,54]));
 for (limits,seats) in [([1,1],1),([0,5],4),([-1,1],2),([2,4],7),([100,100],56)]{
  assert_eq!(split_seats(&limits,seats),None);
 }
}
#[cfg(test)]
#[tokio::test]
async fn shared_fitted_groups_consume_only_their_own_course_seats()->laravel::Result<()>{
 headcount_scenario(true,false,true).await
}
#[cfg(test)]
async fn headcount_scenario(fit:bool,multi:bool,shared:bool)->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,&root).json($body).await};}
 let a=post!("/scoped/v1/workspace/create",json!({"name":"Synthetic"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let t=post!("/scoped/v1/term/publish",json!({"name":"4051"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let file=post!("/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":1,"expectedTermRevision":1,"name":"F"}));file.assert_ok();let file=file.json()["file"]["id"].as_str().unwrap().to_owned();
 let stamp=|r:i64,fr:i64|json!({"space":a,"term":t,"file":file,"expectedRevision":r,"expectedTermRevision":1,"expectedFileRevision":fr});
 let files=|fr:i64|json!([{"file":file,"expectedFileRevision":fr}]);
 let mut rev=2;let mut fr=1;
 let course=post!("/scoped/v1/catalog/course/create",json!({"stamp":stamp(rev,fr),"code":"001","name":"Synthetic course","theory100":if multi{200}else{100},"practical100":0}));course.assert_ok();let course=course.json()["course"]["id"].as_str().unwrap().to_owned();rev+=1;fr+=1;
 let teacher=post!("/scoped/v1/catalog/instructor/create",json!({"stamp":stamp(rev,fr),"name":"Synthetic teacher","appointment":"faculty","department":null,"external":false,"max100":null}));teacher.assert_ok();let teacher=teacher.json()["instructor"]["id"].as_str().unwrap().to_owned();rev+=1;fr+=1;
 post!("/scoped/v1/demand/save",json!({"stamp":stamp(rev,fr),"course":course,"expectedDemandRevision":0,"mode":"students","requested":null,"requestedStudents":if shared{95}else if fit{140}else{100}})).assert_ok();rev+=1;fr+=1;
 let mut linked=vec![json!({"file":file,"course":course})];
 let mut other=String::new();
 if shared{
  let res=post!("/scoped/v1/catalog/course/create",json!({"stamp":stamp(rev,fr),"code":"002","name":"Other course","theory100":100,"practical100":0}));res.assert_ok();
  other=res.json()["course"]["id"].as_str().unwrap().to_owned();rev+=1;fr+=1;
  post!("/scoped/v1/demand/save",json!({"stamp":stamp(rev,fr),"course":other,"expectedDemandRevision":0,"mode":"students","requested":null,"requestedStudents":45})).assert_ok();rev+=1;fr+=1;
  linked.push(json!({"file":file,"course":other}));
 }
 let mut templates=Vec::new();
 for seats in [30,45]{
  let mut participants=vec![json!({"file":file,"course":course,"expectedFileRevision":fr,"kind":"main","seats":if shared{seats-10}else{seats},"coverage":"common","approvalRef":"Synthetic template","approver":"Synthetic reviewer","programLabel":"Program","cohortLabel":"Cohort"})];
  if shared{
   participants.push(json!({"file":file,"course":other,"expectedFileRevision":fr,"kind":"equivalent","seats":10,"coverage":"common","approvalRef":"Synthetic template","approver":"Synthetic reviewer","programLabel":"Other","cohortLabel":"Other"}));
  }
  let res=post!("/scoped/v1/offering/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"capacity":seats,"participants":participants}));res.assert_ok();rev+=1;fr+=1;
  let id=res.json()["offering"]["id"].as_str().unwrap().to_owned();
  post!("/scoped/v1/offering/components",json!({"space":a,"term":t,"offering":id,"expectedRevision":rev,"expectedTermRevision":1,"expectedOfferingRevision":1,"files":files(fr),"components":vec![json!({"theory100":100,"practical100":0,"participants":linked,"evidenceRef":"synthetic"});if multi{2}else{1}]})).assert_ok();rev+=1;fr+=1;templates.push(id);
 }
 let ctx=post!("/scoped/v1/teaching/context/create",json!({"space":a,"term":t,"expectedRevision":rev,"expectedTermRevision":1,"name":"Context","files":files(fr),"rooms":if fit{json!([{"name":"Small","capacity":26,"class":"small"},{"name":"Medium","capacity":41,"class":"medium"},{"name":"Unclassified","capacity":55}])}else{json!([{"name":"Small","capacity":30},{"name":"Medium","capacity":45}])}}));ctx.assert_ok();rev+=1;fr+=1;let ctx=ctx.json()["context"]["id"].as_str().unwrap().to_owned();
 post!("/scoped/v1/teaching/rules/create",json!({"space":a,"term":t,"context":ctx,"expectedRevision":rev,"expectedTermRevision":1,"files":files(fr),"instructorFile":file,"instructor":teacher,"eligible":linked,"availability":[{"day":0,"startMinute":480,"endMinute":720}],"maxOccupiedMinutes":240})).assert_ok();rev+=1;fr+=1;
 let slots=json!([{"day":0,"startMinute":480,"endMinute":540},{"day":0,"startMinute":540,"endMinute":600}]);
 let plan=|r:i64,f:i64,targets:Value|json!({"space":a,"term":t,"context":ctx,"expectedRevision":r,"expectedTermRevision":1,"files":files(f),"targets":targets,"slots":slots});
 if fit{
  let targets=json!([{"offering":templates[1],"newGroups":12,"autoDemand":true,"fitRooms":true}]);
  post!("/scoped/v1/plan/preview",plan(rev,fr,targets.clone())).assert_status(422);
  let windows=slots.as_array().unwrap().iter().map(|s|json!({"day":0,"startMinute":s["startMinute"],"endMinute":s["endMinute"],"theory100":100,"practical100":0,"segments":[{"startMinute":s["startMinute"],"endMinute":s["endMinute"],"kind":"theory"}],"breaks":[]})).collect::<Vec<_>>();
  post!("/scoped/v1/teaching/policy/save",json!({"space":a,"term":t,"context":ctx,"expectedRevision":rev,"expectedTermRevision":1,"expectedPolicyRevision":0,"files":files(fr),"policy":{"evidenceReference":"Synthetic","minutesPerTheoryCredit":60,"minutesPerPracticalCredit":120,"requireKnownCreditCap":false,"minimumDirectQuality":null,"templates":windows,"cohorts":[]}})).assert_ok();rev+=1;fr+=1;
  let request=plan(rev,fr,targets);
  let mut limited=request.clone();limited["slots"]=json!([slots[0]]);
  let partial=post!("/scoped/v1/plan/preview",limited);partial.assert_ok();
  if multi{
   assert_eq!(partial.json()["proposals"],json!([]));
   let preview=post!("/scoped/v1/plan/preview",request.clone());preview.assert_ok();
   let v=preview.json();let best=&v["proposals"][0];
   assert_eq!(best["studentCoverage"],41);assert_eq!(best["unservedStudents"],24);
   let sessions=best["assignments"].as_array().unwrap();assert_eq!(sessions.len(),2);
   assert_eq!(sessions[0]["assignment"]["target"],sessions[1]["assignment"]["target"]);
   assert_ne!(sessions[0]["sourceComponent"],sessions[1]["sourceComponent"]);
   assert!(sessions.iter().all(|x|x["assignment"]["sizing"]["seats"]==41));
   let body=json!({"plan":request,"proposal":best["proposal"]});
   db.query("CREATE TRIGGER reject_second_part BEFORE INSERT ON scoped_draft_sessions WHEN (SELECT count(*) FROM scoped_draft_sessions)>0 BEGIN SELECT RAISE(ABORT,'synthetic'); END").statement().await?;
   post!("/scoped/v1/plan/apply",body.clone()).assert_status(500);
   db.query("DROP TRIGGER reject_second_part").statement().await?;
   assert_eq!(db.query("SELECT count(*) FROM scoped_offerings").scalar::<i64>().await?,Some(2));
   assert_eq!(db.query("SELECT count(*) FROM scoped_draft_sessions").scalar::<i64>().await?,Some(0));
   let applied=post!("/scoped/v1/plan/apply",body.clone());applied.assert_ok();
   assert_eq!(applied.json()["createdOfferings"].as_array().unwrap().len(),1);
   assert_eq!(applied.json()["sessions"].as_array().unwrap().len(),2);
   post!("/scoped/v1/plan/apply",body).assert_status(409);
   let read=post!("/scoped/v1/demand/page",json!({"stamp":stamp(rev+3,fr+3),"limit":10,"after":null}));read.assert_ok();
   assert_eq!(read.json()["items"][0]["knownSeats"],116);
   assert_eq!(db.query("SELECT sum(capacity) FROM scoped_offerings").scalar::<i64>().await?,Some(116));
   db.close().await;return Ok(())
  }
  assert_eq!(partial.json()["proposals"][0]["unservedStudents"],24);
  let preview=post!("/scoped/v1/plan/preview",request.clone());preview.assert_ok();
  let v=preview.json();let best=&v["proposals"][0];
  assert_eq!(best["studentCoverage"],65);assert_eq!(best["unservedStudents"],0);
  let assignments=best["assignments"].as_array().unwrap();
  assert_eq!(assignments.len(),2);
  assert_eq!(assignments.iter().map(|x|x["assignment"]["sizing"]["roomCapacity"].as_i64().unwrap()).sum::<i64>(),67);
  let mut altered=request.clone();altered["targets"][0]["fitRooms"]=json!(false);
  post!("/scoped/v1/plan/apply",json!({"plan":altered,"proposal":best["proposal"]})).assert_status(409);
  let body=json!({"plan":request,"proposal":best["proposal"]});
  let applied=post!("/scoped/v1/plan/apply",body.clone());applied.assert_ok();
  post!("/scoped/v1/plan/apply",body).assert_status(409);
  let read=post!("/scoped/v1/demand/page",json!({"stamp":stamp(rev+4,fr+4),"limit":10,"after":null}));read.assert_ok();
  if shared{
   let items=read.json()["items"].as_array().unwrap().iter().map(|x|x["knownSeats"].as_i64().unwrap()).collect::<BTreeSet<_>>();
   assert_eq!(items,BTreeSet::from([45,95]));
   assert!(assignments.iter().all(|a|a["assignment"]["sizing"]["shares"].as_array().unwrap().len()==2));
  }else{assert_eq!(read.json()["items"][0]["knownSeats"],140);}
  assert_eq!(db.query("SELECT sum(capacity) FROM scoped_offerings").scalar::<i64>().await?,Some(140));
  db.close().await;return Ok(())
 }
 let auto=plan(rev,fr,json!([{"offering":templates[0],"newGroups":12,"autoDemand":true}]));
 let auto_preview=post!("/scoped/v1/plan/preview",auto);auto_preview.assert_ok();let av=auto_preview.json();assert_eq!(av["targets"].as_array().unwrap().len(),1);assert_eq!(av["targets"][0]["headcountBudgets"][0]["remainingStudents"],25);assert_eq!(av["proposals"][0]["studentCoverage"],25);
 let batch=plan(rev,fr,json!([{"offering":templates[0],"newGroups":2},{"offering":templates[1],"newGroups":2}]));
 let preview=post!("/scoped/v1/plan/preview",batch.clone());preview.assert_ok();let v=preview.json();let best=&v["proposals"][0];
 assert_eq!(best["assignments"].as_array().unwrap().len(),1);assert_eq!(best["assignments"][0]["template"],templates[0]);assert_eq!(best["studentCoverage"],25);assert_eq!(best["studentSurplusSeats"],5);
 let body=json!({"plan":batch,"proposal":best["proposal"]});
 let applied=post!("/scoped/v1/plan/apply",body.clone());applied.assert_ok();assert_eq!(applied.json()["createdOfferings"].as_array().unwrap().len(),1);rev+=2;fr+=2;
 post!("/scoped/v1/plan/apply",body).assert_status(409);
 let read=post!("/scoped/v1/demand/page",json!({"stamp":stamp(rev,fr),"limit":10,"after":null}));read.assert_ok();assert_eq!(read.json()["items"][0]["knownSeats"],105);assert_eq!(read.json()["items"][0]["remainingStudents"],0);assert_eq!(read.json()["items"][0]["requestedStudents"],100);
 let done=post!("/scoped/v1/plan/preview",plan(rev,fr,json!([{"offering":templates[0],"newGroups":12,"autoDemand":true}])));done.assert_ok();assert_eq!(done.json()["proposals"],json!([]));assert_eq!(done.json()["targets"][0]["reason"],"no-remaining-demand");
 db.close().await;Ok(())
}
