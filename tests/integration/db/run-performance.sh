#!/usr/bin/env bash
set -euo pipefail
for cmd in initdb pg_ctl createdb psql pg_dump pg_restore; do
  command -v "$cmd" >/dev/null || { echo "Missing local PostgreSQL: $cmd" >&2; exit 2; }
done
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
WORK="$(mktemp -d -t travel-planner-db.XXXXXXXX)"
trap 'pg_ctl -D "$WORK/data" -w stop >/dev/null 2>&1 || true; rm -rf -- "$WORK"' EXIT
initdb -D "$WORK/data" --auth=trust --no-locale --encoding=UTF8 >/dev/null
pg_ctl -D "$WORK/data" -o "-c listen_addresses='' -k $WORK -p 55433" -l "$WORK/server.log" -w start >/dev/null
export PGHOST="$WORK" PGPORT=55433 PGCLIENTENCODING=UTF8
unset PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS
createdb travel_planner_test
apply() { psql -X -q -v ON_ERROR_STOP=1 -d travel_planner_test -f "$1" >/dev/null; }
apply tests/integration/db/bootstrap.sql
for file in supabase/migrations/20261221000[123]00_*.sql; do apply "$file"; done
psql -X -q -v ON_ERROR_STOP=1 -d travel_planner_test -c "SET travel_planner.fixture_mode='synthetic_test'" -f supabase/fixtures/seed.synthetic.sql >/dev/null
apply tests/integration/db/security-bootstrap.sql
for file in supabase/migrations/20261221000[456]00_*.sql; do apply "$file"; done
apply supabase/migrations/20261221000800_catalog_gate.sql
node scripts/catalog-import.mjs --check
node scripts/catalog-import.mjs --publish-local > "$WORK/catalog-review.sql"
psql -X -q -v ON_ERROR_STOP=1 -d travel_planner_test -c "SET travel_planner.catalog_mode='local_review'" -f "$WORK/catalog-review.sql" >/dev/null
for n in 009 010 013 014 011 012 015 016 017; do
  for file in supabase/migrations/*"$n"00_*.sql; do apply "$file"; done
done
pnpm exec jiti tests/integration/db/performance-runtime.ts
# Run actual synthetic quota admission after recovery so artificial running jobs cannot be claimed by the benchmark.
TRAVEL_PLANNER_TEST_BOUND_QUOTA=1 python3 tests/integration/db/mock-quota.py
