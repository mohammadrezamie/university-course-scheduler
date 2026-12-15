# Successor migration inventory (read-only; not an importer)

Current source: Vahedchi v1 logical workspace (registry, term stores, events, sequence, optional education details) and separate account schema 1. Candidate target: DarsChin PR #506 at 6f0154d812e3b6154b366e5783fb25a9f186dd7e, `server/db/database.ts` DatabaseSchema and `src/domain/published-course-identity.ts`. Graphify main 13280a3 only; exact branch reviewed directly. This is a candidate mapping, not permission to insert data or claim equivalence.

| V1 source | Candidate target | Required reconciliation |
| --- | --- | --- |
| Registry term IDs, archived state | academicTerms | Explicit scope and archive status, stable crosswalk |
| Program / degree / major and section-program links | universities, campuses, degreeLevels, majors, tracks, curricula | V1 has no authoritative university/campus identity; owner-approved mapping required, never invent a scope |
| Per-term course catalogs and aliases | courses, curriculumCourses | Scope term-local IDs, preserve changed credit/type and alias history, do not collapse into one course solely by title |
| Instructor eligibility, availability, demand and sections | courseOfferings, demandSurveys, demandResponses; manager workflow | Aggregated manager demand is not individual student responses; no fabricated student identities. Verify actual instructor/availability/assignment target contracts before import |
| Private quality assessments and report details | no confirmed equivalent in inspected DatabaseSchema | Keep protected v1 module or design explicit target extension; never drop notes, exam data, equivalent rows, capacity zero or assessment history |
| Domain events and account audit | auditLogs | Preserve original actor IDs and event ordering; target role/actor shape requires explicit reconciliation |
| Account IDs, roles, active state and generation | users, refreshSessions | Different identity/auth contract, no copied plaintext or verifier unless independently compatible and reviewed. Prefer secure invite/reset with original actor crosswalk; never import old sessions |
| V1 backup and schema migration journal | target private recovery evidence | Retain original authenticated recovery set; paired backup is not target exchange format |

DarsChin catalog restore intentionally leaves student accounts, student plans, responses and security state untouched. Do not use the browser catalog restore as full migration. Preserve target existing data. Define versioned exchange schema and explicit mapping/reconciliation report, including unrepresented fields, before writing importer. Run synthetic import into an isolated copy with counts, field/relation checks, access denials and export equivalence; unknown fields fail closed. No academic inference, live records, schema changes or migration in this checkpoint.

See [transition contract](VAHEDCHI_V1_TRANSITION.md) and [DarsChin migration preflight](https://github.com/mohammadrezamie/DarsChin/blob/13280a3a8305c80749040b989dd471308da30f72/docs/ACADEMIC_MIGRATION_PREFLIGHT.md).

## Owner-directed integration of the working module

The goal is to incorporate the mature v1 scheduler as the full product's department-manager module, not obligatorily rewrite it. Identify an explicit boundary for the portable engine, scheduling workflow, report builders and data adapter. Preserve existing student and account scopes; compare exact target manager API and authorization before any integration. The v1 blank initializer and bootstrap retain existing record formats and are not an import protocol. No target runtime implementation in this batch.

- Parallel read-only migration preflight v1 candidate on merged #43 main, independent of in-flight #44/#45. Node source validation and exact decoded-state reconciliation; explicit registry/store/table inventory, version/revision/count summary, unknown data refusal, no credentials/IDs/academic values or destination writes in output. Always blocks import and names unresolved full schema, revision/audit/identity/credential differences, journal/sequence, backup and isolated reconciliation gates. Tests use actual temporary Node workspace/account stores, archived term, header, program, evaluation rows, disabled member and unchanged source checks; new CI pending. No new dependency or production data access. #45 Node contract lane 49440489081 and docs 49440489090 passed on 14926a968ccc2a57c73850bd2af5e173f77ccc06; Rust and corrected #44 pending at observation.
