# Private pilot installation (v0.8.0)

This is a synthetic-only deployment guide, not production authorization.

## Ready-to-copy files
- [Code.gs](../deployment/Code.gs): generated concatenation of the current server modules, excluding the offline demo API.
- [Index.html](../web/Index.html): Persian interface.
- [appsscript.json](../deployment/appsscript.json): V8 manifest with advanced Sheets service and spreadsheet/user email scopes.
Alternatively use npm run build:apps-script. The generated Code.gs syntax was checked in a JavaScript runtime. No actual Google deployment has been performed.

## Owner setup
1. Make separate, private copies of the synthetic scheduling and assessment workbooks. Do not copy real data into the pilot. Verify ownership and inherited sharing permissions; do not make either public or give untrusted users direct edit access.
2. In https://script.google.com/ create a standalone Apps Script project under the authorized owner. Copy Code.gs, create an HTML file named Index and paste Index.html. In project settings enable viewing the manifest, then copy appsscript.json. Verify Sheets advanced service is available. If using a standard Cloud project, enable Sheets API as required by that project.
3. In the **assessment copy only**, add a tab named تاریخچه ارزیابی with row 1: زمان | کاربر | عملیات | ردیف | قبل | بعد. Do not place assessment audit data in the scheduling workbook. If testing assessment entry, fill the six minimum-response fields with explicitly synthetic test thresholds (e.g. 5) and use only fictional records. The test scales below are 0–100; adjust only if the fictional data uses that scale. No real survey thresholds have been approved.
4. Configure Script Properties privately. Replace placeholders with actual private copy IDs and a normalized authenticated email address; do not commit them. Example for the existing single demo term T-DEMO:

| Key | Example (placeholder only) |
| --- | --- |
| SCHEDULER_SPREADSHEET_ID | YOUR_PRIVATE_SYNTHETIC_SCHEDULING_COPY_ID |
| SCHEDULER_EVALUATION_ID | YOUR_PRIVATE_SYNTHETIC_ASSESSMENT_COPY_ID |
| SCHEDULER_ROLES | {"owner@example.invalid":{"role":"admin","terms":["T-DEMO"]}} |
| SCHEDULER_TERM_OPTIONS | {"T-DEMO":{"demo":true,"requireRoom":false,"requireConfirmedRoom":false}} |
| SCHEDULER_PROPOSAL_SECRET | a privately generated cryptographically random secret with at least 256 bits of entropy (e.g. base64 of 32 random bytes); no literal example |
| SCHEDULER_ENABLED | absent or false until restricted test setup |
| SCHEDULER_QUALITY_POLICIES | omit or use {} until the assessment copy and test scale/sample/source configuration are prepared |

Optional synthetic assessment policy example (match the actual fictional criterion IDs, source and term in the copied workbook):
```json
{"T-DEMO":{"enabled":true,"demo":true,"allowEstimates":true,"terms":["T-DEMO"],"sources":["نمونه"],"scales":{"K01":{"min":0,"max":100},"K02":{"min":0,"max":100},"K03":{"min":0,"max":100},"K04":{"min":0,"max":100},"K05":{"min":0,"max":100},"K06":{"min":0,"max":100}}}}
```
If no valid scores exist, quality remains unknown. The assessment policy is independent of planning availability. Do not populate fictitious scores in a real workbook.

5. Verify the intended Google execution identity and private sharing before enabling the isolated pilot. Use only a restricted web-app deployment option appropriate for the actual Google Workspace account. Do not deploy anonymously or publicly. Session.getActiveUser().getEmail() must identify the visiting user; never fall back to the effective user. An owner-executed deployment may not expose the visitor email, particularly across domains. If identity cannot be verified without giving direct spreadsheet write access to untrusted users, do not proceed with that architecture. For the isolated test only, enable SCHEDULER_ENABLED after checking configuration and restrictions, then test authorized and unauthorized users. Disable immediately if a check fails.
6. Verify real browser read/write, rejection of duplicate/stale edits, two simultaneous conflicting assignments, proposal acceptance/replay, quality access denial, private assessment audit, no direct sheet writes, and export without private scores. Restore the synthetic copy from backup to exercise rollback. Never retry an uncertain write without reloading. Production intake and multi-term archive are deliberately blocked in this version.

## v0.8 assessment workflow
The Persian assessment tab supports creating/correcting one aggregate criterion at a time (instructor, historical term, course, criterion, mean, count, source, status). Keys of an existing row cannot change. Blank means unknown; scores outside the configured scale, duplicates, unknown IDs, and missing sample counts for nonblank scores are rejected. Only the configured synthetic term/source scope is editable. Score changes are recomputed by the shared model; proposals issued before a change become stale. The endpoint requires admin authorization, a single synthetic term, separate evaluation workbook, whole-input revision, common script lock, and one batch write for aggregate and its private audit. It remains source-only.

## Tests
183 checks executed from repository JavaScript source (99 + 72 + 12), including 10 assessment intake and one added integration check. The standalone demo was regenerated and both inline scripts parsed. GitHub Actions [run 49395222932](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49395222932) verified all 183 Node CLI checks and both build commands. Chromium installation failed with Playwright 1.51.1 on Ubuntu 26.04, so the browser test was skipped. The workflow now pins Ubuntu 24.04 and Playwright 1.66.0; the repeat result has not been verified. The local container could not resolve github.com, so it could not fetch the complete source for actual browser execution. No live Apps Script, real multi-user, production permissions or print verification has been performed.

## Next gate
Owner creates the private script project and completes the isolated deployment. Before real records, enable real single-term intake only after verifying identity, write isolation, explicit policy, roles and backup/restore. Term creation/archival, final responsive/print UX and production deployment remain open. No new advanced features before this gate.
