/**
 * Health Checker — polls registered server_configs rows, updates health status,
 * and fires auto-failover when the primary has 3 consecutive failures.
 *
 * Scalability design:
 *  • All server probes run in parallel (Promise.allSettled) — adding 100 servers
 *    costs the same wall-clock time as adding 1.
 *  • Exponential backoff: offline servers are probed less aggressively over time
 *    to avoid log flooding when a node is intentionally down.
 *  • Empty-URL servers are marked "unconfigured" — failures are NEVER incremented.
 *  • Failover logic supports N primary/backup nodes — not limited to 2 servers.
 *
 * Call `startHealthChecker()` once at server boot.
 * Call `runHealthChecks()` to trigger an immediate check (used by the admin API).
 */
import { pool } from "@workspace/db";
import { logger } from "./logger.js";
import { fireNotification } from "./notify.js";

const CHECK_INTERVAL_MS     = 2 * 60_000; // every 2 minutes
const TIMEOUT_MS            = 5_000;      // 5 s per probe
const DEGRADED_THRESHOLD_MS = 2_000;      // >2 s = degraded
const FAILOVER_AFTER        = 3;          // consecutive failures before promotion

// Exponential backoff: skip probing an offline server every N checks
// Failure count → skip ratio (probe 1-in-N times)
const BACKOFF_TABLE: Array<{ minFails: number; probeEvery: number }> = [
  { minFails: 0,  probeEvery: 1  }, // always probe when healthy / first few failures
  { minFails: 5,  probeEvery: 2  }, // probe every other check
  { minFails: 20, probeEvery: 4  }, // probe every 4th check (~8 min)
  { minFails: 60, probeEvery: 8  }, // probe every 8th check (~16 min)
];

/** How many global probe cycles have run — used for backoff modulo. */
let _probeGeneration = 0;

function shouldSkipDueToBackoff(consecutiveFails: number): boolean {
  const rule = [...BACKOFF_TABLE]
    .reverse()
    .find(r => consecutiveFails >= r.minFails);
  const every = rule?.probeEvery ?? 1;
  return every > 1 && (_probeGeneration % every !== 0);
}

interface ServerRow {
  id:                  number;
  name:                string;
  url:                 string;
  role:                string;
  is_active:           boolean;
  consecutive_failures: number;
}

// ── Single server probe ─────────────────────────────────────────────────────

export async function probeServer(url: string): Promise<{
  status:         "online" | "degraded" | "offline" | "unconfigured";
  responseTimeMs: number;
  error?:         string;
}> {
  // Blank URL → unconfigured, never increment failures
  if (!url || url.trim() === "") {
    return { status: "unconfigured" as const, responseTimeMs: 0, error: "No URL configured — set a backup URL in the Infrastructure panel" };
  }

  // Resolve relative paths against the local proxy
  const resolvedUrl = url.startsWith("/")
    ? `http://localhost:80${url}`
    : url;

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const res = await fetch(resolvedUrl, {
      method: "GET",
      signal: controller.signal,
      headers: { "User-Agent": "KarorHealthChecker/1.0" },
    });
    clearTimeout(timer);
    const responseTimeMs = Date.now() - start;

    if (!res.ok) {
      return { status: "degraded", responseTimeMs, error: `HTTP ${res.status}` };
    }
    return {
      status: responseTimeMs > DEGRADED_THRESHOLD_MS ? "degraded" : "online",
      responseTimeMs,
    };
  } catch (err) {
    const responseTimeMs = Date.now() - start;
    const error = err instanceof Error ? err.message : String(err);
    return { status: "offline", responseTimeMs, error };
  }
}

// ── Check all servers in parallel + apply failover ─────────────────────────

