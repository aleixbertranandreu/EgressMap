import http from "k6/http";
import { check, sleep } from "k6";

/**
 * EgressMap Load Test Suite (UdL Rubric N2 & E3)
 *
 * Usage:
 *   VUS=10 DURATION=60s k6 run loadtests/k6_suite.js
 *   VUS=50 DURATION=60s k6 run loadtests/k6_suite.js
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
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(50)<250", "p(95)<750"],
  },
};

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

  sleep(0.2);
}
