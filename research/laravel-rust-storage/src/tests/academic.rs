// Research-only academic scope. No course catalog cloning or class links yet.
use super::*;

const ACTOR:&str="SELECT m.id AS id FROM members m JOIN auth_accounts a ON a.id=m.id JOIN auth_sessions s ON s.account_id=m.id WHERE s.token_digest=? AND m.active=1 AND s.generation=a.generation AND s.expires_at>unixepoch()";

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CreateTerm { expected_revision:i64, name:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Archive { expected_revision:i64, term:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Program { expected_revision:i64, term:String, major:String, degree:String, track:Option<String> }

fn label(value:&str,optional:bool)->laravel::Result<String>{
    // NFC parity is intentionally an outstanding qualification gate.
    let replaced=value.replace('ي',"ی").replace('ك',"ک");
    let result=replaced.split(js_space).filter(|x|!x.is_empty()).collect::<Vec<_>>().join(" ");
    laravel::abort_unless((optional||!result.is_empty()) && result.encode_utf16().count()<=120 && !result.chars().any(|c|c<='\u{001f}'),422)?;
    Ok(result)
}
pub(super) async fn actor(tx:&mut db::Transaction<'_>,token:&str)->laravel::Result<String>{
    let row=tx.query(ACTOR).bind(token).select_one().await?;
    laravel::abort_unless(row.is_some(),401)?;
    Ok(row.expect("checked").try_get("id")?)
}
pub(super) async fn begin(tx:&mut db::Transaction<'_>,token:&str,expected:i64)->laravel::Result<String>{
    laravel::abort_unless((0..MAX_REV).contains(&expected),422)?;
    // Acquire the same writer lock as header writes; all authorization and CAS are inside it.
    tx.query("UPDATE workspace_revision SET revision=revision WHERE id=1").update().await?;
    let id=actor(tx,token).await?;
    laravel::abort_unless(tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?==Some(expected),409)?;
    laravel::abort_unless(tx.query("SELECT (SELECT count(*) FROM header_audit)+(SELECT count(*) FROM academic_audit)+(SELECT count(*) FROM catalog_audit)+(SELECT count(*) FROM instructor_audit)+(SELECT count(*) FROM alias_audit)+(SELECT count(*) FROM planning_audit)+(SELECT count(*) FROM timing_audit)+(SELECT count(*) FROM resource_audit)+(SELECT count(*) FROM section_audit)+(SELECT count(*) FROM cohort_audit)").scalar::<i64>().await?.unwrap_or(100000)<100000,409)?;
    Ok(id)
}
async fn audit(tx:&mut db::Transaction<'_>,expected:i64,term:&str,actor:&str,operation:&str,record:&str,before:Value,after:Value)->laravel::Result<()>{
    let changed=tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(expected).update().await?;
    laravel::abort_unless(changed==1,409)?;
    tx.query("INSERT INTO academic_audit VALUES(?,?,?,?,?,?,?,unixepoch())").bind(expected+1).bind(term).bind(actor).bind(operation).bind(record).bind(serde_json::to_string(&before)?).bind(serde_json::to_string(&after)?).insert().await?;
    Ok(())
}
pub(super) async fn named_active(tx:&mut db::Transaction<'_>,term:&str)->laravel::Result<String>{
    let row=tx.query("SELECT t.archived,n.name FROM terms t LEFT JOIN academic_term_names n ON n.term=t.id WHERE t.id=?").bind(term).select_one().await?;
    laravel::abort_unless(row.is_some(),404)?;
    let row=row.expect("checked");
    laravel::abort_unless(row.try_get::<i64>("archived")?==0,403)?;
    let name:Option<String>=row.try_get("name")?;
    laravel::abort_unless(name.is_some(),409)?;
    Ok(name.expect("named"))
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        actor(tx,&token).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        let mut terms=Vec::new();let mut programs=Vec::new();
        for row in tx.query("SELECT t.id,t.archived,n.name FROM terms t LEFT JOIN academic_term_names n ON n.term=t.id ORDER BY t.id").select().await? {
            terms.push(json!({"id":row.try_get::<String>("id")?,"name":row.try_get::<Option<String>>("name")?,"archived":row.try_get::<i64>("archived")?==1}));
        }
        for row in tx.query("SELECT id,term,major,degree,track FROM academic_programs ORDER BY id").select().await? {
            programs.push(json!({"id":row.try_get::<String>("id")?,"term":row.try_get::<String>("term")?,"major":row.try_get::<String>("major")?,"degree":row.try_get::<String>("degree")?,"track":row.try_get::<String>("track")?}));
        }
        Ok(json!({"revision":revision,"terms":terms,"programs":programs}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn create_term(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:CreateTerm=request.parse()?;
    let name=label(&input.name,false)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=begin(tx,&token,input.expected_revision).await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM terms").scalar::<i64>().await?.unwrap_or(20)<20,409)?;
        // Revision-based research identity; no automatic identity mapping from Node.
        let id=format!("T-R-{}",input.expected_revision+1);
        laravel::abort_unless(tx.query("SELECT term FROM academic_term_names WHERE name=?").bind(&name).select_one().await?.is_none(),409)?;
        laravel::abort_unless(tx.query("SELECT id FROM terms WHERE id=?").bind(&id).select_one().await?.is_none(),409)?;
        tx.query("INSERT INTO terms VALUES(?,0,NULL)").bind(&id).insert().await?;
        tx.query("INSERT INTO academic_term_names VALUES(?,?)").bind(&id).bind(&name).insert().await?;
        let value=json!({"id":id,"name":name,"archived":false});
        audit(tx,input.expected_revision,&id,&actor,"createTerm",&id,Value::Null,value.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":value}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn archive_term(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Archive=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=begin(tx,&token,input.expected_revision).await?;
        let name=named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM terms WHERE archived=0").scalar::<i64>().await?.unwrap_or(0)>1,409)?;
        let before=json!({"id":input.term,"name":name,"archived":false});
        let after=json!({"id":input.term,"name":name,"archived":true});
        tx.query("UPDATE terms SET archived=1 WHERE id=? AND archived=0").bind(&input.term).update().await?;
        audit(tx,input.expected_revision,&input.term,&actor,"archiveTerm",&input.term,before,after.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn create_program(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Program=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let major=label(&input.major,false)?;let degree=label(&input.degree,false)?;let track=label(input.track.as_deref().unwrap_or(""),true)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=begin(tx,&token,input.expected_revision).await?;
        named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM academic_programs").scalar::<i64>().await?.unwrap_or(2000)<2000,409)?;
        laravel::abort_unless(tx.query("SELECT id FROM academic_programs WHERE term=? AND major=? AND degree=? AND track=?").bind(&input.term).bind(&major).bind(&degree).bind(&track).select_one().await?.is_none(),409)?;
        let id=format!("P-R-{}",input.expected_revision+1);
        tx.query("INSERT INTO academic_programs VALUES(?,?,?,?,?)").bind(&id).bind(&input.term).bind(&major).bind(&degree).bind(&track).insert().await?;
        let value=json!({"id":id,"term":input.term,"major":major,"degree":degree,"track":track});
        audit(tx,input.expected_revision,&input.term,&actor,"createProgram",&id,Value::Null,value.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":value}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[tokio::test]
async fn registry_permissions_revision_archive_and_rollback()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;
    let root_secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let root=accounts::login_token(&app,"root",&root_secret).await;
    let member=accounts::login_token(&app,"member",&member_secret).await;
    let create="/research/v1/academic/term/create";let archive="/research/v1/academic/term/archive";let program="/research/v1/academic/program/create";
    browser(&app,create).json(json!({"expectedRevision":0,"name":"First"})).await.assert_status(401);
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(json!({"expectedRevision":0,"name":"  ترم   يك "})).await.assert_ok().assert_exact_json(json!({"revision":1,"result":{"id":"T-R-1","name":"ترم یک","archived":false}}));
    browser(&app,archive).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":1,"term":"T-R-1"})).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":1,"name":"ترم یک"})).await.assert_status(409);
    browser(&app,program).cookie(SESSION_COOKIE,&member).json(json!({"expectedRevision":1,"term":"T-R-1","major":"برق","degree":"کارشناسی"})).await.assert_ok().assert_exact_json(json!({"revision":2,"result":{"id":"P-R-2","term":"T-R-1","major":"برق","degree":"کارشناسی","track":""}}));
    browser(&app,program).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":2,"term":"T-R-1","major":"برق","degree":"کارشناسی"})).await.assert_status(409);
    browser(&app,"/research/v1/header/write").cookie(SESSION_COOKIE,&member).json(body("T-R-1",1,"Stale")).await.assert_status(409);
    browser(&app,"/research/v1/header/write").cookie(SESSION_COOKIE,&member).json(body("T-R-1",2,"Retained")).await.assert_ok();
    db.query("CREATE TRIGGER reject_academic BEFORE INSERT ON academic_audit BEGIN SELECT RAISE(ABORT,'synthetic failure'); END").statement().await?;
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":3,"name":"Second"})).await.assert_status(500);
    assert_eq!(db.query("SELECT count(*) FROM terms").scalar::<i64>().await?,Some(1));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(3));
    db.query("DROP TRIGGER reject_academic").statement().await?;
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":3,"name":"Second"})).await.assert_ok();
    browser(&app,archive).cookie(SESSION_COOKIE,&member).json(json!({"expectedRevision":4,"term":"T-R-1"})).await.assert_ok();
    browser(&app,program).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":5,"term":"T-R-1","major":"New","degree":"Test"})).await.assert_status(403);
    browser(&app,"/research/v1/header/write").cookie(SESSION_COOKIE,&member).json(body("T-R-1",5,"Denied")).await.assert_status(403);
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&member).json(json!({"term":"T-R-1"})).await.assert_ok().assert_json(json!({"revision":5,"archived":true,"header":expected("Retained")}));
    let list=browser(&app,"/research/v1/academic/read").cookie(SESSION_COOKIE,&root).json(json!({})).await;
    list.assert_ok().assert_exact_json(json!({"revision":5,"terms":[{"id":"T-R-1","name":"ترم یک","archived":true},{"id":"T-R-4","name":"Second","archived":false}],"programs":[{"id":"P-R-2","term":"T-R-1","major":"برق","degree":"کارشناسی","track":""}]}));
    assert_eq!(db.query("SELECT count(*) FROM academic_audit WHERE actor='synthetic-member'").scalar::<i64>().await?,Some(3));
    assert_eq!(db.query("SELECT count(*) FROM academic_audit").scalar::<i64>().await?,Some(4));
    db.close().await;
    Ok(())
}
