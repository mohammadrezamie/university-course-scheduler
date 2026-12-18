//! Flexible teaching choices: separate course and physical-group bounds.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::{FileRevision,SessionCreate};

pub(super) type Course=(String,String);
pub(super) type Group=(bool,String);
pub(super) type Workload=BTreeMap<Group,BTreeSet<Course>>;
#[derive(Clone,Debug,Default,Deserialize,Serialize,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct Selector {
 pub total100:Option<i64>,
 pub theory100:Option<i64>,
 pub practical100:Option<i64>,
 pub kind:Option<String>,
 #[serde(default)] pub category:Option<String>,
 #[serde(default)] pub members:BTreeSet<Course>,
}
impl Selector {
 fn valid(&self)->bool {
  [self.total100,self.theory100,self.practical100].into_iter().flatten().all(|v|(0..=2_000_000).contains(&v))
   && self.kind.as_deref().is_none_or(|k|matches!(k,"theory"|"practical"|"mixed"))
   && self.category.as_deref().is_none_or(category_valid)
   && self.members.len()<=1000
   && (self.total100.is_some()||self.theory100.is_some()||self.practical100.is_some()||self.kind.is_some()||self.category.is_some()||!self.members.is_empty())
 }
 fn matches(&self,c:&Course,t:i64,p:i64,categories:&BTreeSet<String>)->bool {
  (self.members.is_empty()||self.members.contains(c))&&self.category.as_ref().is_none_or(|v|categories.contains(v))&&self.total100.is_none_or(|v|v==t+p)&&self.theory100.is_none_or(|v|v==t)&&self.practical100.is_none_or(|v|v==p)
   && self.kind.as_deref().is_none_or(|k|match k{"theory"=>t>0&&p==0,"practical"=>p>0&&t==0,"mixed"=>t>0&&p>0,_=>false})
 }
}
#[derive(Clone,Debug,Deserialize,Serialize,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct Quota {
 pub label:String,pub selector:Selector,pub unit:String,pub min:Option<usize>,pub max:Option<usize>,
 #[serde(default)] pub advisory:bool,
 #[serde(skip)] resolved:BTreeSet<Course>,
}
impl Quota {
 fn valid(&self)->bool { !self.label.trim().is_empty()&&self.label.chars().count()<=120&&self.selector.valid()&&matches!(self.unit.as_str(),"courses"|"groups")&&(self.min.is_some()||self.max.is_some())&&[self.min,self.max].into_iter().flatten().all(|v|v<=100)&&self.min.unwrap_or(0)<=self.max.unwrap_or(100) }
 fn count(&self,w:&Workload)->usize {
  if self.unit=="groups"{w.values().filter(|cs|!cs.is_disjoint(&self.resolved)).count()}
  else{w.values().flatten().filter(|c|self.resolved.contains(*c)).collect::<BTreeSet<_>>().len()}
 }
 fn penalty(&self,w:&Workload)->(usize,usize){let n=self.count(w);(n.saturating_sub(self.max.unwrap_or(usize::MAX)),self.min.unwrap_or(0).saturating_sub(n))}
}
pub(super) fn category_valid(s:&str)->bool{matches!(s,"laboratory"|"workshop"|"project"|"internship"|"seminar"|"fieldwork"|"other")}
async fn resolve(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,limits:&mut Limits)->laravel::Result<()> {
 if limits.quotas.is_empty(){return Ok(())}
 let rows=tx.query("SELECT c.file,c.id,c.theory100,c.practical100,m.metadata FROM scoped_courses c LEFT JOIN scoped_course_meta m ON m.space=c.space AND m.term=c.term AND m.file=c.file AND m.course=c.id JOIN scoped_context_files f ON f.space=c.space AND f.term=c.term AND f.file=c.file WHERE c.space=? AND c.term=? AND f.context=? ORDER BY c.file,c.id LIMIT 10001").bind(space).bind(term).bind(context).select().await?;
 laravel::abort_unless(rows.len()<=10000,422)?;
 let mut all=BTreeMap::<Course,(i64,i64,BTreeSet<String>)>::new();for row in rows{let categories=if let Some(raw)=row.try_get::<Option<String>>("metadata")?{let v:Value=serde_json::from_str(&raw)?;match v.get("teachingCategories"){Some(c)=>serde_json::from_value(c.clone())?,None=>BTreeSet::new()}}else{BTreeSet::new()};all.insert((row.try_get("file")?,row.try_get("id")?),(row.try_get("theory100")?,row.try_get("practical100")?,categories));}
 for q in &mut limits.quotas{
  laravel::abort_unless(q.selector.members.iter().all(|c|all.contains_key(c)),422)?;
  q.resolved=all.iter().filter(|(c,(t,p,cats))|q.selector.matches(c,*t,*p,cats)).map(|(c,_)|c.clone()).collect();
 }
 Ok(())
}

