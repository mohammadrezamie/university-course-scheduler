// Compile explicit calendar rules into the existing authoritative policy templates.
// No institutional defaults, network access, database writes or alternate solver.
use super::{Template,Segment,Break};
use serde::{Deserialize,Serialize};
use std::collections::BTreeSet;

#[derive(Clone,Debug,Deserialize,Serialize,PartialEq,Eq,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct Generation{
 days:Vec<Day>,rules:Vec<Rule>,
 #[serde(default,skip_serializing_if="Option::is_none")] minimum_session_gap:Option<i64>
}
#[derive(Clone,Debug,Deserialize,Serialize,PartialEq,Eq,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Day{day:i64,start_minute:i64,end_minute:i64,breaks:Vec<CalendarBreak>}
#[derive(Clone,Debug,Deserialize,Serialize,PartialEq,Eq,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CalendarBreak{start_minute:i64,end_minute:i64,kind:String}
#[derive(Clone,Debug,Deserialize,Serialize,PartialEq,Eq,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Start{day:i64,minute:i64}
#[derive(Clone,Debug,Deserialize,Serialize,PartialEq,Eq,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Pause{after_teaching_minutes:i64,minutes:i64}
#[derive(Clone,Debug,Deserialize,Serialize,PartialEq,Eq,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Rule{
 theory100:i64,practical100:i64,
 #[serde(default,skip_serializing_if="Option::is_none")] category:Option<String>,
 #[serde(default,skip_serializing_if="Option::is_none")] minutes_per_theory_credit:Option<i64>,
 #[serde(default,skip_serializing_if="Option::is_none")] minutes_per_practical_credit:Option<i64>,
 theory_minutes:Option<i64>,practical_minutes:Option<i64>,
 mode:String,break_behavior:String,spacing_minutes:i64,
 days:Vec<i64>,starts:Vec<Start>,excluded_starts:Vec<Start>,pauses:Vec<Pause>
}
fn ensure(ok:bool)->laravel::Result<()>{laravel::abort_unless(ok,422)?;Ok(())}
fn interval(start:i64,end:i64)->bool{0<=start&&start<end&&end<=1440}
fn useful(credit:i64,rate:i64,override_minutes:Option<i64>)->Option<i64>{
 if !(0..=1_000_000).contains(&credit)||!(1..=1440).contains(&rate){return None}
 let product=credit*rate;
 let minutes=override_minutes.or_else(||(product%100==0).then_some(product/100))?;
 ((credit==0&&minutes==0)||(credit>0&&(1..=1440).contains(&minutes))).then_some(minutes)
}
impl Generation{
 pub(super) fn minimum_gap(&self)->i64{self.minimum_session_gap.unwrap_or(0)}
 pub(super) fn useful_minutes(&self,t:i64,p:i64,category:Option<&str>,rt:i64,rp:i64)->Option<(i64,i64)>{
  let r=self.rules.iter().find(|r|(r.theory100,r.practical100,r.category.as_deref())==(t,p,category))?;
  Some((useful(t,r.minutes_per_theory_credit.unwrap_or(rt),r.theory_minutes)?,useful(p,r.minutes_per_practical_credit.unwrap_or(rp),r.practical_minutes)?))
 }
}
// Intervals are half-open. A class reserves the full occupied interval,
// including internal and public pauses. No teaching minute is counted twice.
fn slot(day:&Day,r:&Rule,start:i64,t:i64,p:i64)->Option<Template>{
 if start<day.start_minute||start>=day.end_minute{return None}
 let mut at=start;let mut taught=0;let total=t+p;
 let mut segments:Vec<Segment>=Vec::new();let mut gaps=Vec::new();let mut gap_start=None;let mut pause_index=0;let mut internal_until=at;
 while taught<total{
  if at>=day.end_minute{return None}
  if let Some(pause)=r.pauses.get(pause_index){
   if pause.after_teaching_minutes==taught{internal_until=at+pause.minutes;pause_index+=1;}
  }
  let hard=day.breaks.iter().any(|b|b.kind=="prohibited"&&b.start_minute<=at&&at<b.end_minute);
  if hard{return None}
  let public=day.breaks.iter().any(|b|b.kind!="prohibited"&&b.start_minute<=at&&at<b.end_minute&&(b.kind!="optional"||r.break_behavior!="continue"));
  let internal=at<internal_until;
  if public&&!internal&&r.break_behavior!="split"{return None}
  if public||internal{
   if taught==0{return None}
   if gap_start.is_none(){gap_start=Some(at)}
   at+=1;continue
  }
  if let Some(s)=gap_start.take(){gaps.push(Break{start_minute:s,end_minute:at});}
  let kind=if taught<t{"theory"}else{"practical"};
  if let Some(last)=segments.last_mut(){
   if last.kind==kind&&last.end_minute==at{last.end_minute+=1;}
   else{segments.push(Segment{start_minute:at,end_minute:at+1,kind:kind.into()});}
  }else{segments.push(Segment{start_minute:at,end_minute:at+1,kind:kind.into()});}
  taught+=1;at+=1;
  if segments.len()>20||gaps.len()>19{return None}
 }
 Some(Template{day:day.day,start_minute:start,end_minute:at,theory100:r.theory100,practical100:r.practical100,category:r.category.clone(),segments,breaks:gaps})
}
fn excluded(r:&Rule,day:i64,start:i64)->bool{r.excluded_starts.iter().any(|s|s.day==day&&s.minute==start)}
fn try_manual(day:&Day,r:&Rule,start:i64,t:i64,p:i64)->Option<Template>{
 if let Some(v)=slot(day,r,start,t,p){return Some(v)}
 if r.break_behavior!="shift"{return None}
 // Shift only to the end of an actual declared break; never invent a slot
 // at an arbitrary minute. The preview exposes the resulting exact interval.
 let mut ends=day.breaks.iter().filter(|b|b.end_minute>start).map(|b|b.end_minute).collect::<Vec<_>>();
 ends.sort_unstable();ends.dedup();
 ends.into_iter().find_map(|s|slot(day,r,s,t,p))
}
pub(super) fn compile(g:&Generation,rt:i64,rp:i64)->laravel::Result<Vec<Template>>{
 ensure((1..=7).contains(&g.days.len())&&(1..=100).contains(&g.rules.len())&&g.minimum_session_gap.is_none_or(|n|(0..=1440).contains(&n)))?;
 let mut days=BTreeSet::new();
 for d in &g.days{
  ensure((0..=6).contains(&d.day)&&days.insert(d.day)&&interval(d.start_minute,d.end_minute)&&d.breaks.len()<=32)?;
  let mut previous=d.start_minute;
  for b in &d.breaks{
   ensure(interval(b.start_minute,b.end_minute)&&b.start_minute>=previous&&b.end_minute<=d.end_minute&&matches!(b.kind.as_str(),"protected"|"optional"|"prohibited"))?;
   previous=b.end_minute;
  }
 }
 let mut signatures=BTreeSet::new();let mut out=Vec::new();
 for r in &g.rules{
  ensure(r.category.as_ref().is_none_or(|c|super::super::choices::category_valid(c)))?;
  // A categorized practical component cannot silently inherit the generic
  // practical rate. The manager must explicitly supply its rate or total.
  ensure(r.category.is_none()||((r.practical100==0||r.minutes_per_practical_credit.is_some()||r.practical_minutes.is_some())&&(r.theory100==0||r.practical100>0||r.minutes_per_theory_credit.is_some()||r.theory_minutes.is_some())))?;
  let t=useful(r.theory100,r.minutes_per_theory_credit.unwrap_or(rt),r.theory_minutes);let p=useful(r.practical100,r.minutes_per_practical_credit.unwrap_or(rp),r.practical_minutes);
  ensure(t.is_some()&&p.is_some())?;let (t,p)=(t.unwrap(),p.unwrap());let total=t+p;
  ensure(total>0&&total<=1440&&signatures.insert((r.theory100,r.practical100,r.category.as_deref()))&&matches!(r.mode.as_str(),"auto"|"manual"|"mixed")&&matches!(r.break_behavior.as_str(),"split"|"reject"|"shift"|"continue")&&(0..=1440).contains(&r.spacing_minutes)&&!r.days.is_empty()&&r.days.len()<=7&&r.starts.len()<=200&&r.excluded_starts.len()<=200&&r.pauses.len()<=19)?;
  let rd=r.days.iter().copied().collect::<BTreeSet<_>>();
  ensure(rd.len()==r.days.len()&&rd.is_subset(&days))?;
  let mut previous=0;
  for pause in &r.pauses{ensure(previous<pause.after_teaching_minutes&&pause.after_teaching_minutes<total&&(1..=1440).contains(&pause.minutes))?;previous=pause.after_teaching_minutes;}
  for starts in [&r.starts,&r.excluded_starts]{
   let mut seen=BTreeSet::new();
   for s in starts{
    ensure(rd.contains(&s.day)&&seen.insert((s.day,s.minute))&&g.days.iter().any(|d|d.day==s.day&&d.start_minute<=s.minute&&s.minute<d.end_minute))?;
   }
  }
  ensure((r.mode!="auto"||r.starts.is_empty())&&(r.mode!="manual"||!r.starts.is_empty()))?;
  let mut unique=BTreeSet::new();let mut result=Vec::new();
  for d in g.days.iter().filter(|d|rd.contains(&d.day)){
   if r.mode!="manual"{
    let mut at=d.start_minute;
    while at<d.end_minute{
     // On failure move only to an actual break boundary. Remaining short
     // windows are left empty; never stretch the useful duration.
     if let Some(v)=slot(d,r,at,t,p){
      at=v.end_minute+r.spacing_minutes;
      if !excluded(r,d.day,v.start_minute)&&unique.insert((v.day,v.start_minute,v.end_minute)){result.push(v);}
     }else{
      let next=d.breaks.iter().filter(|b|b.end_minute>at).map(|b|b.end_minute).min();
      let Some(next)=next else{break};at=next;
     }
     ensure(result.len()<=200)?;
    }
   }
   for start in r.starts.iter().filter(|s|s.day==d.day){
    if excluded(r,d.day,start.minute){continue}
    let v=try_manual(d,r,start.minute,t,p);ensure(v.is_some())?;let v=v.unwrap();
    if !excluded(r,d.day,v.start_minute)&&unique.insert((v.day,v.start_minute,v.end_minute)){result.push(v);}
    ensure(result.len()<=200)?;
   }
  }
  ensure(!result.is_empty()&&out.len()+result.len()<=200)?;
  out.extend(result);
 }
 out.sort_by(|a,b|(a.day,a.start_minute,a.end_minute,a.theory100,a.practical100,&a.category).cmp(&(b.day,b.start_minute,b.end_minute,b.theory100,b.practical100,&b.category)));
 Ok(out)
}

