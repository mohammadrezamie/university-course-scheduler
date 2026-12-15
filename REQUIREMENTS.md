# Product requirements

Current product contract. See [PROJECT_STATE.md](PROJECT_STATE.md) for implementation and verification status; the current prototype is not production-ready. Backend durability and security take priority while basic UX and performance remain release gates.

## Release priority
Iran-accessible ordinary use is mandatory; do not rely on an unavailable or prohibited external service for login, runtime or data. The recommended candidate is an already authorized managed host, subject to resource and network preflight. The owner confirmed Vahedchi (واحدچی) Version 1 is this initial scheduler; DarsChin is the future full-product successor and should incorporate the mature scheduler as its department-manager module after initial release. Preserve existing storage IDs and require tested migration and feature parity before cutover. Any subsequent application replacement requires a verified data migration contract and recovery. No purchase or live deployment without approval. See [transition decision](docs/IRAN_ACCESSIBLE_TRANSITION.md).

Apps Script remains an optional fallback only if full functionality, ordinary Iran access and safety are verified; the primary candidate is the isolated self-hosted service. Premium Persian UI and measured performance remain required. Preserve the existing portable core and local reference implementation. The platform choice remains conditional on identity, durable atomic writes, quota and recovery evidence; do not silently weaken requirements or deploy real records. See [Apps Script-first decision](docs/APPS_SCRIPT_FIRST.md).

The owner reaffirmed zero mandatory operating cost and fastest practical first release, followed by safe updates. Reuse existing code and infrastructure where feasible; avoid unnecessary new dependencies or platform work. Do not waive confidentiality, authenticated access, durable writes, verified recovery or basic export correctness. No paid service or live deployment without approval.

See [MVP scope](docs/MVP.md) for the latest user decisions. Prioritize a usable basic workflow over advanced scheduling features; secure deployment and basic Persian UI/export are required before the first practical release.

See [v0.6 user decisions](docs/MVP_V06.md) for the latest optional-rule behavior, default weights, curriculum entry ranges, seven-day continuous timetable and long-term UX requirements.

The owner authorized a read-only DarsChin (Vahedchi) reference review and a one-to-two-day MVP target. See [review and reuse boundary](docs/DARSCHIN_REFERENCE.md). Keep this release standalone and lightweight; no wholesale platform migration.

See [v0.7 functional pilot](docs/PILOT_V07.md): a standalone synthetic UI and guarded single-term demo-only intake are implemented; production/archival and actual deployment remain pending.

See [v0.8 private pilot installation](docs/PILOT_V08.md): synthetic assessment entry/edit and deployment packaging implemented; actual deployment and real intake remain gated.

## Purpose
An open-source collaborative university course scheduler. Administrators enter demand, instructor eligibility and availability, institutional rules, and optional quality assessments. The system supports both guided manual allocation and automatic timetable proposals. Rules must be configurable across institutions and terms.

