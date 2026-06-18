/**
 * Health Check Routes — for load balancers and monitoring
 *
 * GET /api/healthz          — basic status (legacy, kept for compatibility)
 * GET /api/health/live      — liveness probe: is the process alive? (always 200)
 * GET /api/health/ready     — readiness probe: can we serve traffic? (DB check)
 * GET /api/health/status    — full diagnostic status (cache, uptime, memory, coalescer)
 *
 * Load balancer configuration:
 *   • Liveness:  GET /api/health/live  → 200 = keep running, 5xx = restart pod
 *   • Readiness: GET /api/health/ready → 200 = send traffic, 5xx = drain instance
 *
 * Three-probe patterns compatible with Kubernetes, AWS ALB, GCP,
 * Nginx upstream health checks, and HAProxy.
 */
import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import { cache } from "../lib/cache.js";
import { coalescerStats } from "../lib/request-coalescer.js";
import { selfHealingState } from "../lib/self-healing/scheduler.js";
import { getLatestAppHealth } from "../lib/self-healing/app-monitor.js";

const router: IRouter = Router();

const START_TIME = Date.now();

// ── GET /api/healthz — legacy simple check ────────────────────────────────────
router.get("/healthz", (_req, res) => {
  res.json({
    status: "ok",
    uptime: Math.floor((Date.now() - START_TIME) / 1000),
  });
});

// ── GET /api/health/live — liveness probe ─────────────────────────────────────
// Always returns 200 as long as the Node.js process is running.
// Used by: Kubernetes livenessProbe, AWS ALB health check, Nginx upstream_check.
// Do NOT run DB queries here — that's the readiness probe's job.
router.get("/health/live", (_req, res) => {
  res.status(200).json({
    status: "alive",
    pid:    process.pid,
    uptime: Math.floor((Date.now() - START_TIME) / 1000),
    time:   new Date().toISOString(),
  });
});

// ── GET /api/health/ready — readiness probe ───────────────────────────────────
// Returns 200 only when the server can serve traffic (DB reachable).
// Load balancer must NOT route traffic to instances returning 5xx here.
// Kubernetes: readinessProbe. AWS ALB: targetGroup health check.
router.get("/health/ready", async (_req, res) => {
  try {
    const dbStart = Date.now();
    await pool.query("SELECT 1");
    const dbLatencyMs = Date.now() - dbStart;

    res.status(200).json({
      status:      "ready",
      db:          "ok",
      dbLatencyMs,
      cacheSize:   cache.size(),
      uptime:      Math.floor((Date.now() - START_TIME) / 1000),
      time:        new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: "not_ready",
      db:     "unavailable",
      error:  err instanceof Error ? err.message : "DB connection failed",
      time:   new Date().toISOString(),
    });
  }
});

// ── GET /api/health/status — full diagnostic ──────────────────────────────────
// Detailed status for monitoring dashboards (Datadog, Grafana, etc.).
// Not used by load balancers — intentionally verbose.

// CPU usage sampler: compare two snapshots 500ms apart for a real percentage.
async function sampleCpuPercent(): Promise<number> {
  const t0 = process.cpuUsage();
  const wall0 = Date.now();
  await new Promise(r => setTimeout(r, 500));
  const t1 = process.cpuUsage(t0);
  const wallMs = Date.now() - wall0;
  // user + sys microseconds consumed in wallMs milliseconds of real time
  const cpuMs = (t1.user + t1.system) / 1000;
  return Math.min(100, Math.round((cpuMs / wallMs) * 100));
}

router.get("/health/status", async (_req, res) => {
  const mem  = process.memoryUsage();
  const toMB = (b: number) => `${(b / 1_048_576).toFixed(1)} MB`;
  const toMBRaw = (b: number) => parseFloat((b / 1_048_576).toFixed(1));

  // Run DB check and CPU sample in parallel
  const [dbResult, cpuPercent] = await Promise.all([
    (async () => {
      try {
        const t0 = Date.now();
        await pool.query("SELECT 1");
        return { status: "ok", latencyMs: Date.now() - t0 };
      } catch {
        return { status: "error", latencyMs: null };
      }
    })(),
    sampleCpuPercent(),
  ]);

  res.json({
    status:      dbResult.status === "ok" ? "healthy" : "degraded",
    version:     process.env["npm_package_version"] ?? "unknown",
    nodeVersion: process.version,
    uptime: {
      seconds: Math.floor((Date.now() - START_TIME) / 1000),
      human:   formatUptime(Date.now() - START_TIME),
    },
    database: {
      status:      dbResult.status,
      latencyMs:   dbResult.latencyMs,
      poolTotal:   pool.totalCount,
      poolIdle:    pool.idleCount,
      poolWaiting: pool.waitingCount,
      poolMax:     20,
    },
    cache:     cache.stats(),
    coalescer: coalescerStats(),
    memory: {
      rss:           toMB(mem.rss),
      rssRaw:        toMBRaw(mem.rss),
      heapUsed:      toMB(mem.heapUsed),
      heapUsedRaw:   toMBRaw(mem.heapUsed),
      heapTotal:     toMB(mem.heapTotal),
      heapTotalRaw:  toMBRaw(mem.heapTotal),
      external:      toMB(mem.external),
      heapPercent:   Math.round((mem.heapUsed / mem.heapTotal) * 100),
    },
    cpu: {
      percent:    cpuPercent,
      cores:      1,
    },
    time: new Date().toISOString(),
  });
});

// ── GET /api/health/self-healing — self-healing monitor status ───────────────
router.get("/health/self-healing", async (_req, res) => {
  const appRoutes = await getLatestAppHealth().catch(() => selfHealingState.appRoutes.map((r) => ({
    name: r.name, url: "", status: r.status, latencyMs: r.latencyMs, httpCode: null, error: null,
  })));

  const overallStatus = (() => {
    if (selfHealingState.videosInactive > selfHealingState.videosTotal * 0.3) return "critical";
    if (appRoutes.some((r) => r.status === "down"))     return "degraded";
    if (appRoutes.some((r) => r.status === "degraded")) return "degraded";
    return "healthy";
  })();

  res.json({
    status: overallStatus,
    selfHealing: {
      started:          selfHealingState.started,
      lastVideoCheckAt: selfHealingState.lastVideoCheckAt?.toISOString() ?? null,
      lastAppCheckAt:   selfHealingState.lastAppCheckAt?.toISOString()   ?? null,
    },
    videos: {
      total:    selfHealingState.videosTotal,
      active:   selfHealingState.videosActive,
      inactive: selfHealingState.videosInactive,
      replaced: selfHealingState.videosReplaced,
    },
    appRoutes: appRoutes.map((r) => ({
      name:      r.name,
      status:    r.status,
      latencyMs: r.latencyMs,
      httpCode:  r.httpCode,
    })),
    recentEvents: selfHealingState.recentEvents.slice(0, 20).map((e) => ({
      type:  e.type,
      label: e.label,
      at:    e.at.toISOString(),
    })),
    time: new Date().toISOString(),
  });
});

function formatUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

export default router;
