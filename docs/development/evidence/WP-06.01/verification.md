# WP-06.01 — Recommendation candidate strategy

Date: 22 Dec 2026 | Asia/Jakarta. Baseline main cf6ec1235ce535d383728f11b0d78787106791e4. Owner accepted WP-05.06 and Phase 05 closure and authorized WP-06.01 implementation, tests, commit and push without paid services or deployment.

- Pure domain recommender with canonical explicit preservation, rights-scoped optional filtering, window/minimum-duration/event feasibility checks, deterministic iterative ranking and reason codes. ENG-02 and ENG-26 including insufficient matches. No travel-time computation or placement; no new public route, DTO, storage write, worker auto path, UI, migration or dependency.
- Draft configured weights 30/25/20/15/10, tie-breaking by feasible-day scarcity then ID; pre-rank cap 200 in ID order before window checks and max 20 total candidates; no unbounded search. Explicit candidates outside pre-rank cap retained. Unknown normal availability marked tentative; unknown fixed event excluded.
- Transient local catalog snapshot rechecks publication/rights; six approved local-review Bali rows have no authorized visit duration, so actual optional pool is empty and shortage is explicit. No inferential duration, hours, confidence, geographic coordinates or live ETA. Synthetic authorized test snapshots only verify ranking behavior.
- 15 new unit cases: eligibility, rights/region/fixture boundary, explicit priorities/locks/redacted blocked candidates, exclusions, known closed/short windows and unknown availability, event lead, neutral interest, exact weights/reasons, stable ordering, dynamic diversity/affinity, contradictory area, scarcity, limits and real local catalog shortage.
- Local checks: OpenAPI 24 operations/52 schemas/six examples, lint, typecheck, 169/169 unit in 23 files (including 68 existing itinerary cases), production build passed. Initial new test syntax typo corrected before final verification. CI pending. No paid services or deployment.

- Development and production HTTP smoke both passed: discovery/point contracts and all three generation endpoints fail closed by default.