#[cfg(test)]
mod tests{
 use super::*;
 use serde_json::json;
 fn parse_generation(v:serde_json::Value)->Generation{serde_json::from_value(v).unwrap()}
 fn rule(t:i64,p:i64,mode:&str,behavior:&str)->serde_json::Value{json!({"theory100":t,"practical100":p,"theoryMinutes":null,"practicalMinutes":null,"mode":mode,"breakBehavior":behavior,"spacingMinutes":0,"days":[0],"starts":[],"excludedStarts":[],"pauses":[]})}
 fn sample(rules:Vec<serde_json::Value>)->Generation{parse_generation(json!({"days":[{"day":0,"startMinute":480,"endMinute":1160,"breaks":[{"startMinute":730,"endMinute":760,"kind":"protected"}]}],"rules":rules}))}
 fn pairs(templates:&[Template])->Vec<(i64,i64)>{templates.iter().map(|t|(t.start_minute,t.end_minute)).collect()}
 #[test]
 fn synthetic_sample_and_independent_standard_starts(){
  let one=compile(&sample(vec![rule(100,0,"auto","split")]),50,100).unwrap();
  assert_eq!(pairs(&one),vec![(480,530),(530,580),(580,630),(630,680),(680,730),(760,810),(810,860),(860,910),(910,960),(960,1010),(1010,1060),(1060,1110),(1110,1160)]);
  let mut two=rule(200,0,"manual","split");
  two["starts"]=json!([480,580,680,860,960,1060].map(|minute|json!({"day":0,"minute":minute})));
  let two=compile(&sample(vec![two]),50,100).unwrap();
  assert_eq!(pairs(&two),vec![(480,580),(580,680),(680,810),(860,960),(960,1060),(1060,1160)]);
  assert_eq!(two[2].breaks[0].start_minute,730);assert_eq!(two[2].breaks[0].end_minute,760);
  let three=compile(&sample(vec![rule(300,0,"auto","split")]),50,100).unwrap();
  assert_eq!(pairs(&three),vec![(480,630),(630,810),(810,960),(960,1110)]);
  let four=compile(&sample(vec![rule(400,0,"auto","split")]),50,100).unwrap();
  assert!(four.iter().all(|x|x.segments.iter().map(|s|s.end_minute-s.start_minute).sum::<i64>()==200));
 }
 #[test]
 fn fractional_mixed_and_pause_union(){
  let mut r=rule(50,50,"manual","split");r["starts"]=json!([{"day":0,"minute":700}]);
  r["pauses"]=json!([{"afterTeachingMinutes":25,"minutes":20}]);
  let slots=compile(&sample(vec![r]),50,100).unwrap();
  assert_eq!(pairs(&slots),vec![(700,810)]);assert_eq!(slots[0].breaks.len(),1);
  assert_eq!((slots[0].breaks[0].start_minute,slots[0].breaks[0].end_minute),(725,760));
  assert_eq!(slots[0].segments.iter().map(|s|s.end_minute-s.start_minute).sum::<i64>(),75);
  assert_eq!(slots[0].segments[0].kind,"theory");assert_eq!(slots[0].segments[1].kind,"practical");
 }
 #[test]
 fn multiple_breaks_and_different_weekday_windows(){
  let mut r=rule(0,200,"manual","split");r["days"]=json!([0,2]);r["starts"]=json!([{"day":0,"minute":480},{"day":2,"minute":600}]);
  let g=parse_generation(json!({"days":[{"day":0,"startMinute":480,"endMinute":780,"breaks":[{"startMinute":530,"endMinute":545,"kind":"protected"},{"startMinute":600,"endMinute":620,"kind":"protected"}]},{"day":2,"startMinute":600,"endMinute":900,"breaks":[]}],"rules":[r]}));
  let slots=compile(&g,50,100).unwrap();assert_eq!(pairs(&slots),vec![(480,715),(600,800)]);
  assert_eq!(slots[0].breaks.len(),2);assert!(slots[1].breaks.is_empty());
  assert!(slots.iter().all(|s|s.segments.iter().map(|x|x.end_minute-x.start_minute).sum::<i64>()==200));
 }
 #[test]
 fn categorized_practical_rates_are_independent_and_explicit(){
  let mut lab=rule(0,50,"manual","split");lab["category"]=json!("laboratory");lab["minutesPerPracticalCredit"]=json!(100);lab["starts"]=json!([{"day":0,"minute":480}]);
  let mut workshop=lab.clone();workshop["category"]=json!("workshop");workshop["minutesPerPracticalCredit"]=json!(160);
  let mut ordinary=lab.clone();ordinary.as_object_mut().unwrap().remove("category");ordinary.as_object_mut().unwrap().remove("minutesPerPracticalCredit");
  let g=sample(vec![lab.clone(),workshop,ordinary]);
  let slots=compile(&g,50,120).unwrap();
  assert_eq!(pairs(&slots),vec![(480,530),(480,540),(480,560)]);
  assert_eq!(slots[0].category.as_deref(),Some("laboratory"));assert_eq!(slots[1].category,None);assert_eq!(slots[2].category.as_deref(),Some("workshop"));
  lab.as_object_mut().unwrap().remove("minutesPerPracticalCredit");
  assert!(compile(&sample(vec![lab]),50,120).is_err());
 }
 #[test]
 fn protected_and_prohibited_pause_boundaries_and_exact_fractional_minutes(){
  let mut r=rule(100,0,"manual","split");
  r["starts"]=json!([{"day":0,"minute":700}]);
  r["pauses"]=json!([{"afterTeachingMinutes":30,"minutes":30}]);
  let mut g=sample(vec![r]);
  let slots=compile(&g,50,100).unwrap();
  assert_eq!(pairs(&slots),vec![(700,780)]);
  assert_eq!((slots[0].breaks[0].start_minute,slots[0].breaks[0].end_minute),(730,760));
  // An internal pause cannot reserve a prohibited interval.
  g.days[0].breaks[0].kind="prohibited".into();
  assert!(compile(&g,50,100).is_err());
  // Half-open boundary: ending at the prohibited start is allowed.
  let mut boundary=rule(100,0,"manual","reject");
  boundary["starts"]=json!([{"day":0,"minute":680}]);
  g.rules=vec![serde_json::from_value(boundary).unwrap()];
  assert_eq!(pairs(&compile(&g,50,100).unwrap()),vec![(680,730)]);
  // Fractional credits with a nonintegral minute result need explicit approval.
  let mut fraction=rule(25,0,"manual","split");
  fraction["starts"]=json!([{"day":0,"minute":480}]);
  assert!(compile(&sample(vec![fraction.clone()]),50,100).is_err());
  fraction["theoryMinutes"]=json!(13);
  assert_eq!(pairs(&compile(&sample(vec![fraction]),50,100).unwrap()),vec![(480,493)]);
 }
 #[test]
 fn independent_calendars_exclusions_overrides_and_rejection(){
  let mut r=rule(150,0,"mixed","reject");r["starts"]=json!([{"day":0,"minute":560}]);r["excludedStarts"]=json!([{"day":0,"minute":480}]);r["theoryMinutes"]=json!(65);r["spacingMinutes"]=json!(10);
  let g=parse_generation(json!({"days":[{"day":0,"startMinute":480,"endMinute":660,"breaks":[]}],"rules":[r]}));
  assert_eq!(pairs(&compile(&g,60,120).unwrap()),vec![(555,620),(560,625)]);
  let mut bad=rule(100,0,"manual","reject");bad["starts"]=json!([{"day":0,"minute":700}]);assert!(compile(&sample(vec![bad]),50,100).is_err());
  let mut late=rule(400,0,"manual","split");late["starts"]=json!([{"day":0,"minute":1100}]);assert!(compile(&sample(vec![late]),50,100).is_err());
  let mut shift=rule(200,0,"manual","shift");shift["starts"]=json!([{"day":0,"minute":700}]);assert_eq!(pairs(&compile(&sample(vec![shift]),50,100).unwrap()),vec![(760,860)]);
  let mut continuous=rule(200,0,"manual","continue");continuous["starts"]=json!([{"day":0,"minute":700}]);let mut g=sample(vec![continuous]);assert!(compile(&g,50,100).is_err());g.days[0].breaks[0].kind="optional".into();assert_eq!(pairs(&compile(&g,50,100).unwrap()),vec![(700,800)]);g.days[0].breaks[0].kind="prohibited".into();assert!(compile(&g,50,100).is_err());
 }
}
