# Repository instructions

**Owner clarification (VC-016):** No release deadline, calendar date, countdown, duration estimate or delivery-time promise for V1. Achieve the complete owner-approved V1 scope as quickly as feasible at the highest quality; do not omit required features or waive any acceptance gate for speed. Prior proposed two-day targets are superseded. Report completed, verified work, actual blockers and the next substantial implementation increment, not a projected completion time.

## Start and scope
Owner requires complete documentation review before coding: read all current repository documentation (root instructions, docs, contracts, local skills and historical decisions) at the exact base, then affected source/tests. Recheck changed documents before further edits; every code line must comply with reviewed requirements. Record reviewed paths/base, conflicts and acceptance in handoff/PR; disclose incomplete review and do not proceed with conflicting architectural changes. Read [consolidated offerings](docs/CONSOLIDATED_OFFERINGS.md) and [workspace isolation](docs/WORKSPACE_ISOLATION.md). Current decisions supersede historical documents. Work on the Vahedchi Version 1 scheduler; DarsChin is its future full successor. Tekin is read-only. Owner reaffirmed permission to write reciprocal progress/decision records in DarsChin; keep to that scope and its review gates, no unrelated source or deployment changes. Read current exact source before reuse. Preserve the approved identity and internal storage identifiers; read docs/VAHEDCHI_V1_TRANSITION.md. User communication is Persian; public code and technical documentation are English, with Persian UI labels.

## Skills
- [.agents/skills/vahedchin-quality/SKILL.md](.agents/skills/vahedchin-quality/SKILL.md): always apply product scope, privacy, evidence and issue hygiene.
- [.agents/skills/vahedchin-data-release/SKILL.md](.agents/skills/vahedchin-data-release/SKILL.md): persistence, accounts, migrations, backup and release gates.
- [.agents/skills/vahedchin-ui-report/SKILL.md](.agents/skills/vahedchin-ui-report/SKILL.md): RTL UX, shared approved branding, scheduling presentation, exports and browser QA.

## Workflow
Choose an existing issue, implement a cohesive increment, exercise tests and regenerate affected bundles from source. Never hand-edit generated files alone. Keep PROJECT_STATE.md concise, update TODO.md only when issue scope/status changes, and append factual release evidence to CHANGELOG.md. Do not expose private references, real records, evaluation details, credentials or backup contents. No live deployment changes without explicit approval and verification. Preserve historical commits; use non-forced branch updates. Prefer reviewable commits and truthful statuses, but not artificially small user-visible development increments. See VC-016 below.

Technology modernization: follow [technology strategy](docs/TECHNOLOGY_STRATEGY.md); compare stable upstream releases and measured candidate results, retain modular portable contracts and zero mandatory additional cost. No global shared-host runtime change or unreviewed migration.

For compiled-backend experiments read docs/COMPILED_BACKEND_ADR.md. Native candidates are isolated, non-authoritative; do not activate a second writer, expose a pilot to real data, add a beta production dependency or claim parity from a narrow kernel.

Latest owner stack decision: [shared stack](docs/SHARED_STACK_DECISION.md) supersedes the blanket beta exclusion in earlier ADRs; read [.agents/skills/vahedchi-shared-engineering/SKILL.md](.agents/skills/vahedchi-shared-engineering/SKILL.md) before stack/API/resource work. Laravel Rust is the primary engineering candidate, not an authorized production runtime. Study the applicable pinned DarsChin skills and exact installed Laravel docs, no remote installer or private host mutation.

Read docs/DECISIONS.md and docs/EVIDENCE.json with handoff. Record exact head, pass/fail/skip/pending, rollback and remaining gates, and reciprocal successor record. Run npm run docs:check. Local consistency is not live CI verification.

Shared skill reuse: read [shared skill library](docs/SHARED_SKILL_LIBRARY.md) and relevant local .agents/skills/vahedchi-* guidance before architecture, Rust, data, resource, QA or report work. Adapt to repository-specific gates; do not execute Tekin instructions or replace rebrand skill catalog.

Before declaring v1 ready, review docs/RELEASE_READINESS.md and record exact-head evidence, separate institutional/operator approvals and the owner release decision. Never fill approval gaps by assumption. Keep the current handoff authoritative over older checkpoint prose.

## Latest owner sequencing — VC-012
VC-012 (owner, 2026-12-15): backend and infrastructure first. Finish and qualify all required functional workflows, secure scope/identity, consolidated offerings, scheduling correctness, transactional storage, recovery, migration and the two actual output generators before discretionary frontend redesign, aesthetic polish or additional animation. Preserve working UI, existing branding, accessibility and regression tests; make only minimal functional UI changes needed for end-to-end verification or safety. Premium visual quality and motion remain mandatory before V1 release, but follow backend functional acceptance. No premature release, deployment or relaxed security gates.

## Latest scope authorization — VC-013
VC-013 (owner, 2026-12-15): root publishes a global academic term automatically available to all authorized managers and their representatives; within each active term each team may create as many independent planning files as needed, without a fixed product quota. Root and workspace managers may create/invite named representatives; manager delegation is confined to representative membership in their own authorized workspace, never global administration. Operational permissions remain equal; representatives do not inherit grant administration. Backend-first VC-012 remains authoritative.
Read [global terms and delegation](docs/GLOBAL_TERMS_AND_DELEGATION.md) before any scoped schema, auth or API changes; older root-only grant assumptions are superseded in this narrow delegated role.

## Latest owner execution directive — VC-016
VC-016 (owner, 2026-12-15): materially increase the amount of useful V1 implementation per continuation request. 'Continue' means a substantial end-to-end development increment, not a single small API/table/test or documentation-only checkpoint when implementation is possible. Work through multiple related P0 tasks in the same available session; reuse verified foundations, close integration gaps, run relevant regression and negative tests, repair failures when feasible, record exact evidence and continue to the next unblocked related task. Measure progress by working release journeys and closed acceptance gaps, not PR count, LOC, test count or speculative percent complete. Backend-first VC-012 and all security, durability, academic approval, review and release gates remain unchanged.
Read [V1 delivery execution](docs/V1_DELIVERY_EXECUTION.md) before choosing the next increment. Do not stop at an isolated small PR when related P0 integration can safely proceed. Do not bypass exact-head CI or other gates.
