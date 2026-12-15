// Shared scoped account transport; legacy account routes remain test-only.
use super::*;
#[cfg(test)]
use crate::tests::{app,body,expected};

#[cfg(test)]
const AUTH_SQL: &str = "SELECT m.id AS id,a.role AS role FROM members m JOIN auth_accounts a ON a.id=m.id JOIN auth_sessions s ON s.account_id=m.id WHERE s.token_digest=? AND m.active=1 AND s.generation=a.generation AND s.expires_at>unixepoch()";

#[derive(Deserialize, laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Login { username: String, secret: String }

#[cfg(test)]
#[derive(Deserialize, laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Manage { operation: String, username: Option<String> }

pub(super) fn random() -> String {
    // Exact pinned framework generates a 32-byte OS-random AES-256 key;
    // hash its representation to obtain an independent 64-hex credential.
    digest(&Encrypter::generate_key(Cipher::Aes256Cbc))
}
fn valid_secret(s: &str) -> bool {
    s.len()==64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn valid_name(s: &str) -> bool {
    (3..=40).contains(&s.len()) && s.as_bytes()[0].is_ascii_lowercase()
        && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"._-".contains(&b))
}
pub(super) fn verifier(salt: &str, secret: &str) -> String {
    digest(&format!("vahedchi-research-credential:{salt}:{secret}"))
}
pub(super) async fn add(tx: &mut db::Transaction<'_>, id: &str, username: &str, role: &str) -> laravel::Result<String> {
    let secret=random(); let salt=random();
    tx.query("INSERT INTO members(id,token_digest,active) VALUES(?,?,1)")
        .bind(id).bind(verifier(&salt,&secret)).insert().await?;
    tx.query("INSERT INTO auth_accounts(id,username,role,salt,generation) VALUES(?,?,?,?,1)")
        .bind(id).bind(username).bind(role).bind(&salt).insert().await?;
    Ok(secret)
}
// Offline fixture bootstrap only, never registered as an HTTP route.
pub(super) async fn seed(conn: &db::Connection, id: &str, name: &str, role: &str) -> laravel::Result<String> {
    conn.transaction(async |tx| { add(tx,id,name,role).await }).await
}
// Required explicit stopped-test boot barrier, not a production startup implementation.
pub(super) async fn clear_sessions(conn: &db::Connection) -> laravel::Result<()> {
    conn.query("DELETE FROM auth_sessions").delete().await?;
    Ok(())
}

pub(super) async fn login(request: Request) -> laravel::Result<Response> {
    browser_guard(&request)?;
    let previous=request.cookie(SESSION_COOKIE).filter(|s|valid_secret(s)).map(|s|digest(&s));
    let input: Login=request.parse()?;
    let conn=db::default_connection()?;
    // Return denials as transaction values so failed attempts are committed.
    let outcome=conn.transaction(async |tx| {
        tx.query("UPDATE auth_throttle SET attempts=CASE WHEN window=unixepoch()/60 THEN min(attempts+1,21) ELSE 1 END, window=unixepoch()/60 WHERE id=1").update().await?;
        let n=tx.query("SELECT attempts FROM auth_throttle WHERE id=1").scalar::<i64>().await?.expect("migration");
        if n>20 { return Ok((429,None)); }
        if !valid_name(&input.username) || !valid_secret(&input.secret) { return Ok((401,None)); }
        let row=tx.query("SELECT a.id,a.salt,a.generation FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.username=? AND m.active=1").bind(&input.username).select_one().await?;
        let Some(row)=row else { return Ok((401,None)); };
        let id:String=row.try_get("id")?; let salt:String=row.try_get("salt")?;
        let generation:i64=row.try_get("generation")?;
        // High-entropy generated credentials only; not a password hashing scheme.
        let matched=tx.query("SELECT id FROM members WHERE id=? AND token_digest=? AND active=1").bind(&id).bind(verifier(&salt,&input.secret)).select_one().await?;
        if matched.is_none() { return Ok((401,None)); }
        tx.query("DELETE FROM auth_sessions WHERE expires_at<=unixepoch()").delete().await?;
        if tx.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?.unwrap_or(500)>=500 { return Ok((409,None)); }
        // Rotate a presented valid session only after credential verification.
        if let Some(previous)=&previous {
            tx.query("DELETE FROM auth_sessions WHERE token_digest=?").bind(previous).delete().await?;
        }
        let token=random();
        tx.query("INSERT INTO auth_sessions VALUES(?,?,?,unixepoch()+28800)").bind(digest(&token)).bind(&id).bind(generation).insert().await?;
        Ok((200,Some(token)))
    }).await?;
    laravel::abort_unless(outcome.0 != 429,429)?;
    laravel::abort_unless(outcome.0 != 409,409)?;
    laravel::abort_unless(outcome.0 == 200,401)?;
    Ok(Json(json!({"ok":true})).with_cookie(session_cookie(&outcome.1.expect("successful login"))).with_header("cache-control","no-store"))
}

