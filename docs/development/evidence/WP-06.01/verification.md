# WP-06.01 — Recommendation candidate strategy

Date: 22 Dec 2026 | Asia/Jakarta. Baseline main cf6ec1235ce535d383728f11b0d78787106791e4. Owner accepted WP-05.06 and Phase 05 closure and authorized WP-06.01 implementation, tests, commit and push without paid services or deployment.

- Pure domain recommender with canonical explicit preservation, rights-scoped optional filtering, window/minimum-duration/event feasibility checks, deterministic iterative ranking and reason codes. ENG-02 and ENG-26 including insufficient matches. No travel-time computation or placement; no new public route, DTO, storage write, worker auto path, UI, migration or dependency.
- Draft configured weights 30/25/20/15/10, tie-breaking by feasible-day scarcity then ID; pre-rank cap 200 in ID order before window checks and max 20 total candidates; no unbounded search. Explicit candidates outside pre-rank cap retained. Unknown normal availability marked tentative; unknown fixed event excluded.
- Transient local catalog snapshot rechecks publication/rights; six approved local-review Bali rows have no authorized visit duration, so actual optional pool is empty and shortage is explicit. No inferential duration, hours, confidence, geographic coordinates or live ETA. Synthetic authorized test snapshots only verify ranking behavior.
- 15 new unit cases: eligibility, rights/region/fixture boundary, explicit priorities/locks/redacted blocked candidates, exclusions, known closed/short windows and unknown availability, event lead, neutral interest, exact weights/reasons, stable ordering, dynamic diversity/affinity, contradictory area, scarcity, limits and real local catalog shortage.
- Local checks: OpenAPI 24 operations/52 schemas/six examples, lint, typecheck, 169/169 unit in 23 files (including 68 existing itinerary cases), production build passed. Initial new test syntax typo corrected before final verification. CI pending. No paid services or deployment.

- Development and production HTTP smoke both passed: discovery/point contracts and all three generation endpoints fail closed by default.

## CI verification on 842632ff84451659a400e0613c1815eeda7014e2

- Before dispatch GitHub Free $0 billable, $0.49/$12 included compute and 0/0.5 GB included storage, Account Actions $0.00/$0.00 Usage blocked. Manual workflows only; no billing setting changes or deployment.
- Database #9 succeeded: https://github.com/Alcatraz006/travel-planner/actions/runs/51001150402 (job 157454332563). Verified checkout SHA and PostgreSQL 18.7, DB-01–05/default-deny, independent claim/lease/quota races, catalog rights/expiry/withdrawal/synthetic gate, real HTTP admission/replay/IDOR/CSRF/worker/restart/partial exact client accounting/expiry/fence/cancellation, no revision or ledger write. Expected negative-test seed rejection was observed, all assertions passed.
- Foundation #21: https://github.com/Alcatraz006/travel-planner/actions/runs/51001046256 (job 157453996982).
- Foundation #21 succeeded on verified checkout SHA: frozen install, OpenAPI (24 operations, 52 schemas, six examples), lint, typecheck, 169/169 unit in 23 files, build, both HTTP smoke modes, 21/21 production E2E and 45/45 development E2E (4.8 minutes for development), total 235/235 unit/browser cases with no skips. Existing nonblocking Node 20 actions forced to Node 24 and punycode deprecation warnings. No issues requiring changes after the code commit.
- Status: review; 17/36 approved (47.2%); 18/36 (50%) only after owner acceptance. WP-06.02 Plan for Me integration and review next, not started. No deployment or paid service.
