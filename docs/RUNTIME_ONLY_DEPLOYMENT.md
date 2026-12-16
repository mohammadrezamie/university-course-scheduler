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
the separately pinned renderer distribution and Chromium sandbox. The existing
operator-path renderer entrypoint must be verified against the reviewed source
before execution. No mapping, copying, service changes or activation is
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
