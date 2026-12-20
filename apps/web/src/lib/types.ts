import type { SovereigntyGrade } from "@/lib/grades";

export type SovereigntyCategory =
  | "EU_SOVEREIGN"
  | "EU_EDGE_US_PARENT"
  | "EU_EDGE_UNCONFIRMED"
  | "NON_EU_DIRECT";

export type ScanPhase = "pre_consent" | "post_reject";

/** Freshness and completeness of whatever a response was computed from. */
export interface DataMeta {
  stale: boolean;
  dataAgeSeconds: number | null;
  incompleteSources: string[];
  sources: string[];
}

export type RejectOutcome = "clicked" | "no_banner" | "failed" | "not_attempted";

export type JurisdictionTier = "eea" | "gdpr_adequate" | "transfer_framework" | "third_country";

export type ServiceRole =
  | "first_party"
  | "public_academic"
  | "cdn_infra"
  | "analytics_tracker"
  | "third_party";

export interface EgressArc {
  id: string;
  sourceDomain: string;
  targetDomain: string;
  phase: ScanPhase;
  sourceCoords: [number, number] | null; // [lng, lat]
  targetCoords: [number, number]; // [lng, lat]
  ip: string;
  asn: string | null;
  asnHolder: string | null;
  physicalCity: string | null;
  physicalCountry: string;
  /** "city": drawn at the server. "country": drawn at the country centre (approximate). */
  precision: "city" | "country";
  geoSource?: string | null;
  rttMs?: number | null;
  edgePop?: string | null;
  ownerCountry: string | null;
  ownerCity?: string | null;
  ownerRegion?: string | null;
  /** Real GLEIF HQ city/region coords when available, else country centroid. */
  ownerCoords: [number, number] | null;
  ownerCoordsApproximate: boolean;
  legalParent: string | null;
  legalJurisdiction: string | null;
  lei: string | null;
  /** null when only the country is known: reported, never classified. */
  category: SovereigntyCategory | null;
  jurisdictionTier?: JurisdictionTier | null;
  serviceRole?: ServiceRole | null;
  /** One of the site's own subdomains whose name says it collects data. */
  firstPartyTracking?: boolean;
  coherent?: boolean;
  requests: number;
  cookiesSet: number;
  jsInitiator: string | null;
  advice: string | null;
}

export interface ScoreBreakdown {
  locatedEndpoints: number;
  euSovereign: number;
  euEdgeUsParent: number;
  euEdgeUnconfirmed: number;
  nonEuDirect: number;
  unlocatedEndpoints: number;
  /** Located to country level only (not scored: it says where the owner is registered). */
  approximateEndpoints: number;
  gdprAdequateEndpoints?: number;
  infrastructureScore?: number | null;
  thirdPartyScore?: number | null;
  consentScore?: number | null;
  coherenceNote?: string | null;
  formula: string;
}

export interface DomainDossier extends DataMeta {
  domain: string;
  sector: string;
  originCity: string | null;
  originCountry: string | null;
  originCoords: [number, number] | null;
  score: number | null;
  grade: SovereigntyGrade | null;
  breakdown: ScoreBreakdown;
  cmpName: string | null;
  rejectOutcome: RejectOutcome;
  lastScannedAt: string | null;
  arcs: EgressArc[];
  unlocated: UnlocatedEndpoint[];
  summary: DossierSummary;
  status: DataStatus;
}

export interface UnlocatedEndpoint {
  phase: ScanPhase;
  host: string;
  ip: string;
  requests: number;
}

export interface DossierSummary {
  headline: string;
  contacted: number;
  euOwned: number;
  nonEuOwned: number;
  unconfirmedOwner: number;
  approximate: number;
  unlocated: number;
  persistingCount: number | null;
  persistingHosts: string[];
  afterReject: string;
  /** The site's own subdomains named for tracking, contacted before consent. */
  firstPartyTracking?: string[];
}

