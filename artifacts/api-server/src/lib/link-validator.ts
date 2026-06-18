/**
 * Link Validator — Aggressive 24/7 Auto Dead-Link Detector & Healer
 *
 * Strategy per URL type:
 *   HLS / m3u8  → GET first 512 bytes, confirm starts with "#EXTM3U"
 *   MP4 / video → HEAD request, confirm 200/206/301/302
 *   Unknown     → HEAD fallback
 *
 * Failure thresholds (tuned for Live priority):
 *   status="dead" (HTTP 4xx/5xx)   → disable immediately after 1 failure
 *   status="timeout"/"error"       → disable after 2 consecutive failures
 *   On next pass, disabled channels that PASS → re-enabled (auto-heal)
 *
 * 2-Hour Offline Rule:
 *   Any channel not seen healthy for ≥ 2 hours is force-disabled regardless
 *   of failCount. Run via pruneOfflineChannels().
 *
 * Concurrency:
 *   50 channels checked in parallel per batch, 100ms gap between batches.
 *   Covers 11,000+ channels in ~25 minutes per full pass.
 */

import { db } from "@workspace/db";
import { contentChannels, contentMovies, contentHealthLog } from "@workspace/db";
import { eq, sql, lt, and, isNotNull } from "drizzle-orm";
import { logger } from "./logger.js";

// ── URL health check ──────────────────────────────────────────────────────────

export interface CheckResult {
  status:    "healthy" | "dead" | "timeout" | "error";
  httpCode?: number;
  latencyMs: number;
}

export async function checkUrl(url: string): Promise<CheckResult> {
  const t0 = Date.now();

  const isHls = url.includes(".m3u8") || url.includes(".m3u");
  const isMp4 = url.includes(".mp4")  || url.includes(".ogv") || url.includes(".webm");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000); // 8s timeout (was 10s)

  try {
    let res: Response;

    if (isHls) {
      res = await fetch(url, {
        method:  "GET",
        signal:  controller.signal,
        headers: {
          "Range":      "bytes=0-511",
          "User-Agent": "Mozilla/5.0 (compatible; KarorBot/2.0; +karor.app)",
        },
      });
      clearTimeout(timer);

      if (!res.ok && res.status !== 206) {
        return { status: "dead", httpCode: res.status, latencyMs: Date.now() - t0 };
      }

      const text = await res.text();
      if (!text.trim().startsWith("#EXTM3U") && !text.trim().startsWith("#EXT")) {
        return { status: "dead", httpCode: res.status, latencyMs: Date.now() - t0 };
      }

      return { status: "healthy", httpCode: res.status, latencyMs: Date.now() - t0 };
    } else {
      res = await fetch(url, {
        method:  "HEAD",
        signal:  controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; KarorBot/2.0; +karor.app)",
        },
      });
      clearTimeout(timer);

      const ok = res.ok || res.status === 206 || res.status === 301 || res.status === 302;
      return { status: ok ? "healthy" : "dead", httpCode: res.status, latencyMs: Date.now() - t0 };
    }
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err instanceof Error && err.name === "AbortError";
    return { status: isTimeout ? "timeout" : "error", latencyMs: Date.now() - t0 };
  }
}

// ── Validation event log (ring buffer) ───────────────────────────────────────

export interface ValidationEvent {
  timestamp:   string;
  type:        "disabled" | "recovered" | "pruned" | "healthy" | "timeout";
  targetType:  "channel" | "movie";
  targetId:    number;
  name:        string;
  url:         string;
  reason:      string;
  latencyMs:   number;
}

const MAX_LOG  = 200;
const valLog: ValidationEvent[] = [];

function pushValLog(ev: ValidationEvent): void {
  valLog.unshift(ev);
  if (valLog.length > MAX_LOG) valLog.length = MAX_LOG;
}

export function getValidationLog(): ValidationEvent[] {
  return [...valLog];
}

// ── Failure thresholds ────────────────────────────────────────────────────────

/** Confirmed-dead responses (4xx/5xx): disable immediately after 1 fail */
const FAIL_THRESHOLD_DEAD    = 1;
/** Network/timeout issues: allow 2 failures before disabling (avoid false positives) */
const FAIL_THRESHOLD_TIMEOUT = 2;
/** Channels not seen healthy in this many ms → force-disable */
const OFFLINE_PRUNE_MS = 2 * 60 * 60 * 1000; // 2 hours

