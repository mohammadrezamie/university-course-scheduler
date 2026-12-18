//! Explicit deterministic registry for the pinned Laravel Rust 0.3.0 runtime.
//! The framework's migrations! macro embeds wall-clock time and process ID
//! for its test database cache. The standalone runtime does not use that cache.
//! Preserve the framework macro for scoped unit tests; both paths register the
//! original migration functions as transactional steps, with unchanged names.
use laravel::db;

const fn fingerprint(sources: &[(&str, &[u8])]) -> u64 {
    // Non-security cache identity. No random seed, timestamps or machine paths.
    // The full release identity is the independently verified SHA-256.
    let mut hash = 0xcbf29ce484222325u64;
    let mut i = 0;
    while i < sources.len() {
        let (name, body) = sources[i];
        let parts = [name.as_bytes(), body];
        let mut p = 0;
        while p < parts.len() {
            let bytes = parts[p];
            let length = (bytes.len() as u64).to_le_bytes();
            let mut j = 0;
            while j < length.len() {
                hash = (hash ^ length[j] as u64).wrapping_mul(0x100000001b3);
                j += 1;
            }
            j = 0;
            while j < bytes.len() {
                hash = (hash ^ bytes[j] as u64).wrapping_mul(0x100000001b3);
                j += 1;
            }
            p += 1;
        }
        i += 1;
    }
    hash
}

macro_rules! registry {
    ($( $module:ident => ($name:literal, $path:literal) ),+ $(,)?) => {
        $(#[path = $path] mod $module;)+
        pub(crate) const NAMES: &[&str] = &[$($name),+];
        const BUILD: u64 = fingerprint(&[$(($name, include_bytes!($path))),+]);
        /// Fresh offline live-store transaction only. This is not an upgrade,
        /// framework CLI migration, or synthetic-store conversion path.
        pub(crate) async fn initialize_live_domain(tx: &mut db::Transaction<'_>) -> laravel::Result<()> {
            tx.query("CREATE TABLE migrations (id INTEGER PRIMARY KEY, migration TEXT NOT NULL UNIQUE, batch INTEGER NOT NULL CHECK(batch>=1)) STRICT").statement().await?;
            $(
                $module::migrate(tx).await?;
                tx.query("INSERT INTO migrations(migration,batch) VALUES (?,1)").bind($name).insert().await?;
            )+
            Ok(())
        }
        pub(crate) fn load() -> db::Migrations {
            let migrations = vec![$({
                fn apply<'a, 'b>(tx: &'a mut db::Transaction<'b>) -> db::__StepFuture<'a> {
                    Box::pin($module::migrate(tx))
                }
                db::__Migration::__new($name, db::__Step::Transaction(apply))
            }),+];
            // These doc-hidden constructors are the pinned 0.3.0 macro's API.
            // No framework test database reuse is enabled for this registry.
            db::Migrations::__new(BUILD, false, migrations)
        }
    };
}

