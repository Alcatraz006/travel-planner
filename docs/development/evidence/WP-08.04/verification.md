# WP-08.04 — Journal & Minimal renderer (mock)
FR-11, FR-12 (PNG only), IA-14. Owner accepted WP-08.03; 27/36 packages approved (75%). Scope: accepted revision local Canvas PNG, licensed/first-party asset manifest; no sharing endpoint or production activation.

## Acceptance and tests
| Criterion | Implementation / verification |
| --- | --- |
| 1080px and dynamic height | Canvas layout measures every line and sizes height, bounded at 12,000px; unit stress and actual Canvas/PNG E2E |
| Long title/7 days/no clipping | Grapheme-aware wrap, original two layouts; synthetic 20 long destinations and seven days; layout bounds, actual canvas screenshot and same-pixel PNG comparison |
| Empty and partial days | Flexible label, partial notice, unplaced names, no raw reasons; unit and E2E |
| Active accepted revision | Projection requires saved trip active revision; rejects draft/history mismatch; export re-fetches owner authorization and refuses stale canvas; E2E replacement and revoked session |
| Privacy and rights | Explicit field projection, default generic title with optional title snapshot warning, no dates/addresses/raw maps/provider data; asset-manifest.json; unit sentinel checks |
| Export | Local browser Canvas toBlob PNG only; verifies signature, pixel width, matching Canvas data and filename, both styles and three viewports; no upload, new API or DB |
| Fail closed production | New route shows unavailable without trip API requests; production E2E |
| Navigation from accepted trip | Existing My Trips UI links to IA-14 only when active revision exists |

Local: focused 7 unit tests, full 219 unit tests (31 files), lint, types and OpenAPI check passed. Production build and local production HTTP route fail-closed passed. GitHub Foundation verification pending at implementation checkpoint. PostgreSQL code unchanged; prior Database #18 evidence remains applicable (no new DB or API contract). Browser executable unavailable locally; GitHub Actions runs on included free quota only.
 
## Limitations
Synthetic Bali only, no external assets or actual schedules. System font appearance varies by OS; within browser preview and PNG are identical. Title opt-in may reveal user-entered information. Copy/download cannot be remotely revoked. Mock-only render from accepted account trip, not guest proposals, not public share (WP-08.05). No paid service, live API, billing activation or deployment.

## Foundation #28 initial regression
- Implementation 0f5048a9f001a2ba2fca1d759745a585b8aa70ef. [Foundation #28](https://github.com/Alcatraz006/travel-planner/actions/runs/51085586021) failed discovery: 75/78 passed, 3 failed on the horizontal page overflow assertion (desktop/tablet/mobile); before that assertion both actual template PNGs matched their canvas bytes and screenshot checks passed. CI unit (219), 30 production E2E, build, types, lint, OpenAPI and HTTP passed.
- Root cause: long unbroken destination text in the expanded accessible HTML summary can increase CSS grid min-content width. Scoped fix: minmax(0,1fr) visual grids, min-width:0, anywhere wrapping for summary/list/sections; Canvas width remains unchanged. Retest includes overflow diagnostic and all remaining stale/revoked download checks, plus account trip regression. No provider or DB change.

## Final verification after correction
- Fix commit cfd7507ca3a97293b24828150c567a99101e43fa. Local lint, typecheck, OpenAPI (24 operations/52 schemas/6 examples), 219 unit tests and production build repeated successfully.
- [Mock visual itinerary UI #1](https://github.com/Alcatraz006/travel-planner/actions/runs/51088622475), SUCCESS: 12/12 on final fix (WP-08.04 six cases + WP-08.02 six regressions); actual browser-driven Canvas screenshot, both styles' PNG signature/1080 width and byte-for-byte equality with canvas PNG, long-title/20-destination/7-day layout without page overflow, draft no-export, active revision update without stale download, revoked access denial all passed in three viewports.
- Combined unique coverage (not a claim that Foundation #28 passed): 219 unit, 30 production E2E, 78 unique discovery/mock E2E (75 previously passed, 3 corrected/retested; 12 focused cases all pass overlap included), 327 total unique unit/browser tests. Final correction scoped to visual page/CSS plus tests/workflow, no change to projection, renderer, DB or API. No full Foundation rerun, to avoid duplicate free-quota consumption.
- GitHub billable $0 before and after; final $1.15/$12 included compute, 0/0.5 GB storage; Actions $0 overage budget and usage blocked verified before both dispatches. No live API, paid service, billing activation or deployment.
- WP-08.04 verified for mock scope; owner review pending. 27/36 approved, 28/36 (77.8%) after acceptance. WP-08.05 fixed revision sharing remains next and has not started.
