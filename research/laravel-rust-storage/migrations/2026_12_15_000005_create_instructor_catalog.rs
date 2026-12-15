use laravel::db::Transaction;

// Term-local instructor records are not login accounts. Unknown load is SQL NULL, not zero.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    for sql in [
        "CREATE TABLE catalog_instructors (term TEXT NOT NULL REFERENCES academic_term_names(term), id TEXT NOT NULL CHECK(length(id) BETWEEN 1 AND 100), name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 250), appointment TEXT NOT NULL CHECK(appointment IN ('هیئت علمی','مدعو','دستیار آموزشی','نامشخص')), department TEXT NOT NULL CHECK(length(department)<=250), max_credits INTEGER CHECK(max_credits BETWEEN 0 AND 10000), external INTEGER NOT NULL CHECK(external IN (0,1)), CHECK(external=0 OR length(department)>0), PRIMARY KEY(term,id)) STRICT",
        "CREATE TABLE instructor_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL, instructor TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), operation TEXT NOT NULL CHECK(operation='createInstructor'), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL, FOREIGN KEY(term,instructor) REFERENCES catalog_instructors(term,id)) STRICT",
        "CREATE UNIQUE INDEX instructor_creation ON instructor_audit(term,instructor)",
    ] {tx.query(sql).statement().await?;}
    Ok(())
}
