# Independent shared-host deployment kit

Status: repository preparation only, 2026-12-15. Owner reserved vahedchi.ir; domain delivery and host readiness pending. This is a private synthetic pilot kit, not production release authorization. No host command was executed. The existing managed host's deployment-contract, small-server runbook and separate-service safety guidance were reviewed read-only; only generic safety principles were adapted.

## Candidate layout (approve after actual host preflight)

| Concern | Candidate |
|---|---|
| Application service/user | vahedchi-scheduler |
| Immutable releases | /opt/vahedchi-scheduler/releases/FULL_SHA |
| Active code | /opt/vahedchi-scheduler/current (symlink) |
| Private state | /var/lib/vahedchi-scheduler/workspace.sqlite and accounts.sqlite |
| Restricted configuration | /etc/vahedchi-scheduler/runtime.env and proxy.secret |
| Upstream | 127.0.0.1:8765 (verify free, not assigned yet) |
| TLS | Existing authorized HTTPS proxy, separate vahedchi.ir host, no new public proxy |
| Resources | Candidate 256M MemoryHigh / 512M MemoryMax / 50% CPUQuota; verify capacity and tune with synthetic load |
| Backup | Independent protected off-host location; actual backup custody and account/domain recovery still required |

No common DB, environment, key, OS account, release directory or deployment trigger with other applications. Do not restart, reload or modify their services to diagnose this application. Resource contention and shared host failure remain risks. The proposed unit does not install Node or allocate resources. No runtime npm package dependencies are required; A tested patched LTS binary (26.15.0 candidate or 22.24.0 compatibility lane) must be available at the approved application-specific path; verify current security maintenance and actual binary. Do not upgrade the shared host runtime globally. Do not build other applications or run large browser tests on the small live host.

## Owner/operator preflight (read-only before approval)

Confirm actual host identity, OS/Node/systemd/Nginx versions, CPU/memory/swap and disk/inodes, current service health, unique candidate account/path/port, TLS and hostname ownership, permitted provider/network access from Iran, and backup/recovery destination. Check existing proxy configuration privately without pasting secrets into Git or chat. Record only sanitized evidence. If capacity, host routing or access cannot be verified, stop; no paid or alternate provider is activated. Confirm the application owner has explicit deployment authority and the institution permits the data handling.

## Prepare a candidate artifact

Review exact-head CI and security gates first. Use a disposable checkout at the exact approved revision. The script [stage-release.sh](../deploy/stage-release.sh) stages only runtime source from Git archive, not the working tree; creates a new exclusive directory named by the full SHA; refuses an existing destination; runs syntax checks and records RELEASE_SHA. It does not activate anything. Run with the authorized release operator in the correct checkout, passing full verified SHA and pre-created independent release root. If staging fails, retain/inspect the incomplete candidate and choose a new verified release or explicitly remove only that failed directory after review. Do not use the script for installation of another repo. Candidate release directories should be owned by the release operator and read-only to the service account.

## Private synthetic first installation (after separate approval)

- Create the independent service account/directories, with private data and config outside release tree, and verify ownership/permissions. Bootstrap only **new isolated fictional** workspace and account DB via existing local:init/local:accounts-init commands. Do not copy actual records or overwrite files. Capture generated root credential privately once; never log it or put it in a command-line secret. Root recovery and real-data initialization are not completed.
- Generate a new 256-bit lowercase hex proxy secret into a restricted regular file readable by the service account (0600). Adapt [runtime.env.example](../deploy/runtime.env.example) into a private file. Never commit the secret, actual environment, or proxy include.
- Review [systemd candidate](../deploy/vahedchi-scheduler.service) against actual host binary, paths and resources. Only the dedicated service may be started/stopped. Confirm exact staged SHA, choose current symlink atomically after separate approval and verify it points to the intended release. Service refuses missing databases or invalid config; it does not initialize them automatically.
- Run the protected [health probe](../deploy/check-health.cjs) with the private runtime environment as authorized service/operator, not by exposing the secret in shell arguments. It requires HTTP 200 and exact synthetic mode from the real loopback upstream. Failure is a failed deployment, not a skipped health check; inspect only sanitized service evidence. Verify running state, listener, restart count and exact release. Health confirms startup/readiness, not all workflow correctness.
- After DNS delivery and verified certificate, review [Nginx template](../deploy/nginx/vahedchi.ir.conf.template). It intentionally contains nonfunctional certificate placeholders and deny-all. Do not install or reload as-is. The authorized operator must choose private ingress policy, preserve unrelated vhosts, replace header with same secret, verify config syntax and only then separately approve any proxy change. Never trust a client-supplied proxy header; overwrite it. Do not expose health route externally. Use no external CDN or sign-in requirement. Verify actual TLS, denial, account login, revoke and availability from intended Iranian networks with synthetic accounts. Check all other hosted applications remain healthy.

