# WP-10.02 — Closed beta protocol (mock only)
23 December 2026 WIB · draft for owner review. WP-10.01 accepted in mock scope; actual staging/beta/production remain NO-GO. No recruitment, contact, consent collection, deployment, live API or charge.

## Objective and design
Validate whether independently starting Build My Trip (choose own places) and Plan for Me (review rule-based recommendations) provides understandable, editable, safe itineraries compared with a user's existing planning approach. PRD §13 hypotheses, not proven market results. Bali only as local-review/fixture pilot; never imply real schedules, availability or navigation. No monetization.

Future prototype session proposal: 5–8 consenting adult independent travelers in Indonesia total, balanced between the two primary modes (e.g. 3 manual + 3 auto). Each primarily uses one mode from a clean guest draft; in a separate optional crossover, alternate order and do not pool repeated sessions into primary metrics. Include novice and experienced planners and mobile/desktop; invite accessibility needs only voluntarily without health details. Future sessions require separately approved participant criteria, recruitment channels, consent/retention, environment and release gates. No real participant, calendar invite, signup, analytics or public link in this WP. Six imaginary scenario IDs correspond to scripted data, not recruited individuals.

## Task script (future moderator / offline rehearsal)
Use Indonesian. Give goal, not a step-by-step solution; record success independently of assistance, reason codes and elapsed time. Do not provide working private accounts, addresses, identity, or route credentials. Use synthetic local test account/OTP and disposable data. View external navigation only as simulated unavailable. Proposed session 25–35 min including introduction, comparison task and feedback, not a booked schedule.

| Task | Scenario | Observable success and safety | IA |
|---|---|---|---|
| T01 | Find Bali, inspect pilot coverage and start a plan independently | Search start, region selection, understands mock provenance | 01–03 |
| T02M | Build My Trip: select Tanah Lot, Pura Uluwatu, Tari Kecak in fixture, inspect detail and selection, prioritize; 3 days/car | Explicit selections retained or reported unplaced, no silent additions/drops | 04–08 |
| T02A | Plan for Me: choose 3 days/car and interests, required fixture place, review candidate reasons | User understands recommended vs required, can reject/edit | 04,08,10,13 |
| T03 | Generate and inspect overview/timeline/schematic map; encounter partial/unavailable data; retry or cancel if needed | Result, unknown times explicit, no fake live routing; cancel preserves draft | 09–12 |
| T04 | Edit day/place, lock or reject conflict; choose Journal/Minimal and export PNG | Revision-consistent preview, no invalid schedule acceptance/privacy leaks | 13–14 |
| T05 | Return to saved draft, simulate OTP, explicitly import/save trip | Local guest vs account distinct; invalid OTP/error safe; no automatic transfer | 15–17 |
| T06 | Preview sharing, create fixture link, inspect read-only recipient, revoke; account delete fixture | Only whitelisted content, expiry/revoke, no private address or token logs | 17–19 |
| T07 | Offline/reload, keyboard-only navigation, missing route and error recovery | Draft restored, offline limits explained; no hidden network actions | 01–19 applicable |

Map to all 17 P0 FRs and 19 IA screens via [WP-09.02 traceability](../WP-09.02/traceability.md), and [WP-09.03 canonical regression](../WP-09.03/canonical-regression.md). This is coverage of the protocol, not claims a human or new browser executed every task. Existing automation verified earlier. Actual physical keyboard/screen reader/non-Chromium audit remains open.

## Measurement dictionary
Unit = one primary scripted session per synthetic ID, attributed to assigned primary mode even if abandoned before region selection. Everyone in fixture starts search; no denominator substitution. No raw itinerary, email, coordinates, tokens, IP, user agent or private addresses. No analytics SDK or new app storage. Test-only harness evaluates strict fixed synthetic JSON; no ingestion endpoint. A real future observation design requires separate approval.

| PRD metric | Computation | Hypothesis |
|---|---|---|
| Activation | sessions with first successful itinerary / sessions starting region search | >=40% |
| TTV | median seconds from region selection to first usable result incl retries; omit absent result (report coverage) | <=300 s |
| Technical success | successful valid generation requests / valid attempts (retry counts as separate attempt; sessions with no attempt do not enter this denominator) | >=95% |
| Integrity | results with no conflicts or silent missing explicit selections / successful results | 100% |
| Save/share | unique successful sessions with save OR share; both count once / successful sessions | >=30% |
| Satisfaction | mean post-task integer score 1–5, report response denominator, no missing imputation | >=4/5 |
| Recommendation acceptance | retained system candidates / scheduled system candidates in saved auto plans; sum counts, manual N/A | establish baseline only |
| Cost | simulated attributed API spend / successful itineraries; zero allowed spend | Rp0 actual under mock |
| Comparison | paired median of baseline elapsed minus TTV on sessions with both, count pairs | exploratory; no causal claim |

Every ratio reports numerator, denominator and null if denominator 0; no passing target on missing data. Pooled ratios recomputed from counts, not averages of modes; all target checks also by mode as a conservative mock review convention. Candidate denominator and cost are not success targets except zero spend block. Scripted success means ready, no partial result counted as success; future pilot must separately report partial (including reason) and agree valid/usable policy before data collection. Current harness is not a live analytics implementation. Record assistance, edits, qualitative usability and errors with the empty form; these are not measured by synthetic summary.

For future human tasks compare with existing method using equivalent route goals and counterbalanced order; record time, assistance, understanding, friction, confidence, return intent. Do not force a user to reveal trip history. Small purposive sample is exploratory, not statistically representative; no confidence or causal/product-market-fit claims from six scripts.

## Proposed rollout gates and stopping rules
1. Current state: mock protocol only. Stage 0 offline calculation/rehearsal permitted. Actual recruitment, data collection and production/staging provisioning barred.
2. Future stage 1 prototype with 5–8 adults, consent and moderation plan individually approved; no public sharing. Stage 2 limited invited closed beta only after separate owner approval of participant cap/invite method, real environment/backup/rights/credentials and safety gates. No fixed cap or calendar assumed here; do not roll out automatically at Stage 1 completion.
3. Before any stage 2 real activity obtain live data/provider permissions, zero-cost plan or separately approved budget, staging separation, physical fixture package exclusion, auth/security/TLS/worker/backup restore/advisory review, manual accessibility and product sign-off (see [WP-10.01 runbook](../WP-10.01/release-runbook.md)).
4. Keep approved mock quota warning >=80% (205/256), block at 256/256; any nonzero simulated cost observation, privacy/access leak, critical defect, rights issue, or schedule integrity failure triggers STOP. No real spend permitted. Review failed metric thresholds or missing samples before progression; no automated promotion even if all thresholds pass.
5. On stop: pause admissions/worker, prevent link access if implicated, preserve only sanitized incident classifications and counts, notify owner, triage impact, verify remediation and approval before restart. Real operations not performed here. Do not store raw sensitive payload for evidence. Existing runbook governs actual rollback; no production mutation or restore.
6. Proposed future reporting: aggregate daily during limited beta, on incident immediately, final per-mode review. Dates and operational retention/disposal subject to approval. WP-10.03 will consider evidence and owner decision; no go/iterate/pause decision made here.

## Artifacts
[Blank consent/feedback instrument](consent-feedback.md), [verification](verification.md), test-only `tests/integration/pilot/mock-cohort.json` and `mock-pilot.ts`. No app, database, web analytics or workflow changes. This is a mock rehearsal, not a substitute for backlog's human task/closed-beta acceptance criteria.
