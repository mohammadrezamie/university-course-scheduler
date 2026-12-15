use laravel::db::Transaction;
// Keep all prior physical IDs, original audit and cancelled records. Default old drafts to active.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "ALTER TABLE scoped_offerings ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1))",
  "ALTER TABLE scoped_offerings ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 9007199254740991)",
  "ALTER TABLE scoped_draft_sessions ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0 CHECK(cancelled IN (0,1))",
  "ALTER TABLE scoped_draft_sessions ADD COLUMN locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1))",
  "ALTER TABLE scoped_draft_sessions ADD COLUMN revision INTEGER NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 9007199254740991)"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
