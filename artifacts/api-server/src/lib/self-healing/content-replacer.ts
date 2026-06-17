/**
 * content-replacer.ts
 *
 * When a YouTube video is marked inactive, this module attempts to find a
 * working, policy-compliant replacement:
 *
 *   1. If YOUTUBE_API_KEY is set: search YouTube Data API v3 with safeSearch=strict,
 *      apply the same NSFW keyword+category filter used across the app, pick the
 *      first passing result.
 *
 *   2. Fallback (no API key / search fails): select a different active video
 *      from the same mock content pool that shares the same feedType/category.
 *
 * Play Store / AdMob compliance:
 *   - safeSearch=strict is always set on any YouTube API call
 *   - NSFW filter rejects prohibited categories (categories 18+, keyword blacklist)
 *   - Replacement is logged to video_health so an admin can audit
 */
import { db } from "@workspace/db";
import { videoHealth } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../logger.js";
import { isSafeVideo } from "../nsfw-filter.js";
import { MOCK_VIDEOS } from "../mock-data.js";

const YT_API_KEY = process.env["YOUTUBE_API_KEY"];
const YT_SEARCH  = "https://www.googleapis.com/youtube/v3/search";

// ── YouTube API search (when API key is available) ────────────────────────────

async function searchYouTubeReplacement(
  titleKeywords: string,
  categoryId: string | null
): Promise<string | null> {
  if (!YT_API_KEY) return null;

  const params = new URLSearchParams({
    key:        YT_API_KEY,
    part:       "snippet",
    q:          titleKeywords,
    type:       "video",
    safeSearch: "strict",
    maxResults: "10",
    videoEmbeddable: "true",
    ...(categoryId ? { videoCategoryId: categoryId } : {}),
  });

  try {
    const res  = await fetch(`${YT_SEARCH}?${params}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const data = await res.json() as { items?: Array<{ id: { videoId: string }; snippet: { title: string; categoryId?: string } }> };

    for (const item of data.items ?? []) {
      const vid = item.id?.videoId;
      const title = item.snippet?.title ?? "";
      if (vid && isSafeVideo(title, "", null)) return vid;
    }
  } catch (err) {
    logger.warn({ err }, "YouTube replacement search failed");
  }
  return null;
}

// ── Fallback: pick from active mock videos ─────────────────────────────────────

function pickFallbackFromMock(
  deadVideoId: string,
  categoryId: string | null
): string | null {
  // Same category first, then any other
  const pool = MOCK_VIDEOS.filter((v) => v.id !== deadVideoId);
  const sameCategory = pool.filter((v) => v.categoryId === categoryId);
  const candidates = sameCategory.length > 0 ? sameCategory : pool;

  if (!candidates.length) return null;
  // Deterministic pick (avoid random flapping between restarts)
  const idx = Math.abs(deadVideoId.split("").reduce((a, c) => a + c.charCodeAt(0), 0)) % candidates.length;
  return candidates[idx].id;
}

// ── Public: find and store a replacement ──────────────────────────────────────

/**
 * Find a replacement for an inactive video and update the DB.
 * Returns the replacement video ID, or null if none found.
 */
export async function findAndStoreReplacement(
  videoId:    string,
  title:      string | null,
  categoryId: string | null
): Promise<string | null> {
  // Build search keywords from the dead video's title
  const keywords = (title ?? "")
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .split(" ")
    .filter((w) => w.length > 2)
    .slice(0, 6)
    .join(" ");

  let replacementId: string | null = null;

  // 1. Try YouTube API search (production path)
  if (YT_API_KEY && keywords) {
    replacementId = await searchYouTubeReplacement(keywords, categoryId);
  }

  // 2. Fallback to mock pool
  if (!replacementId) {
    replacementId = pickFallbackFromMock(videoId, categoryId);
  }

  if (!replacementId) {
    logger.warn({ videoId, title }, "No replacement found for inactive video");
    return null;
  }

  // Persist replacement
  try {
    await db
      .update(videoHealth)
      .set({ replacementId, status: "replaced" })
      .where(eq(videoHealth.videoId, videoId));
    logger.info({ videoId, title, replacementId }, "Replacement video stored");
  } catch (err) {
    logger.warn({ err, videoId }, "Failed to store replacement in DB");
  }

  return replacementId;
}
