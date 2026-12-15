// Coherent research input boundary. No automatic scheduling or production data access.
use super::*;

fn valid_status(s:&str)->bool {matches!(s,"تأییدشده"|"تأیید آزمایشی"|"نامشخص")}
fn valid_day(s:&str)->bool {matches!(s,"Saturday"|"Sunday"|"Monday"|"Tuesday"|"Wednesday"|"Thursday"|"Friday")}

// Derive canonical audit keys from typed record data; validate old and current record shape.
pub(super) fn record_key(kind:&str,v:&Value)->Option<String>{
    let object=v.as_object()?;
    let term=v.get("term")?.as_str()?;
    if !term_valid(term){return None;}
    let id=|name:&str|v.get(name)?.as_str().filter(|s|term_valid(s));
    let integer=|name:&str|minmax(v.get(name)?.as_i64()?,0,10000);
    let status=||v.get("status")?.as_str().filter(|s|valid_status(s));
    let key=match kind {
        "eligibility" if object.len()==5=>{
            status()?;
            if !v.get("priority")?.is_null(){integer("priority")?;}
            json!([id("instructor")?,id("course")?])
        },
        "availability" if object.len()==6=>{
            status()?;
            let day=v.get("day")?.as_str().filter(|s|valid_day(s))?;
            let start=minmax(v.get("startMinute")?.as_i64()?,0,1439)?;
            let end=minmax(v.get("endMinute")?.as_i64()?,0,1439)?;
            if start>=end{return None;}
            json!([id("instructor")?,day,start,end])
        },
        "demand" if object.len()==3=>{integer("requested")?;json!([id("course")?])},
        _=>return None,
    };
    serde_json::to_string(&key).ok()
}
fn minmax(n:i64,min:i64,max:i64)->Option<i64>{(min..=max).contains(&n).then_some(n)}
async fn finish(tx:&mut db::Transaction<'_>,expected:i64,term:&str,actor:&str,kind:&str,before:Value,after:Value)->laravel::Result<()>{
    let key=record_key(kind,&after);
    laravel::abort_unless(key.is_some(),422)?;
    let key=key.expect("validated");
    let changed=tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(expected).update().await?;
    laravel::abort_unless(changed==1,409)?;
    tx.query("INSERT INTO planning_audit VALUES(?,?,?,?,?,?,?,unixepoch())").bind(expected+1).bind(term).bind(actor).bind(kind).bind(key).bind(serde_json::to_string(&before)?).bind(serde_json::to_string(&after)?).insert().await?;
    Ok(())
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Read=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let row=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;
        let archived=row.expect("checked").try_get::<i64>("archived")?==1;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        let mut eligibility=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'instructor',instructor,'course',course,'status',status,'priority',priority) AS record FROM planning_eligibility WHERE term=? ORDER BY instructor,course").bind(&input.term).select().await? {
            eligibility.push(serde_json::from_str(&row.try_get::<String>("record")?)?);
        }
        let mut availability=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'instructor',instructor,'day',day,'startMinute',start_minute,'endMinute',end_minute,'status',status) AS record FROM planning_availability WHERE term=? ORDER BY instructor,day,start_minute,end_minute").bind(&input.term).select().await? {
            availability.push(serde_json::from_str(&row.try_get::<String>("record")?)?);
        }
        let mut demand=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'course',course,'requested',requested) AS record FROM planning_demand WHERE term=? ORDER BY course").bind(&input.term).select().await? {
            demand.push(serde_json::from_str(&row.try_get::<String>("record")?)?);
        }
        Ok(json!({"revision":revision,"term":input.term,"archived":archived,"eligibility":eligibility,"availability":availability,"demand":demand}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Eligibility { expected_revision:i64,term:String,instructor:String,course:String,status:String,priority:Option<i64> }
pub(super) async fn eligibility(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Eligibility=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.instructor)&&term_valid(&input.course)&&valid_status(&input.status)&&input.priority.is_none_or(|n|(0..=10000).contains(&n)),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_instructors WHERE term=? AND id=?").bind(&input.term).bind(&input.instructor).select_one().await?.is_some(),404)?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&input.course).select_one().await?.is_some(),404)?;
        let previous=tx.query("SELECT json_object('term',term,'instructor',instructor,'course',course,'status',status,'priority',priority) FROM planning_eligibility WHERE term=? AND instructor=? AND course=?").bind(&input.term).bind(&input.instructor).bind(&input.course).scalar::<String>().await?;
        if previous.is_none(){
            laravel::abort_unless(tx.query("SELECT count(*) FROM planning_eligibility WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(20000)<20000,409)?;
        }
        let before:Value=serde_json::from_str(previous.as_deref().unwrap_or("null"))?;
        tx.query("INSERT INTO planning_eligibility(term,instructor,course,status,priority) VALUES(?,?,?,?,?) ON CONFLICT(term,instructor,course) DO UPDATE SET status=excluded.status,priority=excluded.priority").bind(&input.term).bind(&input.instructor).bind(&input.course).bind(&input.status).bind(input.priority).insert().await?;
        let after=json!({"term":input.term,"instructor":input.instructor,"course":input.course,"status":input.status,"priority":input.priority});
        finish(tx,input.expected_revision,&input.term,&actor,"eligibility",before,after.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}


#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Availability { expected_revision:i64,term:String,instructor:String,day:String,start_minute:i64,end_minute:i64,status:String }
pub(super) async fn availability(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Availability=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.instructor)&&valid_day(&input.day)&&valid_status(&input.status)&&(0..=1439).contains(&input.start_minute)&&(0..=1439).contains(&input.end_minute)&&input.start_minute<input.end_minute,422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_instructors WHERE term=? AND id=?").bind(&input.term).bind(&input.instructor).select_one().await?.is_some(),404)?;
        let previous=tx.query("SELECT json_object('term',term,'instructor',instructor,'day',day,'startMinute',start_minute,'endMinute',end_minute,'status',status) FROM planning_availability WHERE term=? AND instructor=? AND day=? AND start_minute=? AND end_minute=?").bind(&input.term).bind(&input.instructor).bind(&input.day).bind(input.start_minute).bind(input.end_minute).scalar::<String>().await?;
        if previous.is_none(){
            laravel::abort_unless(tx.query("SELECT count(*) FROM planning_availability WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(20000)<20000,409)?;
        }
        let before:Value=serde_json::from_str(previous.as_deref().unwrap_or("null"))?;
        tx.query("INSERT INTO planning_availability(term,instructor,day,start_minute,end_minute,status) VALUES(?,?,?,?,?,?) ON CONFLICT(term,instructor,day,start_minute,end_minute) DO UPDATE SET status=excluded.status").bind(&input.term).bind(&input.instructor).bind(&input.day).bind(input.start_minute).bind(input.end_minute).bind(&input.status).insert().await?;
        let after=json!({"term":input.term,"instructor":input.instructor,"day":input.day,"startMinute":input.start_minute,"endMinute":input.end_minute,"status":input.status});
        finish(tx,input.expected_revision,&input.term,&actor,"availability",before,after.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}


#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Demand { expected_revision:i64,term:String,course:String,requested:i64 }
pub(super) async fn demand(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Demand=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.course)&&(0..=10000).contains(&input.requested),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&input.course).select_one().await?.is_some(),404)?;
        let previous=tx.query("SELECT json_object('term',term,'course',course,'requested',requested) FROM planning_demand WHERE term=? AND course=?").bind(&input.term).bind(&input.course).scalar::<String>().await?;
        if previous.is_none(){
            laravel::abort_unless(tx.query("SELECT count(*) FROM planning_demand WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(20000)<20000,409)?;
        }
        let before:Value=serde_json::from_str(previous.as_deref().unwrap_or("null"))?;
        tx.query("INSERT INTO planning_demand(term,course,requested) VALUES(?,?,?) ON CONFLICT(term,course) DO UPDATE SET requested=excluded.requested").bind(&input.term).bind(&input.course).bind(input.requested).insert().await?;
        let after=json!({"term":input.term,"course":input.course,"requested":input.requested});
        finish(tx,input.expected_revision,&input.term,&actor,"demand",before,after.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}


#[tokio::test]
async fn coherent_inputs_updates_scope_archive_and_atomic_rollback()->laravel::Result<()> {
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let root_secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let root=accounts::login_token(&app,"root",&root_secret).await;
    let member=accounts::login_token(&app,"member",&member_secret).await;
    for (revision,name) in [(0,"First"),(1,"Second")] {
        browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":revision,"name":name})).await.assert_ok();
    }
    browser(&app,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":2,"term":"T-R-1","id":"C1","name":"Synthetic","theoryCredits":3,"practicalCredits":0})).await.assert_ok();
    browser(&app,"/research/v1/catalog/instructor/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":3,"term":"T-R-1","id":"I1","name":"Synthetic","appointment":"مدعو","external":false})).await.assert_ok();
    let eligibility="/research/v1/planning/eligibility/save";let availability="/research/v1/planning/availability/save";let demand="/research/v1/planning/demand/save";let read="/research/v1/planning/read";
    let e=|rev:i64,term:&str,status:&str,priority:Option<i64>|json!({"expectedRevision":rev,"term":term,"instructor":"I1","course":"C1","status":status,"priority":priority});
    let a=|rev:i64,day:&str,start:i64,end:i64,status:&str|json!({"expectedRevision":rev,"term":"T-R-1","instructor":"I1","day":day,"startMinute":start,"endMinute":end,"status":status});
    let d=|rev:i64,n:i64|json!({"expectedRevision":rev,"term":"T-R-1","course":"C1","requested":n});
    browser(&app,read).json(json!({"term":"T-R-1"})).await.assert_status(401);
    browser(&app,eligibility).cookie(SESSION_COOKIE,&member).json(e(4,"T-R-2","تأییدشده",None)).await.assert_status(404);
    browser(&app,eligibility).cookie(SESSION_COOKIE,&member).json(e(4,"T-R-1","invalid",None)).await.assert_status(422);
    browser(&app,eligibility).cookie(SESSION_COOKIE,&member).json(e(4,"T-R-1","نامشخص",None)).await.assert_ok();
    browser(&app,eligibility).cookie(SESSION_COOKIE,&root).json(e(4,"T-R-1","تأییدشده",Some(0))).await.assert_status(409);
    browser(&app,eligibility).cookie(SESSION_COOKIE,&root).json(e(5,"T-R-1","تأییدشده",Some(0))).await.assert_ok();
    browser(&app,availability).cookie(SESSION_COOKIE,&member).json(a(6,"Saturday",600,599,"تأییدشده")).await.assert_status(422);
    browser(&app,availability).cookie(SESSION_COOKIE,&member).json(a(6,"Saturday",600,720,"نامشخص")).await.assert_ok();
    browser(&app,availability).cookie(SESSION_COOKIE,&root).json(a(7,"Saturday",600,720,"تأییدشده")).await.assert_ok();
    browser(&app,demand).cookie(SESSION_COOKIE,&member).json(d(8,-1)).await.assert_status(422);
    browser(&app,demand).cookie(SESSION_COOKIE,&member).json(d(8,0)).await.assert_ok();
    db.query("CREATE TRIGGER reject_planning BEFORE INSERT ON planning_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,demand).cookie(SESSION_COOKIE,&root).json(d(9,3)).await.assert_status(500);
    assert_eq!(db.query("SELECT requested FROM planning_demand WHERE term='T-R-1' AND course='C1'").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(9));
    db.query("DROP TRIGGER reject_planning").statement().await?;
    browser(&app,demand).cookie(SESSION_COOKIE,&root).json(d(9,3)).await.assert_ok();
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&member).json(json!({"expectedRevision":10,"term":"T-R-1"})).await.assert_ok();
    browser(&app,demand).cookie(SESSION_COOKIE,&root).json(d(11,4)).await.assert_status(403);
    browser(&app,read).cookie(SESSION_COOKIE,&member).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({
        "revision":11,"term":"T-R-1","archived":true,
        "eligibility":[{"term":"T-R-1","instructor":"I1","course":"C1","status":"تأییدشده","priority":0}],
        "availability":[{"term":"T-R-1","instructor":"I1","day":"Saturday","startMinute":600,"endMinute":720,"status":"تأییدشده"}],
        "demand":[{"term":"T-R-1","course":"C1","requested":3}]
    }));
    browser(&app,read).cookie(SESSION_COOKIE,&root).json(json!({"term":"T-R-2"})).await.assert_ok().assert_exact_json(json!({"revision":11,"term":"T-R-2","archived":false,"eligibility":[],"availability":[],"demand":[]}));
    assert_eq!(db.query("SELECT count(*) FROM planning_audit").scalar::<i64>().await?,Some(6));
    let prior=db.query("SELECT before_value FROM planning_audit WHERE revision=10").scalar::<String>().await?.expect("audit");
    assert_eq!(serde_json::from_str::<Value>(&prior)?,json!({"term":"T-R-1","course":"C1","requested":0}));
    db.close().await;Ok(())
}
