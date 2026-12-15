# Coordinated encrypted recovery (synthetic rehearsal)

The original domain-only VCHBK001 format remains readable. The new VCHPAIR1 envelope encrypts the exact logical domain snapshot (revision, schema and migration journal) and account schema 1 (stable IDs, usernames, role, salts/digests, active state, generation and audit), with a fresh AES-256-GCM nonce and authenticated format header. It never includes plaintext credentials or in-memory session tokens. Configuration and proxy secret are not included; protect those separately. The backup is confidential even if only verifiers are present. No password-derived default key.

## Operator-only procedure

Use a privately controlled synthetic environment, Node 22.13+, and an existing restricted 32-byte binary random key file (0600). Keep the key separately from the encrypted backups; verified independent recovery copy required. Generate the key privately, never log it, never store it in Git or beside the backup. Stop the dedicated scheduler service and all writers before capture or root recovery; do not stop the other hosted service. The command's --offline acknowledgement is not proof of shutdown. Capture acquires SQLite reserved write locks in a fixed order on both existing canonical, separate files, reads both logical records, releases locks and writes an exclusive encrypted file. The locks do not prevent arbitrary file replacement or prove that no live service exists.

```sh
npm run recovery -- create /private/key.bin /private/workspace.sqlite /private/accounts.sqlite /private/new-pair.vch --offline
npm run recovery -- verify /private/key.bin /private/new-pair.vch
npm run recovery -- restore /private/key.bin /private/new-pair.vch /private/new-restore-directory
```

All names above are fictional placeholders. Use an existing restricted parent and a destination directory that does not exist. Verify authenticates and validates both records. Restore validates both before exclusive mkdir, reconstructs exact records, reopens and compares them, never points the running service at the restored files. A failed restore may leave an incomplete private directory; do not use it, do not overwrite or auto-delete it. Independently start the restored pair in an isolated environment, verify known fictional root/member credentials, disabled membership, history, archived terms, revisions and both exports. Never log the backup contents, manifest, user IDs or credential verifiers. CLI outputs only generic success/failure except private interactive root commands.

## Protected root recovery

After stopping writers and independently verifying a paired backup, verify the existing protected root's stable ID privately using:
```sh
npm run recovery -- root-id /private/accounts.sqlite --offline
npm run recovery -- root-recover /private/accounts.sqlite EXPECTED_ROOT_ID --offline
```
Both commands require an interactive terminal. Do not record the terminal or paste the ID or one-time credential into chat/issues. The operation requires the exact existing active root ID, changes only its salt/digest/generation in one transaction, preserves account identity and adds an offline-operator audit entry. It never creates or promotes a substitute root. Restart revokes all old process-local sessions; generation invalidates root sessions. Offline operator authorization is the private OS boundary, not a web account. No self-service recovery endpoint or automatic credential reset.

## Limits and gates

No automatic schedule, off-host storage, retention, key rotation, RPO/RTO, directory fsync durability, live shutdown proof or actual host restore configured. Restored SQLite databases contain confidential plaintext domain data; restrict them and their directories. The paired format is bounded to 100 MB encrypted output, 100 accounts and 100,000 account audit rows; exceeding bounds fails rather than truncating. Plan capacity and audit retention before approaching limits. The private domain and account stores remain separate; no atomic multi-file activation. Use complete isolated recovery and approved maintenance/cutover. No automatic migration to DarsChin. Eight regression groups exercise authentication failure, tamper, lock conflict, no overwrite, exact recovery, identity and credential reset with fictional records; PR #23 passed exact-head Node, builds, artifact consistency and Chromium ([run 49424681583](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49424681583)); merged at 44027374e55120a4ae4b7c4674e7ae4361d2c948.

Account administration now checks the same 100,000 audit-row ceiling before any mutation and refuses unsafe generation increment. Listing remains available. Do not truncate audit or reset generation to bypass limits; plan reviewed retention/migration before exhaustion. Reset/disable/enable revokes affected sessions immediately after commit and releases process-local capacity. No schema/envelope change. Synthetic lifecycle CI pending.

## Scoped encrypted recovery candidate
Verified #90 exact head 086fe0dd5d7243927fac318198a622ddce022807: [40 locked Rust groups](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49573405565) and [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49573405595) passed; merged 6948e8d5709a913d42f5dac64c87e601e6678031. Isolated root account lifecycle only; no production auth or recovery qualification.

Scoped stopped-file recovery candidate: additive append-only offline root audit, reused exact-ID/generation recovery with all-session retirement and atomic rollback. Bounded AES-256-GCM envelope of a closed SQLite file with authenticated format and SHA-256, nonempty WAL/journal/SHM refusal, exclusive new 0700 directory and 0600 file on Unix, sync and byte reconciliation. No in-place overwrite. Synthetic HTTP/file scenario preserves root and manager identity, scope denial, fractional catalog, archived term and audit across recovery; rejects wrong key, tamper, stale root identity and existing destination. No HTTP recovery endpoint. Exact CI pending. Physical snapshot contains confidential verifiers and may contain historical page remnants; never log or publish it. Caller shutdown/backup prerequisites are not enforced by an OS lock; no production command, key custody, migration compatibility gate, automated retention or live activation. Fixed small research bound, no capacity claim. Test deliberately runs offline recovery against synthetic fixture before taking the recovery snapshot; operational procedure still requires prior verified backup.
Preflight exact main 6948e8d5709a913d42f5dac64c87e601e6678031; current handoff, AGENTS, TODO, requirements, delivery, release, evidence, account/durability/recovery and scoped rules and relevant skills, actual migrations, root recovery and scoped test paths rechecked. Long/historical corpus selective, not exhaustive. Isolated candidate only. No dependency, UI, real records or host changes.

## Verified component and isolated recovery evidence
PR #89 exact head `2407cc5a2e04f05500b27ac7a17aa0699121b29c` passed [41 locked Rust groups](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49575067454) and [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49575067506), merged `c65589a1afe8335acde8e49d99f6583d3838403e`. PR #91 exact isolated head `9e80c82c9bdf6c38a5b5fe85f8a89aec22c6d9c9` passed [41 locked Rust groups](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49574714470) and [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49574714509). Reconciled with merged component migration and routes; combined exact CI required. No runtime, operational backup or release approval.
