// Synthetic policy candidate: exact weekly teaching segments, workload and explicit cohort links.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::{FileRevision,SessionCreate};
#[path="policy_generation.rs"]
mod generation;
pub(super) type Course=(String,String);
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Segment{start_minute:i64,end_minute:i64,kind:String}
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Break{start_minute:i64,end_minute:i64}
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct Template{
 day:i64,start_minute:i64,end_minute:i64,theory100:i64,practical100:i64,
 #[serde(default,skip_serializing_if="Option::is_none")] category:Option<String>,segments:Vec<Segment>,breaks:Vec<Break>
}
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq)]
#[serde(deny_unknown_fields)]
struct Cohort{file:String,course:String,cohort:String,mode:String}
// These are local snapshots of documented defaults, never grants or global policy writes.
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct RateLayer {
 reference:String, theory:Option<i64>, practice:Option<i64>
}
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct RateHierarchy {
 institution:RateLayer, unit:RateLayer, faculty:RateLayer, group:RateLayer
}
impl RateHierarchy {
 fn effective(&self)->laravel::Result<(i64,i64)>{
  // Both roots are mandatory. Validate shadowed values as well as effective ones.
  laravel::abort_unless(self.institution.theory.is_some()&&self.institution.practice.is_some(),422)?;
  let mut theory=self.institution.theory.expect("required root theory rate");
  let mut practice=self.institution.practice.expect("required root practical rate");
  for layer in [&self.institution,&self.unit,&self.faculty,&self.group]{
   laravel::abort_unless(label(&layer.reference)?==layer.reference,422)?;
   theory=layer.theory.unwrap_or(theory);
   practice=layer.practice.unwrap_or(practice);
   laravel::abort_unless((1..=1440).contains(&theory)&&(1..=1440).contains(&practice),422)?;
  }
  Ok((theory,practice))
 }
}
#[derive(Clone,Deserialize,Serialize,laravel::validation::Validate,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Config{
 evidence_reference:String,minutes_per_theory_credit:i64,minutes_per_practical_credit:i64,
 require_known_credit_cap:bool,minimum_direct_quality:Option<i64>,templates:Vec<Template>,cohorts:Vec<Cohort>,
 #[serde(default,skip_serializing_if="Option::is_none")] generation:Option<generation::Generation>,
 #[serde(default,skip_serializing_if="Option::is_none")] rate_hierarchy:Option<RateHierarchy>
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Save{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,expected_policy_revision:i64,files:Vec<FileRevision>,policy:Config,#[serde(default)] review_digest:Option<String>,#[serde(default)] confirmed:bool}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Read{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64}
pub(super) struct Policy{pub(super) revision:i64,config:Config,cohorts:BTreeMap<Course,BTreeMap<String,bool>>}
#[derive(Clone)]
pub(super) struct Fact{
 pub(super) session:String,pub(super) instructor_file:String,pub(super) offering:String,pub(super) component:String,pub(super) instructor:String,pub(super) room:String,pub(super) day:i64,pub(super) start:i64,pub(super) end:i64,pub(super) credits:i64,pub(super) courses:Vec<Course>
}
fn valid_template(t:&Template,c:&Config)->bool{
 if !(0..=6).contains(&t.day)||t.start_minute<0||t.end_minute>1440||t.start_minute>=t.end_minute||
 !(0..=1_000_000).contains(&t.theory100)||!(0..=1_000_000).contains(&t.practical100)||t.theory100+t.practical100==0||
 t.segments.is_empty()||t.segments.len()>20||t.breaks.len()>19{return false}
 let mut theory=0;let mut practical=0;let mut at=t.start_minute;let mut gaps=Vec::new();
 for s in &t.segments{
  if s.start_minute<at||s.end_minute<=s.start_minute||s.end_minute>t.end_minute{return false}
  if s.start_minute>at{gaps.push(Break{start_minute:at,end_minute:s.start_minute});}
  match s.kind.as_str(){"theory"=>theory+=s.end_minute-s.start_minute,"practical"=>practical+=s.end_minute-s.start_minute,_=>return false}
  at=s.end_minute;
 }
 let exact=if let Some(g)=&c.generation{g.useful_minutes(t.theory100,t.practical100,t.category.as_deref(),c.minutes_per_theory_credit,c.minutes_per_practical_credit)==Some((theory,practical))}else{
  t.category.is_none()&&theory*100==t.theory100*c.minutes_per_theory_credit&&practical*100==t.practical100*c.minutes_per_practical_credit
 };
 t.segments[0].start_minute==t.start_minute&&at==t.end_minute&&gaps==t.breaks&&exact
}
fn validate_rates(c:&Config)->laravel::Result<()>{
 if let Some(chain)=&c.rate_hierarchy{
  let effective=chain.effective()?;
  laravel::abort_unless(c.generation.is_some()&&effective==(c.minutes_per_theory_credit,c.minutes_per_practical_credit),422)?;
 }
 Ok(())
}
fn validate(c:&Config)->laravel::Result<()>{
 validate_rates(c)?;
 label(&c.evidence_reference)?;
 laravel::abort_unless((1..=1440).contains(&c.minutes_per_theory_credit)&&(1..=1440).contains(&c.minutes_per_practical_credit)&&c.minimum_direct_quality.is_none_or(|q|(0..=100).contains(&q))&&(1..=200).contains(&c.templates.len())&&c.cohorts.len()<=1000,422)?;
 if let Some(g)=&c.generation{laravel::abort_unless(generation::compile(g,c.minutes_per_theory_credit,c.minutes_per_practical_credit)?==c.templates,422)?;}
 let mut keys=BTreeSet::new();
 for t in &c.templates{laravel::abort_unless(valid_template(t,c)&&keys.insert((t.day,t.start_minute,t.end_minute,t.theory100,t.practical100,t.category.as_deref())),422)?;}
 let mut keys=BTreeSet::new();
 for l in &c.cohorts{label(&l.cohort)?;laravel::abort_unless(matches!(l.mode.as_str(),"hard"|"soft"|"none"|"pending")&&keys.insert((&l.file,&l.course,&l.cohort)),422)?;}
 Ok(())
}
impl Policy{
 fn new(revision:i64,config:Config)->Self{
  let mut cohorts:BTreeMap<Course,BTreeMap<String,bool>>=BTreeMap::new();
  for l in &config.cohorts{if matches!(l.mode.as_str(),"hard"|"soft"){cohorts.entry((l.file.clone(),l.course.clone())).or_default().insert(l.cohort.clone(),l.mode=="hard");}}
  Self{revision,config,cohorts}
 }
 pub(super) fn template(&self,day:i64,start:i64,end:i64,signature:Option<(i64,i64)>,category:Option<&str>)->Option<&Template>{
  let (t,p)=signature?;self.config.templates.iter().find(|x|(x.day,x.start_minute,x.end_minute,x.theory100,x.practical100,x.category.as_deref())==(day,start,end,t,p,category))
 }
 // Use the existing course metadata, not client-supplied category labels.
 // Theory-only portions of a course with practical credits retain the
 // theory rule; other categorized components need an explicit matching rule.
 // Shared components must agree; multiple categories cannot be guessed.
 pub(super) async fn timing_category(&self,tx:&mut db::Transaction<'_>,space:&str,term:&str,courses:&[Course],signature:(i64,i64))->laravel::Result<Option<String>>{
  if self.config.generation.is_none(){return Ok(None)}
  let mut result:Option<Option<String>>=None;
  for (file,course) in courses{
   let row=tx.query("SELECT c.practical100,m.metadata FROM scoped_courses c LEFT JOIN scoped_course_meta m ON m.space=c.space AND m.term=c.term AND m.file=c.file AND m.course=c.id WHERE c.space=? AND c.term=? AND c.file=? AND c.id=?").bind(space).bind(term).bind(file).bind(course).select_one().await?;
   laravel::abort_unless(row.is_some(),409)?;let row=row.expect("course");
   let category=if signature.1==0&&row.try_get::<i64>("practical100")? > 0{None}else if let Some(raw)=row.try_get::<Option<String>>("metadata")?{
    let meta:Value=serde_json::from_str(&raw)?;
    let tags:Vec<String>=match meta.get("teachingCategories"){Some(v)=>serde_json::from_value(v.clone())?,None=>Vec::new()};
    laravel::abort_unless(tags.len()<=1&&tags.iter().all(|c|choices::category_valid(c)),422)?;tags.into_iter().next()
   }else{None};
   laravel::abort_unless(result.as_ref().is_none_or(|prior|prior==&category),422)?;
   result=Some(category);
  }
  laravel::abort_unless(result.is_some(),409)?;Ok(result.flatten())
 }
 pub(super) fn minimum_gap(&self)->i64{self.config.generation.as_ref().map_or(0,|g|g.minimum_gap())}
 pub(super) fn threshold(&self)->Option<i64>{self.config.minimum_direct_quality.map(|v|v*1000)}
 pub(super) fn credit_cap_ok(&self,cap:Option<i64>,used:i64)->bool{cap.map_or(!self.config.require_known_credit_cap,|v|used<=v)}
 pub(super) fn conflicts(&self,a:&[Course],b:&[Course])->(bool,bool){
  let mut hard=false;let mut soft=false;
  for x in a{
   let Some(xlinks)=self.cohorts.get(x)else{continue};
   for y in b{
    if x==y{continue}
    let Some(ylinks)=self.cohorts.get(y)else{continue};
    for (cohort,xhard) in xlinks{if let Some(yhard)=ylinks.get(cohort){if *xhard||*yhard{hard=true}else{soft=true}}}
   }
  }
  (hard,soft)
 }
 pub(super) fn evidence(&self,t:&Template,cap_known:bool,soft:usize)->Value{
  json!({"policyRevision":self.revision,"template":t,"teachingMinutes":t.segments.iter().map(|s|s.end_minute-s.start_minute).sum::<i64>(),"occupiedMinutes":t.end_minute-t.start_minute,"creditCapKnown":cap_known,"softCohortConflicts":soft,"syntheticOnly":true,"institutionApproved":false,"officialWorkloadChecked":false,"publicationAllowed":false})
 }
}
// One half-open interval predicate for manual, repair and automatic planning.
pub(super) fn intervals_conflict(a:(i64,i64,i64),b:(i64,i64,i64),gap:i64)->bool{a.0==b.0&&a.1<b.2+gap&&b.1<a.2+gap}
pub(super) fn overlaps(a:&Fact,b:&Fact)->bool{intervals_conflict((a.day,a.start,a.end),(b.day,b.start,b.end),0)}
fn fact_gap(a:&Fact,b:&Fact,p:&Policy)->bool{
 p.minimum_gap()>0&&!overlaps(a,b)&&intervals_conflict((a.day,a.start,a.end),(b.day,b.start,b.end),p.minimum_gap())&&
 (a.instructor==b.instructor||a.room==b.room||a.offering==b.offering||p.conflicts(&a.courses,&b.courses).0)
}
pub(super) async fn load(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str)->laravel::Result<Option<Policy>>{
 let row=tx.query("SELECT revision,body FROM scoped_teaching_policies WHERE space=? AND term=? AND context=? ORDER BY revision DESC LIMIT 1").bind(space).bind(term).bind(context).select_one().await?;
 if let Some(row)=row{
  let config:Config=serde_json::from_str(&row.try_get::<String>("body")?)?;validate(&config)?;
  Ok(Some(Policy::new(row.try_get("revision")?,config)))
 }else{Ok(None)}
}
// Bind the reviewed canonical proposal to its exact scoped revision and pins.
fn review_digest(input:&Save,files:&BTreeMap<String,i64>)->laravel::Result<String>{
 let canonical=json!({"schema":"teaching-policy-review-v1","space":input.space,"term":input.term,"context":input.context,"revision":input.expected_revision,"termRevision":input.expected_term_revision,"policyRevision":input.expected_policy_revision,"files":files,"policy":input.policy});
 Ok(digest(&serde_json::to_string(&canonical)?))
}
// Same Save payload as the existing editor, but with generation and an empty
// template array. Preview compiles a proposed policy, without creating a row.
pub(super) async fn compile_preview(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let mut input:Save=request.parse()?;
 laravel::abort_unless(input.policy.templates.is_empty()&&input.policy.generation.is_some()&&input.review_digest.is_none()&&!input.confirmed,422)?;
 let files=teaching::revisions(&input.files)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let mut required=BTreeSet::new();for row in rows{required.insert(row.try_get::<String>("file")?);}
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  teaching::check_files(tx,&input.space,&input.term,&files).await?;
  for c in &input.policy.cohorts{
   laravel::abort_unless(required.contains(&c.file)&&tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&c.file).bind(&c.course).select_one().await?.is_some(),404)?;
  }
  let old=load(tx,&input.space,&input.term,&input.context).await?;
  let rr=old.as_ref().map_or(0,|p|p.revision);
  laravel::abort_unless(rr==input.expected_policy_revision,409)?;
  laravel::abort_unless(old.as_ref().is_none_or(|p|p.config.rate_hierarchy.is_none()||input.policy.rate_hierarchy.is_some()),409)?;
  validate_rates(&input.policy)?;
  input.policy.templates=generation::compile(input.policy.generation.as_ref().expect("checked"),input.policy.minutes_per_theory_credit,input.policy.minutes_per_practical_credit)?;
  validate(&input.policy)?;
  let blocked=tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND cancelled=0 LIMIT 1").bind(&input.space).bind(&input.term).bind(&input.context).select_one().await?.is_some();
  let review=review_digest(&input,&files)?;
  Ok(json!({"revision":rev,"termRevision":tr,"policyRevision":rr,"policy":input.policy,"reviewDigest":review,"activationBlocked":blocked,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
// Recovery checks every stored policy revision, not just the current template.
pub(super) async fn validate_persisted(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let rows=tx.query("SELECT body FROM scoped_teaching_policies").select().await?;
 for row in rows{let config:Config=serde_json::from_str(&row.try_get::<String>("body")?)?;validate(&config)?;}
 Ok(())
}
pub(super) async fn save(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Save=request.parse()?;validate(&input.policy)?;
 let files=teaching::revisions(&input.files)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let mut required=BTreeSet::new();for row in rows{required.insert(row.try_get::<String>("file")?);}
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  let (before_files,after_files)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  for c in &input.policy.cohorts{
   laravel::abort_unless(required.contains(&c.file)&&tx.query("SELECT id FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&c.file).bind(&c.course).select_one().await?.is_some(),404)?;
  }
  let old=load(tx,&input.space,&input.term,&input.context).await?;let rr=old.as_ref().map_or(0,|p|p.revision);
  laravel::abort_unless(rr==input.expected_policy_revision&&rr<MAX_REV,409)?;
  laravel::abort_unless(old.as_ref().is_none_or(|p|p.config!=input.policy),422)?;
  // Never let an older client silently erase a configured calendar. Changes
  // to generated timing require explicit confirmation of the reviewed body.
  laravel::abort_unless(old.as_ref().is_none_or(|p|p.config.generation.is_none()||input.policy.generation.is_some()),409)?;
  laravel::abort_unless(old.as_ref().is_none_or(|p|p.config.rate_hierarchy.is_none()||input.policy.rate_hierarchy.is_some()),409)?;
  let timing_changed=old.as_ref().is_none_or(|p|p.config.rate_hierarchy!=input.policy.rate_hierarchy||p.config.generation!=input.policy.generation||p.config.templates!=input.policy.templates||p.config.minutes_per_theory_credit!=input.policy.minutes_per_theory_credit||p.config.minutes_per_practical_credit!=input.policy.minutes_per_practical_credit);
  if input.policy.generation.is_some()&&timing_changed{
   laravel::abort_unless(input.confirmed&&input.review_digest.as_deref()==Some(review_digest(&input,&files)?.as_str()),409)?;
  }
  // Never retroactively certify or silently reinterpret active historical drafts.
  laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND cancelled=0 LIMIT 1").bind(&input.space).bind(&input.term).bind(&input.context).select_one().await?.is_none(),409)?;
  tx.query("INSERT INTO scoped_teaching_policies VALUES(?,?,?,?,?)").bind(&input.space).bind(&input.term).bind(&input.context).bind(rr+1).bind(serde_json::to_string(&input.policy)?).insert().await?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  let before=old.map(|p|json!({"revision":p.revision,"policy":p.config}));let after=json!({"revision":rr+1,"policy":input.policy,"institutionApproved":false});
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"saveDraftTeachingPolicy",&input.context,json!({"files":before_files,"record":before}),json!({"files":after_files,"record":after})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after_files,"record":after,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Read=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let p=load(tx,&input.space,&input.term,&input.context).await?;
  Ok(json!({"revision":rev,"termRevision":tr,"record":p.map(|p|json!({"revision":p.revision,"policy":p.config,"institutionApproved":false})),"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn links(tx:&mut db::Transaction<'_>,space:&str,term:&str,offering:&str,component:&str)->laravel::Result<Vec<Course>>{
 let rows=tx.query("SELECT file,course FROM scoped_component_participations WHERE space=? AND term=? AND offering=? AND component=? ORDER BY file,course").bind(space).bind(term).bind(offering).bind(component).select().await?;
 let mut out=Vec::new();for row in rows{out.push((row.try_get("file")?,row.try_get("course")?));}
 laravel::abort_unless(!out.is_empty(),409)?;Ok(out)
}
pub(super) async fn active(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,p:&Policy)->laravel::Result<Vec<Fact>>{
 let rows=tx.query("SELECT s.id,s.instructor_file,s.offering,s.instructor,s.room,s.day,s.start_minute,s.end_minute,e.theory100,e.practical100,e.policy_revision,json_extract(e.body,'$.template.category') AS timing_category,c.component FROM scoped_draft_sessions s LEFT JOIN scoped_session_policy e ON e.space=s.space AND e.term=s.term AND e.context=s.context AND e.session=s.id AND e.evidence_revision=(SELECT max(v.evidence_revision) FROM scoped_session_policy v WHERE v.space=s.space AND v.term=s.term AND v.context=s.context AND v.session=s.id) LEFT JOIN scoped_session_components c ON c.space=s.space AND c.term=s.term AND c.context=s.context AND c.session=s.id WHERE s.space=? AND s.term=? AND s.context=? AND s.cancelled=0 ORDER BY s.id LIMIT 1001").bind(space).bind(term).bind(context).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;let mut out=Vec::new();
 for row in rows{
  let rr:Option<i64>=row.try_get("policy_revision")?;let c:Option<String>=row.try_get("component")?;
  laravel::abort_unless(rr==Some(p.revision)&&c.is_some(),409)?;
  let offering:String=row.try_get("offering")?;let component=c.expect("component");
  let courses=links(tx,space,term,&offering,&component).await?;
  let signature=(row.try_get::<i64>("theory100")?,row.try_get::<i64>("practical100")?);
  let category=p.timing_category(tx,space,term,&courses,signature).await?;
  laravel::abort_unless(row.try_get::<Option<String>>("timing_category")?==category&&p.template(row.try_get("day")?,row.try_get("start_minute")?,row.try_get("end_minute")?,Some(signature),category.as_deref()).is_some(),409)?;
  out.push(Fact{session:row.try_get("id")?,instructor_file:row.try_get("instructor_file")?,offering,component,instructor:row.try_get("instructor")?,room:row.try_get("room")?,day:row.try_get("day")?,start:row.try_get("start_minute")?,end:row.try_get("end_minute")?,credits:row.try_get::<i64>("theory100")?+row.try_get::<i64>("practical100")?,courses});
 }
 Ok(out)
}
// Recheck mutable evidence against active physical facts; do not rewrite historical session evidence.
pub(super) async fn review_active(tx:&mut db::Transaction<'_>,space:&str,term:&str,p:&Policy,facts:&[Fact])->laravel::Result<Vec<Value>>{
 let mut used=BTreeMap::<(String,String),i64>::new();
 for f in facts{*used.entry((f.instructor_file.clone(),f.instructor.clone())).or_default()+=f.credits;}
 let mut caps=BTreeMap::new();
 for key in used.keys(){
  let row=tx.query("SELECT max100 FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?").bind(space).bind(term).bind(&key.0).bind(&key.1).select_one().await?;
  laravel::abort_unless(row.is_some(),409)?;
  caps.insert(key.clone(),row.expect("instructor").try_get::<Option<i64>>("max100")?);
 }
 let mut direct=BTreeMap::<(String,String,String),Option<i64>>::new();
 let mut issues=Vec::new();
 for (index,f) in facts.iter().enumerate(){
  let key=(f.instructor_file.clone(),f.instructor.clone());let mut codes=BTreeSet::new();
  if !p.credit_cap_ok(caps[&key],used[&key]){codes.insert(if caps[&key].is_none(){"credit-cap-unknown"}else{"credit-cap-exceeded"});}
  if let Some(min)=p.threshold(){
   for (file,course) in &f.courses{
    if file!=&f.instructor_file{codes.insert("direct-quality-unknown");continue}
    let key=(file.clone(),f.instructor.clone(),course.clone());
    if !direct.contains_key(&key){
     let row=tx.query("SELECT scores FROM scoped_manual_evaluations WHERE space=? AND term=? AND file=? AND instructor=? AND course=? AND policy='research-manual-100-v1'").bind(space).bind(term).bind(file).bind(&f.instructor).bind(course).select_one().await?;
     let score=if let Some(row)=row{
      let scores:BTreeMap<String,Option<i64>>=serde_json::from_str(&row.try_get::<String>("scores")?)?;
      let v=crate::faculty_quality::manual_score(&scores);laravel::abort_unless(v.is_ok(),409)?;
      v.expect("score").map(|v|(v*1000.0).round() as i64)
     }else{None};
     direct.insert(key.clone(),score);
    }
    match direct[&key]{None=>{codes.insert("direct-quality-unknown");},Some(v) if v<min=>{codes.insert("direct-quality-below-threshold");},_=>{}}
   }
  }
  for (j,b) in facts.iter().enumerate(){
   if index==j{continue}
   if f.offering==b.offering&&f.component==b.component{codes.insert("duplicate-component");}
   if overlaps(f,b)&&p.conflicts(&f.courses,&b.courses).0{codes.insert("hard-cohort-overlap");}
   if fact_gap(f,b,p){codes.insert("minimum-session-gap");}
  }
  if !codes.is_empty(){issues.push(json!({"session":f.session,"codes":codes}));}
 }
 Ok(issues)
}
pub(super) async fn revalidate(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Read=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let Some(p)=load(tx,&input.space,&input.term,&input.context).await? else{return Ok(json!({"revision":rev,"termRevision":tr,"policyRevision":null,"valid":null,"checkedSessions":0,"issues":[],"publicationAllowed":false}))};
  let facts=active(tx,&input.space,&input.term,&input.context,&p).await?;
  let issues=review_active(tx,&input.space,&input.term,&p,&facts).await?;
  Ok(json!({"revision":rev,"termRevision":tr,"policyRevision":p.revision,"valid":issues.is_empty(),"checkedSessions":facts.len(),"issues":issues,"publicationAllowed":false}))
 }).await?;Ok(reply(v))
}
pub(super) async fn check_session(tx:&mut db::Transaction<'_>,i:&SessionCreate,rules_checked:bool,excluding:Option<&str>)->laravel::Result<Option<(i64,i64,i64,Value)>>{
 let Some(p)=load(tx,&i.space,&i.term,&i.context).await? else{return Ok(None)};
 laravel::abort_unless(rules_checked&&i.component.is_some(),422)?;
 let component=i.component.as_deref().expect("component");
 let row=tx.query("SELECT theory100,practical100 FROM scoped_offering_components WHERE space=? AND term=? AND offering=? AND id=?").bind(&i.space).bind(&i.term).bind(&i.offering).bind(component).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("component");let t:i64=row.try_get("theory100")?;let q:i64=row.try_get("practical100")?;
 let courses=links(tx,&i.space,&i.term,&i.offering,component).await?;
 let category=p.timing_category(tx,&i.space,&i.term,&courses,(t,q)).await?;
 let template=p.template(i.day,i.start_minute,i.end_minute,Some((t,q)),category.as_deref());
 laravel::abort_unless(template.is_some(),422)?;let template=template.expect("template");
 if let Some(threshold)=p.threshold(){
  for (file,course) in &courses{
   laravel::abort_unless(file==&i.instructor_file,422)?;
   let row=tx.query("SELECT scores FROM scoped_manual_evaluations WHERE space=? AND term=? AND file=? AND instructor=? AND course=? AND policy='research-manual-100-v1'").bind(&i.space).bind(&i.term).bind(file).bind(&i.instructor).bind(course).select_one().await?;
   laravel::abort_unless(row.is_some(),422)?;
   let scores:BTreeMap<String,Option<i64>>=serde_json::from_str(&row.expect("score").try_get::<String>("scores")?)?;
   let score=crate::faculty_quality::manual_score(&scores);
   laravel::abort_unless(score.ok().flatten().is_some_and(|v|(v*1000.0).round() as i64>=threshold),422)?;
  }
 }
 let cap=tx.query("SELECT max100 FROM scoped_instructors WHERE space=? AND term=? AND file=? AND id=?").bind(&i.space).bind(&i.term).bind(&i.instructor_file).bind(&i.instructor).select_one().await?.expect("instructor").try_get::<Option<i64>>("max100")?;
 let a=Fact{session:String::new(),instructor_file:i.instructor_file.clone(),offering:i.offering.clone(),component:component.to_owned(),instructor:i.instructor.clone(),room:i.room.clone(),day:i.day,start:i.start_minute,end:i.end_minute,credits:t+q,courses};
 let mut base=active(tx,&i.space,&i.term,&i.context,&p).await?;
 if let Some(id)=excluding{base.retain(|f|f.session!=id);}
 laravel::abort_unless(review_active(tx,&i.space,&i.term,&p,&base).await?.is_empty(),409)?;
 let mut used=a.credits;let mut soft=0;
 for b in &base{
  laravel::abort_unless(a.offering!=b.offering||a.component!=b.component,409)?;
  if a.instructor==b.instructor{used+=b.credits;}
  laravel::abort_unless(!fact_gap(&a,b,&p),409)?;
  if overlaps(&a,b){let (hard,warn)=p.conflicts(&a.courses,&b.courses);laravel::abort_unless(!hard,409)?;soft+=usize::from(warn);}
 }
 laravel::abort_unless(p.credit_cap_ok(cap,used),422)?;
 Ok(Some((p.revision,t,q,p.evidence(template,cap.is_some(),soft))))
}
pub(super) async fn evidence(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,session:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT body FROM scoped_session_policy WHERE space=? AND term=? AND context=? AND session=? ORDER BY evidence_revision DESC LIMIT 1").bind(space).bind(term).bind(context).bind(session).select_one().await?;
 Ok(if let Some(row)=row{serde_json::from_str(&row.try_get::<String>("body")?)?}else{Value::Null})
}
#[cfg(test)]
#[test]
fn minimum_session_separation_is_half_open_and_day_local(){
 assert!(!intervals_conflict((0,480,530),(0,530,580),0));
 assert!(intervals_conflict((0,480,530),(0,530,580),10));
 assert!(intervals_conflict((0,480,530),(0,539,580),10));
 assert!(!intervals_conflict((0,480,530),(0,540,580),10));
 assert!(!intervals_conflict((0,480,530),(1,530,580),10));
}
#[cfg(test)]
#[test]
fn exact_fractional_segments_and_cohort_modes(){
 let config:Config=serde_json::from_value(json!({"evidenceReference":"Synthetic","minutesPerTheoryCredit":50,"minutesPerPracticalCredit":100,"requireKnownCreditCap":true,"minimumDirectQuality":60,"templates":[{"day":0,"startMinute":630,"endMinute":785,"theory100":150,"practical100":50,"segments":[{"startMinute":630,"endMinute":705,"kind":"theory"},{"startMinute":735,"endMinute":785,"kind":"practical"}],"breaks":[{"startMinute":705,"endMinute":735}]}],"cohorts":[{"file":"a","course":"1","cohort":"C","mode":"hard"},{"file":"b","course":"2","cohort":"C","mode":"soft"},{"file":"a","course":"3","cohort":"D","mode":"soft"},{"file":"b","course":"4","cohort":"D","mode":"soft"},{"file":"b","course":"5","cohort":"C","mode":"pending"}]})).unwrap();
 assert!(valid_template(&config.templates[0],&config));let mut invalid=config.templates[0].clone();invalid.theory100=149;assert!(!valid_template(&invalid,&config));invalid=config.templates[0].clone();invalid.breaks.clear();assert!(!valid_template(&invalid,&config));
 let p=Policy::new(1,config);let c=|f:&str,c:&str|vec![(f.to_owned(),c.to_owned())];
 assert_eq!(p.conflicts(&c("a","1"),&c("b","2")),(true,false));assert_eq!(p.conflicts(&c("a","1"),&c("a","1")),(false,false));assert_eq!(p.conflicts(&c("a","3"),&c("b","4")),(false,true));assert_eq!(p.conflicts(&c("a","1"),&c("b","5")),(false,false));assert!(!p.credit_cap_ok(None,0));assert!(p.credit_cap_ok(Some(200),200));assert!(!p.credit_cap_ok(Some(199),200));
}

#[cfg(test)]
#[tokio::test]
async fn generated_policy_preview_is_scoped_read_only_and_exact()->laravel::Result<()>{
 generated_policy_scenario(false).await
}
#[cfg(test)]
#[tokio::test]
async fn inherited_rates_are_pinned_scoped_and_recoverable()->laravel::Result<()>{
 generated_policy_scenario(true).await
}
#[cfg(test)]
async fn generated_policy_scenario(inherited:bool)->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"Synthetic calendar A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"Synthetic calendar B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let t=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic term"}));t.assert_ok();let t=t.json()["id"].as_str().unwrap().to_owned();
 let invite=post!(&root,"/scoped/v1/invite",json!({"space":b,"expectedRevision":1,"role":"manager","name":"Other"}));invite.assert_ok();let other=auth::fixture_accept_login(&app,&invite.json()).await;
 let file=post!(&root,"/scoped/v1/file/create",json!({"space":a,"term":t,"expectedRevision":1,"expectedTermRevision":1,"name":"F"}));file.assert_ok();let file=file.json()["file"]["id"].as_str().unwrap().to_owned();
 let pins=|fr:i64|json!([{"file":file,"expectedFileRevision":fr}]);
 let ctx=post!(&root,"/scoped/v1/teaching/context/create",json!({"space":a,"term":t,"expectedRevision":2,"expectedTermRevision":1,"name":"Calendar","files":pins(1),"rooms":[]}));ctx.assert_ok();let ctx=ctx.json()["context"]["id"].as_str().unwrap().to_owned();
 let source=json!({"days":[{"day":2,"startMinute":540,"endMinute":780,"breaks":[{"startMinute":600,"endMinute":615,"kind":"protected"},{"startMinute":690,"endMinute":705,"kind":"protected"}]}],"rules":[{"theory100":150,"practical100":50,"theoryMinutes":null,"practicalMinutes":null,"mode":"manual","breakBehavior":"split","spacingMinutes":0,"days":[2],"starts":[{"day":2,"minute":570}],"excludedStarts":[],"pauses":[{"afterTeachingMinutes":30,"minutes":10}]}]});
 let policy=json!({"evidenceReference":"Synthetic","minutesPerTheoryCredit":40,"minutesPerPracticalCredit":80,"requireKnownCreditCap":false,"minimumDirectQuality":null,"templates":[],"cohorts":[],"generation":source});
 let hierarchy=json!({
  "institution":{"reference":"Institution rules","theory":50,"practice":90},
  "unit":{"reference":"Local rules","theory":40,"practice":null},
  "faculty":{"reference":"Faculty rules","theory":null,"practice":85},
  "group":{"reference":"Group rules","theory":null,"practice":80}
 });
 let mut policy=policy;
 if inherited{policy["rateHierarchy"]=hierarchy;}
 let body=json!({"space":a,"term":t,"context":ctx,"expectedRevision":3,"expectedTermRevision":1,"expectedPolicyRevision":0,"files":pins(2),"policy":policy});
 post!(&other,"/scoped/v1/teaching/policy/compile",body.clone()).assert_status(404);
 let mut stale=body.clone();stale["expectedRevision"]=json!(2);post!(&root,"/scoped/v1/teaching/policy/compile",stale).assert_status(409);
 if inherited{
  for (level,key,value) in [("institution","theory",Value::Null),("institution","practice",json!(0)),
    ("unit","theory",json!(45)),("faculty","practice",json!(1441)),("group","practice",Value::Null),
    ("faculty","reference",json!(" "))]{
   let mut changed=body.clone();
   changed["policy"]["rateHierarchy"][level][key]=value;
   post!(&root,"/scoped/v1/teaching/policy/compile",changed).assert_status(422);
  }
 }
 let preview=post!(&root,"/scoped/v1/teaching/policy/compile",body.clone());preview.assert_ok();let preview=preview.json();
 assert_eq!(preview["policyRevision"],0);assert_eq!(preview["activationBlocked"],false);
 let tpl=&preview["policy"]["templates"][0];assert_eq!(tpl["startMinute"],570);assert_eq!(tpl["endMinute"],685);
 assert_eq!(tpl["breaks"],json!([{"startMinute":600,"endMinute":615}]));
 assert_eq!(db.query("SELECT count(*) FROM scoped_teaching_policies").scalar::<i64>().await?,Some(0));
 let mut invalid=body.clone();invalid["policy"]=preview["policy"].clone();invalid["policy"]["templates"][0]["endMinute"]=json!(686);
 post!(&root,"/scoped/v1/teaching/policy/save",invalid).assert_status(422);
 let mut save=body.clone();save["policy"]=preview["policy"].clone();
 post!(&root,"/scoped/v1/teaching/policy/save",save.clone()).assert_status(409);
 save["confirmed"]=json!(true);save["reviewDigest"]=json!("0".repeat(64));
 post!(&root,"/scoped/v1/teaching/policy/save",save.clone()).assert_status(409);
 save["reviewDigest"]=preview["reviewDigest"].clone();
 if inherited{
  let mut unreviewed=save.clone();
  unreviewed["policy"]["rateHierarchy"]["group"]["reference"]=json!("Changed");
  post!(&root,"/scoped/v1/teaching/policy/save",unreviewed).assert_status(409);
 }
 post!(&root,"/scoped/v1/teaching/policy/save",save.clone()).assert_ok();
 if inherited{
  let mut next=save.clone();
  next["expectedRevision"]=json!(4);next["expectedPolicyRevision"]=json!(1);next["files"]=pins(3);
  next["policy"]["rateHierarchy"]["faculty"]["reference"]=json!("Another source");
  post!(&root,"/scoped/v1/teaching/policy/save",next.clone()).assert_status(409);
  next["policy"].as_object_mut().unwrap().remove("rateHierarchy");
  post!(&root,"/scoped/v1/teaching/policy/save",next).assert_status(409);
 }
 post!(&root,"/scoped/v1/teaching/policy/save",save).assert_status(409);
 let read=post!(&root,"/scoped/v1/teaching/policy/read",json!({"space":a,"term":t,"context":ctx,"expectedRevision":4,"expectedTermRevision":1}));read.assert_ok();assert_eq!(read.json()["record"]["policy"],preview["policy"]);
 db.transaction(async |tx|validate_persisted(tx).await).await?;
 db.close().await;drop(app);
 let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();let db=connection(&reopened).await?;
 db.transaction(async |tx|validate_persisted(tx).await).await?;db.close().await;Ok(())
}
