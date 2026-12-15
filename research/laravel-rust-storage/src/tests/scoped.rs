// Separate test-only database and route graph. No global legacy planner routes.
use super::*;
db::migrations!(fn scope_migrations = "migrations-scoped");
const AUTH:&str="SELECT a.id,a.role FROM auth_accounts a JOIN members m ON m.id=a.id JOIN auth_sessions s ON s.account_id=a.id WHERE s.token_digest=? AND m.active=1 AND s.generation=a.generation AND s.expires_at>unixepoch()";
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Named { name:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Archive { term:String,expected_revision:i64 }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Space { space:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Invite { space:String,expected_revision:i64,name:String,role:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Revoke { space:String,expected_revision:i64,target:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CreateFile { space:String,term:String,expected_revision:i64,expected_term_revision:i64,name:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Cursor { space:String,term:String,revision:i64,term_revision:i64,after:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Page { space:String,term:String,expected_revision:i64,expected_term_revision:i64,limit:i64,cursor:Option<Cursor> }

fn label(x:&str)->laravel::Result<String>{
    let s=x.trim_matches(js_space);
    laravel::abort_unless(!s.is_empty()&&s.encode_utf16().count()<=120&&!s.chars().any(|c|c.is_control()),422)?;
    Ok(s.to_owned())
}
fn reply(v:Value)->Response{Json(v).with_header("cache-control","no-store")}
async fn actor(tx:&mut db::Transaction<'_>,token:&str)->laravel::Result<(String,String)>{
    let row=tx.query(AUTH).bind(token).select_one().await?;
    laravel::abort_unless(row.is_some(),401)?;
    let row=row.expect("authenticated");Ok((row.try_get("id")?,row.try_get("role")?))
}
async fn writer(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
    tx.query("UPDATE auth_throttle SET attempts=attempts WHERE id=1").update().await?;Ok(())
}
async fn access(tx:&mut db::Transaction<'_>,token:&str,space:&str)->laravel::Result<(String,String,i64)>{
    let (id,global)=actor(tx,token).await?;
    let row=tx.query("SELECT s.revision,CASE WHEN ?='root' THEN 'root' ELSE m.role END AS role FROM scope_spaces s LEFT JOIN scope_memberships m ON m.space=s.id AND m.actor=? AND m.active=1 WHERE s.id=? AND (?='root' OR m.actor IS NOT NULL)").bind(&global).bind(&id).bind(space).bind(&global).select_one().await?;
    laravel::abort_unless(row.is_some(),404)?;
    let row=row.expect("authorized scope");Ok((id,row.try_get("role")?,row.try_get("revision")?))
}
async fn event(tx:&mut db::Transaction<'_>,space:Option<&str>,term:Option<&str>,rev:i64,actor:&str,role:&str,op:&str,entity:&str,before:Value,after:Value)->laravel::Result<()>{
    let mut keys=std::collections::BTreeSet::new();
    if let Some(o)=before.as_object(){keys.extend(o.keys().cloned());}
    if let Some(o)=after.as_object(){keys.extend(o.keys().cloned());}
    let fields=keys.into_iter().filter(|k|before.get(k)!=after.get(k)).collect::<Vec<_>>();
    tx.query("INSERT INTO scope_events VALUES(?,?,?,?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
        .bind(accounts::random()).bind(space).bind(term).bind(rev).bind(actor).bind(role).bind(op).bind(entity)
        .bind(serde_json::to_string(&before)?).bind(serde_json::to_string(&after)?).bind(serde_json::to_string(&fields)?).insert().await?;Ok(())
}
async fn bump(tx:&mut db::Transaction<'_>,space:&str,actual:i64,expected:i64)->laravel::Result<i64>{
    laravel::abort_unless((1..MAX_REV).contains(&expected),422)?;
    laravel::abort_unless(actual==expected,409)?;
    let n=tx.query("UPDATE scope_spaces SET revision=revision+1 WHERE id=? AND revision=?").bind(space).bind(expected).update().await?;
    laravel::abort_unless(n==1,409)?;Ok(expected+1)
}
async fn create_space(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Named=request.parse()?;let name=label(&input.name)?;
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        let id=accounts::random();let value=json!({"id":id,"name":name,"revision":1});
        tx.query("INSERT INTO scope_spaces VALUES(?,?,1)").bind(&id).bind(&name).insert().await?;
        event(tx,Some(&id),None,1,&actor,&role,"createWorkspace",&id,Value::Null,value.clone()).await?;
        Ok(value)
    }).await?;Ok(reply(v))
}
async fn publish(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Named=request.parse()?;let name=label(&input.name)?;
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        laravel::abort_unless(tx.query("SELECT id FROM scope_terms WHERE name=?").bind(&name).select_one().await?.is_none(),409)?;
        let id=accounts::random();let value=json!({"id":id,"name":name,"archived":false,"revision":1});
        tx.query("INSERT INTO scope_terms VALUES(?,?,0,1)").bind(&id).bind(&name).insert().await?;
        event(tx,None,Some(&id),1,&actor,&role,"publishTerm",&id,Value::Null,value.clone()).await?;Ok(value)
    }).await?;Ok(reply(v))
}
async fn archive(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Archive=request.parse()?;
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        let row=tx.query("SELECT name,archived,revision FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
        let rev:i64=row.try_get("revision")?;
        laravel::abort_unless(rev==input.expected_revision&&rev<MAX_REV&&row.try_get::<i64>("archived")?==0,409)?;
        let name:String=row.try_get("name")?;
        let before=json!({"id":input.term,"name":name,"archived":false,"revision":rev});
        let after=json!({"id":input.term,"name":name,"archived":true,"revision":rev+1});
        tx.query("UPDATE scope_terms SET archived=1,revision=revision+1 WHERE id=?").bind(&input.term).update().await?;
        event(tx,None,Some(&input.term),rev+1,&actor,&role,"archiveTerm",&input.term,before,after.clone()).await?;Ok(after)
    }).await?;Ok(reply(v))
}
async fn terms(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Space=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        let (_,role,revision)=access(tx,&token,&input.space).await?;let mut terms=Vec::new();
        for row in tx.query("SELECT id,name,archived,revision FROM scope_terms ORDER BY id").select().await?{
            terms.push(json!({"id":row.try_get::<String>("id")?,"name":row.try_get::<String>("name")?,"archived":row.try_get::<i64>("archived")?==1,"revision":row.try_get::<i64>("revision")?}));
        }
        Ok(json!({"revision":revision,"role":role,"terms":terms}))
    }).await?;Ok(reply(v))
}
async fn invite(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Invite=request.parse()?;let name=label(&input.name)?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        laravel::abort_unless((role=="root"&&matches!(input.role.as_str(),"manager"|"representative"))||(role=="manager"&&input.role=="representative"),403)?;
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        // Server-generated login avoids probing global usernames. Named display label is scoped.
        let id=accounts::random();let username=format!("u-{}",&id[..32]);
        let secret=accounts::add(tx,&id,&username,"member").await?;
        tx.query("INSERT INTO scope_memberships VALUES(?,?,?,1,?)").bind(&input.space).bind(&id).bind(&input.role).bind(&name).insert().await?;
        let membership=json!({"actor":id,"role":input.role,"active":true,"name":name,"accountCreated":true});
        event(tx,Some(&input.space),None,next,&actor,&role,"createRepresentativeOrManager",&id,Value::Null,membership.clone()).await?;
        Ok(json!({"revision":next,"membership":membership,"username":username,"secret":secret}))
    }).await?;Ok(reply(v))
}
async fn revoke(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Revoke=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        laravel::abort_unless(matches!(role.as_str(),"root"|"manager"),403)?;
        let row=tx.query("SELECT role,label FROM scope_memberships WHERE space=? AND actor=? AND active=1").bind(&input.space).bind(&input.target).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("membership");
        let target_role:String=row.try_get("role")?;let name:String=row.try_get("label")?;
        laravel::abort_unless(role=="root"||target_role=="representative",403)?;
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        let before=json!({"actor":input.target,"role":target_role,"name":name,"active":true});
        let after=json!({"actor":input.target,"role":target_role,"name":name,"active":false});
        tx.query("UPDATE scope_memberships SET active=0 WHERE space=? AND actor=?").bind(&input.space).bind(&input.target).update().await?;
        event(tx,Some(&input.space),None,next,&actor,&role,"revokeMembership",&input.target,before,after.clone()).await?;
        Ok(json!({"revision":next,"membership":after}))
    }).await?;Ok(reply(v))
}
async fn create_file(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:CreateFile=request.parse()?;let name=label(&input.name)?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        let row=tx.query("SELECT archived,revision FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
        laravel::abort_unless(row.try_get::<i64>("archived")?==0,403)?;
        laravel::abort_unless(row.try_get::<i64>("revision")?==input.expected_term_revision,409)?;
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        let id=accounts::random();let file=json!({"id":id,"term":input.term,"name":name});
        tx.query("INSERT INTO scope_files VALUES(?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(&name).insert().await?;
        event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"createFile",&id,Value::Null,file.clone()).await?;
        Ok(json!({"revision":next,"file":file}))
    }).await?;Ok(reply(v))
}
async fn list(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Page=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        let (_,_,rev)=access(tx,&token,&input.space).await?;
        let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
        let tr:i64=row.try_get("revision")?;let archived=row.try_get::<i64>("archived")?==1;
        laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
        laravel::abort_unless((1..=100).contains(&input.limit),422)?;
        let after=if let Some(c)=&input.cursor{
            laravel::abort_unless(c.space==input.space&&c.term==input.term&&c.revision==rev&&c.term_revision==tr,422)?;
            laravel::abort_unless(tx.query("SELECT id FROM scope_files WHERE space=? AND term=? AND id=?").bind(&input.space).bind(&input.term).bind(&c.after).select_one().await?.is_some(),422)?;
            c.after.as_str()
        }else{""};
        let rows=tx.query("SELECT id,name FROM scope_files WHERE space=? AND term=? AND id>? ORDER BY id LIMIT ?").bind(&input.space).bind(&input.term).bind(after).bind(input.limit+1).select().await?;
        let more=rows.len()>input.limit as usize;let mut files=Vec::new();
        for row in rows.iter().take(input.limit as usize){files.push(json!({"id":row.try_get::<String>("id")?,"name":row.try_get::<String>("name")?}));}
        let cursor=if more{json!({"space":input.space,"term":input.term,"revision":rev,"termRevision":tr,"after":files.last().expect("page")["id"]})}else{Value::Null};
        Ok(json!({"revision":rev,"termRevision":tr,"archived":archived,"files":files,"cursor":cursor}))
    }).await?;Ok(reply(v))
}
fn scoped_app(path:&std::path::Path,create:bool)->Application{
    let base=path.to_owned();
    Application::configure().replace_env(Env::from_iter([("APP_ENV","testing")]))
        .with_config(move |config,_|{
            config.app.url=ORIGIN.to_owned();config.app.base_path=base.clone();
            config.app.key=Some(Encrypter::generate_key(Cipher::Aes256Cbc));config.database.default="primary".into();
            let mut connection=ConnectionConfig::new(if create{"sqlite://scope.sqlite?mode=rwc&journal_mode=wal&synchronous=full&busy_timeout=5000"}else{"sqlite://scope.sqlite?mode=rw&journal_mode=wal&synchronous=full&busy_timeout=5000"}).initialize("PRAGMA foreign_keys=ON");
            connection.max_connections=1;config.database.connections.insert("primary".into(),connection);
        }).with_migrations(scope_migrations()).with_routing(|routing,_|{routing.routes(|route|{
            route.post("/research/v1/auth/login",accounts::login);
            route.post("/research/v1/auth/logout",accounts::logout);
            route.post("/scoped/v1/workspace/create",create_space);
            route.post("/scoped/v1/term/publish",publish);
            route.post("/scoped/v1/term/archive",archive);
            route.post("/scoped/v1/terms",terms);
            route.post("/scoped/v1/invite",invite);
            route.post("/scoped/v1/revoke",revoke);
            route.post("/scoped/v1/file/create",create_file);
            route.post("/scoped/v1/files",list);
        });}).create()
}
#[tokio::test]
async fn global_terms_scoped_invites_205_files_and_restart()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true);
    app.command("migrate").await.assert_successful();app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
    let root=accounts::login_token(&app,"root",&secret).await;
    macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
    let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
    let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
    let term=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic term"}));term.assert_ok();let term=term.json()["id"].as_str().unwrap().to_owned();
    let invite_body=|space:&str,rev:i64,role:&str|json!({"space":space,"expectedRevision":rev,"role":role,"name":"Synthetic"});
    let ma=post!(&root,"/scoped/v1/invite",invite_body(&a,1,"manager"));ma.assert_ok();let ma=ma.json();
    let mb=post!(&root,"/scoped/v1/invite",invite_body(&b,1,"manager"));mb.assert_ok();let mb=mb.json();
    let manager=accounts::login_token(&app,ma["username"].as_str().unwrap(),ma["secret"].as_str().unwrap()).await;
    let other=accounts::login_token(&app,mb["username"].as_str().unwrap(),mb["secret"].as_str().unwrap()).await;
    for (token,space) in [(&manager,&a),(&other,&b)]{
        let res=post!(token,"/scoped/v1/terms",json!({"space":space}));res.assert_ok();assert_eq!(res.json()["terms"][0]["id"],term);
    }
    post!(&manager,"/scoped/v1/terms",json!({"space":b})).assert_status(404);
    post!(&manager,"/scoped/v1/term/publish",json!({"name":"Denied"})).assert_status(403);
    post!(&manager,"/scoped/v1/invite",invite_body(&a,2,"manager")).assert_status(403);
    post!(&manager,"/scoped/v1/invite",invite_body(&b,2,"representative")).assert_status(404);
    let rep=post!(&manager,"/scoped/v1/invite",invite_body(&a,2,"representative"));rep.assert_ok();let rep=rep.json();
    let rep_id=rep["membership"]["actor"].as_str().unwrap();
    let representative=accounts::login_token(&app,rep["username"].as_str().unwrap(),rep["secret"].as_str().unwrap()).await;
    post!(&representative,"/scoped/v1/invite",invite_body(&a,3,"representative")).assert_status(403);
    post!(&manager,"/scoped/v1/revoke",json!({"space":a,"target":ma["membership"]["actor"],"expectedRevision":3})).assert_status(403);
    let file=|space:&str,term:&str,rev:i64|json!({"space":space,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Same title"});
    let mut rev=3;
    let mut ids=std::collections::BTreeSet::new();
    for i in 0..205{
        let who=if i%2==0{&manager}else{&representative};
        let res=post!(who,"/scoped/v1/file/create",file(&a,&term,rev));res.assert_ok();rev+=1;
        assert_eq!(res.json()["revision"],rev);assert!(ids.insert(res.json()["file"]["id"].as_str().unwrap().to_owned()));
    }
    post!(&other,"/scoped/v1/file/create",file(&b,&term,2)).assert_ok();
    post!(&manager,"/scoped/v1/file/create",file(&a,"missing",rev)).assert_status(404);
    post!(&manager,"/scoped/v1/file/create",file(&a,&term,rev-1)).assert_status(409);
    let mut cursor=Value::Null;let mut walked=Vec::new();
    loop{
        let res=post!(&manager,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"limit":37,"cursor":cursor}));res.assert_ok();let page=res.json();
        for f in page["files"].as_array().unwrap(){walked.push(f["id"].as_str().unwrap().to_owned());}
        cursor=page["cursor"].clone();if cursor.is_null(){break}
    }
    assert_eq!(walked,ids.into_iter().collect::<Vec<_>>());
    post!(&other,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"limit":10})).assert_status(404);
    db.query("CREATE TRIGGER reject_scope_event BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    post!(&manager,"/scoped/v1/invite",invite_body(&a,rev,"representative")).assert_status(500);
    db.query("DROP TRIGGER reject_scope_event").statement().await?;
    assert_eq!(db.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?,Some(4));
    assert_eq!(db.query("SELECT revision FROM scope_spaces WHERE id=?").bind(&a).scalar::<i64>().await?,Some(rev));
    post!(&manager,"/scoped/v1/revoke",json!({"space":a,"target":rep_id,"expectedRevision":rev})).assert_ok();rev+=1;
    post!(&representative,"/scoped/v1/terms",json!({"space":a})).assert_status(404);
    post!(&root,"/scoped/v1/term/archive",json!({"term":term,"expectedRevision":1})).assert_ok();
    post!(&manager,"/scoped/v1/file/create",file(&a,&term,rev)).assert_status(403);
    post!(&manager,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"limit":10})).assert_status(409);
    let old=post!(&manager,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":2,"limit":10}));old.assert_ok();assert_eq!(old.json()["archived"],true);
    let newer=post!(&root,"/scoped/v1/term/publish",json!({"name":"Next term"}));newer.assert_ok();let newer=newer.json()["id"].as_str().unwrap().to_owned();
    post!(&manager,"/scoped/v1/file/create",file(&a,&newer,rev)).assert_ok();rev+=1;
    assert_eq!(db.query("SELECT count(*) FROM scope_files WHERE space=? AND term=?").bind(&a).bind(&term).scalar::<i64>().await?,Some(205));
    assert_eq!(db.query("SELECT count(*) FROM scope_events WHERE actor=? AND role='representative' AND operation='createFile'").bind(rep_id).scalar::<i64>().await?,Some(102));
    let event=db.query("SELECT before_value,after_value,changed_fields FROM scope_events WHERE space=? AND operation='revokeMembership'").bind(&a).select_one().await?.unwrap();
    assert_eq!(serde_json::from_str::<Value>(&event.try_get::<String>("before_value")?)?["active"],true);
    assert_eq!(serde_json::from_str::<Value>(&event.try_get::<String>("after_value")?)?["active"],false);
    assert_eq!(serde_json::from_str::<Value>(&event.try_get::<String>("changed_fields")?)?,json!(["active"]));
    assert!(db.query("DELETE FROM scope_events").delete().await.is_err());
    db.close().await;drop(app);
    let reopened=scoped_app(dir.path(),false);reopened.command("migrate").await.assert_successful();
    let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
    browser(&reopened,"/scoped/v1/terms").cookie(SESSION_COOKIE,&manager).json(json!({"space":a})).await.assert_status(401);
    let manager=accounts::login_token(&reopened,ma["username"].as_str().unwrap(),ma["secret"].as_str().unwrap()).await;
    browser(&reopened,"/scoped/v1/files").cookie(SESSION_COOKIE,&manager).json(json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":2,"limit":100})).await.assert_ok().assert_json(json!({"archived":true,"revision":rev}));
    assert_eq!(db.query("SELECT count(*) FROM scope_files").scalar::<i64>().await?,Some(207));
    db.close().await;Ok(())
}
