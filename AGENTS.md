# Repository instructions

## Start and scope
Read PROJECT_STATE.md, REQUIREMENTS.md, TODO.md, and the relevant code/tests before changes. Current decisions supersede historical documents. Work on Vahedchin only; reference repositories are read-only. User communication is Persian; public code and technical documentation are English, with Persian UI labels.

## Skills
- [.agents/skills/vahedchin-quality/SKILL.md](.agents/skills/vahedchin-quality/SKILL.md): always apply product scope, privacy, evidence and issue hygiene.
- [.agents/skills/vahedchin-data-release/SKILL.md](.agents/skills/vahedchin-data-release/SKILL.md): persistence, accounts, migrations, backup and release gates.
- [.agents/skills/vahedchin-ui-report/SKILL.md](.agents/skills/vahedchin-ui-report/SKILL.md): RTL UX, scheduling presentation, exports and browser QA.

## Workflow
Choose an existing issue, implement a cohesive increment, exercise tests and regenerate affected bundles from source. Never hand-edit generated files alone. Keep PROJECT_STATE.md concise, update TODO.md only when issue scope/status changes, and append factual release evidence to CHANGELOG.md. Do not expose private references, real records, evaluation details, credentials or backup contents. No live deployment changes without explicit approval and verification. Preserve historical commits; use non-forced branch updates. Prefer small reviewable changes and truthful statuses.
