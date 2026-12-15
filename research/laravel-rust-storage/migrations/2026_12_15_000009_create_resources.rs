use laravel::db::Transaction;

// Unknown capacity is not zero. Unknown enrollment is not a fabricated student count.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    for sql in [
        "CREATE TABLE resource_rooms (term TEXT NOT NULL REFERENCES academic_term_names(term), id TEXT NOT NULL, name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 250), kind TEXT NOT NULL CHECK(kind IN ('theory','practical','mixed')), capacity INTEGER CHECK(capacity BETWEEN 0 AND 100000), PRIMARY KEY(term,id)) STRICT",
        "CREATE TABLE resource_availability (term TEXT NOT NULL REFERENCES academic_term_names(term), room TEXT NOT NULL, day TEXT NOT NULL CHECK(day IN ('Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday')), start_minute INTEGER NOT NULL CHECK(start_minute BETWEEN 0 AND 1439), end_minute INTEGER NOT NULL CHECK(end_minute BETWEEN 0 AND 1439), status TEXT NOT NULL CHECK(status IN ('تأییدشده','تأیید آزمایشی','نامشخص')), CHECK(start_minute<end_minute), PRIMARY KEY(term,room,day,start_minute,end_minute), FOREIGN KEY(term,room) REFERENCES resource_rooms(term,id)) STRICT",
        "CREATE TABLE resource_expected_sizes (term TEXT NOT NULL REFERENCES academic_term_names(term), course TEXT NOT NULL, expected_size INTEGER CHECK(expected_size BETWEEN 1 AND 100000), PRIMARY KEY(term,course), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id)) STRICT",
        "CREATE TABLE resource_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL REFERENCES terms(id), actor TEXT NOT NULL REFERENCES members(id), kind TEXT NOT NULL CHECK(kind IN ('room','availability','size')), record TEXT NOT NULL CHECK(json_valid(record)), before_value TEXT NOT NULL CHECK(json_valid(before_value)), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL) STRICT",
        "CREATE INDEX resource_audit_record ON resource_audit(term,kind,record,revision)",
    ] {tx.query(sql).statement().await?;}
    Ok(())
}
