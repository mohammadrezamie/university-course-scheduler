# Runtime-only deployment contract

## Boundary
Build, test, optimize and collect signed review evidence off-host. This public repository uses GitHub Actions; a private-project build laptop is not required. Never clone the repository or install Rust/Cargo, frontend build dependencies, test suites, CI caches or build tools on the production server. The server is not a build runner.

Keep the complete reviewed release archive and licenses/inventory evidence off-host. After the existing review gate and checkpoint verification, use the existing promote command with `--runtime-only`. It stages exactly 28 allowlisted payload files plus a derived runtime receipt, including the native executable, browser assets, compiled typed frontend, runtime report JavaScript, health/gateway scripts and required attribution. Browser JavaScript and renderer JavaScript are executable runtime code, not disposable development source. The receipt binds the tested commit, full reviewed archive digest, platform, dependency versions, per-file size/digest and archive mode. The stage installs private owner-only directory/binary mode 0500 and other file mode 0400.

Transfer only the runtime tree through an authorized operator transport. Retain the receipt digest independently from the transfer. Before any activation, use the two trusted Python verification scripts (distributed separately, not a checkout), for example:

```sh
python3 scoped_release.py verify-runtime /absolute/private/vahedchi-scoped-candidate \
  --commit "$REVIEWED_COMMIT" --sha256 "$REVIEWED_ARCHIVE_SHA" \
  --receipt-sha256 "$TRUSTED_RUNTIME_RECEIPT_SHA"
```

This checks the private transferred tree under exclusive operator control, not a hostile mutable directory. It does not activate or authorize publication. Runtime service-account installation/ownership must be separately reviewed. The reviewed archive and runtime receipt remain synthetic-only and publication-disabled until explicit real-release approval.

## Necessary external runtime
Linux x86-64 compatible system libraries, pinned Node 26.15.0, Playwright 1.66.0 and compatible Chromium are required for PNG rendering; prepare and verify the runtime dependency payload off-host. Do not copy npm caches, development node_modules or browser downloads unrelated to the required renderer. Keep systemd/Nginx configuration, health and recovery tooling separately controlled. Persistent SQLite data, private configuration, credentials and backups live outside immutable releases. Run services under isolated least-privilege users. Review compatible rollback, backup restoration, resource limits and a health-checked atomic release switch before deployment. Never remove shared host files without an inventory and explicit approval.

## Current status
The owner has registered a domain only; CDN, DNS, TLS, host installation and activation are not performed. Portable renderer dependency assembly and a real isolated host rehearsal remain required. No confidential infrastructure information is stored here.