#[derive(Clone,Debug,Default,Deserialize,Serialize,PartialEq,Eq)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct Limits {
 pub min_courses:Option<usize>,
 pub max_courses:Option<usize>,
 pub max_groups:Option<usize>,
 #[serde(default)] pub min_groups:Option<usize>,
 #[serde(default)] pub quotas:Vec<Quota>,
 #[serde(default)] pub advisory_courses:bool,
 #[serde(default)] pub advisory_groups:bool,
}
impl Limits {
 pub fn valid(&self)->bool {
  [self.min_courses,self.max_courses,self.min_groups,self.max_groups].into_iter().flatten().all(|v|v<=100)
   && self.min_courses.unwrap_or(0)<=self.max_courses.unwrap_or(100)
   && self.min_groups.unwrap_or(0)<=self.max_groups.unwrap_or(100)
   && self.quotas.len()<=24&&self.quotas.iter().all(Quota::valid)
   && self.quotas.iter().map(|q|q.label.trim()).collect::<BTreeSet<_>>().len()==self.quotas.len()
 }
 pub fn excess(&self,courses:usize,groups:usize)->usize {
  (if self.advisory_courses{0}else{courses.saturating_sub(self.max_courses.unwrap_or(usize::MAX))})
   +(if self.advisory_groups{0}else{groups.saturating_sub(self.max_groups.unwrap_or(usize::MAX))})
 }
 pub fn deficit(&self,courses:usize)->usize {if self.advisory_courses{0}else{self.min_courses.unwrap_or(0).saturating_sub(courses)}}
 pub fn counts(w:&Workload)->(usize,usize){(w.values().flatten().collect::<BTreeSet<_>>().len(),w.len())}
 pub fn evaluate(&self,w:&Workload)->(usize,usize,usize){
  let (c,g)=Self::counts(w);let mut e=self.excess(c,g);let mut d=self.deficit(c);let mut soft=0;
  if self.advisory_courses{soft+=c.saturating_sub(self.max_courses.unwrap_or(usize::MAX))+self.min_courses.unwrap_or(0).saturating_sub(c);}
  if self.advisory_groups{soft+=g.saturating_sub(self.max_groups.unwrap_or(usize::MAX))+self.min_groups.unwrap_or(0).saturating_sub(g);}else{d+=self.min_groups.unwrap_or(0).saturating_sub(g);}
  for q in &self.quotas{let (qe,qd)=q.penalty(w);if q.advisory{soft+=qe+qd}else{e+=qe;d+=qd}}
  (e,d,soft)
 }
 fn warnings(&self,eligible:&BTreeSet<Course>)->Vec<String>{
  let mut out=Vec::new();
  if !self.advisory_courses&&self.min_courses.is_some_and(|n|n>eligible.len()){out.push("eligible-courses-below-minimum".into());}
  for q in self.quotas.iter().filter(|q|!q.advisory){
   let available=q.resolved.intersection(eligible).count();
   if q.min.is_some_and(|n|n>0&&(available==0||(q.unit=="courses"&&available<n))){out.push(format!("eligible-courses-below-quota:{}",q.label));}
   let global=if q.unit=="courses"{if self.advisory_courses{None}else{self.max_courses}}else if self.advisory_groups{None}else{self.max_groups};
   if q.min.zip(global).is_some_and(|(min,max)|min>max){out.push(format!("quota-exceeds-global-maximum:{}",q.label));}
   for other in self.quotas.iter().filter(|o|!o.advisory&&o.unit==q.unit){
    if q.min.zip(other.max).is_some_and(|(min,max)|min>max)&&q.resolved.is_subset(&other.resolved){out.push(format!("quota-conflict:{}:{}",q.label,other.label));}
   }
  }
  // Distinct, disjoint course categories cannot share an academic identity.
  // Do not sum group quotas: one shared physical group can cover both categories.
  if !self.advisory_courses{if let Some(max)=self.max_courses{for (i,q) in self.quotas.iter().enumerate().filter(|(_,q)|!q.advisory&&q.unit=="courses"){for other in self.quotas.iter().skip(i+1).filter(|o|!o.advisory&&o.unit=="courses"){if q.resolved.is_disjoint(&other.resolved)&&q.min.unwrap_or(0)+other.min.unwrap_or(0)>max{out.push(format!("disjoint-quotas-exceed-course-maximum:{}:{}",q.label,other.label));}}}}}
  out.sort();out.dedup();out
 }
 fn obligation_warnings(&self,eligible:&BTreeSet<Course>,promised:&BTreeMap<Course,usize>)->Vec<String>{
  let mut warnings=self.warnings(eligible);
  if promised.keys().any(|course|!eligible.contains(course)){warnings.push("commitment-ineligible".into());}
  if !self.advisory_courses&&self.max_courses.is_some_and(|n|promised.len()>n){warnings.push("commitments-exceed-course-maximum".into());}
  // A single shared physical group may cover several course identities.
  // The maximum individual promise is a safe lower bound, unlike the sum.
  if !self.advisory_groups&&self.max_groups.is_some_and(|n|promised.values().any(|count|*count>n)){warnings.push("commitments-exceed-group-maximum".into());}
  for q in self.quotas.iter().filter(|q|!q.advisory){
   let matching=promised.iter().filter(|(c,_)|q.resolved.contains(*c));
   let lower=if q.unit=="courses"{matching.count()}else{matching.map(|(_,n)|*n).max().unwrap_or(0)};
   if q.max.is_some_and(|n|lower>n){warnings.push(format!("commitments-exceed-quota:{}",q.label));}
   if q.unit=="courses"&&!self.advisory_courses{
    let outside=promised.keys().filter(|course|!q.resolved.contains(*course)).count();
    if outside>0&&q.min.is_some_and(|min|min>0&&self.max_courses.is_some_and(|n|outside+min>n&&min<=n&&outside<=n)){
     warnings.push(format!("commitments-disjoint-from-quota:{}",q.label));
    }
   }
  }
  warnings
 }
 pub fn review(&self,id:&str,w:&Workload)->Value{
  let (c,g)=Self::counts(w);let (e,d,soft)=self.evaluate(w);
  let quotas=self.quotas.iter().map(|q|{let (qe,qd)=q.penalty(w);json!({"label":q.label,"unit":q.unit,"assigned":q.count(w),"excess":qe,"deficit":qd,"advisory":q.advisory})}).collect::<Vec<_>>();
  json!({"instructor":id,"limits":self,"assignedCourses":c,"assignedGroups":g,"excess":e,"deficit":d,"advisoryPenalty":soft,"quotas":quotas,"satisfied":e==0&&d==0})
 }
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Read{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,instructor_file:String,instructor:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Save{space:String,term:String,context:String,expected_revision:i64,expected_term_revision:i64,files:Vec<FileRevision>,instructor_file:String,instructor:String,expected_choice_revision:i64,limits:Value}

// Recalculate against the same transactional snapshot as the authorized editor.
async fn diagnose(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,id:&str,limits:&Limits,eligible:&BTreeSet<Course>)->laravel::Result<Vec<String>>{
 let rows=tx.query("SELECT course_file,course,group_count,fixed_slots FROM scoped_teaching_commitments WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=? AND group_count>0 LIMIT 1001")
  .bind(space).bind(term).bind(context).bind(file).bind(id).select().await?;
 laravel::abort_unless(rows.len()<=1000,409)?;
 if rows.is_empty(){return Ok(limits.warnings(eligible));}
 let rule=tx.query("SELECT availability,max_occupied_minutes FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?")
  .bind(space).bind(term).bind(context).bind(file).bind(id).select_one().await?;
 let (windows,cap):(Vec<(i64,i64,i64)>,Option<i64>)=match rule{
  Some(row)=>(serde_json::from_str(&row.try_get::<String>("availability")?)?,row.try_get("max_occupied_minutes")?),
  None=>(Vec::new(),None),
 };
 let mut promised=BTreeMap::new();
 let mut outside=false;
 let mut minutes=0;
 for row in rows{
  let count:i64=row.try_get("group_count")?;
  let slots:Vec<commitments::FixedSlot>=serde_json::from_str(&row.try_get::<String>("fixed_slots")?)?;
  laravel::abort_unless(count>0&&commitments::valid_slots(count,&slots),409)?;
  promised.insert((row.try_get("course_file")?,row.try_get("course")?),count as usize);
  for slot in slots{
   outside|=!teaching::covers(&windows,slot.day,slot.start_minute,slot.end_minute);
   minutes+=slot.end_minute-slot.start_minute;
  }
 }
 let mut warnings=limits.obligation_warnings(eligible,&promised);
 if outside{warnings.push("commitment-outside-availability".into());}
 if cap.is_some_and(|max|minutes>max){warnings.push("fixed-commitments-exceed-time-cap".into());}
 warnings.sort();warnings.dedup();
 Ok(warnings)
}

pub(super) async fn commitment_warnings(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,id:&str,eligible:&BTreeSet<Course>)->laravel::Result<Vec<String>>{
 let (mut limits,_)=record(tx,space,term,context,file,id).await?;
 resolve(tx,space,term,context,&mut limits).await?;
 diagnose(tx,space,term,context,file,id,&limits,eligible).await
}

async fn identity(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,id:&str)->laravel::Result<()>{
 laravel::abort_unless(tx.query("SELECT i.id FROM scoped_instructors i JOIN scoped_context_files f ON f.space=i.space AND f.term=i.term AND f.file=i.file WHERE i.space=? AND i.term=? AND f.context=? AND i.file=? AND i.id=?").bind(space).bind(term).bind(context).bind(file).bind(id).select_one().await?.is_some(),404)?;
 Ok(())
}
async fn record(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,file:&str,id:&str)->laravel::Result<(Limits,i64)>{
 let row=tx.query("SELECT limits,revision FROM scoped_teaching_choices WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(space).bind(term).bind(context).bind(file).bind(id).select_one().await?;
 if let Some(row)=row {
  let limits:Limits=serde_json::from_str(&row.try_get::<String>("limits")?)?;
  laravel::abort_unless(limits.valid(),409)?;
  Ok((limits,row.try_get("revision")?))
 }else{Ok((Limits::default(),0))}
}
pub(super) async fn load(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str)->laravel::Result<BTreeMap<String,Limits>>{
 let rows=tx.query("SELECT instructor,limits FROM scoped_teaching_choices WHERE space=? AND term=? AND context=? ORDER BY instructor").bind(space).bind(term).bind(context).select().await?;
 let mut out=BTreeMap::new();
 for row in rows {
  let mut limits:Limits=serde_json::from_str(&row.try_get::<String>("limits")?)?;
  laravel::abort_unless(limits.valid(),409)?;
  resolve(tx,space,term,context,&mut limits).await?;
  if limits!=Limits::default(){laravel::abort_unless(out.insert(row.try_get("instructor")?,limits).is_none(),409)?;}
 }
 Ok(out)
}
// Structural validation is distinct from academic feasibility: an intentionally
// unmet hard requirement is a valid persisted draft and must survive recovery.
pub(super) async fn validate_persisted(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
 let rows=tx.query("SELECT limits FROM scoped_teaching_choices").select().await?;
 for row in rows{
  let parsed=serde_json::from_str::<Limits>(&row.try_get::<String>("limits")?);
  laravel::abort_unless(parsed.is_ok_and(|l|l.valid()),409)?;
 }
 // Explicit identities must still belong to this context, even if eligibility
 // has since been withdrawn. Do not treat an unavailable course as corruption.
 laravel::abort_unless(tx.query("SELECT 1 FROM scoped_teaching_choices t,json_each(t.limits,'$.quotas') q,json_each(q.value,'$.selector.members') m WHERE NOT EXISTS(SELECT 1 FROM scoped_courses c JOIN scoped_context_files f ON f.space=c.space AND f.term=c.term AND f.file=c.file WHERE c.space=t.space AND c.term=t.term AND f.context=t.context AND c.file=json_extract(m.value,'$[0]') AND c.id=json_extract(m.value,'$[1]')) LIMIT 1").select_one().await?.is_none(),409)?;
 let rows=tx.query("SELECT json_extract(metadata,'$.teachingCategories') AS categories FROM scoped_course_meta WHERE json_type(metadata,'$.teachingCategories') IS NOT NULL").select().await?;
 for row in rows{
  let raw:Option<String>=row.try_get("categories")?;
  let valid=raw.as_deref().and_then(|v|serde_json::from_str::<Vec<String>>(v).ok()).is_some_and(|cats|cats.len()<=7&&cats.iter().all(|c|category_valid(c))&&cats.iter().collect::<BTreeSet<_>>().len()==cats.len());
  laravel::abort_unless(valid,409)?;
 }
 Ok(())
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Read=request.parse()?;let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|{
  let (_,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"|"representative"),403)?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,false).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  identity(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let (limits,choice_revision)=record(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let row=tx.query("SELECT eligible FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).select_one().await?;
  let eligible:BTreeSet<Course>=if let Some(row)=row{serde_json::from_str(&row.try_get::<String>("eligible")?)?}else{BTreeSet::new()};
  let mut validated=limits.clone();
  resolve(tx,&input.space,&input.term,&input.context,&mut validated).await?;
  let warnings=diagnose(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor,&validated,&eligible).await?;
  let mut members=eligible.clone();for q in &limits.quotas{members.extend(q.selector.members.iter().cloned());}
  let mut courses=Vec::new();for (file,course) in members{let row=tx.query("SELECT name FROM scoped_courses WHERE space=? AND term=? AND file=? AND id=?").bind(&input.space).bind(&input.term).bind(&file).bind(&course).select_one().await?;laravel::abort_unless(row.is_some(),409)?;courses.push(json!({"file":file,"course":course,"name":row.expect("course").try_get::<String>("name")?,"eligible":eligible.contains(&(file.clone(),course.clone()))}));}
  let review=review_change(tx,&input.space,&input.term,&input.context,None).await?.into_iter().find(|v|v["instructor"].as_str()==Some(input.instructor.as_str()));
  Ok(json!({"revision":rev,"termRevision":tr,"choiceRevision":choice_revision,"limits":limits,"courses":courses,"review":review,"warnings":warnings,"manualUpperBoundsEnforced":true,"publicationAllowed":false}))
 }).await?;Ok(reply(value))
}
pub(super) async fn save(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:Save=request.parse()?;
 let parsed=serde_json::from_value::<Limits>(input.limits.clone());laravel::abort_unless(parsed.is_ok(),422)?;let limits=parsed.expect("validated limits");
 laravel::abort_unless(limits.valid()&&(0..MAX_REV).contains(&input.expected_choice_revision),422)?;
 let files=teaching::revisions(&input.files)?;let conn=db::default_connection()?;
 let value=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  laravel::abort_unless(matches!(role.as_str(),"root"|"manager"|"representative"),403)?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  identity(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  let rows=tx.query("SELECT file FROM scoped_context_files WHERE space=? AND term=? AND context=? ORDER BY file").bind(&input.space).bind(&input.term).bind(&input.context).select().await?;
  let required=rows.iter().map(|r|r.try_get::<String>("file")).collect::<Result<BTreeSet<_>,_>>()?;
  laravel::abort_unless(files.keys().eq(required.iter()),422)?;
  let (before,after)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  let (old,prior)=record(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor).await?;
  laravel::abort_unless(prior==input.expected_choice_revision,409)?;
  laravel::abort_unless(old!=limits,422)?;
  let mut validated=limits.clone();resolve(tx,&input.space,&input.term,&input.context,&mut validated).await?;
  let row=tx.query("SELECT eligible FROM scoped_teacher_rules WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=?").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).select_one().await?;
  let eligible:BTreeSet<Course>=if let Some(row)=row{serde_json::from_str(&row.try_get::<String>("eligible")?)?}else{BTreeSet::new()};
  let warnings=diagnose(tx,&input.space,&input.term,&input.context,&input.instructor_file,&input.instructor,&validated,&eligible).await?;
  // Preserve the confirmed intent for review rather than silently relaxing an infeasible request.
  let encoded=serde_json::to_string(&limits)?;
  if prior==0{
   tx.query("INSERT INTO scoped_teaching_choices(space,term,context,instructor_file,instructor,limits,revision) VALUES(?,?,?,?,?,?,1)").bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).bind(encoded).insert().await?;
  }else{
   let n=tx.query("UPDATE scoped_teaching_choices SET limits=?,revision=revision+1 WHERE space=? AND term=? AND context=? AND instructor_file=? AND instructor=? AND revision=?").bind(encoded).bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.instructor_file).bind(&input.instructor).bind(prior).update().await?;
   laravel::abort_unless(n==1,409)?;
  }
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;
  teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"saveTeachingChoice",&input.instructor,json!({"files":before,"limits":old,"choiceRevision":prior}),json!({"files":after,"limits":limits,"choiceRevision":prior+1})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after,"limits":limits,"choiceRevision":prior+1,"warnings":warnings,"manualUpperBoundsEnforced":true,"publicationAllowed":false}))
 }).await?;Ok(reply(value))
}

