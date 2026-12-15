use laravel::db::Transaction;

// No implicit credential migration: legacy fixture members cannot authenticate.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    for sql in [
        "CREATE TABLE members (id TEXT PRIMARY KEY NOT NULL, token_digest TEXT UNIQUE NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1))) STRICT",
        "CREATE TABLE auth_accounts (id TEXT PRIMARY KEY NOT NULL REFERENCES members(id), username TEXT UNIQUE NOT NULL, role TEXT NOT NULL CHECK(role IN ('root','member')), salt TEXT NOT NULL, generation INTEGER NOT NULL CHECK(generation BETWEEN 1 AND 9007199254740991)) STRICT",
        "CREATE UNIQUE INDEX auth_one_root ON auth_accounts(role) WHERE role='root'",
        "CREATE TABLE auth_sessions (token_digest TEXT PRIMARY KEY NOT NULL, account_id TEXT NOT NULL REFERENCES auth_accounts(id), generation INTEGER NOT NULL, expires_at INTEGER NOT NULL) STRICT",
        "CREATE INDEX auth_sessions_account ON auth_sessions(account_id)",
        "CREATE TABLE auth_audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES auth_accounts(id), target TEXT NOT NULL REFERENCES auth_accounts(id), operation TEXT NOT NULL CHECK(operation IN ('create','reset','enable','disable')), at INTEGER NOT NULL, before_active INTEGER, after_active INTEGER NOT NULL, before_generation INTEGER, after_generation INTEGER NOT NULL) STRICT",
        "CREATE TABLE auth_throttle (id INTEGER PRIMARY KEY CHECK(id=1), window INTEGER NOT NULL, attempts INTEGER NOT NULL CHECK(attempts BETWEEN 0 AND 21)) STRICT",
        "INSERT INTO auth_throttle VALUES (1,0,0)",
        "CREATE TRIGGER auth_protect_root BEFORE UPDATE OF active ON members WHEN NEW.active<>1 AND EXISTS(SELECT 1 FROM auth_accounts WHERE id=OLD.id AND role='root') BEGIN SELECT RAISE(ABORT,'protected root'); END",
        "CREATE TABLE scope_spaces(id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991)) STRICT",
        "CREATE TABLE scope_terms(id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL UNIQUE,archived INTEGER NOT NULL CHECK(archived IN (0,1)),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991)) STRICT",
        "CREATE TABLE scope_memberships(space TEXT NOT NULL REFERENCES scope_spaces(id),actor TEXT NOT NULL REFERENCES auth_accounts(id),role TEXT NOT NULL CHECK(role IN ('manager','representative')),active INTEGER NOT NULL CHECK(active IN (0,1)),label TEXT NOT NULL,PRIMARY KEY(space,actor)) STRICT",
        "CREATE TABLE scope_files(space TEXT NOT NULL REFERENCES scope_spaces(id),term TEXT NOT NULL REFERENCES scope_terms(id),id TEXT NOT NULL UNIQUE,name TEXT NOT NULL,PRIMARY KEY(space,term,id)) STRICT",
        "CREATE TABLE scope_events(id TEXT PRIMARY KEY NOT NULL,space TEXT REFERENCES scope_spaces(id),term TEXT REFERENCES scope_terms(id),revision INTEGER NOT NULL,actor TEXT NOT NULL REFERENCES auth_accounts(id),role TEXT NOT NULL CHECK(role IN ('root','manager','representative')),operation TEXT NOT NULL,entity TEXT NOT NULL,before_value TEXT NOT NULL CHECK(json_valid(before_value)),after_value TEXT NOT NULL CHECK(json_valid(after_value)),changed_fields TEXT NOT NULL CHECK(json_valid(changed_fields)),at TEXT NOT NULL) STRICT",
        "CREATE UNIQUE INDEX scope_events_local_revision ON scope_events(space,revision) WHERE space IS NOT NULL",
        "CREATE INDEX scope_events_global ON scope_events(term,revision) WHERE space IS NULL",
        "CREATE TRIGGER scope_events_no_update BEFORE UPDATE ON scope_events BEGIN SELECT RAISE(ABORT,'append-only'); END",
        "CREATE TRIGGER scope_events_no_delete BEFORE DELETE ON scope_events BEGIN SELECT RAISE(ABORT,'append-only'); END",
    ] {
        tx.query(sql).statement().await?;
    }
    Ok(())
}
