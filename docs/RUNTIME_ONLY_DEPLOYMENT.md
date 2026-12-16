# Runtime-only deployment contract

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
