use laravel::db::Transaction;
// Explicit independent scheduling contexts; draft intervals only, not approved bookings.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_teaching_contexts(space TEXT NOT NULL REFERENCES scope_spaces(id),term TEXT NOT NULL REFERENCES scope_terms(id),id TEXT NOT NULL UNIQUE,name TEXT NOT NULL,PRIMARY KEY(space,term,id)) STRICT",
  "CREATE TABLE scoped_context_files(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,file TEXT NOT NULL,PRIMARY KEY(space,term,context,file),UNIQUE(space,term,file),FOREIGN KEY(space,term,context) REFERENCES scoped_teaching_contexts(space,term,id),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE TABLE scoped_context_rooms(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,id TEXT NOT NULL UNIQUE,name TEXT NOT NULL,capacity INTEGER CHECK(capacity BETWEEN 0 AND 1000000),PRIMARY KEY(space,term,context,id),FOREIGN KEY(space,term,context) REFERENCES scoped_teaching_contexts(space,term,id)) STRICT",
  "CREATE TABLE scoped_draft_sessions(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,id TEXT NOT NULL UNIQUE,offering TEXT NOT NULL,instructor_file TEXT NOT NULL,instructor TEXT NOT NULL,room TEXT NOT NULL,day INTEGER NOT NULL CHECK(day BETWEEN 0 AND 6),start_minute INTEGER NOT NULL CHECK(start_minute BETWEEN 0 AND 1439),end_minute INTEGER NOT NULL CHECK(end_minute BETWEEN 1 AND 1440),CHECK(start_minute<end_minute),PRIMARY KEY(space,term,context,id),FOREIGN KEY(space,term,offering) REFERENCES scoped_offerings(space,term,id),FOREIGN KEY(space,term,context,instructor_file) REFERENCES scoped_context_files(space,term,context,file),FOREIGN KEY(space,term,instructor_file,instructor) REFERENCES scoped_instructors(space,term,file,id),FOREIGN KEY(space,term,context,room) REFERENCES scoped_context_rooms(space,term,context,id)) STRICT",
  "CREATE INDEX scoped_session_teacher_time ON scoped_draft_sessions(space,term,context,instructor,day,start_minute,end_minute)",
  "CREATE INDEX scoped_session_room_time ON scoped_draft_sessions(space,term,context,room,day,start_minute,end_minute)",
  "CREATE INDEX scoped_session_offering_time ON scoped_draft_sessions(space,term,context,offering,day,start_minute,end_minute)"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
