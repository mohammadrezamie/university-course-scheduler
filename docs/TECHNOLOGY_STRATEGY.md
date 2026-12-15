# Evidence-led technology modernization — 2026-12-15

Owner directs a modern, fast, strong, free v1 first, with compatible technology evolution for full Vahedchi. This record selects candidates, not a production deployment or an assertion of measured superiority.

## Source inventory (declared, not installed)

| Project | Source baseline | Relevant lessons |
| --- | --- | --- |
| Scheduler | Node 22, dependency-free native JS/CSS/HTML, SQLite snapshot, Node regressions and Playwright | Keep portable scheduler and transactional/audited storage; improve measured bottlenecks. |
| [DarsChin main](https://github.com/mohammadrezamie/DarsChin/blob/13280a3a8305c80749040b989dd471308da30f72/package.json) and [active #506](https://github.com/mohammadrezamie/DarsChin/blob/6f0154d812e3b6154b366e5783fb25a9f186dd7e/package.json) | React 19, TypeScript ~5.8, Vite ^6.2.3, Tailwind 4, Express 4, Vitest 5, Bun QA; local JSON architecture | Feature boundaries, typed contracts, validated adapters, no shared DB assumption. |
| Tekin | PHP ^8.3, Laravel ^13.8, Filament 4, Vite ^8.1.6, Tailwind 4; modernization roadmap and dependency/performance skills | Measure resource limits, staged compatible updates, native/browser QA, no indiscriminate dependency installs or shared-host mutation. |

Reference review is read-only and targeted; no private host configuration or code copied. See REFERENCE_REUSE.md.

## Technology decisions

- **Runtime:** Node 26.15.0 LTS candidate and patched 22.24.0 compatibility lane, both security releases dated 2026-12-09. Exact CI pins, .node-version for candidate; preflight accepts patched 22/26 series only (later patch requires fresh evidence before activation). No unsupported/alpha runtime. Do not change global Node on shared host. Node 24 is not a tested lane here, although upstream LTS.
- **Domain/data:** keep existing portable deterministic rule engine, stable identifiers and transactional SQLite. The built-in node:sqlite API is release-candidate maturity in upstream docs; test real recovery before production. Preserve FULL synchronous durability; do not casually enable WAL, change journal semantics or switch DB. If measured contention and size justify it, evaluate indexed relational SQLite and then PostgreSQL; no destructive migration or paid hosted DB.
- **Typed contracts:** incremental TypeScript 7.0 compatibility experiment for shared DTOs and domain/API boundaries (JSDoc/typed adapters first, native compiler compatibility and declaration/build checks). Do not break Apps Script, offline demo or Node runtime. No wholesale rewrite or unpinned compiler.
- **Build/UI:** Vite 8.4.2/Rolldown is the candidate for measured split assets and development/build speed, not an installed dependency. Preserve native lightweight UI initially, self-hosted Estedad and all six marks. Compare actual payload/interaction and maintain offline/App Script artifacts. React 19.3 and Tailwind 4 are appropriate successor upgrade candidates given its existing UI; a framework migration in v1 requires evidence of benefit and module parity.
- **Compute:** profile planner and reports with real synthetic fixture sizes. Candidate worker_threads for CPU-bound pure calculation only if event loop blocking measured; bounded concurrency/cancellation, authoritative validation, no additional daemon. Do not introduce Rust/Wasm, Redis, Kubernetes, GPU UI, hosted AI or microservices by default.
- **Security and operations:** exact pinned dependencies/lockfiles when introduced, upstream advisories, minimal packages, local synthetic QA, Nginx/TLS/systemd isolated service after approval, protected account/domain recovery. No real data, shared server modification, DNS, paid provider or external CDN/identity. Free software is not a guarantee of zero infrastructure cost; existing authorized capacity is a release condition.

## Evidence sequence

1. First increment: candidate and compatibility runtime CI, existing regression/build consistency on both, Chromium on candidate, informational baseline; no measured latency claim until runs inspected. Public scheduler CI only; do not consume Tekin/private runner quota.
2. Repeatable small/medium/stress profiles and 1/3/5 synthetic users; measure p50/p95 bootstrap, reads, durable writes, planner, exports, delivered bytes, CPU/RSS and browser LCP/INP/CLS. Compare same fixture and hardware; no hard CI timing gate without noise analysis. See PERFORMANCE.md. Proposed browser targets LCP <=2.5s, INP <=200ms, CLS <=0.1 at p75; verify on intended devices/network.
3. Isolated typed contract/build pilot and measurable frontend improvement; preserve Persian keyboard/RTL, six logos, same scheduling/export behavior and all old backups. Reuse shared contracts in DarsChin via a reviewed mapping, not direct credential/database migration.
4. Production only after isolated host capacity/security, DNS/TLS/Iran access, paired backup/restore, real-data policy, owner approval and exact release acceptance. No automatic upgrades. Rollback must preserve post-upgrade writes and refuse incompatible envelope/schema; retain previous release and independent verified backup.

## Official upstream verification (2026-12-15)

- [Node releases](https://nodejs.org/en/blog/release), [LTS policy](https://nodejs.org/en/about/previous-releases), [December security release](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases), [SQLite API maturity](https://nodejs.org/api/sqlite.html).
- [Vite support](https://vite.dev/releases), [Vite current version](https://vite.dev/), [Rolldown](https://vite.dev/blog/announcing-vite8).
- [TypeScript downloads](https://www.typescriptlang.org/download/), [React 19.3](https://react.dev/blog/2026/09/09/react-19-3), [SQLite WAL caveats](https://sqlite.org/wal.html), [Web Vitals](https://web.dev/articles/vitals).

## Compiled backend follow-up
PR #28 exact-head CI passed on Node 22.24.0 and 26.15.0 (regressions, both builds, generated consistency, baseline; Chromium on 26) in [run 49427637181](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49427637181); merged at 2e42318055ce294aa93636d3a0dbcc4512bb35ea. See [compiled backend ADR](COMPILED_BACKEND_ADR.md) for official Laravel Rust/Go beta review, stable alternatives, shared module boundaries and native conformance spike. Node 26 remains the verified baseline, not a measured universal performance winner. Do not bind the products' architecture to a beta framework or migrate until full parity and resource evidence.

## Superseding framework selection
Owner permits beta Laravel after qualification. See [shared stack decision](SHARED_STACK_DECISION.md); Laravel Rust 0.3.0 is now primary engineering candidate, with Go and tested Node baseline retained. No production authorization or universal speed claim.
