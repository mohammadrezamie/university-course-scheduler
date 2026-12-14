# Read-only reference reuse — Vahedchin 0.10

Owner authorization (2026-12-15) permits reading other owned repositories and selectively reusing compatible code and skills in Vahedchin. No writes to reference repositories; never import secrets, real records, service configuration or private deployment information. Review was targeted, not exhaustive.

| Source | Reviewed evidence | Adoption |
| --- | --- | --- |
| tnacompany | tree 19f015a5cf11cb53e093cb896acf205bd5710d8d (4,396 files); .agents/skills/tna-ux-journeys/SKILL.md, tna-brand-art-direction, tna-persian-english-typography, tna-e2e-browser-qa | Adapted local UX/RTL/QA guidance, not the TNA stack or operational commands |
| DarsChin | tree 13280a3a8305c80749040b989dd471308da30f72 (646 files); docs/ADMIN_MAJOR_WORKSPACE_FA.md, docs/AUTH_SESSION_REVOCATION_FA.md, server/middleware/auth.ts, src/components/DemandWorkbookExport.tsx, src/domain/demand-workbook.ts, src/domain/workbook-store.ts | Optional major/degree/track architecture and session-revocation principles; adapted bounded ZIP STORE workbook writer and literal inline-cell approach, with MIT notice; no auth code or real records copied |
| mano-studio | tree a012eb20cb0a676ae83b0f1fc914a00fb8fbe0aa (589 files); .agents/skills/mano-quality/SKILL.md | Adapted evidence, progressive disclosure and safe reuse principles |

Workbook source blob SHA: 1e976c1b1470a3adcc8fd6bf0287e78c04debe74 (workbook-store.ts), b1a0ed0ff3e91c435953fa3ddef13847f03ae84b (demand-workbook.ts). License: [DarsChin MIT notice](../licenses/DarsChin-MIT.txt). New local skill: [.agents/skills/vahedchin-quality/SKILL.md](../.agents/skills/vahedchin-quality/SKILL.md). References are read-only and do not inherit their source project instructions. No external runtime dependencies or provider accounts added in this batch.

Further read-only review of the authorized reference project's operational contract, current routing templates, package updater, scoped deploy/rollback scripts, hygiene policy, small-server runbook and resource/QA skills informed the independent host isolation gate. No reference implementation, private configuration, credentials or host-specific identifiers copied; no writes to the reference repository. Generic safety principles only.
