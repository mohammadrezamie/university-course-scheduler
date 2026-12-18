// Explicit local-only synthetic service. Never an authorized production runtime.
use super::*;
use std::fs::{self,File,OpenOptions,DirBuilder};
use std::io::{self,Read,Write};
use crate::scoped::file_recovery;
mod operator;
use std::os::unix::fs::{DirBuilderExt,MetadataExt,OpenOptionsExt};
use std::path::{Path,PathBuf};
use std::process::ExitCode;

const MARKER:&str="vahedchi-scoped-synthetic-v1\n";
pub(crate) const JOURNAL:&[&str]=&[
 "2026_12_15_000000_create_scoped_storage",
 "2026_12_15_000001_file_lifecycle",
 "2026_12_15_000002_create_scoped_academic_intake",
 "2026_12_15_000003_create_scoped_offerings",
 "2026_12_15_000004_create_scoped_teaching",
 "2026_12_15_000005_create_scoped_teacher_rules",
 "2026_12_15_000006_create_scoped_course_demand",
 "2026_12_15_000007_draft_lifecycle",
 "2026_12_15_000008_create_delivery_components",
 "2026_12_15_000009_protect_global_account_audit",
 "2026_12_15_000010_scoped_root_recovery",
 "2026_12_15_000011_bind_draft_session_components",
 "2026_12_15_000012_scoped_invitation_auth",
 "2026_12_15_000013_legacy_archive",
 "2026_12_15_000014_catalog_versions",
 "2026_12_15_000015_report_details",
 "2026_12_15_000016_external_delivery",
 "2026_12_15_000017_teaching_policy",
 "2026_12_17_000018_teaching_commitments",
 "2026_12_17_000019_teaching_choices",
 "2026_12_18_000020_demand_units",
 "2026_12_18_000021_registration_history",
 "2026_12_18_000022_term_semesters",
 "2026_12_18_000023_room_classification",
 "2026_12_18_000024_registration_finalization",
];
const TABLES:&[&str]=&["members","auth_accounts","auth_sessions","auth_audit","auth_throttle","scope_spaces","scope_terms","scope_memberships","scope_files","scope_events","scoped_courses","scoped_instructors","scoped_manual_evaluations","scoped_offerings","scoped_participations","scoped_teaching_contexts","scoped_context_files","scoped_context_rooms","scoped_draft_sessions","scoped_teacher_rules","scoped_course_demand","scoped_offering_components","scoped_component_participations","root_recovery_audit","scoped_session_components","scoped_invitations","scoped_auth_limits","scoped_legacy_manifest","scoped_legacy_records","scoped_course_meta","scoped_instructor_meta","scoped_report_details","scoped_offering_review","scoped_external_deliveries","scoped_teaching_policies","scoped_session_policy","scoped_teaching_commitments","scoped_teaching_choices","scoped_registration_plans","scoped_registration_editions","scoped_registration_snapshots","scoped_term_semesters","scoped_room_classes","scoped_registration_finalizations","migrations"];
fn fail()->io::Error{io::Error::other("candidate precondition failed")}
fn require(ok:bool)->io::Result<()> {if ok{Ok(())}else{Err(fail())}}
fn owner()->io::Result<u32>{Ok(fs::metadata("/proc/self")?.uid())}
fn private_file(path:&Path)->io::Result<fs::Metadata>{
 let m=fs::symlink_metadata(path)?;
 require(m.is_file()&&m.nlink()==1&&m.uid()==owner()?&&m.mode()&0o777==0o600)?;
 Ok(m)
}
fn exclusive(path:&Path)->io::Result<File>{OpenOptions::new().write(true).create_new(true).mode(0o600).open(path)}
fn init(dir:&Path)->io::Result<()> {
 require(dir.is_absolute()&&dir.parent().is_some_and(|p|p.canonicalize().ok().as_deref()==Some(p)))?;
 let parent=fs::metadata(dir.parent().ok_or_else(fail)?)?;
 require(parent.is_dir()&&parent.uid()==owner()?&&parent.mode()&0o077==0)?;
 DirBuilder::new().mode(0o700).create(dir)?;
 let mut marker=exclusive(&dir.join("candidate.marker"))?;marker.write_all(MARKER.as_bytes())?;marker.sync_all()?;
 exclusive(&dir.join("scope.sqlite"))?.sync_all()?;
 exclusive(&dir.join("writer.lock"))?.sync_all()?;
 File::open(dir)?.sync_all()?;
 File::open(dir.parent().ok_or_else(fail)?)?.sync_all()?;
 Ok(())
}
fn lock(dir:&Path)->io::Result<File>{
 let m=fs::symlink_metadata(dir)?;
 require(m.is_dir()&&m.uid()==owner()?&&m.mode()&0o777==0o700&&dir.canonicalize()?==dir)?;
 private_file(&dir.join("candidate.marker"))?;
 require(fs::read_to_string(dir.join("candidate.marker"))?==MARKER)?;
 private_file(&dir.join("scope.sqlite"))?;private_file(&dir.join("writer.lock"))?;
 let lock=OpenOptions::new().read(true).write(true).open(dir.join("writer.lock"))?;
 lock.try_lock().map_err(io::Error::other)?;
 for side in ["scope.sqlite-wal","scope.sqlite-shm","scope.sqlite-journal","root-credential","root-identity","root-recovery-credential"]{
  let path=dir.join(side);
  match fs::symlink_metadata(&path){Ok(_)=>{private_file(&path)?;},Err(e) if e.kind()==io::ErrorKind::NotFound=>{},Err(e)=>return Err(e)}
 }
 Ok(lock)
}
pub(super) async fn schema(conn:&db::Connection)->laravel::Result<()> {
 conn.transaction(async |tx|{
  // Synthetic databases must never open a distinct live application domain.
  laravel::abort_unless(tx.query("PRAGMA application_id").scalar::<i64>().await?==Some(0),409)?;
  laravel::abort_unless(tx.query("PRAGMA quick_check").scalar::<String>().await?.as_deref()==Some("ok"),409)?;
  laravel::abort_unless(tx.query("PRAGMA foreign_keys").scalar::<i64>().await?==Some(1),409)?;
  laravel::abort_unless(tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(),409)?;
  let rows=tx.query("SELECT migration FROM migrations ORDER BY migration").select().await?;
  let actual=rows.iter().map(|row|row.try_get::<String>("migration")).collect::<Result<Vec<_>,_>>()?;
  laravel::abort_unless(actual.iter().map(String::as_str).eq(JOURNAL.iter().copied()),409)?;
  let rows=tx.query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").select().await?;
  let actual=rows.iter().map(|row|row.try_get::<String>("name")).collect::<Result<std::collections::BTreeSet<_>,_>>()?;
  let expected=TABLES.iter().map(|s|s.to_string()).collect::<std::collections::BTreeSet<_>>();
  laravel::abort_unless(actual==expected,409)?;
  // The unmerged 000017 candidate changed shape. Journal and table names alone
  // cannot distinguish an old synthetic candidate from revisioned evidence.
  let columns=tx.query("PRAGMA table_info(scoped_session_policy)").select().await?;
  let actual=columns.iter().map(|r|Ok((r.try_get::<String>("name")?,r.try_get::<i64>("pk")?))).collect::<Result<Vec<_>,laravel::Error>>()?;
  let expected=[("space",1),("term",2),("context",3),("session",4),("evidence_revision",5),("policy_revision",0),("theory100",0),("practical100",0),("body",0)];
  laravel::abort_unless(actual.iter().map(|(n,p)|(n.as_str(),*p)).eq(expected),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='scoped_session_policy' AND name IN ('scoped_session_policy_no_update','scoped_session_policy_no_delete')").scalar::<i64>().await?==Some(2),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM sqlite_master WHERE type='trigger' AND ((tbl_name='scoped_registration_editions' AND name IN ('scoped_registration_editions_no_update','scoped_registration_editions_no_delete')) OR (tbl_name='scoped_registration_snapshots' AND name IN ('scoped_registration_snapshots_no_update','scoped_registration_snapshots_no_delete')))").scalar::<i64>().await?==Some(4),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='scoped_term_semesters' AND name IN ('scoped_term_semesters_no_update','scoped_term_semesters_no_delete')").scalar::<i64>().await?==Some(2),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM sqlite_master WHERE type='trigger' AND tbl_name='scoped_registration_finalizations' AND name IN ('scoped_registration_finalizations_no_update','scoped_registration_finalizations_no_delete')").scalar::<i64>().await?==Some(2),409)?;
  Ok(())
 }).await
}
// Common relational checks; the caller must independently check the storage
// domain, exact schema and authorization before entering this transaction.
pub(crate) async fn check_domain_invariants(tx:&mut db::Transaction<'_>)->laravel::Result<()> {
  crate::scoped::validate_persisted_choices(tx).await?;
  crate::scoped::validate_persisted_policies(tx).await?;
  crate::scoped::validate_registration_history(tx).await?;
  crate::scoped::validate_term_semesters(tx).await?;
  crate::scoped::validate_room_classes(tx).await?;
  crate::scoped::validate_registration_finalizations(tx).await?;
  laravel::abort_unless(tx.query("SELECT 1 FROM scoped_course_demand WHERE demand_mode NOT IN (\'groups\',\'students\') OR (demand_mode=\'groups\' AND requested_students IS NOT NULL) OR (demand_mode=\'students\' AND requested IS NOT NULL) OR requested_students NOT BETWEEN 0 AND 1000000 LIMIT 1").select_one().await?.is_none(),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.role='root' AND m.active=1").scalar::<i64>().await?==Some(1),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM auth_accounts WHERE role='root'").scalar::<i64>().await?==Some(1),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM members m LEFT JOIN auth_accounts a ON m.id=a.id WHERE a.id IS NULL").scalar::<i64>().await?==Some(0),409)?;
  laravel::abort_unless(tx.query("SELECT s.id FROM scope_spaces s LEFT JOIN scope_events e ON e.space=s.id GROUP BY s.id,s.revision HAVING count(e.id)<>s.revision OR min(e.revision)<>1 OR max(e.revision)<>s.revision LIMIT 1").select_one().await?.is_none(),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM auth_audit h JOIN auth_accounts a ON a.id=h.actor JOIN auth_accounts t ON t.id=h.target WHERE a.role<>'root' OR t.role<>'member'").scalar::<i64>().await?==Some(0),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM root_recovery_audit h JOIN auth_accounts a ON a.id=h.target WHERE a.role<>'root'").scalar::<i64>().await?==Some(0),409)?;
  laravel::abort_unless(tx.query("SELECT count(*) FROM scoped_legacy_records").scalar::<i64>().await?==Some(tx.query("SELECT record_count FROM scoped_legacy_manifest WHERE id=1").scalar::<i64>().await?.unwrap_or(0)),409)?;
  laravel::abort_unless(tx.query("SELECT i.account FROM scoped_invitations i JOIN members m ON m.id=i.account WHERE i.accepted_at IS NULL AND m.active<>0 LIMIT 1").select_one().await?.is_none(),409)?;
  laravel::abort_unless(tx.query("SELECT e.session FROM scoped_session_policy e JOIN scoped_draft_sessions s ON s.space=e.space AND s.term=e.term AND s.context=e.context AND s.id=e.session WHERE e.evidence_revision>s.revision OR json_extract(e.body,'$.policyRevision') IS NOT e.policy_revision LIMIT 1").select_one().await?.is_none(),409)?;
  laravel::abort_unless(tx.query("SELECT s.id FROM scoped_draft_sessions s LEFT JOIN scoped_session_policy e ON e.space=s.space AND e.term=s.term AND e.context=s.context AND e.session=s.id AND e.evidence_revision=(SELECT max(v.evidence_revision) FROM scoped_session_policy v WHERE v.space=s.space AND v.term=s.term AND v.context=s.context AND v.session=s.id) WHERE s.cancelled=0 AND EXISTS(SELECT 1 FROM scoped_teaching_policies p WHERE p.space=s.space AND p.term=s.term AND p.context=s.context) AND (e.policy_revision IS NOT (SELECT max(p.revision) FROM scoped_teaching_policies p WHERE p.space=s.space AND p.term=s.term AND p.context=s.context) OR json_extract(e.body,'$.template.day') IS NOT s.day OR json_extract(e.body,'$.template.startMinute') IS NOT s.start_minute OR json_extract(e.body,'$.template.endMinute') IS NOT s.end_minute) LIMIT 1").select_one().await?.is_none(),409)?;
 Ok(())
}
async fn check_store(conn:&db::Connection,retire_sessions:bool)->laravel::Result<()> {
 schema(conn).await?;
 conn.transaction(async |tx|{
  check_domain_invariants(tx).await?;
  if retire_sessions{tx.query("DELETE FROM auth_sessions").delete().await?;}
  Ok(())
 }).await
}
async fn start_barrier(app:&Application)->laravel::Result<()> {
 let conn=connection(app).await?;check_store(&conn,true).await
}
async fn bootstrap(app:&Application,dir:&Path)->laravel::Result<()> {
 let conn=connection(app).await?;schema(&conn).await?;
 // Refuse an existing account before reserving a credential file. The writer lock
 // serializes other candidate processes; sync the generated credential before commit.
 conn.transaction(async |tx|{
  laravel::abort_unless(tx.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?==Some(0)&&tx.query("SELECT count(*) FROM members").scalar::<i64>().await?==Some(0)&&tx.query("SELECT count(*) FROM scope_spaces").scalar::<i64>().await?==Some(0),409)?;
  let mut output=exclusive(&dir.join("root-credential"))?;
  let secret=accounts::add(tx,&accounts::random(),"root","root").await?;
  output.write_all(secret.as_bytes())?;output.write_all(b"\n")?;output.sync_all()?;
  File::open(dir)?.sync_all()?;
  Ok(())
 }).await?;
 conn.close().await;Ok(())
}
fn runtime()->io::Result<tokio::runtime::Runtime>{tokio::runtime::Builder::new_multi_thread().worker_threads(2).enable_all().build()}
fn run_inner()->io::Result<ExitCode>{
 require(std::env::var("VAHEDCHI_SYNTHETIC_ONLY").as_deref()==Ok("1"))?;
 let args=std::env::args().skip(1).collect::<Vec<_>>();
 if args==["keygen"]{operator::keygen()?;return Ok(ExitCode::SUCCESS)}
 if args==["verify-backup"]{operator::verify()?;return Ok(ExitCode::SUCCESS)}
 if args.first().is_some_and(|a|a=="retention-check"){operator::retention(&args[1..])?;return Ok(ExitCode::SUCCESS)}
 let dir=PathBuf::from(std::env::var_os("VAHEDCHI_DATA_DIR").ok_or_else(fail)?);
 if args==["init"]{init(&dir)?;return Ok(ExitCode::SUCCESS)}
 if args==["restore"]{operator::restore(&dir)?;return Ok(ExitCode::SUCCESS)}
 let _lock=lock(&dir)?;
 if args==["backup"]{operator::backup(&dir)?;return Ok(ExitCode::SUCCESS)}
 if args==["root-info"]{operator::root_info(&dir)?;return Ok(ExitCode::SUCCESS)}
 if args==["root-recover"]{operator::root_recover(&dir)?;return Ok(ExitCode::SUCCESS)}
 // Do not expose framework's destructive CLI or implicitly upgrade a legacy store.
 if args==["migrate","--force"]{
  if fs::metadata(dir.join("scope.sqlite"))?.len()!=0{
   let rt=runtime()?;let app=scoped::scoped_app(&dir,false,false);
   rt.block_on(async{let conn=connection(&app).await?;schema(&conn).await?;conn.close().await;Ok::<_,laravel::Error>(())}).map_err(|_|fail())?;
  }
  return Ok(scoped::scoped_app(&dir,false,false).run())
 }
 if args==["bootstrap"]{
  require(fs::metadata(dir.join("scope.sqlite"))?.len()>0)?;
  let app=scoped::scoped_app(&dir,false,false);
  runtime()?.block_on(async{app.boot().await?;bootstrap(&app,&dir).await}).map_err(|_|fail())?;
  return Ok(ExitCode::SUCCESS)
 }
 require(args==["serve"])?;
 require(fs::metadata(dir.join("scope.sqlite"))?.len()>0)?;
 let port=std::env::var("VAHEDCHI_PORT").map_err(|_|fail())?.parse::<u16>().map_err(|_|fail())?;
 require(port>=1024)?;
 let origin = match std::env::var("VAHEDCHI_REHEARSAL_ORIGIN") {
  Err(std::env::VarError::NotPresent) => ORIGIN,
  Ok(value) if value == ORIGIN => ORIGIN,
  Ok(value) if value == "https://vahedchi.ir" => "https://vahedchi.ir",
  _ => return Err(fail()),
 };
 SCOPED_ORIGIN.set(origin).map_err(|_| fail())?;
 let app=scoped::scoped_app(&dir,false,false);
 runtime()?.block_on(async{
  app.boot().await.map_err(|_|fail())?;
  start_barrier(&app).await.map_err(|_|fail())?;
  app.serve(("127.0.0.1",port)).await
 })?;
 Ok(ExitCode::SUCCESS)
}
pub fn run()->ExitCode{
 // A separate protected command, never selected through an environment flag.
 if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("live-serve")){
  let result=(||->io::Result<()>{
   require(std::env::args_os().count()==2 && std::env::var_os("VAHEDCHI_SYNTHETIC_ONLY").is_none())?;
   runtime()?.block_on(crate::live_profile::operator::run_serve())
  })();
  return match result{Ok(())=>ExitCode::SUCCESS,Err(_)=>{eprintln!("Live service refused startup or stopped; check protected custody and reviewed scope.");ExitCode::FAILURE}};
 }
 // Deliberately separate offline live operator from the synthetic dispatcher.
 // No environment-selected paths or keys, and no framework migration CLI.
 if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("live-offline")){
  let result=(||->io::Result<()>{
   require(std::env::args_os().count()==2 && std::env::var_os("VAHEDCHI_SYNTHETIC_ONLY").is_none())?;
   let receipt=runtime()?.block_on(crate::live_profile::operator::run_offline())?;
   println!("{receipt}");Ok(())
  })();
  return match result{Ok(())=>ExitCode::SUCCESS,Err(_)=>{eprintln!("Live offline operation refused; check protected operator inputs, permit and stopped store.");ExitCode::FAILURE}};
 }
 match run_inner(){Ok(code)=>code,Err(_)=>{eprintln!("Synthetic candidate refused operation; check explicit mode, private directory, lock, schema and initialization.");ExitCode::FAILURE}}
}
