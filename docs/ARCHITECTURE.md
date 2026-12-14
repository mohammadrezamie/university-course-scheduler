# Proposed architecture (prototype stage)

## First delivery
Google Sheets as collaborative data store and review surface; Google Apps Script as validation, transaction-like write service and UI layer. Design a platform-independent scheduling core with explicit input/output schema. Evaluate a solver (e.g. CP-SAT) later; integration/runtime/hosting are undecided. Apps Script alone does not run native Python solvers.

## Prototype workspace
Two native Persian Google Sheets workbooks were created with synthetic data, separating scheduling (17 tabs) from restricted evaluation (3 tabs). See [draft contract](../schema/workspace-v0.1.json) and [synthetic fixture](../examples/synthetic-workspace.json). No real deployment identifiers are stored in the repository. Dashboard counts were verified by readback. Formula expansion, full schema validation and access controls remain open. A standalone [scheduling core](SCHEDULER_CORE.md) implements first-pass validation and candidate enumeration; it uses a v0.2 engine input. The [v0.3 backend](BACKEND.md) provides a Persian Sheets adapter and transactional service contract plus an undeployed Apps Script integration. Actual deployment, complete schema mapping, access and concurrent-write guarantees remain pending. Persian UI labels are distinct from language-neutral internal IDs. Direct spreadsheet editing is not safe for operational assignments.

The [v0.4 automatic planner](PLANNER.md) adds capacity and cohort constraints, assessment aggregation, and bounded draft proposal search. The server source includes an admin-only proposal endpoint and v0.5 signed atomic acceptance source; actual deployment remains pending. See [proposal acceptance and aliases](PROPOSAL_ACCEPTANCE.md).

## Logical entities
| Entity | Key fields |
|---|---|
| Terms | id, label, status, rule_profile_id |
| Courses | id, code, name, theory_credits, practical_credits, course_type |
| CourseAliases | course_id, alias, curriculum, equivalence_status |
| Cohorts | id, curriculum, entry_group |
| CourseCohorts | course_id, cohort_id, conflict_policy |
| Demand | term_id, course_id, required_sections |
| Instructors | id, display_name, appointment_type, department_id, optional workload_limit |
| InstructorCourses | instructor_id, course_id, eligibility_status, preference |
| Availability | term_id, instructor_id, weekday, start, end, confirmation_status |
| RuleProfiles | id, timezone, operating_days, credit_minutes, policies |
| Slots | profile_id, slot_id, weekday or day pattern, course_type, occupied_start, occupied_end, teaching_segments |
| Rooms | id, type, capacity, availability |
| Evaluations | instructor_id, term_id, course_id optional, criterion_id, aggregate, sample_count, confidence |
| EvaluationCriteria | id, scale, weight, minimum_sample, source |
| Sections | id, term_id, course_id, instructor_id, slot_id, room_id optional, state, locked, revision |
| AuditLog | timestamp, actor, action, entity_id, revision |

Use stable IDs and normalized rows, not comma-separated lists as primary storage. Time-of-day is local institutional time; use explicit timezone and numeric minutes internally. Overlap uses half-open occupied intervals [start,end), with teaching segments stored separately. Confirm whether break occupancy can be released before implementing exceptions.

## Workflow
1. Input demand, instructor eligibility/availability, rules, and optional evaluations.
2. Enumerate valid course-instructor-slot candidates and explain rejections.
3. Manual assignments and solver proposals share a validation service.
4. Save using lock + re-read current state + validate + write + audit. All authoritative writes must pass through the service; direct sheet editing can bypass validation, so protect assignment ranges and restrict editors appropriately.
5. Produce views and approval/export; proposal generation must not overwrite approved data.

## Security and deployment
Private restricted spreadsheet(s) for operational information; separately restricted evaluation/raw-response storage (sheet tabs alone do not provide confidentiality from spreadsheet editors). Public code and synthetic examples only. No credentials, real IDs, personal data or private sheet links in Git. Review role access and deployment execution identity before go-live.
