# Vahedchi V1 motion and interaction design

Owner requirement 2026-12-15: beautiful animations are mandatory in the initial premium Persian RTL experience. This is a proposed interaction specification, not a rendered or implemented feature. See [premium journeys](PREMIUM_UI_JOURNEYS.md), [brand](BRAND_DESIGN.md), [scope](WORKSPACE_ISOLATION.md), [release gates](RELEASE_READINESS.md), #6 and #5. Preserve approved assets, Estedad, accessible palette, and working reference. No new dependency or paid service is implied.

## Motion tokens (proposed defaults)

| Intent | Duration | Treatment |
| --- | --- | --- |
| Button press, focus-adjacent visual response | 100–140 ms | Short transform or opacity; keyboard focus immediate |
| Hover and selected tab indicator | 140–180 ms | Small surface/indicator transition; no layout shift |
| Panel/dialog entrance and exit | 180–240 ms | Soft opacity and at most 8px translation; no delayed interaction |
| Landing illustration and section reveal | 280–400 ms | One-time restrained motion on decorative elements, never conceal initial main content |
| Capacity/progress indicator | 180–260 ms | Transform scale from logical start (RTL right), authoritative number and accessible text update immediately |

Prefer ease-out enter and ease-in exit, use CSS/WAAPI only when justified; transform/opacity for composited effects. Do not animate width, height, position, massive table rows or expensive shadows on every frame. No infinite decorative loops, large parallax, bouncing controls, flashing, autoplay or fake loading delay. Keep meaningful data stable and legible. Never alter approved mark artwork; animate adjacent container or decorative accent if appropriate. No mandatory animation library; evaluate any proposed dependency against size, license, maintainability and measured responsiveness.

## Journeys

- Landing: subtle reveal of the timetable illustration and supporting elements, responsive button feedback, restrained accent; first meaningful content and sign-in accessible immediately.
- Navigation: crisp tab indicator and brief new-panel entrance. Avoid animating every rerender, filtering or keystroke. Rapid clicks cancel old motion, restore correct focus, and never leave stale interactive panels.
- Workspace/file switch: immediately remove old private content on scope change, show honest authorized loading state, then reveal new content. No crossfade of another workspace's records, no screenshot/cache of protected data. Revocation/denial is immediate, no animation delays security.
- Dashboard: animate capacity/progress only on actual authoritative changes. Unknown demand has explicit unknown state, no invented percentage. Numbers and aria-valuetext reflect current values; don't simulate data or count up misleadingly.
- Shared offering editor: subtle selection/expand and confirmation, clear field error and capacity limit text. Dialog semantics, focus trap/return, Escape and keyboard alternative; no motion-only signal.
- Timetable: selected/locked class highlight and optional drag preview with keyboard equivalent. Preserve true temporal geometry, side-by-side overlap and all actual groups. Never move a saved class before authoritative acknowledgment; pending changes explicitly marked, failed changes restore correct state. No animation on generated PNG/XLSX/print.
- Save/proposal/export: explicit pending state only while actual operation is pending; determinate progress only where known. Success checkmark/brief feedback only after durable acknowledgment, download only when generated. Failure/stale remain visible and actionable, no forced wait or fake progress, no confetti on administrative actions.
- History: immediate accessible text, optional short visual highlight for newly committed event, no animated removal of immutable history.

## Accessibility and performance gates

Honor prefers-reduced-motion on every surface, including landing/login/root/admin and dialogs: remove nonessential translations, scaling, reveals and decorative progress motion; instant equivalent state, same content/action/focus. Preserve visible focus, meaningful labels, no color-only or motion-only status. Do not suppress semantic status or keyboard input. If any animation is essential, provide a static accessible equivalent. Avoid content flashing and prolonged moving elements. Test normal and reduced-motion explicitly and when preference changes at runtime. Print/export static.

Verify actual rendered normal/reduced-motion screens, at 320/390/768/1440 CSS pixels, keyboard focus, rapid navigation, permission loss and stale responses, success/failure/export, dense tables and timetable. Assert finite named animations only, computed duration zero/none in reduced motion, no hidden/focus-blocking content, no document overflow or unexpected layout shift. Measure actual LCP/INP/CLS and long tasks on representative device; existing <=2.5s, <=200ms, <=0.1 targets remain. No performance guarantee from CSS or a screenshot. Record short synthetic video or frame captures for owner visual review, no real data or credentials. Verify no animation dependency or external requests without review.

## Implementation boundary

Implement first as isolated synthetic visual interaction candidates after complete documentation preflight and source review, then integrate real scoped typed APIs and test. Preserve existing reference behavior and generated artifact consistency. No production authorization. Full preflight retrieval attempt at the current checkpoint hit the connector call limit; inventory and relevant UI source were inspected, but complete documentation review is not claimed. No new UI code in this documentation increment.

## Native candidate implementation checkpoint
Candidate native visual increment: exact approved Vahedchi SVG in the shared footer beside the six unchanged partner marks on landing/workspace and inherited local account pages; one-time 360ms landing illustration reveal, 120ms button press feedback, 200ms interruptible workspace navigation animation (new panel only). Cancel on rerender, preference change and print; no old-panel crossfade, no animation on repeat-tab/filter, no new dependencies or domain/API changes. Offline demo regenerated deterministically from the exact source template and unchanged runtime. Brand and Chromium regression source added; exact-head CI pending. No claim of visual sign-off, full new UI, scoped authorization or measured Web Vitals.
Documentation preflight: immutable base `1917c77ce0c3ccbad56f8e75ecf236b1a9eda676`; repository documentation inventory (78 Markdown/contract/evidence files) retrieved in small batches and reviewed by topic, with current motion/brand/acceptance rules and relevant skills read in full. Historical material and fixture contents were reviewed through targeted excerpts/structure, not a claimed human-equivalent line-by-line audit. Exact affected HTML, account page, browser/brand tests, and generated-template relationship inspected. Current VC-009/010/011 and motion requirements supersede historical postponement of UI polish. This isolated reference-only change does not modify authoritative storage, routing or access decisions. Remaining security/scope/visual gates stay open.

## Verified first native motion increment
[PR #72](https://github.com/mohammadrezamie/university-course-scheduler/pull/72) exact head `4a11802e2a3dd0d79866c7d08e1288f6dcab8bd0`, merge `deffdb4b36717d9fb9f12afd67576a5e074c329f`: [Node 22/26 and Chromium](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804203), [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804031), [education contract](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804018), [migration inventory](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804019) passed. Browser verified finite landing/panel motion, rapid navigation, reduced-motion, focus/reflow, seven footer marks, and generated 20 synthetic screenshots across four widths/five panels. Owner visual inspection, physical devices, scoped UI and measured Web Vitals remain open.

## Latest owner sequencing — VC-012
VC-012 (owner, 2026-12-15): backend and infrastructure first. Finish and qualify all required functional workflows, secure scope/identity, consolidated offerings, scheduling correctness, transactional storage, recovery, migration and the two actual output generators before discretionary frontend redesign, aesthetic polish or additional animation. Preserve working UI, existing branding, accessibility and regression tests; make only minimal functional UI changes needed for end-to-end verification or safety. Premium visual quality and motion remain mandatory before V1 release, but follow backend functional acceptance. No premature release, deployment or relaxed security gates.
