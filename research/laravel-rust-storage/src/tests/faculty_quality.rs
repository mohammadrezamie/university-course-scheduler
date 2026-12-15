// Pure synthetic quality contract, not an authorized evaluation store or planner.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
#[derive(Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct Criterion{id:String,weight:f64,min:f64,max:f64,min_samples:i64,#[serde(default)]approved:bool}
#[derive(Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct Aggregate{instructor:String,course:String,criterion:String,term:String,source:String,mean:Option<f64>,sample_count:i64,verified:bool}
#[derive(Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct Policy{criteria:Vec<Criterion>,aggregates:Vec<Aggregate>,terms:Vec<String>,sources:Vec<String>,#[serde(default)]demo:bool,#[serde(default)]approved:bool,#[serde(default)]allow_estimates:bool}
type Key=(String,String,String,String,String);
struct Model<'a>{policy:&'a Policy,rows:BTreeMap<Key,usize>,courses:BTreeMap<String,BTreeSet<String>>,total:f64}
struct Direct{score:Option<f64>,chosen:Vec<Value>}
struct Effective{score:Option<f64>,status:&'static str}
fn text(x:&str)->bool{!x.trim().is_empty()}
fn key(i:&str,c:&str,k:&str,t:&str,s:&str)->Key{(i.into(),c.into(),k.into(),t.into(),s.into())}
impl<'a> Model<'a>{
 fn new(p:&'a Policy)->Result<Self,&'static str>{
  if (!p.demo&&!p.approved)||p.criteria.is_empty()||p.terms.is_empty()||p.sources.is_empty()||p.terms.iter().chain(&p.sources).any(|s|!text(s)){return Err("policy")}
  let mut by_id=BTreeMap::new();let mut total=0.0;
  for c in &p.criteria{
   if !text(&c.id)||!c.weight.is_finite()||c.weight<0.0||!c.min.is_finite()||!c.max.is_finite()||c.max<=c.min||!(1..=MAX_REV).contains(&c.min_samples)||(!p.demo&&!c.approved)||by_id.insert(c.id.as_str(),c).is_some(){return Err("criterion")}
   total+=c.weight;
  }
  if !total.is_finite()||total<=0.0{return Err("weight")}
  let mut rows=BTreeMap::new();let mut courses:BTreeMap<String,BTreeSet<String>>=BTreeMap::new();
  for (n,a) in p.aggregates.iter().enumerate(){
   let c=by_id.get(a.criterion.as_str()).ok_or("criterion")?;
   if [&a.instructor,&a.course,&a.term,&a.source].iter().any(|s|!text(s))||!(0..=MAX_REV).contains(&a.sample_count)||a.mean.is_some_and(|v|!v.is_finite()||v<c.min||v>c.max||a.sample_count==0){return Err("aggregate")}
   if rows.insert(key(&a.instructor,&a.course,&a.criterion,&a.term,&a.source),n).is_some(){return Err("duplicate")}
   courses.entry(a.instructor.clone()).or_default().insert(a.course.clone());
  }
  Ok(Self{policy:p,rows,courses,total})
 }
 fn direct(&self,instructor:&str,course:&str)->Direct{
  let mut sum=0.0;let mut chosen=Vec::new();let mut missing=false;
  for c in self.policy.criteria.iter().filter(|c|c.weight>0.0){
   let mut pick=None;
   'priority: for t in &self.policy.terms{for s in &self.policy.sources{
    if let Some(n)=self.rows.get(&key(instructor,course,&c.id,t,s)){
     let a=&self.policy.aggregates[*n];
     if a.verified&&a.sample_count>=c.min_samples&&a.mean.is_some(){pick=Some(a);break 'priority}
    }
   }}
   if let Some(a)=pick{sum+=100.0*(a.mean.expect("known")-c.min)/(c.max-c.min)*c.weight;chosen.push(json!([c.id,a.term,a.source,a.sample_count]));}else{missing=true;}
  }
  Direct{score:if missing{None}else{Some(sum/self.total)},chosen}
 }
 fn overall(&self,instructor:&str)->(Option<f64>,usize){
  let values:Vec<f64>=self.courses.get(instructor).into_iter().flatten().filter_map(|c|self.direct(instructor,c).score).collect();
  let n=values.len();(if n==0{None}else{Some(values.iter().sum::<f64>()/n as f64)},n)
 }
 fn effective(&self,instructor:&str,course:&str)->Effective{
  if let Some(v)=self.direct(instructor,course).score{return Effective{score:Some(v),status:"measured"}}
  let (v,_)=self.overall(instructor);
  if self.policy.allow_estimates&&v.is_some(){Effective{score:v,status:"estimated"}}else{Effective{score:None,status:"unknown"}}
 }
}
// Immutable manual assessment policy; editable defaults must not retroactively alter scores.
pub(super) fn manual_score(scores:&std::collections::BTreeMap<String,Option<i64>>)->Result<Option<f64>,&'static str>{
 let policy:Value=serde_json::from_str(include_str!("../../../../contracts/faculty-quality/v1/manual-policy.json")).map_err(|_|"policy")?;
 if policy["id"]!="research-manual-100-v1"||policy["scale"]!=json!({"min":0,"max":100,"step":1}){return Err("policy")}
 let criteria=policy["criteria"].as_array().ok_or("criteria")?;
 if scores.len()!=criteria.len(){return Err("criteria")}
 let mut total=0_i64;let mut weighted=0_i64;let mut complete=true;
 for c in criteria{
  let id=c["id"].as_str().ok_or("criterion")?;let weight=c["weight"].as_i64().ok_or("weight")?;
  total+=weight;
  match scores.get(id).ok_or("missing criterion")?{
   Some(v) if (0..=100).contains(v)=>weighted+=v*weight,
   Some(_)=>return Err("score outside normalized scale"),
   None=>complete=false,
  }
 }
 if total!=100{return Err("weights")}
 Ok(if complete{Some(weighted as f64/total as f64)}else{None})
}
#[test]
fn immutable_manual_policy_exact_defaults(){
 let policy:Value=serde_json::from_str(include_str!("../../../../contracts/faculty-quality/v1/manual-policy.json")).unwrap();
 assert_eq!(policy["criteria"],json!([{"id":"K01","weight":30},{"id":"K02","weight":25},{"id":"K03","weight":15},{"id":"K04","weight":15},{"id":"K05","weight":5},{"id":"K06","weight":10}]));
 let defaults:Value=serde_json::from_str(include_str!("../../../../examples/default-quality-weights.json")).unwrap();
 let initial=defaults["criteria"].as_array().unwrap().iter().map(|c|json!({"id":c["id"],"weight":c["weight"]})).collect::<Vec<_>>();
 assert_eq!(policy["criteria"],json!(initial));
 let scores=(1..=6).map(|i|(format!("K{i:02}"),Some(100))).collect::<std::collections::BTreeMap<_,_>>();
 assert_eq!(manual_score(&scores),Ok(Some(100.0)));
 let mut partial=scores.clone();partial.insert("K01".into(),None);
 assert_eq!(manual_score(&partial),Ok(None));
 partial.insert("K01".into(),Some(101));assert!(manual_score(&partial).is_err());
}
fn near(actual:Option<f64>,expected:&Value,case:&str){
 match(actual,expected.as_f64()){(None,None)=>assert!(expected.is_null(),"{case}"),(Some(a),Some(b))=>assert!((a-b).abs()<1e-9,"{case}: {a} != {b}"),_=>panic!("{case}: score presence differs")}
}
#[test]
fn shared_weighted_faculty_quality_cases()->laravel::Result<()>{
 let corpus:Value=serde_json::from_str(include_str!("../../../../contracts/faculty-quality/v1/cases.json"))?;
 let defaults:Value=serde_json::from_str(include_str!("../../../../examples/default-quality-weights.json"))?;
 let cases=corpus["cases"].as_array().expect("cases");
 let first=cases[0]["model"]["criteria"].as_array().expect("criteria");
 let expected=defaults["criteria"].as_array().expect("default criteria");
 assert_eq!(first.len(),expected.len());
 for (a,b) in first.iter().zip(expected){assert_eq!(a["id"],b["id"]);assert_eq!(a["weight"],b["weight"]);}
 let mut queries=0;
 for c in cases{
  let id=c["id"].as_str().expect("case id");
  let p:Policy=serde_json::from_value(c["model"].clone())?;
  let m=Model::new(&p);
  if c["reject"]==true{assert!(m.is_err(),"{id}");continue}
  let m=m.expect("valid policy");
  for q in c["queries"].as_array().expect("queries"){
   let i=q["instructor"].as_str().expect("instructor");let course=q["course"].as_str().expect("course");
   let d=m.direct(i,course);let (o,n)=m.overall(i);let e=m.effective(i,course);let x=&q["expected"];
   near(d.score,&x["direct"],id);near(o,&x["overall"],id);near(e.score,&x["effective"],id);
   assert_eq!(e.status,x["status"].as_str().expect("status"),"{id}");assert_eq!(n as u64,x["evaluatedCourses"].as_u64().expect("count"),"{id}");
   if let Some(chosen)=x.get("chosen"){assert_eq!(json!(d.chosen),*chosen,"{id}");}
   queries+=1;
  }
 }
 eprintln!("Faculty quality shared contract: {} cases, {} score queries.",cases.len(),queries);
 Ok(())
}
