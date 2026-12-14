# Zero-cost shared deployment feasibility and preflight

Status: candidate architecture and synthetic rehearsal only; no host, DNS, provider, proxy or production account has been provisioned. Reviewed official documentation 2026-12-15. Provider terms/quotas and network availability may change.

## Shortest viable route

Prefer an already available, authorized university/owner-managed machine with a durable disk, existing network access and existing HTTPS origin/private ingress. This preserves the Node 22 + SQLite implementation, requires no runtime dependency or new hosting subscription, and avoids migrating user data. Zero *incremental* cost is conditional on existing resources, power, connectivity, a permitted hostname/certificate and administration. Availability and authorization are not established. Do not buy a domain or enable billing.

| Candidate | Compatibility and risk |
| --- | --- |
| Existing institutional/owner host | Best code reuse; requires authorized durable volume, trusted TLS proxy, private network/access policy, backups and operating-system maintenance. |
| OCI Always Free compute | Compatible VM and persistent block storage within eligibility/quotas; signup verification, regional capacity, idle reclamation and actual network access remain gates. No paid account upgrade or reliance on temporary trial credits. |
| Cloudflare Workers + D1 | Free requests/storage subject to hard quotas. 10 ms CPU/request on Free and 2 MB maximum D1 row/string/BLOB are risks for planner and whole-snapshot storage; requires port, load and correctness review. Not a drop-in host. |
| Render Free / Vercel Functions | No durable local filesystem for this design. Render Free cannot attach a persistent disk; Vercel function scratch is temporary. Do not deploy SQLite there. External durable DB would require an adapter and independent eligibility/terms checks. |
| Existing Apps Script | Retain private synthetic pilot; separate identity and datastore model, not a drop-in route for independent accounts and transactional local snapshots. |

Do not assume personal/free tiers permit institutional use. Do not route around provider eligibility or geographic restrictions. Confirm permitted access from all intended members' actual locations and acceptable data residency, institutional policy, quotas and account ownership. No provider selection until the owner approves. If no existing host qualifies, assess an eligible free VM with a controlled synthetic test before deciding; do not make real data a test fixture.

Official references:
- [OCI Always Free resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) and [FAQ](https://www.oracle.com/cloud/free/faq/)
- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- [Render free services](https://render.com/docs/free)
- [Vercel runtimes filesystem](https://vercel.com/docs/functions/runtimes)
- [Apps Script web apps](https://developers.google.com/apps-script/guides/web) and [quotas](https://developers.google.com/apps-script/guides/services/quotas)
- [Caddy HTTPS proxy reference](https://caddyserver.com/docs/quick-starts/reverse-proxy) (example of TLS termination, not a chosen service)

## Rehearsal boundary

The new `npm run shared:rehearse -- /private/workspace.sqlite /private/accounts.sqlite` command requires both existing databases, a canonical `VAHEDCHIN_HTTPS_ORIGIN` (HTTPS origin only, no path/trailing slash), `VAHEDCHIN_PROXY_SECRET_FILE` pointing to a private regular file containing a generated 64-character lowercase hex secret, and optional `VAHEDCHIN_PORT` (default 8765). Keep both databases and secret file outside the repository and release directory under a restricted service account. Initialize only new synthetic databases via the local guide. Do not publish command output containing credentials. No actual TLS listener is created by the command; it binds only IPv4 loopback.

For a future **approved private synthetic** rehearsal the authorized same-host proxy must terminate TLS with a trusted certificate, accept only the configured origin, restrict access to the authorized network/users, forward the exact configured Host, overwrite (never append or accept from the client) the X-Vahedchin-Proxy header with the private secret, and redact this header and cookies from logs. Block direct upstream access. Do not serve the upstream via an unsecured tunnel or expose the original local mode. Configure rate limits at the gateway and keep the current process login limit. This mode does not infer public origin from forwarded headers. It refuses missing accounts, wrong proxy secret/host/origin and unauthenticated domain calls; issues host-only Secure, HttpOnly and SameSite Strict cookies. These checks are not a substitute for actual TLS verification or security review. CI uses a loopback test client simulating the trusted gateway; it does not prove a real HTTPS connection or remote browser compatibility.

## Release gate (no real records until all required checks and approval)

1. Confirm existing host and authorized data/network ownership or an eligible no-cost provider. Verify terms and no paid fallback.
2. Provide private persistent disk, separate release/data directories, restricted OS service account, trusted HTTPS gateway, network access rules, session and rate-limit review. Test denial without proxy, account, valid origin or active membership. Test login/logout/reset/revocation from real member browsers using fictional accounts.
3. Securely provision the root, establish recovery procedure and separate protected account DB backup. Stop writers and rehearse a coordinated encrypted domain and account restore on isolated files. Never overwrite live files. Confirm restart and safe update with retained records.
4. Verify complete planning and both exports, actual Excel/PDF printing, branding and bounded performance from intended locations, including concurrent synthetic editors.
5. Record exact-head CI, observed host checks, verified backups, rollback compatibility and owner approval. Do not use any actual instructor data or evaluations until institutional authorization and security gates are met. Then deploy one consolidated release; keep advanced features for safe later increments.

No deployed URL, production key, recurring backup, account credential or new cost is created by this change.
