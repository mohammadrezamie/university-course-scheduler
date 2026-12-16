# VC-018 validation and release handoff

**Status: implementation candidate — IMPLEMENTED / NOT RUN. No release authorization.** Start from the exact published head linked in #120. Branch `codex/v1-implementation-complete` starts at main `e0f7907fd31c38b8132bf378f9c05a963e9b5941`. Every new row of implementation evidence is **IMPLEMENTED — NOT RUN**. The official delivery count remains 17/25. Use [the mission](CODEX_V1_IMPLEMENTATION.md) for phase boundaries and [release readiness](RELEASE_READINESS.md) for acceptance.

## Source and provenance

- `3806aabc759fe08f111d29e8901220731d421a5e` applies the base-to-candidate patch through staging head `86aeb2d0de0eb694baf151639bf80832bf9568c7`, which includes PR #137 head `071e70b2e1c03ae0df321882358d41067a039298`. It integrates mobile render limits, typed/native browser cost fixtures, exact-head npm/RustSec metadata, and the trusted private archive snapshot verifier with negative case source. It preserves the VC-018 main documents.
- `e30b4862819f47d88493f4d9b50342e2ef135972` applies PR #138 head `3fb7a09227ab877f806497848f14a22d6dbb3a9b` source, workload fixtures, planner notes and closed-PR event race handling. It skips competing historical appendices in shared status files. No patch conflict required changing product behavior. PRs #134/#135 were already integrated in #136.
- `138752ddd159071a17610320a1b3f035f01575c4` adds the isolated synthetic HTTPS host kit and origin boundary. `b043111a8fe6cf92f0d2232d1d0cf0c6fd6e6fd8` adds the education capacity projection and workbook rendering. `e616e91` adds the matching review summary.
- Verified predecessor only: #136 exact `f79d29f6c7f8624b48b494add9274869de32c17d` with run 49685032728, and stacked #137 predecessor `ca7d24191a5b6f87170afd1cd2ee5bfaaea4cd44` with run 49686244125. See [project state](../PROJECT_STATE.md) for the other exact-head evidence. Prior results do not qualify the new branch.
- Reviewed the repository instructions, delivery dashboard/open delivery issue scope and referenced candidate PRs, affected scoped storage/auth/report/UI/planner, pipeline, staging and deployment source, current scoped data, report and architecture guidance. Long historical documentation, all parent/PR discussions, and the full contract and source corpus were not exhaustively reviewed. No DarsChin contract change was necessary for this increment. No changes were made to reference repositories.
- Applied Cloud Runtime, all ten local Vahedchi skills, the eight linked pinned DarsChin skills, and pinned Laravel Rust writing/testing guidance to the applicable work. No framework dependency version, SQLite schema, brand asset, storage identifier or production runtime changed.

## Continuation from `f223da25ff9854cc5d4d40bbd549c15831d3d446`

