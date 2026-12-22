#!/usr/bin/env bash
set -euo pipefail
# Creates its own Unix-socket-only throwaway cluster; never accepts a remote URL.
for cmd in initdb pg_ctl createdb psql; do
  command -v "$cmd" >/dev/null || { echo "Missing local PostgreSQL executable: $cmd" >&2; exit 2; }
done
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
WORK="$(mktemp -d -t travel-planner-db.XXXXXXXX)"
PORT=55432
trap 'pg_ctl -D "$WORK/data" -w stop >/dev/null 2>&1 || true; rm -rf -- "$WORK"' EXIT
initdb -D "$WORK/data" --auth=trust --no-locale --encoding=UTF8 >/dev/null
pg_ctl -D "$WORK/data" -o "-c listen_addresses='' -k $WORK -p $PORT" -l "$WORK/server.log" -w start >/dev/null
export PGHOST="$WORK" PGPORT="$PORT" PGCLIENTENCODING=UTF8
unset PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS
createdb travel_planner_test
psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/bootstrap.sql"
for sql in "$ROOT"/supabase/migrations/20261221000[123]00_*.sql; do psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$sql"; done
# Guard must reject seed without explicit fixture mode.
if psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/fixtures/seed.synthetic.sql" > "$WORK/seed-guard.log" 2>&1; then echo 'Seed guard failed' >&2; exit 1; fi
grep -F 'Synthetic seed requires disposable travel_planner_test and explicit fixture mode' "$WORK/seed-guard.log"

psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -c "SET travel_planner.fixture_mode='synthetic_test'" -f "$ROOT/supabase/fixtures/seed.synthetic.sql"
psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/constraints.sql"
echo "Local PostgreSQL DB-01–05/default-deny suite passed"

# WP-02.04 verification; CI enables security and real two-connection races.
if [[ "${TRAVEL_PLANNER_TEST_SECURITY:-0}" == 1 ]]; then
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/security-bootstrap.sql"
  for sql in "$ROOT"/supabase/migrations/20261221000[456]00_*.sql; do psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$sql"; done
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/security.sql"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/security-fixtures.sql"
  python3 "$ROOT/tests/integration/db/security-race.py"
  echo "WP-02.04 security and concurrency tests passed"
fi

if [[ "${TRAVEL_PLANNER_TEST_CATALOG:-0}" == 1 ]]; then
  [[ "${TRAVEL_PLANNER_TEST_SECURITY:-0}" == 1 ]] || { echo 'Catalog requires security foundation' >&2; exit 2; }
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261221000800_catalog_gate.sql"
  node "$ROOT/scripts/catalog-import.mjs" --check
  node "$ROOT/scripts/catalog-import.mjs" --publish-local > "$WORK/catalog-review.sql"
  if psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$WORK/catalog-review.sql" > "$WORK/catalog-guard.log" 2>&1; then echo 'Catalog import guard failed' >&2; exit 1; fi
  grep -F 'Catalog import requires disposable local_review database' "$WORK/catalog-guard.log"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -c "SET travel_planner.catalog_mode='local_review'" -f "$WORK/catalog-review.sql"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/catalog.sql"
fi

if [[ "${TRAVEL_PLANNER_TEST_GENERATION:-0}" == 1 ]]; then
  [[ "${TRAVEL_PLANNER_TEST_CATALOG:-0}" == 1 ]] || { echo 'Generation requires existing catalog/security foundation' >&2; exit 2; }
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261221000900_generation_runtime.sql"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001000_fixture_auto_admission.sql"
  cd "$ROOT"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/generation-grants.sql"
  python3 "$ROOT/tests/integration/db/generation-race.py"
  # Preview admissions depend on generation runtime only; run before synthetic quota fixtures contaminate worker assertions.
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001300_mock_route_preview.sql"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001400_fixture_edit_admission.sql"
  pnpm exec jiti tests/integration/db/generation-runtime.ts
  echo "WP-05.05 durable fixture generation integration passed"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001100_mock_quota.sql"
  python3 "$ROOT/tests/integration/db/mock-quota.py"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001200_mock_route_binding.sql"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/tests/integration/db/mock-route-binding.sql"
  pnpm exec jiti tests/integration/db/mock-route-provider.ts
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001500_fixture_trip_transactions.sql"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001600_fixture_account_erase.sql"
  psql -X -v ON_ERROR_STOP=1 -d travel_planner_test -f "$ROOT/supabase/migrations/20261222001700_fixture_shares.sql"
  pnpm exec jiti tests/integration/db/trip-runtime.ts
  pnpm exec jiti tests/integration/db/account-erase-runtime.ts
fi