pub(super) async fn logout(request: Request) -> laravel::Result<Response> {
    let token=session(&request)?;
    let conn=db::default_connection()?;
    conn.query("DELETE FROM auth_sessions WHERE token_digest=?").bind(&token).delete().await?;
    Ok(Json(json!({"ok":true})).without_cookie(session_cookie("")).with_header("cache-control","no-store"))
}

#[cfg(test)]
pub(super) async fn manage(request: Request) -> laravel::Result<Response> {
    let token=session(&request)?;
    let input: Manage=request.parse()?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx| {
        // Acquire the write lock before authorization and all account mutation reads.
        tx.query("UPDATE auth_throttle SET attempts=attempts WHERE id=1").update().await?;
        let actor=tx.query(AUTH_SQL).bind(&token).select_one().await?;
        laravel::abort_unless(actor.is_some(),401)?;
        let actor=actor.expect("checked");
        laravel::abort_unless(actor.try_get::<String>("role")?=="root",403)?;
        let actor_id:String=actor.try_get("id")?;
        if input.operation=="list" {
            let rows=tx.query("SELECT a.id,a.username,a.role,m.active FROM auth_accounts a JOIN members m ON m.id=a.id ORDER BY a.username").select().await?;
            let mut list=Vec::new();
            for row in rows {
                list.push(json!({"id":row.try_get::<String>("id")?,"username":row.try_get::<String>("username")?,"role":row.try_get::<String>("role")?,"active":row.try_get::<i64>("active")?==1}));
            }
            return Ok(json!({"accounts":list}));
        }
        let username=input.username.as_deref().unwrap_or("");
        laravel::abort_unless(valid_name(username),422)?;
        laravel::abort_unless(tx.query("SELECT (SELECT count(*) FROM auth_audit)+(SELECT count(*) FROM root_recovery_audit)").scalar::<i64>().await?.unwrap_or(100000)<100000,409)?;
        let (target,before_active,before_gen,after_active,after_gen,result)=if input.operation=="create" {
            laravel::abort_unless(tx.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?.unwrap_or(100)<100,409)?;
            laravel::abort_unless(tx.query("SELECT id FROM auth_accounts WHERE username=?").bind(username).select_one().await?.is_none(),409)?;
            let id=random(); let secret=add(tx,&id,username,"member").await?;
            (id,None,None,1,1,json!({"username":username,"secret":secret}))
        } else {
            laravel::abort_unless(matches!(input.operation.as_str(),"reset"|"disable"|"enable"),422)?;
            let row=tx.query("SELECT a.id,a.generation,m.active FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.username=? AND a.role='member'").bind(username).select_one().await?;
            laravel::abort_unless(row.is_some(),403)?;
            let row=row.expect("checked"); let id:String=row.try_get("id")?;
            let generation:i64=row.try_get("generation")?; let active:i64=row.try_get("active")?;
            laravel::abort_unless(generation<MAX_REV,409)?;
            let new_active=match input.operation.as_str() {"enable"=>1,"disable"=>0,_=>active};
            let result=if input.operation=="reset" {
                let secret=random(); let salt=random();
                tx.query("UPDATE members SET token_digest=? WHERE id=?").bind(verifier(&salt,&secret)).bind(&id).update().await?;
                tx.query("UPDATE auth_accounts SET salt=? WHERE id=?").bind(&salt).bind(&id).update().await?;
                json!({"username":username,"secret":secret})
            } else { json!({"ok":true}) };
            tx.query("UPDATE members SET active=? WHERE id=?").bind(new_active).bind(&id).update().await?;
            tx.query("UPDATE auth_accounts SET generation=generation+1 WHERE id=?").bind(&id).update().await?;
            tx.query("DELETE FROM auth_sessions WHERE account_id=?").bind(&id).delete().await?;
            (id,Some(active),Some(generation),new_active,generation+1,result)
        };
        tx.query("INSERT INTO auth_audit(actor,target,operation,at,before_active,after_active,before_generation,after_generation) VALUES(?,?,?,unixepoch(),?,?,?,?)")
            .bind(&actor_id).bind(&target).bind(&input.operation).bind(before_active).bind(after_active).bind(before_gen).bind(after_gen).insert().await?;
        Ok(result)
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[cfg(test)]
pub(super) async fn login_token(app:&Application,name:&str,secret:&str)->String {
    let response=browser(app,"/research/v1/auth/login").json(json!({"username":name,"secret":secret})).await;
    response.assert_ok();
    response.assert_exact_json(json!({"ok":true}));
    response.cookie(SESSION_COOKIE).expect("session cookie")
}

#[cfg(test)]
#[tokio::test]
async fn invite_login_reset_revoke_and_atomic_account_audit() -> laravel::Result<()> {
    let dir=tempfile::tempdir()?; let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;
    let secret=seed(&db,"synthetic-root","root","root").await?;
    let root=login_token(&app,"root",&secret).await;
    db.query("INSERT INTO terms VALUES (?,0,NULL)").bind(TERM).insert().await?;
    let op=|operation:&str,username:&str|json!({"operation":operation,"username":username});
    browser(&app,"/research/v1/auth/manage").json(op("create","member")).await.assert_status(401);
    browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(op("disable","root")).await.assert_status(403);
    browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(json!({"operation":"create"})).await.assert_status(422);
    let response=browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(op("create","member")).await;
    response.assert_ok();
    let member_secret=response.json()["secret"].as_str().unwrap().to_owned();
    assert!(valid_secret(&member_secret));
    let member=login_token(&app,"member",&member_secret).await;
    browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&member).json(json!({"operation":"list"})).await.assert_status(403);
    browser(&app,"/research/v1/header/write").cookie(SESSION_COOKIE,&member).json(body(TERM,0,"Member write")).await.assert_ok();
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&root).json(json!({"term":TERM})).await.assert_ok().assert_json(json!({"revision":1,"header":expected("Member write")}));
    let list=browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(json!({"operation":"list"})).await;
    list.assert_ok(); assert_eq!(list.json()["accounts"].as_array().unwrap().len(),2);
    assert!(!list.text().contains(&member_secret)); assert!(!list.text().contains("token_digest")); assert!(!list.text().contains("salt"));
    db.query("CREATE TRIGGER reject_account_audit BEFORE INSERT ON auth_audit BEGIN SELECT RAISE(ABORT,'synthetic account audit failure'); END").statement().await?;
    browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(op("disable","member")).await.assert_status(500);
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&member).json(json!({"term":TERM})).await.assert_ok();
    db.query("DROP TRIGGER reject_account_audit").statement().await?;
    let reset=browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(op("reset","member")).await;
    reset.assert_ok(); let new_secret=reset.json()["secret"].as_str().unwrap().to_owned();
    assert_ne!(new_secret,member_secret);
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&member).json(json!({"term":TERM})).await.assert_status(401);
    browser(&app,"/research/v1/auth/login").json(json!({"username":"member","secret":member_secret})).await.assert_status(401);
    let member=login_token(&app,"member",&new_secret).await;
    browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(op("disable","member")).await.assert_ok();
    browser(&app,"/research/v1/header/write").cookie(SESSION_COOKIE,&member).json(body(TERM,1,"Denied")).await.assert_status(401);
    browser(&app,"/research/v1/auth/login").json(json!({"username":"member","secret":new_secret})).await.assert_status(401);
    browser(&app,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(op("enable","member")).await.assert_ok();
    let member=login_token(&app,"member",&new_secret).await;
    browser(&app,"/research/v1/auth/logout").cookie(SESSION_COOKIE,&member).json(json!({})).await.assert_ok();
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&member).json(json!({"term":TERM})).await.assert_status(401);
    let member=login_token(&app,"member",&new_secret).await;
    db.query("UPDATE auth_sessions SET expires_at=unixepoch()-1 WHERE token_digest=?").bind(digest(&member)).update().await?;
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&member).json(json!({"term":TERM})).await.assert_status(401);
    assert_eq!(db.query("SELECT count(*) FROM auth_audit").scalar::<i64>().await?,Some(4));
    let actor:String=db.query("SELECT actor FROM header_audit WHERE revision=1").scalar::<String>().await?.unwrap();
    assert_ne!(actor,"synthetic-root");
    assert_eq!(db.query("SELECT count(*) FROM auth_audit WHERE actor='synthetic-root'").scalar::<i64>().await?,Some(4));
    // Exercise committed failed attempts within the current minute.
    // Avoid a flaky minute rollover by retrying the test setup on a boundary.
    let mut verified=false;
    for _ in 0..3 {
        let start=db.query("SELECT unixepoch()/60").scalar::<i64>().await?.unwrap();
        db.query("UPDATE auth_throttle SET window=?,attempts=19").bind(start).update().await?;
        let denied=browser(&app,"/research/v1/auth/login").json(json!({"username":"member","secret":"invalid"})).await;
        let limited=browser(&app,"/research/v1/auth/login").json(json!({"username":"root","secret":secret})).await;
        let end=db.query("SELECT unixepoch()/60").scalar::<i64>().await?.unwrap();
        if start==end {
            denied.assert_status(401); limited.assert_status(429);
            assert_eq!(db.query("SELECT attempts FROM auth_throttle").scalar::<i64>().await?,Some(21));
            verified=true; break;
        }
    }
    assert!(verified,"could not exercise stable throttle window");
    clear_sessions(&db).await?;
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&root).json(json!({"term":TERM})).await.assert_status(401);
    db.close().await;
    Ok(())
}

