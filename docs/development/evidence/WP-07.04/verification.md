# WP-07.04 verification — 22 December 2026
Scope: mock only, owner review pending. WP-07.03 accepted.

- API-19: strict target/day, no free waypoint proxy; local guest auth and CSRF; atomic private actor/key admission, replay 409, quota 429, unowned 404 and owned expired 410. Database test includes real HTTP and concurrent duplicate, role privileges, no proposal mutation and no provider ledger use.
- API-20: unit projection tests for fixture leg durations, unknown null, flexible not_needed and all navigation URLs null.
- API-25 / ENG-30: production build HTTP POST returned 503 with no-store even with mock env; graph rejects production fixture cost and solver rejects wrong snapshot mode.
- ENG-17 / ENG-27: unit test injects worsened final return cost into manual and auto worker solver, removes impossible visits or fails closed. Existing engine repair and validation regression retained.
- Local OpenAPI contract (24 operations, 52 schemas, six examples), lint, typecheck, 196 unit tests (27 files) and production build passed. DB preflight local lacks initdb; actual PostgreSQL via approved free Actions pending. No browser E2E change; no UI integration.
- GitHub Free before dispatch: $0 billable, $0.66/$12 included compute, 0/0.5GB storage; Actions budget $0/$0 Usage blocked. No billing changes.
- Accepted-revision route lookup deferred to Phase 08 (404, fail closed); account HTTP authentication disabled. Final verification uses static fixtures by default, not a live acquired estimate. No deployment/paid service/provider API.
