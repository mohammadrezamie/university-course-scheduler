# Runtime-only deployment contract

## Renderer permit lifetime and version paths (#217)

Use only the exact application root `/opt/vahedchi-live/releases/<commit>` and renderer root `/opt/vahedchi-live/renderers/<rendererArchiveSha256>` from the matched scope. Substitute the reviewed renderer archive digest consistently in the service and AppArmor templates. The renderer manifest digest authenticates the inventory separately. A version alias or another directory containing identical bytes is rejected.

Before walking either tree, the renderer bounds the remaining permit lifetime with a monotonic deadline. A backward wall-clock observation or expiration closes the gate until restart. A five-second idle timer repeats custody verification alongside request and handoff checks. Withdrawal stops the listener, disconnects active transfers and closes Chromium. Timer delivery depends on the event loop. Data already sent cannot be retracted. On a refusal, keep the service inactive, investigate the exact scope and clock, and repeat independent authorization before restart. Do not recover by restoring a stale permit.

This is a renderer safeguard only. Writer revocation, actual host isolation and independent production acceptance remain separate gates.

## Live host service templates (off-host only)

The three new templates are operator review inputs, not runtime payload or installed units. Replace only reviewed commit, renderer digest and Chromium revision placeholders off-host; bind exact rendered bytes in the reviewed scope. Separate writer and renderer UIDs share only read-only code/control groups. Only writer has a writable live-state directory; renderer cannot access state, and both services explicitly exclude offline secrets/backup paths. Both are loopback-only, core dumps disabled, automatic restart disabled, and have no Install section. Keep Chromium sandbox and global Ubuntu userns restriction enabled; the AppArmor rule applies to one exact renderer version/revision. The existing TLS proxy stays deny-all. Actual systemd validation, ACL enforcement, sandbox, private host rehearsal, receiver and recovery remain mandatory; no command or installation is authorized by this source.


## Protected live renderer entrypoint (candidate only)

The existing packaged `deploy/scoped/export-rehearsal.cjs` entrypoint accepts an explicit `live` argument, separate from the no-argument synthetic command. It refuses the synthetic flag, NODE_OPTIONS and NODE_PATH. In addition to the fixed protected scope/trust/permit/review evidence files, it requires root-owned mode-0640 `renderer-request.json` and `renderer-manifest.json` under `/etc/vahedchi-live`. The canonical request field order is schema, scopeSha256, candidateDir, rendererDir, backendPort, port, reviewEvidenceSha256, decision, officialPublication; schema `vahedchi-live-renderer-request-v1`, fixed ports 18765/18766, disjoint canonical immutable roots under `/opt/vahedchi-live/`, decision approved, publication false. Verify the exact runtime receipt and renderer inventory digests against the scope and all listed mapped tree bytes, with no extra entries, then pin metadata and recheck custody on requests. Sandbox stays enabled. These inventories are qualification evidence, not permission to transfer synthetic-only artifacts to production. Actual live receiver, root-controlled service isolation, sandbox/ACL/host process qualification and independent review are still required. No actual host command or proxy activation is authorized.


## Protected live loopback command (candidate only)

A separate `live-serve` command accepts no extra arguments and refuses any synthetic-mode flag. The non-root service must have read-only custody access to `/etc/vahedchi-live/{scope.json,trusted.json,serve-request.json,review-evidence.json,activation.json}` under the same canonical root-owned file/ancestor policy. The canonical serving request field order is schema, scopeSha256, storeDir, port, reviewEvidenceSha256, decision, officialPublication; schema `vahedchi-live-serve-request-v1`, exact scope, absolute private store, port 18765, decision approved, officialPublication false. The evidence file is bounded to 1 MiB; its exact digest must match the permit and request. The process does not evaluate opaque evidence or replace independent review. Startup and each guarded request recheck original input identity and bytes plus permit validity. The listener remains loopback only; no public proxy or actual production renderer installation or activation. This is candidate source documentation, not a host runbook or release authorization.


## Live report attachment boundary (library only)

The synthetic renderer remains synthetic-only. The separate live handler requires an explicit independently controlled custody callback and checks it before and after a bounded live-only backend health probe, both before rendering and immediately before attachment handoff after the second revision-pinned authenticated snapshot. Synthetic mode, non-no-store health, malformed health or custody denial latches this handler instance closed. Backend health is not proof of independent custody or runtime artifact verification. No new executable production renderer entrypoint, host unit or proxy activation is authorized by this library. Actual protected custody binding, exact verified artifacts and sandbox/host tests remain mandatory.


## Protected inactive provisioning extension (candidate only)

The same canonical offline request now also supports `initialize` and `bootstrap-root` with only storeDir populated. Bootstrap additionally reads `/etc/vahedchi-live/root-bootstrap.secret`, exactly 64 lowercase nonzero hexadecimal bytes, mode 0640 and the same root-owned custody constraints. This is an independently generated 256-bit credential; it is not returned, logged or copied into the live data directory. The operator must retire the input through separately approved secure custody after successful bootstrap; the service cannot delete the root-owned file. Initialization and bootstrap recheck protected inputs and permit before and inside transactions and before commit, before receipt, and after sync. Revocation before commit rolls back; already consumed reservations/attempts cannot be reused. A late refusal may leave committed data or a non-activating receipt; independent reconciliation is mandatory. This is a candidate source contract, not production instructions. Live listening remains unavailable from this command.


## Protected offline command adapter (candidate only)

The executable accepts exactly `live-offline`, with `VAHEDCHI_SYNTHETIC_ONLY` absent and no extra arguments. As the non-root service UID, read only `/etc/vahedchi-live/{scope.json,trusted.json,offline-request.json}` plus `backup.key` (exactly 32 bytes for backup/recovery) and existing `activation.json`. All inputs must be root-owned single-link regular files of mode 0640 under canonical root-owned non-group/world-writable ancestors. Scope and trusted JSON use the exact Rust contract field order and final newline; the operator request is canonical JSON in the order `schema`, `action`, `scopeSha256`, `storeDir`, `destination`, `envelope`, `envelopeSha256` with explicit nulls for unused fields. Schema is `vahedchi-live-offline-request-v1`; actions `inspect`, `stage-backup`, `inspect-recovery`. The first requires only storeDir; the second additionally destination; the third requires destination, envelope and independently retained envelopeSha256, with storeDir null. Absolute separated paths, exact current permit, exact binary, bounded protected input and digest checks are mandatory. Recheck root input identity/content and authorization during backup/recovery; an already-written partial or completed stage is not rolled back on later withdrawal. Only non-activating JSON receipt is emitted. This is source documentation, not a host execution instruction or release permission. The remaining initialization/bootstrap adapter, listener/proxy/renderer and independently verified custody/production acceptance must be qualified separately.


## Durable encrypted backup staging (consolidated live foundation)