#[cfg(test)]
#[tokio::test]
async fn cookie_only_origin_guard_rotation_and_no_store() -> laravel::Result<()> {
    let dir=tempfile::tempdir()?; let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;
    let secret=seed(&db,"synthetic-root","root","root").await?;
    db.query("INSERT INTO terms VALUES (?,0,NULL)").bind(TERM).insert().await?;
    let login=json!({"username":"root","secret":secret});
    let read=json!({"term":TERM});
    let write=body(TERM,0,"Denied");
    // Login CSRF must fail even without any existing cookie.
    app.post("/research/v1/auth/login").json(login.clone()).await.assert_status(403);
    app.post("/research/v1/auth/login").header("origin","https://other.invalid").json(login.clone()).await.assert_status(403);
    app.post("/research/v1/auth/login").header("origin","null").json(login.clone()).await.assert_status(403);
    browser(&app,"/research/v1/auth/login").form(login.clone()).await.assert_status(415);
    let response=browser(&app,"/research/v1/auth/login").json(login.clone()).await;
    response.assert_ok().assert_exact_json(json!({"ok":true})).assert_header("cache-control","no-store");
    let token=response.cookie(SESSION_COOKIE).expect("session cookie");
    assert!(valid_secret(&token));
    assert_ne!(token,secret);
    let set=response.header("set-cookie").expect("Set-Cookie").to_ascii_lowercase();
    assert!(set.starts_with("__host-vahedchi-research="));
    for flag in ["; secure","; httponly","; samesite=strict","; path=/"] { assert!(set.contains(flag),"missing cookie attribute {flag}"); }
    assert!(!set.contains("; domain="));
    assert!(!response.text().contains(&token));
    // Reject old transport and forged or absent Origin on reads, writes and management.
    browser(&app,"/research/v1/header/read").header("authorization",format!("Bearer {token}")).json(read.clone()).await.assert_status(401);
    app.post("/research/v1/header/read").cookie(SESSION_COOKIE,&token).json(read.clone()).await.assert_status(403);
    app.post("/research/v1/header/write").header("origin","https://other.invalid").cookie(SESSION_COOKIE,&token).json(write).await.assert_status(403);
    app.post("/research/v1/auth/manage").header("origin","https://other.invalid").cookie(SESSION_COOKIE,&token).json(json!({"operation":"create","username":"member"})).await.assert_status(403);
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&token).json(read.clone()).await.assert_ok().assert_header("cache-control","no-store").assert_json(json!({"revision":0,"header":null}));
    // Failed re-login must not invalidate an existing valid session.
    browser(&app,"/research/v1/auth/login").cookie(SESSION_COOKIE,&token).json(json!({"username":"root","secret":"invalid"})).await.assert_status(401);
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&token).json(read.clone()).await.assert_ok();
    let rotated=browser(&app,"/research/v1/auth/login").cookie(SESSION_COOKIE,&token).json(login).await;
    rotated.assert_ok();
    let new_token=rotated.cookie(SESSION_COOKIE).expect("rotated cookie");
    assert_ne!(new_token,token);
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&token).json(read.clone()).await.assert_status(401);
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&new_token).json(read.clone()).await.assert_ok();
    app.post("/research/v1/auth/logout").header("origin","https://other.invalid").cookie(SESSION_COOKIE,&new_token).json(json!({})).await.assert_status(403);
    let logout=browser(&app,"/research/v1/auth/logout").cookie(SESSION_COOKIE,&new_token).json(json!({})).await;
    logout.assert_ok().assert_cookie_expired(SESSION_COOKIE).assert_header("cache-control","no-store");
    browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&new_token).json(read).await.assert_status(401);
    assert_eq!(db.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT count(*) FROM auth_audit").scalar::<i64>().await?,Some(0));
    db.close().await;
    Ok(())
}

