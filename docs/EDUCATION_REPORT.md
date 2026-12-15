# Education-office semester report

## Purpose and confidentiality
The owner supplied a private administrative example and requires a separate education-office submission in addition to the student weekly timetable. The original remains in private Drive only. No source document, real rows, instructor names, real program codes, private links or extracted operational data may enter the public repository. All examples here are fictional.

## Report contract
Header: semester title, major, degree, track, program/group code, department head full name; optionally revision, date and approval status. A4 landscape, repeated table header, right-to-left Persian layout, readable columns, page numbering and approval/signature area. Page numbering and multi-page print fidelity must be verified before release.

The fifteen logical columns, in RTL reading order:
1. Row number.
2. Notes.
3. Official course title (exact syllabus wording).
4. Official equivalent course title (exact syllabus wording).
5. Equivalent course type.
6. Equivalent program code.
7. Credits (allow theory/practice breakdown and fractional values).
8. Main course capacity.
9. Equivalent course capacity.
10. Instructor family name.
11. Instructor given name.
12. Exam date.
13. Exam time.
14. Class weekday.
15. Class time.

Support multiple offerings within a logical row, and multiple equivalents/individual capacity allocations per offering. Preserve zero capacity separately from unknown/blank. Do not silently split display names or infer official codes, equivalence type or exam dates. Distinguish aliases from confirmed administrative equivalence; do not assume common titles prove equivalence. Support unresolved instructors, dates/times, optional exam for practical classes, intersession status, cross-department reservations, entry-year restrictions and free-text administrative notes. Preserve source evidence as private reference, not as official rules: historical time ranges may violate currently configured timing rules; never promote historical times to defaults.

## Implementation and remaining work
- `src/education-report.js` builds a draft from the full authorized term snapshot, includes demand not yet assigned, renders explicit 15-column print HTML with multiple equivalent subrows and optional detailed metadata. Supports fractional credit display at the report layer; the existing scheduling core still needs a fractional-credit audit before actual scheduling use.
- The current export UI accepts report header fields and downloads a draft HTML for browser Save as PDF. Missing names, capacities and examination information remain blank (display name fallback is not split). Per-class detail entry/persistence is implemented in the multi-term demo/local workspace; per-program scope, actual approval, repeat-page numbering/print QA remain outstanding. Native editable administrative draft XLSX is now implemented in source and both adapters, with browser download coverage passed in run 49415447296. The separate student export already has XLSX/image source.
- `examples/education-report-demo.html` is a synthetic standalone report, with no actual data. Use it for print QA; do not substitute it for official approval.
- The draft cannot be presented as approved; no evaluation or account details included. All report-specific fields that become persistent must use existing permission/audit rules.

The XLSX contains an RTL metadata sheet and 15-column editable data sheet. Each offering/equivalent is a separate physical row with the logical row number repeated; do not sum repeated main capacities across equivalents. Unknown capacities remain blank; zero is numeric. Draft status is explicit. No formula cells or assessment fields. This is not a final approved official layout; check actual Excel/print and persisted details before release.

## Per-class editor (local/multi-term synthetic)
Select a registered class, load its details, enter capacities, official equivalent rows, exam date/time, names and notes, then save. Use zero only when capacity is actually zero; blank is unknown. Dates are user-supplied text, not independently validated calendar dates; time uses HH:MM. Names are not split automatically. If both name fields are blank, the report falls back to the existing instructor display name. Reports remain drafts; pending unassigned rows and header metadata are not persistently edited by this increment. A changed instructor/course suppresses prior details until reviewed; cancelled classes retain their stored details but are excluded from the report. Catalog reuse does not copy them. Archived terms are read-only. Domain audit records before/after and the actor. Local persistence uses the existing transactional store; legacy backup v1 stays supported, and records with details use backup envelope v2. Apps Script remains a guarded single-term synthetic pilot without this editor. No real records or production deployment; CI pending.

## Saved draft header (local/multi-term synthetic)
The six header inputs are prefilled from term-scoped persisted metadata. Save explicitly to reuse them on later visits/restarts; unsaved edits affect only the current export. Both HTML and XLSX use saved defaults with explicit one-off overrides. Archived term metadata is read-only; catalog reuse does not copy headers. The local adapter checks snapshot revision and records actor/before/after in private history. Backup envelope v3 is emitted if headers exist; v1/v2 remain readable. Apps Script remains per-export only. No official report approval, pending-row editor, actual print/Excel sign-off or real-data release. CI pending.

## Pending demand draft defaults
For an unassigned course, save notes and proposed capacity per remaining class (zero is distinct from unknown). The same course default is rendered on each currently pending row; not a sum or an individual offering ID. Existing class allocations, student outputs, instructor and time are unaffected. A new assignment consumes one pending row and does not inherit defaults. If remaining demand becomes zero the record remains in history/storage but is not rendered; if it reappears for the same credit signature the default is shown again. Changed credit signature suppresses old metadata pending review. Archived terms cannot edit; catalog reuse excludes defaults. The v4 domain envelope is emitted only when pending defaults exist; v1–3 remain readable, older versions reject v4. No SQLite schema change. Separate per-offering editing, exam/name/time defaults and official approval are not implemented. PR #31 exact head 5caf82a44f613a33c77d76bcd6708520b8ef5885 passed Node 22/26, both builds, generated consistency, baseline, seven pending-education checks and Chromium ([run 49430562751](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49430562751)); merged at c3fea2ec2fd7bcec365693133dce072d98ba4ccc. Actual print and Excel acceptance remain.

