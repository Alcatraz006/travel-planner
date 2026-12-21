# Database foundation — WP-02.04 review
Migration order: 001 private schema/access defaults, 002 catalog, 003 trips/revisions. No cloud resource or credentials required. These migrations passed isolated PostgreSQL regression tests.

For a disposable local PostgreSQL test cluster, put PostgreSQL binaries (initdb, pg_ctl, createdb, psql) in PATH, run as a non-root user, and execute `bash tests/integration/db/run-local.sh` from the repository. The script creates its own isolated cluster (Unix socket, no TCP listener) with minimal test auth roles/schema, applies migrations and runs assertions. Never point it at an existing database. This is not a full Supabase integration environment.

Synthetic seed exists only under fixtures, not migrations. The name `travel_planner_test` and explicit `travel_planner.fixture_mode=synthetic_test` are required. Never use fixtures in production. SQL data sources also reject synthetic_test outside the dedicated database. Application-level production seed/publish guards and approved rights projections remain later requirements.

No direct client read/write grants until reviewed migration 006. Schema-level default privilege changes are not a substitute for explicit revocation on future functions, particularly SECURITY DEFINER. Do not run migrations on production without approval, backup and integration tests.

## WP-02.04 initial draft (historical)
004–005 add seven private tables; 006 drafts owner read policies and restricted roles/RPCs. 007 test fixtures are test-only (security-bootstrap.sql, security.sql); no production seed. Run `TRAVEL_PLANNER_TEST_SECURITY=1 bash tests/integration/db/run-local.sh` on disposable PostgreSQL. Local binaries are absent; the expanded suite passed in GitHub Actions. Rights-aware catalog projections, full guest/owner mutation paths, concurrency, lease recovery, approved quota actor binding and dispatch/settle/release, and safe share projections remain incomplete. No trusted service role membership, external provider, or deployment.

## Expanded WP-02.04 verification
The security suite now includes guarded guest cancel, worker lease renewal/reaper, internal ledger CAS and reconciliation, and independent claim/quota races. Requires Python 3 plus PostgreSQL binaries. Workflow is manual only and must be run within verified free allowance. Internal quota dispatch marker and settlement functions are ungranted; no actual provider traffic. Remaining rights-aware public projections, validated acceptance, real auth binding, approved cost configuration and cleanup are not implemented.


CI verification #3 passed on PostgreSQL 18.7 at 057b8b4: https://github.com/Alcatraz006/travel-planner/actions/runs/50741710111. The test-only auth stub is not production Supabase auth; no production migration or provider dispatch is authorized.

## WP-03.01 — Bali catalog
Migration 008 adds strict minimal pilot publication checks with no application-role grants; public reads remain default-deny. Source and manifest JSON live under catalog/bali; checked with node scripts/catalog-import.mjs --check. SQL generated only for disposable local review. Do not apply to production. Run TRAVEL_PLANNER_TEST_SECURITY=1 TRAVEL_PLANNER_TEST_CATALOG=1 bash tests/integration/db/run-local.sh with pinned Node 24.24.0 and local PostgreSQL tools; runner tests guard, publication eligibility, source withdrawal/expiry and synthetic isolation. No images, schedules or route data claimed.
CI #4 passed WP-03.01 at b366ccd on PostgreSQL 18.7: https://github.com/Alcatraz006/travel-planner/actions/runs/50745098832. Test catalog was made published only in a disposable database; repository manifest remains draft.