## Functional requirements
- Maintain canonical courses with stable IDs, course codes, aliases, old/new curriculum equivalences, applicable cohorts, theory/practical credits, and required section counts per term. Equivalence is explicitly confirmed, never inferred from similar names.
- Record an explicit external flag and the source department. Present four operational instructor groups (faculty, visiting/adjunct, teaching assistant, external-department instructors), while keeping affiliation distinct from appointment type.
- Maintain instructors, appointment type (faculty, teaching assistant, visiting/adjunct, unknown), and home department separately. External-department instructors are supported without requiring knowledge of appointment type. Configure workload limits, preferences, and any assignment policy rather than assuming them.
- Store eligible instructor-course pairs and multiple availability intervals per weekday. Preserve original messages privately and mark unknown or unconfirmed times. A single instructor may teach several courses and sections.
- Configure teaching minutes per credit, permitted slot templates by course type, teaching segments and breaks, weekdays, operating hours and exceptions. Initial illustrative profile: theory 50 min/credit; practical 100 min/credit; 12:10–12:40 break. A three-credit theory class may use 08:00–10:30, 10:30–13:30 (break excluded from instruction), 13:30–16:00 or 16:00–18:30. Two-credit theory slots start 08:00–09:40 and 09:40–11:20 and continue by 100 instructional minutes; one-credit theory slots advance in 50-minute steps from 08:00. Arbitrary start times are invalid; the latest permitted end for one/two-credit classes is unknown. The one/two-credit break times are also unknown and independent of the three-credit break. Missing rules are editable, non-blocking for provisional drafts, and must not be presented as confirmed. Store occupied interval and teaching segments separately.
- Allow multiple simultaneous sections with distinct instructors and suitable rooms/resources. A timetable cell must display a collection, not a single class. No arbitrary global concurrency cap; physical capacity and resource rules are configurable when known.
- Manual allocation: select course, show eligible instructor/slot combinations, reasons for exclusion, demand remaining, and live conflicts. Validate again during commit to prevent concurrent editors from creating conflicts.
- Automatic allocation: generate draft proposals using the same validation rules, allow locking existing assignments, compare proposals, and report unscheduled sections and reasons. Never silently violate hard constraints or publish automatically.
- Provide course/instructor/day/cohort views, all concurrent sections, progress dashboard, conflict report, and draft versus approved status. Export a readable Persian weekly timetable for students (course, section, instructor, day, time, credits and applicable cohort/alias; room when known). Exclude internal evaluation and personal contact data; label draft versus confirmed.
- All end-user surfaces must support Persian (fa), right-to-left layout, and Persian labels, forms, messages and reports. Keep internal identifiers language-neutral and stable; retain an English public technical documentation baseline.
- Collaborate with equal operational access for authorized members and protected root account administration, change history, approval and locking. Keep the portable scheduling core; the private Apps Script pilot is an interim synthetic implementation, not the independent account-based target.

## Evaluation and quality balancing
- Collect structured student feedback and other authorized assessment sources with configurable criteria (suggested: clarity, mastery, organization, fairness, responsiveness, learning experience). Initial editable weights are delegated by the owner; response thresholds, source/scale policies and survey process still require authorized configuration.
- Keep quality separate from appointment category and department. Record term/course context, sample count, source, and uncertainty. Unknown or sparse evidence is not a low score. Preserve missing direct course assessments as blank. Compute an overall instructor score from direct course assessments and support a separately labeled estimate for an eligible course with no direct assessment, using evidence from the same instructor's other evaluated courses. No evidence means unknown. Initial weights are delegated by the user and implemented as editable defaults (see v0.6); scale/sample/source policies still require configuration.
- Prefer aggregate scores, restrict raw responses and identifiable data, and provide review/correction. Do not equate satisfaction or grades alone with quality.
- Optimize equitable access to effective teaching across courses/sections/cohorts; avoid concentrating stronger or weaker assessed instructors in one course when feasible. Prefer improving minimum course-level quality and reducing disparities, not deliberately assigning weak instructors to otherwise strong courses. Do not override eligibility or availability. Proposed scoring objective and acceptable thresholds require human approval.
- Never expose named instructor assessments in public repositories or public dashboards.

## Constraint classification
Hard: eligible instructor, confirmed availability, valid slot, no instructor overlap, no double-booked assigned room/resource, explicit workload/authorization limits when configured, locked assignments. Section demand is a target with unmet demand reported; never fabricate a feasible schedule.
Soft/configurable: cohort conflicts (may become hard where specified), spread of parallel sections, instructor preferences, quality equity, workload balance and appointment-type policies.
Availability/room/quality unknowns must be surfaced, not silently treated as confirmed.

