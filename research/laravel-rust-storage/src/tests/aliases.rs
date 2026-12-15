// Explicit, term-scoped alias resolution; no automatic equivalence or scheduling mutation.
use super::*;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Create {
    expected_revision:i64,term:String,course:String,alias:String,curriculum:String,
    status:String,entry_from:Option<String>,entry_through:Option<String>,
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Resolve {term:String,reference:String,curriculum:Option<String>}
fn approved(status:&str)->bool {matches!(status,"تأییدشده"|"تأیید آزمایشی")}
fn value(term:&str,course:&str,alias:&str,curriculum:&str,status:&str,from:&str,through:&str)->Value {
    json!({"term":term,"course":course,"alias":alias,"curriculum":curriculum,"status":status,
        "approved":approved(status),"entryFrom":from,"entryThrough":through})
}
async fn term_exists(tx:&mut db::Transaction<'_>,term:&str)->laravel::Result<bool>{
    let row=tx.query("SELECT archived FROM terms WHERE id=?").bind(term).select_one().await?;
    laravel::abort_unless(row.is_some(),404)?;
    Ok(row.expect("checked").try_get::<i64>("archived")?==1)
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Read=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let archived=term_exists(tx,&input.term).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        let mut aliases=Vec::new();
        for row in tx.query("SELECT course,alias,curriculum,status,entry_from,entry_through FROM catalog_aliases WHERE term=? ORDER BY course,alias,curriculum").bind(&input.term).select().await? {
            aliases.push(value(&input.term,&row.try_get::<String>("course")?,&row.try_get::<String>("alias")?,&row.try_get::<String>("curriculum")?,&row.try_get::<String>("status")?,&row.try_get::<String>("entry_from")?,&row.try_get::<String>("entry_through")?));
        }
        Ok(json!({"revision":revision,"term":input.term,"archived":archived,"aliases":aliases}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn create(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Create=request.parse()?;
    let course=catalog::text(&input.course,true)?;let alias=catalog::text(&input.alias,true)?;
    let chart=catalog::text(&input.curriculum,true)?;let status=catalog::text(&input.status,true)?;
    let from=catalog::text(input.entry_from.as_deref().unwrap_or(""),false)?;let through=catalog::text(input.entry_through.as_deref().unwrap_or(""),false)?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&course)&&matches!(status.as_str(),"تأییدشده"|"تأیید آزمایشی"|"نیازمند تأیید"|"ردشده"),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&course).select_one().await?.is_some(),404)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM catalog_aliases WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(10000)<10000,409)?;
        laravel::abort_unless(tx.query("SELECT course FROM catalog_aliases WHERE term=? AND course=? AND alias=? AND curriculum=?").bind(&input.term).bind(&course).bind(&alias).bind(&chart).select_one().await?.is_none(),409)?;
        if approved(&status) {
            laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=? AND id<>?").bind(&input.term).bind(&alias).bind(&course).select_one().await?.is_none(),409)?;
            laravel::abort_unless(tx.query("SELECT course FROM catalog_aliases WHERE term=? AND alias=? AND curriculum=? AND status IN ('تأییدشده','تأیید آزمایشی')").bind(&input.term).bind(&alias).bind(&chart).select_one().await?.is_none(),409)?;
        }
        tx.query("INSERT INTO catalog_aliases VALUES(?,?,?,?,?,?,?)").bind(&input.term).bind(&course).bind(&alias).bind(&chart).bind(&status).bind(&from).bind(&through).insert().await?;
        let after=value(&input.term,&course,&alias,&chart,&status,&from,&through);
        let changed=tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(input.expected_revision).update().await?;
        laravel::abort_unless(changed==1,409)?;
        tx.query("INSERT INTO alias_audit VALUES(?,?,?,?,?,?, 'createAlias',?,unixepoch())").bind(input.expected_revision+1).bind(&input.term).bind(&course).bind(&alias).bind(&chart).bind(&actor).bind(serde_json::to_string(&after)?).insert().await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn resolve(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Resolve=request.parse()?;
    let reference=catalog::text(&input.reference,true)?;
    let chart=catalog::text(input.curriculum.as_deref().unwrap_or(""),false)?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        term_exists(tx,&input.term).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        let course=if tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&reference).select_one().await?.is_some(){
            reference.clone()
        }else{
            // Entry labels are preserved metadata, as in the reference resolver; no cohort inference.
            let rows=tx.query("SELECT DISTINCT course FROM catalog_aliases WHERE term=? AND alias=? AND status IN ('تأییدشده','تأیید آزمایشی') AND (?='' OR curriculum=?) ORDER BY course LIMIT 2").bind(&input.term).bind(&reference).bind(&chart).bind(&chart).select().await?;
            laravel::abort_unless(!rows.is_empty(),404)?;
            laravel::abort_unless(rows.len()==1,409)?;
            rows[0].try_get::<String>("course")?
        };
        Ok(json!({"revision":revision,"term":input.term,"course":course}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[tokio::test]
async fn explicit_alias_resolution_scope_and_rollback()->laravel::Result<()> {
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let token=accounts::login_token(&app,"root",&secret).await;
    for (revision,name) in [(0,"First"),(1,"Second")] {
        browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":revision,"name":name})).await.assert_ok();
    }
    for (revision,term,id,theory,practical) in [(2,"T-R-1","C1",3,0),(3,"T-R-1","C2",2,1),(4,"T-R-2","C1",3,0)]{
        browser(&app,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":revision,"term":term,"id":id,"code":"001","name":"Synthetic","theoryCredits":theory,"practicalCredits":practical})).await.assert_ok();
    }
    let create="/research/v1/catalog/alias/create";let resolve="/research/v1/catalog/course/resolve";
    let input=|revision:i64,course:&str,alias:&str,chart:&str,status:&str|json!({"expectedRevision":revision,"term":"T-R-1","course":course,"alias":alias,"curriculum":chart,"status":status,"entryFrom":"۱۴۰۰","entryThrough":"۱۴۰۲"});
    browser(&app,create).json(input(5,"C1","Old","A","تأییدشده")).await.assert_status(401);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(5,"missing","Old","A","تأییدشده")).await.assert_status(404);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(5,"C1","C2","A","تأییدشده")).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(5,"C1","Pending","A","نیازمند تأیید")).await.assert_ok();
    browser(&app,resolve).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1","reference":"Pending"})).await.assert_status(404);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(6,"C1","Old","A","تأییدشده")).await.assert_ok().assert_json(json!({"revision":7,"result":{"entryFrom":"1400","entryThrough":"1402","approved":true}}));
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(7,"C2","Old","A","تأیید آزمایشی")).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(7,"C2","Old","B","تأیید آزمایشی")).await.assert_ok();
    browser(&app,resolve).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1","reference":"Old"})).await.assert_status(409);
    for (chart,course) in [("A","C1"),("B","C2")] {
        browser(&app,resolve).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1","reference":"Old","curriculum":chart})).await.assert_ok().assert_exact_json(json!({"revision":8,"term":"T-R-1","course":course}));
    }
    browser(&app,resolve).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-2","reference":"Old","curriculum":"A"})).await.assert_status(404);
    browser(&app,resolve).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1","reference":"C1","curriculum":"B"})).await.assert_ok().assert_json(json!({"course":"C1"}));
    browser(&app,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":8,"term":"T-R-1","id":"Old","code":"","name":"Collision","theoryCredits":1,"practicalCredits":0})).await.assert_status(409);
    db.query("CREATE TRIGGER reject_alias BEFORE INSERT ON alias_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(8,"C1","Rejected","A","ردشده")).await.assert_status(500);
    assert_eq!(db.query("SELECT count(*) FROM catalog_aliases").scalar::<i64>().await?,Some(3));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(8));
    db.query("DROP TRIGGER reject_alias").statement().await?;
    let mut rejected=input(8,"C1","Rejected","A","ردشده");rejected["entryFrom"]=json!("");rejected.as_object_mut().expect("object").remove("entryThrough");
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(rejected).await.assert_ok().assert_json(json!({"result":{"entryFrom":"","entryThrough":""}}));
    browser(&app,resolve).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1","reference":"Rejected"})).await.assert_status(404);
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":9,"term":"T-R-1"})).await.assert_ok();
    browser(&app,create).cookie(SESSION_COOKIE,&token).json(input(10,"C1","New","A","تأییدشده")).await.assert_status(403);
    browser(&app,resolve).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1","reference":"Old","curriculum":"A"})).await.assert_ok().assert_json(json!({"revision":10,"course":"C1"}));
    assert_eq!(db.query("SELECT count(*) FROM alias_audit").scalar::<i64>().await?,Some(4));
    db.close().await;Ok(())
}
