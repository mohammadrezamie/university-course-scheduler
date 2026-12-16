# Scoped ArvanCloud rehearsal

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

Run `node deploy/scoped/preflight.cjs` from trusted source as a non-root operator before provisioning. Unavailable inventory, existing paths or units, ports in use or less than 2 GiB available memory, 4 GiB free disk or 20,000 free inodes block first installation. These are provisional floors. Review actual workload and shared host health independently. Install the exact verified renderer script at the service's operator path.

For stopped synthetic stores only, use Linux and Python 3.11+ under the isolated non-root writer identity with a trusted, read-only binary. Supply absolute paths. The four parent directories for key, store, local archive and remote envelope must be separate, non-nested, owned and mode 0700. Use a protected authenticated off-host POSIX mount supporting hard links and fsync. Different device IDs alone do not prove off-host custody. Keep the key off that mount.

```sh
python3 deploy/scoped/recovery.py backup --binary "$BIN" --binary-sha256 "$BIN_SHA" --key "$KEY" --store "$STOPPED_STORE" --archive "$NEW_LOCAL" --remote "$NEW_REMOTE"
python3 deploy/scoped/recovery.py restore --binary "$BIN" --binary-sha256 "$BIN_SHA" --key "$KEY" --store "$NEW_STORE" --archive "$LOCAL_SCRATCH/unused" --remote "$NEW_REMOTE" --envelope-sha256 "$RECORDED_SHA"
```

Record the returned envelope digest independently before restore. The restore uses only the local archive parent for a private snapshot. Check two or more retained generations with the binary's retention-check command. On failure, quarantine partial destinations and preserve the original. Never reuse a failed directory. Compare recovered state, confirm session invalidation and require operator approval before any manual switch.

### Optional scheduled rehearsal

The disabled service and timer template require an approved maintenance calendar, operator-controlled off-host mount, isolated paths and a private `backup.env` containing the canonical versioned `VAHEDCHI_REVIEWED_BINARY` path without any symlink and the exact `VAHEDCHI_REVIEWED_BINARY_SHA256`. Review the host's systemd invocation ID expansion, Python 3.11+ and filesystem support before installation. The operator must first arrange an offline window and verify a stopped writer. This service never stops it. A missed window, failed mount condition, unavailable key, lock refusal, partial copy or missing receipt requires an operator alert and investigation. Monitor actual receipt freshness independently of timer completion. No catch-up job, pruning or automatic activation is authorized.

The backup command writes an exclusive adjacent `.sha256` receipt after remote authentication. Pair its basename with the remote envelope, protect the receipt independently and reconcile against a trusted log before restoration. Receipts are private and unsigned. Do not mount the key directory into the renderer. Keep keys, local backups and remote mount inaccessible to both runtime services using the service namespace restrictions.
