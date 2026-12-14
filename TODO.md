# Roadmap

## Immediate MVP priorities (2026-12-15)

Owner target: first usable release in one to two days; scope limit, not a guaranteed delivery date. See docs/DARSCHIN_REFERENCE.md.

- [x] Inventory DarsChin main read-only and review relevant source/docs/tests; adopt overlap-cluster layout and day navigation, rerun 15 export checks.
- [x] Add standalone synthetic Persian pilot UI, validated intake and scheduling controls; add private Apps Script source and build scripts.
- [x] Run 172 regression checks in JS runtime, including 27 new intake/integration checks.
- [ ] Verify actual browser interactions and responsive layout, configure isolated Apps Script project and run permission/concurrency tests.

- [x] Record clarified user workflow, theory slot rules, four operational instructor groups and overall/estimated assessment requirements in docs/MVP.md.
- [x] Implement overall instructor score and separate estimated-course status; record user-delegated editable criterion weights.
- [x] Implement basic Persian catalog, instructor/group, eligibility, availability, demand, aliases and timing entry/edit plus draft assignment controls in synthetic pilot.
- [x] Add synthetic admin-only assessment entry/edit to Persian UI and offline demo, with private audit endpoint source.
- [x] Prepare ready-to-copy Apps Script source and manifest plus installation instructions; add Node/Chromium workflow and smoke test source.
- [x] Execute 183 repository checks in JS runtime.
- [x] Verify Node CLI and both build commands via GitHub Actions run 49395222932 (183 checks passed).
- [ ] Verify browser smoke result after runner/Playwright update; initial Chromium installation failed before the test.
- [ ] Owner creates restricted script project and synthetic copies, completes installation and access/concurrency tests.
- [ ] Enable authorized real single-term intake after isolation verification; safe term creation/archive and multi-term catalog edits remain open.
- [x] Implement initial student-safe RTL HTML export with seven-day continuous axis, parallel lanes and provisional/confirmed labels.
- [x] Add open per-credit timing settings, optional curriculum entry ranges and external source department flag to prototype.
- [x] Execute 140 regression checks in JS runtime and verify migrated synthetic workbook.
- [x] Implement basic Persian frontend, draft schedule editing and HTML preview/download source; verify synthetic API end-to-end.
- [ ] Verify real browser behavior and improve responsive/printable output (compact export).
- [ ] Implement guided rule-change migration/re-audit for existing generated-slot assignments and stable official group labels.
- [ ] Secure private backend deployment and run end-to-end synthetic pilot; verify permissions, atomic acceptance and multi-user behavior before real data.
- [ ] Confirm latest allowed one/two-credit end and break times and remaining slot templates; use confirmed or explicitly provisional draft rules, without inventing official times.
- [ ] Once basic workflow works, improve visual design and discuss new ideas with the user.

## Existing implementation and later enhancements

Advanced multi-session rules, complex optimization, optional draft re-optimization and comprehensive timing templates are deferred rather than blocking the initial release. Previously implemented optional constraints remain available.

- [x] Agree on open-source, hybrid manual/automatic product direction.
- [x] Create public GitHub repository.
- [x] Record initial requirements and proposed architecture.
- [x] Verify Google Drive connectivity and create separate scheduling, restricted evaluation, and template/export folders.
- [ ] Confirm workspace ownership, inherited permissions and editor roles before collecting real data.
- [ ] Confirm full timetable templates, weekdays, one/two-credit end limits, combined theory/practical rules and room constraints (advanced details after MVP).
- [ ] Confirm instructor category policy, evaluation rubric, weights, sample thresholds and quality fairness objective.
- [x] Draft versioned workspace schema and synthetic fixture; create Persian native Sheets prototypes and verify dashboard totals.
- [ ] Expand and validate the spreadsheet contract (types, required fields, mapping, formula expansion, full data validation and localization).
- [x] Implement first portable validation and availability candidate core; execute 24 synthetic regression checks.
- [x] Add capacity constraints, optional room availability and hard/soft cohort conflict mapping.
- [x] Resolve explicitly confirmed curriculum aliases in the adapter; reject ambiguous mappings and duplicate canonical demand.
- [ ] Run Node CLI/CI tests; extend core for multi-session rules and full schema validation.
- [x] Implement Persian Sheets-to-engine adapter and verify synthetic live spreadsheet readback.
- [x] Implement role-aware assignment service and draft Apps Script adapter; 24 additional regression checks.
- [ ] Verify production identity, permissions and standalone deployment; exercise real concurrent requests and atomic write failures.
- [ ] Finish secure manual scheduling backend and test all authoritative writes.
- [ ] Defer visual polish until essential backend, basic functional UI and integration tests are complete.
- [ ] Test simultaneous edits, invalid schedules, aliases, break handling and missing assessments.
- [x] Implement first bounded automatic proposal generator, preserve existing sections, explain unmet demand, and add quality aggregation and private Sheets mapping.
- [x] Run all 87 repository regression checks in a JavaScript runtime.
- [x] Implement signed proposal acceptance contract and draft Apps Script atomic batch integration; test stale snapshots and all-or-nothing mock writes.
- [x] Migrate synthetic scheduling workbook to 19 tabs and eight-column audit header; verify readback.
- [x] Run all 107 repository regression checks in a JavaScript runtime.
- [ ] Add optional re-optimization of unlocked drafts, scalability tests and live atomic acceptance/concurrency verification.
- [ ] Expand canonical/alias-aware dashboard formulas and verify new demand rows.
- [ ] Verify actual policy configurations and admin-only quality access; exercise real proposal endpoint and integration tests.
- [ ] Test with authorized private pilot data and document setup for other universities.
- [ ] Prepare release, user guide and deployment instructions.

