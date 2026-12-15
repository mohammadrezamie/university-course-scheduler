// Bounded deterministic multi-course proposals, not automatic assignment or official approval.
// Candidate pool uses the authoritative persisted validator. Virtual additions then enforce
// cross-addition occupancy, workload, cohort and remaining-demand constraints.
use super::*;
use std::collections::BTreeSet;
use std::cmp::Reverse;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Preview {
    expected_revision:i64,term:String,courses:Vec<String>,max_candidate_checks:i64,
    max_added:i64,beam_width:i64,max_expansions:i64,max_proposals:i64,
}
struct Need {course:String,requested:Option<i64>,active:i64,reasons:Vec<&'static str>}
struct OptionRow {
    c:Command,start:i64,end:i64,credits:i64,max:Option<i64>,base_load:i64,warnings:Vec<&'static str>,
}
type Pairs=BTreeMap<(String,String),(bool,bool)>;
fn pair(pairs:&Pairs,a:&str,b:&str)->(bool,bool){
    if a==b{return(false,false);}
    pairs.get(&(a.to_owned(),b.to_owned())).copied().unwrap_or((false,false))
}
fn overlap(a:&OptionRow,b:&OptionRow)->bool{a.c.day==b.c.day&&a.start<b.end&&b.start<a.end}
fn added_for(state:&[usize],pool:&[OptionRow],course:&str)->i64{
    state.iter().filter(|&&i|pool[i].c.course==course).count() as i64
}
fn compatible(state:&[usize],pool:&[OptionRow],idx:usize,needs:&[Need],pairs:&Pairs)->bool{
    let x=&pool[idx];
    let n=needs.iter().find(|n|n.course==x.c.course).expect("known course");
    if n.requested.is_none_or(|d|n.active+added_for(state,pool,&n.course)>=d){return false;}
    let mut load=x.base_load+x.credits;
    for &i in state{
        let y=&pool[i];
        if y.c.instructor==x.c.instructor{load+=y.credits;}
        if overlap(x,y)&&(x.c.instructor==y.c.instructor||
            (x.c.room.is_some()&&x.c.room==y.c.room)||pair(pairs,&x.c.course,&y.c.course).0){return false;}
    }
    !x.max.is_some_and(|cap|load>cap)
}
fn coverage(state:&[usize],pool:&[OptionRow],needs:&[Need])->i64{
    needs.iter().filter_map(|n|n.requested.filter(|d|*d>0).map(|d|10000*(n.active+added_for(state,pool,&n.course)).min(d)/d)).min().unwrap_or(10000)
}
fn warning_counts(state:&[usize],pool:&[OptionRow],pairs:&Pairs)->(usize,usize,usize){
    let mut timing=0;let mut resource=0;let mut cohort=0;
    for (pos,&i) in state.iter().enumerate(){
        let x=&pool[i];
        timing+=usize::from(x.warnings.contains(&"TIMING_PROVISIONAL"));
        resource+=x.warnings.iter().filter(|&&w|matches!(w,"ROOM_MISSING"|"ROOM_UNCONFIRMED"|"CAPACITY_UNKNOWN")).count();
        cohort+=usize::from(x.warnings.contains(&"COHORT_WARNING"));
        for &j in &state[..pos]{if overlap(x,&pool[j])&&pair(pairs,&x.c.course,&pool[j].c.course).1{cohort+=1;}}
    }
    (timing,resource,cohort)
}
fn solve(pool:&[OptionRow],needs:&[Need],pairs:&Pairs,max_added:usize,width:usize,max_expansions:usize)->(Vec<Vec<usize>>,usize,bool){
    let mut beam=vec![Vec::<usize>::new()];let mut best=beam.clone();let mut expansions=0;let mut limited=false;
    for _ in 0..max_added{
        let mut next=Vec::<Vec<usize>>::new();let mut seen=BTreeSet::new();let mut budget=false;
        'search: for state in &beam{
            for idx in 0..pool.len(){
                if expansions>=max_expansions{budget=true;break 'search;}
                expansions+=1;
                if !compatible(state,pool,idx,needs,pairs){continue;}
                let mut candidate=state.clone();candidate.push(idx);candidate.sort_unstable();
                if seen.insert(candidate.clone()){next.push(candidate);}
            }
        }
        if budget{limited=true;}
        if next.is_empty(){break;}
        next.sort_by_key(|s|{let (t,r,c)=warning_counts(s,pool,pairs);(Reverse(s.len()),Reverse(coverage(s,pool,needs)),t,r,c,s.clone())});
        if next.len()>width{limited=true;next.truncate(width);}
        best=next.clone();beam=next;
        if budget{break;}
    }
    if best[0].len()==max_added&&needs.iter().any(|n|n.requested.is_some_and(|d|n.active+added_for(&best[0],pool,&n.course)<d)){limited=true;}
    (best,expansions,limited)
}

pub(super) async fn preview(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let mut input:Preview=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&(0..MAX_REV).contains(&input.expected_revision)
        &&(1..=20).contains(&input.courses.len())&&input.courses.iter().all(|c|term_valid(c))
        &&input.courses.iter().collect::<BTreeSet<_>>().len()==input.courses.len()
        &&(1..=128).contains(&input.max_candidate_checks)&&(1..=20).contains(&input.max_added)
        &&(1..=8).contains(&input.beam_width)&&(1..=2000).contains(&input.max_expansions)
        &&(1..=3).contains(&input.max_proposals),422)?;
    input.courses.sort();
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;academic::named_active(tx,&input.term).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        laravel::abort_unless(revision==input.expected_revision,409)?;
        let p=timing::load_profile(tx,&input.term).await?;laravel::abort_unless(p.is_some(),409)?;
        // Refuse to plan over an invalid existing draft set. Bound even the base audit.
        let existing=tx.query("SELECT id,course,instructor,day,slot,room FROM draft_sections WHERE term=? AND state='draft' ORDER BY id LIMIT 101").bind(&input.term).select().await?;
        if existing.len()>100{return Ok(json!({"scope":"selected-course-proposals","revision":revision,"status":"limited","reason":"BASE_AUDIT_BUDGET","proposals":[],"optimal":false,"persisted":false,"searchLimited":true,"qualityApplied":false}));}
        let mut conflicts=Vec::new();
        for row in &existing{
            let id=row.try_get::<String>("id")?;
            let c=Command{expected_revision:revision,term:input.term.clone(),course:row.try_get("course")?,instructor:row.try_get("instructor")?,day:row.try_get("day")?,slot:row.try_get("slot")?,room:row.try_get("room")?};
            let (errors,_)=validate(tx,&c,Some(&id)).await?;
            if !errors.is_empty(){conflicts.push(json!({"id":id,"errors":errors}));}
        }
        if !conflicts.is_empty(){return Ok(json!({"scope":"selected-course-proposals","revision":revision,"status":"blocked","conflicts":conflicts,"proposals":[],"optimal":false,"persisted":false,"searchLimited":false,"qualityApplied":false}));}
        let mut needs=Vec::<Need>::new();let mut axes_list=Vec::<(Candidates,Axes)>::new();let mut total=0_i64;
        for course in &input.courses{
            laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(course).select_one().await?.is_some(),404)?;
            let requested=tx.query("SELECT requested FROM planning_demand WHERE term=? AND course=?").bind(&input.term).bind(course).scalar::<i64>().await?;
            let active=tx.query("SELECT count(*) FROM draft_sections WHERE term=? AND course=? AND state='draft'").bind(&input.term).bind(course).scalar::<i64>().await?.expect("count");
            let mut reasons=Vec::new();
            if requested.is_some_and(|d|active<d){
                let c=Candidates{expected_revision:revision,term:input.term.clone(),course:course.clone(),day:None,offset:0,limit:1,include_rejected:false};
                let axes=candidate_axes(tx,&c).await?;
                reasons=axes.reasons.clone();total+=axes.total();
                if total>input.max_candidate_checks{return Ok(json!({"scope":"selected-course-proposals","revision":revision,"status":"limited","reason":"CANDIDATE_BUDGET","candidateSpaceAtLeast":total,"proposals":[],"optimal":false,"persisted":false,"searchLimited":true,"qualityApplied":false}));}
                if axes.total()>0{axes_list.push((c,axes));}
            }else if requested.is_none(){reasons.push("DEMAND_UNKNOWN");}
            needs.push(Need{course:course.clone(),requested,active,reasons});
        }
        let mut pool=Vec::<OptionRow>::new();let mut rejected=BTreeMap::<String,BTreeMap<&'static str,i64>>::new();
        let mut load_cache=BTreeMap::<String,(Option<i64>,i64)>::new();let mut slot_cache=BTreeMap::<String,(i64,i64,i64)>::new();
        for (c,axes) in &axes_list{
            for ordinal in 0..axes.total(){
                let command=axes.command(c,revision,ordinal);
                let (errors,warnings)=validate(tx,&command,None).await?;
                if !errors.is_empty(){
                    let counts=rejected.entry(command.course.clone()).or_default();
                    for code in errors{*counts.entry(code).or_default()+=1;}
                    continue;
                }
                if !load_cache.contains_key(&command.instructor){
                    let row=tx.query("SELECT max_credits FROM catalog_instructors WHERE term=? AND id=?").bind(&input.term).bind(&command.instructor).select_one().await?.expect("validated");
                    let max=row.try_get::<Option<i64>>("max_credits")?;
                    let used=tx.query("SELECT COALESCE(sum(c.theory+c.practical),0) FROM draft_sections s JOIN catalog_courses c ON c.term=s.term AND c.id=s.course WHERE s.term=? AND s.instructor=? AND s.state='draft'").bind(&input.term).bind(&command.instructor).scalar::<i64>().await?.expect("aggregate");
                    load_cache.insert(command.instructor.clone(),(max,used));
                }
                if !slot_cache.contains_key(&command.slot){
                    let row=tx.query("SELECT theory,practical,start_minute,end_minute FROM timing_slots WHERE term=? AND id=?").bind(&input.term).bind(&command.slot).select_one().await?.expect("validated");
                    slot_cache.insert(command.slot.clone(),(row.try_get::<i64>("start_minute")?,row.try_get::<i64>("end_minute")?,row.try_get::<i64>("theory")?+row.try_get::<i64>("practical")?));
                }
                let (max,base_load)=load_cache[&command.instructor];
                let (start,end,credits)=slot_cache[&command.slot];
                pool.push(OptionRow{c:command,start,end,credits,max,base_load,warnings});
            }
        }
        // Precompute shared explicit cohort policies once; no inference for pending/none.
        let mut rules=BTreeMap::<String,BTreeMap<String,String>>::new();
        for c in &input.courses{
            let mut row_map=BTreeMap::new();
            for row in tx.query("SELECT cohort,policy FROM course_cohort_rules WHERE term=? AND course=? AND policy IN ('hard','soft') ORDER BY cohort LIMIT 20001").bind(&input.term).bind(c).select().await?{
                row_map.insert(row.try_get::<String>("cohort")?,row.try_get::<String>("policy")?);
            }
            laravel::abort_unless(row_map.len()<=20000,409)?;rules.insert(c.clone(),row_map);
        }
        let mut pairs=Pairs::new();
        for (i,a) in input.courses.iter().enumerate(){for b in &input.courses[i+1..]{
            let mut hard=false;let mut soft=false;
            for (cohort,p) in &rules[a]{if let Some(q)=rules[b].get(cohort){if p=="hard"||q=="hard"{hard=true;}else{soft=true;}}}
            pairs.insert((a.clone(),b.clone()),(hard,soft));pairs.insert((b.clone(),a.clone()),(hard,soft));
        }}
        let (states,expansions,limited)=solve(&pool,&needs,&pairs,input.max_added as usize,input.beam_width as usize,input.max_expansions as usize);
        let mut proposals=Vec::new();
        let mut complete=false;
        for (i,state) in states.iter().take(input.max_proposals as usize).enumerate(){
            // Independently replay the chosen indices through overlay compatibility.
            let mut checked=Vec::new();
            for &idx in state{laravel::abort_unless(compatible(&checked,&pool,idx,&needs,&pairs),409)?;checked.push(idx);}
            let additions:Vec<_>=state.iter().map(|&idx|{
                let x=&pool[idx];let mut warnings=x.warnings.clone();
                if state.iter().any(|&j|j!=idx&&overlap(x,&pool[j])&&pair(&pairs,&x.c.course,&pool[j].c.course).1)&&!warnings.contains(&"COHORT_WARNING"){warnings.push("COHORT_WARNING");}
                json!({"course":x.c.course,"instructor":x.c.instructor,"day":x.c.day,"slot":x.c.slot,"room":x.c.room,"warnings":warnings})
            }).collect();
            let unmet:Vec<_>=needs.iter().filter_map(|n|{
                let added=added_for(state,&pool,&n.course);
                let remaining=n.requested.map(|d|(d-n.active-added).max(0));
                if remaining==Some(0){return None;}
                Some(json!({"course":n.course,"requested":n.requested,"existing":n.active,"added":added,"remaining":remaining,"reasons":n.reasons,"baseRejectedByCode":rejected.get(&n.course)}))
            }).collect();
            if i==0{complete=unmet.is_empty();}
            let (t,r,c)=warning_counts(state,&pool,&pairs);
            proposals.push(json!({"id":format!("P{}",i+1),"additions":additions,"unmet":unmet,"metrics":{"added":state.len(),"minimumCoverageBps":coverage(state,&pool,&needs),"timingWarnings":t,"resourceWarnings":r,"cohortWarnings":c}}));
        }
        Ok(json!({"scope":"selected-course-proposals","revision":revision,"term":input.term,"courses":input.courses,
            "status":if complete{"complete"}else{"partial"},"proposals":proposals,"existingCount":existing.len(),
            "candidateChecks":total,"baseFeasibleCandidates":pool.len(),"expansions":expansions,"searchLimited":limited,
            "optimal":false,"persisted":false,"qualityApplied":false,"requiresRevalidation":true}))
    }).await?;Ok(Json(result).with_header("cache-control","no-store"))
}