registry! {
    migration_00 => ("2026_12_15_000000_create_scoped_storage", "../migrations-scoped/2026_12_15_000000_create_scoped_storage.rs"),
    migration_01 => ("2026_12_15_000001_file_lifecycle", "../migrations-scoped/2026_12_15_000001_file_lifecycle.rs"),
    migration_02 => ("2026_12_15_000002_create_scoped_academic_intake", "../migrations-scoped/2026_12_15_000002_create_scoped_academic_intake.rs"),
    migration_03 => ("2026_12_15_000003_create_scoped_offerings", "../migrations-scoped/2026_12_15_000003_create_scoped_offerings.rs"),
    migration_04 => ("2026_12_15_000004_create_scoped_teaching", "../migrations-scoped/2026_12_15_000004_create_scoped_teaching.rs"),
    migration_05 => ("2026_12_15_000005_create_scoped_teacher_rules", "../migrations-scoped/2026_12_15_000005_create_scoped_teacher_rules.rs"),
    migration_06 => ("2026_12_15_000006_create_scoped_course_demand", "../migrations-scoped/2026_12_15_000006_create_scoped_course_demand.rs"),
    migration_07 => ("2026_12_15_000007_draft_lifecycle", "../migrations-scoped/2026_12_15_000007_draft_lifecycle.rs"),
    migration_08 => ("2026_12_15_000008_create_delivery_components", "../migrations-scoped/2026_12_15_000008_create_delivery_components.rs"),
    migration_09 => ("2026_12_15_000009_protect_global_account_audit", "../migrations-scoped/2026_12_15_000009_protect_global_account_audit.rs"),
    migration_10 => ("2026_12_15_000010_scoped_root_recovery", "../migrations-scoped/2026_12_15_000010_scoped_root_recovery.rs"),
    migration_11 => ("2026_12_15_000011_bind_draft_session_components", "../migrations-scoped/2026_12_15_000011_bind_draft_session_components.rs"),
    migration_12 => ("2026_12_15_000012_scoped_invitation_auth", "../migrations-scoped/2026_12_15_000012_scoped_invitation_auth.rs"),
    migration_13 => ("2026_12_15_000013_legacy_archive", "../migrations-scoped/2026_12_15_000013_legacy_archive.rs"),
    migration_14 => ("2026_12_15_000014_catalog_versions", "../migrations-scoped/2026_12_15_000014_catalog_versions.rs"),
    migration_15 => ("2026_12_15_000015_report_details", "../migrations-scoped/2026_12_15_000015_report_details.rs"),
    migration_16 => ("2026_12_15_000016_external_delivery", "../migrations-scoped/2026_12_15_000016_external_delivery.rs"),
    migration_17 => ("2026_12_15_000017_teaching_policy", "../migrations-scoped/2026_12_15_000017_teaching_policy.rs"),
    migration_18 => ("2026_12_17_000018_teaching_commitments", "../migrations-scoped/2026_12_17_000018_teaching_commitments.rs"),
    migration_19 => ("2026_12_17_000019_teaching_choices", "../migrations-scoped/2026_12_17_000019_teaching_choices.rs"),
    migration_20 => ("2026_12_18_000020_demand_units", "../migrations-scoped/2026_12_18_000020_demand_units.rs"),
    migration_21 => ("2026_12_18_000021_registration_history", "../migrations-scoped/2026_12_18_000021_registration_history.rs"),
    migration_22 => ("2026_12_18_000022_term_semesters", "../migrations-scoped/2026_12_18_000022_term_semesters.rs"),
    migration_23 => ("2026_12_18_000023_room_classification", "../migrations-scoped/2026_12_18_000023_room_classification.rs"),
    migration_24 => ("2026_12_18_000024_registration_finalization", "../migrations-scoped/2026_12_18_000024_registration_finalization.rs"),
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_registry_names_and_transaction_steps() {
        let directory = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations-scoped");
        let mut names: Vec<_> = std::fs::read_dir(directory).unwrap()
            .map(|entry| entry.unwrap().path())
            .filter(|path| path.is_file() && path.extension().is_some_and(|ext| ext == "rs"))
            .map(|path| path.file_stem().unwrap().to_str().unwrap().to_owned())
            .collect();
        names.sort();
        assert_eq!(names.iter().map(String::as_str).collect::<Vec<_>>(), NAMES);
        assert_eq!(NAMES, crate::runtime::JOURNAL);
        assert!(load().validate().is_ok());
        assert_ne!(BUILD, 0);
    }
    #[test]
    fn stable_identity_is_sensitive_to_names_and_contents() {
        assert_eq!(fingerprint(&[("a", b"body")]), fingerprint(&[("a", b"body")]));
        assert_ne!(fingerprint(&[("a", b"body")]), fingerprint(&[("b", b"body")]));
        assert_ne!(fingerprint(&[("a", b"body")]), fingerprint(&[("a", b"other")]));
        assert_ne!(fingerprint(&[("ab", b"c")]), fingerprint(&[("a", b"bc")]));
    }
}
