# Scoped ArvanCloud runtime boundary

> **Release boundary:** this directory contains only the synthetic-only inactive receiver and off-host packaging/rehearsal helpers. They are not a production deployment procedure. The receiver rejects live/publication-enabled payloads, never activates a service, and must not be installed or run on the production host. The off-host live-scope v2 contract now binds the future runtime, renderer, proxy, service, TLS, host, store, backup/recovery, intake, academic policy, migration and rollback identities; it still returns `activationAllowed=false`. A distinct live runtime/store, startup and ongoing revocation enforcement, production receiver, compatible rollback and independent owner/operator approval remain blockers. No server, SSH, DNS or CDN action has been performed.

> **Release boundary:** the latest source commit `3cce52718545dfbc9cc22902acaa9ee277f00190` passed all five synthetic qualification workflows, including the independent optimized rebuild comparison. This README documents a synthetic-only inactive receiver and off-host bundle protocol; it is not a production deployment procedure. The receiver rejects live/publication-enabled payloads, never activates a service, and must not be installed or run on the production host. A distinct live receiver, live runtime/store, signed startup/revocation enforcement and approved rollback are still blockers. No server, SSH, DNS or CDN action has been performed.


## Synthetic-only inactive candidate receiver

`deploy/scoped/receive_synthetic_candidate.py` is a standalone Python-standard-library receiver. It is designed to be streamed over an authenticated SSH channel to `python3 -`; do not install it permanently and do not add it to the runtime allowlist.

Expected host prerequisites (not provisioned by this change):
- Root-owned incoming directory, mode 0700, with all ancestors root-owned and not group/world writable; the uploaded bundle is moved into it as root:root mode 0600.
- Dedicated candidate root `/opt/vahedchi-scoped-candidates`, root:root mode 0750, on a filesystem that supports `renameat2(RENAME_NOREPLACE)`; all path ancestors must be root-owned and not group/world writable.
- A separately reviewed, dedicated non-root runtime group; pass its numeric GID. Do not use GID 0 or a broadly shared group.

The future protected deploy workflow may stream the helper after transferring the bundle, for example:

```sh
ssh -T "$DEPLOY_TARGET" \
  "sudo -n python3 - /var/lib/vahedchi/incoming/vahedchi-runtime.tar.gz \
    --bundle-sha256 '$BUNDLE_SHA256' --commit '$RELEASE_COMMIT' \
    --source-archive-sha256 '$SOURCE_ARCHIVE_SHA256' \
    --receipt-sha256 '$RUNTIME_RECEIPT_SHA256' \
    --candidate-root /opt/vahedchi-scoped-candidates --runtime-gid '$RUNTIME_GID'" \
  < deploy/scoped/receive_synthetic_candidate.py
```

This is protocol documentation only; no SSH key, host key, sudoers rule, group, directory, secret or deployment workflow has been created or used. The receiver verifies the bundle against the exact 28-path runtime allowlist and stages one immutable commit directory only; it refuses non-synthetic/publication-enabled receipts, existing commits and any `current` pointer. It never activates, starts a service, changes DNS/CDN or migrates data. On successful staging the receiver unlinks the incoming archive and fsyncs its private parent; if verification fails, the archive remains for operator inspection and retry.


## Off-host runtime-only transfer bundle

After `scoped_release.py promote --runtime-only` has produced a private projection and `verify-runtime` has passed, create a deterministic transfer archive off-host:

```sh
python3 scripts/scoped_runtime_bundle.py /absolute/private/vahedchi-scoped-candidate \
  --commit "$REVIEWED_COMMIT" \
  --source-archive-sha256 "$REVIEWED_ARCHIVE_SHA" \
  --receipt-sha256 "$TRUSTED_RUNTIME_RECEIPT_SHA" \
  --destination /absolute/private-transfer/vahedchi-runtime.tar.gz
```

The destination parent must be a canonical builder-owned directory with mode 0700; the bundle is created exclusively with mode 0600. The command prints the transfer-bundle SHA-256. Independently retain that digest together with the source archive, receipt and commit identities.

