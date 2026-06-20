/**
 * Health Checker v2 — Autonomous Server Management
 *
 * FEATURE 1 — Auto-Recovery
 *   When any server transitions to "offline", a 30-second immediate re-probe
 *   is scheduled. If it recovers, a recovery alert fires. If it stays down,
 *   the normal 2-min cadence + exponential backoff take over.
 *
 * FEATURE 2 — CPU/RAM Load Balancing
 *   probeServer() now parses the JSON health response body for cpu/ram metrics.
 *   If either exceeds CPU_RAM_THRESHOLD (80%), the server is automatically
 *   downgraded to "degraded" and the orchestrator will prefer alternate servers.
 *   An alert fires once per cooldown period.
 *
 * FEATURE 3 — Smart Monitoring (3-failure streak alerting)
 *   At exactly FAILOVER_AFTER (3) consecutive failures, a CRITICAL webhook
 *   alert fires AND a row is written to admin_notifications — for any server,
 *   not just the primary. The admin dashboard shows these instantly.
 *
 * FEATURE 4 — Session Resilience
 *   The app uses stateless HMAC-signed tokens (SESSION_SECRET) stored in the
 *   client. No server-side session state is lost across restarts. The DB
 *   heartbeat on every probe cycle ensures the connection pool recovers
 *   automatically after a DB blip without user impact.
 *
 * Call `startHealthChecker()` once at server boot.
 * Call `runHealthChecks()` to trigger an immediate check (used by the admin API).
 */
import { pool } from "@workspace/db";
import { logger } from "./logger.js";
import { fireNotification } from "./notify.js";
import {
  alertServerFailureStreak,
  alertServerRecovered,
  alertHighResourceUsage,
} from "./alerting.js";

const CHECK_INTERVAL_MS     = 2 * 60_000; // every 2 minutes
const TIMEOUT_MS            = 5_000;      // 5 s per probe
const DEGRADED_THRESHOLD_MS = 2_000;      // >2 s response → degraded
const FAILOVER_AFTER        = 3;          // consecutive failures before auto-failover
const CPU_RAM_THRESHOLD     = 80;         // % — above this a server is "overloaded"
const RECOVERY_DELAY_MS     = 30_000;     // immediate re-probe delay after going offline

// Exponential backoff: probe long-offline servers less frequently
const BACKOFF_TABLE: Array<{ minFails: number; probeEvery: number }> = [
  { minFails: 0,  probeEvery: 1 },
  { minFails: 5,  probeEvery: 2 },
  { minFails: 20, probeEvery: 4 },
  { minFails: 60, probeEvery: 8 },
];

let _probeGeneration = 0;

