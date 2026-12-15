use laravel::db::Transaction;
// Versioned synthetic policy, immutable revisioned session timing evidence; never a publication permission.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_teaching_policies(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,term,context,revision),FOREIGN KEY(space,term,context) REFERENCES scoped_teaching_contexts(space,term,id)) STRICT",
  "CREATE TABLE scoped_session_policy(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,session TEXT NOT NULL,evidence_revision INTEGER NOT NULL CHECK(evidence_revision BETWEEN 1 AND 9007199254740991),policy_revision INTEGER NOT NULL,theory100 INTEGER NOT NULL CHECK(theory100>=0),practical100 INTEGER NOT NULL CHECK(practical100>=0),body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(space,term,context,session,evidence_revision),FOREIGN KEY(space,term,context,session) REFERENCES scoped_draft_sessions(space,term,context,id),FOREIGN KEY(space,term,context,policy_revision) REFERENCES scoped_teaching_policies(space,term,context,revision)) STRICT",
  "CREATE TRIGGER scoped_policy_no_update BEFORE UPDATE ON scoped_teaching_policies BEGIN SELECT RAISE(ABORT,'immutable policy'); END",
  "CREATE TRIGGER scoped_policy_no_delete BEFORE DELETE ON scoped_teaching_policies BEGIN SELECT RAISE(ABORT,'immutable policy'); END",
  "CREATE TRIGGER scoped_session_policy_no_update BEFORE UPDATE ON scoped_session_policy BEGIN SELECT RAISE(ABORT,'immutable session policy evidence'); END",
  "CREATE TRIGGER scoped_session_policy_no_delete BEFORE DELETE ON scoped_session_policy BEGIN SELECT RAISE(ABORT,'immutable session policy evidence'); END"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
