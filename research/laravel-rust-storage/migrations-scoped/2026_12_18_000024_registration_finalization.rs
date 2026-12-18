use laravel::db::Transaction;
// Finalization is an append-only attestation of an exact existing checkpoint.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
 "CREATE TABLE scoped_registration_finalizations(space TEXT NOT NULL,term TEXT NOT NULL,seq INTEGER NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),actor TEXT NOT NULL REFERENCES auth_accounts(id),manifest_digest TEXT NOT NULL CHECK(length(manifest_digest)=64),review TEXT NOT NULL CHECK(json_valid(review)),review_digest TEXT NOT NULL CHECK(length(review_digest)=64),created_at TEXT NOT NULL,PRIMARY KEY(space,term,seq),FOREIGN KEY(space,term,seq) REFERENCES scoped_registration_editions(space,term,seq)) STRICT",
 "CREATE TRIGGER scoped_registration_finalizations_no_update BEFORE UPDATE ON scoped_registration_finalizations BEGIN SELECT RAISE(ABORT,'immutable finalization'); END",
 "CREATE TRIGGER scoped_registration_finalizations_no_delete BEFORE DELETE ON scoped_registration_finalizations BEGIN SELECT RAISE(ABORT,'immutable finalization'); END"
 ]{tx.query(sql).statement().await?;}Ok(())
}