## Acceptance criteria for MVP
- Multiple editors can work safely; conflicting submissions cannot both succeed.
- A 3-credit course with a break is recognized as 150 minutes of instruction and 180 minutes of occupancy.
- A 15:00–18:30 instructor is offered the 16:00–18:30 slot in the illustrative template.
- Eight distinct valid instructors may be scheduled concurrently if resources permit; the UI preserves all eight sections.
- A course needing six sections reports two remaining after four valid assignments.
- Aliases do not cause duplicate demand; locked sections remain unchanged by auto-scheduling.
- A low-confidence or absent evaluation is visibly unknown, and quality balance is auditable.
- No real personal data, credentials, or deployment identifiers in public source control.

## Mandatory institutional branding
The user requires all three supplied logos (Artificial Intelligence & Data Analysis Research Center, Islamic Azad University, and Science and Research Branch) in the final user interface and student timetable exports. Preserve the marks and support replaceable institutional branding for other installations. The six-logo footer supersedes the earlier three-logo count. The original three institutional marks are also required in student outputs. Verify reproduction permissions and retain separate trademark rights.

## Simplified team access (historical; scope superseded by VC-009)
All individually authenticated and allowlisted team members have equal operational access within their explicitly granted management workspace(s), including assessment data and file creation. Terms alone are not authorization boundaries. Do not introduce representative/viewer restrictions. Keep a separate protected membership administrator as an implementation safeguard, and keep Google deployment access separate from application membership. Provide searchable read-only change history with authenticated actor, time, operation, record, before and after; retain full logs in private workbooks. Do not expose logs in student exports. App-mediated writes are audited; direct spreadsheet or property edits are outside this guarantee.

## Vahedchin brand (superseding earlier branding count)
The product name is واحدچی (Vahedchi), Version 1 of the unified future product; earlier distinct Vahedchin identity is superseded. All six user-supplied logos must appear in the website footer: AIDARC, Islamic Azad University, Science and Research Branch, Takin, TakinPro, TakinTech. Preserve original imagery and use the exact approved Vahedchi calendar mark. Keep the existing repository name stable. Institutional and partner logo rights remain separate from MIT code; do not imply unverified endorsement. The owner wants substantial bundled changes, not repeated manual Apps Script edits.

## Account-based site and optional academic structure (latest owner decision)
See docs/ACCOUNT_AND_ACADEMIC_SCOPE.md. Public Persian landing; invite-only independent accounts managed by a protected root admin; all active members retain equal operational permissions; audited changes; secure auth and session revocation. Multiple terms, optional majors/degrees/tracks within each term, shared classes and cross-program conflicts, protected historical terms. Student-safe XLSX and SVG/PNG downloads in addition to HTML. User permits read-only selective reuse of compatible skills and code from other owned repositories. Do not copy secrets; other repositories stay read-only except the explicitly authorized reciprocal successor documentation; preserve attribution. Current demo is not production authentication or persistent multi-term storage.

## Independent education-office semester output
Produce a formal Persian RTL education-office report alongside the student timetable, with exact official course and equivalent titles, equivalent type/code, main and equivalent capacities, fractional theory/practice display, separate instructor names, exam date/time, weekday/time, notes and row numbering. Support multi-offering/multi-equivalent rows, cross-department and intersession notes, unresolved fields and pending demand; preserve zero vs blank. Provide A4 landscape print/PDF-friendly layout with repeated headers, page numbers and signature/approval area, and editable XLSX when implemented. Do not infer rules from private historical references or commit actual source/records. See docs/EDUCATION_REPORT.md. Apply the shared owner-approved Vahedchi identity and licensed Persian fonts (docs/BRAND_DESIGN.md).

## Usable-first curriculum handling and durable updates
The owner explicitly defers full curriculum versioning. Support title-only equivalents via confirmed aliases and cohort notes, independent stable IDs for changed credit count/type, added courses and retired courses with zero/no new demand. Preserve historical course/assignment/evaluation records; do not rewrite old loads or merge dissimilar courses. Optional catalog copy on new term must not copy term-specific demand, eligibility, availability, assessments or allocations. Before real-data release require persistent transactional storage, versioned migrations, private backup and verified restore, no silent reset, and audited changes. Prioritize speed and attractive Persian UI without sacrificing data integrity. See docs/DATA_DURABILITY.md.

