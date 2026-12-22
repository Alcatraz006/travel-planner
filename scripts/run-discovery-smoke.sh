#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export NEXT_TELEMETRY_DISABLED=1 CATALOG_MODE=local-review AUTH_MODE=local-mock
export GENERATION_MODE=disabled
port=4317
mode="${1:-development}"
if [[ "$mode" == production ]]; then
  command=start; args=(--disabled); port=4318
elif [[ "$mode" == development ]]; then
  command=dev; args=()
else echo "Expected development or production" >&2; exit 2; fi
export APP_BASE_URL="http://127.0.0.1:$port"
log="$(mktemp)"
./node_modules/.bin/next "$command" --hostname 127.0.0.1 --port "$port" > "$log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -f "$log"' EXIT
if ! timeout 150s node scripts/discovery-smoke.mjs "${args[@]}"; then tail -40 "$log"; exit 1; fi
if ! timeout 150s node scripts/point-smoke.mjs "${args[@]}"; then tail -40 "$log"; exit 1; fi
if ! timeout 150s node scripts/generation-disabled-smoke.mjs; then tail -40 "$log"; exit 1; fi
