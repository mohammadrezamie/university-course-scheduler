# Synthetic-only candidate receiver protocol

## Scope

This protocol is an inactive staging rehearsal for the current synthetic runtime projection. It is not a production deployment path. The receiver accepts only a runtime receipt marked `syntheticOnly=true` and `publicationAllowed=false`; a live release requires a separate runtime, store, signed authorization and migration/rollback design.

## Off-host inputs

The off-host builder creates a deterministic USTAR/GZIP bundle from a private projection that has passed `verify_runtime`. The operator independently retains four identities: exact 40-character source commit, full source archive SHA-256, runtime receipt SHA-256, and transfer bundle SHA-256. The bundle contains only the 28 allowlisted runtime files, `runtime-receipt.json` and required directories.

## Host prerequisites

- Incoming directory: root:root, mode 0700; all ancestors root-owned and not writable by group/others. The archive file inside it: root:root, mode 0600, single link, bounded to 160 MiB.
- Candidate root: `/opt/vahedchi-scoped-candidates`, root:root, mode 0750; its ancestors must be root-owned and not writable by group/others.
- A dedicated, separately reviewed non-root runtime GID must exist. The receiver maps runtime files to root:GID, modes 0440/0550, directories 0550, and rejects POSIX ACLs.
- The filesystem must support Linux `renameat2(RENAME_NOREPLACE)`. Existing commit directories are never overwritten.

## Receiver guarantees

`receive_synthetic_candidate.py` is standard-library-only and designed to be streamed to `python3 -` over an authenticated operator SSH channel. It is not part of the runtime allowlist and is not persisted on the host. It checks all four identities, canonical receipt JSON, the exact 28-path runtime allowlist (not only a count), and exact file count/order, bounded file and aggregate sizes, every file SHA-256, path components, USTAR metadata, gzip CRC, x86-64 ELF identity, ownership/modes and ACL state. It refuses symlinks, hardlinks, special entries, traversal, duplicate or unexpected entries, expired/changed/mismatched content, an existing commit, and any `current` pointer.

On success it atomically renames the verified tree to `/opt/vahedchi-scoped-candidates/<commit>` and returns a receipt with `activated=false`. The incoming archive is unlinked and its private parent fsynced after successful staging; on verification failure it remains for operator inspection and retry. The helper does not execute application code, start/reload services, write a current pointer, migrate a database, touch backup custody, publish data, or change DNS/CDN.

## Explicitly not authorized or implemented

No SSH credentials, known-hosts pin, sudoers policy, host group, incoming directory, candidate root, deployment workflow, or server change has been created. The example SSH command in `deploy/scoped/README.md` is a future protocol illustration, not an instruction to run now. The current host capacity and live runtime blockers remain unresolved. Do not transfer or stage a candidate on the shared server until the owner explicitly approves a separately reviewed deployment plan.
