# Changelog

## Unreleased — repository maintenance
- Created eight prioritized issues with acceptance criteria. Reorganized README, current handoff, roadmap, documentation index, contributor/security instructions, issue/PR templates and scoped skills. Historical decisions remain in Git history.
- Reviewed CI failure at run 49410871163. Fixed accessible form names and term selection preservation. Run 49411523368 passed all 285 Node checks, both builds and Chromium browser smoke. No new deployment or production data changes.

- Added pull-request CI triggers, generated artifact consistency checks, issue/PR templates, editor configuration and private database/backup ignore patterns. Verified 57 relative documentation links. CI run 49412557222 completed successfully, including the new generated-artifact consistency gates.

## Historical development checkpoints (through 0.12.0)
- Initialized public open-source project documentation.
- Specified hybrid manual/automatic planning, instructor eligibility and availability, configurable rules, concurrent sections, and evaluation-based equity.
- Proposed collaborative Google Sheets / Apps Script architecture and private operational data separation.

- Verified Google Drive connectivity and initialized separate workspace folders; no sharing changes or operational data added.

- Created Persian-language prototype workbooks for scheduling and restricted evaluations with synthetic data; verified dashboard counts (13 required, 2 draft assignments, 11 remaining) and two concurrent sample sections.
- Added draft versioned workspace contract and public synthetic fixture. No private file links or real records committed.

- Implemented portable JavaScript scheduling core v0.2.0 with Persian diagnostics, instructor and room conflicts, availability, slot timing, workload, lock checks and demand tracking.
- Passed 24 synthetic regression checks in a JavaScript runtime; added Node test entry point and v0.2 fixture. Node CLI/CI not yet run.

- Added Persian sheet parsing, validated readback against the synthetic live workbook, a revision-aware role-based assignment service, and disabled-by-default Apps Script atomic batch adapter.
- Executed 24 additional synthetic checks (9 adapter, 13 service, 2 batch builder); 48 total including earlier core tests.

- Added capacity and hard/soft cohort checks; mapped optional room availability and section-size tables.
- Added configurable quality aggregation, private Persian evaluation adapter, bounded automatic proposals, and administrator-only read-only planning endpoint source.
- Re-executed all eight repository test scripts: 87 synthetic checks passed in a JavaScript runtime.

- Implemented signed proposal tickets, actor/term binding, expiry and snapshot verification, full staged validation and draft atomic batch acceptance source.
- Added confirmed curriculum alias mapping and rejection of duplicate canonical demand.
- Migrated the synthetic private workbook to 19 tabs and eight audit columns; verified preserved totals.
- Re-executed all nine repository test scripts: 107 checks passed in a JavaScript runtime.

- Recorded the user's clarified first-release scope: practical catalog/instructor intake, four operational groups, fixed credit-specific theory slot sequences, separate overall and estimated quality scores, editable proposals, and student-safe weekly output. Advanced features are deferred; this is a requirements/roadmap change, not a feature implementation.

- Implemented independent optional one/two-credit rule inputs and provisional slot generation; seven-day default; explicit external instructor source department and curriculum entry ranges.
- Added overall and estimated quality scoring with user-delegated editable weights, admin overview endpoint, and student-safe continuous-time RTL HTML export with parallel lanes.
- Migrated the synthetic workbook to 20 tabs and populated default weights; verified readback. All 140 regression checks passed in a JavaScript runtime. Added synthetic HTML example.

Actual Apps Script deployment, concurrent/atomic live writes, functional Persian input/edit frontend, rule-change migration, browser/print verification and policy configuration remain pending. Backend completion takes precedence over UI polish.

- Reviewed the DarsChin reference repository read-only and recorded selective reuse/first-release scope. Improved independent overlap clusters and day navigation in the existing HTML export, regenerated synthetic example, and ran all 15 export checks (five added) successfully. No change to DarsChin, no dependency migration, and no browser or deployment verification.

- v0.7.0: added functional Persian pilot forms and schedule controls, guarded synthetic single-term intake service and Apps Script endpoint source, offline synthetic demo and deployment packaging source. 172 repository regression checks ran successfully in a JavaScript runtime. Browser DOM interactions, Node CLI, actual deployment, multi-user persistence, private assessment entry and multi-term intake remain unverified or unfinished.

- v0.8.0: private synthetic assessment entry/edit model, UI and server endpoints with separate evaluation audit; updated offline demo; ready-to-copy Apps Script files and installation guide; Node/Chromium CI source. 183 JS runtime checks passed. CI/browser execution, Google deployment, real intake and multi-user verification are still pending. No sharing or private Google data changes.

