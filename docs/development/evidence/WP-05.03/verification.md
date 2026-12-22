# WP-05.03 — Manual constrained insertion

Date: 22 Dec 2026 (Asia/Jakarta). Baseline main a3f5ed943ad544bab2349a49a3e5507ca02c468b. Owner accepted WP-05.02 and authorized WP-05.03 with tests, commit and push; no paid service/deployment.

## Scope and files
- types.ts and normalize.ts: optional approved independent affinity evidence scoped to permitted venue/region; finite coordinate validation; no changes to PlanInput or real data.
- affinity.ts: same venue, approved area and nearest geographic group candidates, complete-link merge, known distance conflict, no travel inference.
- manual-candidate.ts: every normalized explicit/verified retained lock target, fixed locks > locks > required > priority > window scarcity > stable index/UUID.
- scheduler.ts: bounded stable insertion (day/position), final independent replay; ready/partial/failed, exact accounting, no auto-add, explicit unplaced, strict locks, partial/blocked review, missing directed route diagnostics only. ADR-006.
- tests/unit/itinerary/scheduler.test.ts: 17 additional tests, 35 seeded cases within one test plus 20 candidates/7 days cap. No new dependency, UI, API, schema, migration, workflow or external provider.

## Test evidence
- ENG-01 executes actual solver from the approved Bali fixture. Expected order derived, not input: Tanah Lot day 1 (16:00–18:00, return 18:50), Pura Uluwatu and Tari Kecak day 2 (15:00–16:30, 18:00–19:00, return 19:50), day 3 flexible. All three once; shared venue grouping. Synthetic data only, no real availability/ETA.
- ENG-05 one-day conflicting windows partial, explicit unplaced and replay valid. ENG-09 closed all days explicit CLOSED_WINDOW. ENG-10 missing hours tentative partial. ENG-25 prior archived explicit retained with generic label DESTINATION_UNAVAILABLE. ENG-29 all routes missing all accounted unplaced/flexible with NO_FEASIBLE_ACTIVITIES; not ready.
- Also tested manual no extra destinations, stable ranking, exact lock values including deferred ordinal, 0/mid-cap SEARCH_LIMIT, directed missing return, production fixture rejection, changed graph during independent replay (failed no proposal), seeded determinism and cap, same-venue/area/coordinate complete-link without chaining.
- pnpm api:check: 24 ops, 52 schemas, six examples pass; generated DTO verified. pnpm lint, pnpm typecheck passed. pnpm test:unit 129/129 (17 files, 17 new tests). NEXT_TELEMETRY_DISABLED=1 pnpm build passed.
- bash scripts/run-discovery-smoke.sh development: catalog DTOs, paging, errors, invalid/empty, point resolve auth/CSRF/bootstrap, ambiguity/no-store passed. Production five catalog paths and point resolve fail closed 503 passed.
- Manual CI clean install/browser regression pending; no local browser claim.
- Before dispatch GitHub Free billable $0, $0.31/$12 included compute, 0/0.5 GB storage, Actions budget $0.00/$0.00 spent Usage blocked; settings unchanged.

## Limitations
One bounded greedy insertion strategy, not proof of feasibility or globally optimal; no WP-05.04 improvement/repair or exact-edit semantics, sequence prerequisite retry is strict and may miss a feasible arrangement. Affinity trusted independent evidence only; no real source acquisition. 8,000 upper evaluation ceiling adjustable lower; 64 diagnostic pairs not billable calls/budget permission. Domain-only results, no API generation, UI, cloud DB, acceptance/persistence, recommendation or production routing. No deployment, paid service. Owner review and CI pending.
