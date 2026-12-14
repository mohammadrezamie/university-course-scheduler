# Local durable synthetic workspace

This zero-hosting-cost integration runs the existing Persian UI against the local Node/SQLite reference, not a deployed or shared service. Use fictional records only. Node 22.13+ is required; no new runtime packages.

From the repository, create a private directory outside the checkout, then explicitly initialize once:

```sh
mkdir -m 700 ~/vahedchin-local
npm run local:init -- ~/vahedchin-local/workspace.sqlite
npm run local:start -- ~/vahedchin-local/workspace.sqlite
```
Open the printed loopback address in a browser. Stop with Ctrl+C; run only local:start on subsequent launches. Missing or unsupported databases fail closed. No auto-initialization, network binding override or public tunnel. Do not copy real data into the sample. Windows users can create a restricted local directory using their OS and pass its absolute path.

Reads and writes use a global storage revision; if another page/process changes it, reload the browser before continuing. Successful mutations are acknowledged only after the SQLite transaction commits. Rejected domain writes are not saved. Proposal tickets are opaque per-process references, invalidated on writes/restart; regenerate after changes. Existing domain audit labels remain synthetic. The process token and origin check reduce accidental cross-site access; they are not user authentication. Anyone with local machine access may open the UI. Do not expose the port beyond loopback.

The local backup panel does not offer destructive import; the existing encrypted backup helpers can create and validate a separate private backup and restore to a new file using a separately managed key. See [durability guide](DATA_DURABILITY.md). The SQLite file itself is plaintext, and no backup schedule is enabled. Never run two different code/schema versions against the same file without a reviewed migration.

Tests: npm run test:storage and npm run test:browser. Current test source includes durable manual assignment and term creation, stale read/write rejection, denied internal/raw ticket calls, origin/token rejection and browser restart. Exact-head results pending. Independent invited accounts, revocation, actual actor audit, HTTPS hosting, production deployment and protected real records are not implemented by this local pilot.
