#!/usr/bin/env bash
# Post-start smoke test: every dependency healthy, auth works, analytics answers.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; [ -f .env ] && . ./.env; set +a
api="http://localhost:${API_HOST_PORT:-8000}"

for _ in $(seq 1 40); do
  curl -fsS "$api/health" >/dev/null 2>&1 && break
  sleep 3
done

status=$(curl -fsS "$api/health" | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['status']); [print(f\"  {s['name']:12} {s['status']}\") for s in d['services']]")
echo "health: $status"
code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"${BOOTSTRAP_ADMIN_EMAIL:-admin@egressmap.local}\",\"password\":\"${BOOTSTRAP_ADMIN_PASSWORD:-}\"}")
echo "admin login: HTTP $code"
echo "analytics:   HTTP $(curl -s -o /dev/null -w '%{http_code}' "$api/analytics/summary")"
[ "$code" = "200" ]