The archive contains only the verified runtime allowlist, its receipt and required directories. It is reproducible and capped at 160 MiB compressed. It is still synthetic-only and publication-disabled. This step does not upload or install the bundle. A synthetic-only inactive receiver is now implemented and documented below; it is not a live release receiver. Never run the builder or receiver on the production server without a separately approved deployment plan.


## Ubuntu 24.04 renderer sandbox and runtime-size gate

At exact code commit `69a834eae9fa4514d97887b74a1c0e1772f78bdf`, all five required qualification workflows passed: runtime/CD contract 49934847470, combined runtime 49934847594, renderer 49934847520, TLS proxy 49934847448, optimized workload/rebuild 49934847504. Independent Rust builds matched exactly: binary SHA-256 `6cc56858dbaaa47900ee4c11ea9ad17afafe860cac69f55a69e5a0c4b014cee1` (41,206,440 bytes), draft archive SHA-256 `19816834a33c2d3d97a1cc82f9f1137dbfd40718ccdf7fdc905425fa3e3911ed`; comparison artifact 17062778561 says allMatch=true, zero differing ELF sections, syntheticOnly=true, publicationAllowed=false. Full-term synthetic workload: 205 files, 5 editors, 18 contexts, 210 sessions; 204 new sessions across 17 independent contexts, 204 courses/instructors and 34 rooms. Rust HTTP preview p95 40.97 ms, CPU 660 ms, peak RSS 39,680 KiB; Node HTTP p95 290.66 ms, CPU 3,851 ms, peak RSS 268,000 KiB. Measurement boundaries differ (long-lived Rust service vs fresh Node child); do not generalize as universal speedup. All 204 groups completed, measured quality minimum/mean 80 and spread 0. Encrypted backup restore verified; 40,214,552-byte envelope, backup 491 ms, verify 249 ms, restore 283 ms, exact report readback.

Renderer is now headless-shell-only: two independent builds match, 475,859,242 bytes / 475 files / 50 directories, versus previous 923,748,202 bytes / 843 files (48.5% fewer bytes). Full Chromium and FFmpeg are excluded. Explicit renderer budget reduced to 768 MiB and 5,000 files. Notice review queue: 368 registry packages, 687 candidate references, 232 unique candidate hashes, 455 duplicate references, 684,692 unique bytes, 26 declared expressions; 256 packages across 19 compound-expression groups remain pending independent review. No raw license text uploaded; publicationAllowed=false.

The shared Arvan host runs Ubuntu 24.04 with `kernel.apparmor_restrict_unprivileged_userns=1`. Keep that global restriction enabled and never use `--no-sandbox`. Add a path-scoped AppArmor profile only for the immutable versioned Chromium headless-shell binary, plus a hosted Ubuntu 24.04 test that proves `userns` permission while asserting the sysctl remains 1. This profile is a one-file host security dependency, not part of the application runtime payload. Actual server loading and Chromium sandbox acceptance remain pending; no server changes or owner action requested. Candidate runtime remains synthetic-only; live activation, legal review and owner acceptance remain open.

## Actual packaged gateway health and denial regression — #105 / #118

Use the real operator HTTP handler via a shared server factory; production startup retains exact environment/Node/Playwright checks, Chromium sandbox and loopback binding, with browser cleanup if server construction fails. Add a denial-only process fixture after exact debug package extraction/verification and before the existing typed/native browser replays. The fixture verifies the extracted manifest, initializes disposable synthetic Rust storage, starts the actual backend with rehearsal origin, serves actual packaged public assets and runs the expanded 13-request health/denial probe. A fail-on-access renderer sentinel asserts that unauthenticated/foreign-origin probes never reach rendering. No browser-startup, authenticated export or production-host claim from this fixture; existing browser replays remain mandatory.

