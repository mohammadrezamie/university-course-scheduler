// Explicit stopped synthetic service commands; no remote recovery or automatic retention deletion.
use super::*;
use file_recovery::{MAX_DB,MAX_ENVELOPE};
fn env_path(name:&str)->io::Result<PathBuf>{Ok(PathBuf::from(std::env::var_os(name).ok_or_else(fail)?))}
fn parent(path:&Path)->io::Result<&Path>{
 require(path.is_absolute()&&path.file_name().is_some())?;
 let par=path.parent().ok_or_else(fail)?;
 require(par.canonicalize()?==par)?;
 let m=fs::symlink_metadata(par)?;
 require(m.is_dir()&&m.uid()==owner()?&&m.mode()&0o077==0)?;
 Ok(par)
}
fn read_bounded(path:&Path,limit:usize)->io::Result<Vec<u8>>{
 parent(path)?;let m=private_file(path)?;require(m.len()<=limit as u64)?;
 let mut out=Vec::new();File::open(path)?.take((limit+1) as u64).read_to_end(&mut out)?;
 require(out.len()<=limit)?;Ok(out)
}
fn write_new(path:&Path,data:&[u8])->io::Result<()>{
 let par=parent(path)?;let mut f=exclusive(path)?;f.write_all(data)?;f.sync_all()?;File::open(par)?.sync_all()?;Ok(())
}
fn separate(a:&Path,b:&Path)->io::Result<()>{require(!a.starts_with(b)&&!b.starts_with(a))}
fn key_path()->io::Result<PathBuf>{let k=env_path("VAHEDCHI_KEY_PATH")?;parent(&k)?;Ok(k)}
fn key_for(backup:&Path,store:Option<&Path>)->io::Result<[u8;32]>{
 let path=key_path()?;let kp=parent(&path)?;let bp=parent(backup)?;
 separate(kp,bp)?;
 if let Some(dir)=store{separate(kp,dir)?;separate(bp,dir)?;}
 read_bounded(&path,32)?.try_into().map_err(|_|fail())
}
fn envelope(path:&Path)->io::Result<String>{String::from_utf8(read_bounded(path,MAX_ENVELOPE)?).map_err(|_|fail())}
pub(super) fn keygen()->io::Result<()> {
 let key:[u8;32]=Encrypter::new(Encrypter::generate_key(Cipher::Aes256Gcm),Cipher::Aes256Gcm).map_err(|_|fail())?.key().try_into().map_err(|_|fail())?;
 write_new(&key_path()?,&key)
}
pub(super) fn verify()->io::Result<()>{
 let path=env_path("VAHEDCHI_BACKUP_PATH")?;let key=key_for(&path,None)?;
 file_recovery::verified_bytes(&key,&envelope(&path)?).map_err(|_|fail())?;
 Ok(())
}
pub(super) fn retention(paths:&[String])->io::Result<()> {
 // Read-only rehearsal: at least two independently named, authenticated files.
 // Policy/age-based deletion is deliberately not automatic or approved.
 require((2..=128).contains(&paths.len()))?;
 let mut seen=std::collections::BTreeSet::new();
 for name in paths{
  let p=PathBuf::from(name);let key=key_for(&p,None)?;
  require(seen.insert(p.canonicalize()?))?;
  file_recovery::verified_bytes(&key,&envelope(&p)?).map_err(|_|fail())?;
 }
 Ok(())
}
fn checked_app(dir:&Path)->io::Result<Application>{
 require(private_file(&dir.join("scope.sqlite"))?.len()>0)?;
 Ok(scoped::scoped_app(dir,false,false))
}
async fn checkpoint_close(conn:db::Connection)->laravel::Result<()> {
 // TRUNCATE must finish, not merely return a successful SQL invocation.
 let row=conn.query("PRAGMA wal_checkpoint(TRUNCATE)").select_one().await?.expect("checkpoint row");
 laravel::abort_unless(row.try_get::<i64>("busy")?==0,409)?;
 conn.close().await;Ok(())
}
fn stopped_check(dir:&Path,retire:bool)->io::Result<()>{
 let app=checked_app(dir)?;
 runtime()?.block_on(async{app.boot().await?;let conn=connection(&app).await?;check_store(&conn,retire).await?;if retire{conn.query("UPDATE scoped_invitations SET cancelled_at=unixepoch() WHERE accepted_at IS NULL AND cancelled_at IS NULL").update().await?;}checkpoint_close(conn).await}).map_err(|_|fail())
}
// Publish only an authenticated, fsynced staging inode. Hard link is an atomic
// no-replace operation on this same private filesystem; no final partial file.
// If interrupted between link and unlink, private_file rejects the two links.
fn publish_backup(path:&Path,encrypted:&str,key:&[u8;32],bytes:&[u8])->io::Result<()>{
 let par=parent(path)?;let stage=par.join(format!(".vch-backup-{}.pending",accounts::random()));
 let mut output=exclusive(&stage)?;
 let published=(||->io::Result<()>{
  output.write_all(encrypted.as_bytes())?;output.sync_all()?;drop(output);
  require(file_recovery::verified_bytes(key,&envelope(&stage)?).map_err(|_|fail())?==bytes)?;
  fs::hard_link(&stage,path)?;
  Ok(())
 })();
 let cleanup=fs::remove_file(&stage);let sync=File::open(par).and_then(|d|d.sync_all());
 published?;cleanup?;sync?;private_file(path)?;Ok(())
}
pub(super) fn backup(dir:&Path)->io::Result<()>{
 let path=env_path("VAHEDCHI_BACKUP_PATH")?;let key=key_for(&path,Some(dir))?;
 require(!path.exists())?;
 stopped_check(dir,false)?;
 let encrypted=file_recovery::capture_stopped(dir,&key).map_err(|_|fail())?;
 // Compare authenticated staged readback directly with the independently
 // reread stopped source. publish_backup decrypts and validates the fsynced
 // staging inode before any final link. A second in-memory decrypt of the
 // same envelope is redundant; do not retain another raw DB allocation.
 let source=read_bounded(&dir.join("scope.sqlite"),MAX_DB)?;
 publish_backup(&path,&encrypted,&key,&source)
}
pub(super) fn restore(dir:&Path)->io::Result<()>{
 parent(dir)?;
 let path=env_path("VAHEDCHI_BACKUP_PATH")?;let key=key_for(&path,Some(dir))?;
 // Authenticity is checked before any directory is created. The directory cannot
 // be served until the final marker is written after schema and session checks.
 file_recovery::restore_new(dir,&key,&envelope(&path)?).map_err(|_|fail())?;
 let lock=OpenOptions::new().read(true).write(true).create_new(true).mode(0o600).open(dir.join("writer.lock"))?;lock.sync_all()?;lock.try_lock().map_err(io::Error::other)?;
 stopped_check(dir,true)?;
 write_new(&dir.join("candidate.marker"),MARKER.as_bytes())?;
 File::open(dir)?.sync_all()?;File::open(parent(dir)?)?.sync_all()?;
 Ok(())
}
#[derive(Serialize,Deserialize)]
#[serde(deny_unknown_fields)]
struct RootPin{id:String,generation:i64}
pub(super) fn root_info(dir:&Path)->io::Result<()>{
 let app=checked_app(dir)?;
 let pin=runtime()?.block_on(async{
  app.boot().await?;let conn=connection(&app).await?;check_store(&conn,false).await?;
  let row=conn.query("SELECT a.id,a.generation FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.role='root' AND m.active=1").select_one().await?.expect("checked root");
  let pin=RootPin{id:row.try_get("id")?,generation:row.try_get("generation")?};
  checkpoint_close(conn).await?;Ok::<_,laravel::Error>(pin)
 }).map_err(|_|fail())?;
 let bytes=serde_json::to_vec(&pin).map_err(|_|fail())?;
 write_new(&dir.join("root-identity"),&bytes)
}
pub(super) fn root_recover(dir:&Path)->io::Result<()>{
 let path=env_path("VAHEDCHI_BACKUP_PATH")?;let key=key_for(&path,Some(dir))?;
 let pin:RootPin=serde_json::from_slice(&read_bounded(&dir.join("root-identity"),1024)?).map_err(|_|fail())?;
 require(!dir.join("root-recovery-credential").exists())?;
 // The stopped source must match the authenticated pre-change backup exactly.
 stopped_check(dir,false)?;
 let old=file_recovery::verified_bytes(&key,&envelope(&path)?).map_err(|_|fail())?;
 require(old==read_bounded(&dir.join("scope.sqlite"),MAX_DB)?)?;
 let app=checked_app(dir)?;
 runtime()?.block_on(async{
  app.boot().await?;let conn=connection(&app).await?;check_store(&conn,false).await?;
  accounts::recover_root_offline_with(&conn,&pin.id,pin.generation,|secret|{
   // Persist the one-time credential privately before committing the reset.
   // A nonzero process exit means an incomplete credential must not be used.
   write_new(&dir.join("root-recovery-credential"),secret.as_bytes())?;
   Ok(())
  }).await?;
  checkpoint_close(conn).await
 }).map_err(|_|fail())
}