The library stages an authenticated stopped-store envelope in an exclusively created private directory outside the live store while retaining its writer lock. It verifies stable encrypted readback and decoded database digest, syncs the file and both directories, and records scope/store plus envelope digest/length in a non-activating receipt. Existing and nested destinations are refused. Failure consumes the fresh path; a partial stage has no authorization and must not be retried in place. A local stage, even on an operator-selected mounted path, does not establish independent off-host custody. Production sizing, protected key input and independent off-host verification remain outstanding.
## Stopped live backup and isolated recovery inspection

The library captures only the locked stopped live store under a current manual guard. It validates actual schema/journal/domain state read-only, compares stable private bytes, encrypts and verifies the round-trip before returning only the encrypted envelope. Recovery authenticates first and writes exclusively to a fresh private inspection directory, reopens read-only and checks exact internal identity/schema/invariants and byte equality. No existing directory is overwritten; the recovery receipt cannot activate a service, and no startup receipts are recreated. A partial recovery directory is not reusable. The current 8 MiB source limit is a rehearsal bound; independently qualify real-data capacity and durable encrypted off-host publication, key custody, promotion/reconciliation and operator approval before actual recovery. No production operation has occurred.


## Permit custody identity

A running instance pins the permit's stable device/inode, ownership, mode, link count, length, mtime and ctime as well as its digest. A byte-identical replacement is not accepted by the existing guard. Every read checks the metadata before open, on the opened descriptor, after reading and at the current path. Observed denial latches the HTTP request gate; a new instance requires independent operator custody. This does not provide continuous monitoring or undo in-flight commits.

## Guarded live HTTP library foundation

The library listener binds only 127.0.0.1, requires exact independently controlled manual permit and verified stopped live store, retains exclusive writer lock through serving, uses rw-only live.sqlite with DELETE/FULL journaling and no migration registry, and retires existing sessions transactionally. Global middleware rechecks the pinned permit before and after handlers and latches observed revocation. Requests already executing may have committed; denying a later response does not undo them. The service must not be exposed via the CLI or host unit before protected adapter, renderer/proxy, recovery and independent approvals are qualified. Tests use disposable data and private in-process gate seam only. No actual host change.

## Manual permit and stopped session retirement foundation

For the manual-first path, a separately reviewed root-owned `/etc/vahedchi-live/activation.json` (0640, canonical root-controlled non-writable ancestors, dedicated service read group) binds exact scope, commit, binary, store, independently retained review evidence and an approval window of at most 24 hours. No permit has been created. The library refuses root runtime identity, malformed/noncanonical/expired/withdrawn permit and changes to the pinned bytes. Stopped-store preparation rechecks the permit under the existing writer lock and before committing session retirement; it returns no activation permission. After-commit withdrawal still denies continuation without reviving retired sessions. This is not a host procedure or proof of independent reviews; request-level guard enforcement, held lock across listener lifetime, protected input, live renderer/proxy and recovery remain required. Native CI pending.

## Live startup inspection and complete report admission

The offline inspection API requires the same initial matched scope and exact private receipts, locks the stopped store, opens read-only with query_only, validates the binary, application/schema identity, journal, active bcrypt root and shared relational invariants, and reports session count without changing the database. It checks unchanged file metadata and refuses extra files/sidecars. It does not authorize startup or replace the forthcoming protected live listener/session-retirement/ongoing revocation gate. Protected off-host admission now requires both combined runtime and dense PDF job/artifact pairs, exact current attempts and verified archive bytes; manually reviewed release evidence must cover both. No server change.

## Offline inactive root bootstrap foundation

The library API accepts only a pre-retained generated 256-bit credential in a redacted password type, after exact executable/store/scope/receipt and private-directory checks. It hashes at cost 12, durably consumes one attempt, inserts a single root in an empty domain transaction, closes and syncs the store, and records a non-activating receipt. No plaintext credential file, session, HTTP or CLI. A partial attempt is not reusable; independent authorization and a separately reviewed protected operator adapter/recovery/startup gate are still required. Never execute on the actual host from this development record.

## Fresh inactive live database initialization (native foundation)

`initialize_fresh_inactive_store` is an offline library API, not an exposed command or host procedure. It requires a matched independently reviewed live scope and exact running binary, exclusively reserves a new private directory, uses a dedicated `live.sqlite` connection with rollback journal and FULL synchronous mode, applies all 19 deterministic domain migrations in one transaction, records the versioned journal and immutable identity, validates empty initial state and integrity, and compares the exact schema digest before committing. A second verification and file/directory fsync precede an exclusive `live-initialized.json` receipt; `activationAllowed=false` and `officialPublication=false`. A failed or partial reservation is not reusable. No synthetic DB conversion, automatic upgrade, bootstrap account, CLI, listener, service or host change. The initial schema digest must be independently derived/reviewed; the new source tests use disposable synthetic data. Native exact-head CI remains required; future live bootstrap/startup/revocation and backup/restore adapters remain blockers.

## Deterministic runtime-only transfer bundle (off-host)

`scripts/scoped_runtime_bundle.py` packages only a previously verified private runtime projection, `runtime-receipt.json`, and required directories into a reproducible USTAR/GZIP archive. It requires the exact source commit, full source archive SHA-256 and independently retained receipt SHA-256; re-runs `verify_runtime` before and after; hashes every file while streaming and compares against the receipt; and refuses symlinks, changed files, wrong modes, extra/missing paths or an existing destination.

Run only on the disposable off-host builder. The output parent must be an existing canonical directory owned by the builder with mode 0700. The output is created exclusively with mode 0600, bounded to 160 MiB compressed, fsynced and its SHA-256 is printed:

```sh
python3 scripts/scoped_runtime_bundle.py /absolute/private/vahedchi-scoped-candidate \
  --commit "$REVIEWED_COMMIT" \
  --source-archive-sha256 "$REVIEWED_ARCHIVE_SHA" \
  --receipt-sha256 "$TRUSTED_RUNTIME_RECEIPT_SHA" \
  --destination /absolute/private-transfer/vahedchi-runtime.tar.gz
```

The archive contains only the allowlisted runtime files, receipt and required directories; no Git checkout, docs, tests, lockfiles, compiler or build tools. It remains `syntheticOnly=true` and `publicationAllowed=false`. This builder does not upload, persist, install or execute anything on a server. The synthetic-only inactive receiver is documented separately below. The standalone receiver independently embeds the same exact 28-path runtime allowlist and rejects a substituted path even when an archive and its receipt digest are recomputed; it does not rely on the file count alone. A production live-mode receiver, live runtime/store, atomic activation and compatible rollback remain separate blockers. The synthetic receiver removes its temporary incoming archive after a successful inactive stage.


## Ubuntu 24.04 renderer sandbox and runtime-size gate

