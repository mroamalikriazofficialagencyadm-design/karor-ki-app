/**
 * Resource Monitor — hourly check against free-tier limits.
 *
 * Fires admin_notifications when DB size or server memory approach
 * free-tier ceilings, so you know exactly when costs will start
 * before they actually hit.
 *
 * Thresholds:
 *   70% → ⚠️  Warning notification (plan ahead)
 *   90% → 🔴  Critical notification (act now)
 *
 * Cooldown: max one alert per threshold key per 6 hours.
 */

import { pool } from "@workspace/db";
import { fireNotification } from "./notify.js";
import { logger } from "./logger.js";

const DB_FREE_MB  = 500;    // Supabase free tier
const MEM_FREE_MB = 512;    // Replit / Render free-tier RAM

const WARN_PCT = 70;
const CRIT_PCT = 90;

const fired = new Map<string, number>();
function canFire(key: string): boolean {
  const last = fired.get(key) ?? 0;
  if (Date.now() - last < 6 * 3_600_000) return false;
  fired.set(key, Date.now());
  return true;
}

export async function checkResourceLimits(): Promise<void> {
  try {
    // ── Database size ────────────────────────────────────────────────────────
    const dbRes  = await pool.query("SELECT pg_database_size(current_database()) AS bytes");
    const dbBytes = Number(dbRes.rows[0]?.bytes ?? 0);
    const dbMB    = dbBytes / 1_048_576;
    const dbPct   = (dbMB / DB_FREE_MB) * 100;

    if (dbPct >= CRIT_PCT && canFire("db-crit")) {
      await fireNotification(
        "system",
        "🔴 Database Near Free Limit",
        `DB is ${dbMB.toFixed(0)} MB — ${dbPct.toFixed(0)}% of the 500 MB Supabase free tier. ` +
        "Upgrade required soon to avoid data loss. Supabase Pro = $25/mo (covered by ~50 VIP users).",
        { resource: "database", pct: dbPct, mb: dbMB },
      );
    } else if (dbPct >= WARN_PCT && canFire("db-warn")) {
      await fireNotification(
        "system",
        "⚠️ Database Reaching 70%",
        `DB is ${dbMB.toFixed(0)} MB — ${dbPct.toFixed(0)}% of 500 MB free limit. ` +
        "Still safe. Plan upgrade at 90%. Prune old bot_run_log rows to reclaim space.",
        { resource: "database", pct: dbPct, mb: dbMB },
      );
    }

    // ── Server memory (RSS) ──────────────────────────────────────────────────
    const mem    = process.memoryUsage();
    const memMB  = mem.rss / 1_048_576;
    const memPct = (memMB / MEM_FREE_MB) * 100;

    if (memPct >= CRIT_PCT && canFire("mem-crit")) {
      await fireNotification(
        "system",
        "🔴 Server Memory Critical",
        `RSS memory at ${memMB.toFixed(0)} MB — ${memPct.toFixed(0)}% of 512 MB. ` +
        "Server may get OOM-killed. Upgrade to Render Starter ($7/mo) or Replit Core ($20/mo).",
        { resource: "memory", pct: memPct, mb: memMB },
      );
    } else if (memPct >= WARN_PCT && canFire("mem-warn")) {
      await fireNotification(
        "system",
        "⚠️ Server Memory High (70%+)",
        `RSS memory at ${memMB.toFixed(0)} MB — ${memPct.toFixed(0)}% of 512 MB free limit. ` +
        "Monitor closely. Consider disabling low-priority background bots if memory keeps rising.",
        { resource: "memory", pct: memPct, mb: memMB },
      );
    }

    logger.debug(
      { dbPct: dbPct.toFixed(1), memPct: memPct.toFixed(1) },
      "resource-monitor: check complete",
    );
  } catch (err) {
    logger.warn({ err }, "resource-monitor: check failed (non-fatal)");
  }
}

export function startResourceMonitor(): void {
  void checkResourceLimits();                               // immediate check on startup
  setInterval(() => void checkResourceLimits(), 3_600_000); // every 60 minutes
  logger.info("Resource monitor started — checks every 60 min");
}
