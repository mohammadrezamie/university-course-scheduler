# Department manager workflow: first usable rehearsal

Owner direction: mature the standalone University Course Scheduler quickly, publish it as Vahedchi Version 1 after the gates, and later incorporate the working module into the complete DarsChin product. Retain all six footer marks and approved shared identity. No deployment until owner announces domain/host readiness.

## First named empty workspace

The existing seeded demonstration remains unchanged. In a private disposable directory, use Node 22.13+:

```sh
npm run local:init-empty -- /private/new-workspace.sqlite "Synthetic first term"
npm run local:start -- /private/new-workspace.sqlite
```

The explicit initializer refuses an existing file or invalid name. It creates a single active term (T-1) with empty course, instructor, eligibility, availability, demand, alias, assignment and assessment rows. The next term receives T-2; no backup/schema migration. **The time template and quality policy are still synthetic**, with default suggested criteria; this is a rehearsal with no sample people, not a release authorization for actual records. Invited-account mode remains optional only for loopback; shared rehearsal requires it.

## Guided workflow

The first empty workspace opens the overview. Seven task links expose the current evidence: course catalog, instructors, demand, eligible instructors, eligible instructors with recorded confirmed availability, remaining classes and exports. The setup indicator measures input coverage only. It does not certify conflict-free scheduling, instructor sufficiency, complete availability, official rules or report approval. Courses with positive demand and no compatible slot signature are named; provisional slots remain clearly flagged. Existing validation/assignment/proposal engine and whole-term conflicts remain authoritative. Empty input sections guide the operator to start or return to overview.

The local HTTP adapter now returns term selection, role, scoped academic registry and intake from one consistent SQLite snapshot through schedulerBootstrap. Initial null request selects the first active term; existing revision required for subsequent named-term reads. Member/root role derives from authenticated identity. Startup, refresh and term switch use one call instead of the former four/three/three; no field latency claim. Offline demo and Apps Script use their previous adapters. No shared private cache. Existing stale-write rejection remains.

Login and root-account administration now include the same six static supplied footer marks as the landing and workspace. No remote asset dependency. Tests exercise empty creation, data entry, durable schedule/report and actor history, exact IDs, stale/bootstrap rejection, browser first-step interaction and the footer invariant. PR #25 passed push and PR CI (49425820266), including Node, builds, artifact consistency and Chromium; merged at 91adac81c4f7d89b0218c24b0a380e7dc02c0933.

## Immediate remaining release gates

1. Approved institution time policy, including unsupported mixed/practical credit signatures; no fabricated official slot definitions. Non-synthetic intake and quality-policy configuration must be explicit, reviewed and tested. Existing demo-only scope intentionally remains.
2. Finish persisted education report header, official print/XLSX and task/visual acceptance, security review of independent accounts and actual operational encrypted recovery.
3. Owner-authorized host preflight, private synthetic rehearsal, DNS/TLS and ordinary Iran access; explicit real-data release authorization. Future full-product module integration and versioned data/identity mapping are separate reviewed stages.

## Practical and mixed time slots

In the multi-term demo/local workspace's time-rules page, enter theory units (0–20), practical units (1–20), start/end and optional paired break endpoints. The server verifies exact teaching duration against the current synthetic per-credit rules, configured day bounds, declared break and all engine invariants. Newly added slots are provisional, have stable IDs derived from signature/segments, are append-only (no history rewrite), and are not copied into a new term. Maximum 100 added slots per term. The ordinary assignment engine selects matching credit signatures and rejects conflicts, missing eligibility or availability. Approval remains blocked in synthetic mode. The Apps Script intake form does not expose this new authoring action; existing parser compatibility is retained. Five Node groups and a Chromium interaction added, CI pending. Actual academic rule review remains mandatory.

## Pending demand reports
Before all classes are assigned, use the education report page to choose a course with remaining demand and save common notes and per-class proposed capacity. Unassigned rows remain explicitly drafts; no schedule or instructor is created, and saved class details remain separate. Verify output and review defaults if the credit signature changes. This increment is synthetic only. PR #31 exact head 5caf82a44f613a33c77d76bcd6708520b8ef5885 passed Node 22/26, both builds, generated consistency, baseline, seven pending-education checks and Chromium ([run 49430562751](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49430562751)); merged at c3fea2ec2fd7bcec365693133dce072d98ba4ccc.

## Higher-credit theory and timing coverage
Timing page displays positive whole-term demand grouped by exact theory/practical signature, count of compatible slots, and provisional count. It is not proof of available instructors, conflict-free allocations, or official timing. Use the existing custom-slot form for practical/mixed or pure theory 4–20 credits; 1–3 theory stay on existing patterns. Pure theory custom slots use the existing deterministic M_ identifier scheme and are append-only and provisional. Exact duration and declared breaks are enforced; no new term copy or approval. CI pending.
