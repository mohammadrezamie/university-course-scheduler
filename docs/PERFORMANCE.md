# Zero-cost performance engineering plan

Status: initial Apps Script one-call bootstrap implemented in source; CI pending, actual service latency not measured. Execution tracker: [issue #6](https://github.com/mohammadrezamie/university-course-scheduler/issues/6).

## Constraints and ownership

- The owner requires zero mandatory operating cost: no paid hosting, database, domain, subscription, billing activation or metered add-on. Verify current consumer-account quotas and terms before a release. Free does not mean unlimited.
- Keep the existing Apps Script pilot and portable scheduling core. No platform migration, new production deployment, or live data access is authorized by this plan.
- This is a P1 workstream within #6, alongside P0. #1 owns transactional persistence and migrations; #2 owns identity and revocation; #3 owns planning/intake; #4 owns reports; #5 and #7 own release and recovery. Do not duplicate their implementation or alter their acceptance criteria. Coordinate shared adapters through small reviewed interfaces; avoid concurrent edits to the same files. No schema/API changes without the owning issue's review.
- Use fictional data only in the public repository, CI and performance evidence. Keep real records, private identifiers and credentials out of caches, browser persistent storage and logs. Preserve authorization, audit, revision checks, conflict detection and durability. Performance is never a reason to bypass them.

## 1. Establish a reproducible baseline

Record exact commit, browser/device, network profile, fixture sizes, deployment type, account/quota context and timestamp. Distinguish local synthetic demo from isolated Apps Script pilot; do not treat local speed as live latency.
- Fixture profiles: small (30 courses, 15 instructors, 60 offerings), medium (150/60/300), stress (500/200/1000). Use deterministic generated records and realistic constraints; adapt fixtures to the domain model and document actual counts.
- Measure first usable screen, initial data load, term switch, filtering, edit acknowledgement, durable save, manual conflict check, automatic proposal and exports. Separate browser rendering, RPC round-trip, server computation and storage access where observable.
- Capture cold-like first requests and warm repeats separately (at least 20 samples per profile/operation where quotas permit), p50/p95, errors, payload bytes, service calls per action and long tasks. Report sample size and limitations; first request is not proof of a server cold start.
- Exercise bounded simultaneous synthetic users (1, 3, 5), respecting quotas and isolated-pilot approval. Never run unbounded load against Google or production.

## 2. Optimize only measured bottlenecks

### Apps Script / adapter
- Consolidate initial reads into a bounded bootstrap call; avoid RPC waterfalls and duplicate in-flight reads. Fetch current term and essential metadata first, optional panels on demand. Keep error handlers and cancellation/stale-response guards.
- Batch spreadsheet range reads/writes where the active adapter uses Sheets. Avoid per-row or per-cell service calls and redundant flushes; measure calls. Preserve the storage adapter's approved commit/lock/revision protocol; batching alone does not provide transactions.
- Cache only authorized, safe derived results where beneficial. Use bounded TTL, term/revision keys and invalidation after successful writes. Cache misses/evictions must work normally. Do not cache credentials, sensitive evaluations or private user payloads in shared cache. Never trust a cached permission decision; check current authorization on protected operations. Cache is not durable storage.
- Apply bounded retries only to transient, retry-safe reads or idempotent writes; use backoff and explicit error states. Prevent duplicate writes and quota exhaustion. Keep quota headroom and fail safely.

### Browser / portable core
- Render a responsive shell, defer secondary panels, paginate large tables, debounce search, minimize full rerenders and avoid duplicate asset loads. Measure before adding complexity.
- Profile planner/conflict loops and use indexes or memoization only where result equivalence is tested. Consider a Web Worker for expensive pure computation only after confirming Apps Script HTML-service compatibility; keep a synchronous fallback. Server must still validate authoritative changes.
- Use in-memory client cache only for authorized data, clear it on sign-out or access changes. Persistent browser storage is restricted to non-sensitive preferences or synthetic data; never persist real records or authentication secrets for speed.
- Show saving/pending/error states; do not report success until durable acknowledgement. Handle stale revisions and preserve unsaved input where safe.
- Retain current RTL, accessibility, branding, report and export contracts. No framework rewrite or new runtime dependency without a measured need and review.

## 3. Provisional performance targets

These are engineering goals, not measured claims or guarantees. Reassess against baseline with evidence.
- Medium fixture: p95 local filter/interaction response <= 150 ms; no recurring main-thread tasks over 50 ms during normal filtering.
- Warm pilot: aim for p95 initial essential data and routine read <= 2 s, durable edit acknowledgement <= 3 s, measured separately from cold-like startup and network variability.
- Reduce redundant RPC/service calls and target at least 30% p95 improvement for the measured dominant bottleneck, when feasible; record baseline and after values rather than inventing gains.
- Planner and export: report p95 at each fixture size; no output, correctness, or responsiveness regression. Prefer visible progress for lengthy work rather than misleading instant completion.
- No added mandatory cost, unauthorized data disclosure, lost writes, authorization bypass, stale overwrite or quota-related failure in the agreed synthetic test profile. Document limitations and quota budget. No hidden paid fallback.

## 4. Integration and release evidence

Use an isolated branch for code implementation; group related optimizations into a coherent increment. Start with profiling and safe UI/RPC work that does not collide with P0. Integrate persistence-dependent tuning only after coordination with #1/#2. Run existing Node tests, both builds, Chromium smoke, new performance/call-count regression tests, cache invalidation and authorization/concurrency checks as applicable. Preserve generated artifact reproducibility. Use tolerant timing gates in CI; stable call-count/correctness assertions are preferred over flaky hard timing assertions. Record exact-head evidence, before/after table and rollback instructions in the issue. Private live-like pilot verification and deployment remain under #5/#7 and owner approval.

If quota or latency still prevents acceptable operation, document evidence and compare genuinely zero-cost alternatives, access from the intended user location, privacy, durability, limits and migration cost. No migration or paid service without explicit owner approval.

## Official references

- [Apps Script performance best practices](https://developers.google.com/apps-script/guides/support/best-practices)
- [HTML Service best practices](https://developers.google.com/apps-script/guides/html/best-practices)
- [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas)
- [CacheService behavior](https://developers.google.com/apps-script/reference/cache/cache-service)
- [Client/server communication](https://developers.google.com/apps-script/guides/html/communication)

Initial call-count improvement: Apps Script startup now makes one authorized schedulerBootstrap call instead of schedulerPilotTerms + schedulerSession + schedulerIntakeRead; refresh one instead of two. It reuses the current locked intake snapshot; no shared confidential cache, no bypass of authorization. Mocked browser coverage checks initial RPC count. This is not a measured live speedup. Continue with batched Sheets reads, profiling and durable write correctness before wider changes.

## Modern runtime baseline
Run `npm run perf:baseline` on a disposable checkout. It opens a temporary seeded synthetic SQLite workspace and reports first timed call, 20 repeat samples, p50/p95 and serialized first-response bytes for bootstrap, manual candidate read, student SVG and education XLSX. Includes Node/V8/SQLite/fixture inventory and does not issue writes or network traffic. It is an in-process small-fixture sample, not a browser, concurrency or real host benchmark. CI compares patched Node 22 and 26 with no hard timing gate. Medium/stress fixtures, write/worker profiling and browser Web Vitals remain required. See [technology strategy](TECHNOLOGY_STRATEGY.md).

### Recorded small synthetic baseline (PR #28)
| Operation | p95 Node 22.24.0 (ms) | p95 Node 26.15.0 (ms) | Response JSON bytes |
| --- | ---: | ---: | ---: |
| Bootstrap | 2.92 | 3.95 | 14402 |
| Manual candidates | 4.65 | 5.72 | 398 |
| Student SVG | 4.99 | 4.80 | 6413 |
| Education XLSX | 7.98 | 10.30 | 68115 |
Run 49427637181, jobs 152144103334 and 152144104970, 20 repeat samples, Linux x64, SQLite 3.54.1, 3 courses/3 instructors/0 sections. Different CI runners; no causal speed comparison, HTTP, browser, concurrent writes or live host measurement. Both passed. Native kernel conformance is correctness-only and not a performance benchmark. Full same-host controlled comparison is required.

## Authenticated multi-editor profile
Run `npm run perf:editors` in disposable Linux QA only. No external URL or file argument; temporary fixture databases are created from validated synthetic state. Profiles: 30/15/60, 150/60/300, 500/200/1000 courses/instructors/total required offerings, half assigned and half pending; pure 3-credit theory, one eligible instructor per course, seven-day full availability, no rooms or cohorts, deliberately simple conflict-free assignments. Five actual invited members authenticate via loopback HTTP. For each of 1/3/5 editors, five rounds of concurrent bootstrap reads and same-revision header writes require exactly one durable winner and N-1 HTTP 409 stale responses, verify actor and saved field, and reopen after 15 commits. Counts of expected rejections are not unexpected errors. Three actual SVG and XLSX RPC samples per profile validate file signatures. Report descriptive p50/p95/p99/max, response JSON bytes, aggregate process CPU and elapsed time, process-wide peak RSS (KiB on Linux, cumulative across profiles), DB size. Five/15/25 read samples and five write winners per count are too few for reliable tail estimates; not a cold-start, browser, full planner, multi-process, real-host or runtime-comparison benchmark. Fixture setup excluded from elapsed/CPU interval, not from cumulative peak RSS. CI workflow is isolated; initial results pending. No timing pass threshold; correctness failures fail the job. No performance guarantee or release approval.

### Initial exact-head results (PR #35, run 49433849317)

| Profile | Five-editor bootstrap p95 ms (25 samples) | Durable header write p95 ms (5 winners) | Education XLSX p95 ms (3 samples) | Cumulative process peak RSS KiB |
| --- | ---: | ---: | ---: | ---: |
| Small | 21.72 | 25.88 | 17.63 | 223836 |
| Medium | 60.04 | 79.43 | 64.92 | 306028 |

Each completed profile accepted 15 writes, rejected 30 expected stale contenders (10 with three and 20 with five editors), no unexpected errors and verified restart. Medium bootstrap response max 274251 bytes; education XLSX response JSON 1187655 bytes. Stress failed with 400 instead of 200, no complete metrics; likely SVG width guard, not yet confirmed. PR #35 initial exact head 1289103280a1e5f7e4ebfddcf99da31050a38e16: product (49433849200) and docs (49433849150) passed; capacity (49433849317) failed on stress profile with HTTP 400 instead of 200, operation not identified in original log. Small and medium completed all assertions; measured results preserved. Static review identifies oversized student SVG as likely cause: stress fixture has 200 concurrent lanes and existing width ceiling 24000px. New test computes geometry independently, requires exact guarded refusal and successful student XLSX/HTML and education XLSX, reports operation-specific diagnostics. Other HTTP failures remain failures. No higher SVG cap or data truncation. These are descriptive loopback samples on one CI process, not host capacity or reliable tail-latency estimates. Corrected CI pending.

### Corrected profile (PR #35 run 49434367285)
| Courses | Five-editor bootstrap p95 ms | Durable header write p95 ms | Education XLSX p95 ms | Cumulative peak RSS KiB |
| --- | ---: | ---: | ---: | ---: |
| 30 | 23.12 | 27.50 | 15.56 | 223920 |
| 150 | 59.14 | 71.16 | 52.70 | 321996 |
| 500 | 205.58 | 258.11 | 175.31 | 593104 |
PR #35 corrected head e4c48e52a0c2843a65a692d66a5200a677064b3f passed product 49434367280, docs 49434367324 and capacity 49434367285; merged 99c370ce005dadf410ad31bff83ff0d34a60fa3c. All three profiles verified 15 durable commits and 30 expected stale rejections each, restart and full XLSX/HTML. Stress SVG 47504px was explicitly refused at unchanged 24000px ceiling. Cumulative peak RSS 593104 KiB (~579 MiB), including fixture/setup and prior profiles; exceeds proposed 512 MiB service cap in this benchmark process, not proof of actual production memory. No host acceptance. Stress max bootstrap response 899575 bytes, education XLSX JSON 3884765 bytes, student XLSX JSON 1595909 bytes. No unexpected errors. Separate child-process planner parity/profile compares exact baseline 99c370c with candidate, three samples each, full output digests and expansion counts, input immutability and audit. New CI pending. Read-only optimization avoids redundant domain reconstruction; no cache, no bypass. Compare rerun capacity on separate runners descriptively, not causal proof. Whole-process peak includes setup and previous profiles; isolated production process and actual host measurements remain necessary.

## Planner parity and capacity rerun (#36)
PR #36 exact head 416cc4728cfe3d82824a2ae30257cd11e015735e passed product 49434937113, docs 49434937114, capacity 49434937221 and planner parity/profile 49434937308; merged 6b54149db14cb8b6c6ab16019b53b29cd241a1f1. All seven full-result digests/expansion counts matched. Same-runner separate child peak RSS 146020 -> 96028 KiB, CPU 376 -> 269 ms, wide median 36.61 -> 19.40 ms, quality 20.49 -> 15.81 ms (3 samples/case). Capacity stress cumulative RSS 538312 KiB (~526 MiB); five-editor bootstrap p95 319.28 ms, durable header write 422.87 ms, education XLSX 182.89 ms. Different runner than #35, no causal HTTP speed claim; still above proposed 512 MiB cap.

### Next measurement design
Index private active sections by day/instructor and count by course, preserve encounter order, edit exclusions, cancelled behavior and full warning/error order. Return detached timetable snapshots to prevent invalidating indexes. Add direct exact previous-scheduler parity on 64 deterministic fixtures and compare baseline planner with its actual original scheduler. Capacity harness now stores only timing/byte observations and uses fresh child per profile; peak RSS includes fixture and loopback client/server, not isolated production service. New exact-head CI pending; do not compare fresh-child RSS directly to previous cumulative values. No live load or claim of improved HTTP timing.

## Independent profile evidence (#37)
| Courses | Five-editor bootstrap p95 ms | Durable header write p95 ms | Education XLSX p95 ms | Benchmark process peak KiB |
| --- | ---: | ---: | ---: | ---: |
| 30 | 32.44 | 40.89 | 17.69 | 222640 |
| 150 | 79.42 | 93.05 | 90.33 | 313976 |
| 500 | 246.22 | 288.06 | 198.14 | 437960 |
PR #37 exact head 157e726358da6d5a18188a5d12cf4c44744984bb passed product 49435512075, docs 49435512144, planner and 4864 direct prior-core comparisons across 64 generated fixtures 49435512197, capacity 49435512222, native time conformance 49435512175 and Laravel locked HTTP 49435512244; merged 6324057feeff511441709f1074aafbc056b0c711. Independent profile benchmark process peaks 222640/313976/437960 KiB (30/150/500 courses); five-editor bootstrap p95 32.44/79.42/246.22 ms, header write 40.89/93.05/288.06 ms, education XLSX 17.69/90.33/198.14 ms. All correctness assertions passed. Method changed versus earlier cumulative tests; different runners and client/fixture overhead prevent causal speed or service-memory claims. Same-runner combined planner/core baseline RSS 149368 -> 97920 KiB, CPU 559 -> 276 ms; seven full outputs/expansions matched, only three samples per case.

## Service-only profile (next exact-head gate)
Isolate the actual loopback service in a dedicated fresh Node process for every synthetic profile, using private IPC lifecycle only, temporary harness-owned databases and no external target. Keep authenticated concurrency, 15 commits, 30 stale rejections, actor, complete exports and restart checks. Collect service-only peak RSS, shutdown RSS/heap and CPU separately from fixture/client peak and elapsed observations, report whether observed service peak is within proposed 512 MiB (informational, not enforced cgroup or host approval). Exact CI pending; no change to application runtime, protocol, schema or resource limits. Linux maxRSS KiB is per process; no sums of non-simultaneous peaks. Client CPU interval excludes setup, service CPU includes startup/shutdown. No assertion that arbitrary user workloads stay below budget. No actual service configuration changes or paid infrastructure.

## Service-only results (#38)
PR #38 exact head 234d4da81e36c995d05f5eb82e266ad0475cceb8 passed product 49435965092, docs 49435965090 and isolated capacity 49435965102; merged e88ee1ae7a3267a4335ac632d3472a0a98fdc8cf. Actual service peak RSS 191396/294268/390684 KiB for 30/150/500 courses (187/287/382 MiB rounded), all under proposed 512 MiB. Five-editor bootstrap p95 23.00/57.71/192.52 ms, header write 43.03/38.10/121.40 ms, education XLSX 13.35/46.27/199.94 ms. All durability and fallback assertions passed. Synthetic short loopback run, no enforced cgroup, long-running or real host evidence.
| Courses | Service peak KiB | Client/fixture peak KiB |
| --- | ---: | ---: |
| 30 | 191396 | 116596 |
| 150 | 294268 | 170896 |
| 500 | 390684 | 294864 |
Do not sum non-simultaneous peaks or extrapolate to arbitrary workloads. No change to proposed service limits; MemoryHigh 256 MiB still needs pressure/latency review.

## Course-progress projection evidence
[PR #65](https://github.com/mohammadrezamie/university-course-scheduler/pull/65) combined head `e29247c1e7f0619b7fa08242895ccd556dd60382` passed [30 locked Rust groups](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49540339273) and [documentation](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49540339219). Actual synthetic HTTP setup and traversal: 500 courses, 125 instructors, 500 manual drafts, four complete 100-course-page traversals (20 authenticated reads). The test captured timing/payload internally, but successful test output was captured by the harness; numerical latency/payload values are not visible in the retrieved CI log. No numeric performance claim. The initial head `f374cb3878a6e12d36296918d9705a635d83b6da` separately passed 27 groups and 150-course traversal ([Rust](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49539875814), [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49539875665)).
This is a simple two-day/two mixed-slot fixture, no cohorts or mandatory rooms. Timing setup excluded, in-process authenticated HTTP harness, no browser/network/peak RSS or full planner comparison. Future exact-head CI must retain successful timing/payload samples without exposing private data. Reconciliation with current documentation pending exact combined CI.


## Integrated planner workload and diagnostic candidate — #111
Prior combined exact head `8122107fab3cb181fb73c8bdf63a1b269c91d676` passed [actual Rust/process and Chromium report](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49630562110), [Node pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49630561917), [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49630561817), education header and migration inventory. Issue linkage skipped on draft. Independently downloaded artifact 16921644059: nested ZIP CRCs valid; both workbooks parsed with an independent OOXML reader, 15 columns, repeated rows 1–7, A4 landscape, literal formula-like course title, text leading-zero code, numeric zero/blank, exact 1.5+0.5 credit and split teaching times. Visually inspected actual overlapping weekly PNG (4128×2950) and 390-pixel mobile preview with two legible cards and seven footer assets; all seven mobile pages decode at 840 physical pixels wide. This is synthetic inspection, not private institutional Excel/print approval or release.
New code exposes stage-local rejection counts without scores or private provenance, and per-target best-proposal disposition, distinguishing a bounded search omission from a known precondition failure (no global optimality claim). Add actual disposable process workload: 205 manager-created files each with course and demand, cursor traversal, one populated teaching context with five parallel groups of one course plus another course, explicit quality/credit/room/time limits, three rounds of five concurrent authenticated deterministic previews, unknown demand and foreign denial, injected audit rollback and simultaneous manager/representative commit race, demand/physical occupancy/report/restart reconciliation. Record numeric preview p50/p95/p99, response bytes, bounded expansions, process RSS/HWM and CPU ticks in synthetic CI artifact (debug build, not production ceiling). No Node identical-workload parity or full-term across all 205 files, no measured results until exact CI. No schema/package changes, live data or deployment. Relevant current scope, scheduler, export and resource docs reviewed; historical corpus selective. #109/#112/#113 institutional/private acceptance and #105 independent review remain open; #111 only closes on full acceptance.


Workload correction: exact head `9fc272fb9b3047030a97f0e75e27d84640ac8f48` [CI 49632462603](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49632462603) passed all 44 locked Rust groups, prior actual report/teaching/recovery journeys, but new process workload failed on login HTTP 429 rather than 200. The fixture originally made 21 sign-ins across restarts in a single persisted 20-login/minute legacy research window. Reduce reauthentication to actors actually used at each restart (13 total), preserving all five-editor preview, two-writer race, rollback and restart assertions; do not change production or candidate throttle. Diagnosis is based on exact log and source, not a confirmed new pass. New exact CI required.


## Integrated 205-file workload and common-domain reference qualification — #111
Exact integrated `210dfe117002f386939d22159bce1a0b7d044f74` [CI 49633879093](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49633879093) passed 46 locked Rust groups and actual all integrated journeys, including invitation/revoke/reset, migration, external, report, teaching, 205 populated files and five concurrent actors. [Supply chain](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49633879143), Node, header, inventory and docs passed (issue link skipped draft). Actual log and artifact 16925001742: debug service 15 previews, p50 90.07 ms / p95 153.05 ms / p99 153.05 ms, 1995 expansions, 20,687 response bytes, concurrent apply 53 ms, setup 1265 ms, HWM 57,740 KiB; one scheduled context, six sessions, five parallel groups of one course. Not release/hardware capacity evidence. The new candidate compares the exact common two-course six-slot subset against the existing independent Node planner, audits Rust proposals with the Node validator, requires complete demand/no excess and repeated deterministic output, records separate child CPU/RSS and three sequential Rust HTTP and Node pure-solver samples. Different ranking objectives and measurement boundaries prohibit a service speed/parity claim; unknown demand remains separately tested. Extend the real 205-file fixture to schedule every remaining file in 17 explicitly independent 12-file contexts with actual authorized intake, direct quality, credit and occupied caps, policy, revision pins, deterministic preview/apply, room conflict checks, demand and report readback. Test all 205 student projections, 210 sessions total, and sample actual XLSX per context; compare all projections after stopped-writer encrypted restore if within existing 4 MiB limit, otherwise verify fail-closed backup and exact restart. No cross-context physical resource equivalence or single global optimizer, new schema/dependency or private data. Exact new CI pending; independent review and institutional approval remain outstanding. Historical corpus selective.