#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Addition {
    course:String,instructor:String,day:String,slot:String,room:Option<String>,
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Apply {
    expected_revision:i64,term:String,additions:Vec<Addition>,
}

// Accept explicit draft additions, not a trusted proposal ID or client-supplied diagnostics.
// Every insert and audit is in the same writer transaction; any error rolls back the batch.
pub(super) async fn apply(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;
    let input:Apply=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&(1..=20).contains(&input.additions.len())
        &&(0..MAX_REV).contains(&input.expected_revision)
        &&input.expected_revision+(input.additions.len() as i64)<MAX_REV,422)?;
    let commands:Vec<Command>=input.additions.into_iter().map(|a|Command{
        expected_revision:input.expected_revision,term:input.term.clone(),
        course:a.course,instructor:a.instructor,day:a.day,slot:a.slot,room:a.room,
    }).collect();
    laravel::abort_unless(commands.iter().all(valid),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        let existing=tx.query("SELECT id,course,instructor,day,slot,room FROM draft_sections WHERE term=? AND state='draft' ORDER BY id LIMIT 101").bind(&input.term).select().await?;
        laravel::abort_unless(existing.len()<=100,409)?;
        for row in &existing{
            let id=row.try_get::<String>("id")?;
            let c=Command{expected_revision:input.expected_revision,term:input.term.clone(),course:row.try_get("course")?,instructor:row.try_get("instructor")?,day:row.try_get("day")?,slot:row.try_get("slot")?,room:row.try_get("room")?};
            let (errors,_)=validate(tx,&c,Some(&id)).await?;
            laravel::abort_unless(errors.is_empty(),409)?;
        }
        let count=tx.query("SELECT count(*) FROM draft_sections WHERE term=?").bind(&input.term).scalar::<i64>().await?.expect("count");
        laravel::abort_unless(count+commands.len() as i64<=10000,409)?;
        let mut revision=input.expected_revision;
        let mut sections=Vec::new();
        for c in &commands{
            // Recheck the revision and the shared audit ceiling for every staged event.
            // begin() also confirms the same authenticated actor under the existing writer lock.
            laravel::abort_unless(academic::begin(tx,&token,revision).await?==actor,409)?;
            let (errors,warnings)=validate(tx,c,None).await?;
            laravel::abort_unless(errors.is_empty()&&!warnings.contains(&"DEMAND_UNKNOWN")&&!warnings.contains(&"DEMAND_FILLED"),409)?;
            let id=format!("S-R-{}",revision+1);
            let after=value(&c.term,&id,&c.course,&c.instructor,&c.day,&c.slot,c.room.as_deref(),"draft",1);
            tx.query("INSERT INTO draft_sections(term,id,course,instructor,day,slot,room,state,revision) VALUES(?,?,?,?,?,?,?,'draft',1)").bind(&c.term).bind(&id).bind(&c.course).bind(&c.instructor).bind(&c.day).bind(&c.slot).bind(c.room.as_deref()).insert().await?;
            event(tx,revision,&c.term,&id,&actor,"create",&Value::Null,&after).await?;
            revision+=1;
            sections.push(json!({"section":after,"warnings":warnings}));
        }
        Ok(json!({"scope":"provisional-draft-only","committed":true,"baseRevision":input.expected_revision,"revision":revision,"sections":sections}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[tokio::test]
async fn bounded_multi_course_preview_can_be_revalidated_and_committed_without_virtual_conflicts()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    let mut rev=seed_world(&app,&token).await;
    let program=format!("P-R-{}",rev+1);
    let mut setup=vec![
        ("/research/v1/academic/program/create",json!({"term":"T-R-1","major":"Synthetic","degree":"Synthetic"})),
        ("/research/v1/cohorts/create",json!({"term":"T-R-1","id":"G","program":program,"label":"Synthetic"})),
        ("/research/v1/catalog/course/create",json!({"term":"T-R-1","id":"E","name":"Synthetic","theoryCredits":1,"practicalCredits":1})),
        ("/research/v1/planning/eligibility/save",json!({"term":"T-R-1","course":"E","instructor":"I","status":"تأییدشده"})),
        ("/research/v1/planning/eligibility/save",json!({"term":"T-R-1","course":"E","instructor":"J","status":"تأییدشده"})),
        ("/research/v1/resources/expected-size/save",json!({"term":"T-R-1","course":"E","expectedSize":20})),
        ("/research/v1/planning/demand/save",json!({"term":"T-R-1","course":"E","requested":1})),
        ("/research/v1/cohorts/rule/save",json!({"term":"T-R-1","course":"C","cohort":"G","policy":"hard"})),
        ("/research/v1/cohorts/rule/save",json!({"term":"T-R-1","course":"E","cohort":"G","policy":"soft"})),
    ];
    for (route,input) in &mut setup{input["expectedRevision"]=json!(rev);browser(&app,route).cookie(SESSION_COOKIE,&token).json(input.clone()).await.assert_ok();rev+=1;}
    let route="/research/v1/sections/propose";
    let p=|rev:i64,checks:i64,added:i64|json!({"expectedRevision":rev,"term":"T-R-1","courses":["E","C"],"maxCandidateChecks":checks,"maxAdded":added,"beamWidth":8,"maxExpansions":2000,"maxProposals":3});
    browser(&app,route).json(p(rev,128,2)).await.assert_status(401);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev-1,128,2)).await.assert_status(409);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev,129,2)).await.assert_status(422);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev,1,2)).await.assert_ok().assert_json(json!({"status":"limited","reason":"CANDIDATE_BUDGET","proposals":[]}));
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev,128,1)).await.assert_ok().assert_json(json!({"status":"partial","searchLimited":true,"proposals":[{"metrics":{"added":1}}]}));
    let response=browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev,128,2)).await;
    response.assert_ok().assert_json(json!({"scope":"selected-course-proposals","status":"complete","revision":rev,"candidateChecks":48,"baseFeasibleCandidates":8,"optimal":false,"persisted":false,"qualityApplied":false,"proposals":[{"metrics":{"added":2,"minimumCoverageBps":10000},"unmet":[]}]}));
    let result=response.json();
    let again=browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev,128,2)).await;
    again.assert_ok();assert_eq!(again.json(),result);
    let mut unknown=p(rev,128,2);unknown["courses"]=json!(["D"]);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(unknown).await.assert_ok().assert_json(json!({"status":"partial","candidateChecks":0,"proposals":[{"unmet":[{"course":"D","requested":null,"remaining":null}]}]}));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(0));
    let additions:Vec<_>=result["proposals"][0]["additions"].as_array().expect("two").iter().map(|option|
        json!({"course":option["course"],"instructor":option["instructor"],"day":option["day"],"slot":option["slot"],"room":option["room"]})).collect();
    let apply_route="/research/v1/sections/apply";
    let batch=json!({"expectedRevision":rev,"term":"T-R-1","additions":additions});
    browser(&app,apply_route).json(batch.clone()).await.assert_status(401);
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let member=accounts::login_token(&app,"member",&member_secret).await;
    let mut stale=batch.clone();stale["expectedRevision"]=json!(rev-1);
    browser(&app,apply_route).cookie(SESSION_COOKIE,&token).json(stale).await.assert_status(409);
    let mut duplicate=batch.clone();duplicate["additions"][1]=additions[0].clone();
    browser(&app,apply_route).cookie(SESSION_COOKIE,&token).json(duplicate).await.assert_status(409);
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    db.query("CREATE TRIGGER reject_second_batch_event BEFORE INSERT ON section_audit WHEN (SELECT count(*) FROM section_audit)=1 BEGIN SELECT RAISE(ABORT,'synthetic second event failure'); END").statement().await?;
    browser(&app,apply_route).cookie(SESSION_COOKIE,&token).json(batch.clone()).await.assert_status(500);
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    db.query("DROP TRIGGER reject_second_batch_event").statement().await?;
    browser(&app,apply_route).cookie(SESSION_COOKIE,&member).json(batch.clone()).await.assert_ok().assert_json(json!({"committed":true,"baseRevision":rev,"revision":rev+2}));
    assert_eq!(db.query("SELECT count(*) FROM section_audit WHERE actor='synthetic-member'").scalar::<i64>().await?,Some(2));
    rev+=2;
    browser(&app,apply_route).cookie(SESSION_COOKIE,&token).json(batch).await.assert_status(409);
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(2));
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev,128,2)).await.assert_ok().assert_json(json!({"status":"complete","candidateChecks":0,"proposals":[{"metrics":{"added":0},"unmet":[]}]}));
    let first=&result["proposals"][0]["additions"][0];let inst=first["instructor"].as_str().expect("inst");
    for (start,end) in [(660,760),(760,990)]{
        browser(&app,"/research/v1/planning/availability/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","instructor":inst,"day":"Saturday","startMinute":start,"endMinute":end,"status":"نامشخص"})).await.assert_ok();rev+=1;
    }
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(p(rev,128,2)).await.assert_ok().assert_json(json!({"status":"blocked","proposals":[],"conflicts":[{"errors":["NOT_AVAILABLE"]}]}));
    let mut blocked=json!({"expectedRevision":rev,"term":"T-R-1","additions":additions});
    blocked["additions"][0]["warnings"]=json!(["UNTRUSTED"]);
    browser(&app,apply_route).cookie(SESSION_COOKIE,&token).json(blocked).await.assert_status(422);
    browser(&app,apply_route).cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","additions":additions})).await.assert_status(409);
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(2));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    db.close().await;Ok(())
}

