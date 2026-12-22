#!/usr/bin/env bash
set -euo pipefail
# Only new Unix-socket disposable clusters. No remote URLs or deployment.
for cmd in initdb pg_ctl createdb psql pg_dump pg_restore openssl; do
  command -v "$cmd" >/dev/null || { echo "Missing local tool: $cmd" >&2; exit 2; }
done
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
umask 077
A="$(mktemp -d -t travel-planner-db.XXXXXXXX)"
B="$(mktemp -d -t travel-planner-db.XXXXXXXX)"
trap 'pg_ctl -D "$A/data" -w stop >/dev/null 2>&1 || true; pg_ctl -D "$B/data" -w stop >/dev/null 2>&1 || true; rm -rf -- "$A" "$B"' EXIT
unset PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGSSLMODE PGSSLROOTCERT PGSSLCERT PGSSLKEY
export PGCLIENTENCODING=UTF8
setup() {
  export PGHOST="$1" PGPORT="$2"
  initdb -D "$PGHOST/data" --auth=trust --no-locale --encoding=UTF8 >/dev/null
  pg_ctl -D "$PGHOST/data" -o "-c listen_addresses='' -k $PGHOST -p $PGPORT" -l "$PGHOST/server.log" -w start >/dev/null
  createdb travel_planner_test
  apply tests/integration/db/bootstrap.sql
  for file in supabase/migrations/20261221000[123]00_*.sql; do apply "$file"; done
  psql -X -q -v ON_ERROR_STOP=1 -d travel_planner_test -c "SET travel_planner.fixture_mode='synthetic_test'" -f supabase/fixtures/seed.synthetic.sql >/dev/null
  apply tests/integration/db/security-bootstrap.sql
  for file in supabase/migrations/20261221000[456]00_*.sql; do apply "$file"; done
  apply supabase/migrations/20261221000800_catalog_gate.sql
  node scripts/catalog-import.mjs --check
  node scripts/catalog-import.mjs --publish-local > "$PGHOST/catalog-review.sql"
  psql -X -q -v ON_ERROR_STOP=1 -d travel_planner_test -c "SET travel_planner.catalog_mode='local_review'" -f "$PGHOST/catalog-review.sql" >/dev/null
  for n in 009 010 013 014 011 012 015; do
    for file in supabase/migrations/*"$n"00_*.sql; do apply "$file"; done
  done
}
apply() { psql -X -q -v ON_ERROR_STOP=1 -d travel_planner_test -f "$1" >/dev/null; }
setup "$A" 55434
apply tests/integration/db/security-fixtures.sql
migration_result=0
python3 tests/integration/db/release-migration.py || migration_result=$?
if [[ "$migration_result" != 0 ]]; then
  # Never use a failed restore for runtime evidence. Build a clean A database
  # inside its private cluster; leave failed migration verdict unchanged.
  # Fresh socket cluster C avoids cross-database role conflicts.
  C="$(mktemp -d -t travel-planner-db.XXXXXXXX)"
  trap 'pg_ctl -D "$A/data" -w stop >/dev/null 2>&1 || true; pg_ctl -D "$B/data" -w stop >/dev/null 2>&1 || true; pg_ctl -D "$C/data" -w stop >/dev/null 2>&1 || true; rm -rf -- "$A" "$B" "$C"' EXIT
  pg_ctl -D "$A/data" -w stop >/dev/null
  setup "$C" 55434
  apply supabase/migrations/20261222001600_fixture_account_erase.sql
  apply supabase/migrations/20261222001700_fixture_shares.sql
  SOURCE="$C"
else
  SOURCE="$A"
fi
setup "$B" 55435
apply supabase/migrations/20261222001600_fixture_account_erase.sql
apply supabase/migrations/20261222001700_fixture_shares.sql
# A and B have independent synthetic data/roles/socket dirs. No common external credential.
export RELEASE_SOCKET_A="$SOURCE" RELEASE_SOCKET_B="$B"
# Generate disposable self-signed test TLS identity (never used outside this drill).
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 1 -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' -keyout "$SOURCE/tls.key" -out "$SOURCE/tls.crt" >/dev/null 2>&1
pnpm exec jiti tests/integration/db/release-runtime.ts
exit "$migration_result"
