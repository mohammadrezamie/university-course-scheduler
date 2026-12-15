// Narrow immutable-create research slice. Updates, aliases, cloning and sections are separate gates.
use super::*;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Create { expected_revision:i64,term:String,id:String,code:Option<String>,name:String,theory_credits:i64,practical_credits:i64 }

pub(super) fn text(value:&str,required:bool)->laravel::Result<String>{
    let s:String=value.trim_matches(js_space).chars().map(|c| match c {
        '\u{06f0}'..='\u{06f9}' => char::from(b'0'+(c as u32-0x06f0) as u8),
        '\u{0660}'..='\u{0669}' => char::from(b'0'+(c as u32-0x0660) as u8),
        _=>c
    }).collect();
    laravel::abort_unless((!required||!s.is_empty()) && s.encode_utf16().count()<=250 && !s.chars().any(|c|c<='\u{001f}'),422)?;
    Ok(s)
}
fn course_value(term:&str,id:&str,code:&str,name:&str,theory:i64,practical:i64)->Value{
    json!({"term":term,"id":id,"code":code,"name":name,"theoryCredits":theory,"practicalCredits":practical,
        "type":if theory>0&&practical>0{"mixed"}else if theory>0{"theory"}else{"practical"}})
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;
    let input:Read=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let row=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;
        let archived=row.expect("checked").try_get::<i64>("archived")?==1;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        let mut courses=Vec::new();
        for row in tx.query("SELECT id,code,name,theory,practical FROM catalog_courses WHERE term=? ORDER BY id").bind(&input.term).select().await? {
            courses.push(course_value(&input.term,&row.try_get::<String>("id")?,&row.try_get::<String>("code")?,&row.try_get::<String>("name")?,row.try_get("theory")?,row.try_get("practical")?));
        }
        Ok(json!({"revision":revision,"term":input.term,"archived":archived,"courses":courses}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn create(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Create=request.parse()?;
    let id=text(&input.id,true)?;let code=text(input.code.as_deref().unwrap_or(""),false)?;let name=text(&input.name,true)?;
    let theory=input.theory_credits;let practical=input.practical_credits;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&id)&&(0..=10000).contains(&theory)&&(0..=10000).contains(&practical)&&theory+practical>0,422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM catalog_courses WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(10000)<10000,409)?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&id).select_one().await?.is_none(),409)?;
        laravel::abort_unless(tx.query("SELECT course FROM catalog_aliases WHERE term=? AND alias=? AND status IN ('تأییدشده','تأیید آزمایشی')").bind(&input.term).bind(&id).select_one().await?.is_none(),409)?;
        tx.query("INSERT INTO catalog_courses VALUES(?,?,?,?,?,?)").bind(&input.term).bind(&id).bind(&code).bind(&name).bind(theory).bind(practical).insert().await?;
        let value=course_value(&input.term,&id,&code,&name,theory,practical);
        let changed=tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(input.expected_revision).update().await?;
        laravel::abort_unless(changed==1,409)?;
        tx.query("INSERT INTO catalog_audit VALUES(?,?,?,?, 'createCourse',?,unixepoch())").bind(input.expected_revision+1).bind(&input.term).bind(&id).bind(&actor).bind(serde_json::to_string(&value)?).insert().await?;
        Ok(json!({"revision":input.expected_revision+1,"result":value}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
#[tokio::test]
async fn distinct_course_signatures_scope_and_rollback()->laravel::Result<()> {
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let root_secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let root=accounts::login_token(&app,"root",&root_secret).await;
    let member=accounts::login_token(&app,"member",&member_secret).await;
    let create="/research/v1/catalog/course/create";let read="/research/v1/catalog/read";
    for (revision,name) in [(0,"First"),(1,"Second")] {
        browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":revision,"name":name})).await.assert_ok();
    }
    let course=|term:&str,id:&str,revision:i64,theory:i64,practical:i64|json!({"term":term,"id":id,"expectedRevision":revision,"code":"۰۰۱","name":" درس آزمایشی ","theoryCredits":theory,"practicalCredits":practical});
    browser(&app,create).json(course("T-R-1","C1",2,3,0)).await.assert_status(401);
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(course("T-R-1","C1",2,0,0)).await.assert_status(422);
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(course("T-R-1","C1",2,3,0)).await.assert_ok().assert_json(json!({"revision":3,"result":{"id":"C1","code":"001","theoryCredits":3,"practicalCredits":0,"type":"theory"}}));
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(course("T-R-1","C1",3,2,1)).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(course("T-R-1","C2",2,2,1)).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(course("T-R-1","C2",3,2,1)).await.assert_ok().assert_json(json!({"revision":4,"result":{"id":"C2","type":"mixed"}}));
    let mut no_code=course("T-R-2","C1",4,0,1);no_code["code"]=json!("");
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(no_code).await.assert_ok().assert_json(json!({"revision":5,"result":{"id":"C1","type":"practical"}}));
    db.query("CREATE TRIGGER reject_catalog BEFORE INSERT ON catalog_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(course("T-R-2","C3",5,2,0)).await.assert_status(500);
    assert_eq!(db.query("SELECT count(*) FROM catalog_courses").scalar::<i64>().await?,Some(3));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(5));
    db.query("DROP TRIGGER reject_catalog").statement().await?;
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":5,"term":"T-R-1"})).await.assert_ok();
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(course("T-R-1","C3",6,2,0)).await.assert_status(403);
    browser(&app,read).cookie(SESSION_COOKIE,&member).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({"revision":6,"term":"T-R-1","archived":true,"courses":[course_value("T-R-1","C1","001","درس آزمایشی",3,0),course_value("T-R-1","C2","001","درس آزمایشی",2,1)]}));
    browser(&app,read).cookie(SESSION_COOKIE,&root).json(json!({"term":"T-R-2"})).await.assert_ok().assert_exact_json(json!({"revision":6,"term":"T-R-2","archived":false,"courses":[course_value("T-R-2","C1","","درس آزمایشی",0,1)]}));
    assert_eq!(db.query("SELECT count(*) FROM catalog_audit WHERE actor='synthetic-member'").scalar::<i64>().await?,Some(2));
    db.close().await;Ok(())
}
