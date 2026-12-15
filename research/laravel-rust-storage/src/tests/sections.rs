// Research draft lifecycle: check and commit use the same transaction-bound validator.
// No final approval, automatic scheduling, cohort evaluation or production runtime.
use super::*;
use std::collections::BTreeMap;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Command {expected_revision:i64,term:String,course:String,instructor:String,day:String,slot:String,room:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Cancel {expected_revision:i64,expected_section_revision:i64,term:String,id:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Edit {expected_revision:i64,expected_section_revision:i64,term:String,id:String,course:String,instructor:String,day:String,slot:String,room:Option<String>}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Lock {expected_revision:i64,expected_section_revision:i64,term:String,id:String,locked:bool}
fn valid_day(d:&str)->bool{matches!(d,"Saturday"|"Sunday"|"Monday"|"Tuesday"|"Wednesday"|"Thursday"|"Friday")}
fn valid(input:&Command)->bool{
    (0..MAX_REV).contains(&input.expected_revision)&&term_valid(&input.term)&&term_valid(&input.course)&&term_valid(&input.instructor)&&term_valid(&input.slot)&&input.room.as_deref().is_none_or(term_valid)&&valid_day(&input.day)
}
fn covers(spans:Vec<(i64,i64)>,start:i64,end:i64)->bool{
    let mut through=start;
    for (a,b) in spans {if a>through{break;}through=through.max(b);if through>=end{return true;}}
    false
}
fn value(term:&str,id:&str,course:&str,instructor:&str,day:&str,slot:&str,room:Option<&str>,state:&str,revision:i64)->Value{
    json!({"term":term,"id":id,"course":course,"instructor":instructor,"day":day,"slot":slot,"room":room,"state":state,"revision":revision,"locked":false})
}
async fn validate(tx:&mut db::Transaction<'_>,c:&Command,exclude:Option<&str>)->laravel::Result<(Vec<&'static str>,Vec<&'static str>)>{
    let p=timing::load_profile(tx,&c.term).await?;
    laravel::abort_unless(p.is_some(),409)?;
    let p=p.expect("profile");
    let course=tx.query("SELECT theory,practical FROM catalog_courses WHERE term=? AND id=?").bind(&c.term).bind(&c.course).select_one().await?;
    let instructor=tx.query("SELECT max_credits FROM catalog_instructors WHERE term=? AND id=?").bind(&c.term).bind(&c.instructor).select_one().await?;
    let slot=tx.query("SELECT theory,practical,start_minute,end_minute FROM timing_slots WHERE term=? AND id=?").bind(&c.term).bind(&c.slot).select_one().await?;
    laravel::abort_unless(course.is_some()&&instructor.is_some()&&slot.is_some(),404)?;
    let course=course.expect("course");let instructor=instructor.expect("instructor");let slot=slot.expect("slot");
    let theory=course.try_get::<i64>("theory")?;let practical=course.try_get::<i64>("practical")?;
    let kind=if theory>0&&practical>0{"mixed"}else if theory>0{"theory"}else{"practical"};
    let start=slot.try_get::<i64>("start_minute")?;let end=slot.try_get::<i64>("end_minute")?;
    let cap=instructor.try_get::<Option<i64>>("max_credits")?;
    let mut errors=Vec::new();let mut warnings=vec!["TIMING_PROVISIONAL"];
    if !p.days.contains(&c.day){errors.push("INVALID_DAY");}
    if theory!=slot.try_get::<i64>("theory")?||practical!=slot.try_get::<i64>("practical")?{errors.push("SLOT_MISMATCH");}
    if tx.query("SELECT status FROM planning_eligibility WHERE term=? AND instructor=? AND course=? AND status IN ('تأییدشده','تأیید آزمایشی')").bind(&c.term).bind(&c.instructor).bind(&c.course).scalar::<String>().await?.is_none(){errors.push("NOT_ELIGIBLE");}
    let mut spans=Vec::new();
    for row in tx.query("SELECT start_minute,end_minute FROM planning_availability WHERE term=? AND instructor=? AND day=? AND status IN ('تأییدشده','تأیید آزمایشی') ORDER BY start_minute,end_minute LIMIT 20001").bind(&c.term).bind(&c.instructor).bind(&c.day).select().await?{
        spans.push((row.try_get::<i64>("start_minute")?,row.try_get::<i64>("end_minute")?));
    }
    laravel::abort_unless(spans.len()<=20000,409)?;
    if !covers(spans,start,end){errors.push("NOT_AVAILABLE");}
    let size=tx.query("SELECT expected_size FROM resource_expected_sizes WHERE term=? AND course=? AND expected_size IS NOT NULL").bind(&c.term).bind(&c.course).scalar::<i64>().await?;
    if let Some(room)=c.room.as_deref(){
        let r=tx.query("SELECT kind,capacity FROM resource_rooms WHERE term=? AND id=?").bind(&c.term).bind(room).select_one().await?;
        laravel::abort_unless(r.is_some(),404)?;
        let r=r.expect("room");
        if r.try_get::<String>("kind")?!=kind{errors.push("ROOM_MISMATCH");}
        let mut spans=Vec::new();
        for row in tx.query("SELECT start_minute,end_minute FROM resource_availability WHERE term=? AND room=? AND day=? AND status IN ('تأییدشده','تأیید آزمایشی') ORDER BY start_minute,end_minute LIMIT 20001").bind(&c.term).bind(room).bind(&c.day).select().await?{
            spans.push((row.try_get::<i64>("start_minute")?,row.try_get::<i64>("end_minute")?));
        }
        laravel::abort_unless(spans.len()<=20000,409)?;
        if !covers(spans,start,end){if p.require_confirmed_room{errors.push("ROOM_UNCONFIRMED");}else{warnings.push("ROOM_UNCONFIRMED");}}
        match (size,r.try_get::<Option<i64>>("capacity")?){
            (Some(n),Some(k))=>{if n>k{errors.push("CAPACITY");}},
            _=>{if p.require_known_capacity{errors.push("CAPACITY_UNKNOWN");}else if size.is_some(){warnings.push("CAPACITY_UNKNOWN");}}
        }
    }else{
        if p.require_room{errors.push("ROOM_MISSING");}else{warnings.push("ROOM_MISSING");}
        if p.require_known_capacity{errors.push("CAPACITY_UNKNOWN");}
    }
    // Half-open occupied intervals across the entire term, never a program-filtered view.
    if tx.query("SELECT s.id FROM draft_sections s JOIN timing_slots t ON t.term=s.term AND t.id=s.slot WHERE s.term=? AND s.state='draft' AND s.instructor=? AND s.day=? AND t.start_minute<? AND t.end_minute>? AND (? IS NULL OR s.id<>?) LIMIT 1").bind(&c.term).bind(&c.instructor).bind(&c.day).bind(end).bind(start).bind(exclude).bind(exclude).select_one().await?.is_some(){errors.push("INSTRUCTOR_OVERLAP");}
    if let Some(room)=c.room.as_deref(){
        if tx.query("SELECT s.id FROM draft_sections s JOIN timing_slots t ON t.term=s.term AND t.id=s.slot WHERE s.term=? AND s.state='draft' AND s.room=? AND s.day=? AND t.start_minute<? AND t.end_minute>? AND (? IS NULL OR s.id<>?) LIMIT 1").bind(&c.term).bind(room).bind(&c.day).bind(end).bind(start).bind(exclude).bind(exclude).select_one().await?.is_some(){errors.push("ROOM_OVERLAP");}
    }
    let (hard,soft,coverage)=cohorts::conflicts(tx,&c.term,&c.course,&c.day,start,end,exclude).await?;
    if hard{errors.push("COHORT_OVERLAP");}
    if soft{warnings.push("COHORT_WARNING");}
    let used=tx.query("SELECT COALESCE(sum(c.theory+c.practical),0) FROM draft_sections s JOIN catalog_courses c ON c.term=s.term AND c.id=s.course WHERE s.term=? AND s.instructor=? AND s.state='draft' AND (? IS NULL OR s.id<>?)").bind(&c.term).bind(&c.instructor).bind(exclude).bind(exclude).scalar::<i64>().await?.expect("aggregate");
    if cap.is_some_and(|n|used+theory+practical>n){errors.push("WORKLOAD");}
    let requested=tx.query("SELECT requested FROM planning_demand WHERE term=? AND course=?").bind(&c.term).bind(&c.course).scalar::<i64>().await?;
    let assigned=tx.query("SELECT count(*) FROM draft_sections WHERE term=? AND course=? AND state='draft' AND (? IS NULL OR id<>?)").bind(&c.term).bind(&c.course).bind(exclude).bind(exclude).scalar::<i64>().await?.expect("count");
    match requested{None=>warnings.push("DEMAND_UNKNOWN"),Some(n) if assigned>=n=>warnings.push("DEMAND_FILLED"),_=>{}}
    warnings.push(if coverage{"COHORT_COVERAGE_UNKNOWN"}else{"COHORT_NOT_CHECKED"});
    warnings.push("QUALITY_UNKNOWN");
    Ok((errors,warnings))
}
async fn event(tx:&mut db::Transaction<'_>,rev:i64,term:&str,id:&str,actor:&str,op:&str,before:&Value,after:&Value)->laravel::Result<()>{
    laravel::abort_unless(tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(rev).update().await?==1,409)?;
    tx.query("INSERT INTO section_audit VALUES(?,?,?,?,?,?,?,unixepoch())").bind(rev+1).bind(term).bind(id).bind(actor).bind(op).bind(serde_json::to_string(before)?).bind(serde_json::to_string(after)?).insert().await?;
    Ok(())
}
pub(super) async fn check(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Command=request.parse()?;
    laravel::abort_unless(valid(&input),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?==Some(input.expected_revision),409)?;
        let (errors,warnings)=validate(tx,&input,None).await?;
        Ok(json!({"scope":"provisional-draft-only","revision":input.expected_revision,"checksPassed":errors.is_empty(),"errors":errors,"warnings":warnings}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn create(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Command=request.parse()?;
    laravel::abort_unless(valid(&input),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        let (errors,warnings)=validate(tx,&input,None).await?;
        // Business denials return codes but do not modify domain state or revision.
        if !errors.is_empty(){return Ok(json!({"scope":"provisional-draft-only","revision":input.expected_revision,"committed":false,"errors":errors,"warnings":warnings}));}
        laravel::abort_unless(tx.query("SELECT count(*) FROM draft_sections WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(10000)<10000,409)?;
        let id=format!("S-R-{}",input.expected_revision+1);
        let after=value(&input.term,&id,&input.course,&input.instructor,&input.day,&input.slot,input.room.as_deref(),"draft",1);
        tx.query("INSERT INTO draft_sections(term,id,course,instructor,day,slot,room,state,revision) VALUES(?,?,?,?,?,?,?,'draft',1)").bind(&input.term).bind(&id).bind(&input.course).bind(&input.instructor).bind(&input.day).bind(&input.slot).bind(input.room.as_deref()).insert().await?;
        event(tx,input.expected_revision,&input.term,&id,&actor,"create",&Value::Null,&after).await?;
        Ok(json!({"scope":"provisional-draft-only","revision":input.expected_revision+1,"committed":true,"errors":[],"warnings":warnings,"section":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
async fn current(tx:&mut db::Transaction<'_>,term:&str,id:&str,expected:i64)->laravel::Result<Value>{
    let raw=tx.query("SELECT json_object('term',term,'id',id,'course',course,'instructor',instructor,'day',day,'slot',slot,'room',room,'state',state,'revision',revision,'locked',json(CASE locked WHEN 1 THEN 'true' ELSE 'false' END)) FROM draft_sections WHERE term=? AND id=?").bind(term).bind(id).scalar::<String>().await?;
    laravel::abort_unless(raw.is_some(),404)?;
    let v:Value=serde_json::from_str(&raw.expect("section"))?;
    laravel::abort_unless(v["state"]=="draft"&&v["revision"]==expected&&(1..MAX_REV).contains(&expected),409)?;
    Ok(v)
}
pub(super) async fn cancel(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Cancel=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.id)&&(1..MAX_REV).contains(&input.expected_section_revision),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        let before=current(tx,&input.term,&input.id,input.expected_section_revision).await?;
        laravel::abort_unless(before["locked"]==false,409)?;
        let mut after=before.clone();after["state"]=json!("cancelled");after["revision"]=json!(input.expected_section_revision+1);
        laravel::abort_unless(tx.query("UPDATE draft_sections SET state='cancelled',revision=revision+1 WHERE term=? AND id=? AND state='draft' AND locked=0 AND revision=?").bind(&input.term).bind(&input.id).bind(input.expected_section_revision).update().await?==1,409)?;
        event(tx,input.expected_revision,&input.term,&input.id,&actor,"cancel",&before,&after).await?;
        Ok(json!({"scope":"provisional-draft-only","revision":input.expected_revision+1,"section":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn update(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Edit=request.parse()?;
    let c=Command{expected_revision:input.expected_revision,term:input.term,course:input.course,instructor:input.instructor,day:input.day,slot:input.slot,room:input.room};
    laravel::abort_unless(valid(&c)&&term_valid(&input.id)&&(1..MAX_REV).contains(&input.expected_section_revision),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,c.expected_revision).await?;
        academic::named_active(tx,&c.term).await?;
        let before=current(tx,&c.term,&input.id,input.expected_section_revision).await?;
        laravel::abort_unless(before["locked"]==false,409)?;
        let (errors,warnings)=validate(tx,&c,Some(&input.id)).await?;
        if !errors.is_empty(){return Ok(json!({"scope":"provisional-draft-only","revision":c.expected_revision,"committed":false,"errors":errors,"warnings":warnings}));}
        let after=value(&c.term,&input.id,&c.course,&c.instructor,&c.day,&c.slot,c.room.as_deref(),"draft",input.expected_section_revision+1);
        laravel::abort_unless(tx.query("UPDATE draft_sections SET course=?,instructor=?,day=?,slot=?,room=?,revision=revision+1 WHERE term=? AND id=? AND state='draft' AND locked=0 AND revision=?").bind(&c.course).bind(&c.instructor).bind(&c.day).bind(&c.slot).bind(c.room.as_deref()).bind(&c.term).bind(&input.id).bind(input.expected_section_revision).update().await?==1,409)?;
        event(tx,c.expected_revision,&c.term,&input.id,&actor,"update",&before,&after).await?;
        Ok(json!({"scope":"provisional-draft-only","revision":c.expected_revision+1,"committed":true,"errors":[],"warnings":warnings,"section":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn lock(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Lock=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.id)&&(1..MAX_REV).contains(&input.expected_section_revision),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        let before=current(tx,&input.term,&input.id,input.expected_section_revision).await?;
        laravel::abort_unless(before["locked"]!=input.locked,409)?;
        let mut after=before.clone();after["locked"]=json!(input.locked);after["revision"]=json!(input.expected_section_revision+1);
        laravel::abort_unless(tx.query("UPDATE draft_sections SET locked=?,revision=revision+1 WHERE term=? AND id=? AND state='draft' AND locked=? AND revision=?").bind(i64::from(input.locked)).bind(&input.term).bind(&input.id).bind(i64::from(!input.locked)).bind(input.expected_section_revision).update().await?==1,409)?;
        event(tx,input.expected_revision,&input.term,&input.id,&actor,if input.locked{"lock"}else{"unlock"},&before,&after).await?;
        Ok(json!({"scope":"provisional-draft-only","revision":input.expected_revision+1,"section":after,"requiresRevalidation":true}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Revalidate {expected_revision:i64,term:String,after:Option<String>,limit:i64}
pub(super) async fn revalidate(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Revalidate=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&(0..MAX_REV).contains(&input.expected_revision)
        &&(1..=25).contains(&input.limit)&&input.after.as_deref().is_none_or(term_valid),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        laravel::abort_unless(revision==input.expected_revision,409)?;
        let term=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(term.is_some(),404)?;
        let archived=term.expect("term").try_get::<i64>("archived")?==1;
        let rows=tx.query("SELECT id,course,instructor,day,slot,room,locked,revision FROM draft_sections WHERE term=? AND state='draft' AND id>? ORDER BY id LIMIT ?").bind(&input.term).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
        let more=rows.len()>input.limit as usize;
        let mut results=Vec::new();let mut cursor=None;
        for row in rows.into_iter().take(input.limit as usize){
            let id=row.try_get::<String>("id")?;
            let c=Command{expected_revision:revision,term:input.term.clone(),course:row.try_get("course")?,instructor:row.try_get("instructor")?,day:row.try_get("day")?,slot:row.try_get("slot")?,room:row.try_get("room")?};
            let (errors,warnings)=validate(tx,&c,Some(&id)).await?;
            results.push(json!({"id":id,"locked":row.try_get::<i64>("locked")?==1,"sectionRevision":row.try_get::<i64>("revision")?,"checksPassed":errors.is_empty(),"errors":errors,"warnings":warnings}));
            cursor=Some(id);
        }
        Ok(json!({"scope":"provisional-draft-only","revision":revision,"term":input.term,"archived":archived,
            "results":results,"nextAfter":if more{cursor}else{None},"complete":!more}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}


#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Candidates {
    expected_revision:i64,term:String,course:String,day:Option<String>,offset:i64,limit:i64,include_rejected:bool,
}
// Bounded mixed-radix enumeration of one-course candidates. Never materialize the Cartesian
// product and never write. Order is stable identity order, NOT academic or quality ranking.
struct Axes {
    instructors:Vec<String>,days:Vec<String>,slots:Vec<String>,rooms:Vec<Option<String>>,reasons:Vec<&'static str>,
}
impl Axes {
    fn total(&self)->i64 {self.instructors.len() as i64*self.days.len() as i64*self.slots.len() as i64*self.rooms.len() as i64}
    fn command(&self,input:&Candidates,revision:i64,ordinal:i64)->Command{
        let nr=self.rooms.len() as i64;let ns=self.slots.len() as i64;let nd=self.days.len() as i64;
        Command{expected_revision:revision,term:input.term.clone(),course:input.course.clone(),
            room:self.rooms[(ordinal%nr) as usize].clone(),slot:self.slots[((ordinal/nr)%ns) as usize].clone(),
            day:self.days[((ordinal/(nr*ns))%nd) as usize].clone(),instructor:self.instructors[(ordinal/(nr*ns*nd)) as usize].clone()}
    }
}
async fn candidate_axes(tx:&mut db::Transaction<'_>,input:&Candidates)->laravel::Result<Axes>{
        let p=timing::load_profile(tx,&input.term).await?;
        laravel::abort_unless(p.is_some(),409)?;
        let p=p.expect("profile");
        laravel::abort_unless(input.day.as_ref().is_none_or(|day|p.days.contains(day)),422)?;
        let days=if let Some(day)=input.day.as_ref(){vec![day.clone()]}else{p.days.clone()};
        let course=tx.query("SELECT theory,practical FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&input.course).select_one().await?;
        laravel::abort_unless(course.is_some(),404)?;
        let course=course.expect("course");
        let theory=course.try_get::<i64>("theory")?;let practical=course.try_get::<i64>("practical")?;
        let kind=if theory>0&&practical>0{"mixed"}else if theory>0{"theory"}else{"practical"};
        let mut instructors=Vec::<String>::new();let mut slots=Vec::<String>::new();let mut rooms=Vec::<Option<String>>::new();
        // Pre-screen only explicit eligible instructors and exact slot/room types. Report the scope.
        for row in tx.query("SELECT instructor FROM planning_eligibility WHERE term=? AND course=? AND status IN ('تأییدشده','تأیید آزمایشی') ORDER BY instructor LIMIT 10001").bind(&input.term).bind(&input.course).select().await?{
            instructors.push(row.try_get("instructor")?);
        }
        for row in tx.query("SELECT id FROM timing_slots WHERE term=? AND theory=? AND practical=? ORDER BY id LIMIT 105").bind(&input.term).bind(theory).bind(practical).select().await?{
            slots.push(row.try_get("id")?);
        }
        for row in tx.query("SELECT id FROM resource_rooms WHERE term=? AND kind=? ORDER BY id LIMIT 2001").bind(&input.term).bind(kind).select().await?{
            rooms.push(Some(row.try_get("id")?));
        }
        laravel::abort_unless(instructors.len()<=10000&&slots.len()<=104&&rooms.len()<=2000,409)?;
        if !p.require_room{rooms.push(None);}
        let mut reasons=Vec::new();
        if instructors.is_empty(){reasons.push("NO_ELIGIBLE_INSTRUCTOR");}
        if slots.is_empty(){reasons.push("NO_SLOT");}
        if rooms.is_empty(){reasons.push("NO_COMPATIBLE_ROOM");}

    Ok(Axes{instructors,days,slots,rooms,reasons})
}
mod proposals;
pub(super) async fn propose(request:Request)->laravel::Result<Response>{proposals::preview(request).await}
pub(super) async fn apply(request:Request)->laravel::Result<Response>{proposals::apply(request).await}
pub(super) async fn candidates(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Candidates=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.course)&&(0..MAX_REV).contains(&input.expected_revision)
        &&(0..MAX_REV).contains(&input.offset)&&(1..=25).contains(&input.limit)
        &&input.day.as_deref().is_none_or(valid_day),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        academic::named_active(tx,&input.term).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        laravel::abort_unless(revision==input.expected_revision,409)?;
        let axes=candidate_axes(tx,&input).await?;
        let total=axes.total();
        laravel::abort_unless(input.offset<=total,422)?;
        let until=(input.offset+input.limit).min(total);
        let mut results=Vec::new();let mut rejected=BTreeMap::<&'static str,i64>::new();let mut accepted=0_i64;
        for ordinal in input.offset..until{
            let c=axes.command(&input,revision,ordinal);
            let (errors,warnings)=validate(tx,&c,None).await?;
            let ok=errors.is_empty();
            if ok{accepted+=1;}else{for code in &errors{*rejected.entry(*code).or_default()+=1;}}
            if ok||input.include_rejected{
                results.push(json!({"ordinal":ordinal,"course":c.course,"instructor":c.instructor,"day":c.day,"slot":c.slot,"room":c.room,
                    "checksPassed":ok,"errors":errors,"warnings":warnings}));
            }
        }
        Ok(json!({"scope":"single-course-candidates","revision":revision,"term":input.term,"course":input.course,"day":input.day,
            "ranked":false,"optimal":false,"persisted":false,"offset":input.offset,"evaluated":until-input.offset,
            "totalCandidates":total,"acceptedOnPage":accepted,"results":results,"rejectedByCode":rejected,"reasons":axes.reasons,
            "complete":until==total,"nextOffset":if until<total{Some(until)}else{None}}))
    }).await?;Ok(Json(result).with_header("cache-control","no-store"))
}

pub(super) async fn read(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Read=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let term=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(term.is_some(),404)?;
        let archived=term.expect("term").try_get::<i64>("archived")?==1;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        let mut sections=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'id',id,'course',course,'instructor',instructor,'day',day,'slot',slot,'room',room,'state',state,'revision',revision,'locked',json(CASE locked WHEN 1 THEN 'true' ELSE 'false' END)) AS record FROM draft_sections WHERE term=? ORDER BY id").bind(&input.term).select().await?{
            sections.push(serde_json::from_str(&row.try_get::<String>("record")?)?);
        }
        Ok(json!({"scope":"provisional-draft-only","revision":revision,"term":input.term,"archived":archived,"sections":sections,"requiresRevalidation":true}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

// Verify immutable historical transitions and exact current state. Changed planning inputs can
// invalidate a draft; restore retains it and never claims it is currently valid.
fn section_shape(v:&Value,term:&str,id:&str)->bool{
    term_valid(term)&&term_valid(id)&&v["term"]==term&&v["id"]==id&&v.as_object().is_some_and(|o|o.len()==10)
        &&["course","instructor","slot"].iter().all(|k|v[*k].as_str().is_some_and(term_valid))
        &&v["day"].as_str().is_some_and(valid_day)&&v.get("room").is_some_and(|r|r.is_null()||r.as_str().is_some_and(term_valid))
        &&v["locked"].as_bool().is_some()&&v["revision"].as_i64().is_some_and(|n|(1..=MAX_REV).contains(&n))
        &&(v["state"]=="draft"||(v["state"]=="cancelled"&&v["locked"]==false))
}
pub(super) fn validate_snapshot(tables:&BTreeMap<String,Vec<Vec<Value>>>)->laravel::Result<()>{
    let mut replay=BTreeMap::<(String,String),Value>::new();
    for row in &tables["section_audit"]{
        let term=row[1].as_str().unwrap_or_default();let id=row[2].as_str().unwrap_or_default();
        let mut before:Value=serde_json::from_str(row[5].as_str().unwrap_or_default())?;
        let mut after:Value=serde_json::from_str(row[6].as_str().unwrap_or_default())?;
        let key=(term.to_owned(),id.to_owned());let op=row[4].as_str().unwrap_or_default();
        // Preserve old audit bytes; normalize only original create/cancel shapes in memory.
        if after.get("locked").is_none(){
            laravel::abort_unless(after.as_object().is_some_and(|o|o.len()==9)&&
                ((op=="create"&&after["revision"]==1&&before.is_null())||
                 (op=="cancel"&&after["revision"]==2&&before["revision"]==1&&before.as_object().is_some_and(|o|o.len()==9)&&before.get("locked").is_none())),409)?;
            after["locked"]=json!(false);if !before.is_null(){before["locked"]=json!(false);}
        }
        laravel::abort_unless(section_shape(&after,term,id),409)?;
        if op=="create" {
            let rev=row[0].as_i64().unwrap_or_default();
            laravel::abort_unless(rev>0&&id==format!("S-R-{rev}")&&before.is_null()&&!replay.contains_key(&key)&&after["state"]=="draft"&&after["revision"]==1&&after["locked"]==false,409)?;
        }else{
            laravel::abort_unless(replay.get(&key)==Some(&before)&&section_shape(&before,term,id)&&before["state"]=="draft",409)?;
            let previous=before["revision"].as_i64().expect("checked");
            laravel::abort_unless(previous<MAX_REV&&after["revision"]==previous+1,409)?;
            let mut expected=before.clone();expected["revision"]=json!(previous+1);
            match op{
                "update"=>{laravel::abort_unless(before["locked"]==false,409)?;for k in ["course","instructor","day","slot","room"]{expected[k]=after[k].clone();}},
                "cancel"=>{laravel::abort_unless(before["locked"]==false,409)?;expected["state"]=json!("cancelled");},
                "lock"=>{laravel::abort_unless(before["locked"]==false,409)?;expected["locked"]=json!(true);},
                "unlock"=>{laravel::abort_unless(before["locked"]==true,409)?;expected["locked"]=json!(false);},
                _=>{laravel::abort_unless(false,409)?;}
            }
            laravel::abort_unless(after==expected,409)?;
        }
        replay.insert(key,after);
    }
    let mut current=BTreeMap::new();let mut counts=BTreeMap::<String,usize>::new();
    for row in &tables["draft_sections"]{
        let term=row[0].as_str().unwrap_or_default().to_owned();let id=row[1].as_str().unwrap_or_default().to_owned();
        let count=counts.entry(term.clone()).or_default();*count+=1;laravel::abort_unless(*count<=10000,409)?;
        laravel::abort_unless(row[9]==0||row[9]==1,409)?;
        let v=json!({"term":row[0],"id":row[1],"course":row[2],"instructor":row[3],"day":row[4],"slot":row[5],"room":row[6],"state":row[7],"revision":row[8],"locked":row[9]==1});
        laravel::abort_unless(current.insert((term,id),v).is_none(),409)?;
    }
    laravel::abort_unless(current==replay,409)?;
    Ok(())
}
pub(super) async fn seed_world(app:&Application,token:&str)->i64{
    let mut rev=0;
    let mut profile=timing::synthetic_profile();profile["requireRoom"]=json!(true);profile["requireConfirmedRoom"]=json!(true);profile["requireKnownCapacity"]=json!(true);
    let mut setup=vec![
        ("/research/v1/academic/term/create",json!({"name":"First"})),
        ("/research/v1/academic/term/create",json!({"name":"Second"})),
        ("/research/v1/catalog/course/create",json!({"term":"T-R-1","id":"C","name":"Synthetic","theoryCredits":1,"practicalCredits":1})),
        ("/research/v1/catalog/course/create",json!({"term":"T-R-1","id":"D","name":"Synthetic","theoryCredits":4,"practicalCredits":0})),
        ("/research/v1/catalog/instructor/create",json!({"term":"T-R-1","id":"I","name":"Synthetic","appointment":"مدعو","external":false,"maxCredits":2})),
        ("/research/v1/catalog/instructor/create",json!({"term":"T-R-1","id":"J","name":"Synthetic","appointment":"مدعو","external":false,"maxCredits":null})),
        ("/research/v1/timing/profile/create",json!({"term":"T-R-1","profile":profile})),
        ("/research/v1/timing/slot/create",json!({"term":"T-R-1","theoryCredits":1,"practicalCredits":1,"startMinute":660,"endMinute":840,"breakStartMinute":730,"breakEndMinute":760})),
        ("/research/v1/timing/slot/create",json!({"term":"T-R-1","theoryCredits":1,"practicalCredits":1,"startMinute":840,"endMinute":990})),
        ("/research/v1/timing/slot/create",json!({"term":"T-R-1","theoryCredits":4,"practicalCredits":0,"startMinute":480,"endMinute":680})),
        ("/research/v1/resources/room/create",json!({"term":"T-R-1","id":"R","name":"Synthetic","kind":"mixed","capacity":30})),
        ("/research/v1/resources/room/create",json!({"term":"T-R-1","id":"Q","name":"Synthetic","kind":"mixed","capacity":0})),
        ("/research/v1/resources/room/create",json!({"term":"T-R-1","id":"U","name":"Synthetic","kind":"mixed","capacity":null})),
        ("/research/v1/resources/expected-size/save",json!({"term":"T-R-1","course":"C","expectedSize":20})),
        ("/research/v1/planning/demand/save",json!({"term":"T-R-1","course":"C","requested":1})),
    ];
    for instructor in ["I","J"]{
        setup.push(("/research/v1/planning/eligibility/save",json!({"term":"T-R-1","instructor":instructor,"course":"C","status":"تأییدشده"})));
        for (start,end) in [(660,760),(760,990)]{setup.push(("/research/v1/planning/availability/save",json!({"term":"T-R-1","instructor":instructor,"day":"Saturday","startMinute":start,"endMinute":end,"status":"تأییدشده"})));}
    }
    for room in ["R","Q"]{setup.push(("/research/v1/resources/availability/save",json!({"term":"T-R-1","room":room,"day":"Saturday","startMinute":660,"endMinute":990,"status":"تأییدشده"})));}
    for (route,mut input) in setup{
        input["expectedRevision"]=json!(rev);browser(app,route).cookie(SESSION_COOKIE,token).json(input).await.assert_ok();rev+=1;
    }
    rev
}

#[tokio::test]
async fn draft_lifecycle_rejects_conflicts_load_capacity_and_stale_writes()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    let mut rev=seed_world(&app,&token).await;
    let first="M_R_1_1_660_840_730_760";let next="M_R_1_1_840_990_-1_-1";
    let c=|rev:i64,instructor:&str,slot:&str,room:Option<&str>|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":instructor,"day":"Saturday","slot":slot,"room":room});
    let create="/research/v1/sections/create";let check="/research/v1/sections/check";let cancel="/research/v1/sections/cancel";let read="/research/v1/sections/read";
    browser(&app,create).json(c(rev,"I",first,Some("R"))).await.assert_status(401);
    browser(&app,check).cookie(SESSION_COOKIE,&token).json(c(rev,"I",first,Some("Q"))).await.assert_ok().assert_json(json!({"checksPassed":false,"errors":["CAPACITY"]}));
    browser(&app,check).cookie(SESSION_COOKIE,&token).json(c(rev,"I",first,None)).await.assert_ok().assert_json(json!({"checksPassed":false,"errors":["ROOM_MISSING","CAPACITY_UNKNOWN"]}));
    browser(&app,check).cookie(SESSION_COOKIE,&token).json(c(rev,"I","M_R_4_0_480_680_-1_-1",Some("R"))).await.assert_ok().assert_json(json!({"checksPassed":false}));
    browser(&app,check).cookie(SESSION_COOKIE,&token).json(c(rev,"I",first,Some("R"))).await.assert_ok().assert_json(json!({"checksPassed":true,"errors":[]}));
    let id=format!("S-R-{}",rev+1);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(c(rev,"I",first,Some("R"))).await.assert_ok().assert_json(json!({"committed":true,"section":{"id":id,"state":"draft"}}));rev+=1;
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(c(rev-1,"J",next,Some("R"))).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(c(rev,"I",first,Some("R"))).await.assert_ok().assert_json(json!({"committed":false,"revision":rev,"errors":["INSTRUCTOR_OVERLAP","ROOM_OVERLAP","WORKLOAD"]}));
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(c(rev,"J",first,Some("R"))).await.assert_ok().assert_json(json!({"committed":false,"errors":["ROOM_OVERLAP"]}));
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(c(rev,"I",next,Some("R"))).await.assert_ok().assert_json(json!({"committed":false,"errors":["WORKLOAD"]}));
    browser(&app,check).cookie(SESSION_COOKIE,&token).json(c(rev,"J",next,Some("R"))).await.assert_ok().assert_json(json!({"checksPassed":true,"errors":[],"warnings":["TIMING_PROVISIONAL","DEMAND_FILLED","COHORT_NOT_CHECKED","QUALITY_UNKNOWN"]}));
    db.query("CREATE TRIGGER reject_section BEFORE INSERT ON section_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,cancel).cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"expectedSectionRevision":1,"term":"T-R-1","id":id})).await.assert_status(500);
    assert_eq!(db.query("SELECT state FROM draft_sections WHERE term='T-R-1'").scalar::<String>().await?.as_deref(),Some("draft"));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    db.query("DROP TRIGGER reject_section").statement().await?;
    browser(&app,cancel).cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"expectedSectionRevision":1,"term":"T-R-1","id":id})).await.assert_ok().assert_json(json!({"section":{"state":"cancelled","revision":2}}));rev+=1;
    browser(&app,cancel).cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"expectedSectionRevision":1,"term":"T-R-1","id":id})).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(c(rev,"I",first,Some("R"))).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1"})).await.assert_ok();rev+=1;
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(c(rev,"J",next,Some("R"))).await.assert_status(403);
    browser(&app,read).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1"})).await.assert_ok().assert_json(json!({"revision":rev,"archived":true,"requiresRevalidation":true}));
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(2));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(3));
    db.close().await;Ok(())
}

#[tokio::test]
async fn shared_conflict_cases_and_revalidation_after_input_changes()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    let mut rev=seed_world(&app,&token).await;
    let first="M_R_1_1_660_840_730_760";let next="M_R_1_1_840_990_-1_-1";
    let c=|rev:i64,instructor:&str,slot:&str|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":instructor,"day":"Saturday","slot":slot,"room":"R"});
    let one=format!("S-R-{}",rev+1);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(c(rev,"I",first)).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    let fixture:Value=serde_json::from_str(include_str!("../../../../contracts/draft-conflicts/v1/cases.json"))?;
    let cases=fixture["cases"].as_array().expect("cases");assert_eq!(cases.len(),32);
    for case in cases{
        let response=browser(&app,"/research/v1/sections/check").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":case["instructor"],"day":case["day"],"slot":case["slot"],"room":case["room"]})).await;
        response.assert_ok().assert_json(json!({"revision":rev,"checksPassed":case["errors"].as_array().unwrap().is_empty(),"errors":case["errors"]}));
    }
    let audit="/research/v1/sections/revalidate";
    let page=|rev:i64,limit:i64,after:Option<&str>|json!({"expectedRevision":rev,"term":"T-R-1","limit":limit,"after":after});
    browser(&app,audit).json(page(rev,1,None)).await.assert_status(401);
    browser(&app,audit).cookie(SESSION_COOKIE,&token).json(page(rev,26,None)).await.assert_status(422);
    browser(&app,audit).cookie(SESSION_COOKIE,&token).json(page(rev,1,None)).await.assert_ok().assert_json(json!({"revision":rev,"complete":true,"nextAfter":null,"results":[{"id":one,"checksPassed":true,"errors":[]}]}));
    let two=format!("S-R-{}",rev+1);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(c(rev,"J",next)).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    browser(&app,audit).cookie(SESSION_COOKIE,&token).json(page(rev,1,None)).await.assert_ok().assert_json(json!({"revision":rev,"complete":false,"nextAfter":one,"results":[{"id":one,"checksPassed":true,"errors":[]}]}));
    browser(&app,audit).cookie(SESSION_COOKIE,&token).json(page(rev,1,Some(&one))).await.assert_ok().assert_json(json!({"revision":rev,"complete":true,"nextAfter":null,"results":[{"id":two,"checksPassed":true,"errors":[]}]}));
    browser(&app,"/research/v1/planning/availability/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","instructor":"I","day":"Saturday","startMinute":660,"endMinute":760,"status":"نامشخص"})).await.assert_ok();rev+=1;
    browser(&app,audit).cookie(SESSION_COOKIE,&token).json(page(rev-1,1,Some(&one))).await.assert_status(409);
    browser(&app,audit).cookie(SESSION_COOKIE,&token).json(page(rev,25,None)).await.assert_ok().assert_json(json!({"revision":rev,"complete":true,"results":[{"id":one,"checksPassed":false,"errors":["NOT_AVAILABLE"]},{"id":two,"checksPassed":true,"errors":[]}]}));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(2));
    db.close().await;Ok(())
}

#[tokio::test]
async fn draft_edit_lock_dual_revision_conflict_and_atomic_history()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let member=accounts::login_token(&app,"member",&member_secret).await;
    let mut rev=seed_world(&app,&token).await;
    let first="M_R_1_1_660_840_730_760";let next="M_R_1_1_840_990_-1_-1";
    let c=|rev:i64,inst:&str,slot:&str|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":inst,"day":"Saturday","slot":slot,"room":"R"});
    let one=format!("S-R-{}",rev+1);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&member).json(c(rev,"I",first)).await.assert_ok().assert_json(json!({"committed":true,"section":{"locked":false,"revision":1}}));rev+=1;
    let two=format!("S-R-{}",rev+1);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(c(rev,"J",next)).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    let edit=|rev:i64,srev:i64,inst:&str,slot:&str|{let mut v=c(rev,inst,slot);v["id"]=json!(one);v["expectedSectionRevision"]=json!(srev);v};
    let lock=|rev:i64,srev:i64,locked:bool|json!({"expectedRevision":rev,"expectedSectionRevision":srev,"term":"T-R-1","id":one,"locked":locked});
    let cancel=|rev:i64,srev:i64|json!({"expectedRevision":rev,"expectedSectionRevision":srev,"term":"T-R-1","id":one});
    let u="/research/v1/sections/update";let l="/research/v1/sections/lock";let x="/research/v1/sections/cancel";
    browser(&app,u).json(edit(rev,1,"I",first)).await.assert_status(401);
    browser(&app,u).cookie(SESSION_COOKIE,&member).json(edit(rev-1,1,"I",first)).await.assert_status(409);
    browser(&app,u).cookie(SESSION_COOKIE,&member).json(edit(rev,2,"I",first)).await.assert_status(409);
    browser(&app,u).cookie(SESSION_COOKIE,&member).json(edit(rev,1,"J",next)).await.assert_ok().assert_json(json!({"committed":false,"revision":rev,"errors":["INSTRUCTOR_OVERLAP","ROOM_OVERLAP"]}));
    browser(&app,l).cookie(SESSION_COOKIE,&member).json(lock(rev,1,true)).await.assert_ok().assert_json(json!({"section":{"locked":true,"revision":2},"requiresRevalidation":true}));rev+=1;
    browser(&app,u).cookie(SESSION_COOKIE,&token).json(edit(rev,2,"I",first)).await.assert_status(409);
    browser(&app,x).cookie(SESSION_COOKIE,&token).json(cancel(rev,2)).await.assert_status(409);
    browser(&app,l).cookie(SESSION_COOKIE,&token).json(lock(rev,2,true)).await.assert_status(409);
    browser(&app,l).cookie(SESSION_COOKIE,&token).json(lock(rev,2,false)).await.assert_ok().assert_json(json!({"section":{"locked":false,"revision":3}}));rev+=1;
    db.query("CREATE TRIGGER reject_edit BEFORE INSERT ON section_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,u).cookie(SESSION_COOKIE,&member).json(edit(rev,3,"J",first)).await.assert_status(500);
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query("SELECT instructor FROM draft_sections WHERE id=?").bind(&one).scalar::<String>().await?.as_deref(),Some("I"));
    db.query("DROP TRIGGER reject_edit").statement().await?;
    browser(&app,u).cookie(SESSION_COOKIE,&member).json(edit(rev,3,"J",first)).await.assert_ok().assert_json(json!({"committed":true,"section":{"id":one,"instructor":"J","revision":4,"locked":false}}));rev+=1;
    browser(&app,l).cookie(SESSION_COOKIE,&member).json(lock(rev,4,true)).await.assert_ok();rev+=1;
    browser(&app,l).cookie(SESSION_COOKIE,&member).json(lock(rev,5,false)).await.assert_ok();rev+=1;
    browser(&app,x).cookie(SESSION_COOKIE,&member).json(cancel(rev,6)).await.assert_ok().assert_json(json!({"section":{"state":"cancelled","revision":7,"locked":false}}));rev+=1;
    browser(&app,l).cookie(SESSION_COOKIE,&token).json(lock(rev,7,true)).await.assert_status(409);
    browser(&app,u).cookie(SESSION_COOKIE,&token).json(edit(rev,7,"I",first)).await.assert_status(409);
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(8));
    assert_eq!(db.query("SELECT actor FROM section_audit WHERE operation='update'").scalar::<String>().await?.as_deref(),Some("synthetic-member"));
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1"})).await.assert_ok();rev+=1;
    browser(&app,l).cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"expectedSectionRevision":1,"term":"T-R-1","id":two,"locked":true})).await.assert_status(403);
    db.close().await;Ok(())
}

#[tokio::test]
async fn bounded_candidate_pages_reuse_validator_and_remain_read_only()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    let mut rev=seed_world(&app,&token).await;
    let first="M_R_1_1_660_840_730_760";let next="M_R_1_1_840_990_-1_-1";
    let c=|rev:i64,inst:&str,slot:&str|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":inst,"day":"Saturday","slot":slot,"room":"R"});
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(c(rev,"I",first)).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    let route="/research/v1/sections/candidates";
    let page=|rev:i64,course:&str,offset:i64,limit:i64,all:bool,day:Option<&str>|json!({"expectedRevision":rev,"term":"T-R-1","course":course,"offset":offset,"limit":limit,"includeRejected":all,"day":day});
    browser(&app,route).json(page(rev,"C",0,5,false,None)).await.assert_status(401);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev-1,"C",0,5,false,None)).await.assert_status(409);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",0,26,false,None)).await.assert_status(422);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",25,5,false,None)).await.assert_status(422);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",0,5,false,Some("Friday"))).await.assert_status(422);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"Missing",0,5,false,None)).await.assert_status(404);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",0,5,false,None)).await.assert_ok().assert_json(json!({"revision":rev,"totalCandidates":24,"evaluated":5,"acceptedOnPage":0,"results":[],"complete":false,"nextOffset":5}));
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",5,5,true,None)).await.assert_ok().assert_json(json!({"offset":5,"evaluated":5,"nextOffset":10,"acceptedOnPage":0}));
    // The full bounded page finds only J on the adjacent slot with known compatible room R.
    // Unknown or zero capacity and uncovered Sunday remain rejected.
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",0,25,false,None)).await.assert_ok().assert_json(json!({
        "scope":"single-course-candidates","ranked":false,"optimal":false,"persisted":false,"totalCandidates":24,"evaluated":24,
        "acceptedOnPage":1,"complete":true,"nextOffset":null,
        "results":[{"ordinal":16,"course":"C","instructor":"J","day":"Saturday","slot":next,"room":"R","checksPassed":true,"errors":[]}]
    }));
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",24,5,false,None)).await.assert_ok().assert_json(json!({"evaluated":0,"results":[],"complete":true,"nextOffset":null}));
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"C",0,25,false,Some("Saturday"))).await.assert_ok().assert_json(json!({"totalCandidates":12,"acceptedOnPage":1,"results":[{"ordinal":10,"instructor":"J","slot":next,"room":"R"}]}));
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev,"D",0,5,false,None)).await.assert_ok().assert_json(json!({"totalCandidates":0,"evaluated":0,"complete":true,"reasons":["NO_ELIGIBLE_INSTRUCTOR","NO_COMPATIBLE_ROOM"]}));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(1));
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(c(rev,"J",next)).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(page(rev-1,"C",5,5,false,None)).await.assert_status(409);
    db.close().await;Ok(())
}
