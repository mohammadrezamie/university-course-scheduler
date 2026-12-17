// Scoped-only authentication; legacy global reference remains isolated in tests.
use super::*;
use subtle::ConstantTimeEq;
use laravel::hash;
// Bound expensive unauthenticated password work per process, independently of minute quotas.
// Wait outside database transactions; the server already bounds concurrent connections.
static PASSWORD_WORK:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(4);
const MAX_ACCOUNT_SESSIONS:i64=8;
// Share the password-work ceiling with authenticated administrator resets.
pub(super) async fn reset_hash(secret:&str)->laravel::Result<String>{
 let _permit=PASSWORD_WORK.acquire().await.expect("password work semaphore remains open");
 Ok(hash::make(secret).await?.as_str().to_owned())
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Login{username:String,secret:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Accept{username:String,invitation:String,password:String}
fn valid_name(s:&str)->bool{(3..=40).contains(&s.len())&&s.as_bytes()[0].is_ascii_lowercase()&&s.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b"._-".contains(&b))}
fn token_valid(s:&str)->bool{s.len()==64&&s.bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b))}
fn password_valid(s:&str)->bool{(15..=72).contains(&s.len())&&s.chars().count()>=15&&!s.chars().any(|c|c.is_control())}
fn equal(a:&str,b:&str)->bool{a.len()==b.len()&&bool::from(a.as_bytes().ct_eq(b.as_bytes()))}
fn invitation_digest(s:&str)->String{digest(&format!("scoped-invitation-v1:{s}"))}
pub(super) async fn create_pending(tx:&mut db::Transaction<'_>,id:&str,username:&str)->laravel::Result<()>{
 // No usable credential exists before acceptance, even if the invitation is stolen from a DB dump.
 let salt=accounts::random();let placeholder=accounts::random();
 tx.query("INSERT INTO members(id,token_digest,active) VALUES(?,?,0)").bind(id).bind(placeholder).insert().await?;
 tx.query("INSERT INTO auth_accounts(id,username,role,salt,generation) VALUES(?,?,'member',?,1)").bind(id).bind(username).bind(salt).insert().await?;Ok(())
}
pub(super) async fn issue(tx:&mut db::Transaction<'_>,id:&str,space:&str,issuer:&str,role:&str)->laravel::Result<String>{
 let token=accounts::random();
 let generation=tx.query("SELECT generation FROM auth_accounts WHERE id=?").bind(issuer).scalar::<i64>().await?.expect("authorized issuer");
 tx.query("INSERT INTO scoped_invitations(account,space,issuer,issuer_generation,role,digest,issued_at,expires_at) VALUES(?,?,?,?,?,?,unixepoch(),unixepoch()+3600)").bind(id).bind(space).bind(issuer).bind(generation).bind(role).bind(invitation_digest(&token)).insert().await?;
 Ok(token)
}
// Fixed bounded bucket count, including unknown usernames; no unbounded attacker-keyed table.
// Rate reservations commit even for denied requests. Bucket collisions conservatively share quota.
async fn throttle(tx:&mut db::Transaction<'_>,username:&str)->laravel::Result<bool>{
 let bucket=i64::from(Sha256::digest(username.as_bytes())[0])+1;
 for b in [0,bucket]{
  tx.query("INSERT INTO scoped_auth_limits(bucket,window,attempts) VALUES(?,unixepoch()/60,1) ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN min(attempts+1,61) ELSE 1 END,window=excluded.window").bind(b).insert().await?;
 }
 let global=tx.query("SELECT attempts FROM scoped_auth_limits WHERE bucket=0").scalar::<i64>().await?.unwrap_or(61);
 let scoped=tx.query("SELECT attempts FROM scoped_auth_limits WHERE bucket=?").bind(bucket).scalar::<i64>().await?.unwrap_or(61);
 Ok(global<=60&&scoped<=10)
}
async fn reserve(conn:&db::Connection,username:&str)->laravel::Result<()>{
 let allowed=conn.transaction(async |tx|{throttle(tx,username).await}).await?;
 laravel::abort_unless(allowed,429)?;Ok(())
}
async fn invitation_row(tx:&mut db::Transaction<'_>,username:&str)->laravel::Result<Option<(String,String)>>{
 let row=tx.query("SELECT a.id,i.digest FROM scoped_invitations i JOIN auth_accounts a ON a.id=i.account JOIN members m ON m.id=a.id JOIN scope_memberships g ON g.space=i.space AND g.actor=i.account JOIN auth_accounts issuer ON issuer.id=i.issuer JOIN members im ON im.id=issuer.id LEFT JOIN scope_memberships ig ON ig.space=i.space AND ig.actor=i.issuer WHERE a.username=? AND a.role='member' AND a.generation=1 AND m.active=0 AND g.active=1 AND g.role=i.role AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at>unixepoch() AND im.active=1 AND issuer.generation=i.issuer_generation AND (issuer.role='root' OR (ig.active=1 AND ig.role='manager' AND i.role='representative'))").bind(username).select_one().await?;
 if let Some(row)=row{Ok(Some((row.try_get("id")?,row.try_get("digest")?)))}else{Ok(None)}
}
pub(super) async fn accept(request:Request)->laravel::Result<Response>{
 browser_guard(&request)?;let input:Accept=request.parse()?;let conn=db::default_connection()?;
 reserve(&conn,&input.username).await?;
 laravel::abort_unless(valid_name(&input.username)&&token_valid(&input.invitation)&&password_valid(&input.password)&&!equal(&input.invitation,&input.password),422)?;
 let wanted=invitation_digest(&input.invitation);
 let pending=conn.transaction(async |tx|{invitation_row(tx,&input.username).await}).await?;
 laravel::abort_unless(pending.as_ref().is_some_and(|(_,d)|equal(d,&wanted)),401)?;
 // Slow bcrypt work is outside the database transaction; recheck every precondition after hashing.
 let permit=PASSWORD_WORK.acquire().await.expect("password work semaphore remains open");
 let hash=hash::make(&input.password).await?;
 drop(permit);
 conn.transaction(async |tx|{
  writer(tx).await?;
  let current=invitation_row(tx,&input.username).await?;
  laravel::abort_unless(current==pending&&current.as_ref().is_some_and(|(_,d)|equal(d,&wanted)),401)?;
  let (id,_)=current.expect("verified invitation");
  let n=tx.query("UPDATE scoped_invitations SET accepted_at=unixepoch() WHERE account=? AND accepted_at IS NULL AND cancelled_at IS NULL AND expires_at>unixepoch()").bind(&id).update().await?;
  laravel::abort_unless(n==1,409)?;
  let n=tx.query("UPDATE members SET token_digest=?,active=1 WHERE id=? AND active=0").bind(hash.as_str()).bind(&id).update().await?;
  laravel::abort_unless(n==1,409)?;
  Ok(())
 }).await?;
 Ok(reply(json!({"ok":true})))
}
#[derive(PartialEq,Eq)]
struct Account{id:String,salt:String,generation:i64,verifier:String}
async fn login_row(tx:&mut db::Transaction<'_>,name:&str)->laravel::Result<Option<Account>>{
 let row=tx.query("SELECT a.id,a.salt,a.generation,m.token_digest FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.username=? AND m.active=1").bind(name).select_one().await?;
 if let Some(row)=row{Ok(Some(Account{id:row.try_get("id")?,salt:row.try_get("salt")?,generation:row.try_get("generation")?,verifier:row.try_get("token_digest")?}))}else{Ok(None)}
}
pub(super) async fn login(request:Request)->laravel::Result<Response>{
 browser_guard(&request)?;
 let previous=request.cookie(SESSION_COOKIE).filter(|s|token_valid(s)).map(|s|digest(&s));
 let input:Login=request.parse()?;let conn=db::default_connection()?;
 reserve(&conn,&input.username).await?;
 laravel::abort_unless(valid_name(&input.username)&&password_valid(&input.secret),401)?;
 let account=conn.transaction(async |tx|{login_row(tx,&input.username).await}).await?;
 let bcrypt=account.as_ref().is_some_and(|a|a.verifier.starts_with("$2y$")||a.verifier.starts_with("$2a$")||a.verifier.starts_with("$2b$"));
 let permit=PASSWORD_WORK.acquire().await.expect("password work semaphore remains open");
 let matched=if bcrypt{
  hash::check(&input.secret,&account.as_ref().expect("account").verifier).await
 }else{
  // Existing generated 256-bit bootstrap/recovery credentials only; never use SHA for user passwords.
  let matched=account.as_ref().is_some_and(|a|token_valid(&input.secret)&&equal(&a.verifier,&accounts::verifier(&a.salt,&input.secret)));
  // Consume comparable bcrypt work on missing/legacy account paths; successful generated credential upgrades.
  let _=hash::make(&input.secret).await?;
  matched
 };
 laravel::abort_unless(matched,401)?;
 let upgrade=if !bcrypt||hash::needs_rehash(&account.as_ref().expect("account").verifier){Some(hash::make(&input.secret).await?)}else{None};
 drop(permit);
 let token=conn.transaction(async |tx|{
  writer(tx).await?;let current=login_row(tx,&input.username).await?;
  laravel::abort_unless(current==account,401)?;
  let a=current.expect("matched account");
  if let Some(hash)=&upgrade{tx.query("UPDATE members SET token_digest=? WHERE id=?").bind(hash.as_str()).bind(&a.id).update().await?;}
  tx.query("DELETE FROM auth_sessions WHERE expires_at<=unixepoch()").delete().await?;
  if let Some(previous)=&previous{tx.query("DELETE FROM auth_sessions WHERE token_digest=?").bind(previous).delete().await?;}
  laravel::abort_unless(tx.query("SELECT count(*) FROM auth_sessions WHERE account_id=?").bind(&a.id).scalar::<i64>().await?.unwrap_or(MAX_ACCOUNT_SESSIONS)<MAX_ACCOUNT_SESSIONS,409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?.unwrap_or(500)<500,409)?;
  let token=accounts::random();
  tx.query("INSERT INTO auth_sessions VALUES(?,?,?,unixepoch()+28800)").bind(digest(&token)).bind(&a.id).bind(a.generation).insert().await?;
  Ok(token)
 }).await?;
 Ok(Json(json!({"ok":true})).with_cookie(session_cookie(&token)).with_header("cache-control","no-store"))
}
#[cfg(test)]
pub(super) fn fixture_password(invite:&Value)->String{digest(&format!("synthetic-fixture-only:{}",invite["invitation"].as_str().unwrap()))}
#[cfg(test)]
pub(super) async fn fixture_accept(app:&Application,invite:&Value){
 browser(app,"/scoped/v1/auth/accept-invitation").json(json!({"username":invite["username"],"invitation":invite["invitation"],"password":fixture_password(invite)})).await.assert_ok();
}
#[cfg(test)]
pub(super) async fn fixture_login(app:&Application,invite:&Value)->String{accounts::login_token(app,invite["username"].as_str().unwrap(),&fixture_password(invite)).await}
#[cfg(test)]
pub(super) async fn fixture_accept_login(app:&Application,invite:&Value)->String{fixture_accept(app,invite).await;fixture_login(app,invite).await}

