# Initial usable release (MVP)

Decision recorded 2026-12-15. This document takes priority over older roadmap sequencing. Keep existing advanced backend modules; do not make further advanced scheduling features a prerequisite for the first usable release.

See [v0.6 clarification and implementation](MVP_V06.md), which supersedes earlier conflicting decisions: one/two-credit breaks are unknown, optional rule fields stay open, Saturday–Friday output is continuous, and initial weights are delegated.

## User workflow
1. Define and edit a course catalog (e.g. Mathematics I, Physics I), with stable course IDs, separate theoretical and practical credits, optional curriculum aliases and cohort applicability.
2. Enter required section counts per course and term from the completed demand survey.
3. Enter instructors from existing messages, classify them, link each to all courses they can teach, and record multiple day/time availability intervals. Preserve source messages only in authorized private storage.
4. Evaluate instructors per eligible course, keep missing course evaluations blank, calculate an overall instructor assessment and provide a clearly labeled provisional estimate when evidence exists from other courses.
5. Produce assisted manual schedules and automatic draft proposals using demand, eligibility, availability, allowed time slots, and quality. Support multiple simultaneous sections with distinct instructors, safe editing, locking, and unmet-demand explanations.
6. Let authorized representatives and the department head review and adjust the program. Export a readable Persian weekly timetable for students to plan course selection and identify overlapping choices. Include course/section, instructor, day, start/end (and teaching break if applicable), theory/practical credits, and cohort or alternative name when needed. Room is optional when not known. No evaluation scores, availability messages, contact information or internal notes in student output. Distinguish provisional from confirmed schedules and require authorized review before distribution.

## Instructor classification
Provide four operational groups in the interface: faculty, visiting/adjunct, teaching assistant, and instructors received from other departments. Keep appointment type and departmental affiliation independent in storage; external group takes display precedence and appointment type can remain unknown. Do not infer teaching quality from appointment or impose a fixed category priority until an authorized policy is agreed.

## Timing rules: user-confirmed vs unresolved
- All theoretical slot sequences originate at 08:00, with 50 instructional minutes per theory credit. Arbitrary starts (e.g. a two-credit course at 09:00 or 10:00) are not valid in the stated institutional pattern.
- Three theory credits: 150 teaching minutes. Confirmed intervals: 08:00–10:30, 10:30–13:30 with teaching segments 10:30–12:10 and 12:40–13:30, 13:30–16:00, 16:00–18:30. Latest three-credit end 18:30.
- Two theory credits: 100 minutes, starting 08:00–09:40, 09:40–11:20, then continuing on the 100-instructional-minute sequence. The official break interval and latest permitted end are unknown; neither is inherited from three-credit rules.
- One theory credit: 50 minutes, starting 08:00–08:50, 08:50–09:40, 09:40–10:30, and so on. The official break interval and latest permitted end are unknown.
- The user previously specified 100 instructional minutes per practical credit. Practical/combined/multi-session slot rules and exact approved weekdays are still unresolved.
- Maintain per-credit-type slot templates and end limits rather than a universal arbitrary start grid. Permit different credit lengths in the same weekly plan and compare actual occupied intervals for clashes. Do not invent institutional end limits. For a first private draft, use explicitly confirmed templates or a separately labeled provisional profile; never present provisional slots as officially permitted. Unresolved templates can be completed later without delaying catalog, instructor, assessment and manual planning functionality.

## Evaluation policy update (supersedes the previous blanket prohibition on cross-course fallback)
The user explicitly requests an overall assessment of each instructor based on their evaluations in different courses and an approximate assessment for a course without direct evaluation, based on other evaluated courses.
- Preserve direct evaluation records unchanged; absent direct course evaluation remains null/blank.
- Calculate a separate overall score from usable direct course scores. Proposed first calculation: equal weight per evaluated course after criterion normalization; course-level weighting, sample thresholds, recency and criteria remain to be agreed. Never include estimates in the overall calculation.
- For an eligible course with no usable direct evaluation, expose an optional estimate derived from that instructor's overall score. Explicitly label the value estimated, show evidence coverage (number of directly evaluated courses) and distinguish from measured score. If no valid direct course evidence exists, keep unknown; no zero imputation. Do not treat the estimate as equivalent evidence or fabricate a survey result.
- Update the quality module/planner to support measured, estimated and unknown status and a configurable policy for incorporating estimates in balancing, without ranking unassessed instructors as inherently worse. v0.6 implements labeled estimates and overall scoring; see the linked clarification for limitations.
- Aim for equitable teaching quality across courses rather than concentrating stronger instructors in one course. Availability and eligibility remain hard constraints. The user delegated initial weights; editable defaults are implemented. Other policy configuration still requires review.

## MVP acceptance and priority
First deliver a usable Persian shared workflow for catalog, instructors/groups, instructor-course links, availability, demand, course and overall assessment (including estimated/unknown labels), schedule generation and manual adjustment, and student-safe weekly export. Use existing backend as much as possible; prioritize secure private deployment and an end-to-end synthetic pilot over further optimization. Provide functional basic UI before visual polish; user-facing labels and reports remain Persian. Keep actual instructor data and assessment records private; use no real data in public repo. Do not request real records before permissions and ownership are verified.

Defer advanced multi-session logic, comprehensive institution-specific slot generation, complex cohort/room optimization, re-optimization and performance work beyond the first practical need, and visual polish. Existing optional constraints can remain available without requiring unknown input. The first release is not official until the relevant slot rules and access permissions are confirmed. The student output may be explicitly marked provisional while unresolved details remain. New ideas are a later discussion, not automatic scope expansion.

## Usable-first reaffirmation (2026-12-15)
Zero mandatory cost and shortest path to real use are explicit priorities. Reuse existing scheduling and export modules, freeze scope expansion, and test the complete private workflow before release. Deliver safe updates afterward using the existing versioned storage/recovery foundation. A synthetic pilot can be demonstrated earlier; do not treat it as permission to enter confidential data or waive independent account access and durable storage. No new billing or live deployment without owner approval. Operational backup automation can be iterated only after a protected minimum backup and successful restore drill are verified.
