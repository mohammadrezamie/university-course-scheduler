# Vahedchin | واحدچین

Former technical project name: University Course Scheduler. Vahedchin is a distinct product from Vahedchi (واحدچی).

An open-source intelligent and collaborative university course scheduling system with instructor evaluation and automated timetable optimization.

**Status: private synthetic pilot; the owner reported that the initial deployed UI opened. The latest source is not deployed or verified for real data.**

## Goals
- Combine course demand, instructor eligibility and availability, configurable academic rules and optional instructor evaluation.
- Support guided manual planning and automatic draft proposals with transparent constraints.
- Display every concurrent section, prevent instructor/resource conflicts, and track remaining demand.
- Promote equitable access to effective teaching without treating missing evaluations as poor performance.
- Support different universities, curricula and terms through configuration.

## Proposed first implementation
Google Sheets + Google Apps Script for collaboration and validation; portable scheduling engine and optional solver integration. The technical design is not final.

## Development
Run `npm test` with Node.js 18+ (no dependencies). See [scheduling core API and limitations](docs/SCHEDULER_CORE.md). See [backend integration and deployment gates](docs/BACKEND.md). The Apps Script backend has not been deployed to Google Sheets.

See [automatic planning and quality](docs/PLANNER.md) for the v0.4 bounded proposal generator, quality aggregation and capacity/cohort constraints.

See [proposal acceptance and curriculum aliases](docs/PROPOSAL_ACCEPTANCE.md) for v0.5 signed batch acceptance, confirmed aliases and prototype migration.

See [v0.6 implementation and usability requirements](docs/MVP_V06.md) and [synthetic HTML timetable example](examples/student-timetable-demo.html).

## Try the synthetic pilot
Download [examples/pilot-demo.html](examples/pilot-demo.html) and open it locally, or run `npm run build:demo`. Fictional in-memory data only; no real records. See [pilot guide](docs/PILOT_V07.md) for functionality, limitations and private deployment prerequisites.

## Private synthetic pilot installation
See [v0.8 installation guide](docs/PILOT_V08.md) and ready-to-copy [Code.gs](deployment/Code.gs), [Index.html](web/Index.html), [manifest](deployment/appsscript.json). Deployment is not automatic and real data is not supported before access verification.

## Vahedchin 0.10 preview
Open [Persian landing source](web/Landing.html) and [standalone synthetic demo](examples/pilot-demo.html) locally after downloading the repository. Demo includes in-memory multi-term/program classification and student-safe Excel/image export. It is not a real account system. See [account and academic requirements](docs/ACCOUNT_AND_ACADEMIC_SCOPE.md) and [read-only reference reuse](docs/REFERENCE_REUSE.md).

## Project documentation
- [Initial usable release (MVP)](docs/MVP.md): latest product priorities, time-slot rules, instructor classification and quality policy.
- [Requirements](REQUIREMENTS.md)
- [Proposed architecture](docs/ARCHITECTURE.md)
- [Roadmap](TODO.md)
- [Project handoff / Persian](PROJECT_STATE.md)
- [Changelog](CHANGELOG.md)

## Data privacy
Use synthetic examples in this public repository. Keep real instructor records, surveys, schedules, private links and credentials in authorized private storage. A separate restricted evaluation store is recommended.

## License
[MIT](LICENSE).
