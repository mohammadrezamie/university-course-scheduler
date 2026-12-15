use laravel::db::Transaction;

// Explicit reviewed label equivalence, not title-based inference or credit conversion.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    for sql in [
        "CREATE TABLE catalog_aliases (term TEXT NOT NULL, course TEXT NOT NULL, alias TEXT NOT NULL CHECK(length(alias) BETWEEN 1 AND 250), curriculum TEXT NOT NULL CHECK(length(curriculum) BETWEEN 1 AND 250), status TEXT NOT NULL CHECK(status IN ('تأییدشده','تأیید آزمایشی','نیازمند تأیید','ردشده')), entry_from TEXT NOT NULL CHECK(length(entry_from)<=250), entry_through TEXT NOT NULL CHECK(length(entry_through)<=250), PRIMARY KEY(term,course,alias,curriculum), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id)) STRICT",
        "CREATE UNIQUE INDEX approved_alias_per_chart ON catalog_aliases(term,alias,curriculum) WHERE status IN ('تأییدشده','تأیید آزمایشی')",
        "CREATE INDEX alias_lookup ON catalog_aliases(term,alias,status,course)",
        "CREATE TABLE alias_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL, course TEXT NOT NULL, alias TEXT NOT NULL, curriculum TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), operation TEXT NOT NULL CHECK(operation='createAlias'), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL, FOREIGN KEY(term,course,alias,curriculum) REFERENCES catalog_aliases(term,course,alias,curriculum), UNIQUE(term,course,alias,curriculum)) STRICT",
    ] {tx.query(sql).statement().await?;}
    Ok(())
}
