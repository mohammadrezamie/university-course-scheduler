# Teaching commitments and assignment priority (VC-020)

## Bounded automatic swap suggestion increment

From one selected unlocked draft session, consider at most eight other active selected-file sessions with equal policy-template shape and different timing. Swap only exact slots, preserve both instructors/rooms/components/offerings, ask the atomic preview endpoint for each, and choose commitment-improving then lower-warning valid result. Recheck pinned scope after search, show tested and available counts, keep operator confirmation mandatory, and discard review on edit/cancel/scope change. No global search or guarantee of feasible alternatives. Exact browser regression source covers a suggested two-session swap without writes, followed by explicit manual swap. New CI and academic acceptance pending.

## Multi-session browser editor increment

The selected-file complete weekly board can now stage explicit changes for 2–8 unlocked sessions with instructor choices from active context files, rooms and day/time. A preview shows old/new assignments, commitment outcome and unresolved checks; changing any field or canceling invalidates confirmation. Apply uses the frozen request and validates every returned session and file revision. Browser regression source covers a two-session swap, preview/cancel and input invalidation. This is not automatic search, global scope or academic approval; exact CI pending.

Owner clarification, 2026-12-17. Mandatory V1.0.0; #168 is child acceptance of #109/#111. No real instructor identities or evaluation values in this document. This specification is not a claim of completed implementation.

## Separate inputs

- Eligibility: course list a teacher can teach. Availability: windows where the teacher can work. Neither implies any required group count.
- Confirmed commitment: manager-confirmed exact group count for a stable instructor/course identity in a term/context, with flexible placement or explicitly fixed day/time slots. May be assigned to any appointment category. Record actor, revision, rationale and state (active/released); authorization follows existing manager/representative scope. Preserve history. Do not silently drop, exceed or reassign a commitment. Confirmed slots are constraints, not just scoring preferences.
- Existing locked manual allocations: preserve until explicit authorized release/edit. Count matching physical groups against commitments once, not every theory/practical component. Shared courses, multiple teachers and component assignments require explicit counting semantics before release; prevent duplicate fulfillment.

## Solver and editor contract

Hard safety and academic constraints (eligibility, availability, conflicts, room, credits, approved policy) remain. A confirmed commitment does not authorize an impossible or unsafe schedule. Model it as an exact constraint, show fulfilled/remaining count and specific blockers when infeasible, and prevent a falsely complete status. Reserve confirmed obligations before discretionary allocation; explicitly surface competing commitments or insufficient demand. The user must authorize any change.

For discretionary choices, faculty outranks visiting and assistant when otherwise feasible for the competing teaching assignment. Visiting and assistant are the same priority tier. Compare weighted ratings within a tier, including faculty; no arbitrary default for missing ratings. Distinguish direct measured evidence from estimates. If comparison is unavailable, show why and allow authorized human decision. Unknown appointment is unresolved, not faculty or visiting/assistant: automatic candidate generation rejects it with an explicit `appointment-unresolved` diagnostic until an authorized manager records a known appointment. Coverage and global resource tradeoffs must be visible. The first implementation increment uses complete physical-group coverage and minimum coverage first, then maximizes faculty component assignments, then soft cohort conflict and existing globally comparable quality objectives. This is a bounded global preference, not yet full course-specific priority or commitment fulfillment; the owner did not prescribe exact global tie-breaks. Do not claim completion until mixed-priority/partial-evidence cases qualify.

Manager and authorized representatives can add, change, release and review commitments and edit proposed/accepted draft assignments. After each relevant edit, cancellation, availability/eligibility or policy change, automatically re-evaluate affected sessions and commitment counts from current revision; surface affected rows, reasons and repair alternatives. Reject impossible hard-invalid writes or explicitly flag invalid drafts; no silent automatic reshuffle. Repair requires explicit confirmation, protects unrelated/locked sessions and uses revision checks. Do not approve a final schedule with unresolved hard violations.

## Data and tests

Add an additive versioned migration, scope and reference constraints, audit trail, no implicit conversion of legacy eligibility into commitments. Verify restart, backup/restore, migration and stale/unauthorized edits. Keep private assessment details out of student projection. Test three-group exact, one infeasible group, confirmed nonfaculty vs faculty, two faculty by rating, visiting/assistant by rating, missing rating, fixed/flexible time, demand/workload conflicts, manual change and automatic deficits, concurrency, locks, and shared/multi-component counting. Use synthetic fixtures only. Private institutional approval remains separate.

Existing evidence: appointment field, course-weighted ratings, eligible course list, windows, occupied cap, locked sessions and policy revalidation endpoint exist. Full continuous revalidation, confirmed counts and commitment-aware planning remain outstanding. First priority ranking and tests are source-only until exact CI.


## Persistence implementation increment

The additive migration 2026_12_17_000018_teaching_commitments and scoped read/save APIs store exact counts and optional fixed slots independently of teacher rules. Slots identify a 1-based group ordinal, allowing multiple nonoverlapping fixed meetings per group or partially flexible groups. Zero count is an explicit release with retained revision/history. Existing rules remain nonbinding. Saves require scoped write access, current workspace/term/file/commitment revisions, eligible course and fixed-slot availability; overlapping fixed promises for the same teacher across courses are refused. Demand/workload and actual fulfillment are not yet solved or automatically revalidated. `solverEnforced=false` and `publicationAllowed=false` remain explicit. Existing synthetic stores are not implicitly upgraded by the runtime; reviewed upgrade/backup procedure and tests remain required. Shared group counting and UI integration pending.