- Verified all 183 Node checks and both build commands in GitHub Actions run 49395222932. Browser installation failed on Ubuntu 26.04 with the old Playwright version; browser checks were skipped. Pinned Ubuntu 24.04 and Playwright 1.66.0 for a repeat run; result not yet verified.

- Private installation checkpoint: user reported saving the script, HTML and manifest. Created separate owner-only synthetic workbook copies and initialized the private assessment audit and synthetic thresholds. Original workbooks unchanged; deployment not yet enabled. Recorded the three mandatory user-supplied institutional logos as a pending UI/export requirement. No private IDs or credentials committed.

- Installation progress: owner reports saving initial private properties. Provided local signing-key generation and restricted test-deployment instructions. No secrets committed or live deployment verified.

- Owner reported successful first Apps Script web app deployment, Version 1. Runtime, access settings, signing key and data connection remain unverified; deployment identifiers are not committed.

- v0.9.0: owner reports the initial private UI opened. User requested equal operational access for all approved team members with change history. Implemented unified team permissions, protected membership administration, searchable read-only audit view and refreshed Persian sidebar/dashboard. Regenerated deployment and offline demo. 15 role + 4 batch + 13 integration checks passed in JS runtime; no live deployment changes, full regression/browser/concurrency verification pending. Membership intent/completion logs cross two non-atomic stores; direct edits bypass application history. Mandatory institutional logos still pending.

- Branding checkpoint: product renamed to Vahedchin (واحدچین), distinct from Vahedchi. Six original WebP marks committed to assets/branding and backed up privately in Drive. Added responsive embedded footer and updated visible app titles, refreshed demo and server source. Syntax and synthetic runtime initialization checked; no live deployment update or browser visual verification. Platform logo and student-export institutional branding remain pending.

- v0.10.0: recorded account-based website, root account administration, optional academic programs and multi-term requirements. Added targeted reference review and local quality skill; adapted MIT workbook writer with attribution. Added XLSX/SVG export and browser PNG download source, multi-term in-memory demo and optional program classification/export, archive protection, Persian landing and initial interface mark. Rebuilt demo and pilot bundle. 52 targeted checks passed in JS runtime; actual browser/Excel, full-suite, persistent multi-term backend, independent login and live deployment remain unverified or unfinished. No changes to reference repositories or deployed service.

- v0.11.0: private administrative reference reviewed and kept in non-shared Drive only. Added generic 15-column education-office draft model and A4 landscape HTML, pending sections, multiple equivalents/offerings and report header input, authorized preview/download and synthetic sample. Added licensed Estedad and distinct timetable mark, teal/navy/blue/mint/amber refresh, preserved six footer logos. 12 report + 27 existing integration checks passed in JS runtime; rebuilt demo and deployment source. Per-offering persistence/approval, education XLSX, program scope, fractional scheduling validation, page numbering/print QA, secure accounts and live deployment remain outstanding.

- v0.12.0: owner prioritized usable MVP and clarified curriculum title/load/type/additions/removals; documented simple stable-ID/alias approach and deferred advanced versioning. Added historical credit signature protection, optional catalog-only term reuse, versioned synthetic backup/import, protected private pilot data export, cached demo reads, map-based scope filtering and paginated intake. Rebuilt bundles and added browser smoke coverage source. 111 targeted JS checks passed across six suites; no measured speed or live/browser verification. Production database/accounts, automatic backups/migrations, tested full restore and official report persistence remain pending.

## Unreleased — storage foundation
- Added a Node 22 local SQLite synthetic snapshot reference adapter with explicit initialization, version rejection, integrity checks, transactional optimistic revisions and tests for restarts, competing processes and corruption. Integrated test command into Node regression suite. No production provider selected, no migration journal or live deployment, exact-head CI subsequently passed (run 49413778690; 296 Node checks, both builds, artifact consistency, Chromium). PR #9 merged. No production changes.

- Added local schema v2 migration journal, explicit v1 backup/rehearsal/apply and isolated recovery; stale source, invalid rehearsal and overwrite protection, exact payload preservation, transactional rollback and retry tests. New schema tests pending CI. No automatic migration, encryption or production changes.

- PR #10 passed 308 Node checks, both builds, artifact consistency and Chromium (run 49414191291) and merged. Added local authenticated encrypted logical backups using Node AES-256-GCM, exact schema/revision/journal recovery, tamper/wrong-key refusal, size bounds and no-overwrite restoration. Ten new regression groups pending CI. No production key, service, schedule or data changes.

