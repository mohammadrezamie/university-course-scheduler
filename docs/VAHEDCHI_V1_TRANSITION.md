# VahedChi Version 1 and full successor contract

**Current consolidation decision:** [DarsChin #577](https://github.com/mohammadrezamie/DarsChin/issues/577) directs one intended canonical VahedChi repository with Scheduler as the isolated department-manager module, superseding any permanent two-repository product assumption. The original source repositories, independent validation and runtime boundaries remain authoritative until reviewed parity and safe provenance are established. Preserve all source history, issues, PRs, release metadata and evidence; a private structural snapshot does not constitute migration, acceptance or a production replacement. [DarsChin security incident #4](https://github.com/mohammadrezamie/DarsChin/issues/4) must be remediated before sensitive-history publication; do not rewrite history or force-push, copy real data or credentials, archive either source, or deploy/cut over without the separately authorized gates below.

Owner decision `OWN-VAHEDCHI-V1-TRANSITION-20261215`, 2026-12-15. Owner explicitly directs that this repository provide **VahedChi Version 1** for the immediate department-scheduling need. The [DarsChin repository](https://github.com/mohammadrezamie/DarsChin) continues the full product; once complete and verified, it replaces or incorporates the initial service under the same product/domain. The domain `vahedchi.ir` is reserved but not delivered. No live release until owner announces readiness. This supersedes the older distinct-brand decision; technical repo/package name and existing storage/auth identifiers remain unchanged.

## Roles and non-goals

| Initial repository | Full-product successor |
| --- | --- |
| University Course Scheduler — Vahedchi Version 1 | DarsChin — full Vahedchi product |
| Lightweight department workspace, current scheduling/report functionality | Full student and department product; development proceeds independently |
| Independent host service/data/credentials and versioned backups | Independent source, candidate target schema and mapping |
| Technical v0.12 development until real release gates | No automatic version bump or claim of current release |

User authorization permits reuse of needed approved assets/skills/compatible code and reciprocal records in both repositories. Preserve licenses and provenance; do not merge unrelated work, copy private data/configuration/credentials, or introduce third-party runtime services requiring unavailable access from Iran. No other repository source edits unless specifically scoped; no server or domain mutation. See [brand direction](BRAND_DESIGN.md).

## Shared identity

Canonical SVG blob c6bea903427301feb456522339b3c73b4d87c014 at DarsChin #506 (pinned 6f0154d812e3b6154b366e5783fb25a9f186dd7e), selectable Persian name and VAHEDCHI lockup, approved palette. VACHI remains the same fox; defer unapproved renders. Keep six existing partner logos. This is a presentation-only migration: backups with existing `vahedchin-synthetic` and `vahedchin-private-pilot` format IDs remain readable; DB tables, session protocol and service name remain stable. New export filenames/labels use the brand. Do not treat a brand rename as data migration.

## Replacement gate

1. Preserve and document the versioned exchange schema of the v1 domain, archived terms, stable IDs, audit and account mapping. Target schema review at an exact successor SHA; do not assume the existing SQLite/JSON or authentication schemas match. Explicitly map all entities and credit/alias/quality/report fields; retain original actor IDs and unknown/zero semantics. No plaintext credentials or live session migration.
2. Build target importer against fictional records; exercise count, relationship, field, checksum, conflict, archive, authorization and export equivalence, including nonmapped fields. Retain the old module if the full successor cannot preserve a required capability.
3. Before any approved live cutover, stop writes, protect and verify coordinated account/domain backups plus configuration; restore independently, import into new storage, reconcile counts and semantic equality, confirm actual private user workflows and Iran network access. Keep old data unchanged.
4. Switch only the product's authorized route after owner acceptance. Preserve previous release and data. A code rollback cannot undo post-cutover writes; keep writes frozen until validation or reconcile newer changes before rollback. Never overwrite the old DB or discard data.
5. Link reciprocal decision, exact code/version, evidence, remaining blockers and owner approval in both repositories. Full successor development is not paused by this initial release.

No real data, deployment, domain acquisition, secrets or completed migration are represented by this contract. The first release is not yet approved; current work remains synthetic.
## Reciprocal decision record and evidence

Initial scheduler [PR #21](https://github.com/mohammadrezamie/university-course-scheduler/pull/21) passed [CI run 49423410280](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49423410280) and merged at 31373e3bf4a6194115c6705b74b8e67a9d413c9e. The successor record is [DarsChin PR #533](https://github.com/mohammadrezamie/DarsChin/pull/533), draft pending review, also noted on DarsChin #506/#150. No change to its active rebrand source or main. These are repository records and synthetic verification, not a public release or verified data migration.

## Recovery and schema-mapping progress

The v1 paired encrypted recovery set preserves original SQLite logical records, account verifiers, audit and revisions; it is not a successor import format. See [coordinated recovery](COORDINATED_RECOVERY.md) and [mapping inventory](SUCCESSOR_MAPPING.md). Target inspected at #506 head 6f0154d812e3b6154b366e5783fb25a9f186dd7e. Do not copy source credentials into the target auth store. No deployment until owner announces domain/host readiness.

## Department-manager module incorporation (owner reaffirmed)

Owner directs rapid maturity and publication of this standalone scheduler as initial Vahedchi, then incorporation of its working department-manager module into DarsChin when the full product is complete. Preserve the portable scheduling/validation/report engine and workflow; do not assume replacement requires rewriting the module. Establish a scoped adapter/interface against the target's authorized manager workflow, verify parity and isolation, preserve IDs and all records, and retain the existing service until reviewed cutover. No automatic cross-repository runtime changes or integration deployment. Keep six footer marks across all relevant product surfaces. Current increment: explicit empty synthetic workspace, guided setup and one-call local bootstrap; see [manager workflow](MANAGER_WORKFLOW.md). Domain still pending.

Initial manager workflow PR #25 passed and merged (49425820266). Practical/mixed provisional slot authoring preserves existing slot and teaching-segment records and must transfer with stable IDs and associated assignments. No target import, official time policy or live release is implied.


PR #26 passed exact-head Node, both builds, artifact consistency and Chromium ([run 49426443028](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49426443028)); merged at bfaea6784902048836d6a9857153bb0ddbc1dbab. Saved draft report headers are a distinct term-scoped entity in domain envelope v3; successor mapping must preserve six fields and private actor history, not conflate report header text with academic-program identity. No target importer or live release.

VC-014: domain target vahedchi.ir, ArvanCloud CDN/server reported ready by owner; actual DNS/host verification and setup after V1 readiness and separate deployment approval. See [target](ARVAN_DEPLOYMENT_TARGET.md). VC-015: manual private faculty course evaluations now, versioned future student aggregate bridge in full Vahedchi; see [quality contract](FACULTY_EVALUATION_AND_BALANCE.md).
