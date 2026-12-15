# Vahedchi Version 1 release readiness

Checkpoint: 2026-12-15. Technical build v0.12.0 development. **Not released.** Node synthetic reference is retained; Laravel Rust is a test-only engineering candidate. The owner prioritizes quality over time-to-v1. No actual host/DNS/TLS action or real-data release authorization. Read [current handoff](../PROJECT_STATE.md), [active roadmap](../TODO.md), [decision register](DECISIONS.md) and [evidence ledger](EVIDENCE.json). Historical detailed checkpoints are preserved at [handoff history](HANDOFF_HISTORY.md).

## A. Repository acceptance (all gates remain open)

| Gate | Verified synthetic evidence | Required before release |
| --- | --- | --- |
| A1 Scheduling/intake | Node portable engine, durable intake and planner. Rust #62 25 locked groups, schema 14, multi-course preview with two returned drafts separately committed; #56 32 conflicts, #57 54 timing patterns, #60 16 cohort pairs | Scalable projection and full planner/output parity, complete edit/identity/Unicode/coverage and approved timing/quality; integrated real-data guard |
| A2 Education report | Node #30 Chromium five-page A4 landscape PDF, 120 fictional rows and 15 columns; local header/pending/per-class detail, editable XLSX and HTML | Complete target backend/UI integration, review per-offering fields, actual Excel/physical print and institution-approved report |
| A3 Student output | Synthetic continuous seven-day HTML/SVG/PNG/XLSX, stress SVG explicit refusal and alternative output | Actual visual/device/print acceptance and target API/output parity |
| A4 Identity/durability | Node invited accounts/paired encrypted recovery; Rust #42 browser session slice, #43 offline recovery, #44–#60 snapshots and forward migrations, #59 edit/lock replay and #60 schema 14 | Executable runtime/auth/startup invalidation, credential constant-time comparison, scoped throttling, real browser/HTTPS/proxy and independent security; actual stopped-writer backup/file/key custody/restore; full source mapping and rollback |
| A5 Release artifacts/UX | #39 exact-head keyboard and reflow at 320/390/768/1440, six marks; prior product build/browser/consistency gates | Inspect actual visual artifacts, complete manager journey with typed RTL UI, WCAG 2.2 AA, physical print and exact combined release artifact/checksum |
| A6 Resource and latency | #38 service-only synthetic Node peak 191396/294268/390684 KiB for 30/150/500 courses (under proposed 512 MiB); 5-editor bootstrap p95 23/57.71/192.52 ms, header write 43.03/38.10/121.40 ms, education XLSX 13.35/46.27/199.94 ms | Repeatable sustained/stress planner and exports, same-workload full Rust comparison, enforced limits/MemoryHigh pressure, actual host headroom, LCP ≤2.5s, INP ≤200ms, CLS ≤0.1. No cross-runner causal or live speed claim |
| A7 Runtime and supply chain | #29/#30 518 time cases, #40 pinned locked Rust storage plus independent RustSec lanes; #62 exact 25 groups, no new dependencies | Fresh advisory scan, manual license/notices and scanner lock review, executable authenticated full feature and migration parity, reviewed runtime choice and rollback; no production adoption solely from green CI |