#[cfg(test)]
#[tokio::test]
async fn scoped_invitation_acceptance_revocation_and_bounded_authentication()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let root_secret=accounts::seed(&db,"root-id","root","root").await?;
 let root=accounts::login_token(&app,"root",&root_secret).await;
 macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
 let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
 let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
 let invite=|space:&str,rev:i64,role:&str|json!({"space":space,"expectedRevision":rev,"role":role,"name":"Fictional invite"});
 let accept_body=|v:&Value|json!({"username":v["username"],"invitation":v["invitation"],"password":fixture_password(v)});
 let res=post!(&root,"/scoped/v1/invite",invite(&a,1,"manager"));res.assert_ok();let ma=res.json();
 let username=ma["username"].as_str().unwrap();let token=ma["invitation"].as_str().unwrap();
 let id=ma["membership"]["actor"].as_str().unwrap();
 assert!(ma.get("secret").is_none());assert_eq!(ma["expiresInSeconds"],3600);
 assert_eq!(db.query("SELECT active FROM members WHERE id=?").bind(id).scalar::<i64>().await?,Some(0));
 browser(&app,"/research/v1/auth/login").json(json!({"username":username,"secret":token})).await.assert_status(401);
 app.post("/scoped/v1/auth/accept-invitation").json(accept_body(&ma)).await.assert_status(403);
 browser(&app,"/scoped/v1/auth/accept-invitation").json(json!({"username":username,"invitation":token,"password":token})).await.assert_status(422);
 browser(&app,"/scoped/v1/auth/accept-invitation").json(json!({"username":username,"invitation":accounts::random(),"password":fixture_password(&ma)})).await.assert_status(401);
 post!(&root,"/scoped/v1/account/change",json!({"target":id,"expectedGeneration":1,"operation":"enable"})).assert_status(409);
 db.query("CREATE TRIGGER reject_invitation_activation BEFORE UPDATE OF active ON members WHEN NEW.active=1 AND OLD.active=0 BEGIN SELECT RAISE(ABORT,'synthetic activation failure'); END").statement().await?;
 browser(&app,"/scoped/v1/auth/accept-invitation").json(accept_body(&ma)).await.assert_status(500);
 db.query("DROP TRIGGER reject_invitation_activation").statement().await?;
 assert_eq!(db.query("SELECT count(*) FROM scoped_invitations WHERE account=? AND accepted_at IS NULL").bind(id).scalar::<i64>().await?,Some(1));
 fixture_accept(&app,&ma).await;
 browser(&app,"/scoped/v1/auth/accept-invitation").json(accept_body(&ma)).await.assert_status(401);
 let manager=fixture_login(&app,&ma).await;
 let stored=db.query("SELECT token_digest FROM members WHERE id=?").bind(id).scalar::<String>().await?.expect("accepted hash");
 assert!(stored.starts_with("$2y$"));assert!(!stored.contains(token));assert!(!stored.contains(&fixture_password(&ma)));
 post!(&manager,"/scoped/v1/invite",invite(&b,1,"representative")).assert_status(404);
 post!(&manager,"/scoped/v1/invite",invite(&a,2,"manager")).assert_status(403);
 let rep=post!(&manager,"/scoped/v1/invite",invite(&a,2,"representative"));rep.assert_ok();let rep=rep.json();
 let rep_id=rep["membership"]["actor"].as_str().unwrap();
 post!(&manager,"/scoped/v1/revoke",json!({"space":a,"target":rep_id,"expectedRevision":3})).assert_ok();
 browser(&app,"/scoped/v1/auth/accept-invitation").json(accept_body(&rep)).await.assert_status(401);
 let pending=post!(&manager,"/scoped/v1/invite",invite(&a,4,"representative"));pending.assert_ok();let pending=pending.json();
 post!(&root,"/scoped/v1/revoke",json!({"space":a,"target":id,"expectedRevision":5})).assert_ok();
 browser(&app,"/scoped/v1/auth/accept-invitation").json(accept_body(&pending)).await.assert_status(401);
 // Insert an already-expired synthetic invitation without mutating its immutable expiry.
 let old_id=accounts::random();let old_username=format!("u-{}",&old_id[..32]);let expired=accounts::random();
 db.transaction(async |tx|{
  create_pending(tx,&old_id,&old_username).await?;
  tx.query("INSERT INTO scope_memberships VALUES(?,?, 'representative',1,'Expired fixture')").bind(&b).bind(&old_id).insert().await?;
  tx.query("INSERT INTO scoped_invitations(account,space,issuer,issuer_generation,role,digest,issued_at,expires_at) VALUES(?,?,'root-id',1,'representative',?,unixepoch()-3601,unixepoch()-1)").bind(&old_id).bind(&b).bind(invitation_digest(&expired)).insert().await?;
  Ok(())
 }).await?;
 browser(&app,"/scoped/v1/auth/accept-invitation").json(json!({"username":old_username,"invitation":expired,"password":"A distinct synthetic password"})).await.assert_status(401);
 assert!(db.query("DELETE FROM scoped_invitations").delete().await.is_err());
 // Same bucket must throttle both acceptance and login, including unknown names.
 // Use a dedicated fresh minute fixture rather than sleep or relying on wall-clock boundaries.
 db.query("DELETE FROM scoped_auth_limits").delete().await?;
 let unknown="synthetic-unknown";
 for _ in 0..10{browser(&app,"/research/v1/auth/login").json(json!({"username":unknown,"secret":"Synthetic wrong password"})).await.assert_status(401);}
 browser(&app,"/research/v1/auth/login").json(json!({"username":unknown,"secret":"Synthetic wrong password"})).await.assert_status(429);
 assert!(db.query("SELECT count(*) FROM scoped_auth_limits").scalar::<i64>().await?.unwrap_or(1000)<=257);
 db.close().await;Ok(())
}

