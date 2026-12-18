use laravel::db::Transaction;
// Explicit official identity; existing labels and IDs are never reinterpreted.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_term_semesters(term TEXT PRIMARY KEY NOT NULL REFERENCES scope_terms(id),code TEXT NOT NULL UNIQUE,academic_year INTEGER NOT NULL CHECK(academic_year BETWEEN 1001 AND 1999),season INTEGER NOT NULL CHECK(season BETWEEN 1 AND 3),assigned_revision INTEGER NOT NULL CHECK(assigned_revision BETWEEN 1 AND 9007199254740991),CHECK(code=printf('%03d%d',academic_year-1000,season))) STRICT",
  "CREATE TRIGGER scoped_term_semesters_no_update BEFORE UPDATE ON scoped_term_semesters BEGIN SELECT RAISE(ABORT,'immutable official term identity'); END",
  "CREATE TRIGGER scoped_term_semesters_no_delete BEFORE DELETE ON scoped_term_semesters BEGIN SELECT RAISE(ABORT,'immutable official term identity'); END"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
