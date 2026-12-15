use laravel::db::Transaction;
// Explicit department responsibility and reported external coordination, never another tenant's data.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_offering_review(space TEXT NOT NULL,term TEXT NOT NULL,offering TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,term,offering),FOREIGN KEY(space,term,offering) REFERENCES scoped_offerings(space,term,id)) STRICT",
  "CREATE TABLE scoped_external_deliveries(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,course TEXT NOT NULL,id TEXT NOT NULL UNIQUE,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),direction TEXT NOT NULL CHECK(direction IN ('inbound','outbound')),body TEXT NOT NULL CHECK(json_valid(body)),offering TEXT,offering_revision INTEGER,CHECK((offering IS NULL AND offering_revision IS NULL) OR (direction='inbound' AND offering IS NOT NULL AND offering_revision BETWEEN 1 AND 9007199254740991)),PRIMARY KEY(space,term,file,id),FOREIGN KEY(space,term,file,course) REFERENCES scoped_courses(space,term,file,id),FOREIGN KEY(space,term,offering) REFERENCES scoped_offerings(space,term,id)) STRICT",
  "CREATE INDEX scoped_external_page ON scoped_external_deliveries(space,term,file,id)"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
