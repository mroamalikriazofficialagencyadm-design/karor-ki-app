/**
 * youtube-checker.ts
 *
 * Validates YouTube video IDs using the public YouTube oEmbed endpoint —
 * no API key required. If a video is private, deleted, or unavailable,
 * oEmbed returns 4xx (commonly 404 or 401).
 *
 * Status transitions:
 *   unknown  → active  (oEmbed 200)
 *   active   → active  (oEmbed 200, resets failCount)
 *   active   → inactive  (2+ consecutive oEmbed 4xx)
 *   inactive → replaced  (content-replacer finds a working substitute)
 *
 * Policy compliance:
 *   All replacement searches use safeSearch=strict + NSFW keyword filter,
 *   identical to the main YouTube content pipeline.
 */
import { db } from "@workspace/db";
import { videoHealth } from "@workspace/db";
import { eq, or, isNull, asc } from "drizzle-orm";
import { logger } from "../logger.js";
import { MOCK_VIDEOS } from "../mock-data.js";

const OEMBED_TIMEOUT_MS = 8_000;
const FAIL_THRESHOLD    = 2; // consecutive fails before marking inactive

export type VideoStatus = "active" | "inactive" | "replaced" | "unknown";

// ── oEmbed check ──────────────────────────────────────────────────────────────

/**
 * Ping YouTube oEmbed for a single video ID.
 * Returns "active" if the video is publicly accessible.
 * Returns "inactive" if YouTube says it's gone/private/restricted.
 * Returns "unknown" on network errors (don't penalise flaky connections).
 */
export async function probeVideoId(videoId: string): Promise<VideoStatus> {
  const oembed = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`;
  try {
    const res = await fetch(oembed, {
      signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS),
      headers: { "User-Agent": "KarorBot/1.0 (+https://karor.app)" },
    });
    if (res.ok) return "active";
    // 400/401/403/404 all mean the video is unavailable to the public
    if (res.status >= 400 && res.status < 500) return "inactive";
    return "unknown"; // 5xx = YouTube side error
  } catch {
    return "unknown"; // timeout / network
  }
}

// ── DB helpers ────────────────────────────────────────────────────────────────

/** Upsert a video_health row — safe to call on first encounter. */
export async function ensureVideoHealthRow(videoId: string, title?: string) {
  try {
    await db
      .insert(videoHealth)
      .values({ videoId, title: title ?? null, status: "unknown", failCount: 0 })
      .onConflictDoNothing();
  } catch (err) {
    logger.warn({ err, videoId }, "video_health upsert failed");
  }
}

/** Seed the video_health table with all mock video IDs (runs once at startup). */
export async function seedVideoHealthTable() {
  try {
    const rows = MOCK_VIDEOS.map((v) => ({
      videoId:  v.id,
      title:    v.title,
      status:   "unknown" as VideoStatus,
      failCount: 0,
    }));
    await db.insert(videoHealth).values(rows).onConflictDoNothing();
    logger.info({ count: rows.length }, "video_health seeded");
  } catch (err) {
    logger.warn({ err }, "video_health seed failed — tables may not exist yet");
  }
}

/**
 * Fetch the next batch of video IDs that need checking.
 * Priority: unknown first, then oldest lastCheckedAt.
 */
export async function getVideosToCheck(batchSize = 5): Promise<Array<{ videoId: string; title: string | null }>> {
  try {
    return await db
      .select({ videoId: videoHealth.videoId, title: videoHealth.title })
      .from(videoHealth)
      .where(or(isNull(videoHealth.lastCheckedAt), eq(videoHealth.status, "unknown")))
      .orderBy(asc(videoHealth.lastCheckedAt))
      .limit(batchSize);
  } catch (err) {
    logger.warn({ err }, "getVideosToCheck query failed");
    return [];
  }
}

/** Run a health check for one video and persist the result to the DB. */
export async function checkAndPersist(videoId: string, title: string | null): Promise<VideoStatus> {
  const probe = await probeVideoId(videoId);
  const now   = new Date();

  try {
    if (probe === "active") {
      await db
        .update(videoHealth)
        .set({ status: "active", failCount: 0, lastCheckedAt: now, lastHealthyAt: now })
        .where(eq(videoHealth.videoId, videoId));
    } else if (probe === "inactive") {
      // Increment failCount; if threshold hit → mark inactive
      const rows = await db
        .select({ failCount: videoHealth.failCount, status: videoHealth.status })
        .from(videoHealth)
        .where(eq(videoHealth.videoId, videoId))
        .limit(1);

      const current    = rows[0];
      const newFails   = (current?.failCount ?? 0) + 1;
      const newStatus  = newFails >= FAIL_THRESHOLD ? "inactive" : (current?.status ?? "unknown");

      await db
        .update(videoHealth)
        .set({ failCount: newFails, status: newStatus, lastCheckedAt: now })
        .where(eq(videoHealth.videoId, videoId));

      if (newStatus === "inactive") {
        logger.warn({ videoId, title }, "Video marked inactive after repeated probe failures");
        return "inactive";
      }
    } else {
      // unknown — just update timestamp, no status change
      await db
        .update(videoHealth)
        .set({ lastCheckedAt: now })
        .where(eq(videoHealth.videoId, videoId));
    }
  } catch (err) {
    logger.warn({ err, videoId }, "checkAndPersist DB update failed");
  }

  return probe === "active" ? "active" : probe === "inactive" ? "unknown" : "unknown";
}

/** Returns a summary map of { videoId → status } for use in feed filtering. */
export async function getInactiveVideoIds(): Promise<Set<string>> {
  try {
    const rows = await db
      .select({ videoId: videoHealth.videoId, replacementId: videoHealth.replacementId })
      .from(videoHealth)
      .where(eq(videoHealth.status, "inactive"));
    return new Set(rows.map((r) => r.videoId));
  } catch {
    return new Set();
  }
}

/** Returns the replacement ID for an inactive video (if one has been found). */
export async function getReplacementId(videoId: string): Promise<string | null> {
  try {
    const rows = await db
      .select({ replacementId: videoHealth.replacementId })
      .from(videoHealth)
      .where(eq(videoHealth.videoId, videoId))
      .limit(1);
    return rows[0]?.replacementId ?? null;
  } catch {
    return null;
  }
}
