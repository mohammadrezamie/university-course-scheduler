use laravel::db::Transaction;
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_offering_components(space TEXT NOT NULL,term TEXT NOT NULL,offering TEXT NOT NULL,id TEXT NOT NULL UNIQUE,theory100 INTEGER NOT NULL CHECK(theory100 BETWEEN 0 AND 1000000),practical100 INTEGER NOT NULL CHECK(practical100 BETWEEN 0 AND 1000000),evidence_ref TEXT,CHECK(theory100+practical100>0),PRIMARY KEY(space,term,offering,id),FOREIGN KEY(space,term,offering) REFERENCES scoped_offerings(space,term,id)) STRICT",
  "CREATE TABLE scoped_component_participations(space TEXT NOT NULL,term TEXT NOT NULL,offering TEXT NOT NULL,component TEXT NOT NULL,file TEXT NOT NULL,course TEXT NOT NULL,PRIMARY KEY(space,term,offering,component,file,course),FOREIGN KEY(space,term,offering,component) REFERENCES scoped_offering_components(space,term,offering,id),FOREIGN KEY(space,term,offering,file,course) REFERENCES scoped_participations(space,term,offering,file,course)) STRICT",
  "CREATE INDEX scoped_component_participations_by_course ON scoped_component_participations(space,term,file,course,offering)"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
