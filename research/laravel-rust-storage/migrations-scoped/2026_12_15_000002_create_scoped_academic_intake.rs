use laravel::db::Transaction;
// Isolated file-owned academic identities; no automatic equivalence or cross-file identity inference.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_courses(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,id TEXT NOT NULL UNIQUE,code TEXT NOT NULL,name TEXT NOT NULL,theory100 INTEGER NOT NULL CHECK(theory100 BETWEEN 0 AND 1000000),practical100 INTEGER NOT NULL CHECK(practical100 BETWEEN 0 AND 1000000),CHECK(theory100+practical100>0),PRIMARY KEY(space,term,file,id),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE TABLE scoped_instructors(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,id TEXT NOT NULL UNIQUE,name TEXT NOT NULL,appointment TEXT NOT NULL CHECK(appointment IN ('faculty','visiting','assistant','unknown')),department TEXT NOT NULL,external INTEGER NOT NULL CHECK(external IN (0,1)),max100 INTEGER CHECK(max100 BETWEEN 0 AND 1000000),CHECK(external=0 OR length(department)>0),PRIMARY KEY(space,term,file,id),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE TABLE scoped_manual_evaluations(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,instructor TEXT NOT NULL,course TEXT NOT NULL,policy TEXT NOT NULL CHECK(policy='research-manual-100-v1'),scores TEXT NOT NULL CHECK(json_valid(scores)),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),PRIMARY KEY(space,term,file,instructor,course,policy),FOREIGN KEY(space,term,file,instructor) REFERENCES scoped_instructors(space,term,file,id),FOREIGN KEY(space,term,file,course) REFERENCES scoped_courses(space,term,file,id)) STRICT",
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
