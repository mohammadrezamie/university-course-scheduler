use laravel::db::Transaction;
// File-owned optional academic labels and explicit non-equivalence aliases.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_catalog_versions(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('course','instructor')),entity TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 2 AND 9007199254740991),PRIMARY KEY(space,term,file,kind,entity),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE TABLE scoped_course_aliases(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,id TEXT NOT NULL UNIQUE,course TEXT NOT NULL,alias TEXT NOT NULL,curriculum TEXT NOT NULL,entry_from INTEGER,entry_through INTEGER,active INTEGER NOT NULL CHECK(active IN (0,1)),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),CHECK(entry_from IS NULL OR entry_through IS NULL OR entry_from<=entry_through),PRIMARY KEY(space,term,file,id),FOREIGN KEY(space,term,file,course) REFERENCES scoped_courses(space,term,file,id)) STRICT",
  "CREATE INDEX scoped_alias_lookup ON scoped_course_aliases(space,term,file,alias,curriculum,active)",
  "CREATE TABLE scoped_file_programs(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,id TEXT NOT NULL UNIQUE,major TEXT NOT NULL,degree TEXT NOT NULL,track TEXT NOT NULL,cohort TEXT NOT NULL,active INTEGER NOT NULL CHECK(active IN (0,1)),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),PRIMARY KEY(space,term,file,id),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE TABLE scoped_catalog_lineage(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('course','instructor','alias')),entity TEXT NOT NULL,source_term TEXT NOT NULL,source_file TEXT NOT NULL,source_entity TEXT NOT NULL,source_revision INTEGER NOT NULL CHECK(source_revision>=1),PRIMARY KEY(space,term,file,kind,entity),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id),FOREIGN KEY(space,source_term,source_file) REFERENCES scope_files(space,term,id)) STRICT",
  "CREATE TRIGGER scoped_catalog_lineage_no_update BEFORE UPDATE ON scoped_catalog_lineage BEGIN SELECT RAISE(ABORT,'immutable catalog lineage'); END",
  "CREATE TRIGGER scoped_catalog_lineage_no_delete BEFORE DELETE ON scoped_catalog_lineage BEGIN SELECT RAISE(ABORT,'immutable catalog lineage'); END"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
