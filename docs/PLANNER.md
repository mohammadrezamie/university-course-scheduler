# Automatic planning and quality (v0.4.0)

## Constraints
The portable core supports optional `course.expectedSize`, `room.capacity`, `room.availability`, and `workspace.courseCohorts` entries of {course, cohort, policy}. Policies are hard, soft, or none. For two different courses sharing a cohort, either hard policy blocks the overlap, two soft policies warn, and none disables that pair rule. Parallel sections of the same course are allowed. This is a conservative pairwise course/cohort rule, not individual student choice modeling. Enable `profile.requireKnownCapacity` to reject missing sizes/capacity; `requireRoom` and `requireConfirmedRoom` remain separate. Known insufficient capacity is always rejected.

The adapter can read optional tabs:
- اندازه کلاس: شناسه ترم | شناسه درس | تعداد دانشجویان هر کلاس
- حضور منابع: شناسه ترم | شناسه منبع | روز | شروع | پایان | وضعیت
- ورودی‌ها and دروس ورودی‌ها: existing cohort identifiers and mappings; policy values قطعی, ترجیحی, بدون محدودیت. The placeholder نیازمند تعیین is skipped only in demo mode.
These additions do not establish the university's actual policies. The live workbook has not yet been migrated for the two new tables.

## Quality
The latest [MVP scope](MVP.md) changes the intended policy: add a separate overall instructor score and labeled cross-course estimates when direct evidence is missing. v0.6 implements overall/estimated scores separately from direct scores; see [v0.6 details](MVP_V06.md). The original direct scoring rules below still apply to measured data. Preserve direct missing values and do not treat estimates as measured data.

`createQualityModel` accepts explicitly approved criteria, each with a weight, min/max scale and minimum sample size; term and source priorities are explicit. Each instructor/course/criterion selects one verified aggregate from the allowed term/source order. Do not combine potentially overlapping survey samples. Normalize each score to 0–100 then take the weighted mean. Missing or insufficient evidence for any positive-weight criterion yields null, not zero; no cross-course fallback within the measured score or appointment-type proxy; the separate estimate uses the instructor's overall direct average. Sample counts do not constitute a statistical confidence interval. Unapproved policies are rejected outside demo mode.

`summarizeQuality` returns known/unknown counts, known-only mean, full course mean when complete, and whole-plan minimum, mean and spread only when all active sections have evidence. Cancelled sections are excluded.

The private workbook adapter reads criterion weights, minimum response counts, aggregate means, sample counts, sources and verification labels from Persian tabs. Scale bounds and permitted terms/sources are private explicit configuration. Blank criterion weights block an enabled policy instead of assigning defaults.

## Proposal generation
`generateProposals(workspace, options)` is read-only. A bounded deterministic beam search preserves ALL existing sections (not just locked ones), reuses the same validation for each proposed addition, and never exceeds demand for new additions. Existing hard conflicts block generation. It returns up to a configured number of alternatives, their added sections, metrics and unmet demand with rejection-code counts. Counts describe candidate combinations, not unique instructors or proof of infeasibility.

Ranking: more added sections; higher minimum course-demand coverage; fewer provisional timing warnings; fewer resource warnings; fewer cohort warnings; then (only when comparable quality evidence exists for all relevant eligible candidate pairs and existing active sections, including explicitly enabled labeled estimates) maximize minimum course mean, maximize overall mean, minimize spread. Otherwise quality ranking is disabled rather than imputing unknown evidence. This objective is a proposed policy, not an approved institutional decision. Existing draft sections remain unchanged; optional rearrangement is future work.

Default bounds: beam width 20, at most 10,000 candidate expansions, at most 100 added sections, up to 3 proposals. Initial candidate Cartesian products over 250,000 are refused. Beam pruning or expansion limits can miss feasible or better schedules; no optimality certificate is claimed. Room warnings may remain on draft proposals when profile rules allow them. No publication or automatic writes occur during generation. v0.5 provides a separate explicit acceptance endpoint.

The synthetic example adds three sections to the two already scheduled: five of thirteen required, eight unmet; no practical slot is defined. A separate four-instructor/two-course example with scores 100,100,40,40 finds 70/70 course means with all four sections scheduled. These are synthetic illustrations, not real evaluations.

## Server integration and deployment
The undeployed Apps Script function schedulerPropose(term) is administrator-only, snapshots under the script lock, and checks authorization again before returning. It can optionally read the separate restricted aggregate workbook only when a term-specific policy is explicitly enabled. Set private SCHEDULER_EVALUATION_ID and SCHEDULER_QUALITY_POLICIES (term -> enabled, demo, approved, scales, terms, sources); never commit values or share raw assessment data. The response includes proposal metrics and signed expiring tickets; it is sensitive and must stay within authorized admin workflows. The v0.5 [proposal acceptance service](PROPOSAL_ACCEPTANCE.md) checks snapshots and stages one atomic batch; live deployment remains unverified. Do not apply proposal rows directly to Sheets.

## Tests and gaps
All eight repository test scripts (87 checks) executed in a JavaScript runtime using the checked-in source and synthetic fixture. Node CLI, Apps Script deployment and real concurrent requests are still unverified. v0.5 adds confirmed alias mapping, signed batch acceptance source and synthetic sheet migration. Multi-session classes, flexible student-choice conflicts, term/room policy approvals, live acceptance verification, formula expansion and production security remain open.

## Bounded frontier retention
Retain only best beamWidth full nodes per depth, inserting after equal-ranked nodes (stable encounter order), plus all distinct signatures encountered at that depth to preserve first occurrence deduplication. Reuse initial demand active counts. Expansion limits, ranking, truncation flag, unmet reasons and final audit unchanged. Exact pinned baseline full-result hash comparison across seven fictional cases and separate child process timings/RSS added; CI pending. Signature storage remains bounded by expansion budget, not beamWidth; no optimality or speed guarantee.

## VC-015 quality objective extension
Existing direct/overall/estimate semantics in `src/quality.js` and across-course objective in `src/planner.js` are retained as reference. [Faculty evaluation and balance](FACULTY_EVALUATION_AND_BALANCE.md) adds explicit parallel-group distribution and scarce higher-rated eligible capacity across competing courses, with configurable proposed objective subject to approval, unknown/provenance and hard constraints. Future full Vahedchi student aggregates via a versioned private source interface. No new runtime or approved ranking parameters in this increment.

## Weighted scoring candidate
VC-015 owner reaffirmation: retain K01 clarity/teaching quality 30, K02 mastery 25, K03 organization/preparation 15, K04 fair assessment 15, K05 responsiveness 5, K06 learning experience 10, exactly as existing editable-defaults file. New isolated Rust scoring kernel and common 15-case/13-query synthetic corpus exercise the existing Node model and Rust: weighted normalization, direct score precedence, equal mean of direct courses, zero vs unknown, permitted estimates, source priority, low samples/unverified, zero weights and malformed/unapproved policies. No production scope, manual intake, quality distribution ranking or student sync in this increment. Exact CI pending; no new dependencies or frontend changes.
See [shared corpus](../contracts/faculty-quality/v1/README.md). Parallel-group objective remains separate.