At exact code commit `69a834eae9fa4514d97887b74a1c0e1772f78bdf`, all five required qualification workflows passed: runtime/CD contract 49934847470, combined runtime 49934847594, renderer 49934847520, TLS proxy 49934847448, optimized workload/rebuild 49934847504. Independent Rust builds matched exactly: binary SHA-256 `6cc56858dbaaa47900ee4c11ea9ad17afafe860cac69f55a69e5a0c4b014cee1` (41,206,440 bytes), draft archive SHA-256 `19816834a33c2d3d97a1cc82f9f1137dbfd40718ccdf7fdc905425fa3e3911ed`; comparison artifact 17062778561 says allMatch=true, zero differing ELF sections, syntheticOnly=true, publicationAllowed=false. Full-term synthetic workload: 205 files, 5 editors, 18 contexts, 210 sessions; 204 new sessions across 17 independent contexts, 204 courses/instructors and 34 rooms. Rust HTTP preview p95 40.97 ms, CPU 660 ms, peak RSS 39,680 KiB; Node HTTP p95 290.66 ms, CPU 3,851 ms, peak RSS 268,000 KiB. Measurement boundaries differ (long-lived Rust service vs fresh Node child); do not generalize as universal speedup. All 204 groups completed, measured quality minimum/mean 80 and spread 0. Encrypted backup restore verified; 40,214,552-byte envelope, backup 491 ms, verify 249 ms, restore 283 ms, exact report readback.

Renderer is now headless-shell-only: two independent builds match, 475,859,242 bytes / 475 files / 50 directories, versus previous 923,748,202 bytes / 843 files (48.5% fewer bytes). Full Chromium and FFmpeg are excluded. Explicit renderer budget reduced to 768 MiB and 5,000 files. Notice review queue: 368 registry packages, 687 candidate references, 232 unique candidate hashes, 455 duplicate references, 684,692 unique bytes, 26 declared expressions; 256 packages across 19 compound-expression groups remain pending independent review. No raw license text uploaded; publicationAllowed=false.

The shared Arvan host runs Ubuntu 24.04 with `kernel.apparmor_restrict_unprivileged_userns=1`. Keep that global restriction enabled and never use `--no-sandbox`. Add a path-scoped AppArmor profile only for the immutable versioned Chromium headless-shell binary, plus a hosted Ubuntu 24.04 test that proves `userns` permission while asserting the sysctl remains 1. This profile is a one-file host security dependency, not part of the application runtime payload. Actual server loading and Chromium sandbox acceptance remain pending; no server changes or owner action requested. Candidate runtime remains synthetic-only; live activation, legal review and owner acceptance remain open.

## Five-workflow gate regression correction

Exact five-workflow qualification triggers were added in `758755886f9a1ad2f1bd790678a27642209bc742`. Hosted CI caught two stale test assertions still hard-coding the previous two-run list; the actual collector correctly returned five runs. Correct the assertions to derive expected identities from the required workflow contract, and preserve the other four records when mutating one CI record so each negative test exercises the intended mismatch rather than merely failing due to a truncated list. First five-workflow test run: Python runtime-promotion 5/5 passed; proxy rehearsal passed; Node contract failed 2 assertions for this test-only stale expectation; other jobs pending at inspection. Rerun exact head and do not call it green until every required workflow succeeds. No production code change, transfer, activation, host action or issue closure.

## Five-workflow exact-main release gate — #119 / #154

The previous `f48b3e1f793e8e4b6bda1a1bc93a3dbeb69e195f` passed hosted push CI [runtime-only/activation contract 49929348652](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49929348652) and [synthetic pilot 49929348619](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49929348619). Expand the CD admission gate from two to five exact workflow identities: runtime-only/activation, combined runtime/browser, independently reproduced optimized binary and notice collection, isolated renderer runtime/rebuild, and deny-by-default TLS proxy routing. All five now run on both `main` and the live-profile validation lane; the collector refuses missing, skipped, failed, stale, fork or mismatched latest runs. Add regression tests for exact five-workflow policy and branch triggers. This is qualification, not permission to deploy: all candidate artifacts remain synthetic-only, live runtime and independent approvals remain blockers; transfer/activation flags remain false. New exact-head hosted CI pending. Frozen PR #143 unchanged; no host, DNS/CDN action or owner action.

## Direct GitHub CI evidence collection for CD — #119 / #154

Exact predecessor `d5fa11806212fee14f7e73cffdc31d361d43f4f3` passed [synthetic pilot 49928342522](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49928342522) and [runtime-only/activation/CD admission contract 49928342225](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49928342225). Add a bounded, read-only canonical GitHub REST collector for the current main SHA and every workflow in the protected minimum-plus policy. Require active exact workflow identity, complete filtered listing, latest run number and matching current attempt; requery each workflow and main to detect movement. Refuse missing, truncated, fork, wrong-head, failed/skipped and changed runs, API failure/redirect; no writes or secret output. Integrate collector directly into the off-host admission CLI using the protected read-only GITHUB_TOKEN instead of accepting a caller-supplied CI JSON file. Four fixture groups exercise collector and error paths with mock REST responses; actual network integration and new exact-head hosted tests pending. Main-push triggers and full protected workflow policy, actual live profile, artifact transport/receiver and atomic rollback still outstanding. Scope, signed journal and checkpoint remain required; transferAllowed and activationAllowed stay false. No server work or owner action, no issue closure; frozen #143 unchanged.

## V1 CD admission preflight — #119 / #154

Previous successor `e4dd70d0c1fd6979f3317db3ca7b295ccb43017e` passed both hosted push workflows: runtime-only projection and activation-scope contract [49927197374](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49927197374), synthetic pilot [49927197223](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49927197223). Add off-host CD admission preflight combining canonical scope validation, the existing independent signed decision journal and current checkpoint, and a protected workflow policy requiring exact canonical-repository main-push success. Reject missing/expired/withdrawn/stale reviews, stale checkpoint, wrong SHA/fork/ref/event, failed/skipped/incomplete or duplicate CI, disabled policy and missing required workflows. Tests use actual ephemeral Ed25519 signatures and temporary journals. No new dependency. CI evidence must be fetched directly by trusted automation and latest attempts checked; this component checks shape/identity, not authenticity of arbitrary JSON. Required workflow paths are a minimum contract, not the complete release gate set; protected policy and main push triggers must be finalized before live use. No real secret or evidence in public CI. Output explicitly keeps transferAllowed=false and activationAllowed=false; authenticated artifact retrieval, byte verification, secure transport/receiver, live runtime, rollback and private host adoption remain separate. New exact-head CI pending. Frozen #143 remains unchanged. No server, DNS or CDN action requested; no issue closure.

## Binding owner runtime-only architecture — public GitHub Actions, no laptop runner

Owner reiterates clean, extensible runtime-only production from first installation, based on the principles of the newer shared-host architecture. GitHub is the canonical source, documentation, tests, skills, build tools, locks, evidence and recovery procedures. For this public repository, use disposable GitHub-hosted Actions for build/test/audit/package; no laptop/self-hosted runner and no build/test on VPS. Never clone the repo onto production. Transfer only exact verified allowlisted runtime bytes, required runtime dependencies, legal notices, and minimal identity/health metadata. Immutable versioned releases, separate writer/renderer identities, private persistent SQLite/config/keys and encrypted backup custody, atomic reviewed activation and compatible rollback; no shared project state or credentials. Server-side operator receiver/health/recovery essentials are narrowly scoped; full source and runbooks remain off-host. No unrelated packages, package-manager caches, CI, tests, toolchains or documentation in the payload. Separate verified Node/Chromium distribution still requires measured minimal-footprint review; do not strip files blindly or weaken sandbox.

