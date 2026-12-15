use laravel::db::Transaction;
// Draft physical offering, with explicit scoped participation. No resource booking yet.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_offerings(space TEXT NOT NULL REFERENCES scope_spaces(id),term TEXT NOT NULL REFERENCES scope_terms(id),id TEXT NOT NULL UNIQUE,capacity INTEGER CHECK(capacity BETWEEN 0 AND 1000000),PRIMARY KEY(space,term,id)) STRICT",
  "CREATE TABLE scoped_participations(space TEXT NOT NULL,term TEXT NOT NULL,offering TEXT NOT NULL,file TEXT NOT NULL,course TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('main','equivalent')),seats INTEGER CHECK(seats BETWEEN 0 AND 1000000),coverage TEXT NOT NULL CHECK(coverage IN ('pending','common','additional-required')),approval_ref TEXT,approver TEXT,program_label TEXT NOT NULL,cohort_label TEXT NOT NULL,CHECK((coverage='pending' AND approval_ref IS NULL AND approver IS NULL) OR (coverage<>'pending' AND approval_ref IS NOT NULL AND approver IS NOT NULL)),PRIMARY KEY(space,term,offering,file,course),FOREIGN KEY(space,term,offering) REFERENCES scoped_offerings(space,term,id),FOREIGN KEY(space,term,file,course) REFERENCES scoped_courses(space,term,file,id)) STRICT",
  "CREATE UNIQUE INDEX one_main_participation ON scoped_participations(space,term,offering) WHERE kind='main'",
  "CREATE INDEX scoped_participations_by_file ON scoped_participations(space,term,file,course)",
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
