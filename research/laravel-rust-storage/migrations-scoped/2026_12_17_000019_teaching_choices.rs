use laravel::db::Transaction;
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 tx.query("CREATE TABLE scoped_teaching_choices(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,instructor_file TEXT NOT NULL,instructor TEXT NOT NULL,limits TEXT NOT NULL CHECK(json_valid(limits) AND json_type(limits)='object'),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),PRIMARY KEY(space,term,context,instructor_file,instructor),FOREIGN KEY(space,term,context,instructor_file) REFERENCES scoped_context_files(space,term,context,file),FOREIGN KEY(space,term,instructor_file,instructor) REFERENCES scoped_instructors(space,term,file,id)) STRICT").statement().await?;
 Ok(())
}
