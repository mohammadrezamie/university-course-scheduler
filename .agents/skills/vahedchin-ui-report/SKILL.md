---
name: vahedchin-ui-report
description: Design and verify responsive Persian RTL Vahedchin workspace, student timetable and education reports.
---

# UX and export gates
Read docs/BRAND_DESIGN.md and docs/EDUCATION_REPORT.md.

- Estedad, logical CSS, Persian labels, visible focus, meaningful loading/error/empty states, optional fields progressively disclosed. Maintain six original footer marks and exact owner-approved Vahedchi identity.
- Use semantic accessible names for controls; do not rely on icons or color alone. Test desktop/mobile, keyboard, long Persian strings and direction of times/IDs. Paginate large tables; measure realistic synthetic workloads before claiming speed.
- Student timetable: Saturday–Friday, continuous time, parallel classes side-by-side, actual group/teacher/time, no confidential assessment or contact data. Preserve stable group numbers across filters.
- Education report: 15 logical columns, explicit equivalent and capacity fields, blank distinct from zero, draft/approved status, repeated headers, print/page QA. Never infer historical examples as official rules.
- Generate real XLSX, safe literal cells, no formula injection. Check download and file integrity, PNG/SVG legibility, print output and no private fields. Use synthetic data for screenshots and CI.

- Apply shared design principles: one clear next action, reusable semantic states, coherent native components, explicit unknown/zero, lightweight self-hosted assets. Use exact candidate screenshots/keyboard and actual downloads at 320/390/768/1440 where applicable; record blocked dark-mode, physical device, contrast and live measurements honestly. VACHI identity is locked; hold unapproved rendering rather than replace it. No heavy framework/3D transplant for v1. See provenance in docs/REFERENCE_REUSE.md.
