---
name: vahedchin-quality
description: Develop and verify coherent Vahedchin Persian UX, academic scope, privacy, exports and release batches.
---

# Vahedchin development and quality

Read PROJECT_STATE.md, REQUIREMENTS.md, TODO.md and actual current source before modifying anything. See docs/REFERENCE_REUSE.md for read-only provenance.

- Keep Persian RTL labels, logical CSS direction and stable hidden IDs; technical code, numbers and embedded English need appropriate direction. Keep optional academic details progressively disclosed.
- Preserve one clear primary action, loading/error/empty states, keyboard focus, readable mobile layouts, six footer marks, and distinct Vahedchin identity.
- All authorized operational members have equal access; root alone administers accounts. Verify server-side authorization and revocation, never store plaintext passwords or secrets in a sheet or repository. Keep real records out of public code. Logs identify authenticated actors, with no passwords or tokens.
- Validate the full term against shared instructors/resources. Academic program filters are for presentation, never a way around conflicts. Do not copy previous term allocations/evaluations implicitly. Keep historical terms readable and protected.
- Export student-safe data only; preserve group identity, continuous time and parallel sections. Reject spreadsheet formula injection; test actual XLSX structure and image readability, including dense schedules.
- Use synthetic fixtures, targeted regression and actual browser checks (desktop/mobile, keyboard, RTL); distinguish source, build, installed smoke, deployment and real multi-user evidence. Do not call a missing or blocked test successful.
- Consolidate meaningful changes before asking the owner to reinstall. No live access or deployment changes without explicit approval and verification. Record source changes, tests and blockers in the project handoff and changelog.
