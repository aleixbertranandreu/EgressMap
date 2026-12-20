#!/usr/bin/env bash
# Turns a fresh Ubuntu/Debian VM into a running EgressMap with HTTPS.
#   curl -fsSL https://raw.githubusercontent.com/aleixbertranandreu/EgressMap/main/deploy/bootstrap.sh | bash
# Optional: DUCKDNS_DOMAIN + DUCKDNS_TOKEN (points <name>.duckdns.org and api.<name>.duckdns.org here),
#           or WEB_DOMAIN / API_DOMAIN (default: free sslip.io names built from the public IP),
#           BRANCH (default main).
set -euo pipefail

BRANCH="${BRANCH:-main}"
REPO="https://github.com/aleixbertranandreu/EgressMap.git"
DIR="${DIR:-$HOME/EgressMap}"

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi
DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="sudo docker"

# Chromium, three CockroachDB nodes and the Next.js build need headroom on small VMs.
if [ "$(free -m | awk '/Swap/ {print $2}')" -lt 2000 ] && [ ! -f /swapfile ]; then
  sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

# The VM's own firewall (Oracle images ship iptables rules that drop everything but SSH).
if command -v iptables >/dev/null && sudo iptables -L INPUT -n 2>/dev/null | grep -q "REJECT"; then
  for p in 80 443; do sudo iptables -I INPUT 5 -p tcp --dport "$p" -j ACCEPT; done
  sudo iptables -I INPUT 5 -p udp --dport 443 -j ACCEPT
  command -v netfilter-persistent >/dev/null && sudo netfilter-persistent save || true
fi

[ -d "$DIR/.git" ] || git clone --branch "$BRANCH" "$REPO" "$DIR"
cd "$DIR" && git fetch -q origin && git checkout -q "$BRANCH" && git pull -q --ff-only

ip="$(curl -fsS https://api.ipify.org)"
dashed="${ip//./-}"
if [ -n "${DUCKDNS_DOMAIN:-}" ] && [ -n "${DUCKDNS_TOKEN:-}" ]; then
  # DuckDNS answers for every name under the subdomain, so api.<name> needs no second record.
  answer="$(curl -fsS "https://www.duckdns.org/update?domains=${DUCKDNS_DOMAIN}&token=${DUCKDNS_TOKEN}&ip=${ip}")"
  [ "$answer" = "OK" ] || { echo "DuckDNS update failed: $answer" >&2; exit 1; }
  WEB_DOMAIN="${WEB_DOMAIN:-${DUCKDNS_DOMAIN}.duckdns.org}"
  API_DOMAIN="${API_DOMAIN:-api.${DUCKDNS_DOMAIN}.duckdns.org}"
fi
WEB_DOMAIN="${WEB_DOMAIN:-egressmap.${dashed}.sslip.io}"
API_DOMAIN="${API_DOMAIN:-api.${dashed}.sslip.io}"

if [ ! -f .env ]; then
  ./scripts/setup.sh >/dev/null
  set_env() { grep -q "^$1=" .env && sed -i "s|^$1=.*|$1=$2|" .env || echo "$1=$2" >> .env; }
  set_env NEXT_PUBLIC_API_URL "https://${API_DOMAIN}"
  set_env CORS_ORIGINS "[\"https://${WEB_DOMAIN}\"]"
  set_env TRUSTED_PROXY_HOPS 1
  set_env WEB_DOMAIN "$WEB_DOMAIN"
  set_env API_DOMAIN "$API_DOMAIN"
fi

$DOCKER compose -f docker-compose.yml -f deploy/docker-compose.prod.yml up -d --build

echo
echo "EgressMap is starting (first build takes several minutes; the watchlist then fills itself)."
echo "  web   https://$(grep '^WEB_DOMAIN=' .env | cut -d= -f2)"
echo "  api   https://$(grep '^API_DOMAIN=' .env | cut -d= -f2)/docs"
echo "  admin admin@egressmap.local, password: grep BOOTSTRAP_ADMIN_PASSWORD $DIR/.env"
