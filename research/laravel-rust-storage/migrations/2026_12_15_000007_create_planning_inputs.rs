use laravel::db::Transaction;

// Term-local canonical references, no automatic inference of permission or demand.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    for sql in [
        "CREATE TABLE planning_eligibility (term TEXT NOT NULL, instructor TEXT NOT NULL, course TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('تأییدشده','تأیید آزمایشی','نامشخص')), priority INTEGER CHECK(priority BETWEEN 0 AND 10000), PRIMARY KEY(term,instructor,course), FOREIGN KEY(term,instructor) REFERENCES catalog_instructors(term,id), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id)) STRICT",
        "CREATE TABLE planning_availability (term TEXT NOT NULL, instructor TEXT NOT NULL, day TEXT NOT NULL CHECK(day IN ('Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday')), start_minute INTEGER NOT NULL CHECK(start_minute BETWEEN 0 AND 1439), end_minute INTEGER NOT NULL CHECK(end_minute BETWEEN 0 AND 1439), status TEXT NOT NULL CHECK(status IN ('تأییدشده','تأیید آزمایشی','نامشخص')), CHECK(start_minute<end_minute), PRIMARY KEY(term,instructor,day,start_minute,end_minute), FOREIGN KEY(term,instructor) REFERENCES catalog_instructors(term,id)) STRICT",
        "CREATE TABLE planning_demand (term TEXT NOT NULL, course TEXT NOT NULL, requested INTEGER NOT NULL CHECK(requested BETWEEN 0 AND 10000), PRIMARY KEY(term,course), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id)) STRICT",
        "CREATE TABLE planning_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL REFERENCES terms(id), actor TEXT NOT NULL REFERENCES members(id), kind TEXT NOT NULL CHECK(kind IN ('eligibility','availability','demand')), record TEXT NOT NULL CHECK(json_valid(record)), before_value TEXT NOT NULL CHECK(json_valid(before_value)), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL) STRICT",
        "CREATE INDEX planning_audit_record ON planning_audit(term,kind,record,revision)",
    ] {tx.query(sql).statement().await?;}
    Ok(())
}
