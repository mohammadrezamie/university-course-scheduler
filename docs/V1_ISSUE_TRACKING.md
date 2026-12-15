# Issue-driven delivery (VC-017)

Owner explicitly requires every merged development stage to close a genuine issue and a live GitHub view of completed/remaining work. This extends VC-016, without relaxing any quality, confidentiality, academic, operator or release gate.

## Live source of truth

- [V1 release dashboard #120](https://github.com/mohammadrezamie/university-course-scheduler/issues/120) — owner-facing index; actual issue state is authoritative.
- [Open issues](https://github.com/mohammadrezamie/university-course-scheduler/issues?q=is%3Aissue+is%3Aopen), [closed issues](https://github.com/mohammadrezamie/university-course-scheduler/issues?q=is%3Aissue+is%3Aclosed).
- Delivery title prefix: `[V1][Delivery]`. Initial 25 bounded delivery issues #95–#119, 9 verified closed and 16 open. Baseline only; use live issue state rather than this historical count.
- Umbrella epics #1–#7, #66, #68, dashboard #120 and governance tasks are not counted as delivery units. Deferred #8 is outside V1. Parent acceptance remains intact. A count ratio is not weighted product completion or a delivery-time estimate.

## Merge acceptance

1. Choose a real open delivery issue with bounded user/engineering outcome and testable acceptance before implementation. Split overbroad issues up front while preserving parent scope, not as retroactive PR-count inflation. A governance-only change may close a real governance issue, excluded from the delivery ratio.
2. Use `Closes #N` in the PR body, link the parent separately. Keep incomplete preparatory work draft or combine related implementation into a larger integration PR; do not merge an incomplete delivery as finished.
3. Require relevant exact-head CI and actual acceptance evidence. The read-only PR check verifies an open local issue with the expected delivery/governance prefix; it cannot judge substantive acceptance, cannot make itself a required branch-protection check and cannot guarantee remote closure. Maintain the manual review gate.
4. Merge the exact verified head. Confirm at least one linked issue is actually closed (if automatic closure did not occur, close manually with verified merge/evidence). Update parent issue checklists and dashboard, handoff, roadmap, changelog, evidence, and reciprocal successor record. Record failures and remaining blockers; do not close unapproved release gates.
5. Every subsequent continuation should complete the largest feasible coherent delivery or explain the specific blocker. Avoid fake time estimates and percentages. No operational or real-data action without explicit approval.

Initial retrospective issues are explicitly identified as already merged synthetic engineering, not newly delivered work. Existing parent scopes were not deleted or replaced.