## Shared host deployment target
The owner reserved `vahedchi.ir` and is preparing the shared host independently. Keep this application and other services isolated: release paths, runtime account, secrets, data, backups, ports, resource limits and deployment decisions. No automatic deployment from GitHub and no change to other projects. Actual domain, TLS, host capacity and Iran access require verification. Synthetic pilot only until recovery/security/real-data gates pass.

## Version 1 and successor release boundary
Version 1 is the initial manager scheduler, not a declaration of stable 1.0 or availability. Domain reserved, not delivered. The same approved logo, VAHEDCHI lockup and product color family are shared; do not substitute old DarsChin main logo or change VACHI identity. Use self-contained assets and preserve existing technical IDs, data schemas, credentials separation and backup compatibility. No automatic release or live migration. See [transition contract](docs/VAHEDCHI_V1_TRANSITION.md).

## Initial manager workflow and later integration
Owner directs rapid maturity of the standalone scheduler, release as Vahedchi v1, and later incorporation as the manager module in full Vahedchi (DarsChin). Preserve all six footer marks across landing, authenticated workspace, sign-in and root administration. Start with an explicitly named empty workspace; do not silently seed records. Missing compatible credit/type slots and provisional rules must be visible; do not invent official academic rules or represent an empty synthetic workspace as production-ready. Preserve engine behavior and tested domain/API contracts for future integration.

Practical/mixed slots may be explicitly authored in synthetic rehearsal with exact credit signature, occupancy, teaching segments and optional declared break. They remain provisional, append-only and term-scoped; no implicit approval, silent alteration of prior classes or invented official timing. Non-synthetic policy requires explicit review.

Education draft header fields must be explicitly saveable per term, preserved in backups and audit, excluded from student exports, never implicitly copied into a new term, and read-only once archived. One-off export overrides must not mutate saved metadata or imply official approval.

## Modern technology and zero mandatory additional cost
Use current security-maintained LTS/stable tools, portable domain contracts, explicit compatibility and measured performance rather than framework churn. Modernize v1 first; keep reusable module boundaries for full Vahedchi. Owner permits beta framework adoption if technically best; exact pinned dependency, security, full parity, capacity, recovery and release approval gates still apply. No unreviewed alpha/beta runtime, paid dependency, unrelated host upgrade or data-loss risk. Maintain six logos, Persian UX, privacy, migration and access constraints. See docs/TECHNOLOGY_STRATEGY.md.

Use a common modular-monolith architecture and language-neutral, versioned domain contracts in both Vahedchi products. Compiled backend candidates (Rust/Axum, Go/net/http, official Laravel Rust/Go) must demonstrate semantics, security, recovery, license and resource gates before replacement; beta framework candidates may be selected for implementation and considered for production only after the documented qualification and owner release gates. Do not fork academic rule semantics or authorize competing writers. See docs/COMPILED_BACKEND_ADR.md.

The common primary backend engineering candidate is Laravel Rust; preserve portable contracts and the verified fallback. Adopt relevant DarsChin skills with attribution and applicable Tekin resource/update principles. Quality and server safety take precedence over a rushed technology decision. See docs/SHARED_STACK_DECISION.md.

## Documentation continuity
Record material decisions and supersessions, exact test outcomes, outstanding gates, migration and rollback in the repository and reciprocal successor record. See docs/DECISIONS.md and docs/EVIDENCE.json. Do not equate merged source with live deployment or put private data in public records.

Pending education drafts may store term/course defaults for notes and proposed per-class capacity, without implying an allocation or transferring fields automatically to newly assigned classes. Preserve credit signature and history, archive guard, unknown vs zero, student privacy and backup compatibility.

Report completeness review must expose counts of unresolved assignments and blank administrative fields without treating optional exam/equivalence information as mandatory or marking approval. Zero capacity is known, not missing. Bound expanded export rows consistently and preserve 15 data columns. Rust candidate advisory and license checks must be reproducible and independent of the working Node product.