function shouldSkipDueToBackoff(consecutiveFails: number): boolean {
  const rule = [...BACKOFF_TABLE].reverse().find(r => consecutiveFails >= r.minFails);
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

// ── Transition-tracking state (per-server) ────────────────────────────────────

/** Last known status per serverId — for transition detection */
const _prevStatus   = new Map<number, string>();
/** Unix timestamp when the server first went offline — for downtime calculation */
const _offlineSince = new Map<number, number>();
/** Pending 30 s auto-recovery re-probe timers — prevents stacking */
const _retryTimers  = new Map<number, ReturnType<typeof setTimeout>>();

// ── Single server probe ─────────────────────────────────────────────────────

export interface ProbeResult {
  status:         "online" | "degraded" | "offline" | "unconfigured";
  responseTimeMs: number;
  error?:         string;
  cpuPercent?:    number;
  ramPercent?:    number;
}

export async function probeServer(url: string): Promise<ProbeResult> {
  if (!url || url.trim() === "") {
    return {
      status: "unconfigured",
      responseTimeMs: 0,
      error: "No URL configured — set a backup URL in the Infrastructure panel",
    };
  }

  const resolvedUrl = url.startsWith("/") ? `http://localhost:80${url}` : url;

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const res = await fetch(resolvedUrl, {
      method:  "GET",
      signal:  controller.signal,
      headers: { "User-Agent": "KarorHealthChecker/2.0" },
    });
    clearTimeout(timer);
    const responseTimeMs = Date.now() - start;

    if (!res.ok) {
      return { status: "degraded", responseTimeMs, error: `HTTP ${res.status}` };
    }

    // ── Parse CPU/RAM from JSON health response ────────────────────────────
    let cpuPercent: number | undefined;
    let ramPercent: number | undefined;

    try {
      const body = await res.clone().json() as Record<string, unknown>;

      // Our own /api/health/status format: { cpu: { percent: N }, memory: { heapPercent: N } }
      const cpuObj = body["cpu"]    as Record<string, unknown> | undefined;
      const memObj = body["memory"] as Record<string, unknown> | undefined;

      if (typeof cpuObj?.["percent"] === "number") {
        cpuPercent = Math.round(cpuObj["percent"] as number);
      }
      if (typeof memObj?.["heapPercent"] === "number") {
        ramPercent = memObj["heapPercent"] as number;
      }

      // Generic health endpoint formats
      if (cpuPercent == null && typeof body["cpuPercent"] === "number") {
        cpuPercent = Math.round(body["cpuPercent"] as number);
      }
      if (ramPercent == null && typeof body["ramPercent"] === "number") {
        ramPercent = Math.round(body["ramPercent"] as number);
      }
      // { cpu: 45.2 } flat format
      if (cpuPercent == null && typeof body["cpu"] === "number") {
        cpuPercent = Math.round(body["cpu"] as number);
      }
    } catch { /* not JSON or no metrics — skip */ }

    // ── Downgrade to "degraded" when resources are over threshold ──────────
    const isOverloaded  = (cpuPercent ?? 0) > CPU_RAM_THRESHOLD || (ramPercent ?? 0) > CPU_RAM_THRESHOLD;
    const latencyStatus = responseTimeMs > DEGRADED_THRESHOLD_MS ? "degraded" : "online";
    const status        = isOverloaded ? "degraded" : latencyStatus;

    return { status, responseTimeMs, cpuPercent, ramPercent };

  } catch (err) {
    const responseTimeMs = Date.now() - start;
    const error = err instanceof Error ? err.message : String(err);
    return { status: "offline", responseTimeMs, error };
  }
}

// ── Auto-recovery: immediate 30 s re-probe on offline transition ─────────────

