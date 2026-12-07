import type { SovereigntyGrade } from "@/lib/grades";

export type SovereigntyCategory = "EU_SOVEREIGN" | "EU_EDGE_US_PARENT" | "NON_EU_DIRECT";

export type ScanPhase = "pre_consent" | "post_reject";

export interface EgressArc {
  id: string;
  sourceDomain: string;
  targetDomain: string;
  phase: ScanPhase;
  sourceCoords: [number, number]; // [lng, lat]
  targetCoords: [number, number]; // [lng, lat]
  ip: string;
  asn: string;
  asnHolder: string;
  physicalCity: string;
  physicalCountry: string;
  legalParent: string;
  legalJurisdiction: string;
  lei: string | null;
  category: SovereigntyCategory;
  cookiesSet: number;
  jsInitiator: string;
  quickFix: string;
}

export interface DomainDossier {
  domain: string;
  sector: string;
  originCity: string;
  originCountry: string;
  originCoords: [number, number];
  score: number;
  grade: SovereigntyGrade;
  lastScannedAt: string;
  stale: boolean;
  dataAgeSeconds: number;
  incompleteSources: string[];
  arcs: EgressArc[];
}

export interface DomainSummaryRow {
  domain: string;
  sector: string;
  score: number;
  grade: SovereigntyGrade;
  preConsentThirdParties: number;
  postRejectPersisting: number;
  physicalEuPct: number;
  legalEuPct: number;
  cloudActExposed: boolean;
  lastScannedAt: string;
}

export interface AnalyticsSummary {
  totalDomains: number;
  avgScore: number;
  euSovereignPct: number;
  anycastIllusionPct: number;
  nonEuDirectPct: number;
  stale: boolean;
  dataAgeSeconds: number;
  incompleteSources: string[];
}

export interface AnycastGapPoint {
  sector: string;
  physicalEuPct: number;
  legalEuPct: number;
  gapPct: number;
}

export interface TrendPoint {
  date: string;
  avgScore: number;
  preConsentLeaks: number;
  uniqueAsns: number;
}

export interface ServiceHealthItem {
  name: string;
  status: "healthy" | "degraded" | "down";
  detail: string;
  circuitState?: "closed" | "open" | "half_open";
  latencyMs?: number;
}

export interface HealthResponse {
  status: "healthy" | "degraded" | "down";
  services: ServiceHealthItem[];
}

export interface EtlRunRecord {
  runId: string;
  source: "ripestat" | "gleif";
  status: "queued" | "running" | "completed" | "partial" | "failed";
  fetched: number;
  stored: number;
  errors: number;
  startedAt: string;
  finishedAt: string | null;
}

export interface EtlStreamEvent {
  id: string;
  timestamp: string;
  stage: string;
  message: string;
  level: "info" | "ok" | "warn" | "err";
  fetched: number;
  stored: number;
  errors: number;
  progressPct: number;
  finished: boolean;
}

export interface UserRecord {
  id: string;
  email: string;
  role: "admin" | "user";
  createdAt: string;
  requestsLast24h: number;
  active: boolean;
}

export interface QuantumJobResult {
  jobId: string;
  status: "queued" | "running" | "done" | "failed";
  backend: string;
  domains: string[];
  groupA: string[];
  groupB: string[];
  qaoaCutValue: number;
  exactOptimum: number;
  approximationRatio: number;
  depth: number;
  shots: number;
  createdAt: string;
}

export interface EndpointUsageStat {
  endpoint: string;
  requests: number;
  errorRatePct: number;
  p95Ms: number;
}
