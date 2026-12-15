use laravel::db::Transaction;
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 for sql in [
  "CREATE TABLE scoped_invitations(account TEXT PRIMARY KEY NOT NULL REFERENCES auth_accounts(id),space TEXT NOT NULL REFERENCES scope_spaces(id),issuer TEXT NOT NULL REFERENCES auth_accounts(id),issuer_generation INTEGER NOT NULL CHECK(issuer_generation>=1),role TEXT NOT NULL CHECK(role IN ('manager','representative')),digest TEXT NOT NULL UNIQUE CHECK(length(digest)=64),issued_at INTEGER NOT NULL,expires_at INTEGER NOT NULL CHECK(expires_at>issued_at),accepted_at INTEGER,cancelled_at INTEGER,CHECK(accepted_at IS NULL OR cancelled_at IS NULL),FOREIGN KEY(space,account) REFERENCES scope_memberships(space,actor)) STRICT",
  "CREATE TRIGGER scoped_invitation_immutable BEFORE UPDATE ON scoped_invitations WHEN NEW.account<>OLD.account OR NEW.space<>OLD.space OR NEW.issuer<>OLD.issuer OR NEW.issuer_generation<>OLD.issuer_generation OR NEW.role<>OLD.role OR NEW.digest<>OLD.digest OR NEW.issued_at<>OLD.issued_at OR NEW.expires_at<>OLD.expires_at OR OLD.accepted_at IS NOT NULL OR OLD.cancelled_at IS NOT NULL OR (NEW.accepted_at IS NULL AND NEW.cancelled_at IS NULL) BEGIN SELECT RAISE(ABORT,'immutable invitation'); END",
  "CREATE TRIGGER scoped_invitation_no_delete BEFORE DELETE ON scoped_invitations BEGIN SELECT RAISE(ABORT,'append-only invitation'); END",
  "CREATE TABLE scoped_auth_limits(bucket INTEGER PRIMARY KEY CHECK(bucket BETWEEN 0 AND 256),window INTEGER NOT NULL,attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 61)) STRICT",
 ]{tx.query(sql).statement().await?;}Ok(())
}
