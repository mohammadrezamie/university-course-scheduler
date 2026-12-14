# Changelog

## Unreleased
- Initialized public open-source project documentation.
- Specified hybrid manual/automatic planning, instructor eligibility and availability, configurable rules, concurrent sections, and evaluation-based equity.
- Proposed collaborative Google Sheets / Apps Script architecture and private operational data separation.

- Verified Google Drive connectivity and initialized separate workspace folders; no sharing changes or operational data added.

- Created Persian-language prototype workbooks for scheduling and restricted evaluations with synthetic data; verified dashboard counts (13 required, 2 draft assignments, 11 remaining) and two concurrent sample sections.
- Added draft versioned workspace contract and public synthetic fixture. No private file links or real records committed.

- Implemented portable JavaScript scheduling core v0.2.0 with Persian diagnostics, instructor and room conflicts, availability, slot timing, workload, lock checks and demand tracking.
- Passed 24 synthetic regression checks in a JavaScript runtime; added Node test entry point and v0.2 fixture. Node CLI/CI not yet run.

The core is not connected to the spreadsheet or a secure persistence layer. Solver and quality evaluation remain unimplemented.
