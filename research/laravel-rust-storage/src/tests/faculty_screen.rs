// Deliberately partial screen; never authorizes or persists assignments.
use super::*;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Screen {expected_revision:i64,term:String,course:String,instructor:String,day:String,start_minute:i64,end_minute:i64}
#[derive(Deserialize)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Span {day:String,start_minute:i64,end_minute:i64,status:String}
fn confirmed(s:&str)->bool {matches!(s,"تأییدشده"|"تأیید آزمایشی")}
fn valid_day(s:&str)->bool {matches!(s,"Saturday"|"Sunday"|"Monday"|"Tuesday"|"Wednesday"|"Thursday"|"Friday")}
fn blockers(eligibility:Option<&str>,spans:&[Span],day:&str,start:i64,end:i64,course_credits:i64,max:Option<i64>)->Vec<&'static str>{
    let mut result=Vec::new();
    if !eligibility.is_some_and(confirmed){result.push("NOT_ELIGIBLE");}
    let mut windows:Vec<_>=spans.iter().filter(|s|s.day==day&&confirmed(&s.status)).map(|s|(s.start_minute,s.end_minute)).collect();
    windows.sort_unstable();
    let mut covered=start;
    for (a,b) in windows {if a>covered{break;}covered=covered.max(b);if covered>=end{break;}}
    if covered<end{result.push("NOT_AVAILABLE");}
    // This is a minimum one-course check, not current accumulated workload.
    if max.is_some_and(|cap|course_credits>cap){result.push("WORKLOAD");}
    result
}
pub(super) async fn screen(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Screen=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.course)&&term_valid(&input.instructor)&&valid_day(&input.day)
        &&(0..MAX_REV).contains(&input.expected_revision)&&(0..=1439).contains(&input.start_minute)
        &&(0..=1439).contains(&input.end_minute)&&input.start_minute<input.end_minute,422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        laravel::abort_unless(revision==input.expected_revision,409)?;
        let term=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(term.is_some(),404)?;
        let archived=term.expect("checked").try_get::<i64>("archived")?==1;
        let course=tx.query("SELECT theory,practical FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&input.course).select_one().await?;
        laravel::abort_unless(course.is_some(),404)?;
        let course=course.expect("checked");
        let credits=course.try_get::<i64>("theory")?+course.try_get::<i64>("practical")?;
        let instructor=tx.query("SELECT max_credits FROM catalog_instructors WHERE term=? AND id=?").bind(&input.term).bind(&input.instructor).select_one().await?;
        laravel::abort_unless(instructor.is_some(),404)?;
        let cap=instructor.expect("checked").try_get::<Option<i64>>("max_credits")?;
        let eligibility=tx.query("SELECT status FROM planning_eligibility WHERE term=? AND instructor=? AND course=?").bind(&input.term).bind(&input.instructor).bind(&input.course).scalar::<String>().await?;
        let demand=tx.query("SELECT requested FROM planning_demand WHERE term=? AND course=?").bind(&input.term).bind(&input.course).scalar::<i64>().await?;
        let mut spans=Vec::new();
        // Bound read to this instructor/day. Storage and write caps also apply.
        for row in tx.query("SELECT day,start_minute,end_minute,status FROM planning_availability WHERE term=? AND instructor=? AND day=? ORDER BY start_minute,end_minute LIMIT 20001").bind(&input.term).bind(&input.instructor).bind(&input.day).select().await? {
            spans.push(Span{day:row.try_get("day")?,start_minute:row.try_get("start_minute")?,end_minute:row.try_get("end_minute")?,status:row.try_get("status")?});
        }
        laravel::abort_unless(spans.len()<=20000,409)?;
        let failures=blockers(eligibility.as_deref(),&spans,&input.day,input.start_minute,input.end_minute,credits,cap);
        Ok(json!({"scope":"faculty-inputs-only","revision":revision,"term":input.term,"archived":archived,
            "course":input.course,"instructor":input.instructor,"day":input.day,"startMinute":input.start_minute,"endMinute":input.end_minute,
            "facultyChecksPassed":failures.is_empty(),"blockers":failures,"maxCredits":cap,"demandRequested":demand}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[tokio::test]
async fn shared_faculty_only_cases_match(){
    let f:Value=serde_json::from_str(include_str!("../../../../contracts/faculty-screen/v1/cases.json")).expect("fixture");
    let target=&f["target"];let credits=f["course"]["theoryCredits"].as_i64().unwrap()+f["course"]["practicalCredits"].as_i64().unwrap();
    let mut count=0;
    for e in f["eligibility"].as_array().unwrap(){for a in f["availability"].as_array().unwrap(){for c in f["caps"].as_array().unwrap(){
        let spans:Vec<Span>=serde_json::from_value(a["spans"].clone()).unwrap();
        let actual=blockers(e["value"].as_str(),&spans,target["day"].as_str().unwrap(),target["startMinute"].as_i64().unwrap(),target["endMinute"].as_i64().unwrap(),credits,c["value"].as_i64());
        let mut expected=Vec::new();
        if e["passes"]==false{expected.push("NOT_ELIGIBLE");}
        if a["passes"]==false{expected.push("NOT_AVAILABLE");}
        if c["passes"]==false{expected.push("WORKLOAD");}
        assert_eq!(actual,expected,"fixture {:?} {:?} {:?}",e["value"],a["id"],c["value"]);count+=1;
    }}}
    assert_eq!(count,112);
}

#[tokio::test]
async fn authenticated_screen_uses_revision_pinned_storage_without_writes()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let token=accounts::login_token(&app,"root",&secret).await;
    browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":0,"name":"First"})).await.assert_ok();
    browser(&app,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":1,"term":"T-R-1","id":"C","name":"Synthetic","theoryCredits":2,"practicalCredits":1})).await.assert_ok();
    browser(&app,"/research/v1/catalog/instructor/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":2,"term":"T-R-1","id":"I","name":"Synthetic","appointment":"مدعو","external":false,"maxCredits":3})).await.assert_ok();
    let screen="/research/v1/planning/faculty-screen";
    let query=|rev:i64|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":"I","day":"Saturday","startMinute":600,"endMinute":720});
    browser(&app,screen).json(query(3)).await.assert_status(401);
    browser(&app,screen).cookie(SESSION_COOKIE,&token).json(query(2)).await.assert_status(409);
    browser(&app,screen).cookie(SESSION_COOKIE,&token).json(query(3)).await.assert_ok().assert_json(json!({"scope":"faculty-inputs-only","revision":3,"facultyChecksPassed":false,"blockers":["NOT_ELIGIBLE","NOT_AVAILABLE"],"maxCredits":3,"demandRequested":null}));
    browser(&app,"/research/v1/planning/eligibility/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":3,"term":"T-R-1","instructor":"I","course":"C","status":"تأییدشده"})).await.assert_ok();
    for (rev,start,end) in [(4,600,660),(5,660,720)]{
        browser(&app,"/research/v1/planning/availability/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","instructor":"I","day":"Saturday","startMinute":start,"endMinute":end,"status":"تأیید آزمایشی"})).await.assert_ok();
    }
    browser(&app,"/research/v1/planning/demand/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":6,"term":"T-R-1","course":"C","requested":0})).await.assert_ok();
    browser(&app,screen).cookie(SESSION_COOKIE,&token).json(query(7)).await.assert_ok().assert_exact_json(json!({"scope":"faculty-inputs-only","revision":7,"term":"T-R-1","archived":false,"course":"C","instructor":"I","day":"Saturday","startMinute":600,"endMinute":720,"facultyChecksPassed":true,"blockers":[],"maxCredits":3,"demandRequested":0}));
    let mut unknown=query(7);unknown["course"]=json!("Missing");
    browser(&app,screen).cookie(SESSION_COOKIE,&token).json(unknown).await.assert_status(404);
    let mut invalid=query(7);invalid["endMinute"]=json!(600);
    browser(&app,screen).cookie(SESSION_COOKIE,&token).json(invalid).await.assert_status(422);
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(7));
    assert_eq!(db.query("SELECT count(*) FROM planning_audit").scalar::<i64>().await?,Some(4));
    db.close().await;Ok(())
}
