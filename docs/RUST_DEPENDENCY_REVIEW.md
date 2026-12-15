# Rust candidate dependency review

Status: pending first execution. The only Rust application package is the isolated test-only Laravel Rust 0.3.0 candidate, not a deployed backend. The committed lock has 356 packages and SHA-256 379e77b431e8a488313280edd788ff505e53a2bcf1c4adc4762d266bff8922cc. Lock integrity and HTTP conformance passed; security and license acceptance are independent gates.

## Reproducible checks
- [cargo-audit 0.23.0 official crate](https://docs.rs/crate/cargo-audit/0.23.0) is pinned as an isolated QA tool, installed with its own lock. Use fresh [RustSec advisory database](https://github.com/RustSec/advisory-db), check exact candidate Cargo.lock with `cargo audit --file ... --deny warnings --json`; preserve failure output. No ignores, stale DB or automatic fix. Record scanner version, DB revision where available, lock digest, exact tested head and findings.
- Inventory license expressions with `cargo metadata --locked --format-version 1` and extract only name/version/license/source, not local paths or environment. Inventory is not legal approval; review actual upstream license texts, dual-license choices, distribution notices, missing/unknown licenses and feature/platform reachability. No paid scanner.
- Workflow runs in public isolated QA for scoped changes and manual dispatch, not Tekin/private CI or a live server. Audit results can expire as advisories evolve; rerun before runtime integration/release. Fail closed for any findings or missing scan. A beta qualification failure does not alter current Node application. Do not waive advisories to accelerate release.

## Acceptance
Current check is not yet executed. Manual license review, confirmed remediation or independently reviewed risk disposition, authenticated full product parity, recovery and same-host resource results remain required before candidate adoption. No live action, new runtime dependencies, customer data or deployment.
