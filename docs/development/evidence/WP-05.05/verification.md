# WP-05.05 — Durable fixture queue

Date: 22 Dec 2026 (Asia/Jakarta). Base main 3ef5b116d51284fb46e2405de8ca35464eb42ca2. Owner accepted WP-05.04 and authorized WP-05.05, tests, commit and push; no paid services/deployment.

## Scope
- Migration 009 adds scoped atomic admission/read/cancel, durable guest store, fixture-only stage/finalize/retry/reaper/purge; default deny and role grants. Existing queue schema, claim/renew and immutable revision rules reused.
- Server jobs: strict request/result DTO, bounded body, canonical fingerprint, scoped service, fixture adapter, loopback-only psql, persistent guest session. POST /generations, GET /generations/:id, POST /generations/:id/cancel. Disabled by default/production. No live calls.
- Separate local worker and isolated child solver; heartbeat, deadline, terminal fence, bounded retry, explicit cancellation. actual engine optimized manual fixture + independent validation.
- Nine new unit tests (including real child process), independent PostgreSQL admission/claim races, grant assertions, HTTP integration covering DB-12/13 and API-08/09/11/12. See ADR-008.
- DB runner uses only private throwaway Unix-socket cluster. Migration 009, race and runtime suites not executed locally: initdb, pg_ctl and psql unavailable; dedicated manual CI required. No mock substitute for DB proof.
- No dependency version upgrades, contract or UI changes; database workflow pinned install for runtime tests.

## Verification
- Initial local unit suite 150/150 (19 files), including actual child solver. Final initial local OpenAPI (24 ops, 52 schemas, six examples and generated DTO), lint, typecheck, 150/150 unit, production build, discovery/point HTTP checks and all three generation endpoints 503 by default in both development and production passed. Local PostgreSQL integration exited 2 at initdb preflight (not run); isolated CI pending.
- Database CI #5 stopped on first admission; #6 diagnostics identified SQL_ASCII refusing Unicode in fixture JSON. Foundation CI #17 had 149/150 unit pass: clean install lacked direct jiti executable. Corrected disposable DB UTF-8 and promoted already locked jiti 2.7.0 to exact direct dev dependency (lockfile importer only). Local offline frozen-install policy check initially blocked by unavailable registry metadata; subsequent normal lockfile verification passed all 480 entries without policy bypass, direct jiti installed and API/lint/types/150 unit passed. Clean CI still required.

## Limits
Local fixture manual generation only, no editor/cloud/auto, no production auth/provider/adapter, no actual ETA. Existing approved fixture is independent of reviewed discovery catalog; UI not connected until WP-05.06. No verified production SLA/retention, real credentials, deployment, paid service or quota consumption. Local test defaults described in ADR-008; no production policy implied.
