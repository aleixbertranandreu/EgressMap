#!/usr/bin/env bash
# Publishes the local API on the internet over HTTPS with Tailscale Funnel (free, fixed URL).
# Only the API goes out: ingestion, CockroachDB and Valkey stay on Docker's private networks.
# The setting survives reboots; undo it with:  tailscale funnel --bg off
set -euo pipefail
cd "$(dirname "$0")/.."

port="$(grep -s '^API_HOST_PORT=' .env | cut -d= -f2)"; port="${port:-8000}"
curl -fsS -o /dev/null "http://localhost:${port}/health" || { echo "API is not up on :${port}: run 'make up-d' first" >&2; exit 1; }

tailscale funnel --bg "$port"
url="https://$(tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')"
echo
echo "API public at ${url}"
echo "Web app (Vercel) needs NEXT_PUBLIC_API_URL and INTERNAL_API_URL = ${url};"
echo "the API needs the web origin in CORS_ORIGINS and TRUSTED_PROXY_HOPS=1 in .env."
