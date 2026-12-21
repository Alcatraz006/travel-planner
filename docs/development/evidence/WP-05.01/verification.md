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
- Browser E2E regression and frozen clean install verified in manual CI; no local browser result claim.
- GitHub Free account before dispatch: billable Actions $0, compute $0.25/$12 included, storage 0/0.5 GB, Actions $0/$0 spent budget Usage blocked; no settings modified.

## Acceptance and limitations
- API-07/ENG-03/04: invalid input/required-excluded overlap/duplicate IDs/lock target and constraints rejected; unknown visit duration not defaulted.
- ENG-08/11/12/13/14/20/21: local calendar, verified-only windows and exact fixed slots; no invented origin or graph edges; direction, unknown/unreachable, stale, permission and fixture restrictions checked in unit tests. Same venue keeps transfer separate from drive.
- This is a pure foundation, not a scheduler, feasibility proof, real itinerary or route accuracy test. Complete case outputs require remaining engine WPs; related API HTTP behavior, edit authorization, persistence, real availability/routes, budget and integration still deferred. Default pace/buffers local test proposals per spec, no production approval implied. No paid service, real provider or deployment.
- Owner review pending; WP-05.02 eligible only when accepted.

## Final CI verification

- Manual Foundation verification #13, https://github.com/Alcatraz006/travel-planner/actions/runs/50927509058, job 157211244048 completed success. Checkout log exact SHA aaeb749c2ab6c4ea715316e64eae7feb12718262. All 18 workflow steps successful: frozen install, OpenAPI/lint/typecheck, 15 files and 95/95 unit tests, build, both HTTP contracts, 18/18 production E2E, 33/33 development E2E (mobile/tablet/desktop). All 146 unit/browser tests passed; no skipped cases.
- Existing GitHub warning: checkout/setup-node v4 target deprecated Node 20; executed with Node 24. No workflow change or deploy. Free quota and zero-dollar Actions budget verified before dispatch; no billing settings changed.
- Review is pending owner acceptance, not marked done. Phase 04 accepted and closed; 11/36 implementation WPs done (30.6%), 12/36 upon owner approval (33.3%). Next WP-05.02.
