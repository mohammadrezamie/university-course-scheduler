// Research-only immutable instructor creation. Not account provisioning or teaching assignment.
use super::*;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Create {
    expected_revision:i64,term:String,id:String,name:String,appointment:String,
    department:Option<String>,max_credits:Option<i64>,external:bool,
}

fn value(term:&str,id:&str,name:&str,appointment:&str,department:&str,max:Option<i64>,external:bool)->Value{
    json!({"term":term,"id":id,"name":name,"appointment":appointment,"department":department,"maxCredits":max,"external":external})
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
        let mut instructors=Vec::new();
        for row in tx.query("SELECT id,name,appointment,department,max_credits,external FROM catalog_instructors WHERE term=? ORDER BY id").bind(&input.term).select().await? {
            instructors.push(value(&input.term,&row.try_get::<String>("id")?,&row.try_get::<String>("name")?,&row.try_get::<String>("appointment")?,&row.try_get::<String>("department")?,row.try_get::<Option<i64>>("max_credits")?,row.try_get::<i64>("external")?==1));
        }
        Ok(json!({"revision":revision,"term":input.term,"archived":archived,"instructors":instructors}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn create(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Create=request.parse()?;
    let id=catalog::text(&input.id,true)?;let name=catalog::text(&input.name,true)?;
    let appointment=catalog::text(&input.appointment,true)?;let department=catalog::text(input.department.as_deref().unwrap_or(""),false)?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&id)
        && matches!(appointment.as_str(),"هیئت علمی"|"مدعو"|"دستیار آموزشی"|"نامشخص")
        && input.max_credits.is_none_or(|n|(0..=10000).contains(&n))
        && (!input.external||!department.is_empty()),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM catalog_instructors WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(10000)<10000,409)?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_instructors WHERE term=? AND id=?").bind(&input.term).bind(&id).select_one().await?.is_none(),409)?;
        tx.query("INSERT INTO catalog_instructors VALUES(?,?,?,?,?,?,?)").bind(&input.term).bind(&id).bind(&name).bind(&appointment).bind(&department).bind(input.max_credits).bind(i64::from(input.external)).insert().await?;
        let after=value(&input.term,&id,&name,&appointment,&department,input.max_credits,input.external);
        let changed=tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(input.expected_revision).update().await?;
        laravel::abort_unless(changed==1,409)?;
        tx.query("INSERT INTO instructor_audit VALUES(?,?,?,?, 'createInstructor',?,unixepoch())").bind(input.expected_revision+1).bind(&input.term).bind(&id).bind(&actor).bind(serde_json::to_string(&after)?).insert().await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[tokio::test]
async fn instructor_scope_nullable_load_and_atomic_denials()->laravel::Result<()> {
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let root_secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let root=accounts::login_token(&app,"root",&root_secret).await;
    let member=accounts::login_token(&app,"member",&member_secret).await;
    let create="/research/v1/catalog/instructor/create";let read="/research/v1/catalog/instructors/read";
    for (revision,name) in [(0,"First"),(1,"Second")] {
        browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":revision,"name":name})).await.assert_ok();
    }
    let input=|term:&str,id:&str,rev:i64,appointment:&str,department:&str,max:Option<i64>,external:bool|json!({
        "term":term,"id":id,"expectedRevision":rev,"name":" استاد فرضی ","appointment":appointment,
        "department":department,"maxCredits":max,"external":external
    });
    let unknown=input("T-R-1","I1",2,"نامشخص","",None,false);
    let mut omitted=unknown.clone();omitted.as_object_mut().expect("object").remove("department");
    browser(&app,create).json(unknown.clone()).await.assert_status(401);
    browser(&app,read).json(json!({"term":"T-R-1"})).await.assert_status(401);
    for invalid in [
        input("T-R-1","I1",2,"invalid","",None,false),
        input("T-R-1","I1",2,"مدعو"," ",None,true),
        input("T-R-1","I1",2,"مدعو","",Some(-1),false),
        input("T-R-1","I1",2,"مدعو","",Some(10001),false),
    ] {browser(&app,create).cookie(SESSION_COOKIE,&member).json(invalid).await.assert_status(422);}
    let mut external=omitted;external["external"]=json!(true);
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(external).await.assert_status(422);
    let mut forged=unknown.clone();forged["actor"]=json!("synthetic-root");
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(forged).await.assert_status(422);
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(unknown).await.assert_ok().assert_exact_json(json!({"revision":3,"result":value("T-R-1","I1","استاد فرضی","نامشخص","",None,false)}));
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(input("T-R-1","I1",3,"مدعو","",Some(0),false)).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(input("T-R-1","I2",2,"مدعو","",Some(0),false)).await.assert_status(409);
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(input("T-R-1","I2",3,"مدعو","گروه نمونه",Some(0),true)).await.assert_ok();
    let mut internal=input("T-R-2","I1",4,"هیئت علمی","",Some(12),false);internal.as_object_mut().expect("object").remove("department");
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(internal).await.assert_ok();
    db.query("CREATE TRIGGER reject_instructor BEFORE INSERT ON instructor_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(input("T-R-2","I2",5,"دستیار آموزشی","",None,false)).await.assert_status(500);
    assert_eq!(db.query("SELECT count(*) FROM catalog_instructors").scalar::<i64>().await?,Some(3));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(5));
    db.query("DROP TRIGGER reject_instructor").statement().await?;
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":5,"term":"T-R-1"})).await.assert_ok();
    browser(&app,create).cookie(SESSION_COOKIE,&member).json(input("T-R-1","I3",6,"مدعو","",None,false)).await.assert_status(403);
    browser(&app,read).cookie(SESSION_COOKIE,&member).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({"revision":6,"term":"T-R-1","archived":true,"instructors":[value("T-R-1","I1","استاد فرضی","نامشخص","",None,false),value("T-R-1","I2","استاد فرضی","مدعو","گروه نمونه",Some(0),true)]}));
    browser(&app,read).cookie(SESSION_COOKIE,&root).json(json!({"term":"T-R-2"})).await.assert_ok().assert_exact_json(json!({"revision":6,"term":"T-R-2","archived":false,"instructors":[value("T-R-2","I1","استاد فرضی","هیئت علمی","",Some(12),false)]}));
    assert_eq!(db.query("SELECT count(*) FROM instructor_audit WHERE actor='synthetic-member'").scalar::<i64>().await?,Some(2));
    db.close().await;Ok(())
}
