# VC-018 release-profile qualification and private decision intake

## Optimized-profile qualification lane — #116

The existing integrated CI exercises the debug binary. Add a separate, read-only-permission, synthetic-only GitHub Actions lane for the pinned optimized build (`cargo build --locked --release`), exact typed assets, the full authenticated process and 205-file workload, independent Node references and encrypted restore. Assert that the emitted metrics identify the actual release-profile binary and record the commit, binary/lock/typed digests, sanitized inventory and performance measurements. Collect provisional notices privately; missing notices fail that step rather than inventing license approval. No executable, raw metadata, draft notices, signed decisions or release archive is published by this lane. Actual independent license review, reviewed-notice assembly/reproduction, protected approvals and host work remain required. This is a stacked qualification-only change based on the integrated candidate; it does not replace or cancel the current debug qualification. New workflow not yet run at commit creation; no delivery closure.


**IMPLEMENTED — NOT RUN.** These commands belong to the subsequent authorized validation mission. Nothing here authorizes service activation, real data, real migration, publication or a new runtime. The [debug rehearsal](SCOPED_CANDIDATE_REHEARSAL.md) remains independently required.

## Inputs and provenance

Use a clean detached Linux x86-64 checkout of the exact reviewed SHA on a disposable runner. Independently obtain the commit and trusted binary digest from reviewed qualification evidence. Keep private directories outside the checkout with mode 0700, umask 077. Use Python 3.11+, the same pinned Python/zlib build across assembly runners, Node 26.15.0, Playwright 1.66.0 and its matched Chromium build. Use pinned Rust 1.100.1, the committed Cargo lock and the reviewed frontend lock. Record OS/toolchain, compiler flags, system libraries, browser, renderer and runtime hashes separately. They are operator dependencies outside the archive. Keep complete Cargo metadata private because it contains filesystem paths.

After the [handoff](CODEX_V1_HANDOFF.md) prerequisites and debug qualification, run from repository root with reviewed absolute paths. Set `PRIVATE` to an empty private directory, `REGISTRY` to the canonical crates.io source directory containing the locked package directories and `COMMIT` to the reviewed SHA.

```sh
set -eu
umask 077
CRATE=research/laravel-rust-storage
TYPED="$PWD/$CRATE/typed-ui"
BIN="$CRATE/target/release/vahedchi-laravel-storage-research"
cargo +1.100.1 build --locked --release --manifest-path "$CRATE/Cargo.toml"
sha256sum "$BIN" "$CRATE/Cargo.lock" "$TYPED/package-lock.json"
VAHEDCHI_TEST_BROWSER_AUTH=1 VAHEDCHI_TEST_EXPORT_BRIDGE=1 VAHEDCHI_TEST_REPORT_RENDER=1 \
  VAHEDCHI_TYPED_UI_DIR="$TYPED/dist" VAHEDCHI_REPORT_ARTIFACTS="$PRIVATE/visual" \
  node "$CRATE/tests/process-smoke.cjs" "$BIN"
cargo +1.100.1 metadata --locked --format-version 1 --manifest-path "$CRATE/Cargo.toml" > "$PRIVATE/metadata.json"
node scripts/rust-license-inventory.cjs < "$PRIVATE/metadata.json" > "$PRIVATE/rust-inventory.json"
python3 scripts/scoped_notices.py "$REGISTRY" "$PRIVATE/notices-draft.txt" < "$PRIVATE/metadata.json"
```

The notice collector considers root-level license, copyright and notice files. Investigate missing, nested, non-UTF-8, license-expression-only and dual-license cases manually. Review the actual text, attribution, source obligations, native libraries, renderer, Chromium, fonts, artwork, transitive and build-only inputs. Save the reviewed text as `$PRIVATE/rust-notices.txt` with a heading `--- package-version / filename ---` for every registry package. No automatic legal decision is possible. Keep advisory reports and reviewer evidence outside the public archive. Do not copy a worktree containing private inputs into the package.

## Assembly and independent verification

Supply `BIN_SHA` from the exact process evidence, checked independently against the built binary. Use a fresh destination every time. The production flag remains disabled for this release-profile build.

