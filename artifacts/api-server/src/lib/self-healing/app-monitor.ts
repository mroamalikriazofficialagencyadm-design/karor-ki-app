/**
 * app-monitor.ts
 *
 * Automated HTTP health monitor for key API routes.
 *
 * On each run it pings a curated set of routes, measures latency, and
 * persists the result to app_health_log. Older rows are pruned to keep
 * the table to ≤ 500 entries.
 *
 * Routes checked:
 *   /api/health/live   — server liveness (always 200 if process is up)
 *   /api/health/ready  — DB readiness
 *   /api/videos/feed   — primary content feed (smoke test)
 *
 * Status classification:
 *   healthy  — HTTP 200, latency < 3 000 ms
 *   degraded — HTTP 200, latency ≥ 3 000 ms  OR  HTTP 4xx
 *   down     — HTTP 5xx, network error, or timeout
 */
import { db } from "@workspace/db";
import { appHealthLog } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "../logger.js";

const PING_TIMEOUT_MS = 10_000;
const MAX_LOG_ROWS    = 500;
const LATENCY_WARN_MS = 3_000;

interface RouteResult {
  name:      string;
  url:       string;
  status:    "healthy" | "degraded" | "down";
  latencyMs: number | null;
  httpCode:  number | null;
  error:     string | null;
}

function getBaseUrl(): string {
  const port = process.env["PORT"] ?? "8080";
  return `http://localhost:${port}`;
}

const ROUTES_TO_CHECK = [
  { name: "api-live",  path: "/api/health/live" },
  { name: "api-ready", path: "/api/health/ready" },
  { name: "api-feed",  path: "/api/videos/feed?regionCode=US&feedType=trending&maxResults=1" },
];

async function pingRoute(name: string, url: string): Promise<RouteResult> {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      signal:  AbortSignal.timeout(PING_TIMEOUT_MS),
      headers: { "User-Agent": "KarorHealthBot/1.0" },
    });
    const latencyMs = Date.now() - t0;

    if (!res.ok && res.status >= 500) {
      return { name, url, status: "down",     latencyMs, httpCode: res.status, error: `HTTP ${res.status}` };
    }
    if (!res.ok || latencyMs >= LATENCY_WARN_MS) {
      return { name, url, status: "degraded", latencyMs, httpCode: res.status, error: !res.ok ? `HTTP ${res.status}` : null };
    }
    return { name, url, status: "healthy",  latencyMs, httpCode: res.status, error: null };
  } catch (err: unknown) {
    const latencyMs = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    return { name, url, status: "down", latencyMs, httpCode: null, error: msg };
  }
}

/** Run one monitoring pass and return the results. Also persists to DB. */
export async function runAppHealthCheck(): Promise<RouteResult[]> {
  const base    = getBaseUrl();
  const results = await Promise.all(
    ROUTES_TO_CHECK.map((r) => pingRoute(r.name, `${base}${r.path}`))
  );

  // Persist to DB (fire-and-forget; don't let DB errors affect the return value)
  persistResults(results).catch((err) => logger.warn({ err }, "app_health_log insert failed"));

  // Log any non-healthy routes
  for (const r of results) {
    if (r.status !== "healthy") {
      logger.warn({ route: r.name, status: r.status, latencyMs: r.latencyMs, error: r.error },
        "App health check degraded/down");
    }
  }

  return results;
}

async function persistResults(results: RouteResult[]) {
  if (!results.length) return;

  const rows = results.map((r) => ({
    routeName:  r.name,
    url:        r.url,
    status:     r.status,
    latencyMs:  r.latencyMs,
    httpCode:   r.httpCode,
    error:      r.error,
  }));

  await db.insert(appHealthLog).values(rows);

  // Prune old rows — keep only the most recent MAX_LOG_ROWS
  await db.execute(
    sql`DELETE FROM app_health_log WHERE id NOT IN (
      SELECT id FROM app_health_log ORDER BY checked_at DESC LIMIT ${MAX_LOG_ROWS}
    )`
  );
}

/** Returns the latest result per route for the status API response. */
export async function getLatestAppHealth(): Promise<RouteResult[]> {
  try {
    const rows = await db.execute(
      sql`SELECT DISTINCT ON (route_name) route_name, url, status, latency_ms, http_code, error, checked_at
          FROM app_health_log
          ORDER BY route_name, checked_at DESC`
    );
    return (rows.rows as Array<Record<string, unknown>>).map((r) => ({
      name:      String(r["route_name"] ?? ""),
      url:       String(r["url"] ?? ""),
      status:    (r["status"] as "healthy" | "degraded" | "down") ?? "unknown",
      latencyMs: r["latency_ms"] != null ? Number(r["latency_ms"]) : null,
      httpCode:  r["http_code"]  != null ? Number(r["http_code"])  : null,
      error:     r["error"] != null ? String(r["error"]) : null,
    }));
  } catch {
    return [];
  }
}
