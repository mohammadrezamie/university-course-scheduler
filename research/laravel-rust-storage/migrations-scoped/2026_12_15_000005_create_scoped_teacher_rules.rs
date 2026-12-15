use laravel::db::Transaction;
// Immutable synthetic rules: occupied-minute limit is NOT official credit workload.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_teacher_rules(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,instructor_file TEXT NOT NULL,instructor TEXT NOT NULL,eligible TEXT NOT NULL CHECK(json_valid(eligible)),availability TEXT NOT NULL CHECK(json_valid(availability)),max_occupied_minutes INTEGER CHECK(max_occupied_minutes BETWEEN 0 AND 10080),PRIMARY KEY(space,term,context,instructor),FOREIGN KEY(space,term,context,instructor_file) REFERENCES scoped_context_files(space,term,context,file),FOREIGN KEY(space,term,instructor_file,instructor) REFERENCES scoped_instructors(space,term,file,id)) STRICT",
  "ALTER TABLE scoped_draft_sessions ADD COLUMN rules_checked INTEGER NOT NULL DEFAULT 0 CHECK(rules_checked IN (0,1))",
  "ALTER TABLE scoped_draft_sessions ADD COLUMN occupied_limit_known INTEGER NOT NULL DEFAULT 0 CHECK(occupied_limit_known IN (0,1))"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