#[cfg(test)]
#[test]
fn authenticated_staging_never_publishes_invalid_or_overwrites_existing()->io::Result<()>{
 use std::os::unix::fs::PermissionsExt;
 let tmp=tempfile::tempdir()?;fs::set_permissions(tmp.path(),fs::Permissions::from_mode(0o700))?;
 let source=tmp.path().join("source");fs::create_dir(&source)?;
 let bytes=b"SQLite format 3\0synthetic staging test";fs::write(source.join("scope.sqlite"),bytes)?;
 let key=[31u8;32];let wrong=[32u8;32];
 let encrypted=file_recovery::capture_stopped(&source,&key).map_err(|_|fail())?;
 let target=tmp.path().join("backup.vch");
 let clean=||->io::Result<()>{require(fs::read_dir(tmp.path())?.all(|entry|entry.is_ok_and(|e|!e.file_name().to_string_lossy().ends_with(".pending"))))};
 assert!(publish_backup(&target,&encrypted,&wrong,bytes).is_err());assert!(!target.exists());clean()?;
 assert!(publish_backup(&target,&encrypted,&key,b"incorrect source").is_err());assert!(!target.exists());clean()?;
 publish_backup(&target,&encrypted,&key,bytes)?;assert_eq!(private_file(&target)?.nlink(),1);clean()?;
 let saved=fs::read(&target)?;
 assert!(publish_backup(&target,&encrypted,&key,bytes).is_err());assert_eq!(fs::read(&target)?,saved);clean()?;
 // A two-link interrupted publication is intentionally not accepted by verification.
 let alias=tmp.path().join("interrupted.pending");fs::hard_link(&target,&alias)?;
 assert!(envelope(&target).is_err());fs::remove_file(alias)?;
 assert_eq!(file_recovery::verified_bytes(&key,&envelope(&target)?).map_err(|_|fail())?,bytes);
 Ok(())
}
