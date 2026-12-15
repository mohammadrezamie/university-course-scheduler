# Scoped synthetic executable candidate

This is not a production or real-data runtime. Linux, the reviewed locked Rust toolchain, an existing canonical private parent and a fresh directory are required. No host configuration or deployment authorization.

```sh
cargo +1.100.1 build --locked --manifest-path research/laravel-rust-storage/Cargo.toml
export VAHEDCHI_SYNTHETIC_ONLY=1
export VAHEDCHI_DATA_DIR=/absolute/private-parent/new-synthetic-store
export VAHEDCHI_PORT=18080
bin=research/laravel-rust-storage/target/debug/vahedchi-laravel-storage-research
"$bin" init
"$bin" migrate --force
"$bin" bootstrap
"$bin" serve
```

The root username is root; read the generated secret privately from the one-time 0600 root-credential file, then remove that file after securing the credential. Never print it in logs or Git. Failed bootstrap or interrupted initial migration is refused at startup; never reset an existing directory automatically. Existing complete exact-schema migrate is a no-op; older/partial or unknown schemas require a separately qualified migration/restore flow. Startup retires all sessions. The executable exposes only scoped routes and a local no-store health check, binds 127.0.0.1 and uses the fictional fixed HTTPS origin example.invalid for the synthetic HTTP client. A real HTTPS browser/reverse proxy, expiring invitations, password scheme and security review are separate #105. Single candidate writer lock is advisory; arbitrary same-owner external SQLite tools must not write while active. No actual operator backup/restore command or production activation (#107/#118/#119). Preserve the Node reference.

CI invokes the same application route graph via both Laravel HTTP tests and the actual process with a private temporary directory. No secret in process output or test logs.

## Stopped synthetic operator commands (#107 candidate)

Do not use these commands on operational data. Keep key and backups in separate existing canonical owner-only directories outside the store. A protected independently stored copy and operator approval remain required for production. The same candidate writer lock excludes other candidate commands; stop all external SQLite tools too. Set `VAHEDCHI_KEY_PATH` to an exclusive 0600 32-byte binary key path and `VAHEDCHI_BACKUP_PATH` to the encrypted file path.

```sh
"$bin" keygen
"$bin" backup
"$bin" verify-backup
"$bin" retention-check /private/backups/one.vch /private/backups/two.vch
# Set VAHEDCHI_DATA_DIR to an absent, private sibling directory before restore.
"$bin" restore
# On a stopped source with a verified exact current backup:
"$bin" root-info
"$bin" root-recover
```

Root identity and generation are privately pinned in `root-identity`; a successful root recovery writes `root-recovery-credential` once with mode 0600, retires all sessions and records audit. Do not use any incomplete credential after a nonzero exit; never log it. Keep the previous authenticated backup. Remove protected transient files only after secure handling and independent verification; stale pin and changed source are denied. A failed restore can leave a private directory without a valid marker; never activate it or silently overwrite it. The retention check authenticates explicitly supplied distinct backups without deleting them; it does not prescribe a production retention policy or prove off-host independence. Restore checks schema and invariants and retires sessions before enabling the marker. 4 MiB raw, 32 MiB envelope bound; exceed limits safely rather than truncating.

## Scoped authentication candidate
A scoped invite response now contains username, invitation and expiry, not a ready-to-use secret. POST /scoped/v1/auth/accept-invitation with JSON username, invitation and independent password using the existing exact fictional HTTPS Origin. A successful response does not itself issue a session; explicitly sign in with the username and password. Do not copy invitation/password to logs or source. Existing root bootstrap and offline root recovery credentials remain generated and upgrade to bcrypt at login. Candidate schema 13 requires an explicit fresh synthetic store; prior schema 12 cannot be opened automatically. Restore retires sessions and cancels all pending invitations. No production proxy/HTTPS, email delivery or independent review in this increment.

Added actual Chromium TLS fixture on the disposable runner using self-signed test certificate and local hostname/port mapping ([Chromium mapping syntax](https://chromium.googlesource.com/chromium/src/+/37e3dbee152a487c88c58e7196d9f3bd22/net/base/host_mapping_rules.h)). Browser login, secure HttpOnly host-only Strict cookie, JS invisibility, cross-site POST without cookie/403, cross-scope 404 and logout are asserted against the real candidate process via a bounded local reverse proxy. Restore smoke also tests cancellation of a pending invitation from a captured snapshot. This is not a trusted production certificate/proxy or independent security review. Exact CI required.