// Offline synthetic rehearsal only: caller must stop all writers and independently verify
// a paired backup first. No HTTP route or CLI exposes this function. The exact stable ID
// and previously observed generation are preconditions, not substitutes for OS authorization.
#[cfg(test)]
pub(super) async fn recover_root_offline(conn: &db::Connection, expected_id: &str, expected_generation: i64) -> laravel::Result<String> {
    recover_root_offline_with(conn,expected_id,expected_generation, |_| Ok(())).await
}
pub(super) async fn recover_root_offline_with(conn: &db::Connection, expected_id: &str, expected_generation: i64, persist: impl FnOnce(&str)->laravel::Result<()>) -> laravel::Result<String> {
    conn.transaction(async move |tx| {
        tx.query("UPDATE auth_throttle SET attempts=attempts WHERE id=1").update().await?;
        laravel::abort_unless(!expected_id.is_empty() && (1..MAX_REV).contains(&expected_generation),422)?;
        let root=tx.query("SELECT a.id,a.generation FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.role='root' AND m.active=1").select_one().await?;
        laravel::abort_unless(root.is_some(),409)?;
        let root=root.expect("checked");
        let id:String=root.try_get("id")?; let generation:i64=root.try_get("generation")?;
        laravel::abort_unless(id==expected_id && generation==expected_generation,409)?;
        laravel::abort_unless(tx.query("SELECT (SELECT count(*) FROM auth_audit)+(SELECT count(*) FROM root_recovery_audit)").scalar::<i64>().await?.unwrap_or(100000)<100000,409)?;
        let secret=random(); let salt=random();
        let changed=tx.query("UPDATE auth_accounts SET salt=?,generation=generation+1 WHERE id=? AND role='root' AND generation=?").bind(&salt).bind(&id).bind(generation).update().await?;
        laravel::abort_unless(changed==1,409)?;
        let changed=tx.query("UPDATE members SET token_digest=? WHERE id=? AND active=1").bind(verifier(&salt,&secret)).bind(&id).update().await?;
        laravel::abort_unless(changed==1,409)?;
        // Stopped-service recovery is a maintenance boundary: retire every prior session.
        tx.query("DELETE FROM auth_sessions").delete().await?;
        tx.query("INSERT INTO root_recovery_audit(actor,target,at,before_generation,after_generation) VALUES('offline-operator',?,unixepoch(),?,?)").bind(&id).bind(generation).bind(generation+1).insert().await?;
        persist(&secret)?;
        Ok(secret)
    }).await
}

