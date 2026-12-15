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