Source inspection: current application projection has an explicit 28-file runtime allowlist plus derived receipt; the larger release review archive contains off-host evidence and must not be copied wholesale. Make runtime-only the default of signed private promotion; full review stage requires explicit --review-only opt-in (off-host only), --runtime-only remains compatible. Add an exact independent allowlist regression and promotion-default/refusal tests, with a separate GitHub-hosted qualification workflow on the live-profile branch. Frozen #143 remains unchanged. This is a private synthetic staging safeguard, not live activation, actual host installation, or release approval. #154 live mode and final accepted renderer/package qualification remain open. No changes to private reference repository or public disclosure of its private paths, identifiers or implementation. No infrastructure action requested from owner.

## Verified combined TLS journey and integrated candidate evidence — #105 / #111 / #112 / #116 / #118

Exact successor `631637495733c27bf026be9ecc8207a42da75a10` passed both push workflows: [combined TLS qualification](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49912696605) and [pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49912696619). Independently downloaded and rehashed evidence ZIP 17052795861 (SHA-256 `2c89e0b1d597c306a807249a424523c037781a3610101cf94ade5652fc0dde7f`), checked all 14 members/CRCs and exact JSON commit. Real transferred renderer/native debug binary through verified HTTPS: 13 direct health/denial probes, eight TLS probes, authenticated report journeys, exact education XLSX, student XLSX/privacy, weekly PNG, seven mobile PNG entries, seven attachment denials, graceful stop. Renderer archive remains `2ae851b0a04960e55a53088a7ab4385b6dd614b3bc91a4f23c3820ca57755d74`; debug binary `6a6e3ddf85deb5fa4c047f0092440f3b2fb56b75338ffea5d854ce1b9529b20c`. No TLS verification bypass or public ingress.

Integrated parent `7b4d94be6db48076f905cd07647ca92d19534e59`: independently verified SHA-256 and CRCs of 11 additional evidence ZIPs (17051444905, 17053165071, 17051981784, 17051792879, 17050943550, 17053181217, 17051972829, 17052552048, 17052517839, 17051982770, 17050269716). Decoded all 12 public shell PNGs and visually inspected landing/login at 320/390/768/1440. Both RustSec audits report zero vulnerabilities/warnings, renderer npm audit reports zero; independent security/license review still required. Renderer comparator: 780 files, 63 directories, 923748202 bytes, independent rebuilds matched. Optimized comparator: allMatch=true, no differing ELF sections, binary SHA-256 `6cc56858dbaaa47900ee4c11ea9ad17afafe860cac69f55a69e5a0c4b014cee1`, draft archive `71a6ec3883ed200b2821827c731aa85c5bf277227b3d1fec3f24460e4afd2202`. Both workload replicas 205 files / 18 independent contexts / 210 sessions / five editors; common 204 complete groups and zero remaining, minimum/mean quality 80, spread 0. First HTTP preview p95 Rust 30.94/27.39 ms vs preloaded Node 217.12/174.68 ms, peak RSS 39416/39252 vs 308160/294416 KiB; distinct persistence/auth boundaries, synthetic lab not production SLA. At evidence preparation 12/13 parent PR runs passed, final storage/extracted candidate qualification pending. Preserve parent until that final check finishes; integrate only with exact-head evidence, then requalify. No independent review, actual institutional or operator approval, reviewed release archive, main merge, production activation or issue closure. 17/25 closed by count.

## Draft real combined TLS qualification — #105 / #112 / #116 / #118

Preserve the currently qualifying #143 head. Extend the existing isolated native + transferred sandboxed renderer replay through a temporary unprivileged nginx TLS proxy using the exact checked-in deny-all template copied with a loopback-only ACL and ephemeral locally trusted IP-SAN certificate. Keep all 13 direct health/denial probes, add eight TLS public/private/foreign-host probes, require single canonical policy headers on every HTTPS response, then route the entire existing synthetic invitation/login/catalog/schedule/report/logout journey and all seven attachment denials through the same verified TLS endpoint. No public DNS, system nginx configuration or actual host access; no credentials or report bytes in evidence. Dedicated push CI pending, not independent review or host acceptance. No main merge or delivery closure.

## Integrate qualified export envelope and isolated TLS proxy — #105 / #116 / #118

Prior main-target #143 `fd68f0faefa2845ae0a618fd4b0647dd052e19f5` passed all 12 PR workflow runs. Exact #151 `9cc28613645dd239cf267cecdec2b9ff59af0f07` passed all seven PR workflow categories, including [storage](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49910389157), [combined runtime](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49910389068), [optimized independent rebuild](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49910389187) and Node 22/26. Independently rehashed five evidence ZIPs (17052050849, 17052565326, 17051327526, 17052131143, 17051326379) against GitHub metadata; all CRCs passed. Combined report replay: 13 health/denial probes, exact education XLSX, student XLSX/privacy, weekly PNG, 7 mobile PNG entries, 7 attachment denials, graceful stop; transferred renderer archive unchanged. Optimized comparator allMatch=true, zero differing ELF sections, binary SHA-256 `6cc56858dbaaa47900ee4c11ea9ad17afafe860cac69f55a69e5a0c4b014cee1`, non-promotable draft archive `9d1f28fae95348532a5af9b287b0f3b8b711153427dfb273cfa7e0daf9391982`. Exact proxy successor `7145d5cc276cb128f0851955db86c92d74c6b06c` passed [actual nginx TLS CI](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49911736680) (11 default-denial + 22 isolated routing/header cases) and [pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49911736473). Consolidate three original source commits and this evidence handoff into the single main-target PR. New exact-head CI required; no independent approval, legal/institutional/host/owner acceptance, main merge, production activation or delivery closure. 17/25 closed by count.

## Isolated TLS reverse-proxy routing and canonical security headers — #118 / #116

The existing deny-all nginx template adds canonical security headers but only hides the upstream Cache-Control header. A disposable loopback TLS fixture with fake native and renderer upstreams reproduces duplicate X-Content-Type-Options when the upstream also sends it. Hide the six other upstream policy headers before adding the reviewed vhost policy, preserving attachment headers and the shipped deny-all ACL. Add a dedicated actual nginx HTTPS regression: 22 cases, nine fake upstream requests, route ownership, canonical host/scheme, stripped spoofed forwarding metadata, intact cookie/origin/body and attachment, health/foreign-host denial and canonical single policy headers on success and denial. A local unprivileged nginx 1.26.3 / OpenSSL 3.5.5 fixture passed 22/22 after correction and failed before correction; no production nginx, DNS, CDN or host configuration touched. Exact GitHub CI pending. Preserve running #151 qualification; no independent approval, main merge or delivery closure.