Custom provisional theory slots for 4–20 credits may be explicitly authored in synthetic rehearsal, without replacing existing 1–3 credit patterns or historical slots. Expose compatible-slot coverage by credit signature, not scheduling or institutional approval. Keep exact minutes, audit, revision, archive, and backup safeguards.

Account mutations must preserve recoverable audit/generation bounds, reject atomically at limits and revoke affected sessions after durable commit. No automatic history truncation. Read-only account listing remains available at the audit limit.

Use the release-readiness matrix to distinguish synthetic repository evidence, independent acceptance and live authorization; no gate may be waived merely to reach version 1. See docs/RELEASE_READINESS.md.

Capacity evidence must include bounded synthetic authenticated HTTP reads and same-revision concurrent durable writes, exact one-winner/stale-rejection behavior, retained actor and restart state, fixture and response sizes and resource measurements. No live host load test or fixed performance claim from CI.

Oversized student images must refuse safely with actionable Excel/HTML fallback, without silently truncating classes or raising resource caps. Capacity tests distinguish expected size refusal from unexpected HTTP errors and require complete alternative output.

Resource optimization must preserve full proposal ranking and expansion semantics relative to the reviewed baseline, stable first-seen ties, validation and actor-bound ticket/write semantics. Read-only reuse must not bypass authentication, revision checks or role restrictions. No shared private cache or raised resource cap.

Immutable scheduler indexes must preserve exact ordered validation/candidate/audit results and edit exclusions. Public timetable results must not mutate private snapshots. Resource evidence must distinguish client/fixture benchmark overhead and per-profile process peaks from actual service headroom.

Service resource measurements must isolate the service process from fixture creation and load generation; report peak memory/CPU, workload and correctness separately. Proposed resource ceilings are not proof of cgroup enforcement or actual shared-host acceptance.

Keyboard navigation must preserve focus after panel changes, allow direct skip to workspace, expose semantic table headers and scroll regions, and support narrow screens. Synthetic screenshot/keyboard/reflow checks do not imply complete accessibility certification or owner visual acceptance.

Owner quality-first reaffirmation: do not sacrifice security, maintainability, accessibility, correctness or measured resource use for an earlier v1. Prefer qualified modern shared technologies based on exact evidence; Laravel Rust remains the primary implementation candidate, Node the preserved reference/fallback, not an automatic release choice. Isolated storage qualification must preserve global revision, archived-term guard, server-derived actor and atomic before/after audit; production session, migration and recovery are separate gates.

Every candidate feature-specific Cargo.lock must be committed, checked against its observed qualification digest, and scanned independently for advisories and license inventory. Missing or changed locks fail CI; no silent resolution or acceptance of unreviewed dependencies.

Rust account candidates must deny legacy direct bearer fixtures, require server-issued expiring generation-bound sessions for domain transactions, limit failed login attempts durably, and commit account audit, mutation and revocation atomically. Root is protected; members have equal operational access. No session secret or verifier in account listings or audit. Research bearer transport is not production browser authentication.

Browser session candidate must use opaque host-only Secure HttpOnly SameSite cookies, never return the session token in JSON, enforce a trusted exact origin and JSON POST contract without relying on client-supplied Host, rotate on successful re-login and revoke on logout. Deny bearer fallback; prevent caching successful private responses. Verify CSRF denial and cookie behavior on actual HTTPS before release.

Account list requires authenticated root but no target username; account mutations require a valid target username. Preserve permission and input-denial tests.

Offline protected-root recovery must require exact existing active root ID and previously observed generation, never create/promote an account, preserve domain and member credentials, atomically rotate root verifier, increment generation, retire all sessions and record distinct offline-operator audit within shared bounds. No online recovery endpoint; production requires verified paired backup, stopped writers and private OS operator authorization.

