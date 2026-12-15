# Scheduling core (v0.2.0)

The first portable JavaScript engine is implemented in [src/scheduler.js](../src/scheduler.js). It is a read-only in-memory validation snapshot, not an Apps Script deployment or an authorization layer. No production data is used.

## Running tests
Use Node.js 18+ and run `npm test` from the repository root. No third-party dependencies are required. The initial 24 regression checks passed by executing the same JavaScript functions against the synthetic fixture in a JavaScript runtime. Node CLI and GitHub Actions have not yet been run.

## Input
See [synthetic workspace](../examples/synthetic-workspace.json) for the v0.2.0 engine input. The older spreadsheet contract remains a separate draft; the v0.3 [backend adapter](BACKEND.md) maps a supported subset into this model. Input represents one term. Course and slot theory/practical credits must match exactly. Profiles explicitly provide weekdays, working hours, breaks, teaching minutes, and slot segments. Availability must explicitly indicate confirmation; instructor eligibility is represented as an approved canonical-course ID list. Optional room types and availability, workload limits and lock states are supported. Times are local HH:mm. The illustrative days and rooms are synthetic only.

## API
- `createScheduler(workspace)`: deep-copies and validates structural inputs; throws Persian errors for malformed data.
- `validate(candidate, { editId })`: returns `{ok, errors, warnings}` with stable codes and Persian messages. Does not write.
- `candidates(courseId, {day, includeRejected})`: enumerates instructor/day/slot/room combinations. Missing slot templates yield a reason instead of fabricated slots.
- `audit()`: validates existing active sections, including locked/approved sections without treating inspection as modification.
- `timetable()`: sorted active section rows, preserving concurrent sections.
- `demand(courseId)`: required, active, remaining and excess.
- `slotTiming(slotId)`: occupied interval and teaching/occupancy minutes.

## Policies and limits
Instructor and room overlap are tested on half-open occupied intervals, conservatively including breaks. Adjacent confirmed availability intervals can jointly cover the full interval. No global class concurrency cap. Missing rooms/room availability may warn or block according to profile settings; warning-only results are not ready for publication. Workload caps, if provided, are credit totals. Excess demand warns rather than blocks. The core itself still warns that it does not evaluate quality; separate [v0.4 quality and planner modules](PLANNER.md) implement scoring and draft optimization. v0.4 also adds capacity and hard/soft cohort constraints. v0.5 adds explicit alias resolution in the adapter and a signed atomic acceptance contract. Multi-session courses, full input schema validation and live persistence still require work. Snapshot results are not a concurrency guarantee. Approval and actor permissions must be enforced by the future service. Do not use the core or current Sheets prototype for official scheduling yet.

## Next
Follow [MVP priorities](MVP.md): finish the basic practical workflow before multi-session and advanced optimization. Use only confirmed slot templates or clearly labeled provisional draft templates; do not infer unknown one/two-credit closing times.

See [backend integration](BACKEND.md) for the adapter and guarded write path. Complete missing mappings, verify deployment and real concurrency, and confirm institutional timetable and evaluation rules before live use.


## Explicit scoped teaching policy and unified draft constraints — #109
Exact main `a6075505518e42947fdb6edac90a299e2cdcadce`; independent #130/#131 report/external branches preserved. Migration 000017 adds immutable revisioned per-context synthetic timing policy and immutable session evidence. Explicit exact day/occupied interval, ordered theory/practical teaching segments and all declared gaps/breaks, integer hundredth credits × configured minutes/credit checked without rounding. Policy applies to complete delivery component per physical session (split delivery into explicit components; no arbitrary start or inferred breaks). All context files and workspace/term/policy pins, audit, no active draft reinterpretation on change. In configured contexts manual commit and automatic preview/apply require explicit eligible/available teacher, exact component/template, known credit cap if configured, enforce known credit cap counted once per physical component, optional complete direct six-weight score threshold (never estimates), and hard explicit cohort links across distinct courses; soft conflicts retained as evidence against base, no inferred label conflict. Unknown policy retains old provisional draft behavior. No official institutional/workload/publication approval; synthetic only. Existing optimizer bounds and one session per complete component remain explicit; soft pair ranking/diagnostics and full report projection, actual negative/recovery tests and private institutional qualification still required. Historical docs selective. No real data/deployment or new dependencies. Exact new CI pending.


## Integrated explicit teaching policy qualification — #109
Reconcile prior candidate `2b7d702f39458feb651cebac3b2149d90bf3f162` with merged #110 main `ad134b9c84b28ce7aafa9d802c136b965ae01e11`; [external-review exact Rust CI](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49625911204) passed and issue closed, dashboard 14/25. Preserve external coordination tables/routes/process and policy migration 000017; add actual disposable policy journey for exact fractional 150+50 credits, 125 teaching vs 155 occupied minutes, declared break and arbitrary-time denial, measured quality vs missing/low, credit cap independent of occupied cap, explicit hard cohort and soft warning, same component duplication, deterministic manual/auto preview/apply and stale/foreign denial. Report adds only teaching segments/minutes, not internal quality/cap/provenance; student and education bridge display exact segments. Verify restart and authenticated encrypted restore with session retirement. Index explicit cohort links for bounded planner comparisons; correct flaky migration privacy hash substring. Policies remain synthetic-only and conservative complete-component sessions, no approved policy or publication, no live data. Exact combined CI pending. Remaining: soft conflicts between newly proposed sessions should be surfaced/ranked, baseline revalidation after quality/instructor edits, combined #130/#125, independent institutional acceptance and full historical docs.