async fn links(tx:&mut db::Transaction<'_>,space:&str,term:&str,offering:&str,component:Option<&str>)->laravel::Result<Vec<Course>>{
 if let Some(c)=component{return policy::links(tx,space,term,offering,c).await}
 let rows=tx.query("SELECT file,course FROM scoped_participations WHERE space=? AND term=? AND offering=? ORDER BY file,course").bind(space).bind(term).bind(offering).select().await?;
 let mut out=Vec::new();for row in rows{out.push((row.try_get("file")?,row.try_get("course")?));}Ok(out)
}
async fn snapshot(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,limits:&BTreeMap<String,Limits>,edit:Option<(&str,&SessionCreate)>)->laravel::Result<BTreeMap<String,Workload>>{
 let mut out=BTreeMap::<String,Workload>::new();
 if limits.is_empty(){return Ok(out)}
 let rows=tx.query("SELECT d.id,d.offering,d.instructor,c.component FROM scoped_draft_sessions d LEFT JOIN scoped_session_components c ON c.space=d.space AND c.term=d.term AND c.context=d.context AND c.session=d.id WHERE d.space=? AND d.term=? AND d.context=? AND d.cancelled=0 ORDER BY d.id LIMIT 1001").bind(space).bind(term).bind(context).select().await?;
 laravel::abort_unless(rows.len()<=1000,422)?;
 for row in rows{
  let id:String=row.try_get("id")?;
  if edit.is_some_and(|(skip,_)|skip==id){continue}
  let instructor:String=row.try_get("instructor")?;
  if !limits.contains_key(&instructor){continue}
  let offering:String=row.try_get("offering")?;let component:Option<String>=row.try_get("component")?;
  let cs=links(tx,space,term,&offering,component.as_deref()).await?;
  out.entry(instructor).or_default().entry((false,offering)).or_default().extend(cs);
 }
 if let Some((_,input))=edit{
  if limits.contains_key(&input.instructor){
   let cs=links(tx,space,term,&input.offering,input.component.as_deref()).await?;
   out.entry(input.instructor.clone()).or_default().entry((false,input.offering.clone())).or_default().extend(cs);
  }
 }
 Ok(out)
}
pub(super) async fn review_change(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,edit:Option<(&str,&SessionCreate)>)->laravel::Result<Vec<Value>>{
 let limits=load(tx,space,term,context).await?;
 let w=snapshot(tx,space,term,context,&limits,edit).await?;let empty=Workload::new();
 Ok(limits.iter().map(|(id,l)|l.review(id,w.get(id).unwrap_or(&empty))).collect())
}
pub(super) fn worsens_upper(before:&[Value],after:&[Value])->bool{
 after.iter().any(|a|{
  let Some(b)=before.iter().find(|b|b["instructor"]==a["instructor"])else{return true};
  a["excess"].as_u64().unwrap_or(0)>b["excess"].as_u64().unwrap_or(0)||
  a["quotas"].as_array().into_iter().flatten().filter(|q|q["advisory"]==false).any(|q|{
   let old=b["quotas"].as_array().into_iter().flatten().find(|old|old["label"]==q["label"]);
   q["excess"].as_u64().unwrap_or(0)>old.and_then(|o|o["excess"].as_u64()).unwrap_or(0)
  })||
  [("maxCourses","assignedCourses","advisoryCourses"),("maxGroups","assignedGroups","advisoryGroups")].into_iter().any(|(k,count,advisory)|{
    a["limits"][advisory]!=true&&a["limits"][k].as_u64().is_some_and(|max|a[count].as_u64().unwrap_or(0).saturating_sub(max)>b[count].as_u64().unwrap_or(0).saturating_sub(max))
  })
 })
}