Actual local Node 22.16.0 under unprivileged user: exact source blobs 3a4c0e1947d28bca71a4b8602e88ae71cd8052fb and ea71f88f50869a7556bb603034ab489e4ccad964, health blob dd055f55431fca97dccf5bd0dda3d3e912ae647f, verified main-target artifact 17005296947 SHA-256 8ee8d9e3f0776316048e9788c33a2c02715f4b6dcf14d9f5e52af59b31adbceb and binary SHA-256 1fd4dffa9ccc9439c836d2271ce3cd13490b7a62f584c0d2c1674b255f2898a4. All 13 actual packaged gateway/backend probes passed; zero renderer method accesses; backend stopped gracefully and temporary store removed. The verified binary/assets are the previous green main-target candidate, not an exact new-head build. Fresh stacked CI will exercise the successor; no actual host, domain/CDN, independent approval, main merge or closure. 17/25 bounded delivery issues closed by count.


## Expanded local rehearsal health boundary — #105 / #118

The prior health command checked only the backend health JSON, landing page markers and one missing SQLite route. A broken sign-in shell, missing typed assets, unsafe download response or wrong host could still appear healthy. Extend the operator's loopback-only read/denial probe to verify the distinct initial landing/login shells, hidden workspace and inert login, both typed assets with bounded sizes and MIME types, absent SQLite/root-credential/health gateway paths, foreign-host refusal, unauthenticated and foreign-origin education/student download refusal. Reject unexpected cookies/attachments, non-no-store, incomplete or oversized responses. No valid credentials, report IDs, real user records or writes in probe; POSTs deliberately lack authentication and use empty synthetic JSON. Local Node 22.16.0 real loopback HTTP regression with synthetic mock endpoints passed: 13 expected requests in healthy case, 13 faulty response scenarios refused, three invalid configurations refused without network calls. Exact tested blobs dd055f55431fca97dccf5bd0dda3d3e912ae647f and cac0b0a467173d8f85169cfd1b0340499e9664c0. Main-target artifact 17005296947 rechecked: actual HTML 49,698 bytes, JS 225,230 bytes, CSS 3,268 bytes fit bounds. Add regression to test:scoped-contracts. This is a health-check contract test, not proof of actual gateway runtime, real domain/CDN or host acceptance. Fresh pinned CI needed if integrated. Keep fully green PR #143 at 1a3a8abe0ea5c6073e98851c37e94bc217b53e32 unchanged for independent review. No actual deployment, merge or issue closure. 17/25 bounded delivery issues closed by count.


## Required CI recovery process regression — #118 / #119

Promote the previously optional non-root cross-device synthetic recovery fixture (test blob 5301b36832b487437705719ed8dd4250072f5085, recovery blob 8d30f52cbb9af3a91db9861e2901aa5de4c80377) to a required step of Laravel Rust SQLite qualification, after the exact debug executable build/process smoke and before packaging. Use the actual canonical binary path and computed SHA-256, explicitly select /tmp, bound the step to five minutes, and fail if unprivileged or distinct-filesystem prerequisites or any of the eight recovery cases fail. No network backup or live host. The fixture has already passed locally against the verified green predecessor binary; this CI change itself has not yet run. A stacked draft PR targeting the existing qualification branch, not main, will qualify the parallel backup lane without modifying the already green main-target PR #143. Keep the two branches coordinated and do not close delivery issues on a stacked merge. Independent review, institutional/operator and owner decisions remain separate; 17/25 bounded delivery issues closed by count.


## Real encrypted cross-device recovery qualification — #118 / #119

Added optional `python3 tests/test_scoped_recovery_process.py --binary "$BIN" --binary-sha256 "$BIN_SHA"` for a disposable unprivileged Linux environment with /tmp and /dev/shm on distinct filesystems. Exact test blob 5301b36832b487437705719ed8dd4250072f5085, staged recovery source blob 8d30f52cbb9af3a91db9861e2901aa5de4c80377 and real debug binary extracted from exact green 0b581db artifact 16989588967 (outer SHA-256 6e1644a28223632430c4daf711aa404531c7bfb971389a98ce4008e97a91fa41; binary 1fd4dffa9ccc9439c836d2271ce3cd13490b7a62f584c0d2c1674b255f2898a4) were exercised locally under an unprivileged user. Eight actual recovery CLI cases passed: three occupied-output denials, successful encrypted backup and cross-device copy with matching receipt, wrong digest and wrong key restore denial, fresh restore, existing-store refusal. SQLite integrity, all table counts, exact fresh synthetic database bytes, original database digest and both encrypted envelope digests match. Initial test attempt opened a normal read-only SQLite connection before backup and was refused; corrected the test to close an immutable read-only connection against the stopped fixture, then reran successfully. No runtime change or weakened backup validation. Temporary synthetic keys and stores only, not a real host, network off-host transfer, populated institutional data, production retention or recovery SLA. Keep green PR #143 unchanged for independent review; this new optional test and earlier parallel backup changes still require successor CI and operator acceptance. No merge or closure; 17/25 bounded delivery issues closed by count.