// ── Batch validation ──────────────────────────────────────────────────────────

/** 50 concurrent checks — covers 11k+ channels in ~25 min per full pass */
const BATCH_SIZE   = 50;
/** 100ms between batches — fast but avoids hammering upstream servers */
const BATCH_GAP_MS = 100;

function sleep(ms: number) { return new Promise<void>((r) => setTimeout(r, ms)); }

async function validateBatch<T extends { id: number; name?: string; title?: string; streamUrl?: string; url?: string; failCount?: number | null }>(
  items:      T[],
  targetType: "channel" | "movie",
  getUrl:     (item: T) => string,
): Promise<{ disabled: number; recovered: number }> {

  let disabled  = 0;
  let recovered = 0;

  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);

    await Promise.all(batch.map(async (item) => {
      const url    = getUrl(item);
      const label  = (item as { name?: string; title?: string }).name
                  ?? (item as { name?: string; title?: string }).title
                  ?? `#${item.id}`;
      const result = await checkUrl(url);

      // Write health log row (non-blocking, errors ignored)
      db.insert(contentHealthLog).values({
        targetType,
        targetId:  item.id,
        url,
        status:    result.status,
        httpCode:  result.httpCode ?? null,
        latencyMs: result.latencyMs,
      }).catch(() => {});

      if (targetType === "channel") {
        if (result.status === "healthy") {
          await db
            .update(contentChannels)
            .set({
              lastChecked: new Date(),
              lastHealthy: new Date(),
              latencyMs:   result.latencyMs,
              failCount:   0,
              isActive:    true,
            })
            .where(eq(contentChannels.id, item.id));

          // Log recovery if it was previously failing
          if ((item.failCount ?? 0) > 0) {
            recovered++;
            pushValLog({
              timestamp:  new Date().toISOString(),
              type:       "recovered",
              targetType: "channel",
              targetId:   item.id,
              name:       label,
              url,
              reason:     `Auto-healed after ${item.failCount} failures`,
              latencyMs:  result.latencyMs,
            });
          }
        } else {
          const prevFails  = (item.failCount ?? 0);
          const newFails   = prevFails + 1;
          // Confirmed dead (4xx/5xx) → disable after 1 fail; timeout → after 2
          const threshold  = result.status === "dead" ? FAIL_THRESHOLD_DEAD : FAIL_THRESHOLD_TIMEOUT;
          const nowInactive = newFails >= threshold;

          await db
            .update(contentChannels)
            .set({
              lastChecked: new Date(),
              failCount:   newFails,
              isActive:    !nowInactive,
            })
            .where(eq(contentChannels.id, item.id));

          if (nowInactive) {
            disabled++;
            const reason = result.status === "dead"
              ? `HTTP ${result.httpCode ?? "error"} — confirmed dead`
              : `${result.status} after ${result.latencyMs}ms — offline`;

            logger.warn({ id: item.id, url, status: result.status, fails: newFails }, `LinkValidator: disabled ${label}`);
            pushValLog({
              timestamp:  new Date().toISOString(),
              type:       "disabled",
              targetType: "channel",
              targetId:   item.id,
              name:       label,
              url,
              reason,
              latencyMs:  result.latencyMs,
            });
          } else {
            pushValLog({
              timestamp:  new Date().toISOString(),
              type:       "timeout",
              targetType: "channel",
              targetId:   item.id,
              name:       label,
              url,
              reason:     `${result.status} (fail ${newFails}/${threshold})`,
              latencyMs:  result.latencyMs,
            });
          }
        }
      } else {
        // Movie
        if (result.status === "healthy") {
          await db.update(contentMovies).set({
            lastChecked: new Date(),
            lastHealthy: new Date(),
            failCount:   0,
            isActive:    true,
          }).where(eq(contentMovies.id, item.id));
        } else {
          const newFails  = (item.failCount ?? 0) + 1;
          const threshold = result.status === "dead" ? FAIL_THRESHOLD_DEAD : FAIL_THRESHOLD_TIMEOUT;
          await db.update(contentMovies).set({
            lastChecked: new Date(),
            failCount:   newFails,
            isActive:    newFails < threshold,
          }).where(eq(contentMovies.id, item.id));
        }
      }
    }));

    if (i + BATCH_SIZE < items.length) await sleep(BATCH_GAP_MS);
  }

  return { disabled, recovered };
}

// ── 2-Hour offline pruner ─────────────────────────────────────────────────────

