# Laravel Rust qualification (test-only)

Primary framework candidate, not a server. No database or listener. Run from repository root on an isolated development machine, never the live shared host:

```sh
node scripts/compiled-time-conformance.cjs --json > research/laravel-rust/time-cases.generated.json
cargo +1.100.1 generate-lockfile --manifest-path research/laravel-rust/Cargo.toml
cargo +1.100.1 test --locked --manifest-path research/laravel-rust/Cargo.toml
```

The generated corpus is derived from the actual JS oracle, not manually invented expected results. Scope is two time predicates, not auth or full planning. Initial lock resolution must be reviewed and committed before deployment or runtime integration; no paid tools. See docs/SHARED_STACK_DECISION.md. 