## Automatic solver increment

The candidate counts each distinct physical offering in which the instructor teaches a linked course at least once (not each session). A shared offering may count for each linked course and participating teacher; this participation interpretation is provisional pending private academic review of split teaching. Fixed ordinal slots must all belong to a distinct matching physical group, via injective matching. Exact counts and fixed matching gate automatic preview/apply, with deficit/excess diagnostics, and unchanged hard resource constraints. Ranking considers excess and deficits before discretionary objectives. Bounded search and explicitly selected targets can fail to find an applicable plan; this is not proof of infeasibility, and a commitment outside the selected targets may require broadening the plan. Manual edits and continuous revalidation are not yet enforced. Exact native/browser CI pending.


## Editor and current schedule review increment

The scoped Persian browser editor reads the selected instructor's eligible and previously recorded courses, writes exact counts and optional fixed meeting rows, or explicitly releases the selected record with confirmation. Current session first-page responses include full-context commitment review independent of pagination; refresh after successful edits displays deficits/excess/fixed matching. This is diagnostic and does not automatically repair or approve invalid drafts. Browser and exact native CI pending.


## Targeted time-repair increment

The existing read-only edit preview now simulates the proposed replacement for one active session against all current commitments. The browser excludes recommendations that worsen any individual remaining/excess count or fixed ordinal match and prioritizes improvements within each bounded page. Existing scoped revisions, lock refusal, resource constraints and explicit confirmation remain. This is not a global repair solver; direct manual edits are still draft operations and review after refresh remains essential. Exact CI and actual fixed-slot HTTP/browser regression pending.


## Continuous schedule review increment

The first session response now includes a context-wide review of current teaching eligibility, availability, occupied minutes, physical overlaps and (when evidence is current) credit, direct-quality and cohort policy. Missing rules/limits or stale policy evidence are explicitly reported; the entire policy review is incomplete if any active evidence is stale. No automatic changes are made. The Persian UI displays affected sessions after normal refresh. Exact CI, further repair and recovery acceptance remain open.


## Resource repair increment

The weekly board offers separate time, room and selected-file instructor alternatives for a single unlocked session. Room/instructor modes retain exact original timing, component and offering; all alternatives pass the same server edit-preview and revision pins, with explicit non-worsening commitment evidence for resource changes. Confirmation is mandatory. Instructor options are currently limited to the selected file, not the entire context; combined/multi-session repairs and complete write qualification remain open. No automatic application.


## Cross-file instructor repair increment

Instructor alternatives are now collected from each active file of the selected teaching context using its own revision pin, not from an unscoped catalog or inferred names. Aggregate limit 1000 instructors; preserve source file and stable identity, label choices with source file, and submit all affected instructor/participant pins. Actual shared-context browser regression source covers changing a single instructor without changing timing or unrelated sessions. Exact CI and multi-session repair remain pending.


## Bounded batch repair increment

A new scoped 2–8 session batch API checks all original revisions and locks, stages only selected rows inside one transaction, reuses the ordinary assignment validators and audit, and rejects any final worsening of commitments. Preview uses a savepoint and rolls back all staged edits/audits before returning; apply repeats validation, committing all or none. It is an explicit repair mechanism, not a global automatic optimizer. Browser integration and exact native tests remain required.

## Revision-pinned portfolio diagnostics (#216)

Both authorized instructor editors recalculate warnings against the current context on read. Portfolio saves use the same checks, and the browser reloads the portfolio after saving. Switching instructor clears the editors so a discarded draft cannot replace the original quotas. The server exposes scoped warning codes with quota labels only to authorized editors. The Persian UI inserts labels as isolated text.

A hard minimum for a category must fit alongside promised course identities outside that category. Count distinct file/course pairs. For physical groups, compare the largest single promised count with the hard maximum because a shared group may satisfy multiple identities. Never sum promises across course identities to infer a group shortage. The checks also flag lost eligibility, fixed slots outside current availability and confirmed fixed minutes above the recorded time cap. These diagnostics preserve editable intent, do not relax any constraints and do not certify solver feasibility. Schedule review and finalization still perform separate validation.

## Repair impact on hard portfolio limits (#231)

Single-session previews and atomic repair preview/apply recalculate the same instructor portfolios in the transaction before and after the proposed changes. Comparing total deficits alone could hide one lost course quota behind an unrelated improvement. Compare each instructor's hard distinct-course, physical-group and individual category minimum and maximum separately. Exclude advisory targets. The impact reports improvement, worsening and the number of instructors whose hard limits remain unsatisfied, without exposing portfolio details to student reports.

The weekly board excludes worsening alternatives and refuses missing portfolio evidence. The two-to-eight-session transaction refuses a regressive final state even if the request bypasses the UI. Intermediate staging is transient. Operators still confirm all repairs. Ordinary draft editing may leave a minimum unmet, subject to current schedule review and the finalization guard. No changes to storage or signed release authority.