// A repair must not exchange a broken hard obligation for another. Both
// snapshots come from the same transaction, ordered by instructor and by
// the stored quota list. Advisory penalties are never used as hard bounds.
fn worsens_minima(before:&[Value],after:&[Value])->bool {
 if before.len()!=after.len(){return true}
 before.iter().zip(after).any(|(old,new)|{
  if old["instructor"]!=new["instructor"]||old["limits"]!=new["limits"]{return true}
  for (bound,assigned,soft) in [("minCourses","assignedCourses","advisoryCourses"),
                                 ("minGroups","assignedGroups","advisoryGroups")] {
   if old["limits"][soft]==true{continue}
   if let Some(min)=old["limits"][bound].as_u64(){
    let (Some(a),Some(b))=(old[assigned].as_u64(),new[assigned].as_u64()) else{return true};
    if b<min&&b<a{return true}
   }
  }
  let (Some(a),Some(b))=(old["quotas"].as_array(),new["quotas"].as_array()) else{return true};
  a.len()!=b.len()||a.iter().zip(b).any(|(x,y)|{
   x["label"]!=y["label"]||x["advisory"]!=y["advisory"]||
   (x["advisory"]!=true&&x["deficit"].as_u64().zip(y["deficit"].as_u64()).is_none_or(|(u,v)|v>u))
  })
 })
}
pub(super) fn repair_impact(before:&[Value],after:&[Value])->Value{
 let worsens=worsens_upper(before,after)||worsens_minima(before,after);
 let improves=!worsens&&(worsens_upper(after,before)||worsens_minima(after,before));
 let unresolved=after.iter().filter(|v|v["satisfied"]!=true).count();
 json!({"worsens":worsens,"improves":improves,"unresolvedInstructors":unresolved})
}

