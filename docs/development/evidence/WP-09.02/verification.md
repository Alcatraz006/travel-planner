# WP-09.02 — Dual-mode and accessibility QA
Owner approved WP-09.01. Scope mock only, 30/36 accepted (83.3%). No paid service, billing activation, live API, or deployment.
- New browser test matrix at three existing breakpoints, both modes independently from home search to fixture proposal, route, editor, explicit account import, visual PNG and mocked share reader/revocation; keyboard and role/tree checks; separate auth/account error/label/contrast audit.
- [Traceability](traceability.md) maps every P0 and IA screen and records differences between fixture, actual DB and future live behavior.
- Reader CTA fix with unit assertion; no change to API/DB/provider contracts.
- Local Chromium wrapper is present but executable absent; actual browser verification planned using existing manual Foundation workflow within included free quota only. No production or paid environment. Manual AT and actual OS/device testing remain open.
- Local and CI results pending.

## Final automated verification — 23 December 2026 (WIB)

Status: automated mock verification passed; owner checkpoint review pending. Manual assistive technology gate remains open.

| Evidence | Result |
|---|---|
| [Foundation #29](https://github.com/Alcatraz006/travel-planner/actions/runs/51097528747) at 09d2ac4e85a2ee0a509a356fa2aeee326064248b | Frozen install, OpenAPI (24 operations, 52 schemas, 6 examples), lint, typecheck, 226/226 unit (33 files), production build, HTTP review/production fail-closed, 36/36 production E2E passed; 81/90 discovery passed. Overall failed on nine new cases. |
| [Mock dual-mode QA #1](https://github.com/Alcatraz006/travel-planner/actions/runs/51098733626) at 979f731b11f7f1e30be88f074a50bd3dede2c993 | Same nine failures reproduced. |
| [Mock dual-mode QA #2](https://github.com/Alcatraz006/travel-planner/actions/runs/51099459198/job/157790436703) at 468d0e9d5208f946f3dd48909d20415a35b68ef0 | SUCCESS, 9/9 actual Chromium cases across 360/768/1024 viewport widths (55.8 seconds). Local lint and typecheck passed after correction. |

Test-only correction: ISO expiry milliseconds, computed sRGB contrast via canvas, and bounded 15-second wait for asynchronously focused heading. No application changes between the Foundation and successful retest. All 90 discovery scenarios have passing evidence across the two runs (81 + 9); combined unique cases = 226 unit + 36 production E2E + 90 discovery E2E = 352. This is not a single all-green Foundation run. No repeat full run to avoid redundant use of included compute. Existing PWA 7 applicable cases from WP-09.01 and isolated Database #20 baseline not rerun; no new DB/API changes in this WP.

The composed manual and automatic scenarios use independent browser fixture flows, including actual PNG export and HTML from the actual share projection/renderer with simulated recipient/revocation. They do not exercise the actual database end-to-end; database coverage is separately evidenced in prior work. No real map, ETA, navigation, authentication or share service was activated. Automated focus, accessibility-tree, keyboard, responsive reflow and 18 contrast pair checks passed. Physical keyboard, real screen reader and non-Chromium browser checks remain outstanding; not WCAG certification. See traceability for limits.

GitHub Free observation after retest: USD 1.33 of USD 12 included compute, fully covered by included usage discounts, 0 of 0.5 GB storage; previously verified zero-dollar Actions budget with usage blocked. No billing settings changes, paid usage, live provider/API or deployment. Owner may approve the automated mock checkpoint while retaining the manual accessibility and live release gates. 30/36 accepted until owner approval; 31/36 (86.1%) afterwards. WP-09.03 not begun.
