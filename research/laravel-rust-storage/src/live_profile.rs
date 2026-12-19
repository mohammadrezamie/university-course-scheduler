//! Native live-profile foundations; protected offline operator commands, no live listener CLI or deployment.
pub(crate) mod operator;
use crate::{Cipher, Encrypter};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs::{self, DirBuilder, File, OpenOptions};
use std::io::{self, Read, Write};
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::path::Path;

pub const LIVE_APPLICATION_ID: i64 = 0x5643484c;
const MAX_SCOPE: usize = 16_384;
const MAX_DB: usize = 8 * 1024 * 1024;
const MAX_ENVELOPE: usize = 64 * 1024 * 1024;
const MAX_RUNTIME_BINARY: u64 = 512 * 1024 * 1024;
const LIVE_SCHEMA_VERSION: i64 = 1;
const BACKUP_FORMAT: &str = "vahedchi-live-sqlite-v1";
fn refused() -> io::Error { io::Error::other("live profile precondition failed") }
fn require(valid: bool) -> io::Result<()> { if valid { Ok(()) } else { Err(refused()) } }
fn lower_hex(value: &str, len: usize) -> bool {
    value.len() == len && value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn nonzero_hex(value: &str, len: usize) -> bool {
    lower_hex(value, len) && value.bytes().any(|b| b != b'0')
}
fn digest(bytes: &[u8]) -> String { hex::encode(Sha256::digest(bytes)) }

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Scope {
    schema: String,
    mode: String,
    commit: String,
    archive_sha256: String,
    runtime_binary_sha256: String,
    runtime_manifest_sha256: String,
    renderer_archive_sha256: String,
    renderer_manifest_sha256: String,
    proxy_config_sha256: String,
    service_unit_sha256: String,
    tls_policy_sha256: String,
    host_profile_sha256: String,
    origin: String,
    store_id: String,
    store_schema_sha256: String,
    backup_policy_sha256: String,
    recovery_plan_sha256: String,
    real_intake_scope_sha256: String,
    academic_policy_sha256: String,
    migration_plan_sha256: String,
    rollback_plan_sha256: String,
    official_publication: bool,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrustedIdentities {
    commit: String,
    archive_sha256: String,
    runtime_binary_sha256: String,
    runtime_manifest_sha256: String,
    renderer_archive_sha256: String,
    renderer_manifest_sha256: String,
    proxy_config_sha256: String,
    service_unit_sha256: String,
    tls_policy_sha256: String,
    host_profile_sha256: String,
    origin: String,
    store_id: String,
    store_schema_sha256: String,
    backup_policy_sha256: String,
    recovery_plan_sha256: String,
    real_intake_scope_sha256: String,
    academic_policy_sha256: String,
    migration_plan_sha256: String,
    rollback_plan_sha256: String,
    scope_sha256: String,
}
/// Scope matching is NOT an approval, artifact verification or startup permit.
pub struct MatchedScope { scope: Scope, scope_sha256: String }
impl MatchedScope {
    pub fn store_id(&self) -> &str { &self.scope.store_id }
    pub fn commit(&self) -> &str { &self.scope.commit }
    pub fn archive_sha256(&self) -> &str { &self.scope.archive_sha256 }
    pub fn scope_sha256(&self) -> &str { &self.scope_sha256 }
    pub fn runtime_binary_sha256(&self) -> &str { &self.scope.runtime_binary_sha256 }
    pub fn origin(&self) -> &str { &self.scope.origin }
}

/// Bind this process to the exact runtime binary named by the independently trusted v2 scope.
/// Reads the executable through procfs, streams a bounded SHA-256 and rejects file mutation.
pub fn verify_running_binary(scope: &MatchedScope) -> io::Result<()> {
    let mut file = File::open("/proc/self/exe")?;
    let before = file.metadata()?;
    require(before.is_file() && before.len() > 0 && before.len() <= MAX_RUNTIME_BINARY)?;
    let mut hash = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    let mut total = 0u64;
    loop {
        let count = file.read(&mut buffer)?;
        if count == 0 { break; }
        total = total.checked_add(count as u64).ok_or_else(refused)?;
        require(total <= before.len() && total <= MAX_RUNTIME_BINARY)?;
        hash.update(&buffer[..count]);
    }
    let after = file.metadata()?;
    require(total == before.len()
        && before.dev() == after.dev() && before.ino() == after.ino()
        && before.len() == after.len() && before.uid() == after.uid()
        && before.mode() == after.mode() && before.mtime() == after.mtime()
        && before.mtime_nsec() == after.mtime_nsec() && before.ctime() == after.ctime()
        && before.ctime_nsec() == after.ctime_nsec())?;
    require(hex::encode(hash.finalize()) == scope.runtime_binary_sha256())
}

/// Check the live origin and store identity supplied by the root-owned service configuration,
/// then bind the running executable. Internal SQLite identity remains a separate gate.
pub fn verify_runtime_identity(scope: &MatchedScope, store_id: &str, origin: &str) -> io::Result<()> {
    require(scope.store_id() == store_id && scope.origin() == origin)?;
    verify_running_binary(scope)
}
pub fn validate_scope(raw: &[u8], trusted: &TrustedIdentities) -> io::Result<MatchedScope> {
    require(!raw.is_empty() && raw.len() <= MAX_SCOPE)?;
    require(lower_hex(&trusted.scope_sha256, 64) && digest(raw) == trusted.scope_sha256)?;
    let scope: Scope = serde_json::from_slice(raw).map_err(|_| refused())?;
    let mut canonical = serde_json::to_vec(&scope).map_err(|_| refused())?;
    canonical.push(b'\n');
    require(raw == canonical.as_slice())?;
    require(scope.schema == "vahedchi-activation-scope-v2" && scope.mode == "live")?;
    require(lower_hex(&scope.commit, 40) && nonzero_hex(&scope.store_id, 32))?;
    for value in [&scope.archive_sha256, &scope.runtime_binary_sha256, &scope.runtime_manifest_sha256, &scope.renderer_archive_sha256, &scope.renderer_manifest_sha256, &scope.proxy_config_sha256, &scope.service_unit_sha256, &scope.tls_policy_sha256, &scope.host_profile_sha256, &scope.store_schema_sha256, &scope.backup_policy_sha256, &scope.recovery_plan_sha256, &scope.real_intake_scope_sha256, &scope.academic_policy_sha256, &scope.migration_plan_sha256, &scope.rollback_plan_sha256] {
        require(nonzero_hex(value, 64))?;
    }
    require(scope.origin == "https://vahedchi.ir" && !scope.official_publication)?;
    require(scope.archive_sha256 != scope.renderer_archive_sha256
        && scope.runtime_binary_sha256 != scope.archive_sha256
        && scope.runtime_binary_sha256 != scope.renderer_archive_sha256)?;
    require(scope.commit == trusted.commit
        && scope.archive_sha256 == trusted.archive_sha256
        && scope.runtime_binary_sha256 == trusted.runtime_binary_sha256
        && scope.runtime_manifest_sha256 == trusted.runtime_manifest_sha256
        && scope.renderer_archive_sha256 == trusted.renderer_archive_sha256
        && scope.renderer_manifest_sha256 == trusted.renderer_manifest_sha256
        && scope.proxy_config_sha256 == trusted.proxy_config_sha256
        && scope.service_unit_sha256 == trusted.service_unit_sha256
        && scope.tls_policy_sha256 == trusted.tls_policy_sha256
        && scope.host_profile_sha256 == trusted.host_profile_sha256
        && scope.origin == trusted.origin
        && scope.store_id == trusted.store_id
        && scope.store_schema_sha256 == trusted.store_schema_sha256
        && scope.backup_policy_sha256 == trusted.backup_policy_sha256
        && scope.recovery_plan_sha256 == trusted.recovery_plan_sha256
        && scope.real_intake_scope_sha256 == trusted.real_intake_scope_sha256
        && scope.academic_policy_sha256 == trusted.academic_policy_sha256
        && scope.migration_plan_sha256 == trusted.migration_plan_sha256
        && scope.rollback_plan_sha256 == trusted.rollback_plan_sha256)?;
    Ok(MatchedScope { scope, scope_sha256: trusted.scope_sha256.clone() })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Reservation<'a> {
    schema: &'static str, store_id: &'a str, initial_scope_sha256: &'a str,
    initialized: bool, activation_allowed: bool,
}
fn write_new(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().write(true).create_new(true).mode(0o600).open(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}
/// Exclusively NEW inactive directory; never convert an existing store.
/// No migration, root account or ready marker; partial reservations are not reusable.
pub fn reserve_fresh_store(dir: &Path, scope: &MatchedScope) -> io::Result<()> {
    require(dir.is_absolute() && dir.file_name().is_some())?;
    let parent = dir.parent().ok_or_else(refused)?;
    require(parent.canonicalize()? == parent)?;
    let metadata = fs::symlink_metadata(parent)?;
    let uid = fs::metadata("/proc/self")?.uid();
    require(metadata.is_dir() && metadata.uid() == uid && metadata.mode() & 0o777 == 0o700)?;
    DirBuilder::new().mode(0o700).create(dir)?;
    require(dir.canonicalize()? == dir)?;
    write_new(&dir.join("live.sqlite"), b"")?;
    write_new(&dir.join("writer.lock"), b"")?;
    let reservation = Reservation { schema: "vahedchi-live-reservation-v1",
        store_id: scope.store_id(), initial_scope_sha256: scope.scope_sha256(),
        initialized: false, activation_allowed: false };
    let mut marker = serde_json::to_vec(&reservation).map_err(|_| refused())?;
    marker.push(b'\n');
    write_new(&dir.join("live-reservation.json"), &marker)?;
    File::open(dir)?.sync_all()?;
    File::open(parent)?.sync_all()
}

// Offline application has one dedicated database connection and no routes,
// HTTP listener, framework migration commands or automatic store creation.
fn inactive_live_app(dir: &Path) -> laravel::Application {
    offline_live_app(dir,false)
}
fn offline_live_app(dir: &Path, read_only: bool) -> laravel::Application {
    let base = dir.to_owned();
    laravel::Application::configure()
        .replace_env(crate::Env::from_iter([("APP_ENV","local"),("APP_DEBUG","false")]))
        .with_config(move |config, _| {
            config.app.base_path = base.clone();
            config.app.debug = false;
            config.hashing.rounds = 12;
            config.app.url = "https://vahedchi.ir".to_owned();
            config.app.key = Some(Encrypter::generate_key(Cipher::Aes256Cbc));
            config.database.default = "primary".into();
            let uri=if read_only {"sqlite://live.sqlite?mode=ro&busy_timeout=5000"} else {"sqlite://live.sqlite?mode=rw&journal_mode=delete&synchronous=full&busy_timeout=5000"};
            let mut connection = crate::ConnectionConfig::new(uri).initialize("PRAGMA foreign_keys=ON");
            if read_only { connection=connection.initialize("PRAGMA query_only=ON"); }
            connection.max_connections = 1;
            config.database.connections.insert("primary".into(), connection);
        }).create()
}

async fn schema_digest(tx: &mut laravel::db::Transaction<'_>) -> laravel::Result<String> {
        let rows = tx.query("SELECT type AS object_type, name AS object_name, tbl_name AS table_name, COALESCE(sql, '') AS definition FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type COLLATE BINARY, name COLLATE BINARY LIMIT 4097").select().await?;
        laravel::abort_unless(!rows.is_empty() && rows.len() <= 4096, 409)?;
        let mut objects = Vec::with_capacity(rows.len());
        let mut size = 0usize;
        for row in rows {
            let item = [row.try_get::<String>("object_type")?, row.try_get::<String>("object_name")?, row.try_get::<String>("table_name")?, row.try_get::<String>("definition")?];
            size = size.saturating_add(item.iter().map(String::len).sum::<usize>());
            laravel::abort_unless(size <= 4 * 1024 * 1024, 409)?;
            objects.push(item);
        }
        let bytes = serde_json::to_vec(&objects).map_err(|_| refused())?;
        Ok(digest(&bytes))
}

async fn create_live_schema(tx: &mut laravel::db::Transaction<'_>, store_id: &str) -> laravel::Result<String> {
    laravel::abort_unless(nonzero_hex(store_id,32),409)?;
    laravel::abort_unless(tx.query("PRAGMA application_id").scalar::<i64>().await?==Some(0)
        && tx.query("PRAGMA user_version").scalar::<i64>().await?==Some(0)
        && tx.query("PRAGMA foreign_keys").scalar::<i64>().await?==Some(1)
        && tx.query("SELECT count(*) FROM sqlite_schema").scalar::<i64>().await?==Some(0),409)?;
    crate::scoped_migrations::initialize_live_domain(tx).await?;
    tx.query("CREATE TABLE live_store_identity (id INTEGER PRIMARY KEY CHECK(id=1), store_id TEXT NOT NULL UNIQUE CHECK(length(store_id)=32 AND store_id NOT GLOB '*[^0-9a-f]*')) STRICT").statement().await?;
    tx.query("INSERT INTO live_store_identity(id,store_id) VALUES(1,?)").bind(store_id).insert().await?;
    tx.query("CREATE TRIGGER live_store_identity_no_update BEFORE UPDATE ON live_store_identity BEGIN SELECT RAISE(ABORT,'immutable live store identity'); END").statement().await?;
    tx.query("CREATE TRIGGER live_store_identity_no_delete BEFORE DELETE ON live_store_identity BEGIN SELECT RAISE(ABORT,'immutable live store identity'); END").statement().await?;
    tx.query("PRAGMA application_id = 1447249996").statement().await?;
    tx.query("PRAGMA user_version = 1").statement().await?;
    let rows=tx.query("SELECT migration,batch FROM migrations ORDER BY migration").select().await?;
    let names=rows.iter().map(|r|r.try_get::<String>("migration")).collect::<Result<Vec<_>,_>>()?;
    laravel::abort_unless(names.iter().map(String::as_str).eq(crate::scoped_migrations::NAMES.iter().copied()),409)?;
    for row in rows { laravel::abort_unless(row.try_get::<i64>("batch")?==1,409)?; }
    for sql in ["SELECT count(*) FROM auth_accounts","SELECT count(*) FROM members","SELECT count(*) FROM auth_sessions","SELECT count(*) FROM scope_spaces","SELECT count(*) FROM scope_terms","SELECT count(*) FROM scope_files"] {
        laravel::abort_unless(tx.query(sql).scalar::<i64>().await?==Some(0),409)?;
    }
    laravel::abort_unless(tx.query("PRAGMA application_id").scalar::<i64>().await?==Some(LIVE_APPLICATION_ID)
        && tx.query("PRAGMA user_version").scalar::<i64>().await?==Some(LIVE_SCHEMA_VERSION)
        && tx.query("PRAGMA quick_check").scalar::<String>().await?.as_deref()==Some("ok")
        && tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(),409)?;
    schema_digest(tx).await
}

fn private_regular(path: &Path) -> io::Result<fs::Metadata> {
    let metadata = fs::symlink_metadata(path)?;
    require(metadata.is_file() && metadata.nlink()==1 && metadata.uid()==fs::metadata("/proc/self")?.uid()
        && metadata.mode() & 0o7777==0o600)?;
    Ok(metadata)
}

#[derive(Serialize)]
#[serde(rename_all="camelCase")]
struct InitializationReceipt<'a> {
    schema: &'static str, store_id: &'a str, scope_sha256: &'a str,
    store_schema_sha256: &'a str, schema_version: i64,
    initialized: bool, activation_allowed: bool, official_publication: bool,
}

/// Create only a new, inactive live-domain store. The independently supplied
/// scope binds the executable and exact schema digest. All domain migrations,
/// journal entries and identity are in one transaction. Any failure consumes
/// the reservation; no retry, implicit upgrade, or ready marker is permitted.
/// Does not bootstrap credentials, expose a CLI, or authorize a listener.
pub async fn initialize_fresh_inactive_store(dir: &Path, scope: &MatchedScope) -> laravel::Result<()> {
    initialize_fresh_inactive_store_inner(dir,scope,||Ok(())).await
}
async fn initialize_fresh_inactive_store_inner(dir:&Path,scope:&MatchedScope,mut check:impl FnMut()->io::Result<()>)->laravel::Result<()> {
    check()?;
    verify_running_binary(scope)?;
    check()?;
    reserve_fresh_store(dir,scope)?;
    let db_path=dir.join("live.sqlite");
    let lock_path=dir.join("writer.lock");
    let before=private_regular(&db_path)?;
    require(before.len()==0)?;
    let lock_metadata=private_regular(&lock_path)?;
    let lock=OpenOptions::new().read(true).write(true).open(&lock_path)?;
    let opened=lock.metadata()?;
    require(opened.dev()==lock_metadata.dev() && opened.ino()==lock_metadata.ino())?;
    lock.try_lock().map_err(io::Error::other)?;
    let app=inactive_live_app(dir);
    app.boot().await?;
    let conn=crate::connection(&app).await?;
    let result=conn.transaction(async |tx| {
        check()?;
        let actual=create_live_schema(tx,scope.store_id()).await?;
        laravel::abort_unless(actual==scope.scope.store_schema_sha256,409)?;
        check()?;
        Ok(())
    }).await;
    if let Err(e)=result {conn.close().await;return Err(e);}
    let verified=verify_live_store(&conn,scope).await;
    conn.close().await;
    drop(app);
    verified?;
    let after=private_regular(&db_path)?;
    require(after.dev()==before.dev() && after.ino()==before.ino() && after.len()>100)?;
    for name in ["live.sqlite-wal","live.sqlite-shm","live.sqlite-journal","scope.sqlite","candidate.marker","root-credential"] {
        match fs::symlink_metadata(dir.join(name)) {
            Err(e) if e.kind()==io::ErrorKind::NotFound => {},
            _=>return Err(refused().into()),
        }
    }
    File::open(&db_path)?.sync_all()?;
    let receipt=InitializationReceipt {schema:"vahedchi-inactive-live-initialization-v1",store_id:scope.store_id(),scope_sha256:scope.scope_sha256(),
        store_schema_sha256:&scope.scope.store_schema_sha256,schema_version:LIVE_SCHEMA_VERSION,initialized:true,activation_allowed:false,official_publication:false};
    let mut bytes=serde_json::to_vec(&receipt).map_err(|_|refused())?;bytes.push(b'\n');
    check()?;
    write_new(&dir.join("live-initialized.json"),&bytes)?;
    File::open(dir)?.sync_all()?;
    File::open(dir.parent().ok_or_else(refused)?)?.sync_all()?;
    check()?;
    Ok(())
}

fn exact_private_receipt(path: &Path, expected: &[u8]) -> io::Result<()> {
    let before=private_regular(path)?;
    require(before.len()==expected.len() as u64 && before.len()<=4096)?;
    let mut file=File::open(path)?;
    let opened=file.metadata()?;
    require(opened.dev()==before.dev() && opened.ino()==before.ino())?;
    let mut bytes=Vec::new();
    (&mut file).take(4097).read_to_end(&mut bytes)?;
    require(bytes==expected)
}

fn receipt_bytes<T: Serialize>(value: &T) -> io::Result<Vec<u8>> {
    let mut bytes=serde_json::to_vec(value).map_err(|_|refused())?;
    bytes.push(b'\n');Ok(bytes)
}

#[derive(Serialize)]
#[serde(rename_all="camelCase")]
struct BootstrapReceipt<'a> {
    schema: &'static str, store_id: &'a str, scope_sha256: &'a str,
    initialized: bool, activation_allowed: bool, official_publication: bool,
}

/// Offline foundation only: the caller must independently authorize this
/// operation and retain the generated 256-bit secret through protected custody
/// before calling. MatchedScope is not itself an authorization token.
/// No CLI, HTTP route, session, plaintext credential file or startup permission.
pub async fn bootstrap_inactive_live_root(dir: &Path, scope: &MatchedScope, secret: &laravel::hash::Password) -> laravel::Result<()> {
    bootstrap_inactive_live_root_inner(dir,scope,secret,||Ok(())).await
}
async fn bootstrap_inactive_live_root_inner(dir:&Path,scope:&MatchedScope,secret:&laravel::hash::Password,mut check:impl FnMut()->io::Result<()>)->laravel::Result<()> {
    check()?;
    require(nonzero_hex(secret.as_str(),64))?;
    verify_running_binary(scope)?;
    let meta=fs::symlink_metadata(dir)?;
    require(dir.is_absolute() && dir.canonicalize()?==dir && meta.is_dir()
        && meta.uid()==fs::metadata("/proc/self")?.uid() && meta.mode() & 0o7777==0o700)?;
    let lock_path=dir.join("writer.lock");
    let before=private_regular(&lock_path)?;
    let lock=OpenOptions::new().read(true).write(true).open(&lock_path)?;
    let opened=lock.metadata()?;
    require(before.dev()==opened.dev() && before.ino()==opened.ino())?;
    lock.try_lock().map_err(io::Error::other)?;
    let allowed=["live.sqlite","writer.lock","live-reservation.json","live-initialized.json"];
    let mut count=0;
    for entry in fs::read_dir(dir)? {
        let entry=entry?;
        require(allowed.iter().any(|name|entry.file_name()==std::ffi::OsStr::new(name)))?;
        private_regular(&entry.path())?;count+=1;
    }
    require(count==allowed.len())?;
    let reservation=Reservation {schema:"vahedchi-live-reservation-v1",store_id:scope.store_id(),
        initial_scope_sha256:scope.scope_sha256(),initialized:false,activation_allowed:false};
    exact_private_receipt(&dir.join("live-reservation.json"),&receipt_bytes(&reservation)?)?;
    let initialized=InitializationReceipt {schema:"vahedchi-inactive-live-initialization-v1",
        store_id:scope.store_id(),scope_sha256:scope.scope_sha256(),store_schema_sha256:&scope.scope.store_schema_sha256,
        schema_version:LIVE_SCHEMA_VERSION,initialized:true,activation_allowed:false,official_publication:false};
    exact_private_receipt(&dir.join("live-initialized.json"),&receipt_bytes(&initialized)?)?;
    let db_path=dir.join("live.sqlite");
    let original=private_regular(&db_path)?;
    require(original.len()>100)?;
    let app=inactive_live_app(dir);
    app.boot().await?;
    let conn=crate::connection(&app).await?;
    let result=async {
        verify_live_store(&conn,scope).await?;
        // Hash outside the writer transaction, under the pinned cost 12.
        let hash=app.scope(async || laravel::hash::make(secret.as_str()).await).await?;
        laravel::abort_unless(hash.as_str().starts_with("$2y$12$"),409)?;
        let receipt=BootstrapReceipt {schema:"vahedchi-inactive-root-bootstrap-v1",
            store_id:scope.store_id(),scope_sha256:scope.scope_sha256(),initialized:true,
            activation_allowed:false,official_publication:false};
        // Consume the attempt before any account write. A crash or failure
        // cannot be retried as a fresh bootstrap. Recovery is a separate gate.
        check()?;
        write_new(&dir.join("live-root-bootstrap-attempt.json"),&receipt_bytes(&receipt)?)?;
        File::open(dir)?.sync_all()?;
        conn.transaction(async |tx| {
            check()?;
            laravel::abort_unless(tx.query("PRAGMA application_id").scalar::<i64>().await?==Some(LIVE_APPLICATION_ID)
                && tx.query("PRAGMA user_version").scalar::<i64>().await?==Some(LIVE_SCHEMA_VERSION)
                && schema_digest(tx).await?==scope.scope.store_schema_sha256,409)?;
            laravel::abort_unless(tx.query("SELECT store_id FROM live_store_identity WHERE id=1").scalar::<String>().await?.as_deref()==Some(scope.store_id()),409)?;
            let rows=tx.query("SELECT migration,batch FROM migrations ORDER BY migration").select().await?;
            let names=rows.iter().map(|r|r.try_get::<String>("migration")).collect::<Result<Vec<_>,_>>()?;
            laravel::abort_unless(names.iter().map(String::as_str).eq(crate::scoped_migrations::NAMES.iter().copied()),409)?;
            for row in rows {laravel::abort_unless(row.try_get::<i64>("batch")?==1,409)?;}
            for sql in ["SELECT count(*) FROM auth_accounts","SELECT count(*) FROM members","SELECT count(*) FROM auth_sessions","SELECT count(*) FROM scope_spaces","SELECT count(*) FROM scope_terms","SELECT count(*) FROM scope_files","SELECT count(*) FROM scoped_invitations"] {
                laravel::abort_unless(tx.query(sql).scalar::<i64>().await?==Some(0),409)?;
            }
            let id=crate::accounts::random();let salt=crate::accounts::random();
            tx.query("INSERT INTO members(id,token_digest,active) VALUES(?,?,1)").bind(&id).bind(hash.as_str()).insert().await?;
            tx.query("INSERT INTO auth_accounts(id,username,role,salt,generation) VALUES(?,'root','root',?,1)").bind(&id).bind(&salt).insert().await?;
            laravel::abort_unless(tx.query("SELECT count(*) FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.role='root' AND a.username='root' AND a.generation=1 AND m.active=1").scalar::<i64>().await?==Some(1),409)?;
            check()?;
            Ok(())
        }).await?;
        Ok::<_,laravel::Error>(receipt)
    }.await;
    conn.close().await;drop(app);
    let receipt=result?;
    let after=private_regular(&db_path)?;
    require(after.dev()==original.dev() && after.ino()==original.ino())?;
    for name in ["live.sqlite-wal","live.sqlite-shm","live.sqlite-journal"] {
        match fs::symlink_metadata(dir.join(name)) {Err(e) if e.kind()==io::ErrorKind::NotFound=>{},_=>return Err(refused().into())}
    }
    File::open(&db_path)?.sync_all()?;
    check()?;
    write_new(&dir.join("live-root-initialized.json"),&receipt_bytes(&receipt)?)?;
    File::open(dir)?.sync_all()?;
    check()?;
    Ok(())
}

/// Validate the actual internal identity and schema in a single read transaction.
/// This never initializes a store, migrates, grants authorization or opens a listener.
/// Schema digest: UTF-8 compact JSON array of [type,name,table,sql] rows from
/// sqlite_schema, ordered by type/name with BINARY collation; SQLite internal objects
/// are omitted. The independently reviewed expected digest is bound to the scope.
pub async fn verify_live_store(conn: &laravel::db::Connection, scope: &MatchedScope) -> laravel::Result<()> {
    conn.transaction(async |tx| verify_live_store_tx(tx,scope).await).await
}
async fn verify_live_store_tx(tx:&mut laravel::db::Transaction<'_>,scope:&MatchedScope)->laravel::Result<()> {
        laravel::abort_unless(tx.query("PRAGMA application_id").scalar::<i64>().await? == Some(LIVE_APPLICATION_ID), 409)?;
        laravel::abort_unless(tx.query("PRAGMA quick_check").scalar::<String>().await?.as_deref() == Some("ok"), 409)?;
        laravel::abort_unless(tx.query("PRAGMA foreign_keys").scalar::<i64>().await? == Some(1), 409)?;
        laravel::abort_unless(tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(), 409)?;
        let rows = tx.query("SELECT id, store_id FROM live_store_identity ORDER BY id LIMIT 2").select().await?;
        laravel::abort_unless(rows.len() == 1, 409)?;
        let id = rows[0].try_get::<i64>("id")?;
        let store_id = rows[0].try_get::<String>("store_id")?;
        laravel::abort_unless(id == 1 && store_id == scope.store_id(), 409)?;
        laravel::abort_unless(schema_digest(tx).await? == scope.scope.store_schema_sha256, 409)?;
        Ok(())
}

/// Read-only first-release startup inspection. It deliberately grants no
/// activation right and does not retire sessions or start the service.
/// The initial scope must still match; upgrades need a separate transition.
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct LiveStartupInspection {
    schema: &'static str,
    schema_version:i64,
    session_count:i64,
    activation_allowed:bool,
    official_publication:bool,
}
fn lock_initialized_live_store(dir:&Path,scope:&MatchedScope)->io::Result<File> {
    verify_running_binary(scope)?;
    let meta=fs::symlink_metadata(dir)?;
    require(dir.is_absolute() && dir.canonicalize()?==dir && meta.is_dir()
        && meta.uid()==fs::metadata("/proc/self")?.uid() && meta.mode() & 0o7777==0o700)?;
    let lock_path=dir.join("writer.lock");
    let before=private_regular(&lock_path)?;
    let lock=OpenOptions::new().read(true).write(true).open(&lock_path)?;
    let opened=lock.metadata()?;
    require(before.dev()==opened.dev() && before.ino()==opened.ino())?;
    lock.try_lock().map_err(io::Error::other)?;
    let allowed=["live.sqlite","writer.lock","live-reservation.json","live-initialized.json","live-root-bootstrap-attempt.json","live-root-initialized.json"];
    let mut count=0;
    for entry in fs::read_dir(dir)? {
        let entry=entry?;
        require(allowed.iter().any(|name|entry.file_name()==std::ffi::OsStr::new(name)))?;
        private_regular(&entry.path())?;count+=1;
    }
    require(count==allowed.len())?;
    let reservation=Reservation {schema:"vahedchi-live-reservation-v1",store_id:scope.store_id(),
        initial_scope_sha256:scope.scope_sha256(),initialized:false,activation_allowed:false};
    exact_private_receipt(&dir.join("live-reservation.json"),&receipt_bytes(&reservation)?)?;
    let initialized=InitializationReceipt {schema:"vahedchi-inactive-live-initialization-v1",
        store_id:scope.store_id(),scope_sha256:scope.scope_sha256(),store_schema_sha256:&scope.scope.store_schema_sha256,
        schema_version:LIVE_SCHEMA_VERSION,initialized:true,activation_allowed:false,official_publication:false};
    exact_private_receipt(&dir.join("live-initialized.json"),&receipt_bytes(&initialized)?)?;
    let root=BootstrapReceipt {schema:"vahedchi-inactive-root-bootstrap-v1",
        store_id:scope.store_id(),scope_sha256:scope.scope_sha256(),initialized:true,
        activation_allowed:false,official_publication:false};
    let root_bytes=receipt_bytes(&root)?;
    exact_private_receipt(&dir.join("live-root-bootstrap-attempt.json"),&root_bytes)?;
    exact_private_receipt(&dir.join("live-root-initialized.json"),&root_bytes)?;
    Ok(lock)
}
async fn check_live_startup_tx(tx:&mut laravel::db::Transaction<'_>,scope:&MatchedScope)->laravel::Result<i64> {
        verify_live_store_tx(tx,scope).await?;
        laravel::abort_unless(tx.query("PRAGMA user_version").scalar::<i64>().await?==Some(LIVE_SCHEMA_VERSION),409)?;
        let rows=tx.query("SELECT migration,batch FROM migrations ORDER BY migration").select().await?;
        let names=rows.iter().map(|r|r.try_get::<String>("migration")).collect::<Result<Vec<_>,_>>()?;
        laravel::abort_unless(names.iter().map(String::as_str).eq(crate::scoped_migrations::NAMES.iter().copied()),409)?;
        for row in rows {laravel::abort_unless(row.try_get::<i64>("batch")?==1,409)?;}
        crate::runtime::check_domain_invariants(tx).await?;
        let root=tx.query("SELECT m.token_digest FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.role='root' AND a.username='root' AND m.active=1").scalar::<String>().await?;
        laravel::abort_unless(root.is_some_and(|v|v.len()==60 && v.starts_with("$2y$12$") && v[7..].bytes().all(|b|b.is_ascii_alphanumeric()||b==b'.'||b==b'/')),409)?;
        let count=tx.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?.ok_or_else(refused)?;
        laravel::abort_unless((0..=500).contains(&count),409)?;
        Ok(count)
}

pub async fn inspect_live_startup(dir:&Path,scope:&MatchedScope)->laravel::Result<LiveStartupInspection> {
    let _lock=lock_initialized_live_store(dir,scope)?;
    let db_path=dir.join("live.sqlite");
    let original=private_regular(&db_path)?;
    require(original.len()>100)?;
    let app=offline_live_app(dir,true);app.boot().await?;
    let conn=crate::connection(&app).await?;
    let result=conn.transaction(async |tx|{
        laravel::abort_unless(tx.query("PRAGMA query_only").scalar::<i64>().await?==Some(1),409)?;
        let count=check_live_startup_tx(tx,scope).await?;
        Ok(LiveStartupInspection{schema:"vahedchi-live-startup-inspection-v1",schema_version:LIVE_SCHEMA_VERSION,
            session_count:count,activation_allowed:false,official_publication:false})
    }).await;
    conn.close().await;drop(app);
    let after=private_regular(&db_path)?;
    require(after.dev()==original.dev() && after.ino()==original.ino() && after.len()==original.len()
        && after.mtime()==original.mtime() && after.mtime_nsec()==original.mtime_nsec()
        && after.ctime()==original.ctime() && after.ctime_nsec()==original.ctime_nsec())?;
    for name in ["live.sqlite-wal","live.sqlite-shm","live.sqlite-journal"] {
        match fs::symlink_metadata(dir.join(name)) {Err(e) if e.kind()==io::ErrorKind::NotFound=>{},_=>return Err(refused().into())}
    }
    result
}

// Manual-first release authorization. Root custody is the independent trust
// boundary here; matching a scope or creating a receipt never grants permission.
// The operator must retain the reviewed evidence outside the runtime store.
const MANUAL_PERMIT_PATH:&str="/etc/vahedchi-live/activation.json";
const MAX_PERMIT:u64=4096;
const MAX_PERMIT_SECONDS:u64=86400;
#[derive(Deserialize,Serialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct ManualPermit {
    schema:String, scope_sha256:String, commit:String, store_id:String,
    runtime_binary_sha256:String, review_evidence_sha256:String,
    issued_at:u64, expires_at:u64, decision:String, official_publication:bool,
}
fn validate_manual_permit(raw:&[u8],scope:&MatchedScope,now:u64)->io::Result<()> {
    require(!raw.is_empty() && raw.len() as u64<=MAX_PERMIT)?;
    let permit:ManualPermit=serde_json::from_slice(raw).map_err(|_|refused())?;
    require(raw==receipt_bytes(&permit)?.as_slice())?;
    require(permit.schema=="vahedchi-manual-activation-v1" && permit.decision=="approved"
        && !permit.official_publication && permit.scope_sha256==scope.scope_sha256()
        && permit.commit==scope.commit() && permit.store_id==scope.store_id()
        && permit.runtime_binary_sha256==scope.runtime_binary_sha256()
        && nonzero_hex(&permit.review_evidence_sha256,64)
        && permit.issued_at>0 && permit.issued_at<=now && now<permit.expires_at
        && permit.expires_at.saturating_sub(permit.issued_at)<=MAX_PERMIT_SECONDS)
}
#[derive(Clone,Copy,Debug,PartialEq,Eq)]
struct PermitIdentity {
    dev:u64, ino:u64, uid:u32, gid:u32, mode:u32, nlink:u64, len:u64,
    mtime:i64, mtime_nsec:i64, ctime:i64, ctime_nsec:i64,
}
impl PermitIdentity {
    fn from_metadata(meta:&fs::Metadata)->Self {
        Self{dev:meta.dev(),ino:meta.ino(),uid:meta.uid(),gid:meta.gid(),
            mode:meta.mode(),nlink:meta.nlink(),len:meta.len(),mtime:meta.mtime(),
            mtime_nsec:meta.mtime_nsec(),ctime:meta.ctime(),ctime_nsec:meta.ctime_nsec()}
    }
}
fn read_protected_permit(path:&Path,uid:u32)->io::Result<(Vec<u8>,PermitIdentity)> {
    let before=fs::symlink_metadata(path)?;
    require(before.is_file() && before.nlink()==1 && before.uid()==uid
        && before.mode() & 0o7777==0o640 && before.len()>0 && before.len()<=MAX_PERMIT)?;
    let mut file=File::open(path)?;
    let opened=file.metadata()?;
    require(opened.dev()==before.dev() && opened.ino()==before.ino())?;
    let mut raw=Vec::new();
    (&mut file).take(MAX_PERMIT+1).read_to_end(&mut raw)?;
    let after=file.metadata()?;
    let current=fs::symlink_metadata(path)?;
    let identity=PermitIdentity::from_metadata(&before);
    require(raw.len() as u64==before.len()
        && PermitIdentity::from_metadata(&opened)==identity
        && PermitIdentity::from_metadata(&after)==identity
        && PermitIdentity::from_metadata(&current)==identity)?;
    Ok((raw,identity))
}
fn read_manual_permit()->io::Result<(Vec<u8>,PermitIdentity)> {
    // A root process is not an acceptable runtime identity. The service UID
    // cannot replace the operator-owned approval or any ancestor directory.
    require(fs::metadata("/proc/self")?.uid()!=0)?;
    let path=Path::new(MANUAL_PERMIT_PATH);
    require(path.canonicalize()?==path)?;
    for parent in path.ancestors().skip(1) {
        let meta=fs::symlink_metadata(parent)?;
        require(meta.is_dir() && meta.uid()==0 && meta.mode() & 0o022==0)?;
    }
    read_protected_permit(path,0)
}
fn unix_seconds()->io::Result<u64> {
    Ok(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|_|refused())?.as_secs())
}

