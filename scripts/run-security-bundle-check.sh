#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export NEXT_TELEMETRY_DISABLED=1 ROUTE_PROVIDER=mock
export GENERATION_CSRF_KEY=TP_WP0903_SYNTHETIC_CSRF_ONLY
export SUPABASE_SECRET_KEY=TP_WP0903_SYNTHETIC_DB_ONLY
export GOOGLE_MAPS_SERVER_CREDENTIAL=TP_WP0903_SYNTHETIC_MAPS_ONLY
pnpm build
node scripts/security-bundle-check.mjs
