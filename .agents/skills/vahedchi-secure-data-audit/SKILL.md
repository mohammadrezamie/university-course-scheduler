---
name: vahedchi-secure-data-audit
description: Threat-model authenticated academic APIs, privacy and migrations; verify denial and recovery.
---

# vahedchi-secure-data-audit

Read AGENTS.md, current decisions, relevant requirements, exact code and tests. This is original Vahedchi adaptation of owner-authorized Tekin guidance, not a transfer of operational authority or PHP-specific runtime instructions.

Read current security and data policy and exact routes. Test actor/term authorization, IDOR, stale revisions, input limits, CSRF/session revocation, XSS, SQL injection, SSRF, unsafe paths/exports, error redaction and audit atomicity. Preserve unknown/zero values, original IDs, historical records, root recovery and verified backups. Private assessments and instructor/student data never enter public profiles, logs, shared caches or search metadata. Review Cargo and JS advisories in isolated QA; do not scan live systems or claim clean history from HEAD. Record sanitized finding, scope, mitigation, regression, remaining gate and rollback.

## Provenance
- [tna-static-security-audit](https://github.com/mohammadrezamie/tnacompany/blob/19f015a5cf11cb53e093cb896acf205bd5710d8d/.agents/skills/tna-static-security-audit/SKILL.md)
- [tna-public-profile-privacy](https://github.com/mohammadrezamie/tnacompany/blob/19f015a5cf11cb53e093cb896acf205bd5710d8d/.agents/skills/tna-public-profile-privacy/SKILL.md)

No remote installer, private configuration, credentials or new paid dependency. Follow repository-specific gates and document unresolved limitations.