- PR #11 passed all 318 Node checks, both builds, artifact consistency and Chromium (run 49414694094) and merged. Owner reaffirmed zero mandatory cost and fastest safe usable release. Reused the existing workbook writer for editable 15-column education-office XLSX, added both adapter endpoints and UI download, eight new Node assertions and a browser download check. New CI pending; no deployment or real data changes.

- PR #12 passed 326 Node checks, both builds, artifact consistency and Chromium (run 49415447296) and merged. Added runnable local synthetic workspace with existing Persian UI, SQLite commit-before-acknowledgement, explicit init/open, pinned revision RPC, bounded loopback server and opaque in-process proposal references. Nine integration check groups and browser restart test pending CI. No production authorization, deployment, provider or additional runtime dependency.

- PR #13 passed 335 Node checks, both builds, artifact consistency and Chromium (run 49415970371) and merged. Added optional synthetic local account mode with explicit protected root, generated independent credentials, persistent account records, session revocation, actual actor IDs, root-only Persian account management, seven integration checks and browser login/create-member flow. Exact-head CI pending. No new package, billing, production credentials or deployment.

- PR #14 exact-head push CI passed 342 Node checks, both builds, artifact consistency and Chromium (run 49416530202) and merged. Added per-class education report fields, validated audited persistence, shared HTML/XLSX details, legacy backup compatibility and v2 envelope when details exist, plus seven regression groups and browser save/download test. CI pending. No new dependency, costs, live deployment or actual data.

- PR #15 passed 349 Node checks, both builds, artifact consistency and Chromium (run 49417049744) and merged. Owner requested conditional Apps Script-first direction with premium UI. PR #16 alternative host rehearsal failed CI and remains unmerged/deferred. Added authenticated Apps Script one-call startup/refresh, premium shared dashboard/navigation CSS, six bootstrap checks and mocked Apps Script browser call-count coverage. CI pending; no actual latency claim, new dependency, billing, live data or deployment.

- PR #17 exact-head CI passed (run 49418521154) and merged. Recorded owner requirement for Iran accessibility and proposed existing-host/future-product transition architecture. No actual brand change, domain purchase, provider activation, host inspection, deployment, credentials or data migration. Existing-host capacity and target compatibility remain unverified.

- Owner reserved vahedchi.ir and is preparing the host independently. Added isolated synthetic shared VPS deployment kit, protected health probe, corrected explicit Host HTTP regression, exact-SHA staging, restricted unit and deny-by-default proxy template. No service activation, host changes, domain purchase, private data or new costs. CI pending.

- PR #19 passed exact-head CI (run 49421550499) and merged. Added read-only first-install capacity/isolation checks, strict dedicated release-root and repository guards, and low CPU/I/O scheduling priority after further reference operational source review. Seven check groups pending CI. No host, other repo or private QA runner change.

- PR #20 passed exact-head CI (run 49422076829) and merged. Owner confirms this is Vahedchi Version 1 and DarsChin is the future full successor. Adopted canonical calendar SVG (DarsChin #506 exact source blob), VAHEDCHI lockup, approved color family, account/landing/workspace/export copy; retain six partner marks, old backup formats and DB/service identifiers. Adopted applicable design/QA principles with pinned provenance. Seven brand checks and browser assertions pending CI. No public 1.0 release, DNS, production data or deployment.

- PR #21 passed exact-head Node checks, both builds, artifact consistency and Chromium ([run 49423410280](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49423410280)) and merged. Reciprocal DarsChin [PR #533](https://github.com/mohammadrezamie/DarsChin/pull/533) is recorded in draft for review; no successor main/rebrand code changes. Domain delivery, migration, production use and visual acceptance remain open.

- Added coordinated authenticated workspace/account recovery set, offline exact-root credential recovery and operator CLI, eight regression groups. Existing domain-only backup format and database schema retained. Reviewed DarsChin catalogue safety and exact successor target schema plus reference host root-retention/release policies; documented mapping gaps. Initial Node/build/artifact checks passed (49424421341); final exact-head CI pending. Retained DarsChin MIT notice for prior logo reuse. No host, domain, real data, automatic backups or actual cutover.

- PR #23 passed exact-head Node, builds, artifact consistency and Chromium ([run 49424681583](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49424681583)); merged at 44027374e55120a4ae4b7c4674e7ae4361d2c948. Updated reciprocal DarsChin draft #533; operational key custody, off-host recovery, target importer, domain/host and release gates remain open.

- Owner reaffirmed rapid standalone maturity and later incorporation into DarsChin as department-manager module. Added explicit empty named synthetic initialization, single-snapshot local bootstrap, manager setup checklist with missing slot/provisional warnings, empty states, canonical six-mark login/admin footer. Five new regression groups and browser assertions pending CI. No real-data mode, new dependencies, DNS/host or deployment changes.

