use laravel::db::Transaction;
// Explicit requested groups per file-local academic identity. Missing is not zero.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_course_demand(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,course TEXT NOT NULL,requested INTEGER CHECK(requested BETWEEN 0 AND 1000000),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),PRIMARY KEY(space,term,file,course),FOREIGN KEY(space,term,file,course) REFERENCES scoped_courses(space,term,file,id)) STRICT",
  "CREATE INDEX scoped_sessions_by_offering ON scoped_draft_sessions(space,term,offering)"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