/// Immutable content and file-identity pin; re-read the root-owned file on every authorization check.
/// Removal, replacement (even by another valid permit), expiry or withdrawal
/// denies new operations. In-flight HTTP cancellation is not implemented here.
pub struct ManualActivationGuard {
    permit_sha256:String,
    identity:PermitIdentity,
    deadline:std::time::Instant,
    last_wall:std::sync::Mutex<u64>,
}
impl ManualActivationGuard {
    fn pin(raw:&[u8],identity:PermitIdentity,scope:&MatchedScope,now:u64)->io::Result<Self> {
        validate_manual_permit(raw,scope,now)?;
        let permit:ManualPermit=serde_json::from_slice(raw).map_err(|_|refused())?;
        let deadline=std::time::Instant::now()
            .checked_add(std::time::Duration::from_secs(permit.expires_at-now)).ok_or_else(refused)?;
        Ok(Self{permit_sha256:digest(raw),identity,deadline,last_wall:std::sync::Mutex::new(now)})
    }
    fn check_snapshot(&self,raw:&[u8],identity:&PermitIdentity,scope:&MatchedScope,now:u64)->io::Result<()> {
        require(std::time::Instant::now()<self.deadline)?;
        require(identity==&self.identity && digest(raw)==self.permit_sha256)?;
        validate_manual_permit(raw,scope,now)
    }
    pub fn acquire(scope:&MatchedScope)->io::Result<Self> {
        let (raw,identity)=read_manual_permit()?;
        Self::pin(&raw,identity,scope,unix_seconds()?)
    }
    pub fn check(&self,scope:&MatchedScope)->io::Result<()> {
        let (raw,identity)=read_manual_permit()?;
        // Serialize the wall-clock observation itself so concurrent checks cannot
        // mistake out-of-order task scheduling for a clock rollback.
        let mut last=self.last_wall.lock().map_err(|_|refused())?;
        let now=unix_seconds()?;
        require(now>=*last)?;
        *last=now;
        self.check_snapshot(&raw,&identity,scope,now)
    }
}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct LiveStartupPreparation {
    schema:&'static str,
    retired_sessions:i64,
    activation_allowed:bool,
    official_publication:bool,
}
/// A stopped-store session retirement foundation, not a listener or service
/// activation. A root-owned current manual review permit is required.
pub async fn prepare_live_startup(dir:&Path,scope:&MatchedScope,guard:&ManualActivationGuard)->laravel::Result<LiveStartupPreparation> {
    prepare_live_startup_inner(dir,scope,||guard.check(scope)).await
}
async fn prepare_live_startup_inner(dir:&Path,scope:&MatchedScope,mut check:impl FnMut()->io::Result<()>)->laravel::Result<LiveStartupPreparation> {
    check()?;
    let _lock=lock_initialized_live_store(dir,scope)?;
    check()?;
    let db_path=dir.join("live.sqlite");
    let original=private_regular(&db_path)?;
    let app=inactive_live_app(dir);app.boot().await?;
    let conn=crate::connection(&app).await?;
    let result=conn.transaction(async |tx|{
        let count=check_live_startup_tx(tx,scope).await?;
        check()?;
        tx.query("DELETE FROM auth_sessions").delete().await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?==Some(0),409)?;
        // Revocation before this point rolls back session retirement.
        check()?;
        Ok(LiveStartupPreparation{schema:"vahedchi-live-startup-preparation-v1",retired_sessions:count,
            activation_allowed:false,official_publication:false})
    }).await;
    conn.close().await;drop(app);
    let after=private_regular(&db_path)?;
    require(after.dev()==original.dev() && after.ino()==original.ino())?;
    File::open(&db_path)?.sync_all()?;
    File::open(dir)?.sync_all()?;
    let preparation=result?;
    // A withdrawal after commit still denies preparation; retired sessions
    // stay retired. A future listener must hold the lock and check again.
    check()?;
    Ok(preparation)
}