## Offline backup destination preflight — #118 / #119

On the separate `validation/v1-parallel-hardening` lane, refuse an occupied local envelope, remote envelope or adjacent checksum receipt (including dangling symlinks and directories) before invoking the backup writer. Preserve exclusive publication and authentication, which remain necessary against races after preflight. Existing artifacts are never removed or overwritten; a mid-operation failure still requires quarantine and reconciliation. New synthetic regression covers all three output paths and an empty destination set. No actual host execution or data access; local/CI validation pending at this commit. The sole PR #143 exact `0b581db08cef45a18551cde70e90637178dd32f8` retains all nine green workflow categories; this staged successor is not yet qualified. Independent review, institutional/operator and release approvals remain outstanding. 17/25 delivery issues closed by count.

## Parallel offline deployment and report qualification — #105 / #112 / #118

Preserve the active PR's exact `93cbb451bbcd75a0d6e31f5e95c19792c8e925b8` CI. Add optional `python3 tests/test_scoped_nginx_rehearsal.py` in a disposable Linux environment as a non-root user with local nginx and openssl. Exact test blob b54aa7e43d84bcfbc5b9231823260f83822f2351 and template blob 8892ba298ac4f6bd56f24937e3afd39cb778e0c9 were executed under an unprivileged identity with nginx 1.26.3: configuration test and all 11/11 real TLS request cases passed. Use an ephemeral loopback port and temporary IP-SAN certificate trusted only by the fixture; no system nginx changes, real domain lookup, upstream service, cloud or account access. Check deny-all on public, authentication, report/download and font paths, hidden health, wrong-host 421 and no-store/frame/security headers. This proves only local template behavior, not actual CDN, operator isolation or host acceptance.

Additional actual Node 22.16.0 export probe used five source files whose Git blobs exactly match `93cbb451bbcd75a0d6e31f5e95c19792c8e925b8`; 43/43 actual XLSX generation and refusal assertions passed. Generated workbook independently opened in Openpyxl 3.1.5 with both footer sections, 15 columns and repeated headers. This supersedes mock-only evidence for the tested cases; pinned-runtime CI and real Excel/physical print still required. Separate predecessor binary SHA-256 1fd4dffa9ccc9439c836d2271ce3cd13490b7a62f584c0d2c1674b255f2898a4 (9cfa94d) verified and exercised in a disposable store: 23 actual HTTP status/security checks passed including wrong origin, scope isolation, invitation replay/race, reset invalidation and pending invitation denial. GitHub compare confirms no Rust runtime source change through 93cbb45. Not a substitute for exact-head CI or independent security review. No actual host or real records accessed. No approval or merge. 17/25 bounded delivery issues closed by count.


## Parallel report and host hardening — #112 / #117 / #118

Preserve the current qualification PR while preparing a separate review branch from `0c02940acade06a6275131b37a2e8c43b4ed172b`. External report adapter now mirrors the server's 1000-record bound, unique identities, exact credit/interval and seat validation, rejects collisions with local session IDs and refuses pending/untimed student projections. Retain zero reserved seats and untimed pending education coordination. Host first-install inventory now accepts an explicitly absent/inactive systemd unit with exit 0 or 1 only when both requested properties appear exactly once; conflicting, missing, signalled, timed-out or unexpected command results fail closed. No actual host, production data, credentials, policy approval or release authorization. Local exact-source pure model and parser checks: 48 passed with mocked imports, including two reproduced predecessor defects; four changed code/test files compile. Full Node, native/browser and integration CI required after integration. These are engineering checks, not independent review. Previous CI remains attached to its exact head. 17/25 bounded delivery issues closed by count.