The reviewed branch continues without a merge or replacement of the original PRs. Main remained at the base above during source work. All paths below starting with `browser/`, `typed-ui/` or Rust `src/scoped/` are relative to `research/laravel-rust-storage/`. The latest code commit is `d33fdea2b5eaf5da4a9612768edb47a64259e9c0`. Qualify the **final branch SHA** recorded in [#120](https://github.com/mohammadrezamie/university-course-scheduler/issues/120) including the handoff commit, not a predecessor. The existing evidence ledger requires actual PR and run identifiers. No invented run or PR was added.

| Commit | Source delta, all IMPLEMENTED — NOT RUN |
| --- | --- |
| `d8db5f8` | `browser/{client.js,index.html,ui.js}` external request intake, corrections and revision-pinned local links, group capacity and provenance, cancellation, segmented policy and cohort revision controls. Exact no-store proxy policy. |
| `4443400` | `scripts/scoped_release.py`, `scripts/scoped_candidate_preflight.py`, `scripts/review-gates.cjs` and `contracts/release-review/v1/decision.schema.json` for optimized archive and protected decisions. |
| `6cd3693` | `src/scoped/teaching.rs`, `src/scoped.rs`, browser controls, `contracts/scoped-session/v1/openapi.json` and policy fixtures for read-only assignment preview and timetable filters. |
| `548bb7c`, `12b5784` | `deploy/scoped/{preflight.cjs,recovery.py}`, sealed stage and private backup transfer. Browser access to paged global or file history and monotonic teaching session cursors. |
| `a8f4672` | `scripts/scoped_notices.py`, review journal, withdrawals, independent role keys and exact locked package reconciliation. |
| `104e5ef`, `772aaa0` | Paged multi-file context and target selection, exact per-file apply deltas, explicit multi-course components and policy slot subsets in the browser client and forms. |
| `e2ee53c`, `d33fdea` | Scoped `tests/planner-http-reference.cjs`, full-term, process and Chromium fixtures, executable SHA-256, HTTP replay, browser performance observations and `tests/scoped-release-reproduction.py` in the repository root. |
| `e0e8011`, `042b2bb` | Root `src/scoped-print-workbook.js`, `src/scoped-export-http.cjs`, browser download and fixture source for continuation rows, student spreadsheet alternative and marked dense daily ZIP. Separate policy feedback and instructor affiliation fields. |
| `7360748`, `cb8e227` | Exact executable platform and pre-review archive verification, isolated nginx and systemd rules, offline backup timer template, private receipts, `npm run test:scoped-contracts` command source. |
| `eda0ff5` | `src/scoped/optimizer.rs`, scoped routes, contract, policy and browser fixtures for manual component choices, exclusion reasons, demand and instructor-file reassignment. |
| `820e9f2` | `typed-ui/src/{contracts.ts,views.tsx}`, native fallback, manager-only assessment status, affiliation groups, active/locked/cancelled counters. |

## Delivery matrix

| Requirement and issue | Implementation | Remaining gates |
| --- | --- | --- |
| A · #105, #2, #66 | Scoped auth, account lifecycle, membership, invitations, explicit global terms, paged planning files, delegation and revocation. `src/scoped/{auth,account_lifecycle}.rs`, scoped `src/accounts.rs`, `src/runtime.rs`, `browser/`. Secure cookie and exact-origin handling, invitation and private history controls. | Independent security review, HTTPS lifecycle, stale and revoked access, throttling, session expiry, restart, root recovery and restore qualification. |
| A · #1, #3, #66, #105 | Catalog corrections and cross-term reuse, stable academic IDs, audit, scoped migration fixtures and read-only legacy archive. Rust `src/runtime/operator.rs`, `src/scoped/{domain,legacy_archive,file_recovery}.rs`, `deploy/scoped/recovery.py`. | Actual legacy mapping, operator custody, independent readback and reconciliation. Unapproved migration and real intake disabled. |
| B · #109, #68 | Scoped policy, offerings, review, components, teaching, `domain/external.rs` and browser forms. Separate attendance and teaching durations, explicit breaks, exact credits, cohorts, eligibility, workload and provenance. Retained K01–K06 weights 30/25/15/15/5/10 and private measured, estimated and unknown scores. | Institution must supply and approve real workload, timing, eligibility, quality thresholds, examples and reviewer mandates. The UI cannot certify its own drafts. |
| C · #111, #109 | Scoped optimizer, lifecycle, session preview and paged options, multi-file apply, lock, edit, cancel, recovery and rollback source. Five editors, 205 files, 18 contexts and two Node comparisons. | Review correctness, fairness and diagnostic completeness on actual runs. Independent contexts intentionally remain separate. The Node HTTP fixture uses preloaded inputs and an ephemeral token. Rust also performs SQLite and persistent session checks. No global optimum or production capacity claim. |
| D · #112, #4 | Scoped report snapshot, audited header, group, session and pending records, education workbook, seat and capacity separation, student PNG/mobile ZIP and spreadsheet alternative. See [report contract](EDUCATION_REPORT.md). | Exact pinned download parity, leading zeros, long text and page breaks in Excel, private reference comparison and physical print. |
| D · #115, #116, #6 | Authenticated Persian RTL native forms and typed views, self-hosted Estedad, product mark and six partner marks. Course, teacher, cohort and day filtering, diagnostics, administration, draft and stale states. | Both renderers, 320/390/768/1440, keyboard and focus, reduced motion, accessibility, actual device and visual review. Preserve #115 historical acceptance separately. |
| E · #116 | Existing dependency workflow inputs plus locked license inventory, reproducible release-profile assembly, independent allowlist, private read-only stage and adverse-input fixtures. | Regenerate, hash, inspect and reproduce actual artifacts, independent dependency, license and security review. |
| E · #118, #7 | [Scoped operator kit](../deploy/scoped/README.md) with inactive vhost, renderer and writer boundaries, first-install resource checks, private backup timer and isolated rollback. | Separate host authorization, clock, mount and key custody, resource measurements, prior service health, CDN, TLS, Iranian network, recovery and retention evidence. |
| F · #117 | [Private decision schema](../contracts/release-review/v1/decision.schema.json) and signed journal with explicit rejection, withdrawal, expiry and scope binding. | Actual protected academic, intake, report, device and operator decisions. No real reviewer keys or authority assumed. |
| F · #119 | [Release-profile procedure](SCOPED_RELEASE_PROFILE.md), technical and external gates plus separate owner signature. Private staging only. | Exact release decision, runtime selection, approved migration and rollback, accepted PR and publication authorization. No production switch or real-data cutover is implied. |

### Boundaries and review status

The implementation follows VC-009 through VC-018. The scoped Laravel Rust service remains the single candidate SQLite writer. Node supplies the independent reference, browser tooling and authorized report rendering. Native forms retain the server's revision and denial semantics. Typed React views receive display data only. Production authority, academic values and actual protected keys cannot be inferred. No additional application dependency or lockfile change was required. The source review did not establish exhaustive equivalence across all historical material. No concrete unresolved implementation defect is recorded from the inspected changes. This is not a completeness or correctness certification.

Applied the ten local skills in `.agents/skills/` for quality, data release, UI/report, shared engineering, secure data, Rust dependency governance, exact QA, resource performance, accessible RTL journeys and academic export QA, the pinned shared guidance previously recorded, Cloud Runtime and Vercel React best practices. No validation instruction in a skill supersedes VC-018.

## Qualification sequence for the next mission

1. Check out the exact pushed head in a disposable runner. Start with `npm run docs:check` and source/lockfile inspection. Rebuild checked-in source-derived outputs with `npm run build:demo` and `npm run build:apps-script`, review the diff, and record regeneration commits separately if needed. No generated bundle was hand-edited. This can change the candidate SHA and requires new exact-head qualification.
2. Run `npm test` on pinned Node 22.24.0 and 26.15.0, and `npm run test:browser` with pinned Playwright 1.66.0/Chromium from the pilot workflow. Run applicable header, quality, faculty, cohort, conflict, theory, term proposal, workspace, migration and parity workflows. Execute standalone scoped browser contracts and the Python archive tests from the browser-contract job in `.github/workflows/laravel-storage-research.yml`.
3. Inside `research/laravel-rust-storage/typed-ui`, run `node check-lock.cjs` and `node check-lock.test.cjs`, then use the committed lock with `npm ci --ignore-scripts --no-audit --fund=false`, `npm run check`, `npm run build`, `node capture-build.cjs`, then build again and compare `typed-build.sha256`. Preserve the exact commit, npm audit JSON and runtime/license inventory. Run scoped `cargo +1.100.1 test --locked --manifest-path research/laravel-rust-storage/Cargo.toml`, then locked build with the same manifest. Follow the workflow environment for actual export rendering and run `tests/process-smoke.cjs` from the repository root with the executable and pinned typed assets as shown below. Cover concurrent invitation/apply, all scope and revision denials, exact backup readback/restart, 205 files and both engine references.
4. Stage and verify the combined archive per `docs/SCOPED_CANDIDATE_REHEARSAL.md`. Generate and publish the exact USTAR gzip SHA-256, executable SHA-256, per-file hashes, typed JS/CSS hashes, both lock hashes and sanitized visual artifact hashes from the actual files. Run both extracted typed/native browser journeys and reject tampered, wrong-commit or unsafe archives. Check exact-head npm and RustSec reports and sanitized full dependency/license inventory, with an independent reviewer.
5. Exercise the authenticated worker and operator flows on synthetic data at 320/390/768/1440, with focus, RTL, reduced motion, accessibility, and typed/native behavior. Record p50/p95/p99, CPU/RSS and concurrency/resource bounds with each measurement boundary. Run the new Arvan template, CDN, trust, and backup/recovery steps only under separate operator approval. Match and privately inspect actual XLSX/PNG/print and acquire each protected acceptance before considering release.

### Exact commands supplement for validation only

Use a fresh disposable runner with the workflow dependencies. From the repository root after frontend generation and locked Rust debug build, run the following. Preserve separate typed and native artifact directories. Check failure exits before continuing.

```sh
set -eu
CRATE=research/laravel-rust-storage
npm run test:scoped-contracts
npm run perf:baseline
npm run perf:editors
npm run perf:planner
VAHEDCHI_TEST_BROWSER_AUTH=1 VAHEDCHI_TEST_EXPORT_BRIDGE=1 VAHEDCHI_TEST_REPORT_RENDER=1 \
  VAHEDCHI_TYPED_UI_DIR="$PWD/$CRATE/typed-ui/dist" VAHEDCHI_REPORT_ARTIFACTS="$PRIVATE/debug-visual" \
  node "$CRATE/tests/process-smoke.cjs" "$CRATE/target/debug/vahedchi-laravel-storage-research"
```

Continue with [debug archive verification](SCOPED_CANDIDATE_REHEARSAL.md) and [release build, evidence and promotion commands](SCOPED_RELEASE_PROFILE.md). Use fresh synthetic stores for both profiles. Repeat assembly independently. Check all three digests for source locks and binary, the per-file manifest and the compressed archive hash. Preserve failure paths for wrong platform, mismatched hashes, duplicate and traversal entries, partial writes, hard links and stale or withdrawn signatures. The operator must measure off-host transfer, clean restore, retained generations, and previous-version compatibility. No artifact, signature or acceptance result currently exists for this head in the VC-018 record.

After review, open the integration PR for validation, obtain fresh required checks on its final exact head and follow VC-017. Do not treat skipped checks as acceptance. Roll back unmerged code by retaining the prior branch snapshot. Never revert storage by replacing an active database.

## Protected review record

Record internally the exact source SHA and artifact SHA-256, gate, reviewer authority, private evidence location, decision and date, applicable policy revision, tested scope, conditions and rollback. Keep samples, signatures, evidence URLs and identifying records private. The public issue receives only gate status, exact source/artifact identity where publishable, scope and remaining blockers. Academic workload, privacy/security/license, actual Excel/print/device, operator recovery/hosting and owner go/no-go are separate gates, all pending on this head.

## Draft PR body for the validation mission

Refs #105 #109 #111 #112 #116 #117 #118 #119. VC-018 integrated candidate. UNTESTED — DO NOT MERGE. Preserve predecessor evidence from PRs #136, #137 and #138. Exact integrated qualification, independent reviews and protected acceptance are pending. This branch is synthetic only. No test/build/audit/typecheck/application execution, deliberate CI, issue closure, merge or deployment occurred in VC-018. Open the PR only in the validation phase.