/// Once a permit check fails, this application instance cannot resume even
/// if an identical file reappears. Restart with independently reviewed custody.
#[derive(Clone)]
pub(crate) struct RequestGate {
    check:std::sync::Arc<dyn Fn()->io::Result<()>+Send+Sync>,
    revoked:std::sync::Arc<std::sync::atomic::AtomicBool>,
}
impl RequestGate {
    fn new(check:impl Fn()->io::Result<()>+Send+Sync+'static)->Self {
        Self{check:std::sync::Arc::new(check),revoked:std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false))}
    }
    async fn wait_for_withdrawal(&self, interval:std::time::Duration) {
        while self.verify().is_ok() {
            tokio::time::sleep(interval).await;
        }
    }
    fn verify(&self)->io::Result<()> {
        use std::sync::atomic::Ordering::SeqCst;
        require(!self.revoked.load(SeqCst))?;
        if (self.check)().is_err(){
            self.revoked.store(true,SeqCst);
            return Err(refused());
        }
        require(!self.revoked.load(SeqCst))
    }
}
#[laravel::http::middleware]
pub(crate) async fn enforce_live_permit(request:crate::Request,next:laravel::http::Next,gate:RequestGate)->crate::Response {
    fn denied()->crate::Response {
        use laravel::http::IntoResponse;
        (laravel::http::StatusCode::SERVICE_UNAVAILABLE,crate::Json(serde_json::json!({"ok":false}))).into_response()
            .with_header("cache-control","no-store")
    }
    if gate.verify().is_err(){return denied();}
    let response=next.run(request).await;
    // Do not deliver a response after detected withdrawal. A request that
    // already entered its handler can have committed; this is not rollback.
    if gate.verify().is_err(){return denied();}
    response
}

