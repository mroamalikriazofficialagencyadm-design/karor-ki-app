/**
 * Health Checker — polls registered server_configs rows, updates health status,
 * and fires auto-failover when the primary has 3 consecutive failures.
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

interface ServerRow {
  id:                  number;
  name:                string;
  url:                 string;
  role:                string;
  is_active:           boolean;
  consecutive_failures: number;
}

// ── Single server probe ────────────────────────────────────────────────────────

export async function probeServer(url: string): Promise<{
  status:        "online" | "degraded" | "offline";
  responseTimeMs: number;
  error?:        string;
}> {
  if (!url || url.trim() === "") {
    return { status: "offline", responseTimeMs: 0, error: "No URL configured" };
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

// ── Check all servers + apply failover ────────────────────────────────────────

export async function runHealthChecks(): Promise<void> {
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
  const updatedCache: ServerHealthEntry[] = [];

  for (const server of rows) {
    const { status, responseTimeMs, error } = await probeServer(server.url);

    const newFailures = status === "offline"
      ? server.consecutive_failures + 1
      : 0;

    try {
      await pool.query(
        `UPDATE server_configs
         SET health_status        = $1,
             response_time_ms     = $2,
             consecutive_failures = $3,
             last_check_at        = NOW(),
             updated_at           = NOW()
         WHERE id = $4`,
        [status, responseTimeMs, newFailures, server.id],
      );
    } catch (e) {
      logger.warn({ err: e, serverId: server.id }, "health-checker: update failed");
    }

    logger.info(
      { server: server.name, status, responseTimeMs, error },
      "health-checker: probe result",
    );

    // Populate in-memory cache entry
    updatedCache.push({
      id:               server.id,
      name:             server.name,
      url:              server.url,
      role:             server.role,
      isActive:         server.is_active,
      status,
      responseTimeMs,
      consecutiveFails: newFailures,
      lastCheckedAt:    checkedAt,
    });

    // ── Auto-failover ──────────────────────────────────────────────────────
    if (
      server.role === "primary" &&
      server.is_active &&
      newFailures >= FAILOVER_AFTER
    ) {
      await triggerFailover(server, rows);
    }
  }

  // Commit cache after all probes are done
  _serverCache   = updatedCache;
  _lastCheckedAt = checkedAt;
}

// ── Promote backup → active ───────────────────────────────────────────────────

async function triggerFailover(
  failedPrimary: ServerRow,
  allServers:    ServerRow[],
): Promise<void> {
  const backup = allServers.find(
    s => s.role === "backup" && s.id !== failedPrimary.id,
  );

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
    // Deactivate primary, activate backup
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

// ── In-memory status cache (for fast admin widget reads) ───────────────────────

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
  servers:        ServerHealthEntry[];
  lastCheckedAt:  string | null;
  intervalMs:     number;
} {
  return {
    servers:       _serverCache,
    lastCheckedAt: _lastCheckedAt,
    intervalMs:    CHECK_INTERVAL_MS,
  };
}

// ── Start background scheduler ─────────────────────────────────────────────────

let _started = false;
export function startHealthChecker(): void {
  if (_started) return;
  _started = true;

  // Initial check 15 s after boot (let everything settle first)
  setTimeout(() => { void runHealthChecks(); }, 15_000);

  // Then every CHECK_INTERVAL_MS
  setInterval(() => { void runHealthChecks(); }, CHECK_INTERVAL_MS);

  logger.info({ intervalMs: CHECK_INTERVAL_MS }, "HealthMonitor: started — probing every 2 min with auto-failover");
}
