/**
 * bot-watchdog.ts — Resilient bot runner and hung-bot detector.
 *
 * Two capabilities:
 *
 * 1. resilientInterval(name, fn, intervalMs)
 *    Drop-in replacement for setInterval that wraps each tick in try/catch,
 *    sends an alert on error, and registers a heartbeat for stall detection.
 *    The interval NEVER stops — a throwing tick is logged and skipped, then
 *    the next tick fires as normal.
 *
 * 2. registerManagedBot(key, botEntry) + startBotWatchdog()
 *    For bots that use an isRunning guard (bot-scheduler.ts).
 *    The watchdog checks every 60 s: if isRunning && time since lastRunAt > 3×interval,
 *    it force-resets isRunning so the next tick can proceed, then fires an alert.
 *    This recovers hung bots without restarting the entire server.
 */

import { logger }                    from "./logger.js";
import { alertBotStalled, alertBotError } from "./alerting.js";

// ── Heartbeat registry (for resilientInterval bots) ───────────────────────────

interface HeartbeatEntry {
  lastAt:     number;   // epoch ms of last tick start
  intervalMs: number;
}

const heartbeats = new Map<string, HeartbeatEntry>();

// ── Managed bot registry (for bot-scheduler isRunning-guarded bots) ───────────

export interface ManagedBotRef {
  isRunning:  boolean;
  lastRunAt:  Date | null;
  intervalMs: number;
}

const managedBots = new Map<string, ManagedBotRef>();

// ── resilientInterval ─────────────────────────────────────────────────────────

/**
 * Create a persistent, self-recovering interval.
 * - Each tick is wrapped in try/catch: errors are logged + alerted, never re-thrown.
 * - Heartbeat timestamp is updated at the start of every tick.
 * - The interval itself never stops — a crashing tick just moves to the next one.
 * - Equivalent to setInterval but bot-aware.
 */
export function resilientInterval(
  name:       string,
  fn:         () => void | Promise<void>,
  intervalMs: number,
): ReturnType<typeof setInterval> {
  heartbeats.set(name, { lastAt: Date.now(), intervalMs });

  const tick = async () => {
    heartbeats.set(name, { lastAt: Date.now(), intervalMs });
    try {
      await fn();
    } catch (err) {
      logger.error({ err, bot: name }, `Bot "${name}" tick error — will retry on next interval`);
      alertBotError(name, err instanceof Error ? err.message : String(err));
    }
  };

  const handle = setInterval(() => { void tick(); }, intervalMs);
  if (handle.unref) handle.unref();
  return handle;
}

// ── Managed bot registry ──────────────────────────────────────────────────────

/**
 * Register a bot-scheduler entry for hung-bot detection.
 * The entry object is stored by reference — mutations to isRunning/lastRunAt
 * in bot-scheduler are visible here without any extra wiring.
 */
export function registerManagedBot(key: string, entry: ManagedBotRef): void {
  managedBots.set(key, entry);
}

// ── Watchdog loop ─────────────────────────────────────────────────────────────

let watchdogStarted = false;

export function startBotWatchdog(): void {
  if (watchdogStarted) return;
  watchdogStarted = true;

  const check = () => {
    const now = Date.now();

    // ── Managed bots: detect hung isRunning flag ────────────────────────────
    for (const [key, bot] of managedBots) {
      if (bot.isRunning && bot.lastRunAt) {
        const stallMs   = now - bot.lastRunAt.getTime();
        const threshold = bot.intervalMs * 3;   // 3× interval = definitively stuck
        if (stallMs > threshold) {
          const stallSec = Math.round(stallMs / 1000);
          logger.warn(
            { bot: key, stallSec },
            `BotWatchdog: "${key}" appears hung (${stallSec}s) — force-resetting isRunning`,
          );
          bot.isRunning = false;    // mutates the reference held by bot-scheduler → next tick runs
          alertBotStalled(key, stallSec);
        }
      }
    }

    // ── resilientInterval bots: log missed heartbeats (informational) ───────
    for (const [name, hb] of heartbeats) {
      const stalledMs  = now - hb.lastAt;
      const threshold  = hb.intervalMs * 5;   // more lenient — these bots self-recover
      if (stalledMs > threshold) {
        logger.warn(
          { bot: name, stalledMin: Math.round(stalledMs / 60_000) },
          `BotWatchdog: "${name}" missed heartbeat — interval may have been stopped`,
        );
      }
    }
  };

  const handle = setInterval(check, 60_000);
  if (handle.unref) handle.unref();

  logger.info("BotWatchdog: started — hung-bot detection every 60 s");
}

// ── Status export (read by health endpoint) ───────────────────────────────────

export function getWatchdogStatus() {
  const now = Date.now();
  return {
    managedBots: [...managedBots.entries()].map(([key, b]) => ({
      key,
      isRunning:      b.isRunning,
      lastRunAt:      b.lastRunAt?.toISOString() ?? null,
      runningForSec:  b.isRunning && b.lastRunAt
        ? Math.round((now - b.lastRunAt.getTime()) / 1000)
        : null,
    })),
    heartbeats: [...heartbeats.entries()].map(([name, hb]) => ({
      name,
      lastHeartbeatAgoMs: now - hb.lastAt,
      healthy:            (now - hb.lastAt) < hb.intervalMs * 3,
    })),
  };
}