Status: IMPLEMENTED — NOT RUN. The templates target an isolated synthetic candidate on the intended domain. The vhost is deny-all. Installation, credentials, DNS, CDN, TLS, firewall, service activation and host inspection require separately authorized operator work.

## Before staging

1. Review the exact candidate CI, archive and per-file SHA-256, runtime and renderer lock provenance, license inventory and trusted operator files from the same Git commit. Follow [candidate verification](../../docs/SCOPED_CANDIDATE_REHEARSAL.md). The debug candidate's manifest prohibits publication. Build and install pinned tools off-host.
2. Confirm ownership and verify other-service health and headroom. Reserve TCP 18765 and 18766 for loopback only. Confirm that trust in local processes is justified, since loopback alone does not isolate an untrusted co-tenant. Keep the two service identities distinct and unprivileged. The renderer gets no database or key access.
3. Stage authenticated archive bytes into an exclusive private tree. Verify the inner typed assets before making the code readable to the two identities. An operator owns immutable versioned directories and the current symlink. Permit only traversal and reads required by the respective identity. Keep both services unable to write released files and keep the writer state directory separate with mode 0700. Use a private operator-owned source tree for the runner scripts and pinned Node/Chromium. Verify that Chromium starts with its sandbox enabled under the actual OS policy.
4. Review the nginx template before configuring it. Use a trusted certificate and authorized private entry policy, validate upstream TLS at the CDN, block direct origin access and keep the scoped vhost separate from other services. Require CDN bypass for the whole rehearsal host, including errors, requests with cookies, auth and downloads. Confirm headers and actual CDN cache behavior independently. No header rewrites may grant browser origin access. Never log cookies, input bodies, report content or invitations.

## Approved rehearsal

With the writer stopped, initialize a new synthetic store with the binary's explicit `init`, `migrate --force` and `bootstrap` commands under the private writer identity. Use the same reviewed environment file for both services and run `check-health.cjs` locally after an approved start. Check non-loopback inaccessibility, nginx denial for unauthorized clients, access from the authorized Iranian network, synthetic logins and revocation, per-role authorization and actual XLSX/PNG downloads. Exercise unavailable renderer, interrupted response, wrong origin, domain/cookie mismatch, process restart, and stale snapshots. Record head, archive digest, cert coverage, resource counters, errors and other-service health privately, with sanitized statuses only in Git. These templates propose ceilings that must be measured before adoption.

## Stopped-writer backup and rollback

Use exact-version `keygen`, `backup`, `verify-backup`, `retention-check` and `restore` per [local operator command contract](../../research/laravel-rust-storage/RUN_LOCAL.md). Keep owner-controlled keys separate from the store and encrypted backups. Copy only verified encrypted envelopes off-host, compare transfer hashes, obtain independent retention and custody approval, verify offline with the separately held key and restore into a fresh private destination. Check prior sessions and pending invitations are unusable after restoration, compare exact reports and record achieved recovery time and tolerated data loss. Never assume a retention or recovery SLA from one fixture.

On a failed approved rehearsal, remove private ingress and stop the renderer and writer. Preserve the current store and verified backup before any version or configuration change. Use the prior exact artifact and only an explicitly verified compatible store. When compatibility is uncertain, rehearse a fresh restore and reconcile writes before switching. Never overwrite the source database or touch another service. A deployed V1 rollback procedure still requires a separate operator approval.

## Operator entry points for a separately authorized rehearsal

Run `node deploy/scoped/preflight.cjs` from trusted source as a non-root operator before provisioning. Unavailable inventory, existing paths or units, ports in use or less than 2 GiB available memory, 4 GiB free disk or 20,000 free inodes block first installation. These are provisional floors. Review actual workload and shared host health independently. Run the renderer entrypoint directly from the verified current candidate; do not copy it to a separate operator path. Keep the candidate and renderer roots immutable and stop both services before changing the current symlink.