#[cfg(test)]
mod tests{
 use super::*;
 #[test]
 fn repairs_must_not_exchange_hard_shortages(){
  let a:Course=("f".into(),"a".into());let b:Course=("f".into(),"b".into());
  let quota=|c:&Course|Quota{label:c.1.clone(),selector:Selector{members:BTreeSet::from([c.clone()]),..Selector::default()},unit:"groups".into(),min:Some(1),max:None,advisory:false,resolved:BTreeSet::from([c.clone()])};
  let l=Limits{quotas:vec![quota(&a),quota(&b)],..Limits::default()};
  let one=Workload::from([((false,"x".into()),BTreeSet::from([a.clone()]))]);
  let other=Workload::from([((false,"x".into()),BTreeSet::from([b.clone()]))]);
  let impact=repair_impact(&[l.review("t",&one)],&[l.review("t",&other)]);
  assert_eq!(impact,json!({"worsens":true,"improves":false,"unresolvedInstructors":1}));
  let shared=Workload::from([((false,"x".into()),BTreeSet::from([a.clone(),b]))]);
  let repeated=Workload::from([((false,"x".into()),BTreeSet::from([a.clone()])),((false,"y".into()),BTreeSet::from([a]))]);
  let mut totals=Limits{min_courses:Some(2),min_groups:Some(2),..Limits::default()};
  for (current,next) in [(&shared,&repeated),(&repeated,&shared)]{
   assert_eq!(repair_impact(&[totals.review("t",current)],&[totals.review("t",next)])["worsens"],true);
  }
  totals.advisory_courses=true;
  assert_eq!(repair_impact(&[totals.review("t",&shared)],&[totals.review("t",&repeated)]),json!({"worsens":false,"improves":true,"unresolvedInstructors":0}));
  totals.advisory_groups=true;
  assert_eq!(repair_impact(&[totals.review("t",&repeated)],&[totals.review("t",&shared)])["worsens"],false);
 }
 #[test]
 fn overlapping_credit_and_explicit_lab_quotas_are_independent(){
  let a=("f".into(),"a".into());let b=("f".into(),"b".into());let c=("f".into(),"c".into());
  let q=|label:&str,cs:BTreeSet<Course>,unit:&str,min,max,advisory|Quota{label:label.into(),selector:Selector{members:cs.clone(),..Selector::default()},unit:unit.into(),min,max,advisory,resolved:cs};
  let limits=Limits{quotas:vec![q("one-credit",BTreeSet::from([a.clone(),b.clone()]),"courses",Some(2),Some(2),false),q("lab",BTreeSet::from([b.clone()]),"groups",Some(2),Some(2),false),q("preferred",BTreeSet::from([c.clone()]),"courses",Some(1),None,true)],..Limits::default()};
  let mut w=Workload::from([((false,"g1".into()),BTreeSet::from([a])),((false,"g2".into()),BTreeSet::from([b.clone()])),((false,"g3".into()),BTreeSet::from([b]))]);
  assert_eq!(Limits::counts(&w),(2,3));assert_eq!(limits.evaluate(&w),(0,0,1));
  w.insert((false,"g4".into()),BTreeSet::from([c]));assert_eq!(limits.evaluate(&w),(0,0,0));
  let s=Selector{total100:Some(150),kind:Some("mixed".into()),..Selector::default()};
  assert!(s.matches(&("f".into(),"x".into()),100,50,&BTreeSet::new()));assert!(!s.matches(&("f".into(),"x".into()),150,0,&BTreeSet::new()));
  let lab=Selector{category:Some("laboratory".into()),..Selector::default()};assert!(!lab.matches(&("f".into(),"x".into()),0,100,&BTreeSet::new()));assert!(lab.matches(&("f".into(),"x".into()),0,100,&BTreeSet::from(["laboratory".into()])));
 }
 #[test]
 fn global_advisory_bounds_never_block_manual_or_automatic_assignment(){
  let w=Workload::from([((false,"g".into()),BTreeSet::from([("f".into(),"c".into())]))]);
  let l=Limits{max_courses:Some(0),min_groups:Some(2),advisory_courses:true,advisory_groups:true,..Limits::default()};
  assert_eq!(l.evaluate(&w),(0,0,2));assert!(!worsens_upper(&[l.review("t",&Workload::new())],&[l.review("t",&w)]));
  let hard=Limits{max_courses:Some(0),..Limits::default()};assert!(worsens_upper(&[hard.review("t",&Workload::new())],&[hard.review("t",&w)]));
  let old:Limits=serde_json::from_str(r#"{"maxCourses":2}"#).unwrap();assert!(!old.advisory_courses&&!old.advisory_groups);
 }
 #[test]
 fn composite_eight_course_portfolio_and_overlap(){
  let ids=(0..8).map(|n|("f".into(),format!("c{n}"))).collect::<Vec<Course>>();
  let quota=|label:&str,indexes:&[usize]|{let set=indexes.iter().map(|i|ids[*i].clone()).collect::<BTreeSet<_>>();Quota{label:label.into(),selector:Selector{members:set.clone(),..Selector::default()},unit:"courses".into(),min:Some(2),max:Some(2),advisory:false,resolved:set}};
  let mut l=Limits{min_courses:Some(8),max_courses:Some(8),quotas:vec![quota("three-credit",&[0,1]),quota("two-credit",&[2,3]),quota("laboratory",&[4,5]),quota("one-credit",&[6,7])],..Limits::default()};
  let mut w=ids.iter().enumerate().map(|(i,c)|((false,format!("g{i}")),BTreeSet::from([c.clone()]))).collect::<Workload>();
  assert_eq!(l.evaluate(&w),(0,0,0));w.remove(&(false,"g5".into()));assert_eq!(l.evaluate(&w),(0,2,0));
  l.max_courses=Some(3);l.min_courses=None;assert!(l.warnings(&ids.iter().cloned().collect()).iter().any(|s|s.starts_with("disjoint-quotas")));
 }
 #[test]
 fn promises_respect_shared_groups_and_hard_quota_intersections(){
  let a:Course=("f".into(),"a".into());let b:Course=("f".into(),"b".into());let c:Course=("f".into(),"c".into());
  let all=BTreeSet::from([a.clone(),b.clone(),c.clone()]);
  let promises=BTreeMap::from([(a.clone(),2),(b.clone(),2)]);
  let mut limits=Limits{max_groups:Some(2),max_courses:Some(2),..Limits::default()};
  assert!(limits.obligation_warnings(&all,&promises).is_empty());
  limits.quotas.push(Quota{label:"third".into(),selector:Selector{members:BTreeSet::from([c.clone()]),..Selector::default()},unit:"courses".into(),min:Some(1),max:None,advisory:false,resolved:BTreeSet::from([c.clone()])});
  assert_eq!(limits.obligation_warnings(&all,&promises),vec!["commitments-disjoint-from-quota:third"]);
  limits.quotas[0].advisory=true;limits.max_groups=Some(1);
  assert_eq!(limits.obligation_warnings(&all,&promises),vec!["commitments-exceed-group-maximum"]);
  limits.advisory_groups=true;
  assert!(limits.obligation_warnings(&all,&promises).is_empty());
  assert_eq!(limits.obligation_warnings(&BTreeSet::from([a]),&promises),vec!["commitment-ineligible"]);
 }
 #[test]
 fn optional_bounds_keep_distinct_units_and_zero(){
  let exact=Limits{min_courses:Some(2),max_courses:Some(2),max_groups:None,..Limits::default()};
  assert!(exact.valid());assert_eq!(exact.excess(2,3),0);assert_eq!(exact.deficit(1),1);assert_eq!(exact.excess(3,3),1);
  let separate=Limits{min_courses:None,max_courses:Some(2),max_groups:Some(2),..Limits::default()};
  assert_eq!(separate.excess(1,3),1);assert_eq!(separate.deficit(0),0);
  assert_eq!(Limits::default().excess(101,101),0);
  assert_eq!(Limits{max_courses:Some(0),..Limits::default()}.excess(1,1),1);
  assert!(!Limits{min_courses:Some(3),max_courses:Some(2),max_groups:None,..Limits::default()}.valid());
 }
}