## Print smoke and operational recovery follow-up
Integrated candidate adds an actual Chromium PDF generation smoke using 120 fictional pending rows, verifies 15 columns, RTL, repeated-header CSS, more than one PDF page and landscape page geometry. It does not certify repeated headers on every rendered page or physical paper/Excel appearance, page numbering, or approval. Paired encrypted recovery now exercises v4 pending defaults with account identity. Integrated CI pending.

PR #30 integrated exact head 8c456fbfc4bf12876b49a75704fa49932241bdfc passed Node 22/26, both builds, Chromium (49431149832: five-page A4 landscape PDF, 120 fictional rows, 15 columns; eight coordinated recovery groups including v4), locked Laravel HTTP (49431149505), native (49431149514) and docs (49431149615); merged at 7eced1674ad790f7855f1977980541eada51ffa5.
## Completeness review and bounded export
HTML and XLSX metadata now show unresolved allocations, assigned draft/provisional offerings, unknown main capacity (zero is not unknown), incomplete assigned name/exam values and equivalent rows containing blank fields. Counts are observations, not approval or a requirement to fill optional exam fields. No additional data columns, academic rule, persistence change or student exposure. Report builder indexes active sections and approved aliases by course; identical ordering and semantics retained. At most 3000 expanded physical rows across offerings/equivalents for both formats; oversize reports fail before unbounded generation. Test source added; CI pending. No physical print/Excel acceptance claim.

PR #32 exact head 2664d3893be66f7d2e1750bd5727917545a868d8 passed Node 22/26, 27 education report checks, generated bundles, Chromium five-page PDF (49431673879), documentation (49431673829) and Rust candidate supply-chain review (49431674001); merged at d8b4bded4de81153bde1133c534844aeb54e6179. Physical print and Excel acceptance still open.

## VC-010 reference re-review
Private historical Word reference re-read through authorized Drive. Main/equivalent titles, different credit variants, fractional theory/practical split, separate capacity allocations and cross-program notes reinforce the existing report contract. Model one physical offering and distinct academic participation links; preserve exact official title/code/type, credit and capacity per link, no duplicated physical metrics. Existing fractional display alone does not qualify scheduling arithmetic. No source rows/names/private links published. See [consolidated offerings](CONSOLIDATED_OFFERINGS.md).

## VC-011 output priority and visual acceptance
Reference-matching editable XLSX is the first mandatory education-office output. Its printable sheet must closely reproduce the private Word reference's 15 columns, grouped capacities, official header, RTL layout, restrained beautiful typography, repeated headers, A4 landscape one-page-width readable print area, long titles, multipage and signature/page number handling. User can convert XLSX to PDF; direct PDF download deferred, not a substitute or V1 gate. Independently deliver high-resolution weekly student PNG scoped to major/degree/term. Actual Excel and print visual comparison privately required. See [full acceptance](EXPORT_AND_BRAND_ACCEPTANCE.md).

## Scoped report bridge candidate
Authenticated, revision-pinned scoped report snapshot candidate: one selected file, exact workspace/global-term/file revisions, read-only archived access, active offerings and sessions only, explicit component participation, bounded response, no-store. Separate education/student allowlists exclude approval provenance, private evaluation, account and audit fields; student projection excludes other-file identities and seat allocations, and skips sessions not linked to the selected file. Unbound historical session coverage remains explicitly unknown. Pure Node adapter reuses existing XLSX and SVG generators; education retains one logical group with session/equivalent rows, exact main/equivalent credits, zero vs blank, pending/unknown demand, unsplit names and blank unavailable codes/exams. Student preserves parallel groups, selected course names/credits, component sessions, provisional grouping and overlap lanes, including 24:00, without inventing teaching segments. Tests exercise actual synthetic HTTP response piped to existing generators in pinned Node CI, workbook ZIP/RTL/15 columns/literal cells, scope/denial/stale/archive/cancel exclusion, student privacy and SVG. No schema or new runtime dependency; no production endpoint, PNG rasterization, visual/physical Excel acceptance, institution-approved header/degree metadata or executable service. Draft output only. Exact CI pending.
Preflight exact main 95c35da195818a3a1ab09c847a58f94f18560504; checked AGENTS/current handoff/requirements/TODO/decisions/evidence, VC-009/010/011/013/016, private-reference handling, existing report/brand/quality/security guidance, export code, exact scoped schema/authorization/session/offerings and workflow. Historical long corpus selective, not exhaustive; isolated non-authoritative increment only.