Latest code head merged: [28021ab](https://github.com/mohammadrezamie/university-course-scheduler/commit/28021ab6dd4692d4f458f0ad6c43031b97cb623f); [PR #62](https://github.com/mohammadrezamie/university-course-scheduler/pull/62) exact head `ca91dad08857c4021940deb46a7642d179de37bc`, [locked Rust](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49449979251), [Node 22/26 selected outcome](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49449979417), [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49449979170) passed. This is a bounded selected-course read-only preview (20 courses, 100 existing drafts, 128 candidate checks, 20 additions, width 8, 2,000 expansions, 3 alternatives), not whole-term optimality, quality ranking, reservation or batch commit. No release issue closed.

## B. Institutional acceptance — not supplied
- Explicit actual teaching minutes/day/break, practical/mixed and cohort coverage rules; permissible private evaluations and approved quality policy. Synthetic defaults and provisional slots are not official policy.
- Approve real-intake guard, access scope, actual report layout and approval authority; verify whole manager workflow, student output, missing-data behavior in protected setting. Never expose real records or evaluations publicly.

## C. Host/operator acceptance — not executed
- Domain delivery pending owner update. Verify authorization, DNS/TLS and ordinary access from Iran; no host mutation from public repository.
- Dedicated isolated service/user/paths/port/private data and secret, reviewed resource ceilings, actual health of existing services before/after, off-host build/load tests. No Tekin disruption.
- Stop only authorized dedicated writers for paired encrypted backup and independent restore, root recovery/account revocation; private key custody, off-host copy, retention, actual recovery timing and exact release compatibility. Publish only sanitized status.
- [Host kit](SHARED_HOST_DEPLOYMENT.md), [coordinated recovery](COORDINATED_RECOVERY.md), [transition](VAHEDCHI_V1_TRANSITION.md). Do not overwrite newer writes with older backups.

## D. Explicit release decision — not granted
Require exact commit/tag and reviewed artifact checksum, runtime selection and reason, A/B/C results and accountable disposition of remaining findings, rollback preserving all writes and explicit owner approval. Separate private synthetic host rehearsal approval. A merged PR or domain reservation is not permission to release. No automatic production action.

Use [current roadmap](../TODO.md) and [handoff](../PROJECT_STATE.md) for next work; keep evidence and reciprocal DarsChin record aligned. Never publish a percentage completion estimate unsupported by acceptance evidence.

[PR #64](https://github.com/mohammadrezamie/university-course-scheduler/pull/64), exact head `3238d6d921b99b6b46fa4528926fbdb3c659afa5`, merge `bfeba6e23764b527aa459bdba93bed56dd4e9955`: [Rust 27/27](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49539449621), [Node](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49539449647), [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49539449533) passed. Atomic batch rollback, single-writer contention and exact logical recovery qualified only in research. Full runtime, scaling and API/UI acceptance remain open.

## Mandatory scope gate — VC-009 (owner decision)
[#66](https://github.com/mohammadrezamie/university-course-scheduler/issues/66) blocks V1 and A1/A4/A5/A6/A7: qualify isolated root-provisioned management workspaces, equal scoped manager/representative permissions, at least 200 planning files per manager, explicit shared offerings and independent scenarios, precise private root/manager/representative actor audit, deny cross-scope access/revocation, scoped migration/recovery and RTL journey. See [full acceptance](WORKSPACE_ISOLATION.md). Existing single-workspace tests do not establish tenant isolation. No real-data or executable adoption before scope boundary design and qualification.

## Mandatory consolidated offering gate — VC-010
[#68](https://github.com/mohammadrezamie/university-course-scheduler/issues/68) blocks V1 along with #66: distinct chart/course identity, explicit consolidated offering participation, exact fractional credits, reviewed different-credit/type coverage and physical workload, independent external responsibility and appointment, scoped authorization, audit/recovery, actual export parity. Existing integer-credit and single-course research are not sufficient. See [consolidated offerings](CONSOLIDATED_OFFERINGS.md). Complete documentation preflight before coding.

## VC-011 owner output/brand gate
A1/A2/A3/A5 require explicit cross-cohort/degree/major sharing with approved common substance and seat reconciliation, reference-matching editable print-ready XLSX first, separate readable student weekly PNG by major/degree, exact Vahedchi header/footer plus six original footer marks. Direct PDF deferred; prior synthetic exports are not final visual acceptance. See [full acceptance](EXPORT_AND_BRAND_ACCEPTANCE.md).

A5 visual gate: [premium UI journeys](PREMIUM_UI_JOURNEYS.md) adds explicit screen hierarchy, empty/loading/error/stale states, shared offering edit and audit inspection, and actual screenshot review before acceptance. Prior prototypes are not final visual acceptance. Course-progress candidate 30-group synthetic evidence is recorded in [performance](PERFORMANCE.md); current scoped integration remains open.
