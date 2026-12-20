#!/usr/bin/env bash
# N2 load test: both load levels, first without the Valkey cache, then with it.
# Targets only the local EgressMap API. Never point BASE_URL at RIPEstat or GLEIF.
#
#   loadtests/run.sh                      # API on http://localhost:8000
#   BASE_URL=http://localhost:8100 loadtests/run.sh
#
# Uses the API image already built (--no-build) and restores the normal stack at the end.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE_URL="${BASE_URL:-http://localhost:8000}"
DURATION="${DURATION:-60s}"
LEVELS="${LEVELS:-10 50}"
OUT=loadtests/results
mkdir -p "$OUT"

override=$(mktemp --suffix=.yml)
trap 'rm -f "$override"; docker compose up -d --no-build api >/dev/null 2>&1' EXIT

api_with_cache() {
  printf 'services:\n  api:\n    environment:\n      CACHE_ENABLED: "%s"\n' "$1" >"$override"
  docker compose -f docker-compose.yml -f "$override" up -d --no-build api >/dev/null 2>&1
  for _ in $(seq 1 60); do
    curl -fs -o /dev/null "$BASE_URL/health" && break
    sleep 2
  done
  # One warm-up pass so the first measured request does not pay for start-up.
  for path in analytics/summary analytics/correlation/anycast-gap analytics/domains/elpais.com/map; do
    curl -fs -o /dev/null "$BASE_URL/$path"
  done
}

for cache in false true; do
  api_with_cache "$cache"
  label=$([ "$cache" = true ] && echo cache-on || echo cache-off)
  for vus in $LEVELS; do
    echo "==> $label, $vus VUs, $DURATION"
    docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD/loadtests:/loadtests" \
      -e BASE_URL="$BASE_URL" -e VUS="$vus" -e DURATION="$DURATION" \
      grafana/k6:latest run --quiet --no-color \
      --summary-export "/loadtests/results/$label-$vus.json" /loadtests/k6_suite.js \
      | grep -E "http_req_duration|http_req_failed|http_reqs|✓|✗" || true
  done
done
echo "Results in $OUT/"