/// Loopback service foundation. The protected deployment adapter must
/// independently verify host, proxy, renderer and recovery evidence first.
pub async fn serve_live(dir:&Path,scope:MatchedScope,port:u16)->laravel::Result<()> {
    let guard=ManualActivationGuard::acquire(&scope)?;
    serve_live_inner(dir,scope,port,guard,||Ok(())).await
}
async fn serve_live_inner(dir:&Path,scope:MatchedScope,port:u16,guard:ManualActivationGuard,
    custody:impl Fn()->io::Result<()>+Send+Sync+'static)->laravel::Result<()> {
    require(port>=1024)?;
    custody()?;
    let _lock=lock_initialized_live_store(dir,&scope)?;
    guard.check(&scope)?;
    let scope=std::sync::Arc::new(scope);
    let gate={
        let scope=scope.clone();
        RequestGate::new(move ||{custody()?;guard.check(&scope)})
    };
    gate.verify()?;
    let db_path=dir.join("live.sqlite");
    let original=private_regular(&db_path)?;
    require(original.len()>100)?;
    let app=crate::scoped::live_app(dir,gate.clone());
    app.boot().await?;
    let conn=crate::connection(&app).await?;
    let result=conn.transaction(async |tx|{
        check_live_startup_tx(tx,&scope).await?;
        gate.verify()?;
        tx.query("DELETE FROM auth_sessions").delete().await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?==Some(0),409)?;
        gate.verify()?;
        Ok(())
    }).await;
    if let Err(error)=result {conn.close().await;return Err(error);}
    let after=private_regular(&db_path)?;
    require(after.dev()==original.dev() && after.ino()==original.ino())?;
    File::open(&db_path)?.sync_all()?;
    File::open(dir)?.sync_all()?;
    gate.verify()?;
    // Stop accepting new connections even when no browser is polling health.
    // The existing middleware also checks before handling and before handoff.
    let served=tokio::select! {
        biased;
        _=gate.wait_for_withdrawal(std::time::Duration::from_secs(1)) => None,
        result=app.serve(("127.0.0.1",port)) => Some(result),
    };
    conn.close().await;
    served.ok_or_else(refused)??;
    Ok(())
}

