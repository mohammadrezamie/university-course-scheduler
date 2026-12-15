use laravel::db::Transaction;
// Administrative draft metadata only; capacity remains owned by physical participation.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_education_headers(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,term,file),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE TABLE scoped_education_pending(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,course TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,term,file,course),FOREIGN KEY(space,term,file,course) REFERENCES scoped_courses(space,term,file,id)) STRICT",
  "CREATE TABLE scoped_education_details(space TEXT NOT NULL,term TEXT NOT NULL,offering TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,term,offering),FOREIGN KEY(space,term,offering) REFERENCES scoped_offerings(space,term,id)) STRICT"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
