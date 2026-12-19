import http from "k6/http";
import { check, sleep } from "k6";

/**
 * EgressMap Load Test Suite (UdL Rubric N2 & E3)
 *
 * Usage:
 *   VUS=10 DURATION=60s k6 run loadtests/k6_suite.js
 *   VUS=50 DURATION=60s k6 run loadtests/k6_suite.js
 *   loadtests/run.sh   (both levels, cache off then on, results in loadtests/results/)
 *
 * SAFETY: Strictly targets local/staging EgressMap API. NEVER hits RIPEstat or GLEIF.
 */
const BASE_URL = __ENV.BASE_URL || "http://localhost:8000";
const VUS = Number(__ENV.VUS || 10);
const DURATION = __ENV.DURATION || "60s";

if (BASE_URL.includes("stat.ripe.net") || BASE_URL.includes("api.gleif.org")) {
  throw new Error("ABORTED: Never run k6 load tests against public upstream APIs.");
}

export const options = {
  scenarios: {
    analytics_load: {
      executor: "constant-vus",
      vus: VUS,
      duration: DURATION,
    },
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "max"],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(50)<250", "p(95)<750"],
    // Per-endpoint figures for the report (k6 only exports tagged sub-metrics with a threshold).
    "http_req_duration{endpoint:analytics_summary}": ["p(95)<750"],
    "http_req_duration{endpoint:analytics_anycast_gap}": ["p(95)<750"],
    "http_req_duration{endpoint:domain_map}": ["p(95)<750"],
    "http_reqs{endpoint:analytics_summary}": ["count>0"],
    "http_reqs{endpoint:analytics_anycast_gap}": ["count>0"],
    "http_reqs{endpoint:domain_map}": ["count>0"],
  },
};

// Measured sites opened in Orbit: the dossier behind each globe trace.
const DOMAINS = ["elpais.com", "temu.com", "github.com", "bbva.es", "upc.edu"];

export default function () {
  const headers = { Accept: "application/json" };
  if (__ENV.ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${__ENV.ACCESS_TOKEN}`;
  }

  // Endpoint 1: Cross-source summary (RIPEstat x GLEIF)
  const summaryRes = http.get(`${BASE_URL}/analytics/summary`, {
    headers,
    tags: { endpoint: "analytics_summary" },
  });
  check(summaryRes, {
    "summary status 200": (r) => r.status === 200,
  });

  // Endpoint 2: Heavy analytical correlation ("Anycast Illusion")
  const gapRes = http.get(`${BASE_URL}/analytics/correlation/anycast-gap`, {
    headers,
    tags: { endpoint: "analytics_anycast_gap" },
  });
  check(gapRes, {
    "anycast-gap status 200": (r) => r.status === 200,
  });

  // Endpoint 3: Heavy per-site dossier (every arc, owner and score behind an Orbit trace)
  const domain = DOMAINS[(__VU + __ITER) % DOMAINS.length];
  const mapRes = http.get(`${BASE_URL}/analytics/domains/${domain}/map`, {
    headers,
    tags: { endpoint: "domain_map" },
  });
  check(mapRes, {
    "domain map status 200": (r) => r.status === 200,
  });

  sleep(0.2);
}