Do not collect real evaluations or publish operational data until access and survey rules are approved.

## Private installation and branding checkpoint
- [x] User-reported creation of the private script project and saving the three installation files (not independently verified).
- [x] Create and verify separate owner-only synthetic scheduling and assessment copies; add private assessment audit headers and synthetic sample thresholds.
- [ ] Configure private Script Properties, locally generated signing secret, and verify restricted deployment and user identity before enabling the pilot.
- [ ] Integrate all three user-supplied mandatory institutional logos into final UI and student timetable outputs; check original asset quality and branding permissions before public redistribution.

- [x] Owner reports saving six initial private Script Properties; independent verification remains pending.
- [ ] Provision local signing secret and verify editor-only test deployment before enabling synthetic pilot.

- [x] Owner reports successful first web app deployment (Version 1).
- [ ] Verify owner-only deployment settings, confirm signing key saved privately, and open the disabled web app as owner before isolated synthetic activation.

## v0.9 team access and UI
- [x] Simplify operational access to equal team members; keep membership administration protected.
- [x] Implement searchable read-only change history, membership panel, sidebar/dashboard styling and regenerate deployment/demo files.
- [x] Execute 15 role, 4 batch and 13 synthetic integration checks in JS runtime (including before/after history).
- [ ] Verify full regression suite, browser/mobile visual layout and actual private Google deployment, history and concurrent writes. Test individually authenticated additional accounts before widening Google access. Keep real data disabled until checks pass.
- [ ] Integrate all three mandatory logos into UI and student export; finish visual/print design.

## Vahedchin branding
- [x] Preserve all six original WebP images in GitHub and a private project Drive folder; verify original blob hashes.
- [x] Rename visible product to Vahedchin (واحدچین), add responsive six-logo footer in source and synthetic demo; update server title and deployment source.
- [ ] Create distinct platform logo and integrate into header and student exports; finish visual verification and consolidate a substantial release before requesting owner-side deployment updates.

## v0.10 accounts and academic expansion
- [x] Record new owner requirements and read-only reference authorization; add adapted quality skill and source/permission documentation.
- [x] Implement and exercise in-memory multi-term demo with optional program links, scope filtering and archival; create Persian landing and preliminary platform mark.
- [x] Add XLSX/SVG export generation, UI PNG conversion, student-safe endpoints and regenerated demo/deployment source; run targeted 52 tests (14+14+11+13).
- [ ] Implement secure independent account backend, protected root provisioning/reset/revocation, authenticated audit, login UI and public/private route separation on transactional persistent storage. Do not store passwords in Google Sheets.
- [ ] Implement persistent terms/programs with migration, program-specific demand/assignment UX and whole-term conflicts; preserve history and optional classification.
- [ ] Verify actual browser/downloads/PNG/Persian layout and independent Excel compatibility, complete full regression/CI and live multi-user security verification. Final institutional export branding pending. Consolidate before owner-side deployment updates.

## v0.11 education-office reporting and visual identity
- [x] Inspect private reference and store it privately; document all logical fields without exposing real records.
- [x] Implement 15-column draft report, multiple equivalents/offerings, pending rows and print HTML; connect authorized snapshot preview/download; add synthetic sample and 12 report checks.
- [x] Adopt licensed self-hosted Estedad, distinct revised mark, cohesive palette and retain six footer logos.
- [ ] Persist and audit report-specific section details, separate given/family names, official equivalent codes/types and capacities, exam dates/times, intersession and cross-department notes; validate fractional credits in scheduler.
- [ ] Add program-specific administrative report, actual approval, native education XLSX, page numbers, repeat-header multi-page PDF/browser QA and final report branding. Confirm actual output with education before operational use.
- [ ] Complete account and persistent multi-term backend and consolidate deployment. Do not expose private reference or real records.

## v0.12 usable-first and durability
- [x] Record simplified curriculum policy and defer advanced chart versioning; prevent historical course load edits.
- [x] Add explicit catalog reuse, versioned demo backup/import with roundtrip validation, private admin pilot data export, cache invalidation and paginated intake; rebuild bundles and run targeted 111 JS checks.
- [ ] Verify actual browser/download flow and full exact-head CI, measure performance with realistic synthetic volumes. No browser/Google deployment tests claimed for this stage.
- [ ] Implement production transactional persistent datastore and account system; migration journal, verified encrypted snapshots, scheduled backups, restore drill and rollback gate; decide RPO/RTO and retention. Keep real data private. Never silently initialize over existing data.
- [ ] Later: immutable curriculum version records and historical name/credit/evaluation links, explicit equivalence mappings, additions/removals, optional curriculum import; not MVP blockers except historical integrity.
- [ ] Continue report detail persistence, education XLSX, print verification, account and multi-term deployment in consolidated release.
