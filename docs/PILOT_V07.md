# Functional Persian pilot (v0.7.0)

## Try the offline synthetic demo
Download [examples/pilot-demo.html](../examples/pilot-demo.html) using GitHub's raw/download control and open it in a browser. Or run `npm run build:demo` on Node.js 18+. No installation, dependency download, network service, real account or database is required. All data is fictional; changes live in memory only and disappear on reload. Never enter actual professor/student information into this demo.

The same portable scheduling, intake, assignment and proposal engines run in the browser. The demo has three example courses, three fictional instructors, nine required sections and no preassigned classes. It contains fictional evaluation evidence for illustration only; its signer is deliberately noncryptographic and MUST NOT be used for a real deployment.

## Implemented UI
- Persian RTL navigation, demand totals, searchable course/instructor/eligibility/availability/demand/alias/timing forms, new and edit actions, dropdown reference selection, optional time rules.
- Manual creation/edit/cancellation/locking of draft allocations; available candidates; automatic proposals, unmet-demand reasons, explicit batch acceptance.
- Private assessment overview (direct, overall, estimated/unknown). Assessment entry remains in the separate private workbook; this UI does not edit it.
- Weekly student HTML preview/download without private scores; seven days and parallel lanes. Browser visual, accessibility and print checks still required.

## Private Google-backed pilot source
Run `npm run build:apps-script` to prepare local dist/apps-script/Code.gs, Index.html and appsscript.json. No deployment happens automatically. A trusted owner must create a standalone Apps Script project and copy these files, review scopes/advanced Sheets service, and verify identity and permissions in an isolated synthetic workbook. The server remains disabled by default (see BACKEND.md). Do not use a public deployment or grant direct edits to authoritative sheets. Never set SCHEDULER_ENABLED before the access test. Do not copy real data into the isolated workbook.

The new intake endpoints are intentionally limited to an administrator of a single synthetic term (one nonblank term row, status آزمایشی, configured demo:true). Catalog edits in a multi-term or real workbook are rejected. This is a protective release boundary, not the finished production term-management workflow. Intake uses a fixed whitelist, stable row references plus whole-snapshot digest, revision checks under the same ScriptLock, shared parser/validator, and one Sheets batch for changed cells and audit entry. Direct edits from another project/API are not protected by this lock. Existing formulas are not overwritten; new demand rows may lack spreadsheet formulas, while the UI computes authoritative totals from the engine. Deletion of catalog records, evaluation entry from the UI, new term/archive, real intake enablement, and guided rule migration are not implemented.

Use the deployment prerequisites in BACKEND.md, including the private proposal secret and role config. The Google connector available during development did not provide an Apps Script project creation/deployment endpoint; the actual Google app has NOT been deployed, and real multi-user operation is NOT verified. Do not use real information until deployment, isolation, permissions, backup/restore and simultaneous write tests pass.

## Verification
All 172 regression checks were re-executed from repository code in a JavaScript runtime in separate groups (99 + 62 + 11), including 16 intake and 11 integrated synthetic API checks. Generated inline scripts parsed successfully and the standalone demo runtime initialized with 3 courses. The browser DOM interactions, real Node CLI, Apps Script deployment and actual concurrent writes have not been tested. 
