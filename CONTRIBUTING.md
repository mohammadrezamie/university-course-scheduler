# Contributing to VahedChi

Read [AGENTS.md](AGENTS.md), [PROJECT_STATE.md](PROJECT_STATE.md) and the [roadmap](TODO.md). Use an existing issue or open a focused one with acceptance criteria. Public technical contributions are English; Persian user-facing labels and accessibility are required.

## Local checks
Use the pinned Node.js 26.15.0 development lane (`.node-version`) or patched Node.js 22.24.0 compatibility lane, matching the CI matrix.
```sh
npm test
npm run build:demo
npm run build:apps-script
npm install --no-save --package-lock=false playwright@1.66.0
npx playwright install chromium
npm run test:browser
```
Linux may require Playwright OS dependencies. CI uses Ubuntu 24.04. Build outputs must match committed examples/deployment code. The commands do not deploy to Google.

## Pull requests
Use clear scope, link issues, preserve stable IDs and existing data, update tests and docs. Explain migration/rollback impact and exact evidence. Never claim a browser or production pass from a syntax check. Use only synthetic fixtures. No screenshots containing real data, private URLs, secrets or assessments. Preserve font/logo notices and reference provenance. Avoid broad dependency or framework changes without an explicit decision.

See [SECURITY.md](SECURITY.md) for private reporting and [data durability](docs/DATA_DURABILITY.md) for migration gates.
