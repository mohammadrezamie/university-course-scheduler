// Scoped-only authentication; legacy global reference remains isolated in tests.
use super::*;
use subtle::ConstantTimeEq;
use laravel::hash;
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
 tx.query("INSERT INTO scoped_invitations(account,space,issuer,role,digest,issued_at,expires_at) VALUES(?,?,?,?,?,unixepoch(),unixepoch()+3600)").bind(id).bind(space).bind(issuer).bind(role).bind(invitation_digest(&token)).insert().await?;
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
 let row=tx.query("SELECT a.id,i.digest FROM scoped_invitations i JOIN auth_accounts a ON a.id=i.account JOIN members m ON m.id=a.id JOIN scope_memberships g ON g.space=i.space AND g.actor=i.account JOIN auth_accounts issuer ON issuer.id=i.issuer JOIN members im ON im.id=issuer.id LEFT JOIN scope_memberships ig ON ig.space=i.space AND ig.actor=i.issuer WHERE a.username=? AND a.role='member' AND a.generation=1 AND m.active=0 AND g.active=1 AND g.role=i.role AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at>unixepoch() AND im.active=1 AND (issuer.role='root' OR (ig.active=1 AND ig.role='manager' AND i.role='representative'))").bind(username).select_one().await?;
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
 let hash=hash::make(&input.password).await?;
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
 let token=conn.transaction(async |tx|{
  writer(tx).await?;let current=login_row(tx,&input.username).await?;
  laravel::abort_unless(current==account,401)?;
  let a=current.expect("matched account");
  if let Some(hash)=&upgrade{tx.query("UPDATE members SET token_digest=? WHERE id=?").bind(hash.as_str()).bind(&a.id).update().await?;}
  tx.query("DELETE FROM auth_sessions WHERE expires_at<=unixepoch()").delete().await?;
  if let Some(previous)=&previous{tx.query("DELETE FROM auth_sessions WHERE token_digest=?").bind(previous).delete().await?;}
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
