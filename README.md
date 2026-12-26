<div align="center">
  <img src="assets/branding/vahedchi-icon.svg" width="86" alt="VahedChi">
  <h1>VahedChi — v0.12.0-alpha.4</h1>
  <p>The intelligent assistant for academic department managers.</p>
</div>

[![Synthetic pilot checks](https://github.com/mohammadrezamie/university-course-scheduler/actions/workflows/pilot.yml/badge.svg)](https://github.com/mohammadrezamie/university-course-scheduler/actions/workflows/pilot.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-087D79.svg)](LICENSE)

[Try the demo](#try-the-demo) · [Live V1 delivery dashboard](https://github.com/mohammadrezamie/university-course-scheduler/issues/120) · [Roadmap](TODO.md) · [Documentation](docs/README.md) · [Issues](https://github.com/mohammadrezamie/university-course-scheduler/issues)

## About

Product direction: support academic decisions, not merely generate a timetable. Confirmed teaching commitments, faculty priority, comparable ratings, editable proposals and automatic conflict review are mandatory V1 requirements; see [VC-020](docs/TEACHING_COMMITMENTS.md). These capabilities are under integration and not yet all release-qualified.

VahedChi Version 1 helps academic departments turn course demand, instructor eligibility, availability and optional assessments into a conflict-checked semester plan. This is the independent department-manager Scheduler source for the intended unified VahedChi product. [DarsChin #577](https://github.com/mohammadrezamie/DarsChin/issues/577) records DarsChin as the intended canonical full product with Scheduler as an isolated module. The original repository name and internal identifiers are retained; the [transition contract](docs/VAHEDCHI_V1_TRANSITION.md) requires verified migration, security clearance and parity before replacement.

**Current status: [v0.12.0-alpha.4 evaluation prerelease](https://github.com/mohammadrezamie/university-course-scheduler/releases/tag/v0.12.0-alpha.4), not production-ready.** The prerelease targets `905f6e8a3996878aaff15a0d02a5c98638b94e76` and retains five manifest, inventory and checksum files, not an installer. The linked application and renderer workflow artifacts are no longer listed in the [packaging run](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/50437274263). No verified executable download or stable release is claimed. Live activation at vahedchi.ir remains pending. An older private Apps Script pilot was opened by the owner; the latest code has not been installed or validated with real users or records.

| Capability | Current evidence |
| --- | --- |
| Course/instructor intake, manual scheduling, bounded automatic proposals | Synthetic core and UI |
| Quality assessments and change history | Synthetic core and UI; live security verification pending |
| Terms, optional programs, archive and catalog reuse | Local durable synthetic workspace and offline demo |
| Student HTML/XLSX/SVG and PNG conversion | Implemented; final application/visual QA pending |
| Education-office 15-column print report | Draft HTML and editable 15-column XLSX; local per-class detail persistence implemented, final QA pending |
| Backup/restore | Synthetic demo roundtrip, private pilot export source, local SQLite recovery and authenticated encrypted backup reference |
| Local transactional persistence and schema upgrades | Connected to loopback synthetic UI; production integration pending |
| Independent accounts | Local generated credentials and revocable sessions; production identity/recovery gates open |
| Protected backup of account and domain stores | Coordinated recovery still a release blocker |

**Laravel Rust engineering candidate:** 30 locked integration test groups passed in [PR #65](https://github.com/mohammadrezamie/university-course-scheduler/pull/65), including schema-14 recovery, transactional draft editing/locking, cohort constraints, and bounded selected-course proposal preview, atomic additions, concurrent recovery and populated course-progress traversal. This is test-only research, not a deployed replacement for the Node reference. See the [current handoff](PROJECT_STATE.md) and [release gates](docs/RELEASE_READINESS.md).

## Try the demo

Download the repository and open [web/Landing.html](web/Landing.html), [examples/pilot-demo.html](examples/pilot-demo.html) or the [fictional education report](examples/education-report-demo.html) locally. The demo uses fictional records only; changes are in memory unless explicitly exported and restored. No account is needed for the demo. **Do not enter real information.**

## Local persistent synthetic workspace

Run the existing Persian UI with local SQLite persistence (no hosting, no new package dependencies). An optional local invited-account mode is implemented; use fictional data only. An explicit empty named rehearsal workspace and guided manager setup are available; see [manager workflow](docs/MANAGER_WORKFLOW.md). This is not a production or online shared service. See [setup and limitations](docs/LOCAL_WORKSPACE.md).

## Development

Node.js 26.15.0 LTS is the pinned development candidate (.node-version); patched Node 22.24.0 is the compatibility lane. Both are gated in CI. The portable core has no npm runtime dependencies. See [technology strategy](docs/TECHNOLOGY_STRATEGY.md) and run `npm run perf:baseline` for a fictional local adapter timing sample. Host activation remains separately gated.

```sh
npm test
npm run build:demo
npm run build:apps-script
```

For browser checks, see [CONTRIBUTING.md](CONTRIBUTING.md). The Apps Script build produces local files under `dist/apps-script/`, not an online deployment. Follow the [private synthetic pilot guide](docs/PILOT_V08.md) only for an isolated test installation.

## Repository map

| Path | Purpose |
| --- | --- |
| `src/` | Portable domain logic, export builders, pilot adapters |
| `web/` | Persian RTL landing and workspace source |
| `tests/` | Synthetic regression and browser checks |
| `scripts/` | Reproducible build commands |
| `deployment/` | Generated Code.gs and manifest for the private pilot |
| `examples/` | Fictional fixtures and generated previews |
| `assets/` | Brand assets and licensed typography |
| `docs/` | Technical and product documentation |
| `.agents/skills/` | Repository-specific development guidance |

## Project and contributions

Start with [PROJECT_STATE.md](PROJECT_STATE.md), [REQUIREMENTS.md](REQUIREMENTS.md) and [TODO.md](TODO.md). See the [contribution guide](CONTRIBUTING.md), [agent instructions](AGENTS.md), [changelog](CHANGELOG.md) and [security policy](SECURITY.md).

Real instructor records, evaluations, administrative reference documents, backups, credentials and private deployment identifiers must never be published in this repository or issues.

## License

Code: [MIT](LICENSE). Third-party notices and reference reuse are documented in [docs/REFERENCE_REUSE.md](docs/REFERENCE_REUSE.md). Institutional marks and fonts have separate rights and notices; see [branding](assets/branding/README.md) and [font license](assets/fonts/estedad/OFL.txt).

## Apps Script fallback (synthetic only)

The existing Apps Script adapter remains an optional fallback subject to ordinary authorized access from Iran, identity, quota, durability and recovery checks. The current preferred candidate is an independent shared-host service, pending actual host and domain readiness. The shared UI is self-contained and Persian RTL. See [historical platform evaluation](docs/APPS_SCRIPT_FIRST.md) and [current transition contract](docs/VAHEDCHI_V1_TRANSITION.md). No migration or live deployment has been performed.

## Shared VPS preparation (synthetic only)

[Operator runbook and independent deployment kit](docs/SHARED_HOST_DEPLOYMENT.md). Planned origin `vahedchi.ir`, pending domain delivery and host approval. The kit stages source without activating it; do not expose fictional pilot or enter real records until release gates pass.

Run `npm run deploy:preflight` only on the owner-authorized target as the intended unprivileged operator to inspect conservative first-install readiness; it performs no activation. See the runbook for manual gates and limitations.

## Coordinated private recovery (synthetic rehearsal)

The offline `npm run recovery` tool creates and verifies one authenticated encrypted workspace/account recovery set, restores only into a new directory, and supports exact-ID protected root recovery. See [operator procedure and limits](docs/COORDINATED_RECOVERY.md). Stop the application first; no live restore endpoint, automatic backup schedule or off-host key custody is provisioned. The [successor mapping inventory](docs/SUCCESSOR_MAPPING.md) tracks remaining integration gaps.
