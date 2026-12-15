use laravel::db::Transaction;

// Distinguish offline operator action from online root account administration.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.query("CREATE TABLE root_recovery_audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL CHECK(actor='offline-operator'), target TEXT NOT NULL REFERENCES auth_accounts(id), at INTEGER NOT NULL, before_generation INTEGER NOT NULL CHECK(before_generation BETWEEN 1 AND 9007199254740990), after_generation INTEGER NOT NULL CHECK(after_generation=before_generation+1)) STRICT").statement().await?;
    Ok(())
}
