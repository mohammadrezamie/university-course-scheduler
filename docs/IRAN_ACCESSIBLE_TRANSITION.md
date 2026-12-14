# Iran-accessible initial release and future product transition

Status: recommended direction, 2026-12-15; not a deployed or approved migration. The owner asks for ordinary access from Iran, an attractive usable initial release, and consideration of an existing authorized host and later unified product/domain. The owner has now confirmed the shared Vahedchi name and initial Version 1 role. No rollout or server operation authorized. Only reciprocal DarsChin decision documentation may be written outside this repo.

## Platform decision

Prefer an existing authorized managed host if it can safely run the lightweight Node/SQLite application without extra mandatory hosting expenditure. This is conditional on actual resource headroom, service isolation, secure access, provider eligibility/terms, institutional data authorization and ordinary access from Iran. A domain purchase is optional and separate from hosting cost; no purchase or commitment was made.

Google documents restrictions on some Cloud services in Iran and limitations on active user identity in Apps Script. Personal Google access is not proof of permitted institutional access, and Apps Script is not confirmed to meet all requirements. Keep it as an isolated synthetic option. Do not rely on an external managed identity, SMS, CDN, font, API or storage service until availability, terms and failure behavior for intended users are verified. No workarounds for provider restrictions.

Official references: [Google Cloud onboarding](https://cloud.google.com/startup/onboarding), [Apps Script Session](https://developers.google.com/apps-script/reference/base/session), [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas).

## Initial release architecture

- One independently managed application service, isolated OS/service account, loopback upstream and existing authorized HTTPS proxy, separately scoped configuration, disk and backup directories outside code/release paths. Never alter another service's runtime, credentials, database or deployment hooks. Verify CPU, RAM, disk and network headroom before any change, including load and failure isolation; separate directories alone are not sufficient.
- Self-hosted Persian interface and assets; independent invite-only account authentication, root-only management, revocation and server-side authorization. No default credentials, public registration or necessary third-party authentication dependency. Current local account implementation remains a synthetic reference until security and recovery gates pass.
- Existing transactional domain store, separately protected account store, explicit schema/version and compatible backup. Preserve both stores; no automatic reset. Test complete fictional workflow before authorizing real records.
- Initial public brand/domain may be unified with the later product only after owner confirms naming, disclosure of initial scope, and rights. Separate source repositories and release pipelines during transition. A common domain does not establish database compatibility.

## Future application replacement: data migration, not database swap

1. Define a versioned exchange schema independent of implementation and branding, covering institutions/programs/terms/courses/credit signatures/aliases/instructors/eligibility/availability/demand/sections/evaluations/report details/audit, with stable IDs and exact blank vs zero distinction. Preserve archived records and history; document any target fields with no equivalent rather than dropping them. Use fictional fixtures only in source and tests.
2. Inspect target schema read-only at a verified revision. Build explicit mapping of identity and relationships; do not assume target data storage or auth format is compatible. Account migration must not export plaintext credentials or session tokens; either verify compatible password-hash migration or invite/reset users and map audit identities while preserving old actor IDs.
3. Build an isolated import and reconciliation report (counts, referential integrity, canonical IDs, field values, checksums, report/export equivalence, permissions). If target lacks a feature, retain the old module or defer cutover rather than delete its records.
4. Before approved cutover, stop writers, take verified protected backups of domain and accounts plus configuration, rehearse restore separately, import into new private target storage, reconcile and exercise synthetic workflows. Never point new code at unknown production storage. Keep old data unchanged.
5. Route domain to the verified target only after acceptance, maintain previous release and data snapshot for recovery. Rollback must account for writes accepted after cutover: freeze writes during initial validation, otherwise reconcile post-cutover changes before reverting. Do not restore an older snapshot over newer data. Establish a maintenance window and owner approval.

No private server details, deployment credentials, records, domain registration or production changes in this decision. Host preflight, exact target compatibility, independent account security/recovery, backup restore, UI and load evidence, and authorization remain open.

Owner reserved `vahedchi.ir` and requested preparation of this repository while independently preparing the host. See [shared host runbook](SHARED_HOST_DEPLOYMENT.md). DNS is not yet available; no server changes authorized. The initial visible brand is Vahedchi; see the [superseding v1/successor contract](VAHEDCHI_V1_TRANSITION.md).
