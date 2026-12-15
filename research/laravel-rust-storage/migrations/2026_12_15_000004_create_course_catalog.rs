use laravel::db::Transaction;

// Term-local stable identity. No implicit merging by title or code.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    for sql in [
        "CREATE TABLE catalog_courses (term TEXT NOT NULL REFERENCES academic_term_names(term), id TEXT NOT NULL CHECK(length(id) BETWEEN 1 AND 100), code TEXT NOT NULL CHECK(length(code)<=250), name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 250), theory INTEGER NOT NULL CHECK(theory BETWEEN 0 AND 10000), practical INTEGER NOT NULL CHECK(practical BETWEEN 0 AND 10000), CHECK(theory+practical>0), PRIMARY KEY(term,id)) STRICT",
        "CREATE TABLE catalog_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL, course TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), operation TEXT NOT NULL CHECK(operation='createCourse'), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL, FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id)) STRICT",
        "CREATE UNIQUE INDEX catalog_creation ON catalog_audit(term,course)",
    ] {tx.query(sql).statement().await?;}
    Ok(())
}
