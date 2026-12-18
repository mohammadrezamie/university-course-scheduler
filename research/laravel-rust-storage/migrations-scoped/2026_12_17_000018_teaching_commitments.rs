use laravel::db::Transaction;
// Additive: old eligibility and availability remain nonbinding. Zero count is
// an explicit released commitment, not an instruction to assign zero groups.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 tx.query("CREATE TABLE scoped_teaching_commitments(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,instructor_file TEXT NOT NULL,instructor TEXT NOT NULL,course_file TEXT NOT NULL,course TEXT NOT NULL,group_count INTEGER NOT NULL CHECK(group_count BETWEEN 0 AND 100),fixed_slots TEXT NOT NULL CHECK(json_valid(fixed_slots) AND json_type(fixed_slots)='array'),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),PRIMARY KEY(space,term,context,instructor_file,instructor,course_file,course),FOREIGN KEY(space,term,context,instructor_file) REFERENCES scoped_context_files(space,term,context,file),FOREIGN KEY(space,term,context,course_file) REFERENCES scoped_context_files(space,term,context,file),FOREIGN KEY(space,term,instructor_file,instructor) REFERENCES scoped_instructors(space,term,file,id),FOREIGN KEY(space,term,course_file,course) REFERENCES scoped_courses(space,term,file,id),CHECK(group_count>0 OR json_array_length(fixed_slots)=0)) STRICT").statement().await?;
 Ok(())
}