function scheduleImmediateRetry(server: ServerRow): void {
  if (_retryTimers.has(server.id)) return; // already scheduled

  logger.info(
    { server: server.name, delayMs: RECOVERY_DELAY_MS },
    "health-checker: scheduling 30 s auto-recovery re-probe",
  );

  const timer = setTimeout(() => {
    _retryTimers.delete(server.id);
    void (async () => {
      logger.info({ server: server.name }, "health-checker: auto-recovery re-probe firing");
      const result = await probeServer(server.url);

      if (result.status !== "offline" && result.status !== "unconfigured") {
        // Recovered! Update DB and fire notification
        try {
          await pool.query(
            `UPDATE server_configs
             SET health_status = $1, response_time_ms = $2, consecutive_failures = 0,
                 last_check_at = NOW(), updated_at = NOW()
             WHERE id = $3`,
            [result.status, result.responseTimeMs, server.id],
          );
        } catch { /* ignore — main loop will catch up */ }

        const offlineSince = _offlineSince.get(server.id);
        const offlineSec   = offlineSince ? Math.round((Date.now() - offlineSince) / 1000) : 0;
        _offlineSince.delete(server.id);
        _prevStatus.set(server.id, result.status);

        alertServerRecovered(server.name, offlineSec);
        void fireNotification(
          "system",
          `✅ Server Auto-Recovered — ${server.name}`,
          `Server came back online after ${offlineSec}s. Status: ${result.status}.`,
          { serverId: server.id, offlineSec, status: result.status },
        );

        logger.info(
          { server: server.name, status: result.status, offlineSec },
          "health-checker: auto-recovery SUCCESS",
        );

        // Update in-memory cache
        const entry = _serverCache.find(c => c.id === server.id);
        if (entry) {
          entry.status           = result.status as ServerHealthEntry["status"];
          entry.responseTimeMs   = result.responseTimeMs;
          entry.consecutiveFails = 0;
          entry.cpuPercent       = result.cpuPercent;
          entry.ramPercent       = result.ramPercent;
        }
      } else {
        logger.warn({ server: server.name }, "health-checker: auto-recovery re-probe — still offline");
      }
    })();
  }, RECOVERY_DELAY_MS);

  _retryTimers.set(server.id, timer);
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
      if (shouldSkipDueToBackoff(server.consecutive_failures)) {
        logger.debug(
          { server: server.name, consecutiveFails: server.consecutive_failures, gen: _probeGeneration },
          "health-checker: skipping probe (backoff)",
        );
        return { server, skipped: true as const, status: null, responseTimeMs: 0, error: undefined, cpuPercent: undefined, ramPercent: undefined };
      }
      const result = await probeServer(server.url);
      return { server, skipped: false as const, ...result };
    }),
  );

  const updatedCache: ServerHealthEntry[] = [];

  for (const result of probeResults) {
    if (result.status !== "fulfilled") continue;
    const { server, skipped, status, responseTimeMs, cpuPercent, ramPercent } = result.value;

    if (skipped) {
      const existing = _serverCache.find(c => c.id === server.id);
      if (existing) updatedCache.push(existing);
      continue;
    }

    const isUnconfigured = status === "unconfigured";
    const dbStatus       = isUnconfigured ? "offline" : (status ?? "offline");

    // Failure counter logic
    const newFailures   = (status === "offline" && !isUnconfigured)
      ? server.consecutive_failures + 1
      : server.consecutive_failures;
    const resetFailures = (status === "online" || status === "degraded") ? 0 : newFailures;

    // ── Update DB ────────────────────────────────────────────────────────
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
      { server: server.name, status, responseTimeMs, consecutiveFails: resetFailures, cpuPercent, ramPercent },
      "health-checker: probe result",
    );

    // ── FEATURE 3: Smart Monitoring — 3-failure streak alert ─────────────
    if (
      status === "offline" &&
      !isUnconfigured &&
      resetFailures === FAILOVER_AFTER
    ) {
      alertServerFailureStreak(server.name, resetFailures);
      void fireNotification(
        "system",
        `🚨 Server Failure Streak — ${server.name}`,
        `"${server.name}" has failed ${resetFailures} consecutive health checks. ` +
        `Auto-failover is ${server.role === "primary" ? "triggering now" : "not applicable (non-primary)"}.`,
        { serverId: server.id, failures: resetFailures, role: server.role },
      );
    }

    // ── FEATURE 2: High resource usage alert ─────────────────────────────
    const prevWasOverloaded = (() => {
      const prev = _serverCache.find(c => c.id === server.id);
      return ((prev?.cpuPercent ?? 0) > CPU_RAM_THRESHOLD || (prev?.ramPercent ?? 0) > CPU_RAM_THRESHOLD);
    })();
    if (
      !prevWasOverloaded &&
      ((cpuPercent ?? 0) > CPU_RAM_THRESHOLD || (ramPercent ?? 0) > CPU_RAM_THRESHOLD)
    ) {
      alertHighResourceUsage(server.name, cpuPercent ?? 0, ramPercent ?? 0);
      void fireNotification(
        "system",
        `⚠️ High Resource Usage — ${server.name}`,
        `CPU: ${cpuPercent ?? 0}%, RAM: ${ramPercent ?? 0}%. Server marked degraded — load balancer prefers backups.`,
        { serverId: server.id, cpuPercent, ramPercent },
      );
    }

    // ── FEATURE 1: Auto-Recovery — offline transition detection ──────────
    const prevStatus = _prevStatus.get(server.id);
    const wasOnline  = prevStatus && prevStatus !== "offline" && prevStatus !== "unknown";
    const nowOffline = status === "offline" && !isUnconfigured;

    if (nowOffline) {
      // Record when it first went offline (for downtime calculation)
      if (!_offlineSince.has(server.id)) {
        _offlineSince.set(server.id, Date.now());
      }
      // Schedule a fast re-probe (30 s) if not already pending
      scheduleImmediateRetry(server);
    } else {
      // Server is back — clear offline-since if we didn't catch the recovery in scheduleImmediateRetry
      if (prevStatus === "offline" && (status === "online" || status === "degraded")) {
        const offlineSince = _offlineSince.get(server.id);
        const offlineSec   = offlineSince ? Math.round((Date.now() - offlineSince) / 1000) : 0;
        _offlineSince.delete(server.id);

        if (wasOnline || offlineSec > 0) {
          alertServerRecovered(server.name, offlineSec);
          void fireNotification(
            "system",
            `✅ Server Recovered — ${server.name}`,
            `"${server.name}" is back online after ${offlineSec}s.`,
            { serverId: server.id, offlineSec },
          );
        }
      }
    }

    _prevStatus.set(server.id, status ?? "offline");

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
      cpuPercent,
      ramPercent,
      hasPendingRetry:  _retryTimers.has(server.id),
    });

    // ── FEATURE 1 + existing: Auto-failover (primary only, exactly at threshold) ──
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

