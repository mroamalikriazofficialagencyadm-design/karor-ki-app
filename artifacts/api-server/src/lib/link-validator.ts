/**
 * Link Validator — 24/7 Auto Dead-Link Detector & Disabler
 *
 * Strategy per URL type:
 *   HLS / m3u8  → GET first 512 bytes, confirm starts with "#EXTM3U"
 *   MP4 / video → HEAD request, confirm 200/206/301/302
 *   Unknown     → HEAD fallback
 *
 * Failure thresholds:
 *   failCount >= 3  → channel/movie marked isActive=false (disabled)
 *   On next pass, disabled channels that PASS are re-enabled (auto-heal)
 *
 * Scale note: validation is batched (10 at a time) with 500ms gap between
 * batches to avoid overwhelming the upstream servers.
 */

import { db } from "@workspace/db";
import { contentChannels, contentMovies, contentHealthLog } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "./logger.js";

// ── URL health check ──────────────────────────────────────────────────────────

export interface CheckResult {
  status:    "healthy" | "dead" | "timeout" | "error";
  httpCode?: number;
  latencyMs: number;
}

export async function checkUrl(url: string): Promise<CheckResult> {
  const t0 = Date.now();

  const isHls  = url.includes(".m3u8") || url.includes(".m3u");
  const isMp4  = url.includes(".mp4") || url.includes(".ogv") || url.includes(".webm");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    let res: Response;

    if (isHls) {
      // Fetch first chunk of the manifest to verify it's a real HLS stream
      res = await fetch(url, {
        method:  "GET",
        signal:  controller.signal,
        headers: {
          "Range":      "bytes=0-511",
          "User-Agent": "Mozilla/5.0 (compatible; KarorBot/1.0; +karor.app)",
        },
      });
      clearTimeout(timer);

      if (!res.ok && res.status !== 206) {
        return { status: "dead", httpCode: res.status, latencyMs: Date.now() - t0 };
      }

      const text = await res.text();
      if (isHls && !text.trim().startsWith("#EXTM3U") && !text.trim().startsWith("#EXT")) {
        // Response is not an HLS manifest (may be an error page)
        return { status: "dead", httpCode: res.status, latencyMs: Date.now() - t0 };
      }

      return { status: "healthy", httpCode: res.status, latencyMs: Date.now() - t0 };
    } else {
      // HEAD for MP4 and unknown types
      res = await fetch(url, {
        method:  "HEAD",
        signal:  controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; KarorBot/1.0; +karor.app)",
        },
      });
      clearTimeout(timer);

      const ok = res.ok || res.status === 206 || res.status === 301 || res.status === 302;
      return {
        status:    ok ? "healthy" : "dead",
        httpCode:  res.status,
        latencyMs: Date.now() - t0,
      };
    }
  } catch (err) {
    clearTimeout(timer);
    const isTimeout = err instanceof Error && err.name === "AbortError";
    return {
      status:    isTimeout ? "timeout" : "error",
      latencyMs: Date.now() - t0,
    };
  }
}

// ── Batch validation ──────────────────────────────────────────────────────────

const BATCH_SIZE   = 10;   // concurrent checks per batch
const BATCH_GAP_MS = 600;  // ms between batches (rate limiting)
const FAIL_THRESHOLD = 3;  // failures before disabling

function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)); }

async function validateBatch<T extends { id: number; streamUrl?: string; url?: string }>(
  items: T[],
  targetType: "channel" | "movie",
  getUrl: (item: T) => string,
): Promise<void> {
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    const batch = items.slice(i, i + BATCH_SIZE);

    await Promise.all(batch.map(async (item) => {
      const url    = getUrl(item);
      const result = await checkUrl(url);

      // Write health log
      await db.insert(contentHealthLog).values({
        targetType,
        targetId:  item.id,
        url,
        status:    result.status,
        httpCode:  result.httpCode ?? null,
        latencyMs: result.latencyMs,
      });

      if (targetType === "channel") {
        if (result.status === "healthy") {
          await db
            .update(contentChannels)
            .set({
              lastChecked: new Date(),
              lastHealthy: new Date(),
              latencyMs:   result.latencyMs,
              failCount:   0,
              isActive:    true,  // re-enable if it was disabled
            })
            .where(eq(contentChannels.id, item.id));
        } else {
          // Increment fail count; disable if threshold exceeded
          const row = await db.select({ failCount: contentChannels.failCount })
            .from(contentChannels)
            .where(eq(contentChannels.id, item.id))
            .limit(1);

          const newFails = (row[0]?.failCount ?? 0) + 1;
          await db
            .update(contentChannels)
            .set({
              lastChecked: new Date(),
              failCount:   newFails,
              isActive:    newFails < FAIL_THRESHOLD,
            })
            .where(eq(contentChannels.id, item.id));

          if (newFails >= FAIL_THRESHOLD) {
            logger.warn({ id: item.id, url, status: result.status },
              "ContentRobot: disabled dead channel");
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
          const row = await db.select({ failCount: contentMovies.failCount })
            .from(contentMovies)
            .where(eq(contentMovies.id, item.id))
            .limit(1);

          const newFails = (row[0]?.failCount ?? 0) + 1;
          await db.update(contentMovies).set({
            lastChecked: new Date(),
            failCount:   newFails,
            isActive:    newFails < FAIL_THRESHOLD,
          }).where(eq(contentMovies.id, item.id));
        }
      }
    }));

    if (i + BATCH_SIZE < items.length) await sleep(BATCH_GAP_MS);
  }
}

// ── Public: run a full validation pass ───────────────────────────────────────

let validationRunning = false;
let lastValidationAt: Date | null = null;
let lastValidationStats = { channels: 0, movies: 0, disabled: 0 };

export async function runValidationPass(): Promise<void> {
  if (validationRunning) {
    logger.info("LinkValidator: pass already running, skipping");
    return;
  }

  validationRunning = true;
  const t0 = Date.now();
  logger.info("LinkValidator: starting validation pass");

  try {
    // Channels: check all (both active and recently-failed ones for auto-heal)
    const channels = await db
      .select()
      .from(contentChannels)
      .limit(500);  // check up to 500 per pass to keep runtime reasonable

    await validateBatch(channels, "channel", (c) => c.streamUrl!);

    // Movies: check only active ones (public domain URLs are more stable)
    const movies = await db
      .select()
      .from(contentMovies)
      .where(eq(contentMovies.isActive, true))
      .limit(100);

    await validateBatch(movies, "movie", (m) => m.streamUrl!);

    const elapsed = Date.now() - t0;
    lastValidationAt = new Date();
    lastValidationStats = {
      channels: channels.length,
      movies:   movies.length,
      disabled: 0, // counted in validateBatch via logs
    };

    logger.info(
      { channels: channels.length, movies: movies.length, elapsedMs: elapsed },
      "LinkValidator: pass complete",
    );

    // Prune health log (keep only last 2000 rows to prevent unbounded growth)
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
    running:     validationRunning,
    lastRunAt:   lastValidationAt,
    lastStats:   lastValidationStats,
  };
}
