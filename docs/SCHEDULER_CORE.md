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
