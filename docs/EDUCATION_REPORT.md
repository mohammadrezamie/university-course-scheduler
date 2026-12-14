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
- The current export UI accepts report header fields and downloads a draft HTML for browser Save as PDF. Missing names, capacities and examination information remain blank (display name fallback is not split). Per-offering detail entry/persistence, per-program administrative report scope, actual approval workflow, native XLSX export for the administrative report and repeat-page numbering/print QA are outstanding. The separate student export already has XLSX/image source.
- `examples/education-report-demo.html` is a synthetic standalone report, with no actual data. Use it for print QA; do not substitute it for official approval.
- The draft cannot be presented as approved; no evaluation or account details included. All report-specific fields that become persistent must use existing permission/audit rules.