## Integrate combined native and transferred renderer report qualification — #112 / #116 / #118

Prior integrated #143 `088b26fbc3dbb8ed37f9ca1848d14f8d22de7cfd` passed all ten existing workflow categories (eleven runs). Exact combined successor `8e90884fd323ae1e0ad6d45804ba038b0b0746ea` passed [synthetic pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49906597931) and [combined runtime qualification](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49906597926) on Ubuntu 22.04. Downloaded evidence ZIP 17049799455; independently matched SHA-256 `400ee4f6a81cd8d2d11e10149295ae04c084e13ce9805fdfd5793bf6589aa1ab`, ZIP CRCs valid. All 46 native debug candidate files verified before and after replay; native binary SHA-256 `f1b091f5d02c044c8b6c0068fc8432e8ce5f8804d6d43213e797d5537103207f`, archive SHA-256 `cb564896a7fe16da79dd45ebd043d60262e15ee38ee865321350b441ea14cfe3`. Transferred renderer archive SHA-256 unchanged `2ae851b0a04960e55a53088a7ab4385b6dd614b3bc91a4f23c3820ca57755d74`; manifest SHA-256 `14bb1cefc2a5c4454e52c523c1b883cbceb5e5c9511b8f29925b8d272905dfe9`. Sandbox requested, offline PNG smoke passed, 6 standalone startup probes, 13 combined health/denial probes, exact education XLSX, student XLSX CRC/privacy, weekly PNG, 7 mobile PNG ZIP entries, 7 attachment denials, graceful stop. Prior strict preflight failure corrected by explicitly setting manifest mode 0644 inside private tree and checking all member sizes/modes before archiving; no relaxation. Parallel alternative 71b7db2 is not integrated; live branch correction already passed. Three combined commits and this evidence handoff integrated into #143; fresh exact-head checks required. Native debug archive plus separate exact-checkout gateway projection is not a reviewed release archive; no actual Excel/physical print acceptance, independent review, Ubuntu 24.04 sandbox/real-host qualification or institutional/owner acceptance. No main merge, domain/server action, release authorization or delivery closure; 17/25 closed by count.


## Combined archive mode prerequisite correction — #116 / #118

Exact `3dcab1580a9a6cd2ab839dacc12c296371c7d22b` [combined run](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49905756296) passed locked native debug build and 46-file candidate creation, then strict preflight refused member size or mode before staging, renderer download or service launch. Under umask 077 the candidate manifest was written with requested 0644 but without the explicit chmod already applied to every payload file; correct the manifest mode deterministically while keeping the parent private. Add explicit prearchive manifest and payload size/mode assertions; no verifier relaxation. Retry on the combined reports successor; exact diagnosis remains subject to new CI. No combined pass or release/host acceptance claimed. Preserve #143. No delivery closure.


## Draft authenticated reports through combined runtime — #112 / #116 / #118

Extend the isolated native/renderer qualification with real synthetic invitation/login, mixed-credit course and single scheduled session, report metadata and independent other-workspace manager. Use the actual separately started gateway for education XLSX exact byte comparison against the native snapshot, student XLSX CRC and private-field exclusion, weekly PNG dimensions and seven mobile PNG ZIP entries with CRC/dimensions. Seven attachment denials: no session, foreign scope, stale revision, invalid format, wrong origin, revoked membership, logged-out cookie. Preserve the existing 13 health/denial probes and graceful stop, no credentials or report bytes uploaded. New branch and CI separate from active combined predecessor. No actual Excel/physical print, institutional or real-host approval, reviewed release archive or closure claimed.


## Draft combined native and transferred renderer qualification — #116 / #118

Add a dedicated exact-head Ubuntu 22.04 disposable builder lane: locked native debug build, pinned typed assets, complete existing synthetic debug archive creation, USTAR SHA-256 preflight and private extraction, independent extracted verification before/after combined replay. Run actual Rust writer and transferred Node/Chromium gateway concurrently on isolated loopback with fresh synthetic store, 13 existing health/authorization-denial probes, graceful stop and unchanged selected file hashes. The gateway entrypoint and health script are exact checkout bytes added only to a separate minimal fixture projection, not members of the debug archive. No reviewed release projection, authenticated report acceptance or production host action is claimed. Only sanitized digest and lab evidence uploaded; no archive, state or credentials. New CI pending, preserve ongoing #143 checks. No independent approval or delivery closure.


## Integrate actual renderer entrypoint qualification — #116 / #118

Prior integrated #143 `584719af7791ba0a268100f8935c1c664fdaae69` passed all ten workflow categories (eleven runs), including [native storage and exact candidate replay](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49903273854), [optimized independent rebuilds](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49903273783) and [renderer reproducibility](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49903273796). Entrypoint successor `dee43ad73194a242722bfddfe73f2af380ec7b1d` passed [both independent renderer builds, actual entrypoint process probes and comparator](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49904488502) and [synthetic pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49904488434). Each replay used transferred Node/Chromium, pinned typed asset build and actual candidate startup script with deny-only loopback backend. Six probes passed: public home, login, exact typed JS, wrong Host, unknown route and traversal-like route denial; zero backend requests, graceful SIGTERM. This is a copied real-file synthetic projection, not full reviewed archive or real host acceptance. Archive SHA-256 `2ae851b0a04960e55a53088a7ab4385b6dd614b3bc91a4f23c3820ca57755d74` remains identical to prior qualified builds; 780 files, 63 directories, 923748202 bytes, Chromium 160.0.8195.19. Manifest SHA-256 `f42ff7cb030957851999b8040f935c9c8c16e5e2e146db657b4ef9976cad5df1` binds exact successor. Comparator artifact 17048895832 ZIP SHA-256 `59962f002144e437dce2bcb50543a12d7a661f43100bb798006e19fc143d3b9a`. Consolidate three entrypoint commits and this evidence handoff into #143; require fresh exact-head checks. Live review inventory contains a single historical non-approval comment and zero inline review threads; all eight bounded delivery issues remain open (17/25 closed by count). Actual independent engineering/security/license review, protected institutional acceptance, Ubuntu 24.04 sandbox/host rehearsal and explicit owner authorization remain required. No main merge, domain/server action or release closure.


## Draft actual packaged renderer entrypoint replay — #116 / #118

Exact predecessor f78c280 passed four Node host/path contract tests and six Python fixture groups in both independent builds; both sandbox smoke runs passed. Extend CI with a separate actual startup process fixture using transferred Node/Chromium, copied real allowlisted entrypoint and public asset files, pinned typed build, current symlink and a deny-only loopback backend. Check public home/login, exact typed JS, wrong Host, unknown and traversal-like route refusal, zero backend calls and graceful SIGTERM. This is a synthetic fixture projection, not the complete release archive or real Rust backend. Require exact entrypoint process evidence in both comparator inputs and reject its absence. New CI pending; no deployment or independent approval. Preserve main-target checks.