export interface DataStatus {
  kind: "complete" | "partial" | "stale";
  reason: string;
  dataAgeHours: number | null;
}

export interface ViewerLocation {
  source: "ip" | "network" | "local";
  city: string | null;
  country: string | null;
  coords: [number, number] | null;
  approximate: boolean;
}

export interface DomainSummaryRow {
  domain: string;
  sector: string;
  score: number | null;
  grade: SovereigntyGrade | null;
  preConsentThirdParties: number;
  postRejectPersisting: number | null; // null: the reject flow was not evaluated
  physicalEuPct: number | null;
  legalEuPct: number | null;
  cloudActExposed: boolean;
  cmpName: string | null;
  rejectOutcome: RejectOutcome;
  lastScannedAt: string | null;
}

export interface AnalyticsSummary extends DataMeta {
  totalDomains: number;
  scannedDomains: number;
  avgScore: number | null;
  euSovereignPct: number | null;
  anycastIllusionPct: number | null;
  euEdgeUnconfirmedPct: number | null;
  nonEuDirectPct: number | null;
}

export interface AnycastGapPoint {
  sector: string;
  domains: number;
  physicalEuPct: number;
  legalEuPct: number;
  gapPct: number;
}

export interface AnycastGap extends DataMeta {
  points: AnycastGapPoint[];
}

export interface ConcentrationEntry {
  key: string;
  label: string;
  /** ISO-2 of the legal parent; null when GLEIF did not confirm the owner. */
  country: string | null;
  eu: boolean | null;
  confirmed: boolean;
  /** Monitored sites that contact this operator. */
  domains: number;
  requests: number;
  sharePct: number;
}

export interface Concentration extends DataMeta {
  phase: ScanPhase;
  scannedDomains: number;
  totalRequests: number;
  confirmedRequests: number;
  top3SharePct: number;
  euSharePct: number;
  nonEuSharePct: number;
  unconfirmedSharePct: number;
  operators: ConcentrationEntry[];
  countries: ConcentrationEntry[];
}

export interface TrendPoint {
  date: string;
  avgScore: number;
  domains: number;
  preConsentThirdParties: number;
  uniqueAsns: number;
}

export interface Trends extends DataMeta {
  points: TrendPoint[];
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

export type RunStatus = "queued" | "running" | "completed" | "partial" | "failed";

export interface EtlRunRecord {
  runId: string;
  source: "ripestat" | "gleif";
  status: RunStatus;
  fetched: number;
  stored: number;
  errors: number;
  errorSummary: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface EtlStreamEvent {
  id: string;
  timestamp: string;
  stage: string;
  message: string;
  status: RunStatus;
  fetched: number;
  stored: number;
  errors: number;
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

/** One stored probe observation with its RIPEstat and GLEIF joins (admin raw-data view). */
export interface RawObservation {
  domain: string;
  scanDate: string;
  phase: ScanPhase;
  host: string;
  ip: string;
  asn: number | null;
  asnHolder: string | null;
  physicalCountry: string | null;
  physicalCity: string | null;
  geoSource: string | null;
  rttMs: number | null;
  requests: number;
  cookiesSet: number;
  lei: string | null;
  legalParent: string | null;
  parentCountry: string | null;
  gleifMatch: string | null;
  scannedAt: string;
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

/** Remaining scans for the caller: unlimited when signed in, a free trial per IP otherwise. */
export interface ScanQuota {
  authenticated: boolean;
  limit: number | null;
  remaining: number | null;
  resetsInSeconds: number | null;
}

/** Requests from one site-origin city to one server city, summed over every monitored site. */
export interface FlowEdge {
  sourceCoords: [number, number];
  targetCoords: [number, number];
  category: SovereigntyCategory;
  requests: number;
  domains: number;
}

export interface Flows extends DataMeta {
  phase: ScanPhase;
  scannedDomains: number;
  connections: number;
  edges: FlowEdge[];
}
