// Isolated scoped account administration. Global changes are root-only.
use super::*;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Key { target:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Page { limit:i64, after:Option<String> }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Change { target:String, expected_generation:i64, operation:String }

async fn account(tx:&mut db::Transaction<'_>,target:&str)->laravel::Result<Value>{
    let row=tx.query("SELECT a.id,a.username,a.role,a.generation,m.active FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.id=?").bind(target).select_one().await?;
    laravel::abort_unless(row.is_some(),404)?;
    let row=row.expect("known account");
    Ok(json!({"id":row.try_get::<String>("id")?,"username":row.try_get::<String>("username")?,"role":row.try_get::<String>("role")?,"generation":row.try_get::<i64>("generation")?,"active":row.try_get::<i64>("active")?==1}))
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Key=request.parse()?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let (_,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        Ok(json!({"account":account(tx,&input.target).await?}))
    }).await?;Ok(reply(result))
}
pub(super) async fn page(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Page=request.parse()?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let (_,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        laravel::abort_unless((1..=100).contains(&input.limit)&&input.after.as_ref().is_none_or(|s|s.len()<=128),422)?;
        let rows=tx.query("SELECT a.id,a.username,a.role,a.generation,m.active FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.id>? ORDER BY a.id LIMIT ?").bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
        let more=rows.len()>input.limit as usize;
        let mut accounts=Vec::new();
        for row in rows.iter().take(input.limit as usize){
            accounts.push(json!({"id":row.try_get::<String>("id")?,"username":row.try_get::<String>("username")?,"role":row.try_get::<String>("role")?,"generation":row.try_get::<i64>("generation")?,"active":row.try_get::<i64>("active")?==1}));
        }
        let after=if more{accounts.last().expect("nonempty page")["id"].clone()}else{Value::Null};
        Ok(json!({"accounts":accounts,"after":after,"snapshotPinned":false}))
    }).await?;Ok(reply(result))
}
// Read-only preflight and final writer use identical authorization and generation checks.
async fn validate_change(tx:&mut db::Transaction<'_>,token:&str,input:&Change)->laravel::Result<(String,Value)>{
    let (root,role)=actor(tx,token).await?;laravel::abort_unless(role=="root",403)?;
    laravel::abort_unless(matches!(input.operation.as_str(),"reset"|"disable"|"enable")&&(1..MAX_REV).contains(&input.expected_generation),422)?;
    let before=account(tx,&input.target).await?;
    laravel::abort_unless(before["role"]=="member",403)?;
    laravel::abort_unless(tx.query("SELECT account FROM scoped_invitations WHERE account=? AND accepted_at IS NULL").bind(&input.target).select_one().await?.is_none(),409)?;
    laravel::abort_unless(before["generation"].as_i64()==Some(input.expected_generation),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM auth_audit").scalar::<i64>().await?.unwrap_or(100000)<100000,409)?;
    Ok((root,before))
}
pub(super) async fn change(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Change=request.parse()?;
    let conn=db::default_connection()?;
    // Never hold the single SQLite writer while waiting for the bcrypt work permit or hash.
    // The preflight rejects unauthorized requests; the writer repeats every precondition.
    let reset=if input.operation=="reset"{
        conn.transaction(async |tx|{validate_change(tx,&token,&input).await}).await?;
        let secret=accounts::random();let salt=accounts::random();
        let hash=auth::reset_hash(&secret).await?;
        Some((secret,salt,hash))
    }else{None};
    let result=conn.transaction(async |tx|{
        writer(tx).await?;
        let (root,before)=validate_change(tx,&token,&input).await?;
        let generation=before["generation"].as_i64().expect("account generation");
        let active=before["active"].as_bool().expect("account active");
        let new_active=match input.operation.as_str(){"disable"=>false,"enable"=>true,_=>active};
        laravel::abort_unless(input.operation=="reset"||new_active!=active,409)?;
        let secret=if let Some((secret,salt,hash))=&reset{
            tx.query("UPDATE members SET token_digest=? WHERE id=?").bind(hash.as_str()).bind(&input.target).update().await?;
            tx.query("UPDATE auth_accounts SET salt=? WHERE id=?").bind(salt).bind(&input.target).update().await?;
            Some(secret.clone())
        }else{None};
        let changed=tx.query("UPDATE auth_accounts SET generation=generation+1 WHERE id=? AND generation=? AND role='member'").bind(&input.target).bind(generation).update().await?;
        laravel::abort_unless(changed==1,409)?;
        tx.query("UPDATE members SET active=? WHERE id=?").bind(if new_active{1_i64}else{0_i64}).bind(&input.target).update().await?;
        tx.query("DELETE FROM auth_sessions WHERE account_id=?").bind(&input.target).delete().await?;
        tx.query("UPDATE scoped_invitations SET cancelled_at=unixepoch() WHERE issuer=? AND accepted_at IS NULL AND cancelled_at IS NULL").bind(&input.target).update().await?;
        tx.query("INSERT INTO auth_audit(actor,target,operation,at,before_active,after_active,before_generation,after_generation) VALUES(?,?,?,unixepoch(),?,?,?,?)")
            .bind(&root).bind(&input.target).bind(&input.operation).bind(if active{1_i64}else{0_i64}).bind(if new_active{1_i64}else{0_i64}).bind(generation).bind(generation+1).insert().await?;
        let mut response=json!({"account":account(tx,&input.target).await?});
        if let Some(secret)=secret{response["secret"]=json!(secret);}
        Ok(response)
    }).await?;Ok(reply(result))
}
#[cfg(test)]
#[tokio::test]
async fn global_root_account_lifecycle_is_atomic_across_scoped_memberships()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
    app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;
    let root_secret=accounts::seed(&db,"root-id","root","root").await?;
    let root=accounts::login_token(&app,"root",&root_secret).await;
    macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
    let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
    let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
    let ma=post!(&root,"/scoped/v1/invite",json!({"space":a,"expectedRevision":1,"role":"manager","name":"Manager"}));ma.assert_ok();let ma=ma.json();
    let manager=auth::fixture_accept_login(&app,&ma).await;
    let rep=post!(&manager,"/scoped/v1/invite",json!({"space":a,"expectedRevision":2,"role":"representative","name":"Representative"}));rep.assert_ok();let rep=rep.json();
    let target=rep["membership"]["actor"].as_str().unwrap();
    auth::fixture_accept(&app,&rep).await;
    let username=rep["username"].as_str().unwrap();let password=auth::fixture_password(&rep);let old_secret=password.as_str();
    let old=accounts::login_token(&app,username,old_secret).await;
    let second=accounts::login_token(&app,username,old_secret).await;
    post!(&root,"/scoped/v1/grant-existing",json!({"space":b,"expectedRevision":1,"target":target,"name":"Other grant","role":"representative"})).assert_ok();
    let change=|op:&str,g:i64|json!({"target":target,"operation":op,"expectedGeneration":g});
    let key=json!({"target":target});
    let read=post!(&root,"/scoped/v1/account/read",key.clone());read.assert_ok();
    assert_eq!(read.json()["account"]["generation"],1);
    assert!(!read.text().contains(old_secret));assert!(!read.text().contains("salt"));assert!(!read.text().contains("token_digest"));
    let first=post!(&root,"/scoped/v1/account/page",json!({"limit":1}));first.assert_ok();let first=first.json();
    let rest=post!(&root,"/scoped/v1/account/page",json!({"limit":100,"after":first["after"]}));rest.assert_ok();
    assert_eq!(rest.json()["accounts"].as_array().unwrap().len(),2);
    post!(&manager,"/scoped/v1/account/page",json!({"limit":100})).assert_status(403);
    post!(&manager,"/scoped/v1/account/read",key.clone()).assert_status(403);
    post!(&manager,"/scoped/v1/account/change",change("disable",1)).assert_status(403);
    post!(&old,"/scoped/v1/account/change",change("reset",1)).assert_status(403);
    post!(&root,"/scoped/v1/account/change",json!({"target":"root-id","operation":"disable","expectedGeneration":1})).assert_status(403);
    post!(&root,"/scoped/v1/account/change",json!({"target":"root-id","operation":"reset","expectedGeneration":1})).assert_status(403);
    post!(&root,"/scoped/v1/account/change",change("reset",2)).assert_status(409);
    assert_eq!(db.query("SELECT count(*) FROM auth_audit").scalar::<i64>().await?,Some(0));
    db.query("CREATE TRIGGER reject_global_audit BEFORE INSERT ON auth_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    post!(&root,"/scoped/v1/account/change",change("reset",1)).assert_status(500);
    db.query("DROP TRIGGER reject_global_audit").statement().await?;
    post!(&old,"/scoped/v1/terms",json!({"space":a})).assert_ok();
    post!(&second,"/scoped/v1/terms",json!({"space":b})).assert_ok();
    let reset=post!(&root,"/scoped/v1/account/change",change("reset",1));reset.assert_ok();let reset=reset.json();
    let fresh=reset["secret"].as_str().unwrap();assert_ne!(fresh,old_secret);
    assert_eq!(reset["account"]["generation"],2);
    post!(&old,"/scoped/v1/terms",json!({"space":a})).assert_status(401);
    post!(&second,"/scoped/v1/terms",json!({"space":b})).assert_status(401);
    browser(&app,"/research/v1/auth/login").json(json!({"username":username,"secret":old_secret})).await.assert_status(401);
    let current=accounts::login_token(&app,username,fresh).await;
    post!(&current,"/scoped/v1/terms",json!({"space":a})).assert_ok();
    post!(&current,"/scoped/v1/terms",json!({"space":b})).assert_ok();
    post!(&root,"/scoped/v1/account/change",change("disable",1)).assert_status(409);
    post!(&root,"/scoped/v1/account/change",change("disable",2)).assert_ok();
    post!(&current,"/scoped/v1/terms",json!({"space":a})).assert_status(401);
    browser(&app,"/research/v1/auth/login").json(json!({"username":username,"secret":fresh})).await.assert_status(401);
    post!(&root,"/scoped/v1/account/change",change("disable",3)).assert_status(409);
    post!(&root,"/scoped/v1/account/change",change("enable",3)).assert_ok();
    let enabled=accounts::login_token(&app,username,fresh).await;
    post!(&enabled,"/scoped/v1/terms",json!({"space":a})).assert_ok();
    post!(&enabled,"/scoped/v1/terms",json!({"space":b})).assert_ok();
    post!(&manager,"/scoped/v1/revoke",json!({"space":a,"target":target,"expectedRevision":3})).assert_ok();
    post!(&enabled,"/scoped/v1/terms",json!({"space":a})).assert_status(404);
    post!(&enabled,"/scoped/v1/terms",json!({"space":b})).assert_ok();
    let events=db.query("SELECT actor,operation,before_generation,after_generation FROM auth_audit ORDER BY id").select().await?;
    assert_eq!(events.len(),3);
    for (i,event) in events.iter().enumerate(){
        assert_eq!(event.try_get::<String>("actor")?,"root-id");
        assert_eq!(event.try_get::<String>("operation")?,["reset","disable","enable"][i]);
        assert_eq!(event.try_get::<i64>("before_generation")?,i as i64+1);
        assert_eq!(event.try_get::<i64>("after_generation")?,i as i64+2);
    }
    assert!(db.query("DELETE FROM auth_audit").delete().await.is_err());
    db.close().await;drop(app);
    let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();
    let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
    let active=accounts::login_token(&reopened,username,fresh).await;
    browser(&reopened,"/scoped/v1/terms").cookie(SESSION_COOKIE,&active).json(json!({"space":a})).await.assert_status(404);
    browser(&reopened,"/scoped/v1/terms").cookie(SESSION_COOKIE,&active).json(json!({"space":b})).await.assert_ok();
    assert_eq!(db.query("SELECT count(*) FROM auth_audit").scalar::<i64>().await?,Some(3));
    db.close().await;Ok(())
}