## Safe upgrade and rollback

Before each authorized upgrade, stop this application's writes, verify an independent encrypted backup and isolated restore of **both** workspace and accounts plus required configuration, record old/new SHA and schema, and test compatibility with the same data in an isolated directory. Existing encrypted logical backup handles domain DB only; coordinated account recovery is still a release gate. Never copy a live SQLite file as a verified backup, delete the state directory, run destructive reset or silently reinitialize. Stage the new exact commit separately; switch only this application's current symlink and restart only this service after approval. Verify upstream health, browser login, complete scheduling/export workflow, and other application health before resuming writes. A code-only rollback must be compatible with the current data; otherwise keep writes stopped and reconcile before recovery. Never restore an old snapshot over new writes. Retain prior releases and backups until reviewed retirement. No automatic deploy hook, deletion, migration or rollback is installed.

## Evidence still required

Exact-head CI including explicit Host and health-probe denial/failure tests, isolated systemd/proxy execution and staging test, actual host and network readiness, account security and root recovery, coordinated backup restore, clean real-data initialization, final premium UI and export checks, and owner/institutional authorization. The current app and all default setup are synthetic-only. Future integration into the complete product uses the [versioned migration and cutover contract](IRAN_ACCESSIBLE_TRANSITION.md), not a direct database swap.

## Additional isolation checks

Use `npm run deploy:preflight` as the intended non-root release operator on the authorized host before a **first** installation. Read-only: requires Linux, Node >=22.13, observed available RAM >=768 MiB (not swap/total RAM), >=2 GiB and 10,000 free inodes on each relevant filesystem, successful `ss` listener inventory with the selected port unoccupied, no symlink/non-directory ancestor in the three dedicated paths, and an observed inactive or nonexistent dedicated systemd unit. An existing active service is a stop, not an update instruction. Thresholds are conservative initial gates, not guarantees; missing observations fail closed. No process command lines, environment, other service config, credentials or logs printed. This does not prove DNS, TLS, routing ownership, actual institutional network access or absence of all contention; operator must verify those independently. Run again immediately before approved install; a point-in-time free port can be taken later. Do not weaken the gate to force installation on a busy server.

Staging now requires a canonical directory ending in `vahedchi-scheduler/releases`, no symlink ancestors, a non-root operator and matching package name at the exact commit. No cross-project deploy scripts, global updater integration, package manager or maintenance commands. The systemd candidate also assigns reduced CPU/I/O weight and nice priority; these are cgroup/kernel-dependent and must be verified with actual capacity and other service health. Schedule application releases separately from OS/package updates, host backups, cleanup or other application builds; one owner-approved maintenance operation at a time. Shared host updates may restart the proxy or runtime regardless of separate application units. Never schedule CI/browser tests or heavy builds on the live VPS or borrow another project's private QA runner. Do not bypass another application's existing updater locks or alter its update queue. This repo has no automatic deploy trigger.

## Coordinated recovery tool available in source

The operator-only [paired encrypted recovery procedure](COORDINATED_RECOVERY.md) now supports both databases and exact-ID root credential recovery. Use only after stopping this application, never the other service. Back up configuration separately, verify key custody and restore into a new private directory. No automated timer or service operation is installed. Actual host drill and acceptance remain mandatory.

For the isolated synthetic rehearsal, an explicit empty named workspace can now be created with `local:init-empty` instead of `local:init`; do not overwrite existing state. The initial term still uses synthetic/provisional academic policy. A blank database is not a production-ready database; keep access restricted until actual academic and security release gates pass. See [manager workflow](MANAGER_WORKFLOW.md).

## VC-014 owner-reported target
See [ArvanCloud deployment target](ARVAN_DEPLOYMENT_TARGET.md). Domain interpreted as vahedchi.ir; CDN/server on ArvanCloud. No provider or DNS verification or activation performed. Only configure after V1 readiness and separate owner authorization; verify authenticated/private cache bypass and origin/TLS controls. Existing templates are review-only.
