# Roadmap — active work only

Issues track execution and acceptance criteria; [REQUIREMENTS.md](REQUIREMENTS.md) owns product scope and [PROJECT_STATE.md](PROJECT_STATE.md) owns current evidence. Historical completed work is in [CHANGELOG.md](CHANGELOG.md) and Git history. Do not create duplicate issues or close an issue without its acceptance evidence.

## P0 — first usable private release
- [ ] [#1 Durable transactional storage and versioned migrations](https://github.com/mohammadrezamie/university-course-scheduler/issues/1)
- [ ] [#2 Invite-only accounts and protected root administration](https://github.com/mohammadrezamie/university-course-scheduler/issues/2)
- [ ] [#3 Complete multi-term planning and course intake](https://github.com/mohammadrezamie/university-course-scheduler/issues/3)
- [ ] [#4 Complete education-office report and student exports](https://github.com/mohammadrezamie/university-course-scheduler/issues/4)
- [ ] [#5 End-to-end checks and release readiness](https://github.com/mohammadrezamie/university-course-scheduler/issues/5)
- [ ] [#7 Production backup and controlled release procedure](https://github.com/mohammadrezamie/university-course-scheduler/issues/7)

### #1 implementation checkpoint
- [x] Local transactional snapshot reference adapter and regression test source.
- [x] PR #9 exact-head CI passed and merged.
- [x] Local schema journal, explicit migration rehearsal and isolated recovery test source.
- [x] PR #10 exact-head CI passed and merged.
- [x] Local encrypted logical backup and isolated restore test source (also advances #7).
- [x] PR #11 exact-head CI passed and merged.
- [ ] Integrate durable storage and verify protected backup/restore before real-data release; operational scheduling and retention improvements may iterate after a safe minimum is verified. No provider change authorized.

### Usable-first execution order (owner reaffirmed)
- [x] Education XLSX draft implementation and download test (#4); PR #12 CI passed and merged.
- [x] Local durable workspace integration and browser restart (#1/#3); PR #13 CI passed and merged.
- [x] Local invited accounts, root management and authenticated actor (#2); PR #14 exact-head push CI passed and merged.
- [x] Per-class report detail persistence, HTML/XLSX integration and browser test (#4); PR #15 passed and merged (local/multi-term adapter).
- [x] Premium shared UI and Apps Script single-call bootstrap (#2/#5/#6); PR #17 passed exact-head CI and merged.
- [ ] Verify authorized existing host capacity, isolation, private storage, HTTPS and ordinary access from Iran; do not depend on restricted external identity or hosting.
- [x] Paired encrypted domain/account recovery and exact-root offline credential recovery source; eight regression groups; PR #23 passed and merged.
- [x] Read-only successor schema mapping gap inventory; see docs/SUCCESSOR_MAPPING.md.
- [ ] Implement versioned synthetic exchange contract, actual target mapping/import and reconciliation; verify feature parity and cutover/rollback. Plan integration of the existing manager scheduler module, not a mandatory rewrite.
- [x] Empty named synthetic initializer, guided manager setup, one-call local bootstrap and six-mark login/admin footer; PR #25 passed and merged.
- [x] Provisional practical/mixed slot authoring and audited durable validation; PR #26 passed and merged.
- [ ] Complete institution-approved time profile and non-synthetic intake/quality release guards.
- [x] Term-scoped education draft header persistence, audit, backup v3 and UI; PR #27 passed and merged.
- [x] Course-scoped pending-row notes/capacity editor; PR #31 passed and merged.
- [ ] Distinct per-offering pending metadata if needed, official approval and final physical print/Excel verification.
- [x] Shared-host rehearsal fix, protected health probe, exact-SHA staging, restricted systemd/Nginx templates and operator runbook; PR #19 passed and merged.
- [x] Read-only isolation/capacity preflight, stricter staging boundary and low runtime priority; PR #20 passed and merged.
- [ ] Verify owner-prepared host and DNS/TLS when ready; isolated synthetic deployment only after explicit approval. Operational paired backup/restore and key custody, root recovery drill and reviewed real-data initialization remain release gates. Apps Script remains optional fallback.
- [x] Adopt approved Vahedchi v1 brand, preserve six marks and backup IDs; PR #21 passed and merged. Reciprocal DarsChin decision PR #533 recorded, review pending.
- [ ] Verify owner-approved visuals (including actual browser screenshots), final print/Excel and release gate. Alternate hosting PR #16 failed CI and is deferred; no host migration.
- [ ] Freeze nonessential optimization, advanced curriculum and backup orchestration; deliver safe incremental upgrades after first usable release.

## P1 — quality, alongside P0
- [ ] [#6 Persian UX, branding and performance](https://github.com/mohammadrezamie/university-course-scheduler/issues/6). Basic accessible UX and performance verification remain release gates; further aesthetic refinement is iterative.

## P2 — after MVP
- [ ] [#8 Advanced curriculum versioning](https://github.com/mohammadrezamie/university-course-scheduler/issues/8)

## Release gate
- Actual account identity/permissions and revocation, restart-safe data, concurrency, migration and restore tested.
- Basic scheduling and both exports exercised on synthetic data; unresolved academic rules visibly provisional.
- Browser, desktop/mobile, accessibility and print/download evidence linked to exact source revision.
- No real data before authorization; no routine manual Apps Script updates for small changes.

## Technology modernization (#6, alongside MVP)
- [x] Review current DarsChin/Tekin architecture and official stable releases; Node 26 candidate pin, patched Node 22 compatibility CI and runtime preflight, local synthetic baseline source; PR #28 passed and merged.
- [ ] Verify both runtime lines, inspect exact synthetic metrics and test repeatable medium/stress and browser profiles; no timing claim without evidence.
- [ ] Incremental typed domain/API boundaries (TypeScript 7 compatibility pilot), split static assets and optional Vite 8.4 build pilot; compare delivered bytes and preserve offline/App Script builds and all six marks.
- [ ] Profile synchronous planner and whole-state persistence under bounded multi-user load; evaluate worker isolation/indexed SQLite or PostgreSQL only if evidence requires it, with recovery and compatibility gates.
- [ ] Confirm isolated Node binary, host resources, TLS and Iran access only after owner authorizes host rehearsal; no unrelated upgrade.

- [x] Research official Laravel Rust/Go and stable native alternatives; define shared modular architecture and isolated portable time-rule conformance spike; PR #29 passed and merged.
- [ ] Native kernel parity verified. Compare complete authenticated read/write/plan/export prototypes under identical fixture and resource budget. Beta permitted after qualification and explicit release approval.
- [ ] Establish versioned shared DTO/API and domain corpus for full successor, full feature equivalence and migration before choosing replacement runtime.

- [x] Shared stack decision and adapted DarsChin/Tekin engineering skill, pinned Laravel Rust test-only HTTP contract pilot (CI and lock review pending).
- [ ] Qualify pinned dependency lock/security and full authenticated Laravel Rust vertical slice, isolated SQLite migrations/atomic audit/recovery, actual UI and exports; compare Go/Node on same host profile; do not activate production.

- [x] Record initial Laravel Rust compile failure, correct tuple compatibility, add decision/evidence register and consistency check (corrected CI passed).
- [ ] Review license/advisories before runtime integration; corrected HTTP corpus, committed lock and locked CI passed.

- [x] Record shared technology transformation plan in DarsChin #533 and add six adapted shared skills to both candidate branches; integration/review pending.

- [x] Corrected Laravel Rust in-process HTTP corpus passed; captured exact successful Cargo.lock source and recorded digest; locked rerun passed.
- [ ] Complete dependency/license/advisory review and full feature/operational qualification; committed-lock SHA verified.

- [x] Reconcile tested #31 main with #30 candidate, preserve both histories; integrated CI passed; PR #30 merged.
- [x] Paired v4 recovery and five-page Chromium PDF smoke passed in PR #30.
- [ ] Physical print/Excel, approved academic policy and host/release gates remain.

- [x] Report completeness indicators and bounded indexed export builder; PR #32 passed and merged.
- [x] Separate pinned RustSec advisory and license-inventory workflow passed for candidate lock; manual review and scanner maintenance remain.

- [x] Higher-credit theory slot and timing coverage candidate passed PR #33 CI; integration with #32 and new exact-head tests pending.
- [ ] Review license expressions/notices, scanner tool-lock yanked warnings and complete Rust runtime qualification; no adoption from audit alone.

- [x] Account lifecycle bounds and retired-session cleanup; #34 passed and merged.
- [x] Integrated #34 into timing candidate and recorded release-readiness matrix; #33 all four gates passed and merged.
- [ ] Resolve remaining repository, academic, operator and owner release gates in docs/RELEASE_READINESS.md. Avoid opening unrelated parallel work while integration is pending.

- [x] Add bounded synthetic 30/150/500-course authenticated HTTP 1/3/5-editor profile and correctness assertions; exact CI pending.
- [ ] Review measured profile results, planner/worker and browser measurements, and complete same-workload runtime comparison before live release.

- [x] Preserve initial capacity failure and small/medium measurements; add explicit SVG size refusal and verify full XLSX/HTML fallback, corrected CI passed; #35 merged.
- [ ] Review stress measurements: cumulative peak RSS 593104 KiB; optimize and remeasure before host acceptance.

- [x] Bounded beam node retention and removal of redundant actor reconstruction for read-only methods; baseline parity and capacity rerun passed; #36 merged.
- [ ] Review exact-head planner parity/profile and authenticated capacity evidence, measure per-process memory and host-specific limits before release.

- [x] Add indexed active-section validation and per-profile capacity child isolation, exact prior-core parity passed; #37 merged.
- [ ] Review independent peaks and actual service-only memory, browser and release gates; no host acceptance from harness results.

- [x] Record independent #37 benchmark peaks and 4864 parity comparisons; isolate actual service process and measure service-only peak/CPU; #38 passed and merged.
- [ ] Review service-only evidence, sustained capacity and real shared-host headroom before release. Continue full runtime and academic/operational acceptance separately.

- [x] Record isolated service evidence under proposed cap; add release UX keyboard and responsive screenshot gate; #39 passed and merged.
- [ ] Review exact-head screenshots and critical user journey; complete private institution/operator/owner acceptance. Keep full Rust migration distinct from verified fallback decision; no automatic release.

- [x] Add test-only Laravel SQLite education header vertical slice, versioned migration and transactional/denial/restart tests; initial CI pending.
- [ ] Capture exact new feature lock, verify digest/locked run, audit and license review; correct any initial framework/API mismatch. Implement genuine invite/session/revocation, full parity, migration/recovery and measured same-workload service before adoption.

- [x] Initial Laravel SQLite integration test and documentation passed; capture observed lock and add required digest and separate audit matrix lane.
- [ ] Verify captured digest, locked integration and both advisory/license lanes at new exact head; review findings before merge. Production authentication and recovery remain open.

- [x] Add test-only account lifecycle source and versioned session migration, root-only management and revocation integrated with header transactions; exact CI pending.
- [ ] Verify parent PR #40 and stacked lifecycle CI; review credential comparison, browser session cookies/CSRF, rate controls, startup invalidation and offline recovery before runtime adoption.

- [x] Parent #40 locked storage test passed; add cookie-only research transport with exact Origin/JSON guards, rotation, logout and negative HTTP tests.
- [ ] Verify parent audit/account tests and browser-session exact-head checks; qualify TLS/proxy and browser behavior, constant-time credential verification, rate controls and offline root recovery before production.

- [x] #40 locked storage and advisory lanes passed; merged. Record #41 list validation failure and correct optional username contract.
- [ ] Verify corrected account CI; reconcile stacked branches before merging.

- [x] Record initial #42 independent browser and domain test passes and account failure; reconcile corrected #41 and main into combined candidate.
- [ ] Verify combined exact-head CI before merge; avoid further stacked PRs for the same workstream.

- [x] Corrected #41 locked and docs tests passed; reconcile #42 and main. Add isolated offline-root recovery research with exact ID/generation and atomic audit/session retirement.
- [ ] Verify combined #42 and root recovery exact-head CI, complete operator-only executable/backup/restore design, actual stop barrier and private terminal acceptance.

- [x] #42 integrated accounts/browser and #43 offline recovery tests passed; both merged research-only.
- [x] Implement bounded authenticated logical backup and atomic independent restore candidate; CI pending.
- [ ] Verify backup exact-head tests, full schema compatibility and production operator/file/key custody/retention/recovery rehearsal; no live activation.

- [x] Add versioned narrow OpenAPI/JSON Schema and shared 17-case Node/Laravel behavior corpus; exact CI pending.
- [ ] Verify both runtime lanes, correct observed discrepancies, review schema conformance and expand to account, academic and planner contracts before any importer/client rollout.

- [x] Record initial backup compile failure; replace dynamic SQL with static allowlisted descriptors.
- [ ] Verify corrected recovery and shared contract CI before integration.

- [x] #44 corrected recovery and #45 shared contract passed and merged; initial #46 migration inventory passed.
- [ ] Verify reconciled #46 before merge; expand academic scope without invalidating recovery.

- [x] Add academic registry research and schema-4 recovery with explicit schema-3 compatibility; CI pending.
- [ ] Verify academic and recovery regressions, complete NFC/identity mapping, catalog/section links and full domain parity.

- [x] #46 reconciled preflight passed and merged; implement immutable course creation/read and schema-5 recovery candidate.
- [ ] Verify parent #47 and catalog CI; add explicit compatible edits/aliases/instructors and full domain parity.

- [x] #47 academic registry and #48 course catalog passed and merged; implement instructor catalog and schema-6 recovery candidate.
- [ ] Verify instructor/recovery CI; extend aliases, eligibility, availability and explicit edits; preserve full mapping and historical records.

- [x] Add explicit course alias registration/resolution and schema-7 recovery candidate.
- [ ] Verify parent #49 and alias CI; add reviewed status transitions, eligibility, availability, demand and full planner parity.

- [x] Record #49 validation failure and correct optional metadata input; preserve external department guard.
- [ ] Verify corrected exact-head CI before merge.

- [x] Corrected #49 and #50 passed and merged.
- [x] Implement coherent eligibility, availability, demand and history-validated schema-8 recovery candidate.
- [ ] Verify exact locked CI; qualify scheduling input projection, slot/room/section representation, planner and output parity before runtime selection.

- [x] Add faculty-only read-only screen and 112 shared cases; exact CI pending.
- [ ] Verify parent and both reference/runtime lanes; implement rooms, timing profiles/slots, sections, accumulated load, conflicts, bounded planner and outputs before any full assignment acceptance.

- [x] #51 planning inputs and #52 faculty screen passed and merged.
- [x] Implement explicit provisional timing profile and custom slots with schema-9 recovery candidate.
- [ ] Verify timing CI; implement lower-credit rule patterns, room/resource availability and canonical section lifecycle; qualify full planner/output/runtime parity.

- [x] #53 timing and schema-9 tests passed and merged.
- [x] Implement resource rooms, availability and expected enrollment with schema-10 recovery candidate.
- [ ] Verify resource CI; add transactional provisional section lifecycle, occupied-interval conflicts and accumulated workload; qualify lower-credit slots and full planner/output parity.

- [x] Add provisional draft section create/cancel and revision-pinned occupied-interval validation with schema-11 recovery candidate.
- [ ] Verify parent and exact CI, add shared conflict corpus, draft edit/lock and revalidation, lower-credit rules, cohort/program scope and bounded proposal planner; no approval before all gates.

- [x] #54 resources and schema-10 recovery passed and merged.
- [x] Add revision-pinned bounded draft revalidation and 32 shared conflict cases; CI pending.
- [ ] Verify parent #55 and exact revalidation CI; complete lower-credit slot generation, program/cohort constraints, edit/lock and bounded proposals.

- [x] Record initial #55 recovery fixture failure and target actual changed history record; corrected exact CI pending.

- [x] Corrected #55 and #56 passed and merged.
- [x] Add authenticated revision-pinned lower-credit theory preview and 54 shared cases; CI pending.
- [ ] Persist generated lower-credit slots with a forward-compatible migration and integrate allocation; draft edit/lock and cohort/program constraints; bounded proposals and executable runtime.

- [x] Add forward schema-12 generated theory slot persistence and populated migration test candidate.
- [ ] Verify parent and exact CI, including actual schema-11 upgrade, generated allocation and semantic recovery; implement draft edit/lock, cohort and bounded proposals.

- [x] #57 theory preview and #58 generated allocation/migration passed and merged.
- [x] Add dual-revision edit/cancel/lock/unlock and schema-13 history replay candidate.
- [ ] Verify exact CI, including populated migration and old snapshot compatibility; implement cohort constraints and bounded proposal planner; promote executable runtime only after gates.

- [x] Add explicit program/cohort rules and whole-term hard/soft conflict checks, schema-14 recovery and 16 shared cases.
- [ ] Verify parent #59 and exact cohort CI; bounded proposals, coverage workflow, output and runtime parity remain open.

- [x] Add bounded revision-pinned single-course candidate exploration; exact CI pending.
- [ ] Verify parent and candidate CI; build bounded multi-course proposals with virtual occupancy/load/cohort constraints, parity and stress measurement.

- [x] #59 edits/lock, #60 cohort and #61 candidate exploration passed and merged.
- [x] Implement bounded selected-course multi-proposal candidate with virtual constraints and shared outcome.
- [ ] Verify exact CI; scale projection and planner, explicit batch apply and full policy/quality/outputs/runtime acceptance.