/**
 * Force-disables any channel that has not been seen healthy in the last 2 hours.
 * Run after each full validation pass to evict persistent dead channels quickly.
 */
export async function pruneOfflineChannels(): Promise<number> {
  const cutoff = new Date(Date.now() - OFFLINE_PRUNE_MS);

  // Channels that: (a) are still marked active, (b) have a lastHealthy set,
  // (c) lastHealthy is older than the cutoff window
  const stale = await db
    .select({ id: contentChannels.id, name: contentChannels.name, streamUrl: contentChannels.streamUrl })
    .from(contentChannels)
    .where(
      and(
        eq(contentChannels.isActive, true),
        isNotNull(contentChannels.lastHealthy),
        lt(contentChannels.lastHealthy, cutoff),
      )
    )
    .limit(1000);

  if (stale.length === 0) return 0;

  // Bulk disable
  await db
    .update(contentChannels)
    .set({ isActive: false })
    .where(
      and(
        eq(contentChannels.isActive, true),
        isNotNull(contentChannels.lastHealthy),
        lt(contentChannels.lastHealthy, cutoff),
      )
    );

  logger.warn({ count: stale.length }, "LinkValidator: 2-hour pruner disabled stale channels");

  stale.forEach((ch) => pushValLog({
    timestamp:  new Date().toISOString(),
    type:       "pruned",
    targetType: "channel",
    targetId:   ch.id,
    name:       ch.name,
    url:        ch.streamUrl ?? "",
    reason:     "Not seen healthy in ≥ 2 hours — auto-pruned",
    latencyMs:  0,
  }));

  return stale.length;
}

// ── Full validation pass ──────────────────────────────────────────────────────

let validationRunning    = false;
let lastValidationAt: Date | null = null;
let lastValidationStats  = { channels: 0, movies: 0, disabled: 0, recovered: 0, pruned: 0, elapsedMs: 0 };

export async function runValidationPass(): Promise<void> {
  if (validationRunning) {
    logger.info("LinkValidator: pass already running — skipping");
    return;
  }

  validationRunning = true;
  const t0 = Date.now();
  logger.info("LinkValidator: starting aggressive validation pass (50-thread, all channels)");

  try {
    // Check ALL channels (both active and recently-failed for auto-heal)
    // ORDER BY lastChecked ASC so least-recently-checked go first
    const channels = await db
      .select()
      .from(contentChannels)
      .orderBy(sql`last_checked ASC NULLS FIRST`)
      .limit(15_000); // covers entire 11k+ catalog

    const chResult = await validateBatch(channels, "channel", (c) => c.streamUrl!);

    // Movies: check active ones
    const movies = await db
      .select()
      .from(contentMovies)
      .where(eq(contentMovies.isActive, true))
      .limit(200);

    const mvResult = await validateBatch(movies, "movie", (m) => m.streamUrl!);

    // Run the 2-hour offline pruner after the pass
    const pruned = await pruneOfflineChannels();

    const elapsed = Date.now() - t0;
    lastValidationAt = new Date();
    lastValidationStats = {
      channels:  channels.length,
      movies:    movies.length,
      disabled:  chResult.disabled + mvResult.disabled,
      recovered: chResult.recovered + mvResult.recovered,
      pruned,
      elapsedMs: elapsed,
    };

    logger.info(
      { channels: channels.length, movies: movies.length,
        disabled: lastValidationStats.disabled, recovered: lastValidationStats.recovered,
        pruned, elapsedMs: elapsed },
      "LinkValidator: pass complete",
    );

    // Prune health log (keep last 2000 rows)
    await db.execute(
      sql`DELETE FROM content_health_log WHERE id NOT IN (SELECT id FROM content_health_log ORDER BY checked_at DESC LIMIT 2000)`,
    );
  } catch (err) {
    logger.error({ err }, "LinkValidator: pass failed");
  } finally {
    validationRunning = false;
  }
}

export function getValidatorStatus() {
  return {
    running:   validationRunning,
    lastRunAt: lastValidationAt,
    lastStats: lastValidationStats,
    config: {
      batchSize:        BATCH_SIZE,
      batchGapMs:       BATCH_GAP_MS,
      failThresholdDead:    FAIL_THRESHOLD_DEAD,
      failThresholdTimeout: FAIL_THRESHOLD_TIMEOUT,
      offlinePruneHours:    OFFLINE_PRUNE_MS / 3_600_000,
    },
  };
}