## Renderer permission and reproducibility integration — #116 / #118

Prior main-target #143 `ca83b82aa886853b849d503f67582dfa39573348` passed all ten workflow categories (eleven runs). Renderer `35e70ae98c1f6f0a21870a6b77358d22ab912ce4` passed both independent builds and comparator in [49901829518](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49901829518). Successor `a1b3b99c46e7829c40ca34eb09d0f82b1f8a5259` passed [both independent builds, mapped permission regressions as unprivileged user and root, and strict comparator](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49902888582) and [synthetic pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49902888417). Six fixture groups in each privilege mode on each disposable runner; actual synthetic numeric-identity read/execute and write denials, named/default ACL denial, wrong GID, trusted receipt and seven comparator negative cases. All four builds produced archive SHA-256 `2ae851b0a04960e55a53088a7ab4385b6dd614b3bc91a4f23c3820ca57755d74`, 780 files, 63 directories, 923748202 bytes, Chromium 160.0.8195.19; unchanged lock SHA-256 `a1cb3330f2ccca2bf68eaecff6780d354ec685d7afb102ec5ad955ea52d40a22`. Exact successor manifest SHA-256 `fa53bf86c0a040d6a83044a2959852a55ac8ad8eb340fc3756537dbabbf0ea3d` binds its source commit. Comparator artifact 17048022937, ZIP SHA-256 `26bafd5c0160fc03db8a1fa93c2e5b541ba2eeede7a611bd9e5bde1c970dae67`. These are exact lab checks, not independent human review or deployed host acceptance. Integrate four renderer commits and this evidence handoff into the single main-target PR; require fresh exact-head CI. Ubuntu 24.04 sandbox compatibility, actual native dependencies and host permissions, license/provenance, institutional and independent approvals remain open. No main merge, domain/server action, release authorization or delivery closure; 17/25 closed by count.


## Renderer permission and comparison regression qualification — #116 / #118

The integrated #143 exact `ca83b82aa886853b849d503f67582dfa39573348` passed all ten workflow categories (eleven runs), including native and optimized independent rebuild comparison. Preserve that exact-head evidence. Add separate renderer-service-mapping branch CI trigger without cancelling the existing renderer inventory lane. Extend synthetic mapped-tree tests with directory default ACL denial, root-owned CLI verification and wrong GID rejection, two disposable numeric member identities and one unrelated identity verifying read/execute and no write access. Run root-only fixtures only on the dedicated push branch in a disposable hosted runner; no account creation, host access or fixture execution. Add comparator regression for exact-match acceptance and seven negative evidence mutations (commit, stage, lock, manifest, archive hash, sandbox, high-severity audit). New tests and matrix qualification pending; no actual host or independent approval. No main merge or delivery closure.


## Renderer locked build and independent rebuild determinism — #116 / #118

Exact `df5710975f8c3a1d67efed79b8acfa44fea970b0` [locked renderer CI](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49901272271) and synthetic pilot passed. Downloaded evidence ZIP 17047945997; verified SHA-256 `a52ec1fcb210be5bea1b6716b3f093cc4f752f17a99021dc03ff489df06ef66c`, CRCs, exact commit and lock digest `a1cb3330f2ccca2bf68eaecff6780d354ec685d7afb102ec5ad955ea52d40a22`, zero npm vulnerabilities at all severities, sandbox-requested offline PNG 6495 bytes. Compared the earlier integrated artifact 17048075765 against this exact run: all 780 file content hashes and byte counts and 63 directory records match; only node/LICENSE mode differs (0500 versus 0400), so archive hashes differ. Normalize this license to 0400, pin GNU tar format and add two independent hosted builds plus a strict same-commit manifest/lock/archive SHA-256 comparison, checking audit and sandbox smoke evidence. New CI pending; no claim of archive reproducibility yet. Keep Ubuntu 24.04 sandbox and independent approval/host acceptance open. No production action, merge or delivery closure.


## Freeze renderer dependency candidate from verified integrated evidence — #116 / #118

Exact integrated `ca83b82aa886853b849d503f67582dfa39573348` [renderer run](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49900823800) succeeded. Downloaded evidence ZIP 17048075765 locally, independently matched SHA-256 `6f41e13dcb11a2eb1fb23575596cf73bf05527f781535a8a4c44a2fc03a60b9c`, ZIP CRCs valid; manifest SHA-256 `bdf7ae5bb84b4285641cfb6d76987f1d4f772888d1ec531a2e6946926ee80691`, 843 file/directory records, 923748202 file bytes. Exact tested commit matched, offline Persian PNG 6495 bytes, Chromium 160.0.8195.19, sandbox requested, Ubuntu 22.04.5. Freeze the two exact npm packages and their registry integrity digests from this evidence as a committed candidate lock (not independent approval). Future rehearsal uses only npm ci from that lock, compares unchanged bytes, records lock SHA-256 and runs npm audit with high/critical failure threshold. No host dependency installation; no production action or delivery closure. New exact-head qualification pending on the separate renderer branch; do not interrupt #143 CI. Ubuntu 24.04 sandbox and independent provenance, licenses and operator acceptance remain open.


## Qualified renderer rehearsal and integrated V1 candidate — #116 / #118

The prior main-target #143 head `761627b56294ff35714caf62fab757b1d78ed931` passed all nine workflow categories (ten runs), including [native storage and exact candidate replay](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49898718052), [optimized independent rebuild comparison](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49898718134), and supply-chain review. Renderer successor `05f9599822846520f04fc2c0a4a0f4ed231f972a` passed both push workflows: [renderer rehearsal](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49900355554) and [synthetic pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49900355536). Actual pinned Python 3.12.12/Node 26.15.0/Playwright 1.66.0 on unmodified Ubuntu 22.04; five release fixture groups, private renderer archive transfer and exact manifest verification, transferred Node and sandbox-requested offline Chromium PNG smoke all succeeded. Evidence artifact 17046393202 (27866 bytes), archive ZIP SHA-256 `717aec8104e795bbc7630e689f64141701d2c4e8a0d66af1730b8aa414b45c5e`. No runtime archive uploaded. The earlier Ubuntu 24.04 sandbox refusal remains a separate target-platform blocker; no global policy changes or unsafe fallback. Candidate generated dependency lock, independent provenance/license review, exact host OS/native library/group/mount compatibility and operator acceptance remain required. Consolidate complete renderer ancestry into #143 with this evidence-only handoff; rerun applicable main-target CI on the new exact head. No main merge, production activation, domain change, independent approval or delivery closure. 17/25 bounded delivery issues closed by count.


## Renderer alternate-runner Python prerequisite — #116 / #118

Exact `76874e67d06d9d5c8b1106768aab8ccd504afee1` [Ubuntu 22.04 experiment](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49900105976) stopped before packaging or browser launch: default Python lacks the standard-library `tomllib` module required by existing release tests. Pin Python 3.12.12 explicitly, check the exact interpreter and shell syntax, record toolchain versions, and rerun without changing global sandbox settings. This failure does not establish sandbox behavior on Ubuntu 22.04. Prior Ubuntu 24.04 transferred archive verification remains valid for its exact head; sandbox smoke is still blocked. No actual host change, merge, or closure.