- PR #25 passed push and PR CI (49425820266), including Node, builds, artifact consistency and Chromium; merged at 91adac81c4f7d89b0218c24b0a380e7dc02c0933. Added provisional practical/mixed slot authoring using existing slot/segment tables, exact duration and break validation, append-only stable IDs and archive/stale guards. Five Node groups and browser interaction pending CI. No schema bump, official rule activation, deployment or domain change.

- PR #26 passed exact-head Node, both builds, artifact consistency and Chromium ([run 49426443028](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49426443028)); merged at bfaea6784902048836d6a9857153bb0ddbc1dbab. Added term-scoped education draft header persistence, audit, explicit UI save and default export metadata, backward-readable domain backup envelope v3, no-copy/archival protection and six new regression groups plus browser checks. CI pending. No new dependency, real data, deployment or domain change.

- PR #27 passed exact-head Node, builds, artifact consistency and Chromium ([run 49427177130](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49427177130)); merged at 215f8c8c82150d5ce6d7fae43c4bb3bab1256910. Owner directs modern, high-performance, zero-extra-cost stack and successor compatibility. Added pinned Node 26 LTS candidate, patched Node 22 CI compatibility, strict host preflight version policy, synthetic adapter timing baseline and technology decision record. Exact-head CI pending. No runtime package, schema, live host or provider change.

- PR #28 exact-head CI passed on Node 22.24.0 and 26.15.0 (regressions, both builds, generated consistency, baseline; Chromium on 26) in [run 49427637181](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49427637181); merged at 2e42318055ce294aa93636d3a0dbcc4512bb35ea. Small seeded local adapter p95 (22 vs 26, ms): bootstrap 2.92/3.95, manual candidates 4.65/5.72, student SVG 4.99/4.80, education XLSX 7.98/10.30. Separate runners and small fixture; not proof of relative speed. Added compiled-backend ADR and isolated dependency-free Go/Rust time-rule conformance prototypes driven by actual JS scheduler; new CI pending. No runtime, schema, real data or host change.

- PR #29 passed the native 518-case Go/Rust conformance run [49428432680](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49428432680) and existing Node 22/26, builds and Chromium gates [49428432558](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49428432558); merged at 5a10d0524b2e27278def338fd8a86e80c557983f. Owner permits beta Laravel after qualification and directs shared stack with no rush or host harm. Selected Laravel Rust 0.3.0 primary engineering candidate, added actual framework test-only crate, JSON time-rule contract and oracle-driven HTTP feature tests; adapted relevant DarsChin/Tekin guidance. CI and initial lock review pending. No runtime switch, server, domain, real data or cost change.

- Initial Laravel Rust run [49429295563](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49429295563) failed at app test compilation (E0277: framework validation does not project tuple fields); framework compiled, HTTP cases did not run. Node/build/browser and native Go/Rust checks passed (49429295432, 49429295418) on head 09d66bbfa38ba6bab70e3a881153962d71e9dec4. Corrected span representation without changing JSON arrays; added malformed input regression cases, test-only dependency boundary and documentation evidence checks. New CI pending.

- Added six shared engineering skills adapted from 12 reviewed Tekin entrypoints with pinned provenance; reciprocal full Vahedchi transformation roadmap recorded in DarsChin #533. No live changes, no imported PHP runtime or external installers.

- PR #30 corrected head 9247f6881df9db66218e09df94b2412a7476aa2a: Laravel Rust run 49430047417 passed two test groups (518 HTTP oracle cases and malformed-input/unregistered-route rejection), and three other exact-head runs 49430043711, 49430043509, 49430043606 passed. Lock resolved to 356 packages, log SHA-256 379e77b431e8a488313280edd788ff505e53a2bcf1c4adc4762d266bff8922cc. Captured Cargo.lock and require locked rerun and checksum verification; dependency advisory/license review not yet complete.

- PR #31 exact head 5caf82a44f613a33c77d76bcd6708520b8ef5885 passed Node 22/26, both builds, generated consistency, baseline, seven pending-education checks and Chromium ([run 49430562751](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49430562751)); merged at c3fea2ec2fd7bcec365693133dce072d98ba4ccc.
- PR #30 locked head abb8e83997ee62629e4e5d3f26b5e9c4febc98af passed Cargo.lock SHA-256 verification and two Laravel test groups including 518 HTTP cases ([run 49430678612](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49430678612)), Node/build/browser (49430678564), native conformance (49430679149) and docs check (49430678446). Reconciled branches and added paired v4 recovery and Chromium landscape PDF smoke test source; integrated checks pending. No runtime switch or host changes.

