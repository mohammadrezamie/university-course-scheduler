---
name: vahedchi-rust-dependency-governance
description: Review exact Rust/Cargo and frontend dependencies, beta compatibility and supply chain.
---

# vahedchi-rust-dependency-governance

Read AGENTS.md, current decisions, relevant requirements, exact code and tests. This is original Vahedchi adaptation of owner-authorized Tekin guidance, not a transfer of operational authority or PHP-specific runtime instructions.

Inventory Cargo.toml, Cargo.lock, features, direct/transitive/test dependencies and toolchain. Consult exact installed Laravel Rust docs; do not infer PHP API. Check RustSec advisories (cargo audit), license policy, upstream release and breaking changes; pin approved lock and test --locked. Review cargo-deny or equivalent in isolated QA, not as a claim of installed tooling. No blind major update, uncontrolled installer, paid provider or build on live host. Record resolution hash, audit date, findings, exceptions, exact test head and rollback. Beta allowed by owner only with evidence; no blanket production permission.

## Provenance
- [tna-safe-dependencies-update](https://github.com/mohammadrezamie/tnacompany/blob/19f015a5cf11cb53e093cb896acf205bd5710d8d/.agents/skills/tna-safe-dependencies-update/SKILL.md)
- [tna-static-security-audit](https://github.com/mohammadrezamie/tnacompany/blob/19f015a5cf11cb53e093cb896acf205bd5710d8d/.agents/skills/tna-static-security-audit/SKILL.md)

No remote installer, private configuration, credentials or new paid dependency. Follow repository-specific gates and document unresolved limitations.
