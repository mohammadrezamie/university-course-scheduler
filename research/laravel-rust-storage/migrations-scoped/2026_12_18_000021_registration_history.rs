use laravel::db::Transaction;
// Internal reviewed checkpoints, not external publication. Preserve exact audience bodies.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
 "CREATE TABLE scoped_registration_plans(space TEXT NOT NULL REFERENCES scope_spaces(id),term TEXT NOT NULL REFERENCES scope_terms(id),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),rounds TEXT NOT NULL CHECK(json_valid(rounds) AND json_type(rounds)='array' AND json_array_length(rounds) BETWEEN 1 AND 1000),PRIMARY KEY(space,term)) STRICT",
 "CREATE TABLE scoped_registration_editions(space TEXT NOT NULL,term TEXT NOT NULL,seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 9007199254740991),round_id TEXT NOT NULL,round_index INTEGER NOT NULL CHECK(round_index BETWEEN 0 AND 999),edition INTEGER NOT NULL CHECK(edition>=1),actor TEXT NOT NULL REFERENCES auth_accounts(id),source_revision INTEGER NOT NULL,term_revision INTEGER NOT NULL,plan_revision INTEGER NOT NULL,manifest TEXT NOT NULL CHECK(json_valid(manifest)),manifest_digest TEXT NOT NULL CHECK(length(manifest_digest)=64),created_at TEXT NOT NULL,PRIMARY KEY(space,term,seq),UNIQUE(space,term,round_id,edition),FOREIGN KEY(space,term) REFERENCES scoped_registration_plans(space,term)) STRICT",
 "CREATE TABLE scoped_registration_snapshots(space TEXT NOT NULL,term TEXT NOT NULL,seq INTEGER NOT NULL,file TEXT NOT NULL,audience TEXT NOT NULL CHECK(audience IN ('education','student')),body TEXT NOT NULL CHECK(json_valid(body) AND length(CAST(body AS BLOB))<=4194304),body_digest TEXT NOT NULL CHECK(length(body_digest)=64),PRIMARY KEY(space,term,seq,file,audience),FOREIGN KEY(space,term,seq) REFERENCES scoped_registration_editions(space,term,seq),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT",
 "CREATE TRIGGER scoped_registration_editions_no_update BEFORE UPDATE ON scoped_registration_editions BEGIN SELECT RAISE(ABORT,'immutable edition'); END",
 "CREATE TRIGGER scoped_registration_editions_no_delete BEFORE DELETE ON scoped_registration_editions BEGIN SELECT RAISE(ABORT,'immutable edition'); END",
 "CREATE TRIGGER scoped_registration_snapshots_no_update BEFORE UPDATE ON scoped_registration_snapshots BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END",
 "CREATE TRIGGER scoped_registration_snapshots_no_delete BEFORE DELETE ON scoped_registration_snapshots BEGIN SELECT RAISE(ABORT,'immutable snapshot'); END"
 ]{tx.query(sql).statement().await?;}
 Ok(())
}
