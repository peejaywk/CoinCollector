import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { json, problem } from "@/lib/http";
import { scrape } from "@/observability/metrics";

// The internal port's endpoints: health and Prometheus metrics (ADR 0007). They skip the
// Access check, so they're served only on the internal port, never on the app's port that the
// Cloudflare Tunnel routes to. Only things inside the cluster (the kubelet's probes, Prometheus)
// can reach them.

/** Liveness: the process is up and serving requests. Deliberately ignores the database. */
function live() {
  return json({ status: "ok" });
}

/** Readiness: the app can reach its database, so it can serve real traffic. */
async function ready() {
  try {
    await getDb().execute(sql`select 1`);
    return json({ status: "ok", checks: { database: "ok" } });
  } catch {
    return json({ status: "unavailable", checks: { database: "unreachable" } }, 503);
  }
}

/** Prometheus metrics, scraped through the ServiceMonitor in deploy/base. */
async function prometheusMetrics() {
  const { contentType, body } = await scrape();
  return new Response(body, { headers: { "content-type": contentType } });
}

const routes: Record<string, () => Response | Promise<Response>> = {
  "/api/health/live": live,
  "/api/health/ready": ready,
  "/metrics": prometheusMetrics,
};

export async function handleInternal(request: Request): Promise<Response> {
  const route = routes[new URL(request.url).pathname];
  if (!route) return problem(404, "Not found");
  if (request.method !== "GET" && request.method !== "HEAD") return problem(405, "Method not allowed");
  return route();
}
