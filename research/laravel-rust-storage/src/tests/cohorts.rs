// Explicit term/program cohorts, not inferred course equivalences or approval.
use super::*;
use std::collections::BTreeMap;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Create{expected_revision:i64,term:String,id:String,program:String,label:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Rule{expected_revision:i64,term:String,course:String,cohort:String,policy:String}
fn policy(s:&str)->bool{matches!(s,"hard"|"soft"|"none"|"pending")}
fn key(kind:&str,v:&Value)->Option<String>{
    let term=v.get("term")?.as_str()?;if !term_valid(term){return None;}
    let id=|k:&str|v.get(k)?.as_str().filter(|s|term_valid(s));
    let arr=match kind{
        "cohort" if v.as_object()?.len()==4=>{
            let label=v.get("label")?.as_str()?;
            if label.is_empty()||label.encode_utf16().count()>250||label.chars().any(|c|c<='\u{001f}')||id("program").is_none(){return None;}
            json!([id("id")?])
        },
        "rule" if v.as_object()?.len()==4=>{
            if !policy(v.get("policy")?.as_str()?){return None;}
            json!([id("course")?,id("cohort")?])
        },
        _=>return None,
    };
    serde_json::to_string(&arr).ok()
}
async fn audit(tx:&mut db::Transaction<'_>,rev:i64,term:&str,actor:&str,kind:&str,before:Value,after:&Value)->laravel::Result<()>{
    let record=key(kind,after);laravel::abort_unless(record.is_some(),422)?;
    laravel::abort_unless(tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(rev).update().await?==1,409)?;
    tx.query("INSERT INTO cohort_audit VALUES(?,?,?,?,?,?,?,unixepoch())").bind(rev+1).bind(term).bind(actor).bind(kind).bind(record.expect("key")).bind(serde_json::to_string(&before)?).bind(serde_json::to_string(after)?).insert().await?;
    Ok(())
}
pub(super) async fn create(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Create=request.parse()?;
    let label=catalog::text(&input.label,true)?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.id)&&term_valid(&input.program),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM academic_programs WHERE term=? AND id=?").bind(&input.term).bind(&input.program).select_one().await?.is_some(),404)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM academic_cohorts WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(2000)<2000,409)?;
        laravel::abort_unless(tx.query("SELECT id FROM academic_cohorts WHERE term=? AND id=?").bind(&input.term).bind(&input.id).select_one().await?.is_none(),409)?;
        tx.query("INSERT INTO academic_cohorts VALUES(?,?,?,?)").bind(&input.term).bind(&input.id).bind(&input.program).bind(&label).insert().await?;
        let after=json!({"term":input.term,"id":input.id,"program":input.program,"label":label});
        audit(tx,input.expected_revision,&input.term,&actor,"cohort",Value::Null,&after).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn save(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Rule=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.course)&&term_valid(&input.cohort)&&policy(&input.policy),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&input.course).select_one().await?.is_some(),404)?;
        laravel::abort_unless(tx.query("SELECT id FROM academic_cohorts WHERE term=? AND id=?").bind(&input.term).bind(&input.cohort).select_one().await?.is_some(),404)?;
        let prior=tx.query("SELECT json_object('term',term,'course',course,'cohort',cohort,'policy',policy) FROM course_cohort_rules WHERE term=? AND course=? AND cohort=?").bind(&input.term).bind(&input.course).bind(&input.cohort).scalar::<String>().await?;
        if prior.is_none(){laravel::abort_unless(tx.query("SELECT count(*) FROM course_cohort_rules WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(20000)<20000,409)?;}
        let before:Value=serde_json::from_str(prior.as_deref().unwrap_or("null"))?;
        tx.query("INSERT INTO course_cohort_rules VALUES(?,?,?,?) ON CONFLICT(term,course,cohort) DO UPDATE SET policy=excluded.policy").bind(&input.term).bind(&input.course).bind(&input.cohort).bind(&input.policy).insert().await?;
        let after=json!({"term":input.term,"course":input.course,"cohort":input.cohort,"policy":input.policy});
        audit(tx,input.expected_revision,&input.term,&actor,"rule",before,&after).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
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
        let mut cohorts=Vec::<Value>::new();let mut rules=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'id',id,'program',program,'label',label) AS record FROM academic_cohorts WHERE term=? ORDER BY id").bind(&input.term).select().await?{cohorts.push(serde_json::from_str(&row.try_get::<String>("record")?)?);}
        for row in tx.query("SELECT json_object('term',term,'course',course,'cohort',cohort,'policy',policy) AS record FROM course_cohort_rules WHERE term=? ORDER BY course,cohort").bind(&input.term).select().await?{rules.push(serde_json::from_str(&row.try_get::<String>("record")?)?);}
        Ok(json!({"revision":revision,"term":input.term,"archived":archived,"cohorts":cohorts,"rules":rules,"coverageConfirmed":false}))
    }).await?;Ok(Json(result).with_header("cache-control","no-store"))
}
// Only explicit hard/soft rules on both different courses can constrain a pair.
// The whole term is used, with the single inspected draft excluded.
pub(super) async fn conflicts(tx:&mut db::Transaction<'_>,term:&str,course:&str,day:&str,start:i64,end:i64,exclude:Option<&str>)->laravel::Result<(bool,bool,bool)>{
    let row=tx.query("SELECT COALESCE(max(CASE WHEN a.policy='hard' OR b.policy='hard' THEN 1 ELSE 0 END),0) AS hard, COALESCE(max(CASE WHEN a.policy='soft' AND b.policy='soft' THEN 1 ELSE 0 END),0) AS soft FROM course_cohort_rules a JOIN course_cohort_rules b ON b.term=a.term AND b.cohort=a.cohort AND b.course<>a.course JOIN draft_sections s ON s.term=b.term AND s.course=b.course AND s.state='draft' JOIN timing_slots t ON t.term=s.term AND t.id=s.slot WHERE a.term=? AND a.course=? AND a.policy IN ('hard','soft') AND b.policy IN ('hard','soft') AND s.day=? AND t.start_minute<? AND t.end_minute>? AND (? IS NULL OR s.id<>?)").bind(term).bind(course).bind(day).bind(end).bind(start).bind(exclude).bind(exclude).select_one().await?.expect("aggregate");
    let known=tx.query("SELECT cohort FROM course_cohort_rules WHERE term=? AND course=? AND policy<>'pending' LIMIT 1").bind(term).bind(course).select_one().await?.is_some();
    Ok((row.try_get::<i64>("hard")?==1,row.try_get::<i64>("soft")?==1,known))
}
pub(super) fn validate_snapshot(tables:&BTreeMap<String,Vec<Vec<Value>>>)->laravel::Result<()>{
    let mut replay=BTreeMap::<(String,String,String),Value>::new();
    for row in &tables["cohort_audit"]{
        let term=row[1].as_str().unwrap_or_default();let kind=row[3].as_str().unwrap_or_default();let record=row[4].as_str().unwrap_or_default();
        let before:Value=serde_json::from_str(row[5].as_str().unwrap_or_default())?;
        let after:Value=serde_json::from_str(row[6].as_str().unwrap_or_default())?;
        laravel::abort_unless(after["term"].as_str()==Some(term)&&key(kind,&after).as_deref()==Some(record),409)?;
        let k=(kind.to_owned(),term.to_owned(),record.to_owned());
        laravel::abort_unless(replay.get(&k).unwrap_or(&Value::Null)==&before&&(kind!="cohort"||before.is_null()),409)?;
        replay.insert(k,after);
    }
    let mut current=BTreeMap::new();let mut count=BTreeMap::<(String,String),usize>::new();
    for (table,kind,limit) in [("academic_cohorts","cohort",2000),("course_cohort_rules","rule",20000)]{
        for row in &tables[table]{
            let v=if kind=="cohort"{json!({"term":row[0],"id":row[1],"program":row[2],"label":row[3]})}else{json!({"term":row[0],"course":row[1],"cohort":row[2],"policy":row[3]})};
            let k=key(kind,&v);laravel::abort_unless(k.is_some(),409)?;
            let term=v["term"].as_str().expect("term").to_owned();
            let n=count.entry((kind.to_owned(),term.clone())).or_default();*n+=1;laravel::abort_unless(*n<=limit,409)?;
            laravel::abort_unless(current.insert((kind.to_owned(),term,k.expect("key")),v).is_none(),409)?;
        }
    }
    laravel::abort_unless(current==replay,409)?;
    Ok(())
}
#[tokio::test]
async fn shared_cohort_policy_cases_and_revalidation()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    let mut rev=sections::seed_world(&app,&token).await;
    let program=format!("P-R-{}",rev+1);
    let mut setup=vec![
        ("/research/v1/academic/program/create",json!({"term":"T-R-1","major":"Synthetic","degree":"Synthetic"})),
        ("/research/v1/cohorts/create",json!({"term":"T-R-1","id":"G","program":program,"label":"Synthetic"})),
        ("/research/v1/catalog/course/create",json!({"term":"T-R-1","id":"E","name":"Synthetic","theoryCredits":1,"practicalCredits":1})),
        ("/research/v1/planning/eligibility/save",json!({"term":"T-R-1","course":"E","instructor":"J","status":"تأییدشده"})),
        ("/research/v1/resources/room/create",json!({"term":"T-R-1","id":"B","name":"Synthetic","kind":"mixed","capacity":30})),
        ("/research/v1/resources/availability/save",json!({"term":"T-R-1","room":"B","day":"Saturday","startMinute":660,"endMinute":990,"status":"تأییدشده"})),
        ("/research/v1/resources/expected-size/save",json!({"term":"T-R-1","course":"E","expectedSize":20})),
    ];
    for (route,input) in &mut setup{input["expectedRevision"]=json!(rev);browser(&app,route).cookie(SESSION_COOKIE,&token).json(input.clone()).await.assert_ok();rev+=1;}
    let rule="/research/v1/cohorts/rule/save";
    let p=|rev:i64,course:&str,policy:&str|json!({"expectedRevision":rev,"term":"T-R-1","course":course,"cohort":"G","policy":policy});
    let c=|rev:i64,course:&str,i:&str,room:&str|json!({"expectedRevision":rev,"term":"T-R-1","course":course,"instructor":i,"day":"Saturday","slot":"M_R_1_1_660_840_730_760","room":room});
    browser(&app,rule).json(p(rev,"C","hard")).await.assert_status(401);
    browser(&app,rule).cookie(SESSION_COOKIE,&token).json(p(rev,"C","invented")).await.assert_status(422);
    browser(&app,"/research/v1/cohorts/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-2","id":"G","program":program,"label":"Synthetic"})).await.assert_status(404);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(c(rev,"C","I","R")).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    let f:Value=serde_json::from_str(include_str!("../../../../contracts/cohort-conflicts/v1/cases.json"))?;
    let cases=f["cases"].as_array().expect("cases");assert_eq!(cases.len(),16);
    for case in cases{
        for (course,field) in [("C","existing"),("E","candidate")]{
            browser(&app,rule).cookie(SESSION_COOKIE,&token).json(p(rev,course,case[field].as_str().unwrap())).await.assert_ok();rev+=1;
        }
        let response=browser(&app,"/research/v1/sections/check").cookie(SESSION_COOKIE,&token).json(c(rev,"E","J","B")).await;
        // Parse the actual response; compare the exact selected codes, not unrelated warnings.
        response.assert_ok().assert_json(json!({"checksPassed":case["hard"]==false,"errors":if case["hard"]==true{json!(["COHORT_OVERLAP"])}else{json!([])}}));
        let expected=if case["soft"]==true{vec!["TIMING_PROVISIONAL","COHORT_WARNING","DEMAND_UNKNOWN","COHORT_COVERAGE_UNKNOWN","QUALITY_UNKNOWN"]}else if case["candidate"]=="pending"{vec!["TIMING_PROVISIONAL","DEMAND_UNKNOWN","COHORT_NOT_CHECKED","QUALITY_UNKNOWN"]}else{vec!["TIMING_PROVISIONAL","DEMAND_UNKNOWN","COHORT_COVERAGE_UNKNOWN","QUALITY_UNKNOWN"]};
        response.assert_json(json!({"warnings":expected}));
    }
    for course in ["C","E"]{browser(&app,rule).cookie(SESSION_COOKIE,&token).json(p(rev,course,"none")).await.assert_ok();rev+=1;}
    let two=format!("S-R-{}",rev+1);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(c(rev,"E","J","B")).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    browser(&app,rule).cookie(SESSION_COOKIE,&token).json(p(rev,"C","hard")).await.assert_ok();rev+=1;
    browser(&app,rule).cookie(SESSION_COOKIE,&token).json(p(rev,"E","soft")).await.assert_ok();rev+=1;
    browser(&app,"/research/v1/sections/revalidate").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","limit":25})).await.assert_ok().assert_json(json!({"results":[{"checksPassed":false,"errors":["COHORT_OVERLAP"]},{"id":two,"checksPassed":false,"errors":["COHORT_OVERLAP"]}]}));
    db.query("CREATE TRIGGER reject_cohort BEFORE INSERT ON cohort_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,rule).cookie(SESSION_COOKIE,&token).json(p(rev,"E","none")).await.assert_status(500);
    assert_eq!(db.query("SELECT policy FROM course_cohort_rules WHERE course='E'").scalar::<String>().await?.as_deref(),Some("soft"));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(2));
    db.close().await;Ok(())
}
