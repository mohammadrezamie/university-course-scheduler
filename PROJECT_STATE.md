# Project state — current handoff

Updated: 2026-12-15 · Code version: 0.12.0 · Status: development / synthetic pilot only

Read this document first, then [REQUIREMENTS.md](REQUIREMENTS.md), [TODO.md](TODO.md) and the actual source. The repository is authoritative. Earlier dated checkpoints remain in [Git history](https://github.com/mohammadrezamie/university-course-scheduler/blob/d99cb70d1350fc4542f5801fa49b4df15ca59815/PROJECT_STATE.md); do not treat historical plans as current implementation evidence.

## Owner decisions (current)
- Product: Vahedchin (واحدچین), distinct from Vahedchi. Keep the technical repository name. Persian user-facing UI and communication; English public technical docs/code.
- Deliver a simple usable MVP, not an elaborate curriculum graph. Confirmed title-only aliases and entry notes; changed credit count/type requires a separate identity. Preserve old records. Advanced curriculum versioning follows MVP.
- Equal operational permissions for approved team members, including evaluations; root alone administers accounts. Independent invited accounts, no public registration, authenticated audit history.
- Optional major/degree/track in each term; whole-term shared instructor/resource conflicts. Optional catalog reuse, not implicit copying of demand, eligibility, availability, assessments or assignments.
- Separate education-office submission and student timetable. Preserve all 15 report fields, blank versus zero, multiple equivalents/offerings, seven-day continuous student timeline and side-by-side concurrent classes.
- Six mandatory footer marks, independent platform mark, Estedad typeface, lively navy/teal/blue/mint/amber design; attractive and fast UI.
- Read-only reuse from authorized reference repos is permitted with provenance. Do not write to them. Never put real records, private reference or credentials in GitHub. Consolidate installation updates instead of repeatedly asking owner to edit Apps Script.

## Implemented and limitations
- Portable scheduling, validation, candidate search, bounded planner, signed proposal acceptance, quality model, Persian intake and audit source.
- Private Google pilot: owner reported initial older UI opened. Latest bundle is not deployed; production identity, concurrent requests, access and atomic live writes are unverified. Keep real-data use disabled.
- Synthetic multi-term demo: terms, optional program links, archival, catalog reuse, historical credit signature protection, versioned backup/restore. Memory-only; manual backup required. No independent account system or production database.
- Student XLSX/SVG/HTML and browser PNG path; education-office draft 15-column print HTML. Education draft XLSX and local per-class detail persistence added; header/pending row persistence, approval, final print/export branding and actual Excel verification are outstanding.
- Original six marks are preserved in GitHub and private Drive; original administrative reference remains private in Drive only. No private file IDs in public docs.
- UI uses Estedad, distinct mark, responsive footer, paginated intake, cached demo reads. No measured latency claim.

## Verification
- GitHub Actions run [49410871163](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49410871163) at 52a90e00c67820ef5463311f09d6c13b2a825f89: 285 Node checks and both builds passed; browser smoke failed at course selection.
- Commit 8ea4842fefacd81296487bb8347231de55157afb adds explicit accessible form names and preserves selected term when rebuilding the term selector.
- GitHub Actions run [49411523368](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49411523368) for that fix: all 285 Node checks, both builds and Chromium browser smoke passed. The smoke covers assessment edit, manual assignment, seven-day preview, term catalog reuse, backup download/import and mobile width. This is synthetic evidence, not live release authorization. Final export/print, concurrent writes and real recovery still unverified.

## Next implementation order
1. [#1](https://github.com/mohammadrezamie/university-course-scheduler/issues/1): persistent transactional storage and versioned migrations, fail closed, restart/revision tests.
2. [#2](https://github.com/mohammadrezamie/university-course-scheduler/issues/2): independent root/member accounts and revocation.
3. [#3](https://github.com/mohammadrezamie/university-course-scheduler/issues/3) and [#4](https://github.com/mohammadrezamie/university-course-scheduler/issues/4): persistent planning workflow and both exports.
4. [#5](https://github.com/mohammadrezamie/university-course-scheduler/issues/5), [#7](https://github.com/mohammadrezamie/university-course-scheduler/issues/7): exact-head QA, verified backup/restore and controlled private release.
5. [#6](https://github.com/mohammadrezamie/university-course-scheduler/issues/6): visual/performance work throughout, final quality gate before release. [#8](https://github.com/mohammadrezamie/university-course-scheduler/issues/8) is post-MVP.

No new production deployment, account creation, private data modification or migration in the repository-maintenance checkpoint.

## Repository maintenance
- README and active roadmap consolidated; 8 open prioritized issues, 3 scoped skills and AGENTS.md, contributor/security guides, issue/PR templates, editor conventions and private database/backup ignore patterns are registered. Verified 57 relative links in the central documentation; no missing targets.
- CI commit a62d7a0d804528082650d9af46a802993674c3e5 adds pull-request checks and byte-for-byte generated artifact gates. [Run 49412557222](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49412557222) completed successfully, including generated-artifact consistency checks and Chromium smoke. No branch protection, live deployment, production storage or account changes.

## P0 storage foundation
- Local synthetic SQLite snapshot reference adapter (Node 22): explicit initialization, schema version gate, SHA-256 integrity check, revision compare-and-swap inside a transaction, restart and competing-process regression tests. This is a local test implementation, not a hosting selection or Apps Script migration. PR #9 passed all 296 Node checks, both builds, artifact consistency and Chromium ([run 49413778690](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49413778690)); merged at 2963ffeaeecbda5004e7c70b764142456e1913a1. Production auth, integration and encrypted backups remain open. No live data or deployment touched.

## P0 schema migration checkpoint
- Local schema 2 adds a migration journal; explicit v1-to-v2 migration with SQLite-consistent backup, separate rehearsal, revision/checksum comparison, transaction rollback, idempotent unchanged retry, and isolated recovery. New stores initialize at v2. PR #10 passed 308 Node checks, both builds, artifact consistency and Chromium ([run 49414191291](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49414191291)); merged at 0d8289b06a806f7c90b861d4d762af6653375afd. This is synthetic local storage only; no encrypted/scheduled backup, production hosting decision, actual data migration, or deployment.

## P0 encrypted recovery checkpoint
- Local synthetic AES-256-GCM encrypted logical backup with random nonce and caller-supplied independent key. Preserves exact domain payload, schema 1/2, revision and migration journal. Authenticating and validating precedes new-file recovery; refuses existing paths. Ten new regression groups passed, including full builds and Chromium in [run 49414694094](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49414694094); PR #11 merged at 8df3e07d8fcb74bcddcbc89ee02bbc7a82b0da82. No key provisioned, schedule activated, private cloud copy created or production data used. Local DB and migration rehearsal files remain plaintext; production key custody, retention, recovery drills and authenticated integration remain open.

## Usable-first release checkpoint
- Owner reaffirmed zero mandatory cost and earliest usable release, followed by safe iterative upgrades. Freeze advanced backend work except required integration/release safety; reuse current UI and report/export engine. Existing Apps Script remains an isolated synthetic pilot; independent account requirement and real-data release gates remain in force. No new hosting selection, billing or deployment authorized.
- Education-office editable draft XLSX added to both synthetic and private pilot source, preserving 15 columns, repeated offering/equivalent rows, blank versus zero, metadata and literal text cells. PR #12 passed 326 Node checks, builds, artifact consistency and Chromium education XLSX download ([run 49415447296](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49415447296)); merged at a926a7d3f41753b0951fe466112d2b0470d2bfea. Per-offering detail persistence, approval, final report QA and authenticated durable integration remain outstanding.

## Local durable workspace integration
- Added a runnable loopback-only synthetic Persian workspace using existing domain APIs and SQLite, explicit initialization and restart-safe storage, revision-pinned requests and commit-before-acknowledgement. Server-side method allowlist and ephemeral proposal-ticket references; no independent account login, TLS or real-data authorization. Existing offline demo and Apps Script pilot remain unchanged in behavior. PR #13 passed 335 Node checks, both builds, artifact consistency and Chromium restart ([run 49415970371](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49415970371)); merged at 14548642b9a9a1a3de61e68024176e8ad80a5f1e. No new npm dependencies, hosting or costs.
- Next prioritize actual invite-only account integration and report detail persistence; do not extend synthetic infrastructure unnecessarily. See [local workspace guide](docs/LOCAL_WORKSPACE.md).

## Local account checkpoint
- Added optional loopback-only account mode: explicit single root bootstrap, distinct invited member accounts, randomly generated 256-bit login credentials (salted digest, not a human password), persistent account DB, in-memory revocable sessions, HttpOnly/SameSite cookies, origin checks, root-only management and actor-bound domain writes/proposals. Persian login and account management page; equal operational access for root and members. PR #14 exact-head push CI passed 342 Node checks, both builds, artifact consistency and Chromium ([run 49416530202](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49416530202)); merged at 1f280554440ab6ad9832fc7812f638e4d8b33d3f.
- No real accounts created, hosting selected, costs added or deployment changed. Local HTTP is not TLS; this is not production auth. Existing no-account synthetic mode remains available for fictional data only. Production must prohibit unauthenticated mode, verify HTTPS, session/security review, root recovery, access audit and protected backup of the separate account database. Next focus: persisted education details and zero-cost deployment feasibility.

## Education details checkpoint
- Per-class administrative detail editor and durable storage for capacity (zero vs blank), split names, exam date/time, notes and multiple explicitly entered equivalents. Uses stable term/section identity, validates input and protects archived terms. Report HTML/XLSX share persisted values; student export excludes these notes. Changed course/instructor suppresses old details pending review. Header fields remain per-export; pending/unassigned rows remain generated, not editable. Legacy synthetic backup v1 remains readable; files with education details use envelope v2 so older readers fail closed rather than silently dropping new data. No database schema change. PR #15 passed 349 Node checks, both builds, artifact consistency and Chromium ([run 49417049744](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49417049744)); merged at 5cb8057ad32ce8eb6c08b311ecda0528d26d5a36.
- Next prioritize a concrete zero-cost deployment feasibility decision and production account/backup readiness; no live deployment authorized. All data remains fictional.

## Shared deployment preflight checkpoint
- Reviewed official free-tier documentation on 2026-12-15. Prefer an already available, authorized institutional/owner-managed host with durable disk and existing private HTTPS ingress, if available at no incremental charge. Oracle Always Free VM is a conditional fallback; capacity, eligibility, verification and reclamation risk must be accepted. Neither host nor provider has been selected or provisioned. Render Free/Vercel Functions cannot directly preserve current local SQLite files; Workers/D1 need an adapter redesign and CPU/row-size validation. No paid fallback.
- Added explicit shared synthetic rehearsal upstream: mandatory separate accounts DB, fixed canonical HTTPS origin, same-host trusted proxy secret, loopback-only listener, Secure host-only session cookies and fail-closed proxy/host/origin checks. Six regression groups; exact-head CI pending. Actual HTTPS proxy, browser access from intended locations, account/root recovery, verified independent backups, production security and institutional data authorization still required. See [deployment feasibility and preflight](docs/DEPLOYMENT_PREFLIGHT.md). No actual network exposure, deployment, account provisioning or billing.