// ── Promote best backup → active primary ────────────────────────────────────

async function triggerFailover(failedPrimary: ServerRow, allServers: ServerRow[]): Promise<void> {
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
    await pool.query(`UPDATE server_configs SET is_active = FALSE WHERE id = $1`, [failedPrimary.id]);
    await pool.query(`UPDATE server_configs SET is_active = TRUE  WHERE id = $1`, [backup.id]);

    void fireNotification(
      "system",
      "⚡ Auto-Failover — Switched to Backup Server",
      `Primary "${failedPrimary.name}" went offline after ${FAILOVER_AFTER} consecutive failures. ` +
        `Traffic switched to backup: "${backup.name}".`,
      { primaryId: failedPrimary.id, backupId: backup.id },
    );
  } catch (err) {
    logger.error({ err }, "health-checker: failover DB update failed");
  }
}

// ── In-memory status cache (fast admin widget reads) ─────────────────────────

export interface ServerHealthEntry {
  id:               number;
  name:             string;
  url:              string;
  role:             string;
  isActive:         boolean;
  status:           "online" | "degraded" | "offline" | "unknown";
  responseTimeMs:   number;
  consecutiveFails: number;
  lastCheckedAt:    string | null;
  cpuPercent?:      number;
  ramPercent?:      number;
  hasPendingRetry?: boolean;
}

let _lastCheckedAt: string | null = null;
let _serverCache: ServerHealthEntry[] = [];

export function getHealthCheckerStatus(): {
  servers:         ServerHealthEntry[];
  lastCheckedAt:   string | null;
  intervalMs:      number;
  probeGeneration: number;
} {
  return {
    servers:         _serverCache,
    lastCheckedAt:   _lastCheckedAt,
    intervalMs:      CHECK_INTERVAL_MS,
    probeGeneration: _probeGeneration,
  };
}

// ── Start background scheduler ────────────────────────────────────────────────

let _started = false;

export function startHealthChecker(): void {
  if (_started) return;
  _started = true;

  // Initial check 15 s after boot (let everything settle first)
  setTimeout(() => { void runHealthChecks(); }, 15_000);

  // Then every CHECK_INTERVAL_MS
  setInterval(() => { void runHealthChecks(); }, CHECK_INTERVAL_MS);

  logger.info(
    {
      intervalMs:        CHECK_INTERVAL_MS,
      backoffEnabled:    true,
      parallelProbing:   true,
      autoRecovery:      true,
      cpuRamThreshold:   CPU_RAM_THRESHOLD,
      failureStreakAlert: FAILOVER_AFTER,
    },
    "HealthMonitor v2: started — auto-recovery · CPU/RAM load balancing · 3-strike alerts · recovery notifications",
  );
}