#[cfg(test)]
#[tokio::test]
async fn offline_root_recovery_exact_identity_atomic_and_restart() -> laravel::Result<()> {
    let dir=tempfile::tempdir()?;
    let first=app(dir.path(),true);
    first.command("migrate").await.assert_successful();
    let db=connection(&first).await?;
    let root_secret=seed(&db,"synthetic-root","root","root").await?;
    let member_secret=seed(&db,"synthetic-member","member","member").await?;
    let root=login_token(&first,"root",&root_secret).await;
    let member=login_token(&first,"member",&member_secret).await;
    db.query("INSERT INTO terms VALUES (?,0,NULL)").bind(TERM).insert().await?;
    browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&member).json(body(TERM,0,"Preserved")).await.assert_ok();
    // An online operation cannot invoke offline recovery, even as root.
    browser(&first,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(json!({"operation":"recover-root","username":"root"})).await.assert_status(422);
    assert!(recover_root_offline(&db,"synthetic-member",1).await.is_err());
    assert!(recover_root_offline(&db,"synthetic-root",2).await.is_err());
    assert!(recover_root_offline(&db,"synthetic-root",MAX_REV).await.is_err());
    assert_eq!(db.query("SELECT count(*) FROM root_recovery_audit").scalar::<i64>().await?,Some(0));
    // Inject DB audit failure after all changes; verify complete rollback.
    db.query("CREATE TRIGGER reject_root_recovery BEFORE INSERT ON root_recovery_audit BEGIN SELECT RAISE(ABORT,'synthetic recovery audit failure'); END").statement().await?;
    assert!(recover_root_offline(&db,"synthetic-root",1).await.is_err());
    assert_eq!(db.query("SELECT generation FROM auth_accounts WHERE role='root'").scalar::<i64>().await?,Some(1));
    assert_eq!(db.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?,Some(2));
    browser(&first,"/research/v1/header/read").cookie(SESSION_COOKIE,&root).json(json!({"term":TERM})).await.assert_ok();
    let extra=login_token(&first,"root",&root_secret).await;
    db.query("DROP TRIGGER reject_root_recovery").statement().await?;
    let new_secret=recover_root_offline(&db,"synthetic-root",1).await?;
    assert_ne!(new_secret,root_secret);
    assert!(recover_root_offline(&db,"synthetic-root",1).await.is_err());
    assert_eq!(db.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?,Some(2));
    assert_eq!(db.query("SELECT generation FROM auth_accounts WHERE role='member'").scalar::<i64>().await?,Some(1));
    assert_eq!(db.query("SELECT generation FROM auth_accounts WHERE role='root'").scalar::<i64>().await?,Some(2));
    assert_eq!(db.query("SELECT count(*) FROM root_recovery_audit WHERE actor='offline-operator' AND target='synthetic-root' AND before_generation=1 AND after_generation=2").scalar::<i64>().await?,Some(1));
    db.close().await;
    drop(first);
    let reopened=app(dir.path(),false);
    reopened.command("migrate").await.assert_successful();
    for retired in [&root,&member,&extra] {
        browser(&reopened,"/research/v1/header/read").cookie(SESSION_COOKIE,retired).json(json!({"term":TERM})).await.assert_status(401);
    }
    browser(&reopened,"/research/v1/auth/login").json(json!({"username":"root","secret":root_secret})).await.assert_status(401);
    let fresh=login_token(&reopened,"root",&new_secret).await;
    let member_fresh=login_token(&reopened,"member",&member_secret).await;
    for token in [&fresh,&member_fresh] {
        browser(&reopened,"/research/v1/header/read").cookie(SESSION_COOKIE,token).json(json!({"term":TERM})).await.assert_ok().assert_json(json!({"revision":1,"header":expected("Preserved")}));
    }
    let db=connection(&reopened).await?;
    assert_eq!(db.query("SELECT count(*) FROM root_recovery_audit").scalar::<i64>().await?,Some(1));
    assert_eq!(db.query("SELECT count(*) FROM header_audit WHERE actor='synthetic-member'").scalar::<i64>().await?,Some(1));
    db.close().await;
    Ok(())
}
