# Owner-approved direction: usable V1 first, incremental DarsChin convergence

Decision VC-019, 2026-12-17. This supersedes earlier V1.0.1 deferral of core report polish (#152, #153) and the assumption that full automatic CD must precede V1.0.0. Prior technical evidence remains valid only for its exact commit and synthetic scope. The version sequence below is a proposed ordering, not a calendar commitment. No release, live data intake, or infrastructure modification is authorized by this planning record alone.

## V1.0.0: earliest usable standalone Vahedchi

Deliver a coherent Persian RTL manager workflow: invitation-only authenticated workspaces, term/file lifecycle, courses and instructors, weighted private assessments, eligibility and availability, manual and automatic allocation, conflict/demand review, safe persistence, and report preview/download. Reuse integrated candidate #143 and relevant #155 work; preserve the frozen qualified heads and reconcile changes deliberately. Avoid a new platform rewrite. Fix defects that block the first real workflow; do not make complete automation or speculative architecture a prerequisite.

### Reports are V1 user-facing requirements

- Education office (#112, #152): one editable RTL XLSX worksheet matching the private Word reference's authorized column order, grouped headers, academic metadata, official identifiers and section rows; approved brand, wrapped text, clear print hierarchy, A4 landscape with repeated headers and pages tall as needed. Provide print-ready PDF from the same authorized snapshot. Compare actual XLSX open/edit and PDF print with the private reference; no reference content or actual names/codes in GitHub.
- Students (#113, #153): polished RTL weekly grid, seven days, accurately placed teaching times and overlapping sections, course and instructor names, start/end time, section/group, credits, and room when known. Deliver editable styled XLSX, print-ready PDF, high-resolution PNG; day-specific/mobile views and readable pagination/segmentation for dense schedules. No clipping, omitted classes or microscopic scaling. Use local Estedad and approved product/partner marks. Test long Persian labels, dense overlap, empty days, multiple pages, fractional credits, unknown room, mobile and print.
- Same revision-pinned projection across formats, correct totals/time/identity, explicit draft/approved status, private evaluations and admin data excluded from student outputs. Bound rendering time/memory; enforce authorization, safe spreadsheet cells, attachment/cache policies. Inspect actual generated files using synthetic fixtures, then private institutional acceptance off-repo. Do not copy private records into GitHub.
- Do not require advanced visual variants or future features beyond usable professional outputs. Finish these report issues as part of the current V1 delivery package without double-counting parent and child issues.

## Manual runtime-only release path (#118, #119)

GitHub-hosted CI builds and tests a pinned reviewed release, creates checksummed runtime-only archive plus necessary dependency/notice manifests. Manually transfer only verified executable/static assets and required runtime dependencies/config templates; never clone source, install build toolchains or run development tests on host. Keep secrets/config, durable database, backups and logs outside immutable release folders; least-privilege service, TLS, local binding and scoped access. Verify payload against manifest before staging. Use versioned release directory and atomic current pointer; remove only known disposable staging/archive files after success, never arbitrary host files. Maintain prior compatible release.

Before real use: finish live runtime/store and production-mode renderer/proxy; enforce session/grant revocation, actual access control and approved real-data scope, reviewed academic rules, license/notice and independent security acceptance. Manual review/recorded approvals are acceptable in place of bespoke automated admission machinery where equivalent protections are preserved; never bypass existing protected checks. Rehearse exact package, host resources, backup/restore, health/denial checks, HTTPS, rollback, private reports and owner/operator signoff. Existing shared-host headroom concern remains open; measure actual runtime on authorized host and decide safe placement, do not modify hardware or unrelated services without approval. DNS/CDN and live activation require separate approval.

Defer full automated CD, automated transfer/receiver orchestration, advanced signed checkpoint workflow automation and nonessential infrastructure refinements to later releases; keep reviewed manual verification and audit evidence now. Reassess existing #155 components for reuse instead of discarding safety work. No automatic production deployment or relaxing security/backup gates.

## Safe upgrade contract (mandatory from V1.0.0)

- Independent app and schema versions, stable IDs, foreign keys, revision and historical snapshots; persistent data outside deploy path. Explicit first initialization only; missing/corrupt/unknown schema fails closed.
- Before any upgrade: review migration and compatibility, pause writes, encrypted consistent backup with manifest/counts/checksums, restricted off-host copy, test restore and migration on isolated copy. Keep backup keys separate. Do not store real data or credentials in GitHub.
- Versioned transactional, forward-compatible and preferably additive migrations; journal migration and verify integrity, counts, references, audit history, permissions, exports and selected representative records before reopening writes. No destructive changes in a routine patch; expand/contract over multiple releases.
- On failure keep writes closed; retain prior binary and DB compatibility, or restore verified pre-upgrade backup before reopening. Never start an old binary against unsupported schema. After writes resume, do not blindly restore an older snapshot; reconcile/retain post-upgrade writes under authorized recovery. Document recovery point/time targets with operator and test them. Regular encrypted off-host backup from first real use, manual initially if necessary with recorded schedule, monitoring and restore drill.
- CI upgrade matrix: fresh installation, previous supported schema with synthetic historical data, migration rerun, failure/crash recovery, unsupported schema rejection, backup/restore and rollback. Tag releases and publish compatible schema range, migration/backup instructions and changelog. No data loss claims until measured.

## Proposed subsequent versions

- V1.0.x: fix real workflow defects, speed and UX, enhance report variants based on private operator feedback; backwards-compatible data upgrades.
- V1.1: complete automated CD, monitored backup/restore orchestration and deployment rollback with protections; no requirement to wait for this before V1.0.0.
- V1.2 onward: progressively adopt verified DarsChin design primitives, timetable views, curriculum/demand interfaces and academic contracts. Read [DarsChin #418](https://github.com/mohammadrezamie/DarsChin/issues/418), #423 and the corresponding design/planner docs. Review provenance/license and tests before importing a bounded component; avoid duplicate solvers and whole-repository copying. DarsChin remains unfinished; its student workflows are not a dependency for first manager release.
- Convergence: designate stable course, instructor, term, workspace, offering and assessment identities; versioned OpenAPI/JSON schemas and adapter for authorized interchange. Keep independent deployments and storage initially, no dual authoritative writers. Map IDs/permissions, audit, history and privacy; test forward import on a private copy and compare counts, schedules and exports. Integrate the mature planner as DarsChin's department-manager module; use feature flag/parallel read-only comparison, verified backup, rollback and separately approved cutover. No automatic real-data synchronization, destructive merge or forced account migration.
- Keep both repositories' roadmap/issues cross-linked and avoid duplicating acceptance work. Public fixtures synthetic only.

## Next execution package

1. Reconcile #143/#155 with manual-first requirements; implement the missing usable live runtime and minimum security/persistence gates, not a new CD framework.
2. Prioritize #152/#153 report implementation and visual/print checks with #112/#117, reusing existing authenticated export paths and private reference review.
3. Validate one integrated release candidate with exact-head functional/negative, backup/migration, report and package tests; obtain independent and private approvals, then stage manually under operator authorization.
4. Release only after successful rehearsal and owner go/no-go. Record real closure/evidence in #120, not speculative completion percentages.

Status: roadmap only; no application code, tests, release or host actions performed by this decision.