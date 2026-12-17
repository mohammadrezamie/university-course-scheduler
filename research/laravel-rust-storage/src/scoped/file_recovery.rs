// Stopped-writer encrypted file recovery. Only the explicit synthetic offline CLI may use it.
use super::*;
use std::io::{Read,Write};
use std::path::Path;
const FORMAT:&str="vahedchi-scoped-sqlite-research-v1";
// Bounded synthetic offline rehearsal: shared with the operator; no production quota claim.
pub(crate) const MAX_DB:usize=8*1024*1024;
pub(crate) const MAX_ENVELOPE:usize=64*1024*1024;
#[derive(Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct Backup {format:String,sha256:String,bytes:Vec<u8>}
fn hash(bytes:&[u8])->String{hex::encode(Sha256::digest(bytes))}
fn validate(b:&Backup)->laravel::Result<()>{
    laravel::abort_unless(b.format==FORMAT&&b.bytes.len()<=MAX_DB&&b.bytes.starts_with(b"SQLite format 3\0")&&!crate::live_profile::has_live_database_header(&b.bytes)&&b.sha256==hash(&b.bytes),422)?;
    Ok(())
}
// Caller must have stopped all writers and closed the source connection. Sidecar checks
// are additional fail-closed checks, NOT a proof of exclusive OS-level access.
pub(crate) fn capture_stopped(dir:&Path,key:&[u8;32])->laravel::Result<String>{
    for name in ["scope.sqlite-wal","scope.sqlite-journal","scope.sqlite-shm"]{
        match std::fs::symlink_metadata(dir.join(name)){
            Ok(meta)=>{laravel::abort_unless(meta.file_type().is_file()&&meta.len()==0,409)?;},
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{},
            Err(e)=>return Err(e.into()),
        }
    }
    let path=dir.join("scope.sqlite");
    let metadata=std::fs::symlink_metadata(&path)?;
    laravel::abort_unless(metadata.file_type().is_file()&&metadata.len()<=MAX_DB as u64,422)?;
    let mut bytes=Vec::new();
    std::fs::File::open(&path)?.take((MAX_DB+1) as u64).read_to_end(&mut bytes)?;
    let backup=Backup{format:FORMAT.to_owned(),sha256:hash(&bytes),bytes};
    validate(&backup)?;
    let envelope=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&backup)?;
    laravel::abort_unless(envelope.len()<=MAX_ENVELOPE,422)?;
    Ok(envelope)
}
fn decode(key:&[u8;32],envelope:&str)->laravel::Result<Backup>{
    laravel::abort_unless(!envelope.is_empty()&&envelope.len()<=MAX_ENVELOPE,422)?;
    let backup:Backup=Encrypter::new(key,Cipher::Aes256Gcm)?.decrypt(envelope)?;
    validate(&backup)?;
    Ok(backup)
}
pub(crate) fn verified_bytes(key:&[u8;32],envelope:&str)->laravel::Result<Vec<u8>>{Ok(decode(key,envelope)?.bytes)}
pub(crate) fn restore_new(dir:&Path,key:&[u8;32],envelope:&str)->laravel::Result<()>{
    let backup=decode(key,envelope)?;
    // No overwrite, even of an empty existing directory. Failure can leave an
    // incomplete isolated directory; caller must never activate it.
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        std::fs::DirBuilder::new().mode(0o700).create(dir)?;
    }
    #[cfg(not(unix))]
    std::fs::create_dir(dir)?;
    let path=dir.join("scope.sqlite");
    let mut options=std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file=options.open(&path)?;
    file.write_all(&backup.bytes)?;
    file.sync_all()?;
    drop(file);
    laravel::abort_unless(hash(&std::fs::read(path)?)==backup.sha256,409)?;
    Ok(())
}
#[cfg(test)]
async fn validate_store(conn:&db::Connection)->laravel::Result<i64>{
    conn.transaction(async |tx|{
        laravel::abort_unless(tx.query("PRAGMA quick_check").scalar::<String>().await?.as_deref()==Some("ok"),409)?;
        laravel::abort_unless(tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(),409)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.role='root' AND m.active=1").scalar::<i64>().await?==Some(1),409)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM members m LEFT JOIN auth_accounts a ON a.id=m.id WHERE a.id IS NULL").scalar::<i64>().await?==Some(0),409)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?==Some(0),409)?;
        // Every workspace revision has one event, including createWorkspace at 1.
        laravel::abort_unless(tx.query("SELECT s.id FROM scope_spaces s LEFT JOIN scope_events e ON e.space=s.id GROUP BY s.id,s.revision HAVING count(e.id)<>s.revision OR min(e.revision)<>1 OR max(e.revision)<>s.revision LIMIT 1").select_one().await?.is_none(),409)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM auth_audit h JOIN auth_accounts a ON a.id=h.actor JOIN auth_accounts t ON t.id=h.target WHERE a.role<>'root' OR t.role<>'member'").scalar::<i64>().await?==Some(0),409)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM root_recovery_audit h JOIN auth_accounts a ON a.id=h.target WHERE a.role<>'root'").scalar::<i64>().await?==Some(0),409)?;
        Ok(tx.query("SELECT count(*) FROM migrations").scalar::<i64>().await?.expect("migration table"))
    }).await
}
#[cfg(test)]
#[tokio::test]
async fn scoped_offline_root_recovery_and_encrypted_stopped_file_restore()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;
    let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;
    let root_secret=accounts::seed(&db,"root-id","root","root").await?;
    let root=accounts::login_token(&app,"root",&root_secret).await;
    macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
    let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
    let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
    let term=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic"}));term.assert_ok();let term=term.json()["id"].as_str().unwrap().to_owned();
    let invite=post!(&root,"/scoped/v1/invite",json!({"space":a,"expectedRevision":1,"role":"manager","name":"Manager"}));invite.assert_ok();let invite=invite.json();
    auth::fixture_accept(&app,&invite).await;
    let username=invite["username"].as_str().unwrap();let password=auth::fixture_password(&invite);let secret=password.as_str();let manager_id=invite["membership"]["actor"].as_str().unwrap();
    let manager=accounts::login_token(&app,username,secret).await;
    let f=post!(&manager,"/scoped/v1/file/create",json!({"space":a,"term":term,"expectedRevision":2,"expectedTermRevision":1,"name":"Fictional file"}));f.assert_ok();let f=f.json()["file"]["id"].as_str().unwrap().to_owned();
    let course=post!(&manager,"/scoped/v1/catalog/course/create",json!({"stamp":{"space":a,"term":term,"file":f,"expectedRevision":3,"expectedTermRevision":1,"expectedFileRevision":1},"code":"TEST","name":"Synthetic fractional","theory100":150,"practical100":50}));course.assert_ok();
    let course_id=course.json()["course"]["id"].as_str().unwrap().to_owned();
    post!(&root,"/scoped/v1/term/archive",json!({"term":term,"expectedRevision":1})).assert_ok();
    assert!(accounts::recover_root_offline(&db,manager_id,1).await.is_err());
    assert!(accounts::recover_root_offline(&db,"root-id",2).await.is_err());
    db.query("CREATE TRIGGER reject_root_recovery BEFORE INSERT ON root_recovery_audit BEGIN SELECT RAISE(ABORT,'synthetic recovery failure'); END").statement().await?;
    assert!(accounts::recover_root_offline(&db,"root-id",1).await.is_err());
    assert_eq!(db.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?,Some(2));
    assert_eq!(db.query("SELECT generation FROM auth_accounts WHERE role='root'").scalar::<i64>().await?,Some(1));
    db.query("DROP TRIGGER reject_root_recovery").statement().await?;
    let fresh=accounts::recover_root_offline(&db,"root-id",1).await?;
    assert_ne!(fresh,root_secret);
    assert!(accounts::recover_root_offline(&db,"root-id",1).await.is_err());
    post!(&root,"/scoped/v1/terms",json!({"space":a})).assert_status(401);
    post!(&manager,"/scoped/v1/terms",json!({"space":a})).assert_status(401);
    assert!(db.query("DELETE FROM root_recovery_audit").delete().await.is_err());
    let schema_count=validate_store(&db).await?;
    let events=db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?;
    db.query("PRAGMA wal_checkpoint(TRUNCATE)").select().await?;
    db.close().await;drop(app);
    let key:[u8;32]=Encrypter::new(Encrypter::generate_key(Cipher::Aes256Gcm),Cipher::Aes256Gcm)?.key().try_into().expect("key");
    let wrong:[u8;32]=Encrypter::new(Encrypter::generate_key(Cipher::Aes256Gcm),Cipher::Aes256Gcm)?.key().try_into().expect("key");
    let envelope=capture_stopped(dir.path(),&key)?;
    assert!(!envelope.contains("Fictional file"));assert!(!envelope.contains(&fresh));
    let target=tempfile::tempdir()?;let restored_path=target.path().join("restored");
    let bad_path=target.path().join("bad");
    assert!(restore_new(&bad_path,&wrong,&envelope).is_err());assert!(!bad_path.exists());
    let mut tampered=envelope.clone().into_bytes();let middle=tampered.len()/2;tampered[middle]=if tampered[middle]==b'A'{b'B'}else{b'A'};
    assert!(restore_new(&bad_path,&key,std::str::from_utf8(&tampered).expect("ASCII envelope")).is_err());assert!(!bad_path.exists());
    restore_new(&restored_path,&key,&envelope)?;
    assert!(restore_new(&restored_path,&key,&envelope).is_err());
    let reopened=scoped_app(&restored_path,false,true);let db=connection(&reopened).await?;
    assert_eq!(validate_store(&db).await?,schema_count);
    assert_eq!(db.query("SELECT count(*) FROM scope_events").scalar::<i64>().await?,events);
    assert_eq!(db.query("SELECT count(*) FROM root_recovery_audit WHERE target='root-id' AND before_generation=1 AND after_generation=2").scalar::<i64>().await?,Some(1));
    assert_eq!(db.query("SELECT count(*) FROM scoped_courses WHERE id=? AND theory100=150 AND practical100=50").bind(&course_id).scalar::<i64>().await?,Some(1));
    browser(&reopened,"/research/v1/auth/login").json(json!({"username":"root","secret":root_secret})).await.assert_status(401);
    let root=accounts::login_token(&reopened,"root",&fresh).await;
    let member=accounts::login_token(&reopened,username,secret).await;
    for who in [&root,&member]{
        let res=browser(&reopened,"/scoped/v1/file/read").cookie(SESSION_COOKIE,who).json(json!({"space":a,"term":term,"id":f})).await;
        res.assert_ok();assert_eq!(res.json()["file"]["id"],f);assert_eq!(res.json()["termArchived"],true);
    }
    browser(&reopened,"/scoped/v1/terms").cookie(SESSION_COOKIE,&member).json(json!({"space":b})).await.assert_status(404);
    browser(&reopened,"/scoped/v1/file/create").cookie(SESSION_COOKIE,&member).json(json!({"space":a,"term":term,"expectedRevision":4,"expectedTermRevision":2,"name":"Denied"})).await.assert_status(403);
    db.close().await;Ok(())
}

#[cfg(test)]
#[test]
fn scoped_backup_bounds_reject_oversized_raw_before_encryption()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;
    let path=dir.path().join("scope.sqlite");
    let mut file=std::fs::File::create(path)?;
    file.write_all(b"SQLite format 3\0")?;
    file.set_len((MAX_DB+1) as u64)?;
    drop(file);
    assert!(capture_stopped(dir.path(),&[7u8;32]).is_err());
    Ok(())
}
