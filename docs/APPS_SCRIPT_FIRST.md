# Apps Script-first premium release candidate

Owner direction, 2026-12-15: retain Apps Script if it can meet the full product contract; first usable release must be attractive, responsive, safe, and have zero mandatory cost. No live deployment is authorized by this decision. The portable engine and local Node/SQLite implementation are retained. The alternate hosting PR #16 failed Node CI and is deferred, not merged.

## Feasibility and release constraints

The HTML Service can render our own Persian RTL interface, Estedad, responsive navigation, charts and student/education outputs. Existing scheduling and export functions are portable. Multi-term/report persistence still needs adapter integration; current Apps Script is deliberately synthetic single-term. Do not equate implementation in the local demo with Apps Script parity.

- Identity: Google documents that active email may be unavailable in execute-as-owner web apps; same-domain cases differ. Execute-as-user must not require giving members direct edit access to private workbooks. Test real intended account combinations on authorized synthetic data. If separate credentials are needed, investigate Firebase Authentication Spark email/password with secure server token verification, root-only invite enforcement and immediate app-level revocation. No public registration, no password in Sheets or Script Properties, no client-only permission decision. No provider activated or cost promised.
- Durability: keep private data independent of script code; prefer a single authoritative spreadsheet for mutually dependent domain state, revision and audit to support atomic Sheets batchUpdate. Script lock serializes app writes; it does not protect direct sheet edits or other scripts. Recheck access/revision inside lock. Existing two-workbook design is not cross-file transactional. Plan isolated migration and verified backups; never overwrite active files or remove synthetic guard to force release.
- Performance: batch service calls, use one authorized bootstrap (implemented), paginate, derive lightweight views in browser memory, avoid repeated RPCs and sensitive persistent caches. Measure actual warm/cold-like startup and save on intended accounts and representative data. Quotas vary; avoid claims of unlimited/free guaranteed throughput.
- Premium UI: native self-contained HTML/CSS/JS and Estedad, refined navy/teal visual system, readable Persian labels, progress hero, meaningful status and error handling, desktop/mobile/keyboard, preserve six original marks. No external framework or font CDN needed. Check print and student outputs separately.

## Concrete next gates

1. CI for bootstrap and shared UI; record actual browser test results.
2. Authorized synthetic identity feasibility, including cross-account denial and revoked membership; if blocked, evaluate managed auth rather than invent passwords or weaken access.
3. Apps Script multi-term and report detail parity using validated domain engine and atomic same-spreadsheet writes. Explicit versioning and pre-migration verified private backup/restore.
4. Batch Sheets reads and profile representative synthetic pilot; verify responsiveness and actual Excel/print quality.
5. Owner/institutional authorization, one consolidated installation, secure backup and rollback, then real-data release. If a necessary requirement cannot be satisfied within free service constraints, disclose the blocker and review alternatives before changing platform.

Official references:
- [Web app execution identity](https://developers.google.com/apps-script/guides/web)
- [Session active user limitations](https://developers.google.com/apps-script/reference/base/session)
- [Apps Script best practices](https://developers.google.com/apps-script/guides/support/best-practices)
- [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)
- [Sheets API atomic batchUpdate](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets/batchUpdate)
- [Sheets API limits](https://developers.google.com/workspace/sheets/api/limits)
- [Firebase Authentication](https://firebase.google.com/docs/auth) and [Spark plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)

No live data, credentials, deployment, new subscriptions or billing were introduced.

## Subsequent owner requirement
Iran accessibility and the proposed existing-host product transition supersede an Apps Script-first preference for production if reliable ordinary access cannot be established. See [transition decision](IRAN_ACCESSIBLE_TRANSITION.md). The single-call optimization and portable UI are retained. No actual platform deployment or purchase has been made.
