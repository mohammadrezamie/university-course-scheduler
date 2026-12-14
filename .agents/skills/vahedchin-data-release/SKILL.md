---
name: vahedchin-data-release
description: Protect Vahedchin accounts, term data, audit history, migrations, backups and release integrity.
---

# Data and release gates
Read docs/DATA_DURABILITY.md and docs/ACCOUNT_AND_ACADEMIC_SCOPE.md.

- No implicit initialization over an existing store. Use explicit schema versions, stable IDs, transactional writes and revision checks. Fail closed on missing/corrupt or unsupported stores.
- Server-side auth with protected root, individually authenticated members, session revocation and no default credentials. Passwords and tokens never enter logs, Sheets, fixtures or public Git.
- Preserve archived records and scope; copy catalog explicitly, never copy old term allocations/evaluations implicitly. Whole-term conflicts remain independent of view filters.
- Before a migration: maintenance/write barrier, private verified backup, isolated dry run, invariant/count checks, atomic migration and recorded rollback plan. Test recovery independently. Do not claim daily backup or restore guarantees until configured and verified.
- Generated artifacts must match source. Test restart, stale writes, concurrent writes, auth rejection and restore failure; record exact revision and remaining blockers. Keep owner-only synthetic pilot until release checks and explicit approval.