Rust recovery must authenticate a bounded versioned logical snapshot before accepting it, preserve stable identities, archived terms, revisions and both account/domain audits, exclude session secrets and transient throttle state, reject unsupported or inconsistent records and never overwrite populated destinations. Restore is isolated, atomic and reconciled exactly before activation. Production operator, key custody, retention and full-schema acceptance remain mandatory.

Shared API contract changes must be versioned and tested with the same fictional behavior corpus on the Node reference and candidate Rust runtime. Preserve UTF-16 text limits, Persian normalization, leading-zero codes, server-derived actor, global revision and atomic rejection. Do not equate structural JSON Schema with full domain validation or a research endpoint with a production contract.

Migration preflight must validate and reconcile original records without writing any destination, refuse unknown/unrepresented data, distinguish global revision from header-only history, and preserve original identity/audit/order and journal evidence. Counts are private; no credential/verifier/session or private content in reports. Import stays blocked until full mapping and independently verified isolated reconciliation.

Academic registry mutations must share domain revision and atomic audit, preserve archived terms and at least one active term, allow optional program classification, retain original IDs and reject ambiguous legacy metadata. Backup schema changes must preserve prior authenticated snapshots or fail closed; no automatic live migration.

Course identity is scoped by term, never derived from title or display code. Preserve leading zeros and separate theory/practical credits, do not auto-merge different credit signatures, and retain immutable historical data. Catalog writes share revision and audit ceilings with academic/header writes; archived data is read-only. Research create-only candidate does not yet provide full edit or alias workflow.

Instructor records are term-local stable identities separate from login accounts; preserve appointment, department, external status, and nullable credit cap (unknown is not zero). External instructors require origin department. Mutations share global revision and audit bounds; archived terms are read-only. No automatic merge by display name or account creation. Research create-only slice is not complete instructor management.

Course aliases must reference an existing canonical course in the same term and record explicit chart, review status and entry labels. Unreviewed/rejected aliases never resolve; ambiguous approved chart mappings and canonical-ID collisions fail closed. No equivalence inferred from titles or credit types; entry labels are descriptive until cohort filtering is explicitly implemented. Archived mappings are read-only; preserve history and older authenticated backups.

Planning input writes must reference canonical same-term course/instructor IDs; preserve explicit review status, nullable priority, nonnegative demand with absence distinct from explicit zero, bounded same-day minute intervals and original before/after actor audit. Use global revision and atomic transactions, reject archived/stale/unknown references. No automatic assignment or approval; recovery must reconcile all planning history to current records and accept only explicit supported older schemas.

Faculty input screening must be read-only and revision-pinned, clearly partial, and never presented as assignment validation. Confirmed eligibility, union coverage and known one-course minimum credit cap do not prove room, existing load, conflict, cohort, slot or quality acceptance. Preserve unknown demand/cap and explicit zero.

Timing profiles must be explicit, term-scoped and provisional until institutional approval; never invent minutes, days, breaks or room policy. Custom practical/mixed and 4–20 theory slots are append-only, preserve exact credit signature and teaching/occupied intervals, obey day bounds and declared breaks, and never approve arbitrary lower-credit theory slots. All timing changes share revision/audit; recovery reconstructs current records and rejects inconsistent timing even in authenticated envelopes.

Resources use stable term-local IDs and explicit type; capacity null is not zero, expected enrollment is positive or unknown. Explicit reviewed room availability is independent of instructor availability. No implicit booking or resource approval. Every resource mutation shares global revision, audit and archive denial; recover only when history and current state reconcile.

Provisional section writes must validate under the same authoritative global revision and writer transaction, across the full term, never a program-filtered view. Use occupied half-open intervals, confirmed eligibility/presence, exact credit signature and accumulated load; enforce configured resource/capacity rules. Preserve cancelled sections and audit. Explicitly report missing demand and unchecked cohorts/quality; a research draft is never final approval. Input changes require revalidation; restore retains historical drafts rather than silently deleting or approving them.

