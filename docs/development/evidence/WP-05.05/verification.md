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
- Initial local unit suite 150/150 (19 files), including actual child solver. Final initial local OpenAPI (24 ops, 52 schemas, six examples and generated DTO), lint, typecheck, 150/150 unit, production build, discovery/point HTTP checks and all three generation endpoints 503 by default in both development and production passed. Local PostgreSQL integration exited 2 at initdb preflight (not run); isolated CI subsequently passed (see below).
- Database CI #5 stopped on first admission; #6 diagnostics identified SQL_ASCII refusing Unicode in fixture JSON. Foundation CI #17 had 149/150 unit pass: clean install lacked direct jiti executable. Corrected disposable DB UTF-8 and promoted already locked jiti 2.7.0 to exact direct dev dependency (lockfile importer only). Local offline frozen-install policy check initially blocked by unavailable registry metadata; subsequent normal lockfile verification passed all 480 entries without policy bypass, direct jiti installed and API/lint/types/150 unit passed. Clean CI subsequently passed (see below).

## Limits
Local fixture manual generation only, no editor/cloud/auto, no production auth/provider/adapter, no actual ETA. Existing approved fixture is independent of reviewed discovery catalog; UI not connected until WP-05.06. No verified production SLA/retention, real credentials, deployment, paid service or paid quota consumption. Local test defaults described in ADR-008; no production policy implied.

## Isolated database verification

- Database #7 succeeded at 40474bd23fefc7eb137a2553a4ed11f2562faf47, job 157383786851: https://github.com/Alcatraz006/travel-planner/actions/runs/50979461576. Verified checkout SHA from log, PostgreSQL 18.7 UTF-8, frozen install. Regression migrations 001–006/008, default-deny/DB-01–05, owner/security/concurrency/quota, catalog gate/rights and migration 009 role grants passed.
- Independent SQL connections proved atomic same-key admission (created/replay/conflict, one row) and one competing lease. Actual HTTP 202/replay/409, 100 poll reads with zero claims, guest scope/CSRF, separate worker run with API process stopped, persistent cookie and result after API restart, terminal cancel all passed.
- Queued and running cancel, stale fence after reaper/reclaim, bounded retry/terminal failure, owner/foreign scope, owned expiry 410 vs foreign 404, per-actor cap, no revision or quota reservation write all passed. DB-12/13 and API-08/09/11/12 verified on isolated fixture runtime; no real auth or provider.
- Database #5 and #6 failed on Unicode SQL_ASCII preflight (diagnostic commit 0dc4ea2); Foundation #17 failed one child launch as transitive jiti was not directly available. Corrected final code 40474bd (test database UTF-8, client UTF-8 and exact direct preexisting dev runner). Before retry, GitHub Free billable $0, $0.38/$12 included compute, 0/0.5 GB included storage, Actions budget $0.00/$0.00 Usage blocked. No billing setting changed. Existing Node 20 forced Node 24 and punycode warnings are nonblocking.

## Final Foundation verification

- Foundation #18 succeeded at 40474bd23fefc7eb137a2553a4ed11f2562faf47, job 157383928195: https://github.com/Alcatraz006/travel-planner/actions/runs/50979503712. Verified checkout SHA and successful steps: frozen install, API contract, lint, typecheck, 150/150 unit in 19 files, build, both HTTP regressions (three generation endpoints return 503 by default), 18/18 production E2E and 33/33 development E2E. 201/201 unit/browser tests, no skips; real DB scenarios separately passed in Database #7. Existing actions/checkout@v4 and setup-node@v4 Node 20 deprecation (forced Node 24) and punycode warnings are nonblocking.
- Status: review; owner approval required before WP-05.06. No deployment or paid service.