/// Read a private single-link file with a stable bounded metadata snapshot.
fn read_private_bounded(path:&Path,minimum:usize,maximum:usize)->io::Result<Vec<u8>> {
    let before=private_regular(path)?;
    require(before.len()>=minimum as u64 && before.len()<=maximum as u64)?;
    let identity=PermitIdentity::from_metadata(&before);
    let mut file=File::open(path)?;
    require(PermitIdentity::from_metadata(&file.metadata()?)==identity)?;
    let mut bytes=Vec::new();
    (&mut file).take(maximum as u64+1).read_to_end(&mut bytes)?;
    let after=file.metadata()?;
    let current=private_regular(path)?;
    require(bytes.len() as u64==before.len()
        && PermitIdentity::from_metadata(&after)==identity
        && PermitIdentity::from_metadata(&current)==identity)?;
    Ok(bytes)
}
/// The existing authenticated envelope size is a rehearsal bound, not a
/// production capacity guarantee.
fn read_live_snapshot(path:&Path)->io::Result<Vec<u8>> {
    read_private_bounded(path,100,MAX_DB)
}
fn no_live_sidecars(dir:&Path)->io::Result<()> {
    for name in ["live.sqlite-wal","live.sqlite-shm","live.sqlite-journal"] {
        match fs::symlink_metadata(dir.join(name)) {
            Err(e) if e.kind()==io::ErrorKind::NotFound=>{},
            _=>return Err(refused()),
        }
    }
    Ok(())
}
async fn verify_stopped_snapshot(dir:&Path,scope:&MatchedScope)->laravel::Result<()> {
    no_live_sidecars(dir)?;
    let app=offline_live_app(dir,true);
    app.boot().await?;
    let conn=crate::connection(&app).await?;
    let result=conn.transaction(async |tx|{
        laravel::abort_unless(tx.query("PRAGMA query_only").scalar::<i64>().await?==Some(1),409)?;
        check_live_startup_tx(tx,scope).await?;
        Ok::<_,laravel::Error>(())
    }).await;
    conn.close().await;drop(app);
    result?;
    no_live_sidecars(dir)?;
    Ok(())
}
/// Capture a consistent stopped store into an authenticated encrypted
/// envelope, under the same exact manual authorization and writer lock.
/// The caller must protect the key and durably publish the encrypted result
/// outside the runtime directory; no plaintext export is returned.
pub async fn capture_stopped_live_backup(dir:&Path,scope:&MatchedScope,guard:&ManualActivationGuard,key:&[u8;32])->laravel::Result<String> {
    capture_stopped_live_backup_inner(dir,scope,key,||guard.check(scope)).await
}
async fn capture_stopped_live_backup_inner(dir:&Path,scope:&MatchedScope,key:&[u8;32],mut check:impl FnMut()->io::Result<()>)->laravel::Result<String> {
    require(key.iter().any(|b|*b!=0))?;
    check()?;
    let _lock=lock_initialized_live_store(dir,scope)?;
    capture_locked_live_backup(dir,scope,key,&mut check).await
}
async fn capture_locked_live_backup(dir:&Path,scope:&MatchedScope,key:&[u8;32],mut check:impl FnMut()->io::Result<()>)->laravel::Result<String> {
    check()?;
    let path=dir.join("live.sqlite");
    let bytes=read_live_snapshot(&path)?;
    verify_stopped_snapshot(dir,scope).await?;
    laravel::abort_unless(read_live_snapshot(&path)?==bytes,409)?;
    check()?;
    let encrypted=encode_live_backup(key,scope,bytes.clone())?;
    laravel::abort_unless(decode_live_backup(key,scope,&encrypted)?==bytes,409)?;
    check()?;
    Ok(encrypted)
}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct StagedLiveBackup {
    schema:&'static str,
    store_id:String,
    scope_sha256:String,
    database_sha256:String,
    envelope_sha256:String,
    envelope_bytes:usize,
    off_host_verified:bool,
    activation_allowed:bool,
    official_publication:bool,
}
/// Stage an encrypted backup in a fresh, separately selected private directory.
/// The stopped writer lock is retained through authenticated readback and fsync.
/// A staging receipt is not proof of off-host custody or release authorization.
pub async fn stage_stopped_live_backup(dir:&Path,destination:&Path,scope:&MatchedScope,guard:&ManualActivationGuard,key:&[u8;32])->laravel::Result<StagedLiveBackup> {
    stage_stopped_live_backup_inner(dir,destination,scope,key,||guard.check(scope)).await
}
async fn stage_stopped_live_backup_inner(dir:&Path,destination:&Path,scope:&MatchedScope,key:&[u8;32],mut check:impl FnMut()->io::Result<()>)->laravel::Result<StagedLiveBackup> {
    require(key.iter().any(|b|*b!=0))?;
    check()?;
    let _lock=lock_initialized_live_store(dir,scope)?;
    require(destination.is_absolute() && destination.file_name().is_some()
        && !destination.starts_with(dir) && !dir.starts_with(destination))?;
    let parent=destination.parent().ok_or_else(refused)?;
    let meta=fs::symlink_metadata(parent)?;
    require(parent.canonicalize()?==parent && meta.is_dir()
        && meta.uid()==fs::metadata("/proc/self")?.uid() && meta.mode() & 0o7777==0o700)?;
    match fs::symlink_metadata(destination) {
        Err(e) if e.kind()==io::ErrorKind::NotFound=>{},
        _=>return Err(refused().into()),
    }
    let encrypted=capture_locked_live_backup(dir,scope,key,&mut check).await?;
    let database_sha256=digest(&decode_live_backup(key,scope,&encrypted)?);
    check()?;
    // A failed attempt consumes the directory; never overwrite or silently
    // delete incomplete encrypted evidence.
    DirBuilder::new().mode(0o700).create(destination)?;
    require(destination.canonicalize()?==destination)?;
    File::open(parent)?.sync_all()?;
    let path=destination.join("live-backup.enc");
    write_new(&path,encrypted.as_bytes())?;
    let readback=read_private_bounded(&path,1,MAX_ENVELOPE)?;
    require(readback.as_slice()==encrypted.as_bytes())?;
    let encoded=std::str::from_utf8(&readback).map_err(|_|refused())?;
    require(digest(&decode_live_backup(key,scope,encoded)?)==database_sha256)?;
    check()?;
    let result=StagedLiveBackup{schema:"vahedchi-staged-live-backup-v1",
        store_id:scope.store_id().to_owned(),scope_sha256:scope.scope_sha256().to_owned(),
        database_sha256,envelope_sha256:digest(&readback),envelope_bytes:readback.len(),
        off_host_verified:false,activation_allowed:false,official_publication:false};
    write_new(&destination.join("backup-staged.json"),&receipt_bytes(&result)?)?;
    File::open(destination)?.sync_all()?;
    File::open(parent)?.sync_all()?;
    check()?;
    Ok(result)
}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct LiveRecoveryInspection {
    schema:&'static str,
    store_id:String,
    scope_sha256:String,
    database_sha256:String,
    bytes:usize,
    activation_allowed:bool,
    official_publication:bool,
}
/// Authenticate and restore only into an exclusive new private inspection
/// directory. Never overwrite a runtime store, recreate startup receipts,
/// reopen writes, or authorize promotion. The caller must choose an isolated
/// recovery location and separately approve reconciliation/promotion.
pub async fn inspect_live_recovery_copy(dir:&Path,scope:&MatchedScope,guard:&ManualActivationGuard,key:&[u8;32],encrypted:&str)->laravel::Result<LiveRecoveryInspection> {
    inspect_live_recovery_copy_inner(dir,scope,key,encrypted,||guard.check(scope)).await
}
async fn inspect_live_recovery_copy_inner(dir:&Path,scope:&MatchedScope,key:&[u8;32],encrypted:&str,mut check:impl FnMut()->io::Result<()>)->laravel::Result<LiveRecoveryInspection> {
    require(key.iter().any(|b|*b!=0))?;
    check()?;
    verify_running_binary(scope)?;
    let bytes=decode_live_backup(key,scope,encrypted)?;
    require(dir.is_absolute() && dir.file_name().is_some())?;
    let parent=dir.parent().ok_or_else(refused)?;
    let meta=fs::symlink_metadata(parent)?;
    require(parent.canonicalize()?==parent && meta.is_dir()
        && meta.uid()==fs::metadata("/proc/self")?.uid() && meta.mode() & 0o7777==0o700)?;
    check()?;
    // Failures consume this path. Never delete or reuse a partial recovery.
    DirBuilder::new().mode(0o700).create(dir)?;
    require(dir.canonicalize()?==dir)?;
    File::open(parent)?.sync_all()?;
    let path=dir.join("live.sqlite");
    write_new(&path,&bytes)?;
    verify_stopped_snapshot(dir,scope).await?;
    laravel::abort_unless(read_live_snapshot(&path)?==bytes,409)?;
    check()?;
    let result=LiveRecoveryInspection{schema:"vahedchi-live-recovery-inspection-v1",
        store_id:scope.store_id().to_owned(),scope_sha256:scope.scope_sha256().to_owned(),
        database_sha256:digest(&bytes),bytes:bytes.len(),activation_allowed:false,official_publication:false};
    write_new(&dir.join("recovery-inspected.json"),&receipt_bytes(&result)?)?;
    File::open(dir)?.sync_all()?;
    File::open(parent)?.sync_all()?;
    check()?;
    Ok(result)
}