Revalidation must exclude only the inspected draft from its own counts; conflicts still span the whole term and all other active drafts. Bounded pages are pinned to one global revision and stale cursors require restart. Changed inputs may invalidate drafts, but never silently delete or approve them. Shared behavior evidence must compare actual runtime hard-error codes, not only isolated formulas.

Lower-credit theory previews derive only from an explicit term profile, keep exact teaching and occupied intervals, skip all declared breaks and remain provisional. Preview IDs are not authoritative persisted assignment IDs. No manual low-credit custom-slot bypass; forward migration and validated generation are required before allocation.

Selected generated low-credit theory slots must be persisted only by server reconstruction from the immutable profile and deterministic ID, never by arbitrary manual times. Preserve existing slot/section/audit rows during forward migration with foreign keys enabled and reject illegal legacy low-credit rows; reconstruct generated segments during recovery. No institutional approval or live migration implied.

Draft edits, cancellation and lock/unlock require both workspace revision and section revision, preserve stable IDs and exact before/after audit, deny locked edits/cancellation until explicit unlock and deny cancelled/archived mutation. Lock is not approval and does not exempt revalidation. Recovery must replay transitions and preserve older unlocked records with original audit bytes.

Cohort constraints require explicit same-term program/cohort and canonical course identities. Compare different courses with shared hard/soft policies across full-term occupied intervals. Hard blocks, soft warns, none/pending never imply a constraint. Known rules do not prove complete coverage. Changed policy requires revalidation, not automatic alteration or approval. Preserve exact actor/history and recover current rules without deleting historical drafts.

Candidate search must bound evaluated combinations per request, pin to one revision and declare pre-screen scope, total and continuation. Do not equate one course's feasible candidates with globally valid or optimal proposals. Candidate reads never reserve or mutate; commit revalidates authoritative state. Do not rank using unapproved or missing quality evidence.

Multi-course previews must be revision-pinned, audit existing active drafts, bound initial search and expansions, enforce virtual additions against each other and existing records, preserve unknown demand, report unmet and limited status, never claim optimality or quality rank without evidence. Proposals are advisory, not reserved or persisted; real writes require fresh validation.

Batch proposal apply must accept an explicit bounded selection at a fresh global revision, verify authorization and active term, revalidate existing active drafts and each staged addition, refuse unknown or exhausted demand in automated additions, and commit all section rows, revisions and audit events atomically or none. Client preview identifiers and diagnostics are not authority. Preserve locked drafts; no automatic approval.

Competing authenticated batch writers at the same revision must have at most one complete winner. Recovery must preserve every committed row and its actor/revision history, reject stale replay, and never restore old active sessions. Test with synthetic independent accounts and a fresh restored workspace.


