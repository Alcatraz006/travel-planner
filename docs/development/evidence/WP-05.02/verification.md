# WP-05.02 — Ordered day simulation and final validator

Date: 22 Dec 2026 (Asia/Jakarta). Baseline main 16fbf8b562956a9ea0f3355b7cc31a8bfe122b79. Owner accepted WP-05.01; authorized WP-05.02 implementation, test, commit and push; no paid services or deployment.

## Scope
- src/domain/itinerary/schedule.ts: real pure TypeScript execution of one explicitly ordered day, local windows, exact lock checks, directed actual-departure costs, road buffer, same-venue transfer, stationary meal and wait, fixed event check-in, return, flexible/blocked/tentative status and explicit unplaced.
- src/domain/itinerary/validator.ts: independent replay (no invocation of search), full positional days/date/timezone, segment bounds/overlap/route continuity, window/check-in/meal/locks and graph replay including changed/missing costs, exactly-once candidate accounting.
- reasons.ts: canonical unplaced reason subset; warning-only codes remain on day/context, mapped to safe unplaced categories.
- tests/unit/itinerary/schedule.test.ts: 17 new tests, 120 fixed-seed property iterations within one test, 20 candidates/7 days, tampered replay, event/date/meal/return/lock/unknown/production cases, alternative windows and departure-scoped compaction. No change to fixture or baseline specs, dependencies, wire DTO, API, database, UI, provider or workflow.
- ADR-005 documents implementation decisions, bound and residual scope.

## Reference fixture execution
Approved Bali fixture JSON (not real routing or actual event schedules): manually supplied order Tanah Lot on day 1; Pura Uluwatu then Tari Kecak on day 2; day 3 flexible. Executed simulator exactly matches visit start/end 960–1080 (16:00–18:00), 900–990 (15:00–16:30), 1080–1140 (18:00–19:00); return minute 1130 (18:50), 1190 (19:50), null. Road 160 min, road buffer 40 min, same-venue transfer 5 min, visit 270 min, meal 90 min, event check-in 15 min, all verified against approved fixture. Stationary meal selected by earliest feasible intersection (can be 11:30 rather than example 12:00). No generated restaurant, no real-time claims.

## Local verification
- pnpm api:check passed: 24 operations, 52 schemas, 6 examples, deterministic DTO.
- pnpm lint, pnpm typecheck passed.
- pnpm test:unit: 112/112 (16 files), 17 new; no skips. 120 fixed-seed deterministic property iterations independently validated.
- NEXT_TELEMETRY_DISABLED=1 pnpm build passed.
- bash scripts/run-discovery-smoke.sh development: five catalog endpoints, DTO/paging, invalid/empty/error states, point resolve auth/CSRF/bootstrap, ambiguity/no-store passed.
- bash scripts/run-discovery-smoke.sh production: five catalog paths plus point resolve fail closed 503 passed.
- Manual GitHub CI clean frozen install/browser regression verified; no local browser claim.
- Before dispatch: GitHub Free billable $0, $0.28/$12 included compute, 0/0.5 GB storage, account Actions $0.00/$0.00 spent Usage blocked. No settings changed.

## Acceptance and limitations
DB-07: domain validator rejects noncontiguous day indices, overlapping, missing/zero/changed travel, forgery, invalid locks and unaccounted candidates. DB-19: date null preserved; destination Asia/Makassar and dated closure override; no implicit client timezone. ENG-15: lunch/check-in conflicts cannot overlap; failed order explicitly unplaced, no shift of fixed slot; next gap/alternate window may be probed. Also foundation portions of ENG-05–14/17/20/21/23/24/27/29/30 verified, not all complete end-to-end scenarios. No DB integration touched, no real availability/routing, no API generation/worker/acceptance, no cross-day solver or proof of infeasibility. Unknown attraction with absent rows tentative; ambiguous rows fail closed. Date-specific event confirmation requires verified dated slot; conditional recurring evidence not actual occurrence. Bounded search and limited slack probe (not global optimization). Future scheduler must account exactly once, respect partial acknowledgements and revalidate graph. Owner review pending. Next WP-05.03.

## Final CI verification

- Foundation verification #14, https://github.com/Alcatraz006/travel-planner/actions/runs/50929617485, job 157218373852 success. Exact checkout log SHA a5b173d8d3d05411d78f19ab2293108381ab4e5f. All 18 workflow steps succeeded: frozen install, OpenAPI/lint/typecheck, 16 files/112 unit tests, build, both HTTP checks, 18 production E2E, 33 development E2E. All 163 unit/browser cases passed; no skipped cases. Existing Node 20 deprecation warning for checkout/setup-node v4 forced to runtime Node 24; no workflow change. Verified included quota and account $0 budget before dispatch; no paid services, provider calls, deployment or billing changes.
- WP-05.02 remains review pending. 12/36 WPs done (33.3%); 13/36 (36.1%) upon owner approval, next WP-05.03.