#[tokio::test]
async fn atomic_apply_preserves_locked_drafts_and_rejects_excess_demand_and_archived_terms()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    let mut rev=seed_world(&app,&token).await;
    let route="/research/v1/sections/apply";
    let first=json!({"course":"C","instructor":"I","day":"Saturday","slot":"M_R_1_1_660_840_730_760","room":"R"});
    let second=json!({"course":"C","instructor":"J","day":"Saturday","slot":"M_R_1_1_840_990_-1_-1","room":"R"});
    let batch=|rev:i64,additions:Value|json!({"expectedRevision":rev,"term":"T-R-1","additions":additions});
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(batch(rev,json!([]))).await.assert_status(422);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(batch(rev,json!(vec![first.clone();21]))).await.assert_status(422);
    // Both individually valid, but the second exceeds the known demand after the first staged insert.
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(batch(rev,json!([first.clone(),second.clone()]))).await.assert_status(409);
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(0));
    let id=format!("S-R-{}",rev+1);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(batch(rev,json!([first]))).await.assert_ok();rev+=1;
    browser(&app,"/research/v1/sections/lock").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"expectedSectionRevision":1,"term":"T-R-1","id":id,"locked":true})).await.assert_ok();rev+=1;
    browser(&app,"/research/v1/planning/demand/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"C","requested":2})).await.assert_ok();rev+=1;
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(batch(rev,json!([second.clone()]))).await.assert_ok();rev+=1;
    assert_eq!(db.query("SELECT count(*) FROM draft_sections WHERE locked=1 AND revision=2").scalar::<i64>().await?,Some(1));
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1"})).await.assert_ok();rev+=1;
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(batch(rev,json!([second]))).await.assert_status(403);
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(2));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(3));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    db.close().await;Ok(())
}
