use laravel::db::Transaction;

// Fictional isolated research schema only. Never run on the existing Node database.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    for sql in [
        "CREATE TABLE members (id TEXT PRIMARY KEY NOT NULL, token_digest TEXT UNIQUE NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1))) STRICT",
        "CREATE TABLE terms (id TEXT PRIMARY KEY NOT NULL, archived INTEGER NOT NULL CHECK(archived IN (0,1)), header TEXT) STRICT",
        "CREATE TABLE workspace_revision (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision BETWEEN 0 AND 9007199254740991)) STRICT",
        "INSERT INTO workspace_revision VALUES (1,0)",
        "CREATE TABLE header_audit (revision INTEGER PRIMARY KEY, term TEXT NOT NULL REFERENCES terms(id), actor TEXT NOT NULL REFERENCES members(id), before_header TEXT NOT NULL, after_header TEXT NOT NULL) STRICT",
        "CREATE INDEX header_audit_term ON header_audit(term, revision)",
    ] {
        tx.query(sql).statement().await?;
    }
    Ok(())
}
