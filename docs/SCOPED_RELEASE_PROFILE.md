# VC-018 release-profile qualification and private decision intake

## Deterministic scoped migration registration — #116

Exact predecessor `11bb3ab605bc98ab5fcaabdd1e8daf8003b4eed1`: both independent optimized workloads and same-input private archive reproductions passed, notices passed, all other eight workflow categories passed, and six comparator tests passed. [Comparison job](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49708919454/job/153128319506) correctly failed strict byte reproducibility. Downloaded all three exact artifacts; ZIP CRC and SHA-256 matched GitHub (16959881054, 16957908736, 16958249199). Recorded environment, source lock and typed digests match; binary A 852167977ba0f095792648f69826158a178202ad07d142f5af086d339f38b09e differs from B 7c3ad40ac3e36fca35636d5b56c835b200e9a1d513a534d751f8426ab07fda54; archive A 420e548f546b84a4f85afd4836072c64abcefb21e2c430b62c78cac63a172b06 differs from B 76744c2eb95b76d0fd976c3f9dfca98b12a2a8da16f0f112b820ffd5eb78f7e4. No waiver.

Inspected the pinned Laravel Rust 0.3.0 [migration macro](https://github.com/laravel/rust-framework/blob/v0.3.0/macros/database/src/migrations.rs): its build identity includes SystemTime and process ID on each expansion for framework test database invalidation. The exact scoped standalone runtime registers migrations through this macro; this is a concrete nondeterministic build input, not yet proof that it is the only binary difference. Register the same 18 original migration functions and exact journal names explicitly as transactional steps through the pinned framework constructors, using a stable length-framed content fingerprint; preserve original framework macro and test cache behavior for scoped unit tests. No migration SQL, order, schema, runtime crypto, dependency or lock change. New registry fixtures check exact directory and journal agreement and content-sensitive stable fingerprint. Existing actual process tests exercise the standalone registry including initialization, schema, restart, backup and restore. Add bounded ELF section digest evidence to each runner and comparator; upload only section names/metadata/hashes, not executable bytes, and fail if either full binary, archive or section evidence differs. New fixture tests section content changes and malformed bounds. Full exact-head CI required; no independent approval, legal review, production action or issue closure. 17/25 closed by delivery count.


## Separate-runner reproducibility — #116

Exact predecessor `061f03a78257e6e170732e644284e66426327d24` passed all nine applicable workflow categories, including [optimized process and private rehearsal](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49707510452), [debug package/extracted browser](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49707510465), [supply chain](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49707510459), [issue linkage](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49707537347). Downloaded the exact optimized evidence ZIP 16957718132 (SHA-256 bcfe4defa7ee94ee2657dd35d8faa0ee6e0a1332e51e8f1fee51386a766adca9) and notice evidence 16958511936 (8acb16635c56697027bf67398499528d31ae75d651278ae0e501037c4dc47b4d), independently checked ZIP hashes and CRC and embedded commit. Actual optimized binary recorded cc3476a0fae55646f2d7cf6b6c10a2e3d5be038eebe55f1da1e6d93fcdf5440e; same-input non-promotable archive hash 27d0391eb8feb670d5f2f1ae1800c9dc43562b26484840bb20d1d6d3e9280a9c; cross-profile staging/verification, overwrite and tamper refused. All 368 registry packages, 687 candidate files, zero missing. Optimized five-editor p95 54.07 ms; 205 files, 18 contexts, 210 sessions, 204 common-domain groups complete, 51 audited alternatives, 17 deterministic Node replays. Rust HTTP p95 31.27 ms vs preloaded Node 226.09 ms; RSS 39284 vs 319568 KiB, CPU 490 vs 2708 ms; separate service measurement boundaries, not production capacity.

Extend exact workflow to two fresh parallel optimized jobs on separate hosted runners, each rebuilding locked Rust and typed assets, exercising actual workload and privately reproducing the non-promotable archive. Compare only sanitized evidence after both jobs and the notice lane pass: exact tested commit, binary digest, draft archive digest, lock and frontend digest maps and toolchain/environment fingerprint. Require exact equality, reject missing/extra/duplicate evidence or mismatched workload identity; on mismatch publish sanitized comparison and fail qualification, never silently accept. Distinguish toolchain version/environment match from comprehensive independent builder attestation. Six comparison fixtures. Each retry must use both fresh replicas from the same run attempt; rerun the entire workflow if needed, not a single leg. No extra production dependency, runtime or deployment change, no draft text or executable archive uploaded. A matching synthetic comparison is not an independently reviewed release artifact, signed approval or legal decision. Fresh exact-head CI pending. No merge or closure; 17/25 delivery issues closed. Independent engineering/legal/security/institutional/operator/owner gates remain mandatory.


## Non-promotable optimized archive rehearsal — #116

Exact predecessor `6d7417bd0a793e79c6af1b80a29b55d9a0145461` has nine successful applicable workflow categories, including [optimized process and all 368 provisional notice entries](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49705024023), [debug package and extracted browser](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49705023775), [supply chain](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49705023587), and [issue linkage](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49706675866). PR #143 was ready and clean; no independent approval. An additional separate local synthetic HTTP replay of the exact debug executable passed 17 checks including concurrent invitation consumption, denied foreign scope/origin/authorization, stale revision, logout, restart invalidation and persistent readback. Local Chromium navigation was blocked by sandbox policy; direct binary root returns 404 by design because the rehearsal gateway serves UI. Do not count local browser replay as passed; exact predecessor CI browser passed.

The independent legal gate still prevents assembling a *reviewed* archive. Add a distinct non-promotable private engineering rehearsal using the actual optimized binary, exact typed build and draft notice text. It uses a different manifest schema and draft-only archive member; normal release verification and staging reject it even with its correct trusted hash. Rehearsal verification cannot extract files. CI builds two archives from identical inputs, checks deterministic bytes, exact preflight, no overwrite, tamper rejection and cross-profile refusal, and publishes only digest/status, never archive, private metadata or draft notices. Same-input archive reproducibility is not a separately rebuilt binary or reviewed release artifact. Preserve the existing reviewed assembly and signed promotion gates. New fixture tests both profiles, missing reviewed inputs, and stage cleanup. Exact new-head CI pending; no merge or closure; 17/25 delivery issues closed.


## Legacy Windows notice provenance correction — #116

Exact predecessor `5f968c34eaba60fecb7bcb2d9a84ca1f70d3cf12`: [parallel notice job](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49704404862/job/153109348997) passed all five collector regression tests and rejected a legacy source mismatch. The collector processed the seven exact Cargo VCS fallback entries before reaching the legacy Windows entries; the failed run did not emit complete coverage. Do not claim full collection or independent license approval. Published 0.4.0 package source on docs.rs includes the original copyright header in build.rs and src/lib.rs; the initially pinned upstream 0.3.9 revision removed it. Upstream [0.3.6 revision](https://github.com/retep998/winapi-rs/tree/4ac6c90e4ab92850c78b6103137290fe4ab9d273) has matching visible source and both manifests name version 0.4.0. Pin its exact blob identities instead: i686 build.rs 7130b307eaf3878398e95fdf882008775a7492f8, x86_64 build.rs a655b7c9e0797586874273c7c96c64e90f0c331a, both src/lib.rs 3b7f827d8f03ed1b991c9f149288bd73569a3177. Both upstream license blobs remain identical. Keep original lock checksum, exact source comparisons and fail-closed behavior; emit package-relative expected/observed public blob identities on a mismatch. Actual Cargo runner byte verification is still required. Limited legacy source match is not proof of the original publication commit or binary library licensing. Prior exact public, Node, education header, migration and decision checks passed; debug, optimized and supply-chain jobs were still running when inspected. New exact-head qualification pending; no runtime/dependency change, waiver, review approval, release or issue closure. 17/25 deliveries closed.


## Locked candidate notice provenance and parallel qualification — #116

Exact predecessor `9265b98aaf1cdb8ef39c97cac65bbf95d7c80b1a` passed [actual debug package and extracted replays](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49701953506), [public browser matrix](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49701953499), [Node pilot](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49701953481), [RustSec](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49701953549), education header, migration and decision consistency. [Optimized workflow](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49701953520) passed the actual optimized workload and three collector regression tests, then failed on nine missing notice candidates (down from eleven; encodify and mail-builder recovered). Optimized five-editor p95 53.01 ms; 205 files, 18 contexts, 210 sessions; exact evidence artifact 16955967984, GitHub SHA-256 42a290c3b3921fca78b79670d28ca32007d1d9d36fde90bbd0325d89ce91e86a. No production SLA.

Add an explicitly pinned, bounded offline candidate manifest for the nine remaining entries. Nine upstream legal text blobs were fetched from exact Git revisions and the new Git tree verified byte-identical upstream blob identities. For seven packages, confirm the published Cargo VCS revision/path and exact lock checksum; r-efi uses the original packaged AUTHORS file with verified upstream blob identity. For two legacy Windows import-library packages without Cargo VCS metadata, use the same-version upstream manifests and exact build.rs/src/lib.rs blob matches as **candidate-only** provenance, not proof of original publication or binary licensing. Any mismatch fails the collector; no generic license declaration, generated substitute or missing text is accepted. Review all original obligations, including Windows import libraries, Android native components and dual/triple-license choices independently. The offline collector never fetches remotely at runtime. Split notice qualification into a parallel required job so its failures surface without waiting for optimized compilation; the overall workflow still fails if either job fails. Both jobs use exact checkout and locked inputs, and publish only sanitized evidence. New regression fixtures reject changed checksum, VCS path/revision, source and notice bytes. Fresh CI pending; no independent approval, reviewed release archive, production action or issue closure. 17/25 accepted deliveries.


## Exact integrated technical qualification and remaining license collection — #143

Exact predecessor `574aa6b9614b53fd48ecf74a125c804efef4c697`: [49700429796](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49700429796) passed locked Rust tests, authenticated process including actual XLSX, debug package preflight and both extracted browser replays. [49700429817](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49700429817) passed the owner-directed header/footer geometry on four widths and sign-in; independently downloaded public artifact 16953269933 (12 PNGs, SHA-256 071aa33d2654222ede95e4bea63b6cc820ad022c6176b071bf0bd72b06a586c5, ZIP CRC verified). [49700429801](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49700429801) passed actual optimized process/workload/browser and identity assertions; overall failed at provisional notice collection, not the executable. Exact independently downloaded/rehashed report artifact 16955289617 (83 files, SHA-256 f2627a08a41a6671fe2a87c3007ffb6cee3838deebaf6a6507c3a590e0867e72) and optimized evidence 16954753422 (6 files, SHA-256 a0ea1588bd08405d07fe4e2a1fa2e8ea03c847651cd7f241b43ecaaca566db2d) passed ZIP CRC. Optimized workload: 205 files, 18 contexts, 210 sessions; five-editor p95 52.34 ms, full-term Rust HTTP p95 31.02 ms, Node preloaded HTTP p95 186.74 ms, peak RSS 39576 vs 309044 KiB; CPU 540 vs 2522 ms with different measurement boundaries. Encrypted backup/verify/restore 384/204/228 ms; no production SLA. Debug counterpart five-editor p95 173.04 ms, Rust HTTP p95 99.87 ms. Exact typed npm audit zero vulnerabilities; storage RustSec zero vulnerabilities/warnings, artifact hashes and CRC independently checked. No independent reviewer approval yet; no issue closure.

Observed missing root-level notice files for 11 locked entries: encodify-1.0.3, jni-0.22.4, jni-macros-0.22.4, jni-sys-macros-0.4.1, mail-builder-2.0.1, r-efi-5.3.0, r-efi-7.2.0, rustls-platform-verifier-android-0.2.0, valuable-0.1.1, winapi-i686-pc-windows-gnu-0.4.0, winapi-x86_64-pc-windows-gnu-0.4.0. Extend the collector to bounded nested conventional legal/documentation paths and exact Cargo-declared license files confined to the package, deduplicate paths, reject links/traversal, emit package-relative candidate digests and unresolved list even when the collection fails. Missing text remains a hard failure; declarations alone never count as notices; manual legal review still required. New regression fixtures, no lock/runtime/dependency change. New-head CI not yet verified at commit creation; preserve all historical results and no release claim. Single PR #143; 17/25 accepted deliveries.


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

The notice collector considers root-level and bounded nested conventional license, copyright and notice files and exact Cargo-declared license files within each verified package. The optional --coverage output contains candidate relative paths, hashes, byte sizes, public pinned provenance and unresolved package identities; it is not legal approval. For missing conventional files, the committed [candidate manifest](third-party-notice-candidates/manifest.json) binds exact lock identity, published VCS evidence (or explicitly limited legacy source matches), and actual upstream text blob hashes. Keep independent review mandatory. Investigate missing, nested, non-UTF-8, license-expression-only and dual-license cases manually. Review the actual text, attribution, source obligations, native libraries, renderer, Chromium, fonts, artwork, transitive and build-only inputs. Save the reviewed text as `$PRIVATE/rust-notices.txt` with a heading `--- package-version / filename ---` for every registry package. No automatic legal decision is possible. Keep advisory reports and reviewer evidence outside the public archive. Do not copy a worktree containing private inputs into the package.

## Private draft-notice rehearsal (engineering only)

Before the independent license review, the same qualified optimized inputs may be exercised on a disposable private runner with the distinct rehearsal profile. It reads `notices-draft.txt`, stores it as `licenses/rust-notices-draft.txt`, and uses schema `vahedchi-scoped-release-rehearsal-v1`. Never publish the archive; retain only sanitized digest/status. The normal verifier and stage reject it, regardless of hash or signatures.

```sh
python3 tests/scoped-release-reproduction.py --rehearsal --commit "$COMMIT" --binary-sha256 "$BIN_SHA" --typed "$TYPED" --licenses "$PRIVATE"
```

This tests deterministic assembly from the same inputs. The optimized qualification workflow now executes two separate fresh hosted-runner builds and compares their sanitized binary, typed, lock, environment and non-promotable archive digests. Both legs must be from the same run attempt; rerun the full workflow on an interrupted or failed leg. Any difference blocks qualification. Even matching synthetic builds do not constitute a legal decision, independent reviewer approval, reviewed release archive or production readiness. The following reviewed assembly remains separately required.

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

The operator must verify authority, current mandates, key rotation/revocation, trusted clock, evidence, current complete journal and protected append-only storage independently. No reviewer identity or secret is supplied by the repository. The trust file is compact JSON mapping engineering, security, licenses, institution, operator and owner to six distinct Ed25519 SPKI public PEM strings. Keep registry and signed inputs as owner-only regular 0600 files with one link. Use a fresh canonical absolute 0700 journal directory per exact commit, archive and scope. Serialize intake, verification and staging in one controlled operator window. The verifier and promotion command require a separate current trusted checkpoint, binding the exact commit, archive and scope to the count and SHA-256 of all authenticated records. This enforces the previously manual rollback check, including a removed final withdrawal or same-count signed record replacement. Keep the latest checkpoint in independently protected custody outside the journal. Never regenerate it from an untrusted or previously used journal; a checkpoint is not itself a signed reviewer decision. The operator must verify its freshness and authority independently.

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

For a **new, empty** journal only, initialize the protected checkpoint under an exclusive operator-controlled path outside the journal. Store the result in separate trusted custody. For an existing journal, never initialize again; obtain the current independently retained checkpoint, reconciling historical records if migrating from the previous tool.

```sh
umask 077
set -C
node scripts/review-gates.cjs "$COMMIT" "$ARCHIVE_SHA" "$SCOPE_SHA" "$TRUST" "$JOURNAL" --initialize-checkpoint > "$NEW_CHECKPOINT"
```

The checkpoint is compact JSON containing schema, commit, archiveSha256, scopeSha256, entries and sha256. Before each append, independently obtain the latest trusted checkpoint; the following command checks it, authenticates the incoming decision and fsyncs the record and directory. It emits the next receipt to a fresh, exclusive path. Independently preserve the receipt and update the trusted record before any next operation. If intake succeeds but receipt storage is interrupted, stop and reconcile with the separately held signed decision and journal; do not generate a replacement checkpoint blindly.

```sh
node scripts/review-gates.cjs "$COMMIT" "$ARCHIVE_SHA" "$SCOPE_SHA" "$TRUST" "$JOURNAL" \
  --checkpoint "$CHECKPOINT" --append "$SIGNED_INPUT" > "$NEXT_CHECKPOINT"
# After independent custody and freshness reconciliation, CHECKPOINT names the latest receipt.
node scripts/review-gates.cjs "$COMMIT" "$ARCHIVE_SHA" "$SCOPE_SHA" "$TRUST" "$JOURNAL" --checkpoint "$CHECKPOINT"
python3 scripts/scoped_release.py promote "$PRIVATE/release.tar.gz" --commit "$COMMIT" --sha256 "$ARCHIVE_SHA" \
  --scope-sha256 "$SCOPE_SHA" --trust "$TRUST" --decisions "$JOURNAL" \
  --checkpoint "$CHECKPOINT" --destination "$NEW_PRIVATE_STAGE"
```

The verifier requires an unexpired complete set with no superseding denial and exact current journal checkpoint. Missing, stale, wrong-scope, malformed or journal-local checkpoints, partial writes and sequence gaps block intake and promotion until reconciled with independently preserved records. The last command creates only a new private read-only review tree. Directories and the binary are mode 0500 and other files 0400. Ownership and the trusted parent remain security boundaries. Recheck decisions before any further use. An expired or withdrawn review invalidates further reliance on a previously staged artifact. No command changes a current symlink, database, service, network or publication setting. Discard an unused scratch stage under operator control. For stopped-store rollback, see the [host runbook](../deploy/scoped/README.md).
