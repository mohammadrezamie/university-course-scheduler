use laravel::db::Transaction;
// Preserve historical unbound sessions; enforce exact same-offering links.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE UNIQUE INDEX scoped_session_offering_identity ON scoped_draft_sessions(space,term,context,id,offering)",
  "CREATE TABLE scoped_session_components(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,session TEXT NOT NULL,offering TEXT NOT NULL,component TEXT NOT NULL,PRIMARY KEY(space,term,context,session),FOREIGN KEY(space,term,context,session,offering) REFERENCES scoped_draft_sessions(space,term,context,id,offering),FOREIGN KEY(space,term,offering,component) REFERENCES scoped_offering_components(space,term,offering,id)) STRICT",
  "CREATE INDEX scoped_sessions_by_component ON scoped_session_components(space,term,offering,component)",
  "CREATE TRIGGER scoped_session_component_no_update BEFORE UPDATE ON scoped_session_components BEGIN SELECT RAISE(ABORT,'immutable component binding'); END",
  "CREATE TRIGGER scoped_session_component_no_delete BEFORE DELETE ON scoped_session_components BEGIN SELECT RAISE(ABORT,'immutable component binding'); END"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
