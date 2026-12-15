use laravel::db::Transaction;
// Reuse the qualified offline recovery contract; no online recovery route.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
    for sql in [
        "CREATE TABLE root_recovery_audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL CHECK(actor='offline-operator'), target TEXT NOT NULL REFERENCES auth_accounts(id), at INTEGER NOT NULL, before_generation INTEGER NOT NULL CHECK(before_generation BETWEEN 1 AND 9007199254740990), after_generation INTEGER NOT NULL CHECK(after_generation=before_generation+1)) STRICT",
        "CREATE TRIGGER root_recovery_audit_no_update BEFORE UPDATE ON root_recovery_audit BEGIN SELECT RAISE(ABORT,'append-only'); END",
        "CREATE TRIGGER root_recovery_audit_no_delete BEFORE DELETE ON root_recovery_audit BEGIN SELECT RAISE(ABORT,'append-only'); END"
    ]{tx.query(sql).statement().await?;}
    Ok(())
}
