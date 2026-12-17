//! Native inactive live-profile foundations; no CLI, listener or authorization.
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

/// Validate the actual internal identity and schema in a single read transaction.
/// This never initializes a store, migrates, grants authorization or opens a listener.
/// Schema digest: UTF-8 compact JSON array of [type,name,table,sql] rows from
/// sqlite_schema, ordered by type/name with BINARY collation; SQLite internal objects
/// are omitted. The independently reviewed expected digest is bound to the scope.
pub async fn verify_live_store(conn: &laravel::db::Connection, scope: &MatchedScope) -> laravel::Result<()> {
    conn.transaction(async |tx| {
        laravel::abort_unless(tx.query("PRAGMA application_id").scalar::<i64>().await? == Some(LIVE_APPLICATION_ID), 409)?;
        laravel::abort_unless(tx.query("PRAGMA quick_check").scalar::<String>().await?.as_deref() == Some("ok"), 409)?;
        laravel::abort_unless(tx.query("PRAGMA foreign_keys").scalar::<i64>().await? == Some(1), 409)?;
        laravel::abort_unless(tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(), 409)?;
        let rows = tx.query("SELECT id, store_id FROM live_store_identity ORDER BY id LIMIT 2").select().await?;
        laravel::abort_unless(rows.len() == 1, 409)?;
        let id = rows[0].try_get::<i64>("id")?;
        let store_id = rows[0].try_get::<String>("store_id")?;
        laravel::abort_unless(id == 1 && store_id == scope.store_id(), 409)?;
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
        laravel::abort_unless(digest(&bytes) == scope.scope.store_schema_sha256, 409)?;
        Ok(())
    }).await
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
