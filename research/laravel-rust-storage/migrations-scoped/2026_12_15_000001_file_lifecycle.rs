use laravel::db::Transaction;
// Additive scoped-file lifecycle migration; original events remain unchanged.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
    for sql in [
        "ALTER TABLE scope_files ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 9007199254740991)",
        "ALTER TABLE scope_files ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1))"
    ]{tx.query(sql).statement().await?;}
    Ok(())
}
