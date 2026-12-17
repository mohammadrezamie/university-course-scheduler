# Offline additive-upgrade preservation rehearsal

Refs #7, #118, #119, #154; VC-019. Independent off-host research, not a production tool or a runtime payload member.

## Exact source findings

At frozen #143 `2c65fa7a531fa0ca570b2d0f6573f4ae8d5cd490` and #155 checkpoint `76ba0b5da56f39aa4fc5b99672de2591f17c9999`, `research/laravel-rust-storage/src/runtime.rs` requires the synthetic marker, and `migrate --force` checks the current exact schema before allowing a nonempty store. The restore operator validates the exact current schema before completing its marker and retires sessions and pending invitations. This is safe refusal, not a previous-schema upgrade path. Do not remove the guard or reuse the marker to force an upgrade.

## Trial-only check

On a trusted isolated offline Linux machine with Python 3 and SQLite, run the synthetic tests:

```sh
cd research/upgrade-preservation
python3 -m unittest -v
```

For a future approved additive migration rehearsal, compare two distinct stopped, checkpointed private **trial** snapshots (not the live DB; not an encrypted backup envelope). Establish the baseline after any authorized restore-time session/invitation retirement and before executing the separately reviewed migration. The two files must be mode 0600, parent directories mode 0700, with no sidecars, symlinks or hard links. Supply reviewed new migration names in sorted journal order, e.g.:

```sh
python3 check_upgrade.py /private/trial/before.sqlite /private/trial/after.sqlite --expect-migration 2026_example_additive
```

The check compares existing typed row multisets and selected schema metadata, integrity, foreign key consistency and the exact expected journal suffix. New tables/columns are permitted; changed existing rows (even with unchanged counts) are refused. Output contains no record values or digests. The operator must enforce offline isolation throughout; metadata checks are not a lock or adversarial TOCTOU defense. This helper is conservative and may refuse valid transformations, generated columns or intentional updates. It is not a full SQL DDL equivalence checker (table CHECK/UNIQUE/FK definitions may change without detection), an authentication mechanism, migration runner, resource-bounded service, backup verifier, approval record or activation gate. Keep it off production servers. Use private trial data only after separate authorization and review; no data artifacts in GitHub.

## Evidence and remaining work

Nine local synthetic unit tests passed, including additive success, removed history, same-count mutation, NULL change, dropped index, unexpected migration, sidecar, public permissions and same-file rejection. Git blob identities match locally tested files: check_upgrade.py `3c3338de875e8b4e69518316fb00f5fd615f5ef8`, test_check_upgrade.py `15b86d8b686838d2e124990e32d26089b3da2ee6`. No hosted qualification claimed. Full repository documentation review and docs:check were not possible in the local environment (Git clone DNS unavailable); relevant exact-base owner, durability and runtime documents/source were reviewed through GitHub. No architecture, runtime, release workflows or other candidate branches changed.

Next: define a reviewed version-specific transactional migration path; qualify exact DDL, triggers, migration interruption/retry, restored report identity, compatibility and rollback against actual synthetic scoped stores. Preserve old-binary backup/restore and keep writes closed on failure. Review session retirement separately. First-release fresh initialization is distinct from an upgrade. No live release, host action or closure of parent issues.