/// Header discrimination only; not a full SQLite integrity check.
pub(crate) fn has_live_database_header(bytes: &[u8]) -> bool {
    bytes.len() >= 100 && bytes.starts_with(b"SQLite format 3\0")
        && bytes.get(68..72) == Some((LIVE_APPLICATION_ID as u32).to_be_bytes().as_slice())
}
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LiveBackup { format: String, store_id: String, sha256: String, bytes: Vec<u8> }
fn validate_backup(backup: &LiveBackup, expected_store_id: &str) -> laravel::Result<()> {
    laravel::abort_unless(backup.format == BACKUP_FORMAT && nonzero_hex(expected_store_id, 32)
        && backup.store_id == expected_store_id && backup.bytes.len() <= MAX_DB
        && has_live_database_header(&backup.bytes) && backup.sha256 == digest(&backup.bytes), 422)?;
    Ok(())
}
/// Format primitive only. Future stopped-writer adapter must independently verify
/// internal store identity, full SQLite integrity and separate key custody first.
/// Bounds are rehearsal limits, not production quotas.
pub fn encode_live_backup(key: &[u8; 32], scope: &MatchedScope, bytes: Vec<u8>) -> laravel::Result<String> {
    let backup = LiveBackup { format: BACKUP_FORMAT.to_owned(), store_id: scope.store_id().to_owned(),
        sha256: digest(&bytes), bytes };
    validate_backup(&backup, scope.store_id())?;
    let envelope = Encrypter::new(key, Cipher::Aes256Gcm)?.encrypt(&backup)?;
    laravel::abort_unless(envelope.len() <= MAX_ENVELOPE, 422)?;
    Ok(envelope)
}
/// Authenticate and reject wrong-domain/store envelopes before any restore write.
/// No filesystem restore or schema/identity migration is implemented here.
pub fn decode_live_backup(key: &[u8; 32], scope: &MatchedScope, envelope: &str) -> laravel::Result<Vec<u8>> {
    laravel::abort_unless(!envelope.is_empty() && envelope.len() <= MAX_ENVELOPE, 422)?;
    let backup: LiveBackup = Encrypter::new(key, Cipher::Aes256Gcm)?.decrypt(envelope)?;
    validate_backup(&backup, scope.store_id())?;
    Ok(backup.bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{connection, scoped, runtime};
    use laravel::testing::MakesConsoleRequests;
    use serde_json::json;
    fn fixture() -> (Vec<u8>, TrustedIdentities) {
        let scope = Scope { schema: "vahedchi-activation-scope-v2".into(), mode: "live".into(),
            commit: "a".repeat(40),
            archive_sha256: "b".repeat(64),
            runtime_binary_sha256: "c".repeat(64),
            runtime_manifest_sha256: "d".repeat(64),
            renderer_archive_sha256: "e".repeat(64),
            renderer_manifest_sha256: "f".repeat(64),
            proxy_config_sha256: "1".repeat(64),
            service_unit_sha256: "2".repeat(64),
            tls_policy_sha256: "3".repeat(64),
            host_profile_sha256: "4".repeat(64),
            origin: "https://vahedchi.ir".into(),
            store_id: "5".repeat(32),
            store_schema_sha256: "6".repeat(64),
            backup_policy_sha256: "7".repeat(64),
            recovery_plan_sha256: "8".repeat(64),
            real_intake_scope_sha256: "9".repeat(64),
            academic_policy_sha256: "a".repeat(64),
            migration_plan_sha256: "c".repeat(64),
            rollback_plan_sha256: "d".repeat(64),
            official_publication: false };
        let mut raw = serde_json::to_vec(&scope).unwrap(); raw.push(b'\n');
        let trusted = TrustedIdentities {
            commit: scope.commit,
            archive_sha256: scope.archive_sha256,
            runtime_binary_sha256: scope.runtime_binary_sha256,
            runtime_manifest_sha256: scope.runtime_manifest_sha256,
            renderer_archive_sha256: scope.renderer_archive_sha256,
            renderer_manifest_sha256: scope.renderer_manifest_sha256,
            proxy_config_sha256: scope.proxy_config_sha256,
            service_unit_sha256: scope.service_unit_sha256,
            tls_policy_sha256: scope.tls_policy_sha256,
            host_profile_sha256: scope.host_profile_sha256,
            origin: scope.origin,
            store_id: scope.store_id,
            store_schema_sha256: scope.store_schema_sha256,
            backup_policy_sha256: scope.backup_policy_sha256,
            recovery_plan_sha256: scope.recovery_plan_sha256,
            real_intake_scope_sha256: scope.real_intake_scope_sha256,
            academic_policy_sha256: scope.academic_policy_sha256,
            migration_plan_sha256: scope.migration_plan_sha256,
            rollback_plan_sha256: scope.rollback_plan_sha256,
            scope_sha256: digest(&raw) };
        (raw, trusted)
    }
    #[test]
    fn exact_scope_bytes_and_independent_identity_are_required() {
        let (raw, mut trusted) = fixture();
        let bound = validate_scope(&raw, &trusted).unwrap();
        assert_eq!(bound.store_id(), "5".repeat(32));
        assert_eq!(bound.scope_sha256(), digest(&raw));
        let contract: serde_json::Value = serde_json::from_str(include_str!("../../../contracts/live-activation-scope/v2/schema.json")).unwrap();
        let names = contract["required"].as_array().unwrap();
        let fields = serde_json::from_slice::<Scope>(&raw).unwrap();
        let mut canonical = serde_json::to_string(&fields).unwrap();
        for name in names {
            let key = format!("\"{}\":", name.as_str().unwrap());
            let (_, rest) = canonical.split_once(&key).expect("canonical field order");
            canonical = rest.to_owned();
        }
        let original = String::from_utf8(raw.clone()).unwrap();
        for (old, new) in [
            ("vahedchi-activation-scope-v2", "vahedchi-activation-scope-v1"),
            ("\"mode\":\"live\"", "\"mode\":\"synthetic\""),
            ("\"mode\":\"live\"", "\"mode\":\"synthetic\",\"mode\":\"live\""),
            ("\"officialPublication\":false", "\"officialPublication\":true"),
            ("https://vahedchi.ir", "https://example.invalid"),
            ("\"mode\":\"live\"", "\"mode\": \"live\""),
            ("\"mode\":\"live\"", "\"mode\":\"live\",\"extra\":true"),
        ] {
            let changed = original.replace(old, new);
            trusted.scope_sha256 = digest(changed.as_bytes());
            assert!(validate_scope(changed.as_bytes(), &trusted).is_err());
        }
        for changed in [&raw[..raw.len()-1], &[0xff][..], &vec![0; MAX_SCOPE + 1][..]] {
            trusted.scope_sha256 = digest(changed);
            assert!(validate_scope(changed, &trusted).is_err());
        }
        trusted.scope_sha256 = digest(&raw);
        trusted.store_id = "f".repeat(32);
        assert!(validate_scope(&raw, &trusted).is_err());
    }
    #[test]
    fn runtime_binary_origin_and_store_are_bound_to_the_v2_scope() {
        let (raw, mut trusted) = fixture();
        let mut scope: Scope = serde_json::from_slice(&raw).unwrap();
        let executable = fs::read("/proc/self/exe").unwrap();
        let executable_sha = digest(&executable);
        scope.runtime_binary_sha256 = executable_sha.clone();
        trusted.runtime_binary_sha256 = executable_sha.clone();
        let mut exact = serde_json::to_vec(&scope).unwrap(); exact.push(b'\n');
        trusted.scope_sha256 = digest(&exact);
        let matched = validate_scope(&exact, &trusted).unwrap();
        assert_eq!(matched.runtime_binary_sha256(), executable_sha);
        assert_eq!(matched.origin(), "https://vahedchi.ir");
        verify_running_binary(&matched).unwrap();
        verify_runtime_identity(&matched, matched.store_id(), matched.origin()).unwrap();
        assert!(verify_runtime_identity(&matched, &"f".repeat(32), matched.origin()).is_err());
        assert!(verify_runtime_identity(&matched, matched.store_id(), "https://wrong.invalid").is_err());

        let mut wrong: Scope = serde_json::from_slice(&exact).unwrap();
        wrong.runtime_binary_sha256 = "f".repeat(64);
        trusted.runtime_binary_sha256 = wrong.runtime_binary_sha256.clone();
        let mut wrong_raw = serde_json::to_vec(&wrong).unwrap(); wrong_raw.push(b'\n');
        trusted.scope_sha256 = digest(&wrong_raw);
        let trusted_but_wrong = validate_scope(&wrong_raw, &trusted).unwrap();
        assert!(verify_running_binary(&trusted_but_wrong).is_err());
    }

    #[test]
    fn reservation_is_fresh_private_and_inactive() {
        let (raw, trusted) = fixture();
        let scope = validate_scope(&raw, &trusted).unwrap();
        let parent = tempfile::tempdir().unwrap();
        fs::set_permissions(parent.path(), std::os::unix::fs::PermissionsExt::from_mode(0o700)).unwrap();
        let dir = parent.path().join("live");
        reserve_fresh_store(&dir, &scope).unwrap();
        assert_eq!(fs::metadata(dir.join("live.sqlite")).unwrap().len(), 0);
        assert!(!dir.join("scope.sqlite").exists());
        assert!(!dir.join("candidate.marker").exists());
        let marker: serde_json::Value = serde_json::from_slice(&fs::read(dir.join("live-reservation.json")).unwrap()).unwrap();
        assert_eq!(marker["initialized"], json!(false));
        assert_eq!(marker["activationAllowed"], json!(false));
        assert_eq!(marker["storeId"], json!(scope.store_id()));
        assert!(reserve_fresh_store(&dir, &scope).is_err());
        let existing = parent.path().join("existing");
        fs::create_dir(&existing).unwrap();
        assert!(reserve_fresh_store(&existing, &scope).is_err());
        assert!(fs::read_dir(&existing).unwrap().next().is_none());
    }
    #[tokio::test]
    async fn live_store_identity_and_schema_are_bound_to_scope() -> laravel::Result<()> {
        // Test-only migrated fixture; no production initializer or conversion path.
        let (raw, mut trusted) = fixture();
        let dir = tempfile::tempdir()?;
        let app = scoped::scoped_app(dir.path(), true, true);
        app.command("migrate").await.assert_successful();
        let db = connection(&app).await?;
        let original = validate_scope(&raw, &trusted)?;
        assert!(verify_live_store(&db, &original).await.is_err());
        db.query("PRAGMA application_id = 1447249996").statement().await?;
        assert!(verify_live_store(&db, &original).await.is_err());
        db.query("CREATE TABLE live_store_identity (id INTEGER PRIMARY KEY CHECK(id=1), store_id TEXT NOT NULL)").statement().await?;
        db.query("INSERT INTO live_store_identity VALUES (1, '55555555555555555555555555555555')").statement().await?;
        let rows = db.query("SELECT type AS object_type, name AS object_name, tbl_name AS table_name, COALESCE(sql, '') AS definition FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type COLLATE BINARY, name COLLATE BINARY").select().await?;
        let mut objects = Vec::new();
        for row in rows {
            objects.push([row.try_get::<String>("object_type")?,row.try_get::<String>("object_name")?,row.try_get::<String>("table_name")?,row.try_get::<String>("definition")?]);
        }
        let mut scope: Scope = serde_json::from_slice(&raw).unwrap();
        scope.store_schema_sha256 = digest(&serde_json::to_vec(&objects).unwrap());
        trusted.store_schema_sha256 = scope.store_schema_sha256.clone();
        let mut canonical = serde_json::to_vec(&scope).unwrap(); canonical.push(10);
        trusted.scope_sha256 = digest(&canonical);
        let matched = validate_scope(&canonical, &trusted)?;
        verify_live_store(&db, &matched).await?;
        db.query("UPDATE live_store_identity SET store_id='ffffffffffffffffffffffffffffffff'").statement().await?;
        assert!(verify_live_store(&db, &matched).await.is_err());
        db.query("UPDATE live_store_identity SET store_id='55555555555555555555555555555555'").statement().await?;
        db.query("CREATE TABLE unexpected_live_schema (id INTEGER)").statement().await?;
        assert!(verify_live_store(&db, &matched).await.is_err());
        db.query("DROP TABLE unexpected_live_schema").statement().await?;
        verify_live_store(&db, &matched).await?;
        db.close().await;
        Ok(())
    }
    #[tokio::test]
    async fn fresh_inactive_live_initializer_is_atomic_and_separate() -> laravel::Result<()> {
        // Derive the expected schema on a disposable offline fixture; in a
        // deployment this must come from separately reviewed scope evidence.
        let (raw, mut trusted)=fixture();
        let mut spec: Scope=serde_json::from_slice(&raw).unwrap();
        spec.runtime_binary_sha256=digest(&fs::read("/proc/self/exe")?);
        trusted.runtime_binary_sha256=spec.runtime_binary_sha256.clone();
        let parent=tempfile::tempdir()?;
        fs::set_permissions(parent.path(),std::os::unix::fs::PermissionsExt::from_mode(0o700))?;
        let model=parent.path().join("schema-model");
        let mut initial=serde_json::to_vec(&spec).unwrap();initial.push(10);
        trusted.scope_sha256=digest(&initial);
        let scope=validate_scope(&initial,&trusted)?;
        reserve_fresh_store(&model,&scope)?;
        let app=inactive_live_app(&model);app.boot().await?;
        let conn=crate::connection(&app).await?;
        let expected=conn.transaction(async |tx|create_live_schema(tx,scope.store_id()).await).await?;
        conn.close().await;drop(app);
        spec.store_schema_sha256=expected.clone();trusted.store_schema_sha256=expected;
        let mut canonical=serde_json::to_vec(&spec).unwrap();canonical.push(10);trusted.scope_sha256=digest(&canonical);
        let bound=validate_scope(&canonical,&trusted)?;
        let dir=parent.path().join("fresh");
        let revoked_init=parent.path().join("revoked-init");
        let mut checks=0;
        assert!(initialize_fresh_inactive_store_inner(&revoked_init,&bound,||{checks+=1;require(checks<4)}).await.is_err());
        assert!(revoked_init.join("live-reservation.json").is_file());
        assert!(!revoked_init.join("live-initialized.json").exists());
        assert!(initialize_fresh_inactive_store(&revoked_init,&bound).await.is_err());
        let app=inactive_live_app(&revoked_init);app.boot().await?;
        let conn=crate::connection(&app).await?;
        assert_eq!(conn.query("SELECT count(*) FROM sqlite_schema").scalar::<i64>().await?,Some(0));
        conn.close().await;drop(app);
        initialize_fresh_inactive_store(&dir,&bound).await?;
        assert!(initialize_fresh_inactive_store(&dir,&bound).await.is_err());
        let receipt: serde_json::Value=serde_json::from_slice(&fs::read(dir.join("live-initialized.json"))?).unwrap();
        assert_eq!(receipt["activationAllowed"],json!(false));assert_eq!(receipt["officialPublication"],json!(false));assert_eq!(receipt["schemaVersion"],json!(1));
        assert!(has_live_database_header(&fs::read(dir.join("live.sqlite"))?));
        assert!(!dir.join("scope.sqlite").exists());assert!(!dir.join("root-credential").exists());
        let app=inactive_live_app(&dir);app.boot().await?;
        let conn=crate::connection(&app).await?;
        verify_live_store(&conn,&bound).await?;
        assert!(runtime::schema(&conn).await.is_err());
        assert_eq!(conn.query("SELECT count(*) FROM migrations").scalar::<i64>().await?,Some(crate::scoped_migrations::NAMES.len() as i64));
        assert_eq!(conn.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?,Some(0));
        assert!(conn.query("UPDATE live_store_identity SET store_id='ffffffffffffffffffffffffffffffff'").statement().await.is_err());
        assert!(conn.query("DELETE FROM live_store_identity").statement().await.is_err());
        conn.close().await;drop(app);
        let secret=laravel::hash::Password::from(crate::accounts::random());
        let weak=laravel::hash::Password::from("not a generated secret".to_owned());
        assert!(inspect_live_startup(&dir,&bound).await.is_err());
        assert!(bootstrap_inactive_live_root(&dir,&bound,&weak).await.is_err());
        assert!(!dir.join("live-root-bootstrap-attempt.json").exists());
        // Unexpected paths must be rejected before even consuming a bootstrap.
        write_new(&dir.join("unexpected"),b"synthetic")?;
        assert!(bootstrap_inactive_live_root(&dir,&bound,&secret).await.is_err());
        fs::remove_file(dir.join("unexpected"))?;
        let busy=OpenOptions::new().read(true).write(true).open(dir.join("writer.lock"))?;
        busy.try_lock().map_err(io::Error::other)?;
        assert!(bootstrap_inactive_live_root(&dir,&bound,&secret).await.is_err());
        drop(busy);
        assert!(!dir.join("live-root-bootstrap-attempt.json").exists());
        let revoked_bootstrap=parent.path().join("revoked-bootstrap");
        initialize_fresh_inactive_store(&revoked_bootstrap,&bound).await?;
        let mut checks=0;
        assert!(bootstrap_inactive_live_root_inner(&revoked_bootstrap,&bound,&secret,||{checks+=1;require(checks<4)}).await.is_err());
        assert!(revoked_bootstrap.join("live-root-bootstrap-attempt.json").is_file());
        assert!(!revoked_bootstrap.join("live-root-initialized.json").exists());
        assert!(bootstrap_inactive_live_root(&revoked_bootstrap,&bound,&secret).await.is_err());
        let app=inactive_live_app(&revoked_bootstrap);app.boot().await?;
        let conn=crate::connection(&app).await?;
        assert_eq!(conn.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?,Some(0));
        conn.close().await;drop(app);
        bootstrap_inactive_live_root(&dir,&bound,&secret).await?;
        assert!(bootstrap_inactive_live_root(&dir,&bound,&secret).await.is_err());
        let receipt:serde_json::Value=serde_json::from_slice(&fs::read(dir.join("live-root-initialized.json"))?).unwrap();
        assert_eq!(receipt["activationAllowed"],json!(false));assert_eq!(receipt["officialPublication"],json!(false));
        assert!(!dir.join("root-credential").exists());
        let app=inactive_live_app(&dir);app.boot().await?;
        let conn=crate::connection(&app).await?;
        verify_live_store(&conn,&bound).await?;
        assert_eq!(conn.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?,Some(1));
        assert_eq!(conn.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?,Some(0));
        let stored=conn.query("SELECT token_digest FROM members").scalar::<String>().await?.unwrap();
        assert!(stored.starts_with("$2y$12$"));assert!(!stored.contains(secret.as_str()));
        assert!(laravel::hash::check(secret.as_str(),&stored).await);
        assert!(!laravel::hash::check("wrong synthetic password",&stored).await);
        conn.close().await;drop(app);
        let before=fs::read(dir.join("live.sqlite"))?;
        let inspection=inspect_live_startup(&dir,&bound).await?;
        assert_eq!(inspection.session_count,0);assert!(!inspection.activation_allowed);
        assert_eq!(fs::read(dir.join("live.sqlite"))?,before);
        let receipt=fs::read(dir.join("live-root-initialized.json"))?;
        fs::remove_file(dir.join("live-root-initialized.json"))?;
        assert!(inspect_live_startup(&dir,&bound).await.is_err());
        write_new(&dir.join("live-root-initialized.json"),&receipt)?;
        let app=inactive_live_app(&dir);app.boot().await?;
        let conn=crate::connection(&app).await?;
        conn.query("PRAGMA user_version=2").statement().await?;
        conn.close().await;drop(app);
        assert!(inspect_live_startup(&dir,&bound).await.is_err());
        let app=inactive_live_app(&dir);app.boot().await?;
        let conn=crate::connection(&app).await?;
        conn.query("PRAGMA user_version=1").statement().await?;
        conn.query("INSERT INTO auth_sessions(token_digest,account_id,generation,expires_at) SELECT ?,id,1,unixepoch()+60 FROM auth_accounts WHERE role='root'").bind("c".repeat(64)).insert().await?;
        conn.close().await;drop(app);
        let before=fs::read(dir.join("live.sqlite"))?;
        assert_eq!(inspect_live_startup(&dir,&bound).await?.session_count,1);
        assert_eq!(fs::read(dir.join("live.sqlite"))?,before);
        // The internal test seam models authorization withdrawal during
        // preparation; the public API always uses root-owned permit custody.
        let mut calls=0;
        assert!(prepare_live_startup_inner(&dir,&bound,||{
            calls+=1;require(calls<4)
        }).await.is_err());
        assert_eq!(calls,4);
        assert_eq!(inspect_live_startup(&dir,&bound).await?.session_count,1);
        let prepared=prepare_live_startup_inner(&dir,&bound,||Ok(())).await?;
        assert_eq!(prepared.retired_sessions,1);assert!(!prepared.activation_allowed);
        assert_eq!(inspect_live_startup(&dir,&bound).await?.session_count,0);
        // Exercise the actual live route graph without a socket or root-owned
        // host permit. The injected check is private to this source module.
        use laravel::testing::MakesHttpRequests;
        use std::sync::{Arc,atomic::{AtomicBool,Ordering}};
        let permit=Arc::new(AtomicBool::new(true));
        let probe=permit.clone();
        let gate=RequestGate::new(move ||require(probe.load(Ordering::SeqCst)));
        let held=lock_initialized_live_store(&dir,&bound)?;
        let app=crate::scoped::live_app(&dir,gate);
        app.boot().await?;
        let conn=crate::connection(&app).await?;
        app.get("/health").await.assert_ok().assert_json(json!({"syntheticOnly":false,"publicationAllowed":false}));
        let login=json!({"username":"root","secret":secret.as_str()});
        app.post("/research/v1/auth/login").header("origin","https://example.invalid").json(&login).await.assert_status(403);
        let response=app.post("/research/v1/auth/login").header("origin","https://vahedchi.ir").json(&login).await;
        response.assert_ok();
        let token=response.cookie(crate::SESSION_COOKIE).expect("live test session");
        app.post("/scoped/v1/workspace/page").header("origin","https://vahedchi.ir").cookie(crate::SESSION_COOKIE,&token).json(json!({"limit":20,"after":null})).await.assert_ok().assert_json(json!({"items":[],"globalRole":"root"}));
        permit.store(false,Ordering::SeqCst);
        app.get("/health").await.assert_status(503);
        app.post("/scoped/v1/workspace/create").header("origin","https://vahedchi.ir").cookie(crate::SESSION_COOKIE,&token).json(json!({"name":"Denied synthetic workspace"})).await.assert_status(503);
        permit.store(true,Ordering::SeqCst);
        app.get("/health").await.assert_status(503);
        assert_eq!(conn.query("SELECT count(*) FROM scope_spaces").scalar::<i64>().await?,Some(0));
        conn.query("DELETE FROM auth_sessions").delete().await?;
        conn.close().await;drop(app);drop(held);
        let original=fs::read(dir.join("live.sqlite"))?;
        let key=[7u8;32];
        let encrypted=capture_stopped_live_backup_inner(&dir,&bound,&key,||Ok(())).await?;
        assert_eq!(decode_live_backup(&key,&bound,&encrypted)?,original);
        assert!(capture_stopped_live_backup_inner(&dir,&bound,&[0u8;32],||Ok(())).await.is_err());
        let mut calls=0;
        assert!(capture_stopped_live_backup_inner(&dir,&bound,&key,||{calls+=1;require(calls<3)}).await.is_err());
        assert_eq!(fs::read(dir.join("live.sqlite"))?,original);
        let restored=parent.path().join("recovery-copy");
        assert!(inspect_live_recovery_copy_inner(&restored,&bound,&[8u8;32],&encrypted,||Ok(())).await.is_err());
        assert!(!restored.exists());
        let inspection=inspect_live_recovery_copy_inner(&restored,&bound,&key,&encrypted,||Ok(())).await?;
        assert!(!inspection.activation_allowed);assert_eq!(inspection.database_sha256,digest(&original));
        assert_eq!(fs::read(restored.join("live.sqlite"))?,original);
        assert!(!restored.join("live-initialized.json").exists());
        assert!(inspect_live_startup(&restored,&bound).await.is_err());
        assert!(inspect_live_recovery_copy_inner(&restored,&bound,&key,&encrypted,||Ok(())).await.is_err());
        assert!(inspect_live_recovery_copy_inner(&dir,&bound,&key,&encrypted,||Ok(())).await.is_err());
        assert_eq!(fs::read(dir.join("live.sqlite"))?,original);
        // Persist an independently readable authenticated encrypted package.
        let staging=parent.path().join("backup-stage");
        let mut calls=0;
        assert!(stage_stopped_live_backup_inner(&dir,&staging,&bound,&key,||{calls+=1;require(calls<5)}).await.is_err());
        assert!(!staging.exists());
        assert!(stage_stopped_live_backup_inner(&dir,&dir.join("nested-backup"),&bound,&key,||Ok(())).await.is_err());
        assert!(!dir.join("nested-backup").exists());
        let staged=stage_stopped_live_backup_inner(&dir,&staging,&bound,&key,||Ok(())).await?;
        assert!(!staged.off_host_verified && !staged.activation_allowed);
        let saved=fs::read_to_string(staging.join("live-backup.enc"))?;
        assert_eq!(staged.envelope_sha256,digest(saved.as_bytes()));
        assert_eq!(staged.database_sha256,digest(&original));
        assert_eq!(staged.envelope_bytes,saved.len());
        assert_eq!(decode_live_backup(&key,&bound,&saved)?,original);
        assert!(staging.join("backup-staged.json").is_file());
        assert!(!staging.join("live.sqlite").exists());
        assert!(stage_stopped_live_backup_inner(&dir,&staging,&bound,&key,||Ok(())).await.is_err());
        assert_eq!(fs::read_to_string(staging.join("live-backup.enc"))?,saved);
        let partial=parent.path().join("backup-partial");
        let mut calls=0;
        assert!(stage_stopped_live_backup_inner(&dir,&partial,&bound,&key,||{calls+=1;require(calls<6)}).await.is_err());
        assert!(partial.join("live-backup.enc").is_file());
        assert!(!partial.join("backup-staged.json").exists());
        assert!(stage_stopped_live_backup_inner(&dir,&partial,&bound,&key,||Ok(())).await.is_err());
        assert_eq!(fs::read(dir.join("live.sqlite"))?,original);
        // Wrong expected schema must roll back every migration and marker,
        // and the consumed reservation must never be reused.
        spec.store_schema_sha256="9".repeat(64);trusted.store_schema_sha256=spec.store_schema_sha256.clone();
        let mut wrong=serde_json::to_vec(&spec).unwrap();wrong.push(10);trusted.scope_sha256=digest(&wrong);
        let denied=validate_scope(&wrong,&trusted)?;
        let failed=parent.path().join("failed");
        assert!(initialize_fresh_inactive_store(&failed,&denied).await.is_err());
        assert!(!failed.join("live-initialized.json").exists());
        assert!(initialize_fresh_inactive_store(&failed,&bound).await.is_err());
        let app=inactive_live_app(&failed);app.boot().await?;
        let conn=crate::connection(&app).await?;
        assert_eq!(conn.query("SELECT count(*) FROM sqlite_schema").scalar::<i64>().await?,Some(0));
        assert_eq!(conn.query("PRAGMA application_id").scalar::<i64>().await?,Some(0));
        conn.close().await;drop(app);
        Ok(())
    }
    #[test]
    fn manual_permit_is_exact_bounded_and_privately_owned() -> laravel::Result<()> {
        let (raw,trusted)=fixture();
        let scope=validate_scope(&raw,&trusted)?;
        let permit=ManualPermit{schema:"vahedchi-manual-activation-v1".into(),scope_sha256:scope.scope_sha256().into(),
            commit:scope.commit().into(),store_id:scope.store_id().into(),runtime_binary_sha256:scope.runtime_binary_sha256().into(),
            review_evidence_sha256:"a".repeat(64),issued_at:100,expires_at:200,decision:"approved".into(),official_publication:false};
        let bytes=receipt_bytes(&permit)?;
        validate_manual_permit(&bytes,&scope,150)?;
        for now in [0,99,200,201] {assert!(validate_manual_permit(&bytes,&scope,now).is_err());}
        let original=String::from_utf8(bytes.clone()).unwrap();
        for (old,new) in [
            ("\"approved\"","\"withdrawn\""),
            ("\"officialPublication\":false","\"officialPublication\":true"),
            ("\"expiresAt\":200","\"expiresAt\":999999"),
            ("\"schema\":","\"schema\": "),
        ] {assert!(validate_manual_permit(original.replace(old,new).as_bytes(),&scope,150).is_err());}
        let mut altered:ManualPermit=serde_json::from_slice(&bytes).unwrap();
        altered.scope_sha256="f".repeat(64);
        assert!(validate_manual_permit(&receipt_bytes(&altered)?,&scope,150).is_err());
        let dir=tempfile::tempdir()?;
        let path=dir.path().join("permit");
        write_new(&path,&bytes)?;
        let uid=fs::metadata("/proc/self")?.uid();
        assert!(read_protected_permit(&path,uid).is_err());
        fs::set_permissions(&path,std::os::unix::fs::PermissionsExt::from_mode(0o640))?;
        let (read,identity)=read_protected_permit(&path,uid)?;
        assert_eq!(read,bytes);
        let guard=ManualActivationGuard::pin(&read,identity,&scope,150)?;
        let (read,identity)=read_protected_permit(&path,uid)?;
        guard.check_snapshot(&read,&identity,&scope,150)?;
        assert!(guard.check_snapshot(&read,&identity,&scope,200).is_err());
        // Replace the permit atomically with identical valid bytes and mode.
        // The replacement is created before renaming, so it has a distinct inode.
        let replacement=dir.path().join("replacement");
        write_new(&replacement,&bytes)?;
        fs::set_permissions(&replacement,std::os::unix::fs::PermissionsExt::from_mode(0o640))?;
        fs::rename(&replacement,&path)?;
        let (read,identity)=read_protected_permit(&path,uid)?;
        assert_eq!(read,bytes);
        validate_manual_permit(&read,&scope,150)?;
        assert!(guard.check_snapshot(&read,&identity,&scope,150).is_err());
        let fresh=ManualActivationGuard::pin(&read,identity,&scope,150)?;
        let (read,identity)=read_protected_permit(&path,uid)?;
        fresh.check_snapshot(&read,&identity,&scope,150)?;
        let mut elapsed=ManualActivationGuard::pin(&read,identity,&scope,150)?;
        elapsed.deadline=std::time::Instant::now();
        assert!(elapsed.check_snapshot(&read,&identity,&scope,151).is_err());
        assert!(read_protected_permit(&path,uid^1).is_err());
        let link=dir.path().join("link");std::os::unix::fs::symlink(&path,&link)?;
        assert!(read_protected_permit(&link,uid).is_err());
        let hard=dir.path().join("hard");fs::hard_link(&path,&hard)?;
        assert!(read_protected_permit(&path,uid).is_err());
        Ok(())
    }
    #[tokio::test]
    async fn idle_permit_withdrawal_is_terminal() {
        use std::sync::{Arc,atomic::{AtomicUsize,Ordering}};
        let calls=Arc::new(AtomicUsize::new(0));
        let counter=calls.clone();
        let gate=RequestGate::new(move ||require(counter.fetch_add(1,Ordering::SeqCst)!=1));
        tokio::time::timeout(std::time::Duration::from_secs(3),
            gate.wait_for_withdrawal(std::time::Duration::from_millis(1))).await.unwrap();
        assert!(gate.verify().is_err());
        assert_eq!(calls.load(Ordering::SeqCst),2);
    }

    #[tokio::test]
    async fn database_and_backup_modes_are_separated() -> laravel::Result<()> {
        let (raw, trusted) = fixture();
        let scope = validate_scope(&raw, &trusted)?;
        let dir = tempfile::tempdir()?;
        let app = scoped::scoped_app(dir.path(), true, true);
        app.command("migrate").await.assert_successful();
        let db = connection(&app).await?;
        runtime::schema(&db).await?;
        db.query("PRAGMA application_id = 1447249996").statement().await?;
        assert!(runtime::schema(&db).await.is_err());
        db.query("PRAGMA wal_checkpoint(TRUNCATE)").select().await?;
        db.close().await; drop(app);
        let bytes = fs::read(dir.path().join("scope.sqlite"))?;
        assert!(has_live_database_header(&bytes));
        let key = [7u8; 32];
        let live = encode_live_backup(&key, &scope, bytes.clone())?;
        assert_eq!(decode_live_backup(&key, &scope, &live)?, bytes);
        assert!(decode_live_backup(&[8u8; 32], &scope, &live).is_err());
        let mut altered = live.clone().into_bytes();
        let i = altered.len()/2; altered[i] = if altered[i] == b'A' { b'B' } else { b'A' };
        assert!(decode_live_backup(&key, &scope, std::str::from_utf8(&altered).unwrap()).is_err());
        assert!(scoped::file_recovery::verified_bytes(&key, &live).is_err());
        assert!(scoped::file_recovery::capture_stopped(dir.path(), &key).is_err());
        let mut other = bytes.clone(); other[68..72].fill(0);
        assert!(encode_live_backup(&key, &scope, other).is_err());
        let (other_raw, mut other_trust) = fixture();
        let changed = String::from_utf8(other_raw).unwrap().replace(&"5".repeat(32), &"f".repeat(32));
        other_trust.store_id = "f".repeat(32); other_trust.scope_sha256 = digest(changed.as_bytes());
        let other_scope = validate_scope(changed.as_bytes(), &other_trust)?;
        assert!(decode_live_backup(&key, &other_scope, &live).is_err());
        Ok(())
    }
}
