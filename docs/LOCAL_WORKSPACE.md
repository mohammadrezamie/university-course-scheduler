# Local durable synthetic workspace

This zero-hosting-cost integration runs the existing Persian UI against the local Node/SQLite reference, not a deployed or shared service. Use fictional records only. Use pinned Node 26.15.0 LTS candidate or patched Node 22.24.0 compatibility lane, subject to CI and security review; no new runtime packages.

From the repository, create a private directory outside the checkout, then explicitly initialize once:

```sh
mkdir -m 700 ~/vahedchin-local
npm run local:init -- ~/vahedchin-local/workspace.sqlite
npm run local:start -- ~/vahedchin-local/workspace.sqlite
```
Open the printed loopback address in a browser. Stop with Ctrl+C; run only local:start on subsequent launches. Missing or unsupported databases fail closed. No auto-initialization, network binding override or public tunnel. Do not copy real data into the sample. Windows users can create a restricted local directory using their OS and pass its absolute path.

Reads and writes use a global storage revision; if another page/process changes it, reload the browser before continuing. Successful mutations are acknowledged only after the SQLite transaction commits. Rejected domain writes are not saved. Proposal tickets are opaque per-process references, invalidated on writes/restart; regenerate after changes. Existing domain audit labels remain synthetic. The process token and origin check reduce accidental cross-site access; they are not user authentication. Anyone with local machine access may open the UI. Do not expose the port beyond loopback.

The local backup panel does not offer destructive import; the existing encrypted backup helpers can create and validate a separate private backup and restore to a new file using a separately managed key. See [durability guide](DATA_DURABILITY.md). The SQLite file itself is plaintext, and no backup schedule is enabled. Never run two different code/schema versions against the same file without a reviewed migration.

Tests: npm run test:storage and npm run test:browser. Current test source includes durable manual assignment and term creation, stale read/write rejection, denied internal/raw ticket calls, origin/token rejection and browser restart. PR #13 exact-head CI passed (run 49415970371). Independent invited accounts, revocation, actual actor audit, HTTPS hosting, production deployment and protected real records are not implemented by this local pilot.

## Optional local invited-account mode

For fictional account tests, use a separate restricted account database. Initialize only once in a private interactive terminal; do not capture its output in logs or CI:

```sh
npm run local:accounts-init -- ~/vahedchin-local/accounts.sqlite owner
npm run local:start -- ~/vahedchin-local/workspace.sqlite ~/vahedchin-local/accounts.sqlite
```
The root credential is a generated 64-character hexadecimal secret displayed once; copy it privately. It is not a human-selected password and has no default. Root can create, reset, disable or enable member accounts from the Persian account page; share generated secrets privately. Reset/disable revokes previous sessions, restart logs everyone out, and root cannot disable or reset itself through the UI. The 8-hour session uses HttpOnly/SameSite Strict cookies and checks current active status/generation on each request. Cookies intentionally omit Secure only for local HTTP; this mode must never be exposed publicly. Accounts store salted SHA-256 digests of high-entropy generated secrets (not suitable for human passwords), not plaintext. Login limit is process-local. No real account data, no root recovery workflow, no distributed sessions or production audit/backup procedure; use established auth/security review before online deployment. Account DB is separate from domain backup and needs a separately protected recovery process. Do not start without the account file for any real-data system. Unauthenticated local mode remains synthetic only.

## Empty named rehearsal and one-call setup

Instead of the seeded example, explicitly initialize a new file using `npm run local:init-empty -- /private/new-workspace.sqlite "Synthetic first term"`. The named term is empty of fictional courses, instructors, demand, assignments and assessment rows. Provisional synthetic time and quality policies remain; this is NOT real-data mode. Existing files are refused. On first open, the empty-term dashboard guides entry; the local adapter returns the initial view and refresh in one revision-pinned bootstrap RPC. See [manager workflow](MANAGER_WORKFLOW.md). No change to backup schema or existing workspace IDs.
