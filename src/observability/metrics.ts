// The app's Prometheus metrics, served on the internal port at /metrics (ADR 0007) and scraped
// by kube-prometheus-stack through the ServiceMonitor in deploy/base.
//
//   coincollector_http_request_duration_seconds   HTTP requests on the app's port: rate (_count),
//                                                 latency (buckets) and errors (status label)
//   coincollector_numista_requests_total          calls to Numista's API, by operation and outcome
//   coincollector_numista_request_duration_seconds how long those calls took
//   coincollector_numista_quota_used              Numista requests used this calendar month (UTC)
//   coincollector_numista_quota_limit             the monthly quota (2,000 by default)
//   coincollector_numista_imports_total           Type imports from Numista, by outcome
//   coincollector_numista_refreshes_total         refreshes of imported Types, by outcome
//   coincollector_numista_links_total             Links of hand-entered Types to Numista, by outcome
//   process_*, nodejs_*                           Node.js's own (memory, CPU, event loop lag)
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from "prom-client";
import { numistaRequestsThisMonth } from "@/numista/usage";
import { log } from "./log";

/** Numista's free plan allows this many requests a month. */
export const DEFAULT_NUMISTA_MONTHLY_QUOTA = 2000;

export type NumistaOperation = "search" | "catalogues" | "type" | "issues";
/**
 * ok: answered as expected. not_found: Numista has no such Type. rate_limited: HTTP 429.
 * rejected: Numista turned down the API key. bad_response: any other HTTP error, or an answer
 * we couldn't read. timeout and unreachable: no answer at all.
 */
export type NumistaOutcome = "ok" | "not_found" | "rate_limited" | "rejected" | "bad_response" | "timeout" | "unreachable";
/**
 * imported: the Type and its Issues were added. duplicate: already in the catalogue.
 * numista_error: Numista couldn't be asked or didn't answer properly. unusable: Numista's data
 * broke one of the catalogue's rules. error: anything else.
 */
export type ImportOutcome = "imported" | "duplicate" | "numista_error" | "unusable" | "error";
/**
 * refreshed: the Type and its Issues were brought up to date. not_numista: the Type was entered by
 * hand. not_found: no such Type. numista_error, unusable and error: as for imports.
 */
export type RefreshOutcome = "refreshed" | "not_numista" | "not_found" | "numista_error" | "unusable" | "error";

/**
 * linked: the Type is now from Numista, its Issues matched. duplicate: that N# is already in the
 * catalogue. not_hand_entered: the Type is already from Numista. not_found: no such Type.
 * numista_error, unusable and error: as for imports.
 */
export type LinkOutcome = "linked" | "duplicate" | "not_hand_entered" | "not_found" | "numista_error" | "unusable" | "error";

function createMetrics() {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });

  const metrics = {
    registry,
    httpRequestDuration: new Histogram({
      name: "coincollector_http_request_duration_seconds",
      help: "HTTP requests on the app's port, by method, route and status code.",
      labelNames: ["method", "route", "status"] as const,
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [registry],
    }),
    numistaRequests: new Counter({
      name: "coincollector_numista_requests_total",
      help: "Calls to Numista's API, by operation and outcome.",
      labelNames: ["operation", "outcome"] as const,
      registers: [registry],
    }),
    numistaRequestDuration: new Histogram({
      name: "coincollector_numista_request_duration_seconds",
      help: "How long calls to Numista's API took, by operation.",
      labelNames: ["operation"] as const,
      buckets: [0.1, 0.25, 0.5, 1, 2.5, 5, 10, 15],
      registers: [registry],
    }),
    numistaQuotaLimit: new Gauge({
      name: "coincollector_numista_quota_limit",
      help: "Numista requests allowed per calendar month.",
      registers: [registry],
      collect() {
        this.set(numistaMonthlyQuota());
      },
    }),
    numistaQuotaUsed: new Gauge({
      name: "coincollector_numista_quota_used",
      help: "Numista requests used this calendar month (UTC), counted in the database so restarts don't lose them.",
      registers: [registry],
      // Read from the database at each scrape.
      async collect() {
        try {
          this.set(await numistaRequestsThisMonth());
        } catch (error) {
          // The scrape still succeeds; the gauge keeps its last value. Readiness reports the database.
          log.warn("Couldn't read this month's Numista usage", { error });
        }
      },
    }),
    numistaImports: new Counter({
      name: "coincollector_numista_imports_total",
      help: "Type imports from Numista, by outcome.",
      labelNames: ["outcome"] as const,
      registers: [registry],
    }),
    numistaRefreshes: new Counter({
      name: "coincollector_numista_refreshes_total",
      help: "Refreshes of imported Types from Numista, by outcome.",
      labelNames: ["outcome"] as const,
      registers: [registry],
    }),
    numistaLinks: new Counter({
      name: "coincollector_numista_links_total",
      help: "Links of hand-entered Types to Numista, by outcome.",
      labelNames: ["outcome"] as const,
      registers: [registry],
    }),
  };

  // Series that exist from the start, so dashboards and alerts see zeros rather than nothing.
  for (const outcome of ["imported", "duplicate", "numista_error", "unusable", "error"] satisfies ImportOutcome[]) {
    metrics.numistaImports.inc({ outcome }, 0);
  }
  const refreshOutcomes: RefreshOutcome[] = ["refreshed", "not_numista", "not_found", "numista_error", "unusable", "error"];
  for (const outcome of refreshOutcomes) metrics.numistaRefreshes.inc({ outcome }, 0);
  const linkOutcomes: LinkOutcome[] = ["linked", "duplicate", "not_hand_entered", "not_found", "numista_error", "unusable", "error"];
  for (const outcome of linkOutcomes) metrics.numistaLinks.inc({ outcome }, 0);
  return metrics;
}

/** The monthly quota: NUMISTA_MONTHLY_QUOTA if set to a positive whole number, else 2,000. */
export function numistaMonthlyQuota(): number {
  const configured = Number(process.env.NUMISTA_MONTHLY_QUOTA);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : DEFAULT_NUMISTA_MONTHLY_QUOTA;
}

// One set per process, kept on globalThis: Next.js bundles instrumentation and the routes
// separately, and two copies would each count half the story.
const metricsKey = Symbol.for("coincollector.metrics");
const global = globalThis as { [metricsKey]?: ReturnType<typeof createMetrics> };

export function metrics() {
  return (global[metricsKey] ??= createMetrics());
}

/** The metrics in Prometheus's text format, with its content type. */
export async function scrape(): Promise<{ contentType: string; body: string }> {
  const { registry } = metrics();
  return { contentType: registry.contentType, body: await registry.metrics() };
}