For stopped synthetic stores only, use Linux and Python 3.11+ under the isolated non-root writer identity with a trusted, read-only binary. Supply absolute paths. The four parent directories for key, store, local archive and remote envelope must be separate, non-nested, owned and mode 0700. Use a protected authenticated off-host POSIX mount supporting hard links and fsync. Different device IDs alone do not prove off-host custody. Keep the key off that mount.

```sh
python3 deploy/scoped/recovery.py backup --binary "$BIN" --binary-sha256 "$BIN_SHA" --key "$KEY" --store "$STOPPED_STORE" --archive "$NEW_LOCAL" --remote "$NEW_REMOTE"
python3 deploy/scoped/recovery.py restore --binary "$BIN" --binary-sha256 "$BIN_SHA" --key "$KEY" --store "$NEW_STORE" --archive "$LOCAL_SCRATCH/unused" --remote "$NEW_REMOTE" --envelope-sha256 "$RECORDED_SHA"
```

Record the returned envelope digest independently before restore. The restore uses only the local archive parent for a private snapshot. Check two or more retained generations with the binary's retention-check command. On failure, quarantine partial destinations and preserve the original. Never reuse a failed directory. Compare recovered state, confirm session invalidation and require operator approval before any manual switch.

### Optional scheduled rehearsal

The disabled service and timer template require an approved maintenance calendar, operator-controlled off-host mount, isolated paths and a private `backup.env` containing the canonical versioned `VAHEDCHI_REVIEWED_BINARY` path without any symlink and the exact `VAHEDCHI_REVIEWED_BINARY_SHA256`. Review the host's systemd invocation ID expansion, Python 3.11+ and filesystem support before installation. The operator must first arrange an offline window and verify a stopped writer. This service never stops it. A missed window, failed mount condition, unavailable key, lock refusal, partial copy or missing receipt requires an operator alert and investigation. Monitor actual receipt freshness independently of timer completion. No catch-up job, pruning or automatic activation is authorized.

The backup command writes an exclusive adjacent `.sha256` receipt after remote authentication. Pair its basename with the remote envelope, protect the receipt independently and reconcile against a trusted log before restoration. Receipts are private and unsigned. Do not mount the key directory into the renderer. Keep keys, local backups and remote mount inaccessible to both runtime services using the service namespace restrictions.

## Reviewed live TLS ingress candidate (#215)

The separate vahedchi-live.conf.template is an off-host input for an isolated Nginx HTTP context. It has no authorized source networks. The synthetic deny-all vhost remains unchanged. Never enable both vhosts. No part of this template starts either service or grants access to a store.

1. Rehearse on an isolated builder using tests/test_live_ingress.py with Nginx and OpenSSL. The temporary server binds only loopback, uses a disposable certificate and fake upstreams, and never resolves public DNS.
2. Before any activation, have the operator verify exclusive loopback ports, shared-host capacity, SNI, current CDN egress networks, origin firewall and private certificate paths. Use only separately reviewed allow entries above the final denial. Evaluate inherited real IP rules and ensure they cannot admit untrusted callers. Keep query strings, raw forwarding headers, caches, logs containing request data and body transformations disabled. Verify the CDN preserves the original HTTPS Origin, Host, cookies and Set-Cookie. Do not enable body or attachment caching.
3. Review the burst, connection and request limits against the actual number of origin connections per CDN egress address. Confirm TLS 1.2/1.3 at the shared default listener and this isolated vhost. Do not modify defaults for other tenants. Bind final rendered bytes to proxyConfigSha256, review TLS policy separately and require all signed gates before any operational change.
4. Verify authenticated invitation, revision conflict, download and revocation behavior on the isolated approved profile. Health is loopback-only. A failed gate requires keeping ingress closed. For rollback, restore the reviewed deny-all policy before stopping the writer and renderer. Reconcile committed writes and verify a compatible private recovery snapshot before restoring a prior release. An Nginx reload alone cannot roll back data.
