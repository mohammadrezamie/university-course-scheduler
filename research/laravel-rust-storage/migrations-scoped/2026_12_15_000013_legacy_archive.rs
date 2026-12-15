use laravel::db::Transaction;
// Historical import is isolated from current audit and authentication authority.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_legacy_manifest(id INTEGER PRIMARY KEY CHECK(id=1),record_count INTEGER NOT NULL CHECK(record_count BETWEEN 1 AND 250000),source_checksum TEXT NOT NULL,source_revision INTEGER NOT NULL CHECK(source_revision>=0)) STRICT",
  "CREATE TABLE scoped_legacy_records(ordinal INTEGER PRIMARY KEY CHECK(ordinal>=0),local_ordinal INTEGER NOT NULL CHECK(local_ordinal>=0),record_key TEXT NOT NULL UNIQUE CHECK(json_valid(record_key)),space TEXT,term TEXT,file TEXT,body TEXT NOT NULL CHECK(json_valid(body)),CHECK((space IS NULL AND term IS NULL AND file IS NULL) OR (space IS NOT NULL AND term IS NOT NULL AND file IS NOT NULL)),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE UNIQUE INDEX scoped_legacy_file_page ON scoped_legacy_records(space,term,file,local_ordinal) WHERE space IS NOT NULL",
  "CREATE UNIQUE INDEX scoped_legacy_global_page ON scoped_legacy_records(local_ordinal) WHERE space IS NULL",
  "CREATE TRIGGER scoped_legacy_record_no_update BEFORE UPDATE ON scoped_legacy_records BEGIN SELECT RAISE(ABORT,'immutable legacy history'); END",
  "CREATE TRIGGER scoped_legacy_record_no_delete BEFORE DELETE ON scoped_legacy_records BEGIN SELECT RAISE(ABORT,'immutable legacy history'); END",
  "CREATE TRIGGER scoped_legacy_record_sealed BEFORE INSERT ON scoped_legacy_records WHEN EXISTS(SELECT 1 FROM scoped_legacy_manifest) BEGIN SELECT RAISE(ABORT,'sealed legacy history'); END",
  "CREATE TRIGGER scoped_legacy_manifest_no_update BEFORE UPDATE ON scoped_legacy_manifest BEGIN SELECT RAISE(ABORT,'immutable legacy manifest'); END",
  "CREATE TRIGGER scoped_legacy_manifest_no_delete BEFORE DELETE ON scoped_legacy_manifest BEGIN SELECT RAISE(ABORT,'immutable legacy manifest'); END"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
