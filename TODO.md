# Roadmap — active work only

**Owner directive (VC-017):** Every merged development stage must close at least one real bounded delivery issue. Select or split an open issue with testable acceptance before implementation, use `Closes #N` in the PR body, require exact-head green relevant CI and full issue acceptance, then verify actual closure and update the live dashboard and parent checklists. Keep incomplete preparatory work draft or integrate it into a larger PR. Do not inflate progress with trivial issues or close umbrella/release gates for isolated research. The owner tracks live GitHub issue state rather than PR count. See [live issue dashboard](https://github.com/mohammadrezamie/university-course-scheduler/issues/120).

**Owner clarification (VC-016):** No release deadline, calendar date, countdown, duration estimate or delivery-time promise for V1. Achieve the complete owner-approved V1 scope as quickly as feasible at the highest quality; do not omit required features or waive any acceptance gate for speed. Prior proposed two-day targets are superseded. Report completed, verified work, actual blockers and the next substantial implementation increment, not a projected completion time.

Current handoff: [PROJECT_STATE.md](PROJECT_STATE.md). Product scope: [REQUIREMENTS.md](REQUIREMENTS.md). Exact verification: [evidence ledger](docs/EVIDENCE.json), [changelog](CHANGELOG.md). Historical task lists remain linked in [handoff history](docs/HANDOFF_HISTORY.md). Keep issues open until all acceptance evidence exists; do not reopen passed incremental CI as a separate task.

## P0 — safe first usable private release

VC-016: execute the [integrated V1 delivery packages](docs/V1_DELIVERY_EXECUTION.md) in substantial continuation increments; combine related P0 integration tasks, not disconnected micro-checkpoints. Existing issue acceptance and backend-first sequencing remain mandatory.

- [ ] [#68](https://github.com/mohammadrezamie/university-course-scheduler/issues/68) VC-010 consolidated offering foundation (same-workspace draft participation/capacity passed #82; draft teaching-context and interval conflicts passed #83; scoped teacher rules passed #84; course demand/progress passed #85; integrated scoped automatic preview/apply passed #87; lock/cancel/replanning passed #88; exact delivery-component coverage passed #89, component-bound sessions passed #92, multi-component draft bundles passed #93): course/chart identity vs physical offering/participation, institution-approved cross-cohort/degree/major sharing, explicit credit/type coverage, exact capacity reconciliation and fractional credits, external requests and instructor group separation, allocation reconciliation, scoped audit/restore and 15-column/weekly export acceptance. Coordinate with #66 before schema/API work. Full advanced curriculum graph remains deferred.

- [ ] [#66](https://github.com/mohammadrezamie/university-course-scheduler/issues/66) Workspace isolation (VC-009; mandatory first): global root-published terms automatically visible to all authorized teams; root and scoped manager representative invitation/revocation (VC-013); equal manager/representative file operations; 200+ files per term acceptance, no fixed file quota; explicit shared offering/independent scenario model; exact private actor audit, scoped authorization, revocation, migration and recovery, RTL workflow. Isolated workspace-scope contract qualified in memory; explicit whole-term ownership mapping preflight passed; persistent scoped Rust term/representative/file create/list qualified (#77); existing-account grant and file lifecycle/history passed (#78); next invitation/account lifecycle and scoped recovery, full row/identity/audit mapping and scoped routes and consolidated offering integration. Complete security boundaries before executable service adoption; all dependent release gates remain open.

- [ ] [#1 Transactional storage and versioned migrations](https://github.com/mohammadrezamie/university-course-scheduler/issues/1): [delivery #104](https://github.com/mohammadrezamie/university-course-scheduler/issues/104): executable single-writer candidate passed #123; #104 closed; atomic apply qualified in research; executable audit, stale/rollback/restart; full synthetic Node→Rust migration with reconciliation and preserved IDs; no live overwrite.
- [ ] [#2 Invite-only accounts](https://github.com/mohammadrezamie/university-course-scheduler/issues/2): root-only global account lifecycle passed #90; scoped offline root recovery and encrypted stopped-file restore passed #91; production browser/TLS/proxy/cookie/CSRF behavior, constant-time credential verification and scoped rate controls, startup/session revocation, offline root recovery and independent security review. Keep root-only global account/manager administration; implement scoped manager representative invitations/revocation (VC-013).
- [ ] [#3 Multi-term planning and intake](https://github.com/mohammadrezamie/university-course-scheduler/issues/3): complete input edits and alias review, program/cohort coverage, exact Unicode/identity mapping, optional catalog reuse, institutional timing/quality policy, private course evaluation (shared weighted scoring corpus passed #80; scoped catalog/manual intake passed #81), direct/overall fallback, parallel-group quality balance and future student aggregate-source contract (VC-015), full authoritative planner integration (bounded scoped template preview/apply passed #87 and lifecycle/replanning passed #88; exact delivery-component coverage candidate in CI; component-bound sessions passed #92; multi-component bundle candidate, official component/load and full validation remain open). Preserve all prior records; no automatic equivalence inference.
- [ ] [#4 Education and student outputs](https://github.com/mohammadrezamie/university-course-scheduler/issues/4): VC-011: scoped revision-pinned snapshot and existing XLSX/SVG bridge candidate awaiting CI; reference-matching print-ready editable education XLSX first (15 columns, grouped capacities, private visual/print review), independent high-resolution weekly student PNG by major/degree with parallel groups and true overlaps; direct PDF deferred; no invented missing values.
- [ ] [#5 End-to-end and release readiness](https://github.com/mohammadrezamie/university-course-scheduler/issues/5): course-progress read model qualified in single-workspace research; expand scoped planner parity, medium/stress and multi-editor measurements, integrated exact-head tests and release artifact. Explicit runtime choice and reviewed non-synthetic guard; no full-term claim from bounded preview.
- [ ] [#7 Production recovery and release](https://github.com/mohammadrezamie/university-course-scheduler/issues/7): independent protected backup file/operator tools, retention, key custody and stopped-writer restore/root recovery drill; same-workload runtime comparison, ArvanCloud host/CDN, vahedchi.ir DNS/TLS, private-cache bypass, Iran accessibility after V1 and separate authorization (VC-014); separate owner/institution/operator release decision.

- [ ] Review pinned Rust dependency/license texts/notices and scanner tool-lock warnings; rerun fresh advisories before integration. Compare complete authenticated plan/export service under identical workload against Node reference; SQLite first, PostgreSQL only if measured need. No arbitrary beta upgrade or new dependency.

## P1 — after backend functional acceptance (VC-012)

VC-012 (owner, 2026-12-15): backend and infrastructure first. Finish and qualify all required functional workflows, secure scope/identity, consolidated offerings, scheduling correctness, transactional storage, recovery, migration and the two actual output generators before discretionary frontend redesign, aesthetic polish or additional animation. Preserve working UI, existing branding, accessibility and regression tests; make only minimal functional UI changes needed for end-to-end verification or safety. Premium visual quality and motion remain mandatory before V1 release, but follow backend functional acceptance. No premature release, deployment or relaxed security gates.

- [ ] [#6 Persian UX, branding and performance](https://github.com/mohammadrezamie/university-course-scheduler/issues/6): incremental typed API/domain boundary and accessible RTL React/TS/Vite/Tailwind client, preserve current offline/App Script path, exact Vahedchi header/footer mark plus all six original footer logos; after the P0 backend functional gate, implement [premium visual journeys](docs/PREMIUM_UI_JOURNEYS.md) in stages with authorized scoped APIs; first native motion/footer candidate passed; implement remaining [motion acceptance](docs/MOTION_DESIGN.md) with reduced-motion fallback and real interaction/browser checks; actual screen review, keyboard/reflow, WCAG 2.2 AA and LCP/INP/CLS targets; measured asset/interaction and service cost. Isolated builds; no host-wide upgrade or new mandatory costs.


## P2 — after MVP

- [ ] [#8 Advanced curriculum versioning](https://github.com/mohammadrezamie/university-course-scheduler/issues/8): explicit curriculum revisions/entry rules, sophisticated equivalence and migration only after core usable release. Future full Vahedchi successor integration after verified mapping/parity and cutover/rollback.

## Completed incremental checkpoint (not issue closure)

- [x] #55–#58: draft lifecycle/revalidation, theory preview and generated allocation, schema 11→12 migration and recovery.
- [x] #59–#60: edit/lock dual revision, cohort constraints, schema 13→14 migrations and recovery.
- [x] #61–#62: bounded single-course candidate pages and selected-course multi-proposal preview, 25 locked groups and two-course shared outcome. Exact evidence in current handoff.
- [x] Previous Node synthetic durability, accounts, education/student outputs, isolated service profile and accessibility checks remain verified in their recorded scope. No production authorization.

- [x] #64: 27 locked tests; atomic explicit additions, second-event rollback, competing sessions, exact recovery and stale replay. Full runtime acceptance remains open.

- [x] #65: 30 locked research tests, populated 500-course/500-draft page traversal, reconciled exact head passed and merged. Numeric performance and scoped integration remain open.

- [x] #72: native motion/footer, Node 22/26, browser and documentation/contract checks passed and merged. Full visual acceptance remains open.

- [x] #73: in-memory scope contract, two Node lanes, 202+2 files, cross-scope denial/revocation/audit/rollback, docs passed. Actual authenticated persistent integration open.

- [x] #75: explicit ownership plan on actual synthetic legacy snapshots; both Node lanes and docs passed. Import remains blocked.

- [x] #77: isolated persistent scoped Rust global term, invite/revoke, 205 same-term files and reopen; 31 locked tests and docs passed. No production qualification.

- [x] #78: 32 locked tests, scoped file lifecycle/multi-workspace grants/private history/reopen and docs passed.

- [x] #80: shared 15-case/13-query weighted quality contract passed Node 22/26, locked Rust 33/33, pilot and docs; pure scoring only.

- [x] #81: persistent scoped catalog and manual evaluation, exact six weights, fractional credits, authorization/audit/reopen; 35 locked tests, Node scoring contract and docs passed.

- [x] #82: scoped draft consolidated participation/capacity, exact credits, denial/rollback/reopen; 36 locked Rust tests and docs passed.

- [x] #83: scoped teaching contexts, instructor/room/offering conflict checks, capacity, physical occupied minutes, denial/rollback/reopen; 37 locked Rust tests and docs passed.

- [x] #84: scoped eligibility/availability, occupied-minute cap and unchecked drafts; 38 locked Rust tests and docs passed.

- [x] #85: demand/progress, shared and repeated-session counts, correction/audit/reopen; 38 locked Rust groups and docs passed.

- [x] #87: 39 locked Rust groups and docs passed; integrated two-course/four-group preview/apply and quality balance, second-session rollback/reopen, draft only.

## Release gate

All repository, institutional, operator and owner gates in [RELEASE_READINESS.md](docs/RELEASE_READINESS.md) must be satisfied. Keep missing inputs visibly provisional. Never load real data or change live host before explicit approval. Avoid unrelated parallel work; preserve tested fallback.

- [x] #107 scoped stopped-writer encrypted recovery and root rotation passed and merged; operator approval remains separate.
- [x] #106 synthetic historical migration on copy: exact source/target readback, scoped archive, stable crosswalk, rollback and encrypted recovery passed; merged and issue closed. See current handoff.
- [x] #108 merged and verified; #120: 13/25 deliveries closed at that merge. [CI](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49622659627).
- [ ] #105 secure invitation/acceptance: independent review remains outstanding; reconcile after current main.

- [ ] #112/#113 scoped report metadata, print-ready XLSX and PNG; exact CI and private visual review required.

- [ ] #112/#113 printable OOXML, actual offline PNG and dense daily fallback with scoped metadata regressions; inspect exact CI artifacts and private acceptance before merge.

- [ ] #112/#113 integrated actual report recovery, capacity/explicit group parity, exact new CI and protected visual acceptance.

- [ ] #112/#113 first artifact inspected: XLSX structural checks passed, weekly PNG clipping found and repaired; exact new pixel CI and private visual review remain required.

- [x] #110 merged and verified; #120: 14/25 deliveries closed. [CI](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49625911204).
- [ ] #112/#113 combined with #110; exact combined checks and protected acceptance outstanding. Corrected seven-day PNG inspected; 390px channel view requires zoom or daily detail.

- [ ] #112/#113: exact prior report artifact inspected; aggregate PNG budget, actual overlapping image and card pixel checks added. New-head CI, private Excel/print and device acceptance and combined teaching-policy integration remain required.

- [ ] #109/#112/#113 combined candidate: both process journeys, report metadata and explicit teaching intervals, actual combined workbook/PNG and backup; exact combined CI and private acceptance required.


### Combined delivery: mobile student image option
The inspected previous weekly PNG is complete, but its seven-column phone preview at 390 CSS pixels needs zoom. The candidate renderer now offers an explicit `format: "mobile"` option: seven day-separated, 420 CSS-pixel-wide (840 physical pixels at 2x) pages, with up to eight complete cards per page, including empty weekdays. Weekly remains the default. Both modes use the same authorized student snapshot, exact event-count and pixel checks, seven footer assets and cumulative output guards. The candidate adds actual overlapping-class mobile rendering and a 390-pixel channel preview regression. This is a supplementary renderer capability, not a connected production download UI or a substitute for private device/print acceptance. New exact-head CI remains required.

- [ ] #111: actual 205-populated-file and five-editor planner candidate, five parallel groups, diagnostic counts, rollback/race and captured process measurements; exact CI and comparable Node workload/full-term coverage remain open.


Workload correction: exact head `9fc272fb9b3047030a97f0e75e27d84640ac8f48` [CI 49632462603](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49632462603) passed all 44 locked Rust groups, prior actual report/teaching/recovery journeys, but new process workload failed on login HTTP 429 rather than 200. The fixture originally made 21 sign-ins across restarts in a single persisted 20-login/minute legacy research window. Reduce reauthentication to actors actually used at each restart (13 total), preserving all five-editor preview, two-writer race, rollback and restart assertions; do not change production or candidate throttle. Diagnosis is based on exact log and source, not a confirmed new pass. New exact CI required.

- [ ] #105/#114: integrate invitation lifecycle, browser authentication and all scoped planning/report/workload journeys; combined exact CI and independent review remain required.

- [ ] #111: competing-template demand-budget correction and atomic preview/apply regression; exact CI and full workload qualification required.

- [ ] #111: exact integrated 205-file/five-editor baseline passed; full 205-file independent-context planning, common Node reference audit, measured comparison and scaled recovery candidate added; exact new CI required. Joint cross-context resource booking and full service parity remain open.

- [ ] #114: bounded authorized workspace/term/membership/context/offering discovery and real HTTP coverage; integrate browser workflow and exports after exact CI.


### Integrated workload evidence and bounded recovery follow-up
Exact candidate `9cbfa24ee0ef3034f593a1105f1be4a961a13f0b`: [actual locked Rust and process CI](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49635420090) passed 47 groups, including the competing-template reservation correction, browser HTTPS and all integrated journeys. Node, docs, header, inventory and [supply chain](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49635420354) passed; draft issue-link skipped. Actual synthetic debug full-term workload scheduled 205 files in 18 independent contexts, 210 sessions, exact 205-file report readback after restart; 17 preview samples p50 110.19 ms / p95 118.44 ms, max 3,048 expansions, service HWM 62,420 KiB. Common two-course subset: three Rust HTTP proposals passed independent Node audit; both satisfy five additions/zero remaining demand; Node pure-solver median 19 ms versus Rust authenticated HTTP 33.42 ms, different boundaries/objectives, Node minimum quality 78 versus Rust 70 (both mean 80), no quality or service-speed equivalence claim. Full raw store 7,331,840 bytes exceeded the old 4 MiB backup bound: backup correctly denied without output, restart report readback passed, encrypted full-store restore not established. Artifact 16924948030. `8a26d359cb1acad8b483181fbb1d56c33e8d54c9` adds authorized workspace/member/term/context/offering discovery and real HTTP fixture assertions; no full UI claimed. Follow-up candidate shares an 8 MiB raw / 64 MiB envelope cap between offline recovery and operator (unchanged authenticated v1 format), rejects an oversized raw fixture before encryption, and requires actual encrypted backup/verify/isolated restore of the 205-file store, session retirement and exact full report reconciliation; records envelope size and elapsed backup/verify/restore separately. This is a conservative synthetic bound chosen from observed fixture size, not a production quota or proven resource budget. Latest combined exact CI pending; independent security, private academic/export acceptance, full UI, joint cross-context constraints and same-boundary workload comparison remain open. No merge, issue closure, real records, live host change or release.

- [ ] #111/#116: stage and authenticate backup before no-replace publication; exact scaled restore and negative regression CI required.

- [ ] #114/#109: stable-ID scoped draft assignment edit and immutable evidence revision history; actual policy regression and exact CI required.


Exact preceding `27ea32b5d32b2571e60e765e32cbb3ee4971803f` [CI 49637544895](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49637544895) failed Rust compilation: five discovery handlers were visible only to their immediate parent (E0603). Widen visibility only to the scoped module; correct pending invitation display to check issuer's current local manager grant as acceptance does, and remove redundant fixture request. No proof of runtime failure or recovery success from that failed build. Integrated stable edit candidate retains original policy evidence and adds conflict denial after actual auto-apply. Exact successor CI required.

- [ ] #114/#109: authorized teacher-rule read and safe correction across existing active sessions; exact process/recovery CI required.

- [ ] #114/#116: exact evidence table shape and active evidence integrity gate; actual stale-shape process refusal requires exact CI.


## Scaled offline recovery qualification correction — #111/#116
Exact `5de9b7d12a0fbce71eceac921f3a9fb7cecb39ff` [CI 49639069911](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49639069911) passed all 49 locked Rust test groups (including authenticated no-replace backup staging, exact schema and offline PNG), actual HTTPS, migration, catalog, external, invitation, report recovery, revised teacher rules and stable session edit/policy process journeys. The actual 205-file workload then failed specifically on the `backup` child hitting its 20,000 ms debug CLI fixture watchdog (ETIMEDOUT); full encrypted restoration not yet verified. Node, docs, header, inventory and supply-chain CI passed; draft issue check skipped. The operator previously decrypted the in-memory envelope and then decrypted the fsynced stage again. Compare the authenticated staged bytes directly against a separately reread bounded stopped source, retaining exact staged authentication, no-replace link, one-link and fsync checks, source comparison and unchanged v1 envelope/8 MiB raw /64 MiB envelope limits. Remove redundant in-memory decrypt only. For the three explicitly measured large offline fixture commands permit a bounded 120,000 ms watchdog, retaining 20,000 ms elsewhere and terminating timed-out children. Emit separate completion metrics; this changes a qualification watchdog, not the service latency target or proof of performance. Full restore and exact all-report reconciliation still mandatory. Exact successor CI required. #113 independent technical candidate PR #133 on main retains shared report metadata and adds actual weekly/mobile download evidence; #112/#117 approval gates unchanged. Historical documentation selective; no production change or closure.

- [ ] #112/#113/#114: synthetic authenticated download boundary, browser XLSX/PNG/ZIP regression; exact CI, full client and protected acceptance pending.


Attachment hardening follow-up: retain the one-export slot through response finish/close, abort stalled body or already-started attachment at absolute deadline, clear idle upload timeout after complete bounded input, verify every downloaded multi-PNG archive entry CRC. Extend actual browser test to hold a real render after the first authorized snapshot, refuse a concurrent export (503), revoke the active manager grant via the real scoped service during rendering, require second authorization to refuse any attachment (404), and reconcile post-revocation report revision before restart/restore. Exact CI required. This is a local synthetic boundary; independent production gateway and resource review remain open.


Add a dependency-free fast Node HTTP boundary regression to both existing Node lanes: exact XLSX bytes, bounded malformed/oversize/header/cookie denial before upstream, wrong scope/cache response refusal and second-snapshot revision-change/revocation denial. Mock upstream only in this fast test; actual Rust/HTTPS Chromium attachment integration remains a separate required CI journey.


Actual assignment/rule correction fixture now injects an append-only audit failure after a valid edit or rule change, checks HTTP 500 and exact complete report/policy/rules/readback unchanged, confirms no extra immutable evidence or session revision on disk, then removes only the synthetic trigger before encrypted restore. Exact CI required.


## Merged student PNG and verified complete encrypted term recovery
PR #133 exact `44a18c1a174e6e56db42974a0ffe1720f78f0b2e` passed [43 locked Rust groups, actual HTTP/process and Chromium download](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49639977251), [issue linkage](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49641152757), Node, docs, header and inventory. Downloaded artifact 16928270695; archive CRC, eight exact download SHA-256/lengths and decoded PNG dimensions verified; inspected 4128×2950 overlapping weekly, 840×1644 mobile day, seven complete mobile pages, 390/1440 channel view and dense 12-card fallback. Merged main `5bbb03b23c36696d3ca52786b75cd6d3c1eebeb0`; #113 actually closed. Main evidence-only successor `219fa4e69d52428376f0d55b351a17be7907eb6f` updates authoritative docs. Dashboard #120 now 15/25 closed, 10 open. No private institutional/physical-device/print approval or publication permission.
Exact `c1b8f600a8b0baa23758ec154572eda51256a6dc` [CI 49640703009](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49640703009) passed 49 locked Rust groups, actual HTTPS auth, migration, catalog, external, invitation race, report, edit/rule/policy, and all 205-file workload journeys. All 205 files / 18 independent contexts / 210 sessions recovered into a separate authenticated store; old sessions retired; exact all-report hashes matched. Actual debug raw source 7,364,608 bytes, envelope 39,961,928 bytes; backup 13,441 ms, verify 6,223 ms, restore 6,400 ms. 17 full-term previews p50 160.25 ms / p95 168.77 ms, peak service RSS 62,796 KiB; five-actor 15 previews p95 263.25 ms, concurrent apply 106 ms. Same common two-course constraints both engines complete demand, but Node reference minimum quality 78 vs Rust 70, mean 80 both; Node pure-solver median 23.24 ms vs Rust authenticated HTTP 51.87 ms, not equivalent measurement boundaries. Node, docs, inventory, header and supply-chain CI passed; issue workflow skipped draft. No production capacity or speed claim.
Reconcile current `6f02c5a3617df8245478fb7f0bbe85866275de19` with actual main `219fa4e69d52428376f0d55b351a17be7907eb6f` using both parents; retain identical common report metadata migration, newer abortable renderer and actual authenticated attachment/revocation boundary, all existing auth/teaching/workbook/rollback/recovery fixtures. Preserve merged actual two-overlap download regression in its own disposable store test in addition to the prior workbook-specific recovery and authenticated attachment tests. Add back merged group/scope and wrong-audience checks in shared bridge. All other changed main source paths are already included or deliberately extended by this combined candidate. Exact combined CI required, cross-context semantics, quality ranking alignment/full same-boundary performance, independent review and institutional gates remain open. No new issue closure, deployment or real data. Historical docs selective. #130 remains draft historical parallel evidence; do not merge independently.

- [x] #113 merged via #133; technical output verified. Private institutional #117 and XLSX #112 remain open.
- [x] Scaled synthetic offline backup/verify/restore and all-report reconciliation passed at exact c1b8f600; repeat combined CI after reconciliation.

## Functional browser integration candidate — #114
Add disposable Persian RTL manager/representative browser intake, authorized discovery, file/course/instructor creation, exact decimal credit and nullable demand, revision-pinned report read, stale/revoked scope clearance including unsaved inputs, and actual weekly PNG/XLSX downloads using the existing authenticated attachment handler (not a competing proxy). No persistent browser token storage. Synthetic HTTPS Chromium journey exercises stale concurrent demand write, reselect, actual report/download and revocation/logout. The rest of the teaching UI, evaluation forms, archive/history and mobile UI remain outstanding. Exact successor CI required; no production host or approval claim.


## Operational browser scheduling controls — #114
Build on exact `49359a3e187128a89c04d50d85d2be1ee06120a2` functional synthetic browser candidate. Add private six-weight evaluation read/save, explicit local group creation and component declaration, room/context creation, teacher eligibility/availability/cap read/save, explicitly entered synthetic theory/practice minutes and gap with two selectable timing templates, manual assignment, bounded preview with immutable client-held plan and explicit apply, stable-ID edit/lock/unlock/cancel, read-only actor history, archive confirmation and mobile download. Existing exact revision pins, no-store, same-origin cookies, stale/denied clearing and attachment handler retained. Deliberately refuse writes to multi-file contexts/shared offerings in this limited browser editor until full coordinated-file pin UX is implemented; inspect shared summaries without claiming full shared workflow. Policy form is a narrow one-course signature/two-template rehearsal, not general policy authoring or approval; more complex existing teacher rules cannot be rewritten through simplified controls. No new dependency/schema or host, no real records. Actual browser fixture expansion and exact CI required. Private institutional, security, full shared UI, broader policy/pagination, premium visual acceptance remain open. No merge or closure.


Actual browser journey candidate now drives evaluation, group/component, context/rules, explicit policy, manual create, lock/unlock/edit, preview/apply clone, weekly/mobile/XLSX downloads, history, cancel and archive via UI rather than direct fixture writes; asserts exact policy evidence, stable ID/revision, complete demand and post-archive read-only report. Full exact CI pending. Single-file editing limitation and institutional/security gates unchanged.


Exact preceding `49359a3e187128a89c04d50d85d2be1ee06120a2` [CI 49642912770](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49642912770) passed all 49 Rust groups and actual HTTPS attachments, migration/catalog, external, invitation, report and merged overlap regressions; process stopped before browser/workload due to a test fixture opening the stopped policy database read-only and then attempting CREATE TRIGGER. Fix only that disposable fixture connection, keeping actual runtime read-only protections unchanged. Additional simplified editor safeguards: cannot overwrite existing policy with a narrow two-template form or rewrite complex teacher rules; switching offering invalidates preview. Exact successor CI required. No closure or production claim.


### Functional browser pagination candidate — #114
Revision-pinned independent catalog, demand, offering and session pages now expose first/previous/next navigation, with return-to-first controls for workspace/term/file discovery. Missing demand on a different loaded page is explicitly distinct from unknown demand. Successful page changes clear transient proposal/evaluation/rule/selection state; stale pages fail closed. Added actual HTTPS Chromium regression with 51 synthetic courses, independent demand/catalog navigation and concurrent revision denial. No new dependency or server schema; exact candidate CI pending. Full coordinated multi-file editor, independent security and academic acceptance, and production release remain open. No issue closure claimed.


Bind browser evaluation saves to the actually read pair and revision; disable interaction during requests, invalidate old preview when changing offering or group count, and correct UI fixture selection so reading an evaluation/rule is not inadvertently invalidated by reselecting it. Preserve all revision-pinned pagination from exact 97192d49b6b4ed6e1e49fde443c373fe02cb4599; no claim that its head includes these later changes. Exact browser CI required.


### Explicit two-file browser coordination candidate — #114 / #68
Adds authorized, revision-pinned peer file/course discovery, separate main/equivalent draft participants and seat allocations, shared teaching context and explicit equal-credit common component configuration. Manual session create/edit/lifecycle sends exact participating file pins; no automatic equivalence or publication. Different credit signatures require the existing full component model, and shared rule/policy/optimizer editors remain open. Real Chromium fixture creates a two-file draft group, exact capacity and one physical session, checks both student projections. Syntax checks pass; exact combined CI pending. Reviewed current scope, consolidation and affected Rust contracts; full historical document review incomplete. No schema/dependency change, merge, issue closure or production authorization.


### Explicit unequal-credit coordinated planning — #114 / #68 / #111
Two-file browser candidate accepts a user-confirmed positive common theory/practice signature, computes separately linked residual components without rounding or inferring equivalence, and retains server exact-coverage checks. New context-wide create-only teacher rule and component-signature teaching policy controls, exact full-context pins and single-target shared preview/apply acknowledgement validation when the offering covers the complete two-file context. Real Chromium fixture: 1 theoretical vs 1 theoretical + 0.5 practical, explicit common 1 theoretical, separate practical, checked teacher windows, exact synthetic policy, two planned sessions, one vs two student-visible sessions. Syntax passes; combined CI pending. Existing policy/rule correction, arbitrary larger/multi-target contexts, approved academic coverage and independent security remain open. No schema/dependency change, merge, issue closure or production authorization; relevant contracts reviewed, historical corpus incomplete.


### Staged multi-target planning and exact differential revisions — #114 / #111
Follow-on to exact `2f7c862d8add6aee01a1e3ad0647be541af85cfd`, staged separately to preserve running #132 CI. Browser can select up to 12 explicit current-file targets in one context and preview existing completion or clones together; all authorized active context file pins and each offering's participants are read at the same revision. Apply computes exact per-file increments from physical sessions and unique clone targets, validates each returned assignment, and clears on malformed acknowledgements rather than assuming equal increments. Optional third shared policy slot supports actual mixed local/shared multi-target browser regression: three sessions across A/B, A revision +3 and B +2, correct per-file student projections. Syntax validation only at creation; exact combined CI and full historical documentation review pending. No new schema/dependency or release approval. Merge only after #132 predecessor results and full acceptance; no issue closure claimed.


### Staged safe rule correction and policy extension — #109 / #114
Existing rule editor reads the exact current instructor/context, displays every existing eligible link and availability window, permits only explicit removals and explicitly selected offering additions, and sends full context revision pins. Existing timing policy can append a shifted copy of an explicitly selected template without altering original templates, credits, breaks, cohort links or cap/quality settings; server rejects active-session policy reinterpretation. Chromium source extends staged mixed local/shared planning with policy revision/readback before planning and rule correction after planning, preserving all links/windows. No official policy approval; general replacement and cross-context scheduling remain unqualified. Syntax checked; exact process CI pending. Historical documentation review incomplete; no merge or closure.


### Exact predecessor CI and browser correction
[Exact `2f7c862` CI 49645608848](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49645608848): locked Rust migration/HTTP tests, Node, docs, header, inventory and supply-chain passed; real process passed auth, attachments, report/policy and 205-file/18-context/210-session encrypted restore with exact all-report readback (7,450,624 raw bytes, 40,201,332 envelope; backup 8,494 ms, verify 3,914 ms, restore 4,071 ms). Five-editor preview p95 175.36 ms; independent full-term contexts p95 114.71 ms, no joint cross-context or production performance claim. Full process failed in Chromium because selecting the same instructor again unconditionally disabled the shared-rule save button. Bind the read key explicitly; invalidate only on a real instructor change, and assert same-selection remains enabled in actual Chromium. Exact combined successor CI required. No merge or closure.


### Staged education metadata browser workflow — #112 / #114
File-local revision-pinned metadata read/save for official header, offering/exam/group, explicit equivalent links, session given/family names and pending course notes/capacity. Stable IDs, unknown versus zero, leading-zero identifiers, existing record revision and stale identity confirmation are preserved; no automatic split of names or inference of equivalence. Actual Chromium fixture enters synthetic header/exam/names/pending metadata, verifies office-only data excluded from student projection and exact zero. The server remains the authorization and validation boundary; print and independent institutional acceptance are not implied. Staged without disrupting c805dae CI. Syntax checks pass; new browser run and full historical documentation review pending. No merge, issue closure, production or real data.


### Staged downloaded XLSX and stale metadata qualification — #112 / #114
Added independent bounded STORE ZIP central/local directory, entry CRC and exact pinned workbook parts comparison to actual browser download test; checks 15-column print structure, repeated titles, page footer, literal values and office-only fields. Synthetic workbook artifact captured from real UI download when CI runs. Added committed deterministic client transport regression (27 requests) for record revision, stale confirmation, exact equivalents, zero/leading-zero and malformed ack; invokes before browser process. Extended actual browser fixture to require explicit stale session-name review after lock/unlock and read-only archived report. Report controls inert during requests. Syntax checked; exact integrated predecessor still running. Private physical print/Excel and institutional approval remain outstanding; historical corpus not fully reread. No merge or closure.


### Staged scoped rules acknowledgement correction and fast contract lane — #109 / #114
Exact backend review found create/change teacher rules returned workspace/file revisions but not termRevision, which strict multi-file browser adoption requires. Add the actual authorized term revision and publicationAllowed:false to successful rule responses, retain exact revision validation (no client relaxation), and assert it in existing Rust HTTP test. Committed deterministic browser client regression exercises two-file rule create and correction and refuses a missing term acknowledgement. Dedicated parallel dependency-free JS contract job executes syntax/report/rule regressions early without replacing native Rust/process/Chromium acceptance. Staged without disrupting c805dae running CI. No schema/dependency or release changes. Relevant source reviewed, full historical corpus incomplete; exact native CI pending.


### Exact integrated predecessor result and reconciliation
[Exact `c805dae` CI 49646999427](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49646999427): 49 locked Rust tests and Node/docs/header/inventory/supply-chain checks passed; actual HTTPS attachments, reporting, policy and 205-file / 18 independent-context / 210-session encrypted restore with exact all-report readback passed (raw 7,409,664 bytes, envelope 40,254,096; five-editor p95 164.11 ms, independent context p95 103.74 ms). Full process failed waiting for shared-rule save success status, after prior same-selection fix. Actual server response omitted termRevision, explaining strict browser rejection; corrected server response in staged successor. Committed report (27) and rule (33) mock requests pass on exact staged client; missing term acknowledgement fails closed. Browser timeout now emits only synthetic expected status, status state and recent route/status (no request payloads). Reconcile staged branch into #132 after predecessor completed, then require fresh combined native, contract and real Chromium CI. No issue closure or production claim.


### Staged executable synthetic package qualification — #114 / #116
Exact allowlisted package contains debug Linux x64 binary, browser source, export adapters, local brand/font assets and notices, lock, verification and actual browser-journey runner. Compare every source file with the tested Git tree, reject dirty tracked checkout, record tested commit, per-file SHA-256/size/mode, reject extra files/directories/symlinks and unexpected manifest fields. No DB, key, credential, account, fixture output, environment config or arbitrary directory copy. CI builds only after full native/process success, extracts archive, verifies exact contents, exercises the full real browser journey against the extracted binary in fresh disposable storage, and uploads tar plus checksum only on success. No production installer, signing, live host approval or dependency-license acceptance. Node/Playwright pinned to existing reviewed candidate; CI reuses installed Playwright. Historical corpus not exhaustive; syntax checked, package runtime qualification pending. Keep 9cf75b0 CI undisturbed.


Candidate package verification also checks executable ELF header on extraction. Dedicated filesystem regression covers exact manifest allowlist, extra entries/dirs, missing file, symlink, corrupt bytes, unsafe mode, malformed metadata, forbidden publication and mismatched executable, wired into fast contract lane. Test-only fictional bytes; actual binary/extracted Chromium qualification remains separate.
