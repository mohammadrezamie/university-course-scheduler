# Roadmap

- [x] Agree on open-source, hybrid manual/automatic product direction.
- [x] Create public GitHub repository.
- [x] Record initial requirements and proposed architecture.
- [x] Verify Google Drive connectivity and create separate scheduling, restricted evaluation, and template/export folders.
- [ ] Confirm workspace ownership, inherited permissions and editor roles before collecting real data.
- [ ] Confirm full timetable templates, weekdays, breaks, combined theory/practical rules and room constraints.
- [ ] Confirm instructor category policy, evaluation rubric, weights, sample thresholds and quality fairness objective.
- [x] Draft versioned workspace schema and synthetic fixture; create Persian native Sheets prototypes and verify dashboard totals.
- [ ] Expand and validate the spreadsheet contract (types, required fields, mapping, formula expansion, full data validation and localization).
- [x] Implement first portable validation and availability candidate core; execute 24 synthetic regression checks.
- [x] Add capacity constraints, optional room availability and hard/soft cohort conflict mapping.
- [ ] Run Node CLI/CI tests; extend core for alias resolution, multi-session rules and full schema validation.
- [x] Implement Persian Sheets-to-engine adapter and verify synthetic live spreadsheet readback.
- [x] Implement role-aware assignment service and draft Apps Script adapter; 24 additional regression checks.
- [ ] Verify production identity, permissions and standalone deployment; migrate audit headers and new room availability/section size tabs; exercise real concurrent requests and atomic write failures.
- [ ] Finish secure manual scheduling backend and test all authoritative writes.
- [ ] Defer visual/UI polish until backend, automatic proposals, and integration tests are complete.
- [ ] Test simultaneous edits, invalid schedules, aliases, break handling and missing assessments.
- [x] Implement first bounded automatic proposal generator, preserve existing sections, explain unmet demand, and add quality aggregation and private Sheets mapping.
- [x] Run all 87 repository regression checks in a JavaScript runtime.
- [ ] Implement atomic batch acceptance of proposals with stale-snapshot detection, full revalidation and audit; add optional re-optimization of unlocked drafts and scalability tests.
- [ ] Verify actual policy configurations and admin-only quality access; exercise real proposal endpoint and integration tests.
- [ ] Test with authorized private pilot data and document setup for other universities.
- [ ] Prepare release, user guide and deployment instructions.

Do not collect real evaluations or publish operational data until access and survey rules are approved.
