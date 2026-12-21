# WP-05.01 — Domain foundation verification

Date: 22 Dec 2026 (Asia/Jakarta). Baseline main 60068d2f93983a96e60c658a0b0be5a91845197a. Owner approved Phase 04 closure and WP-05.01 implementation, testing, commit and push. No paid service or deployment.

## Scope and files
- src/domain/itinerary/{types,reasons,input,normalize,windows,graph}.ts: pure domain, strict canonical and semantic validation, injected rights-scoped catalog, explicit candidates, local calendar, conditional window/fixed-slot handling and directed graph port.
- tests/unit/itinerary/{fixture,input.test,windows.test,graph.test,boundary.test}.ts: approved JSON fixture adapter, 21 additional tests, import and environment boundary guard. Actual approved fixture consumed (three destinations, 30 canonical case definitions, directed times and same venue). These verify foundations only; not all 30 full cases.
- ADR-004 and progress/changelog. No API contract changes, UI changes, dependency/lockfile changes, DB changes or new infrastructure.

## Local verification
- pnpm api:check: 24 operations, 52 schemas and 6 examples passed; generated DTO verified.
- pnpm lint and pnpm typecheck passed.
- pnpm test:unit: 95/95 (15 files), including 21 added tests; no skips.
- NEXT_TELEMETRY_DISABLED=1 pnpm build passed.
- bash scripts/run-discovery-smoke.sh development: five catalog endpoints, DTO/paging, error states, point resolve auth/CSRF/bootstrap and scoped ambiguous response/no-store passed.
- bash scripts/run-discovery-smoke.sh production: five catalog endpoints and point resolve fail closed 503 passed.
- Browser E2E regression and frozen clean install to be verified by manual CI; no local browser result claim.
- GitHub Free account before dispatch: billable Actions $0, compute $0.25/$12 included, storage 0/0.5 GB, Actions $0/$0 spent budget Usage blocked; no settings modified.

## Acceptance and limitations
- API-07/ENG-03/04: invalid input/required-excluded overlap/duplicate IDs/lock target and constraints rejected; unknown visit duration not defaulted.
- ENG-08/11/12/13/14/20/21: local calendar, verified-only windows and exact fixed slots; no invented origin or graph edges; direction, unknown/unreachable, stale, permission and fixture restrictions checked in unit tests. Same venue keeps transfer separate from drive.
- This is a pure foundation, not a scheduler, feasibility proof, real itinerary or route accuracy test. Complete case outputs require remaining engine WPs; related API HTTP behavior, edit authorization, persistence, real availability/routes, budget and integration still deferred. Default pace/buffers local test proposals per spec, no production approval implied. No paid service, real provider or deployment.
- Owner review and CI results pending; WP-05.02 eligible only when accepted.
