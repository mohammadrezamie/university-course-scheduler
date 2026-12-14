# Backend integration (v0.3.0)

This release adds the Persian spreadsheet adapter, a role-aware assignment service, and an undeployed Apps Script integration. The UI is intentionally deferred until backend functionality and safety are validated.

## Components
- `src/sheets-adapter.js`: maps Persian headers, localized digits, time values, canonical IDs, confirmed eligibility and availability, rule profiles and section revisions into a single-term scheduler snapshot. Working days are supplied explicitly in configuration; no official days are inferred.
- `src/assignment-service.js`: authorizes operations, re-reads under a transaction, validates candidates, checks optimistic revisions, and stages one atomic section/audit update. Creates always start as draft. Approved and cancelled records are immutable; locked drafts require an administrator to unlock before edits.
- `src/apps-script-backend.js`: proposed server-only integration using ScriptLock, active-user identity, per-term roles, and one Sheets advanced-service batch for assignment and audit. It is disabled by default. It fails closed when identity, configuration, or headers are missing.
- Run `npm test` with Node.js 18+ to execute the four suites. No dependencies are required. The 24 existing core tests, 9 adapter tests, 13 service tests and 2 batch-builder tests were executed in a JavaScript runtime. A bounded read of the synthetic Google Sheets prototype was also converted and audited: 13 required, 2 active, 11 remaining. Live Apps Script execution, actual concurrent requests and Node CLI/CI remain unverified.

## Deployment prerequisites (not yet satisfied)
1. Use a private, standalone Apps Script project controlled by an authorized owner, not a script editable by all spreadsheet editors. Do not deploy publicly. Copy the core, adapter, service and backend source; enable Sheets advanced service. Review scopes, execution identity and the Workspace environment. Session active-user email can be unavailable, especially for owner-executed web apps; do not substitute the effective user's identity or client-provided email. If authenticated identity cannot be verified while withholding direct write access, choose a different authenticated backend.
2. Keep the authoritative workbook and evaluation workbook separately restricted. All mutations of schedule/input tables must be mediated by one trusted service or frozen during a scheduling transaction. ScriptLock cannot prevent direct sheet/API edits, or edits from other Apps Script projects. Do not grant ordinary users direct editing rights to authoritative data in a live deployment.
3. Configure private script properties `SCHEDULER_SPREADSHEET_ID`, `SCHEDULER_ROLES` (normalized verified email -> {role, terms}), and `SCHEDULER_TERM_OPTIONS` (term -> {demo, days, requireRoom, requireConfirmedRoom}). Do not commit any values from the actual deployment. `SCHEDULER_ENABLED` must stay absent/false until the access and runtime checks pass.
4. The synthetic prototype audit tab has been migrated to the eight columns required by `AUDIT_HEADERS_`: time, actor, action, record ID, revision, term, before, after. Use the exact Persian labels from code, preserve any existing history. Restrict audit access and define retention.
5. The adapter uses canonical course IDs for stored assignments and a single daily break. v0.4 adds optional cohort, room availability and capacity mapping; v0.5 maps explicit confirmed curriculum aliases for input tables. Multiple sessions require additional mapping. Prototype rooms have unknown availability, correctly reported as a warning; final approval stays blocked until confirmed resources and production rules are supported. Current spreadsheet formulas are bounded and are not an authoritative validation mechanism.
6. Verify real script identity, denied access, transaction and batch failures, revisions, simultaneous submissions and audit integrity in an isolated synthetic workbook before any real data. Do not automatically retry uncertain writes.

## v0.4 extensions
See [automatic planning and quality](PLANNER.md) for capacity/cohort/room mappings, private quality aggregation, bounded planner and admin-only read endpoint. All 87 checks passed in a JavaScript runtime; actual Node CLI and deployment remain unverified. Optional new tables were added empty to the synthetic workbook in v0.5. The core supports room availability but live data is not confirmed.

## v0.6 extensions
See [MVP v0.6](MVP_V06.md) for independent optional timing rules, quality estimates, student HTML export and new Apps Script endpoint source. Copy slot-rules.js and student-export.js along with existing modules when preparing a private deployment; endpoints are not deployed. The synthetic workbook has 20 tabs. Do not treat unknown rules as confirmed or share assessment information.

## v0.7 pilot
See [functional pilot](PILOT_V07.md). New intake endpoints use an explicit single-term synthetic-only guard, administrator access, whole-input digest and atomic audit/write request shape. `npm run build:apps-script` prepares local deployment files; no actual deployment was performed. Real/archived catalog edits and private assessment entry are still pending.

## v0.8 private pilot
See [installation and assessment guide](PILOT_V08.md). The new admin-only synthetic assessment form uses separate workbook revision and audit batch; source and manifest are ready to copy. No actual Google deployment or real data access has been enabled.

## Remaining backend
See [v0.5 proposal acceptance](PROPOSAL_ACCEPTANCE.md) for the signed ticket, atomic batch source, alias mapping, migration and 107 runtime checks. Implement remaining schema/formulas and multi-session rules, provision private signing configuration, verify authorized policies, and run actual persistence/integration and concurrency tests. Design and styling come after these milestones.
