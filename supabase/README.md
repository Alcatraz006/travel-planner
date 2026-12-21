# Database foundation — WP-02.03 draft
Migration order: 001 private schema/access defaults, 002 catalog, 003 trips/revisions. No cloud resource or credentials required. These migrations have not yet been executed.

For a disposable local PostgreSQL test cluster, put PostgreSQL binaries (initdb, pg_ctl, createdb, psql) in PATH, run as a non-root user, and execute `bash tests/integration/db/run-local.sh` from the repository. The script creates its own isolated cluster (Unix socket, no TCP listener) with minimal test auth roles/schema, applies migrations and runs assertions. Never point it at an existing database. This is not a full Supabase integration environment.

Synthetic seed exists only under fixtures, not migrations. The name `travel_planner_test` and explicit `travel_planner.fixture_mode=synthetic_test` are required. Never use fixtures in production. SQL data sources also reject synthetic_test outside the dedicated database. Application-level production seed/publish guards and approved rights projections remain later requirements.

No direct client read/write grants until reviewed migration 006. Schema-level default privilege changes are not a substitute for explicit revocation on future functions, particularly SECURITY DEFINER. Do not run migrations on production without approval, backup and integration tests.
