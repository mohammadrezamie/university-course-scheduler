use laravel::db::Transaction;

// No implicit credential migration: legacy fixture members cannot authenticate.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    for sql in [
        "CREATE TABLE auth_accounts (id TEXT PRIMARY KEY NOT NULL REFERENCES members(id), username TEXT UNIQUE NOT NULL, role TEXT NOT NULL CHECK(role IN ('root','member')), salt TEXT NOT NULL, generation INTEGER NOT NULL CHECK(generation BETWEEN 1 AND 9007199254740991)) STRICT",
        "CREATE UNIQUE INDEX auth_one_root ON auth_accounts(role) WHERE role='root'",
        "CREATE TABLE auth_sessions (token_digest TEXT PRIMARY KEY NOT NULL, account_id TEXT NOT NULL REFERENCES auth_accounts(id), generation INTEGER NOT NULL, expires_at INTEGER NOT NULL) STRICT",
        "CREATE INDEX auth_sessions_account ON auth_sessions(account_id)",
        "CREATE TABLE auth_audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES auth_accounts(id), target TEXT NOT NULL REFERENCES auth_accounts(id), operation TEXT NOT NULL CHECK(operation IN ('create','reset','enable','disable')), at INTEGER NOT NULL, before_active INTEGER, after_active INTEGER NOT NULL, before_generation INTEGER, after_generation INTEGER NOT NULL) STRICT",
        "CREATE TABLE auth_throttle (id INTEGER PRIMARY KEY CHECK(id=1), window INTEGER NOT NULL, attempts INTEGER NOT NULL CHECK(attempts BETWEEN 0 AND 21)) STRICT",
        "INSERT INTO auth_throttle VALUES (1,0,0)",
        "CREATE TRIGGER auth_protect_root BEFORE UPDATE OF active ON members WHEN NEW.active<>1 AND EXISTS(SELECT 1 FROM auth_accounts WHERE id=OLD.id AND role='root') BEGIN SELECT RAISE(ABORT,'protected root'); END",
    ] {
        tx.query(sql).statement().await?;
    }
    Ok(())
}