```sh
python3 tests/scoped-release-reproduction.py --commit "$COMMIT" --binary-sha256 "$BIN_SHA" --typed "$TYPED" --licenses "$PRIVATE"
python3 scripts/scoped_release.py assemble "$PRIVATE/release.tar.gz" --commit "$COMMIT" --binary-sha256 "$BIN_SHA" --typed "$TYPED" --licenses "$PRIVATE"
sha256sum "$PRIVATE/release.tar.gz"
python3 scripts/scoped_release.py verify "$PRIVATE/release.tar.gz" --commit "$COMMIT" --sha256 "$ARCHIVE_SHA"
```

Obtain `ARCHIVE_SHA` independently from the reviewed builder before verification. Repeat assembly from separately rebuilt inputs to distinguish byte reproducibility of the archive from compiler reproducibility. Compare the build hashes, sorted manifest, notices and output digests. Reject differing outputs pending reconciliation. The verifier uses a private snapshot of the authenticated bytes, a trusted source allowlist, exact build profile, platform, file modes, digests and limits. It never trusts a verifier from the archive. Treat release and debug profiles as distinct. The debug test runner is excluded from release archives.

## Private journal

The operator must verify authority, current mandates, key rotation/revocation, trusted clock, evidence, current complete journal and protected append-only storage independently. No reviewer identity or secret is supplied by the repository. The trust file is compact JSON mapping engineering, security, licenses, institution, operator and owner to six distinct Ed25519 SPKI public PEM strings. Keep registry and signed inputs as owner-only regular 0600 files with one link. Use a fresh canonical absolute 0700 journal directory per exact commit, archive and scope. Serialize intake, verification and staging in one controlled operator window. Keep a separate trusted sequence and digest log to detect rollback or replacement of the journal, including tail deletion.

Hash the exact private scope document bytes as `SCOPE_SHA`. Include institution, term, workspace/file and policy revisions, report layout, eligibility and workload rules, intake authorization, migration plan, environment, renderer dependency hashes and rollback boundaries. A change requires a new scope and reviews. For each gate retain the raw protected evidence, assessor's authority, decision, date, limitations and evidence SHA-256. No personal data, evidence URLs or signatures in Git.

Use [decision schema](../contracts/release-review/v1/decision.schema.json). The reviewer signs the UTF-8 compact JSON array of schema, gate, decision, commit, archiveSha256, scopeSha256, evidenceSha256, issuedAt, expiresAt in exactly that order, using Ed25519. Times are integer Unix seconds. The signature is lowercase hex. The repository has no signing key. Record every approved, rejected or withdrawn decision. A correction must have a later issuance second for that gate.

| Registry role | Gates |
| --- | --- |
| engineering | qualification |
| security | security |
| licenses | licenses |
| institution | academicPolicy, workload, reportAndPrint, studentDevice, realIntake |
| operator | migrationAndRecovery, hostAndRollback |
| owner | release, strictly after the latest other decision |

```sh
node scripts/review-gates.cjs "$COMMIT" "$ARCHIVE_SHA" "$SCOPE_SHA" "$TRUST" "$JOURNAL" "$SIGNED_INPUT"
node scripts/review-gates.cjs "$COMMIT" "$ARCHIVE_SHA" "$SCOPE_SHA" "$TRUST" "$JOURNAL"
python3 scripts/scoped_release.py promote "$PRIVATE/release.tar.gz" --commit "$COMMIT" --sha256 "$ARCHIVE_SHA" \
  --scope-sha256 "$SCOPE_SHA" --trust "$TRUST" --decisions "$JOURNAL" --destination "$NEW_PRIVATE_STAGE"
```

The first command appends one authenticated decision. The second requires an unexpired complete set with no superseding denial. A partial write or sequence gap blocks intake and promotion until reconciled with independently preserved records. The last command creates only a new private read-only review tree. Directories and the binary are mode 0500 and other files 0400. Ownership and the trusted parent remain security boundaries. Recheck decisions before any further use. An expired or withdrawn review invalidates further reliance on a previously staged artifact. No command changes a current symlink, database, service, network or publication setting. Discard an unused scratch stage under operator control. For stopped-store rollback, see the [host runbook](../deploy/scoped/README.md).