- PR #30 integrated exact head 8c456fbfc4bf12876b49a75704fa49932241bdfc passed Node 22/26, both builds, Chromium (49431149832: five-page A4 landscape PDF, 120 fictional rows, 15 columns; eight coordinated recovery groups including v4), locked Laravel HTTP (49431149505), native (49431149514) and docs (49431149615); merged at 7eced1674ad790f7855f1977980541eada51ffa5.
- Added draft report completeness indicators and indexed bounded report generation, plus independent RustSec advisory/metadata inventory workflow. Exact-head tests and audit pending. No runtime switch, backup version change or deployment.

- PR #32 exact head 2664d3893be66f7d2e1750bd5727917545a868d8 passed Node 22/26, 27 education report checks, generated bundles, Chromium five-page PDF (49431673879), documentation (49431673829) and Rust candidate supply-chain review (49431674001); merged at d8b4bded4de81153bde1133c534844aeb54e6179.
- RustSec audit run 49431674001: 356 lock entries, 1650 advisories, DB e38d1f9528843c0beafa140dfd9f646e74728dec (last updated 2026-12-14T17:45:40-07:00); zero known vulnerabilities and no reported informational warnings, no ignored advisories. Cargo metadata inventory found 356 packages and only local research package lacked a declared license. Scanner installation itself reported yanked versions serde/serde_core/serde_derive 1.0.229 and pin-project-lite 0.2.17 in its own tool lock; do not confuse scanner lock warnings with candidate advisory results. Manual license review, scanner tooling maintenance, runtime security and full parity remain.
- PR #33 exact head 4f7aea915ae8afc550dd77502a574fcf2cb941ce passed both Node lanes, six custom slot groups (including higher theory allocation and restart), builds and Chromium (49432120741) and documentation (49432120843). Reconciled candidate with main and added local research license declaration; integrated checks pending.

- PR #34 exact head dba22dd1954a360cac81e57da1cf4a43ecaf6e46 passed Node 22/26, nine account test groups (540 retired sessions, 100000-row audit bound and generation overflow), builds, generated consistency and Chromium (49432890312) and docs (49432890243); merged at 3610e0bb7ee9b1445319dee33a89581e42089468.
- PR #33 integrated head 3f5f8b1581bdc749944f18b37dba697d51ccfc8e passed Node/build/browser (49432534238), docs (49432534363), locked Laravel HTTP (49432534746); supply-chain rerun 49432534433 completed with success. Reconcile #34 main into #33 without dropping changes; add release readiness matrix with separate repository, institutional, host and owner gates. No publication or real-data permission. New combined exact-head checks pending.

- Added separate authenticated synthetic capacity workflow and 1/3/5-editor benchmark with 30/150/500 courses, durable contention/restart assertions, export samples and resource evidence; initial CI pending. No runtime or schema change.

- PR #33 exact combined head 3828758adca88658c59210c362daf986d21c7e22 passed product (49433341017), docs (49433341035), locked Laravel HTTP (49433341079) and supply-chain (49433341000); squash merged d339ffc760d8ac4168b0c480d80068b5c26d2bcf.
- PR #35 initial exact head 1289103280a1e5f7e4ebfddcf99da31050a38e16: product (49433849200) and docs (49433849150) passed; capacity (49433849317) failed on stress profile with HTTP 400 instead of 200, operation not identified in original log. Small and medium completed all assertions; measured results preserved. Static review identifies oversized student SVG as likely cause: stress fixture has 200 concurrent lanes and existing width ceiling 24000px. New test computes geometry independently, requires exact guarded refusal and successful student XLSX/HTML and education XLSX, reports operation-specific diagnostics. Other HTTP failures remain failures. No higher SVG cap or data truncation. Corrected CI pending; improved user-facing SVG fallback message, no change to safety bounds.

- PR #35 corrected head e4c48e52a0c2843a65a692d66a5200a677064b3f passed product 49434367280, docs 49434367324 and capacity 49434367285; merged 99c370ce005dadf410ad31bff83ff0d34a60fa3c. All three profiles verified 15 durable commits and 30 expected stale rejections each, restart and full XLSX/HTML. Stress SVG 47504px was explicitly refused at unchanged 24000px ceiling. Cumulative peak RSS 593104 KiB (~579 MiB), including fixture/setup and prior profiles; exceeds proposed 512 MiB service cap in this benchmark process, not proof of actual production memory. No host acceptance.
- Optimize portable planner beam retention and initial demand lookup, avoid second actor reconstruction on authenticated read-only requests; add exact baseline parity/profile, regression and regenerated bundles. CI pending. No new runtime or storage change.