export async function runHealthChecks(): Promise<void> {
  _probeGeneration++;

  let rows: ServerRow[];
  try {
    const result = await pool.query<ServerRow>(
      `SELECT id, name, url, role, is_active, consecutive_failures
       FROM server_configs ORDER BY id`,
    );
    rows = result.rows;
  } catch (err) {
    logger.warn({ err }, "health-checker: could not read server_configs");
    return;
  }

  const checkedAt = new Date().toISOString();

  // ── Probe all servers in parallel ──────────────────────────────────────
  const probeResults = await Promise.allSettled(
    rows.map(async (server) => {
      // Apply exponential backoff for long-offline servers
      if (shouldSkipDueToBackoff(server.consecutive_failures)) {
        logger.debug(
          { server: server.name, consecutiveFails: server.consecutive_failures, gen: _probeGeneration },
          "health-checker: skipping probe (backoff)",
        );
        return { server, skipped: true as const, status: null, responseTimeMs: 0, error: undefined };
      }

      const { status, responseTimeMs, error } = await probeServer(server.url);
      return { server, skipped: false as const, status, responseTimeMs, error };
    }),
  );

  const updatedCache: ServerHealthEntry[] = [];

  for (const result of probeResults) {
    if (result.status !== "fulfilled") continue;
    const { server, skipped, status, responseTimeMs } = result.value;

    if (skipped) {
      // Keep existing cache entry unchanged
      const existing = _serverCache.find(c => c.id === server.id);
      if (existing) updatedCache.push(existing);
      continue;
    }

    // "unconfigured" → never increment failures, store as "offline" in DB for compat
    const isUnconfigured = status === "unconfigured";
    const dbStatus       = isUnconfigured ? "offline" : (status ?? "offline");
    const newFailures    = (status === "offline" && !isUnconfigured)
      ? server.consecutive_failures + 1
      : server.consecutive_failures; // don't reset on unconfigured, don't increment

    // Only reset failures on genuinely online/degraded
    const resetFailures = (status === "online" || status === "degraded") ? 0 : newFailures;

    try {
      await pool.query(
        `UPDATE server_configs
         SET health_status        = $1,
             response_time_ms     = $2,
             consecutive_failures = $3,
             last_check_at        = NOW(),
             updated_at           = NOW()
         WHERE id = $4`,
        [dbStatus, responseTimeMs, resetFailures, server.id],
      );
    } catch (e) {
      logger.warn({ err: e, serverId: server.id }, "health-checker: DB update failed");
    }

    logger.info(
      { server: server.name, status, responseTimeMs, consecutiveFails: resetFailures },
      "health-checker: probe result",
    );

    updatedCache.push({
      id:               server.id,
      name:             server.name,
      url:              server.url,
      role:             server.role,
      isActive:         server.is_active,
      status:           isUnconfigured ? "unknown" : (status as ServerHealthEntry["status"] ?? "offline"),
      responseTimeMs:   responseTimeMs ?? 0,
      consecutiveFails: resetFailures,
      lastCheckedAt:    checkedAt,
    });

    // ── Auto-failover: trigger only for genuine offline (not unconfigured) ──
    if (
      server.role === "primary" &&
      server.is_active &&
      status === "offline" &&
      !isUnconfigured &&
      resetFailures >= FAILOVER_AFTER
    ) {
      await triggerFailover(server, rows);
    }
  }

  _serverCache   = updatedCache;
  _lastCheckedAt = checkedAt;
}

// ── Promote best backup → active (supports N-server topologies) ────────────

async function triggerFailover(
  failedPrimary: ServerRow,
  allServers:    ServerRow[],
): Promise<void> {
  // Pick the backup with the fewest consecutive failures (best health)
  const backups = allServers
    .filter(s => s.role === "backup" && s.id !== failedPrimary.id)
    .sort((a, b) => a.consecutive_failures - b.consecutive_failures);

  const backup = backups[0];

  if (!backup) {
    logger.error({ primary: failedPrimary.name }, "health-checker: no backup to fail over to");
    void fireNotification(
      "system",
      "🚨 Primary Server Down — No Backup Available",
      `${failedPrimary.name} failed ${FAILOVER_AFTER}+ times and no backup is configured.`,
      { primaryId: failedPrimary.id, primaryName: failedPrimary.name },
    );
    return;
  }

  logger.warn(
    { primary: failedPrimary.name, backup: backup.name },
    "health-checker: auto-failover triggered",
  );

  try {
    await pool.query(
      `UPDATE server_configs SET is_active = FALSE WHERE id = $1`,
      [failedPrimary.id],
    );
    await pool.query(
      `UPDATE server_configs SET is_active = TRUE WHERE id = $1`,
      [backup.id],
    );

    void fireNotification(
      "system",
      "⚡ Auto-Failover: Switched to Backup Server",
      `Primary "${failedPrimary.name}" went offline after ${FAILOVER_AFTER} consecutive failures.\n` +
        `Traffic switched to backup: "${backup.name}" (${backup.url || "—"}).`,
      { primaryId: failedPrimary.id, backupId: backup.id },
    );
  } catch (err) {
    logger.error({ err }, "health-checker: failover DB update failed");
  }
}

// ── In-memory status cache (for fast admin widget reads) ───────────────────

export interface ServerHealthEntry {
  id:              number;
  name:            string;
  url:             string;
  role:            string;
  isActive:        boolean;
  status:          "online" | "degraded" | "offline" | "unknown";
  responseTimeMs:  number;
  consecutiveFails: number;
  lastCheckedAt:   string | null;
}

let _lastCheckedAt: string | null = null;
let _serverCache:   ServerHealthEntry[] = [];

export function getHealthCheckerStatus(): {
  servers:       ServerHealthEntry[];
  lastCheckedAt: string | null;
  intervalMs:    number;
  probeGeneration: number;
} {
  return {
    servers:         _serverCache,
    lastCheckedAt:   _lastCheckedAt,
    intervalMs:      CHECK_INTERVAL_MS,
    probeGeneration: _probeGeneration,
  };
}

// ── Start background scheduler ─────────────────────────────────────────────

let _started = false;
export function startHealthChecker(): void {
  if (_started) return;
  _started = true;

  // Initial check 15 s after boot (let everything settle first)
  setTimeout(() => { void runHealthChecks(); }, 15_000);

  // Then every CHECK_INTERVAL_MS
  setInterval(() => { void runHealthChecks(); }, CHECK_INTERVAL_MS);

  logger.info(
    { intervalMs: CHECK_INTERVAL_MS, backoffEnabled: true, parallelProbing: true },
    "HealthMonitor: started — parallel probing every 2 min, exponential backoff, auto-failover",
  );
}
