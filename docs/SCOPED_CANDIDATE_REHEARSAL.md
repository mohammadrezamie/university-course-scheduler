# Scoped executable candidate — synthetic rehearsal only

The package is a qualification artifact, not a production installer. It runs the existing real service and Chromium browser journey against fresh disposable storage on Linux x86-64. It contains no database, account, credential, TLS key, environment file or runtime configuration. No real academic data, public deployment or institution approval is authorized.

## Provenance and verification

Download the archive and checksum only from the reviewed successful GitHub Actions run. Compare its checked-out commit with the approved pull-request head. Both the fast contract and storage jobs check out that exact commit. The latter must pass native HTTP tests, all process journeys, packaging, extraction, manifest verification and a second real browser journey before uploading the executable candidate.

Verify the archive against the published digest **before extracting or executing anything**. The per-file manifest checks corruption and completeness, not publisher identity or a digital signature. Review the trusted source and CI provenance; never execute an untrusted archive merely because its own manifest agrees.

On a clean isolated Linux x86-64 environment with the existing pinned Node 26.15.0, Playwright 1.66.0 and compatible Chromium/system libraries:

```sh
sha256sum -c vahedchi-scoped-candidate.tar.gz.sha256
# Substitute values obtained independently from the reviewed CI and Git commit.
python3 /trusted/checkout/scripts/scoped_candidate_preflight.py vahedchi-scoped-candidate.tar.gz \
  --sha256 "$TRUSTED_ARCHIVE_SHA256" --commit "$TRUSTED_TESTED_COMMIT" --stage "$PWD/rehearsal"
cd rehearsal/vahedchi-scoped-candidate
node scripts/scoped-candidate-artifact.cjs verify .
NODE_PATH=/absolute/path/to/reviewed/node_modules node research/laravel-rust-storage/tests/run-scoped-browser-candidate.cjs
```

The runner uses loopback only, a temporary HTTPS certificate and temporary synthetic storage, initializes synthetic accounts and runs the same authenticated workflow as CI. It removes its temporary storage on completion. It does not expose a persistent public application or import real data. No dependency installation or server changes are performed by the runner. Do not copy secrets into the package directory; unexpected files, symlinks, hashes or modes fail verification.

The technical candidate is a debug build; this is not a production latency, portability, dependency-license, independent security or signed-release qualification. Keep #105, #109, #111, #112, #115–#119 acceptance gates separate. Never count the candidate as officially approved or deployed.

The subsequent package allowlist also includes the existing DarsChin MIT notice alongside the repository and font licenses. This does not constitute a complete transitive-dependency or partner-logo rights review.

## Combined typed candidate (manifest v2)
The successor includes the exact committed npm lock, typed source and build scripts, runtime notices, inventory and the two generated browser assets. The typed build is rebuilt twice from `npm ci --ignore-scripts` and compared by SHA-256; the package verifier checks inner asset hashes, the exact lock, and the typed commit against the outer manifest. The default extracted rehearsal now uses only packaged typed assets; append `--native` to the runner command to exercise the separately retained fallback. Neither mode accepts an external asset override. These are synthetic acceptance artifacts, not installation or release instructions.

## Independent pre-extraction boundary
The Python standard-library checker runs from trusted source, not from inside the downloaded package. It hashes the compressed archive, bounds compressed and expanded bytes, rejects special headers, links, duplicate/unknown paths, unexpected modes and missing members, independently reconciles every manifest digest and the typed commit, and permits only the explicitly synthetic v2 boundary. CI produces a standard USTAR archive and runs this checker before extraction, followed by the existing independent inner typed-asset checks and both browser replays. The checksum is not a signature. A trusted expected SHA-256 and exact commit are still required; no production authorization is inferred.

## Single verified snapshot staging
The trusted checker copies at most 160 MiB of compressed bytes from a regular non-symlink file into a private temporary file, hashes the exact copied bytes against the trusted digest, then parses that same snapshot. `--stage` creates a new exclusive private directory under an existing canonical operator-owned, non-group/world-writable parent. Only exact allowlisted regular files are streamed there; they remain non-executable until all headers, bytes, manifest, modes and typed commit have passed. A failed stage removes only its newly created tree; pre-existing destinations are refused and untouched. CI now runs both extracted replays from this staging path instead of reopening the archive with a different tar extractor. No activation, signature, protection against a malicious same-UID process or production approval is implied.

## VC-018 optimized profile

The separate [release-profile procedure](SCOPED_RELEASE_PROFILE.md) covers independent archive assembly, review intake and private read-only staging. Keep the two allowlists separate. Neither profile authorizes publication.
