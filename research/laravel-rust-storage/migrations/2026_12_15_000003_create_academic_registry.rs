use laravel::db::Transaction;

// Additive metadata; existing synthetic terms keep their identities and headers.
// Missing legacy names are explicit, not invented or inferred.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    for sql in [
        "CREATE TABLE academic_term_names (term TEXT PRIMARY KEY NOT NULL REFERENCES terms(id), name TEXT NOT NULL UNIQUE CHECK(length(name) BETWEEN 1 AND 120)) STRICT",
        "CREATE TABLE academic_programs (id TEXT PRIMARY KEY NOT NULL, term TEXT NOT NULL REFERENCES academic_term_names(term), major TEXT NOT NULL CHECK(length(major) BETWEEN 1 AND 120), degree TEXT NOT NULL CHECK(length(degree) BETWEEN 1 AND 120), track TEXT NOT NULL CHECK(length(track)<=120), UNIQUE(term,major,degree,track)) STRICT",
        "CREATE INDEX academic_programs_term ON academic_programs(term,id)",
        "CREATE TABLE academic_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL REFERENCES terms(id), actor TEXT NOT NULL REFERENCES members(id), operation TEXT NOT NULL CHECK(operation IN ('createTerm','archiveTerm','createProgram')), record TEXT NOT NULL, before_value TEXT NOT NULL CHECK(json_valid(before_value)), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL) STRICT",
    ] { tx.query(sql).statement().await?; }
    Ok(())
}