## Mandatory V1 workspace isolation (VC-009, owner decision 2026-12-15)
Root creates independent manager workspaces and grants named managers and representatives. Both have identical operational permissions within the grant, including creating and maintaining independent planning files; support at least 200 per manager as a test workload, not a cap. One manager may cover multiple majors, degree levels or tracks and may be granted multiple workspaces. Explicitly coordinate shared courses/offerings in authorized files without duplicate physical classes; unrelated files and alternative scenarios remain independent. Record exact private actor, scope, timestamp, entity, action and before/after changes for root, manager and representative, atomically with mutations. Enforce isolation across every server route, export, history and recovery; no implicit global member access. See [full requirement and proposed implementation model](docs/WORKSPACE_ISOLATION.md), [#66](https://github.com/mohammadrezamie/university-course-scheduler/issues/66). Existing single-workspace research is not qualified for multi-workspace release.

## Mandatory consolidated offerings and documentation preflight (VC-010)
Preserve distinct academic identities for changed credit/type and chart versions while permitting explicitly reviewed shared physical offerings across entry cohorts/programs. Each participation link retains official title/code, curriculum applicability, credit signature and allocated demand/capacity; physical occupancy and actual teaching load counted once. Differing credits/types require explicitly reviewed delivery coverage and additional components where needed, no invented equivalence or shortened class. Exact fractional credits required end-to-end before real use. External course responsibility/reservations separate from instructor appointment/affiliation; four operational categories, unknowns preserved, no quality proxy. Preserve 15-column report and scoped student output; no private reference data published. Complete documentation review before each coding increment. See [consolidated offerings](docs/CONSOLIDATED_OFFERINGS.md), [#68](https://github.com/mohammadrezamie/university-course-scheduler/issues/68).

## Owner acceptance VC-011: consolidated classes, exports and brand
Explicitly allow institution-approved shared delivery across entry cohorts, degrees (including undergraduate and graduate together), majors/programs and combinations, despite differing titles/credits. Preserve distinct academic identities, approved coverage and separate capacity allocations; no automatic equivalence or implicit cross-workspace access. An approved common delivery need not have additional sessions if institutional coverage permits. V1 requires two distinct outputs: beautiful editable reference-matching 15-column education-office XLSX, A4 landscape print-ready for user PDF conversion; and high-resolution student weekly PNG by major/degree/term, continuous seven days with parallel groups and side-by-side overlaps, student-safe fields. Direct PDF may be added later; Word export not required. Exact Vahedchi product mark in header and footer plus six original partner/institution marks in footer on all routes, premium accessible RTL. See [full acceptance](docs/EXPORT_AND_BRAND_ACCEPTANCE.md).

Manager progress projection must be authenticated, term-scoped, bounded by stable course identity pages and pinned to one revision; reject stale continuation. Count active, locked and cancelled drafts separately; absent demand remains null, explicit zero remains zero, remaining and excess nonnegative or unknown. Read archived terms without changing history; counts never certify feasibility or final approval. Existing single-workspace projection is synthetic evidence; production must enforce VC-009/010/011 scope and consolidated physical/academic allocation semantics. See [premium UI journeys](docs/PREMIUM_UI_JOURNEYS.md) for visual acceptance.

## Motion and animation acceptance (owner, 2026-12-15)
V1 must include beautiful purposeful animations and polished microinteractions, with short, interruptible, nonblocking transitions, accurate status and server-confirmed feedback, accessible reduced-motion alternative, no exposure of prior scope content and no adverse interaction/layout shift. Actual visual and browser evidence required; no new animation dependency without measured justification. See [motion design](docs/MOTION_DESIGN.md).

First native motion/footer candidate must preserve the existing Node/offline/Apps Script reference, test normal and reduced-motion including runtime preference changes, immediate keyboard focus and interruptible navigation; exact brand asset and six partner marks verified in source/footer. Full scope-aware UI, actual visual and performance acceptance remain mandatory.

Workspace scope research candidate uses per-workspace revision and independent file revisions; root chooses an explicit scope, manager/representative grants are equal operationally, read/list/write/history rechecks active membership transactionally. Scope-bound cursors are not credentials; foreign or stale access denied. Legacy global revision and term-local IDs require explicit reviewed mapping; no production adoption of an in-memory experiment. See [contract candidate](research/workspace-scope/README.md).

## Backend-first delivery order (VC-012)
VC-012 (owner, 2026-12-15): backend and infrastructure first. Finish and qualify all required functional workflows, secure scope/identity, consolidated offerings, scheduling correctness, transactional storage, recovery, migration and the two actual output generators before discretionary frontend redesign, aesthetic polish or additional animation. Preserve working UI, existing branding, accessibility and regression tests; make only minimal functional UI changes needed for end-to-end verification or safety. Premium visual quality and motion remain mandatory before V1 release, but follow backend functional acceptance. No premature release, deployment or relaxed security gates.

Legacy scope migration must require an explicit mapping of each complete legacy term store to exactly one target workspace/file before any split is considered. No default grants inferred from account role, name or historical activity. Bind plan to exact source revision/checksum and account lifecycle metadata; preserve original archived state and source history bytes. A plan is neither authority nor import permission.
