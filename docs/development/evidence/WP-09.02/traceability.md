# WP-09.02 — Traceability and accessibility audit (mock)
Owner accepted WP-09.01; 30/36 WPs approved. Review for mock only; no production release sign-off. All 17 P0 FRs and all 19 IA screens below mapped to executable evidence. Prior cases remain in the full discovery suite; new `dual-flow.spec.ts` composes UI flows with real catalogue + IndexedDB, intercepted synthetic generation/account/share contracts using actual solver and render helpers, real Canvas downloads, and independent manual/auto context. It is not a database or live-provider E2E. Actual SQL/API semantics belong to earlier Database #20 and WP-09.03.

## Requirements coverage
| PRD | Mapped cases | Mock scope and outstanding live limitation |
|---|---|---|
| FR-01 | discovery, dual-flow IA-01–03 | Review catalog only; search empty/retry. |
| FR-02 | discovery, selection, dual-flow IA-05 | Source/photo placeholders; publication blocked. |
| FR-03 | discovery, dual-flow IA-06 | No fabricated verified hours. |
| FR-04 | selection, draft, dual-flow IA-05–07 | Local IndexedDB, selected explicit IDs. |
| FR-05 | setup, dual-flow IA-08 | Validated saved prefs; demo independent of real input. |
| FR-06 | generation, dual-flow manual/auto | Actual fixture solver, mocked admission/poll, explicit candidates accounted; arbitrary draft generation disabled. |
| FR-07 | generation route preview, dual-flow IA-12 | Fixture graph only, never claim actual ETA. |
| FR-08 | generation, dual-flow IA-10–12 | Shared timeline/order and schematic, not geographic map. |
| FR-09 | generation WP-08.01, dual-flow IA-13 | Exact edit/lock/conflict/cancel; demo acceptance session-only. |
| FR-10 | generation WP-07.05, dual-flow IA-12 | Negative fixture navigation check; live handoff blocked, cannot sign positive Google Maps behavior. |
| FR-11 | visual, dual-flow IA-14 | Actual Journal/Minimal Canvas from accepted snapshot, long text. |
| FR-12 | visual, share, dual-flow IA-14/18/19 | PNG bytes, explicit share fixed rev & revoke; recipient test uses actual HTML renderer with intercepted response, no live reader. |
| FR-13 | draft, trips, account-erase, generation import, dual-flow IA-15–17, PWA #2 | Local and mock account separate, explicit deletion. Production session/storage unverified. |
| FR-14 | generation partial/failure/auto/editor, dual-flow IA-10–13 | Flexible days, warnings, conflict. |
| FR-19 | draft/selection/setup/generation, dual-flow both | Independent selection paths without method switch. |
| FR-20 | generation auto interest/required/exclusion/no-match, dual-flow auto | Fixture-only recommendations and reasons; independent from private draft inputs. |
| FR-21 | PWA #2, full QA breakpoint matrix | Local installability/cache/recovery verified WP-09.01. No production registration or OS installation. |

## Screen coverage
| Screen | Current mock presentation | Coverage |
|---|---|---|
| IA-01 | Home | dual-flow / search / skip keyboard |
| IA-02 | Explore | dual-flow / discovery states |
| IA-03 | Region | dual-flow / discovery list |
| IA-04 | Method | dual-flow keyboard radio, draft persistence |
| IA-05 | Places | dual-flow / selection filter & toggle |
| IA-06 | Place detail | dual-flow / discovery |
| IA-07 | Selection | dual-flow / selection priority/remove |
| IA-08 | Setup | dual-flow / setup validation |
| IA-09 | Generating | dual-flow / generation status/error/expiry/cancel |
| IA-10 | Overview inside generating route | dual-flow / generation, focus |
| IA-11 | Timeline tab | dual-flow / generation |
| IA-12 | Route tab | dual-flow / generation, fixture-only navigation denial |
| IA-13 | Editor panel | dual-flow / WP-08.01 exact edit, conflicts, cancellation |
| IA-14 | Visual | dual-flow / visual: actual PNG & text alternative |
| IA-15 | Trips | dual-flow / draft/trips account import, revision, deletion |
| IA-16 | Auth simulation and fixture inline OTP | dual-flow auth/account audit / existing auth tests |
| IA-17 | Account | dual-flow auth/account audit / account-erase |
| IA-18 | Script-free recipient | dual-flow renderer & unavailable after simulated revoke; production denial tests; actual DB #20 separate |
| IA-19 | Inline share panel (not modal) | dual-flow / share consent, revoke |

## Accessibility method and known limits
- 360x800 mobile, 768x900 tablet, 1024x800 desktop Chromium. Test browser DOM layout, one main and one level-one heading per sampled screen, Indonesian language, no document horizontal overflow, named native controls, actual Playwright accessibility snapshots; use role selectors, keyboard Enter/Space, Tab/skip link focus, proposal heading focus, auth error association and reduced-motion mode. Tests use PNG screenshots on disposable runner; no private data/artifact upload.
- Check 18 foreground/background design-token combinations at >=4.5:1. This is a token-pair audit, not a pixel-level contrast scan of every gradient, disabled control, image or poster. Actual ratios: 4.92–13.95 (rounded). Existing 44px control token, recipient CTA 44px with focus style. No blanket WCAG 2.2 AA certification.
- Manual physical-device keyboard/assistive technology (NVDA, VoiceOver, TalkBack) and non-Chromium browser checks not available in workspace; Chromium binary missing despite wrapper. Browser automation and accessibility snapshot are not a substitute for manual screen reader/usability inspection. Keep manual audit gate open; owner may approve mock QA checkpoint with limitation or arrange assistive technology verification before full QA sign-off.
- FR-06/10/20 real generation/data/navigation remain intentionally blocked per prior Phases 07–08. No live traffic or billing activation.
- Reader lacked IA-18 self-trip CTA; added same-origin accessible link to /explore without JS or token propagation. Existing no-store/CSP/referrer headers unchanged.

## Evidence outcome — 23 December 2026 (WIB)
The nine newly added scenarios passed across all three viewport widths in [Mock dual-mode QA #2](https://github.com/Alcatraz006/travel-planner/actions/runs/51099459198) after correcting only the harness. Foundation #29 established the remaining 81 discovery and 36 production E2E cases. This is aggregated mock evidence, not a single green run, live-service coverage or manual assistive technology certification. Manual accessibility gate is still open; detailed results and limits are in [verification](verification.md).
