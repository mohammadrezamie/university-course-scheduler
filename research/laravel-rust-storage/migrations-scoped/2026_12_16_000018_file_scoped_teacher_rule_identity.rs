use laravel::db::Transaction;

pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_teacher_rules_v18(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,instructor_file TEXT NOT NULL,instructor TEXT NOT NULL,eligible TEXT NOT NULL CHECK(json_valid(eligible)),availability TEXT NOT NULL CHECK(json_valid(availability)),max_occupied_minutes INTEGER CHECK(max_occupied_minutes BETWEEN 0 AND 10080),PRIMARY KEY(space,term,context,instructor_file,instructor),FOREIGN KEY(space,term,context,instructor_file) REFERENCES scoped_context_files(space,term,context,file),FOREIGN KEY(space,term,instructor_file,instructor) REFERENCES scoped_instructors(space,term,file,id)) STRICT",
  "INSERT INTO scoped_teacher_rules_v18(space,term,context,instructor_file,instructor,eligible,availability,max_occupied_minutes) SELECT space,term,context,instructor_file,instructor,eligible,availability,max_occupied_minutes FROM scoped_teacher_rules",
  "DROP TABLE scoped_teacher_rules",
  "ALTER TABLE scoped_teacher_rules_v18 RENAME TO scoped_teacher_rules"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