## Renderer sandbox compatibility blocker — #116 / #118

Exact `aed956bc25e858f4bfb950e7aed672ac333c576a` [Ubuntu 24.04 CI](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49899653185) passed all five Python release fixture groups, actual Node/Playwright installation and Chromium/headless-shell 160.0.8195.19 (revision 1259) download, private archive assembly and transferred byte inventory verification. Execution refused with Chromium `No usable sandbox!` on the hosted runner; no PNG smoke pass and no host acceptance. Preserve sandbox=true; do not disable AppArmor or global user-namespace restrictions. Try a separate unmodified Ubuntu 22.04 hosted runner as a compatibility experiment, retaining platform/sysctl inventory, stage status and byte evidence even on failure. Ubuntu 24.04 remains blocked until its exact sandbox policy is reviewed and demonstrated; a pass on 22.04 is not transferable. See [Chromium's AppArmor guidance](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md). No production action, merge or delivery closure.


## Actual renderer package rehearsal lane — #116 / #118

Add a dedicated off-host synthetic CI lane triggered only by the renderer validation branch or relevant PR paths. Use Node 26.15.0 and Playwright 1.66.0 with a newly generated candidate npm lock retained for review and clean installation. Curate executable/license, package and Chromium runtime roots; deny links/special entries, normalize read-only modes, inventory and privately archive, verify pinned replay tree before actual transferred Node and sandbox-requested offline Chromium PNG smoke. Upload evidence only, not the runtime archive. The generated lock is not independently approved; actual execution is pending, OS/browser provenance and licenses, host permissions and operator acceptance remain required. No production action, merge or delivery closure.


Build, test and review off-host using this public repository's GitHub Actions. Never clone the repository or install development dependencies on the production server. The domain is registered only; DNS/CDN/TLS and host provisioning are not configured here.

After signed reviews and externally retained checkpoint verification, `scoped_release.py promote --runtime-only` validates the complete reviewed release and stages exactly 28 allowlisted runtime files plus `runtime-receipt.json`. Compiler inputs, locks, inventories, tests and build evidence remain off-host. Browser assets, native binary, report renderer runtime modules, health/gateway scripts and attribution remain in the projection. Keep the emitted receipt digest independently from the transfer.

Before activation, from trusted separately distributed verification tooling run:

```sh
python3 scoped_release.py verify-runtime /absolute/private/vahedchi-scoped-candidate \
  --commit "$REVIEWED_COMMIT" --sha256 "$REVIEWED_ARCHIVE_SHA" \
  --receipt-sha256 "$TRUSTED_RUNTIME_RECEIPT_SHA"
```

The verifier checks a stopped private tree: exact entries, single owner, modes, no symlinks/hardlinks, byte bounds, digests and trusted identities. It does not activate or approve publication. Synthetic-only and publication-disabled flags remain mandatory. See [release profile](SCOPED_RELEASE_PROFILE.md).

Prepare pinned Node 26.15.0, Playwright 1.66.0 and compatible Chromium and native libraries off-host; renderer payload packaging, license review, permission mapping and isolated host rehearsal are outstanding. Keep SQLite data, private configuration, credentials, backups and logs outside immutable release roots. Review atomic activation, health and compatible rollback separately. No production authorization or confidential data in Git.

## Separate service permission projection (proposed; not host acceptance)

Keep the original private receipt and tree unchanged (directories and executable
0500, other entries 0400). A single operator-owned private tree is not readable
by two unprivileged services. Prepare a separate root-owned, non-writable
application tree with a dedicated non-root numeric group shared only by the
writer and renderer: directories and executable 0550, regular files including
the receipt 0440. Do not copy credentials, keys, data, logs, backups or build
tools into this tree. Preserve the byte-identical receipt, no symlinks,
hardlinks or POSIX extended ACLs. Use an independently verified group identity.

Run from trusted verification tooling, with read access to the stopped mapped tree:

```sh
python3 scoped_release.py verify-runtime /absolute/mapped/vahedchi-scoped-candidate \
  --commit "$REVIEWED_COMMIT" --sha256 "$REVIEWED_ARCHIVE_SHA" \
  --receipt-sha256 "$TRUSTED_RUNTIME_RECEIPT_SHA" --mapped-group "$REVIEWED_RUNTIME_GID"
```

This optional check requires root ownership, exact group, mapped modes, no
extended ACLs, exact content and the original off-host receipt identity.
Without the flag, the strict private transfer verifier is unchanged.
The operator must separately verify parent paths and mount trust, exclusive
group membership, both systemd service identities and actual access/denial,
the separately pinned renderer distribution and Chromium sandbox. The renderer entrypoint runs directly from the verified current candidate. Do not copy it to a separate operator path. The resolved candidate and renderer roots are bound at startup; stop both services before changing the current symlink. No mapping, copying, service changes or activation is
performed by the verifier. Synthetic-only; no host acceptance claimed.

The two disabled service templates now declare
`SupplementaryGroups=vahedchi-scoped-runtime` while keeping distinct primary
users/groups. Provision that dedicated group only in an authorized isolated
rehearsal, independently resolve its numeric GID, and keep it absent from
private state/key/backup access. The writer-only state directory remains 0700;
the renderer has an explicit inaccessible-path restriction. Verify parent
traversal, ACLs and group membership on the actual host, not just these templates.
Regression fixtures exercise ACL denial even when ordinary permission bits
appear correct; an optional root-only disposable test drops privileges to
three numeric test identities without creating real accounts.

## Renderer byte inventory (candidate)

Curate the renderer on a trusted off-host builder: only the pinned Node
executable and license, Playwright and Playwright-core package trees, and
Chromium/headless-shell runtime browser trees under the paths already used
by the service. Remove package-manager shims, caches, hidden metadata and
development files not needed for this projection; do not install on the host.
Use stopped read-only trees and no symlinks, hardlinks or special files.
This strict inventory rejects unknown top-level paths and writable entries;
package and browser subtrees must still receive independent content and
license review. Node version and browser provenance are not proved by an
inventory of bytes; separately verify official distribution checksums,
package integrity, browser revision, native libraries and actual sandboxed
execution. Do not generate a manifest from an untrusted transfer.

```sh
python3 scripts/scoped_renderer_inventory.py inventory /absolute/builder/renderer \
  --commit "$REVIEWED_COMMIT" > /separate/trusted/renderer-manifest.json
sha256sum /separate/trusted/renderer-manifest.json
python3 scripts/scoped_renderer_inventory.py verify /absolute/mapped/renderer \
  --commit "$REVIEWED_COMMIT" --manifest /separate/trusted/renderer-manifest.json \
  --sha256 "$TRUSTED_RENDERER_MANIFEST_SHA"
```

Preserve exact paths, modes and bytes on transfer; keep the manifest and its
independently retained digest off-host. This is a byte inventory and
verification candidate, not an actual downloaded/packaged renderer, OS
dependency lock, service permission acceptance or a release authorization.

## Renderer service-group projection (draft)

Keep the private builder manifest and independently retained digest unchanged.
For a separately materialized stopped renderer tree, the operator may verify
root ownership, an explicit reviewed non-root service GID, directories and
executables 0550, regular files 0440, no extended ACLs, exact bytes and entries:

```sh
python3 scripts/scoped_renderer_inventory.py verify /absolute/mapped/renderer \
  --commit "$REVIEWED_COMMIT" --manifest /separate/trusted/renderer-manifest.json \
  --sha256 "$TRUSTED_RENDERER_MANIFEST_SHA" --mapped-group "$REVIEWED_RUNTIME_GID"
```

This compares the original private-mode manifest after validating actual
mapped permissions. It never writes to the tree or grants access. Review
parent traversal, mounts, service identity and group membership, runtime
library compatibility and sandbox execution independently. No host acceptance.

## Derive runtime identities before signing

The external approval process binds the runtime receipt digest before promotion. On the isolated trusted builder, use the reviewed full release profile and an independently retained archive digest.

```sh
python3 scripts/scoped_release.py review-identity "$ARCHIVE" --commit "$COMMIT" --sha256 "$ARCHIVE_SHA256"
```

This authenticates the compressed snapshot, validates every member and computes the exact receipt bytes in memory with the same allowlist and modes used by promotion. Compare runtimeBinarySha256 and runtimeManifestSha256 with independent builds and include both in the reviewed activation scope. This command refuses draft-notice rehearsal archives. No files are staged. Preserve the external signed journal, checkpoint, independent review and CI admission steps. Compare the actual promoted receipt with the reviewed digest before packaging. A mismatch requires stopping and reconciling the exact inputs.

## Matched release packaging (#232)

Use an isolated, trusted Linux builder with GNU tar, Python 3.12 and the pinned Node runtime. Never pass a private key to the builder. The builder needs a read-only GitHub credential in GITHUB_TOKEN for the five exact-main workflow checks, independently held review files and an enabled protected admission policy. Use an empty, builder-owned parent directory with mode 0700. Reserve at least 3 GiB of temporary storage outside the checkout. The renderer input must be the canonical private directory named renderer with modes 0500 and 0400. Use the reviewed full application release archive. Draft notices and debug archives are refused.

```sh
umask 077
python3 scripts/scoped_release_pair.py \
  --scope "$SCOPE" --trusted "$TRUSTED_IDENTITIES" \
  --trust "$REVIEW_REGISTRY" --decisions "$REVIEW_JOURNAL" \
  --checkpoint "$EXTERNAL_CHECKPOINT" --policy "$ADMISSION_POLICY" \
  --archive "$FULL_RELEASE_ARCHIVE" --renderer "$RENDERER_ROOT" \
  --destination "$PRIVATE_OUTPUT_ROOT/$COMMIT"
```

The command runs complete admission before and after packaging. It requires the same reviewed scope, checkpoint and qualification runs. It matches the executable and receipt digests before promotion and checks the renderer manifest and reproducible archive digest. Linux atomically creates the output directory without replacing an earlier version. Treat any error as a refusal and inspect the private directory before retrying. Never reuse an occupied destination.

Verify SHA256SUMS in the private output directory. The application is vahedchi-runtime.tar.gz. The renderer is renderer.tar, whose exact uncompressed digest is bound to the scope. Keep independent receipts and approvals outside both archives. The checksums alone grant no authority to transfer, activate, serve real records or publish binaries. An operator must separately verify custody and a current permit for the immutable versions. Do not copy the checkout or temporary staging tree to a host.
## Inactive application version receiver (#230)

The application receiver installs only an inactive immutable version. It does not activate a writer, change any pointer, grant permission to transfer files, initialize storage, or start a service. Independent signed off-host promotion, CI admission, review and operator approval remain mandatory before transfer. Runtime receipt flags remain unchanged and binding. A rehearsal archive is never an admissible release. Never send source, a draft-notice archive, a repository checkout or credentials to a release directory.

The operator must independently verify the receiver code and supply receive_live_application.py, live_custody.py and receive_synthetic_candidate.py together only in a dedicated, temporary, root-controlled execution directory (no extra Python modules). The isolated entry point uses Python 3 with -I -S -B and takes a single absolute path to the exact incoming runtime bundle. Require a dedicated root:root 0700 incoming directory, single-link root:root 0600 archive, root:vahedchi-live-code 0750 /opt/vahedchi-live/releases directory, non-writable root-owned ancestors, Linux ACL inspection, fsync and atomic RENAME_NOREPLACE. No tool belongs in the runtime payload. Remove the temporary operator tools after reconciliation.

Under /etc/vahedchi-live the receiver checks scope.json, trusted.json, activation.json and review-evidence.json against the same protected controls as the native service. It also requires receive-request.json, root-owned mode 0640, single link, canonical compact JSON with one trailing newline. Ordered fields are schema (vahedchi-live-application-receive-v1), scopeSha256, reviewEvidenceSha256, bundleSha256 (independently retained SHA-256 of the compressed transfer bundle), decision (approved) and officialPublication (false). Never derive authorizing controls from uploaded bytes. The manual permit binds opaque review evidence, cannot exceed one day and does not replace independent verification of the signed journal.

The operator must keep custody stable and serialize version operations. The receiver verifies receipt, archive, executable and all allowlisted members, maps read-only group access, revalidates controls and installs only under the exact commit name. A late refusal can leave an inactive version or incoming archive. Reconcile both independently before another attempt. Never overwrite an existing version or delete prior versions to force a retry. Recovery and activation require a separate reviewed decision. No live transfer or host test has been performed by this change.

## Protected inactive renderer receipt (#234)

The separate renderer receiver consumes the independently reviewed, uncompressed GNU renderer.tar. The version directory is /opt/vahedchi-live/renderers/<rendererArchiveSha256> under a canonical root-owned mode-0750 parent assigned to vahedchi-live-code. Its operator helpers are receive_synthetic_candidate.py, live_custody.py, scoped_renderer_inventory.py and scoped_candidate_preflight.py. Supply them alongside receive_live_renderer.py in the reviewed root-owned private operator directory. Use Python with -I -S -B. Keep these operator tools outside the service directories.

The receive-renderer-request.json control uses schema vahedchi-live-renderer-receive-v1 with the same ordered fields as the application receiver. Require bundleSha256 equal to the exact rendererArchiveSha256. The protected renderer-manifest.json must match the independent rendererManifestSha256. The receiver checks the permit before unpacking and committing, verifies all mapped bytes and installs exclusively without replacing an earlier version. It cannot change a service, pointer, application or database. A refusal after the rename may leave an inactive directory. Reconcile manually before retrying. No real host rehearsal or activation is implied.
