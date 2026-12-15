# Vahedchi Version 1 visual direction

Owner decision 2026-12-15: this is the initial release of Vahedchi (واحدچی / VAHEDCHI); the DarsChin repository develops the full successor. The old independent Vahedchin mark and identity remain in Git history, not the current presentation.

## Locked shared identity

- Exact approved calendar mark: [vahedchi-icon.svg](../assets/branding/vahedchi-icon.svg), copied byte-for-byte from [DarsChin's active rebrand candidate](https://github.com/mohammadrezamie/DarsChin/blob/6f0154d812e3b6154b366e5783fb25a9f186dd7e/public/vahedchi-icon.svg), blob `c6bea903427301feb456522339b3c73b4d87c014`. See [owner-approved identity](https://github.com/mohammadrezamie/DarsChin/blob/6f0154d812e3b6154b366e5783fb25a9f186dd7e/docs/design/APPROVED_IDENTITY.md); do not use the legacy main app icon, alter the mark or create a substitute.
- Owner-approved palette family: navy #0F1F5C, turquoise #00B3A6, aqua #A7E9E1 and orange #FF8A00. Product light canvas #F3F8FA and accessible action accent #006963 from [theme-palette-values.mjs](https://github.com/mohammadrezamie/DarsChin/blob/6f0154d812e3b6154b366e5783fb25a9f186dd7e/src/brand/theme-palette-values.mjs). Preserve semantic distinction and contrast; no orange/teal-only status.
- Selectable Persian wordmark and VAHEDCHI Latin lockup with turquoise underline; same name across landing, workspace, login and export labels. Keep official print output restrained and legible in grayscale. Preserve all six supplied footer logos and their rights separately.
- VACHI / واچی, the approved fox companion, remains the shared character. The active source documents that its current render still needs visual acceptance. No substitute, unapproved 3D renderer, research imagery, extra runtime dependencies or new generated mascot in v1. Prefer light static identity until a publishable shared asset is approved.
- Self-hosted Estedad variable WOFF2 with existing OFL notice; no new font binary or external CDN. Preserve readable RTL, mixed-script numbers/times, focus, reduced motion and responsive layouts.

## Shared premium component principles

Adapt the referenced art direction, component contracts, data presentation, performance review and visual QA principles to the existing native HTML/CSS/JS application. No wholesale React/3D rewrite or imported runtime services. One clear next action per workflow, consistent semantic tokens, explicit empty/loading/unknown/zero, readable seven-day timetable and formal 15-column output. Test actual rendered desktop/mobile states, keyboard, contrast and long titles, report print and actual file download before approval. Brand regression and exact-head CI are not owner visual approval.

See [transition contract](VAHEDCHI_V1_TRANSITION.md) and [provenance](REFERENCE_REUSE.md).
The authenticated workspace, static landing, login and root-account administration all retain the same six supplied footer marks. Local server extracts the canonical trusted static workspace footer rather than maintaining a second set of images; startup fails if the six-mark invariant is missing. Test actual rendered login/admin and narrow workspace layouts. No new brand assets or external network requests.

Release UX increment: keyboard skip to workspace, restore active nav focus after render, focusable labeled scroll regions and scoped column headers, single-column narrow form layout. Chromium synthetic screenshots for five key panels at 320/390/768/1440, keyboard and document reflow assertions, six marks, no private data. CI pending. Actual screenshot review, physical devices, assistive tech, contrast and full accessibility acceptance remain. Existing logo, font, palette, footer and export format unchanged; no new dependency. CI artifact is fictional and must not contain credentials or live user data.

## VC-011 mandatory header/footer placement
Exact approved Vahedchi mark and wordmark in header AND footer on landing, login, root admin and authenticated workspace/file screens. Footer contains all six original marks in addition to Vahedchi (seven total). Existing assets verified present; do not alter artwork or replace with text-only approximations. Premium responsive RTL, preserve proportions/contrast/alt text, actual desktop/mobile rendered acceptance. See [acceptance](EXPORT_AND_BRAND_ACCEPTANCE.md).

## Premium UI implementation contract
See [premium UI journeys](PREMIUM_UI_JOURNEYS.md). The owner explicitly prioritizes first-release visual quality; an unreviewed utilitarian screen or placeholder branding is not acceptable. Implement staged, typed and scoped journeys, actual visual/keyboard/phone acceptance and both real downloadable outputs before V1. No new UI implementation claimed here.

Native candidate adds the exact unmodified approved SVG to the common footer and renders it at 44px beside the existing wordmark. All six original partner images retained; local sign-in and root admin inherit the common footer and sizing. Existing header retained. Brand regression and browser source added; actual visual and exact CI acceptance pending.

[PR #72](https://github.com/mohammadrezamie/university-course-scheduler/pull/72) exact head `4a11802e2a3dd0d79866c7d08e1288f6dcab8bd0`, merge `deffdb4b36717d9fb9f12afd67576a5e074c329f`: [Node 22/26 and Chromium](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804203), [docs](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804031), [education contract](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804018), [migration inventory](https://github.com/mohammadrezamie/university-course-scheduler/actions/runs/49544804019) passed. Browser verified finite landing/panel motion, rapid navigation, reduced-motion, focus/reflow, seven footer marks, and generated 20 synthetic screenshots across four widths/five panels. Owner visual inspection, physical devices, scoped UI and measured Web Vitals remain open.
