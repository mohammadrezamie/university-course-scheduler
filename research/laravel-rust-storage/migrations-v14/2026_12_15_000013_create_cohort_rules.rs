use laravel::db::Transaction;
// Explicit cohort rules. No inference from course title, term number or entry label.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
    for sql in [
        "CREATE UNIQUE INDEX academic_program_term_identity ON academic_programs(term,id)",
        "CREATE TABLE academic_cohorts (term TEXT NOT NULL, id TEXT NOT NULL, program TEXT NOT NULL, label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 250), PRIMARY KEY(term,id), FOREIGN KEY(term,program) REFERENCES academic_programs(term,id)) STRICT",
        "CREATE TABLE course_cohort_rules (term TEXT NOT NULL, course TEXT NOT NULL, cohort TEXT NOT NULL, policy TEXT NOT NULL CHECK(policy IN ('hard','soft','none','pending')), PRIMARY KEY(term,course,cohort), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id), FOREIGN KEY(term,cohort) REFERENCES academic_cohorts(term,id)) STRICT",
        "CREATE INDEX cohort_course_lookup ON course_cohort_rules(term,cohort,course)",
        "CREATE TABLE cohort_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL REFERENCES terms(id), actor TEXT NOT NULL REFERENCES members(id), kind TEXT NOT NULL CHECK(kind IN ('cohort','rule')), record TEXT NOT NULL CHECK(json_valid(record)), before_value TEXT NOT NULL CHECK(json_valid(before_value)), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL) STRICT",
        "CREATE INDEX cohort_audit_history ON cohort_audit(term,kind,record,revision)",
    ]{tx.query(sql).statement().await?;}
    Ok(())
}
