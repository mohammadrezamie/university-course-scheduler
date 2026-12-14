# Proposal acceptance and curriculum aliases (v0.5.0)

## Proposal acceptance
The portable proposal service issues a signed ticket containing a normalized set of new assignments, actor, term, expiration, and a digest of the parsed scheduling snapshot plus the optional evaluation/policy stamp. The default lifetime is 10 minutes. Tickets contain no raw evaluation aggregates or secret. The Apps Script integration uses SHA-256 and HMAC-SHA-256; a private random secret of at least 256 bits (encoded with at least 43 characters) must be generated and provisioned outside GitHub. Do not reuse sample secrets.

Acceptance requires the same authenticated term administrator, a valid signature and a nonexpired ticket. Under the shared script lock, the service reloads scheduling data and enabled quality policy/aggregates, compares the digest, audits existing active records, and revalidates every staged addition against all preceding additions. It rejects excess demand. New IDs and revisions are server-generated; every accepted record is a draft. Existing sections, including locked and approved ones, are untouched. Authorization is checked again before persistence.

The Apps Script repository builds two append requests (assignment rows and matching audit rows), submitted together in one Sheets API batchUpdate. This is the intended atomic write path; the mock tests establish the service contract, not live API behavior. The successful write changes the snapshot so replay is stale. An uncertain network response must not be blindly retried; reload the schedule and audit first.

Private property: SCHEDULER_PROPOSAL_SECRET. It must remain absent until deployment configuration and identity verification are ready. Server endpoints schedulerPropose(term) and schedulerAcceptProposal(ticket) remain undeployed. All writers must use the same lock/service, and direct spreadsheet edits must be disallowed for authoritative data. Input/evaluation changes must be mediated or frozen during acceptance; locks do not prevent external edits. Tickets are sensitive admin workflow data.

## Explicit curriculum equivalences
The adapter reads نام‌های جایگزین (شناسه درس | نام جایگزین | چارت | وضعیت تطبیق). Only confirmed equivalences (or explicit demo confirmations in demo mode) participate in resolution. Canonical IDs take precedence; collisions with another canonical ID or different courses within the same curriculum are rejected. An optional چارت column on demand, instructor eligibility, cohort and class-size inputs disambiguates confirmed aliases. Ambiguous or unconfirmed aliases fail rather than being inferred. Existing section rows and write payloads use canonical IDs. Duplicate demand rows after normalization are rejected, not summed: authorized staff must enter one consolidated demand figure per canonical course and term. This is not a curriculum-credit substitution engine. Aliases with different credits or policy requirements must not be marked equivalent without academic approval.

The prototype spreadsheet COUNTIFS dashboard still assumes canonical IDs in demand rows. Use canonical IDs there until formula support is updated; backend resolution is independently tested.

## Prototype migration
The private synthetic scheduling workbook was migrated from 17 to 19 tabs: added empty اندازه کلاس and حضور منابع tabs with the v0.4 headers; appended شناسه ترم, قبل, بعد to the existing five-column audit header. Existing sample sections were not edited. Header cells and metadata were read back, and the migrated synthetic sample was parsed and audited: 13 required, 2 active, 11 remaining, both active assignments pass hard validation but have ROOM_UNCONFIRMED and QUALITY_UNKNOWN warnings. Native visual rendering was not inspected; formatting metadata was verified. No actual room availability, survey results or deployment identifiers are in Git.

## Verification
All nine repository test scripts (107 checks total) were re-executed from checked-in files in a JavaScript runtime. Added 13 proposal-service checks, two batch-request checks and five alias checks. Mock write failure, stale scheduling and quality inputs, tampering, expiry, actor/role, replay, batch conflict and canonical demand duplication are covered. Node CLI, actual Apps Script identity, HMAC utility integration, live atomic writes and actual concurrent users remain unverified.

## Next
Implement multi-session course modeling without inventing institution-specific rules, finish formula/schema migration and input validation, run Node/CI and real isolated deployment/integration checks, then complete authorized pilot and scalability testing. No UI styling before backend readiness.