#[cfg(test)]
#[tokio::test]
async fn scoped_session_cap_preserves_rotation_and_other_accounts()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let root_secret=accounts::seed(&db,"root-id","root","root").await?;
 let root=accounts::login_token(&app,"root",&root_secret).await;
 let space=browser(&app,"/scoped/v1/workspace/create").cookie(SESSION_COOKIE,&root).json(json!({"name":"Synthetic"})).await;space.assert_ok();let space=space.json()["id"].as_str().unwrap().to_owned();
 let invite=browser(&app,"/scoped/v1/invite").cookie(SESSION_COOKIE,&root).json(json!({"space":space,"expectedRevision":1,"role":"manager","name":"Synthetic"})).await;invite.assert_ok();let invite=invite.json();
 fixture_accept(&app,&invite).await;
 db.query("DELETE FROM scoped_auth_limits").delete().await?;
 let username=invite["username"].as_str().unwrap();let password=fixture_password(&invite);
 let account=invite["membership"]["actor"].as_str().unwrap();
 let mut tokens=Vec::new();
 for _ in 0..MAX_ACCOUNT_SESSIONS{tokens.push(accounts::login_token(&app,username,&password).await);}
 let body=json!({"username":username,"secret":password});
 browser(&app,"/research/v1/auth/login").json(body.clone()).await.assert_status(409);
 browser(&app,"/research/v1/auth/login").cookie(SESSION_COOKIE,&tokens[0]).json(body).await.assert_ok();
 assert_eq!(db.query("SELECT count(*) FROM auth_sessions WHERE account_id=?").bind(account).scalar::<i64>().await?,Some(MAX_ACCOUNT_SESSIONS));
 browser(&app,"/scoped/v1/terms").cookie(SESSION_COOKIE,&tokens[0]).json(json!({"space":space})).await.assert_status(401);
 browser(&app,"/scoped/v1/terms").cookie(SESSION_COOKIE,&tokens[1]).json(json!({"space":space})).await.assert_ok();
 browser(&app,"/scoped/v1/terms").cookie(SESSION_COOKIE,&root).json(json!({"space":space})).await.assert_ok();
 assert_eq!(db.query("SELECT count(*) FROM auth_sessions WHERE account_id='root-id'").scalar::<i64>().await?,Some(1));
 db.close().await;Ok(())
}
