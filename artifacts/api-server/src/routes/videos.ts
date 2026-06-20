import { Router } from "express";
import {
  getVideoFeed,
  getTrendingVideos,
  searchVideos,
  getVideoById,
  getRelatedVideos,
  getYouTubeQuotaStatus,
} from "../lib/youtube.js";
import { cache, TTL } from "../lib/cache.js";
import type { VideoFeed } from "../lib/youtube.js";
import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { sql, ilike, or, and, eq, asc, isNotNull } from "drizzle-orm";

const router = Router();

// ── Helpers: strip episode tokens to get a clean series base name ─────────────
function extractSeriesName(title: string): string {
  return title
    .replace(/\bS\d{1,2}E\d{1,3}\b/gi, " ")
    .replace(/\bSeason\s*\d+\s*[,·\-–|]?\s*Ep(?:isode)?\.?\s*\d+/gi, " ")
    .replace(/\bEp(?:isode)?\.?\s*\d{1,4}\b/gi, " ")
    .replace(/\bEP\.?\s*\d{1,4}\b/gi, " ")
    .replace(/\bPart\.?\s*\d{1,4}\b/gi, " ")
    .replace(/\|[^|]*$/g, " ")
    .replace(/[-–|:·,]\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 80); // cap length for LIKE query safety
}

router.get("/videos/feed", async (req, res) => {
  try {
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
    const feedType   = typeof req.query.feedType   === "string" ? req.query.feedType   : "trending";
    const pageToken  = typeof req.query.pageToken  === "string" ? req.query.pageToken  : undefined;
    const hl         = typeof req.query.hl         === "string" ? req.query.hl         : "en";

    // Cache per region+category+type+page — 15-min TTL cuts quota by 3×
    const cacheKey = `feed:${regionCode}:${categoryId ?? ""}:${feedType}:${pageToken ?? ""}:${hl}`;
    const cached = cache.get<VideoFeed>(cacheKey);
    if (cached) {
      res.setHeader("X-Cache", "HIT");
      res.json(cached);
      return;
    }

    const feed = await getVideoFeed(regionCode, categoryId, feedType, pageToken, hl);
    cache.set(cacheKey, feed, TTL.FEED);
    res.setHeader("X-Cache", "MISS");
    res.json(feed);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch video feed");
    res.status(500).json({ error: "Failed to fetch video feed" });
  }
});

router.get("/videos/trending", async (req, res) => {
  try {
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
    const maxResults = typeof req.query.maxResults === "string" ? parseInt(req.query.maxResults, 10) : 20;

    // Cache trending per region+category — 15-min TTL
    const cacheKey = `trending:${regionCode}:${categoryId ?? ""}:${maxResults}`;
    const cached = cache.get<VideoFeed>(cacheKey);
    if (cached) {
      res.setHeader("X-Cache", "HIT");
      res.json(cached);
      return;
    }

    const feed = await getTrendingVideos(regionCode, categoryId, maxResults);
    cache.set(cacheKey, feed, TTL.TRENDING);
    res.setHeader("X-Cache", "MISS");
    res.json(feed);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch trending videos");
    res.status(500).json({ error: "Failed to fetch trending videos" });
  }
});

router.get("/videos/related", async (req, res) => {
  try {
    const videoId = typeof req.query.videoId === "string" ? req.query.videoId : null;
    if (!videoId) {
      res.status(400).json({ error: "videoId is required" });
      return;
    }
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const maxResults = typeof req.query.maxResults === "string" ? parseInt(req.query.maxResults, 10) : 10;

    const feed = await getRelatedVideos(videoId, regionCode, maxResults);
    res.json(feed);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch related videos");
    res.status(500).json({ error: "Failed to fetch related videos" });
  }
});

router.get("/videos/search", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    if (!q) {
      res.status(400).json({ error: "q (search query) is required" });
      return;
    }
    const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";
    const feedType   = typeof req.query.feedType   === "string" ? req.query.feedType   : "any";
    const pageToken  = typeof req.query.pageToken  === "string" ? req.query.pageToken  : undefined;
    const hl         = typeof req.query.hl         === "string" ? req.query.hl         : "en";

    // 30-min cache — repeated searches for the same query are instant
    const cacheKey = `search:${q.toLowerCase().trim()}:${regionCode}:${feedType}:${pageToken ?? ""}`;
    const cached = cache.get<VideoFeed>(cacheKey);
    if (cached) {
      res.setHeader("X-Cache", "HIT");
      res.json(cached);
      return;
    }

    const results = await searchVideos(q, regionCode, feedType, pageToken, hl);
    cache.set(cacheKey, results, TTL.SEARCH);
    res.setHeader("X-Cache", "MISS");
    res.json(results);
  } catch (err) {
    req.log.error({ err }, "Failed to search videos");
    res.status(500).json({ error: "Failed to search videos" });
  }
});

// ── GET /api/videos/series-episodes ──────────────────────────────────────────
// Strict Series-Lock: NO fuzzy title matching. Only exact seriesId membership.
//
// Accepts:
//   ?videoId=<ytId>    → resolves the video's seriesId from DB, returns siblings
//   ?seriesId=<slug>   → direct exact series lookup
//
// Returns empty episode list (not 400) when the video is standalone or unknown,
// so the client can gracefully hide the queue panel.
router.get("/videos/series-episodes", async (req, res) => {
  const rawVideoId  = typeof req.query.videoId  === "string" ? req.query.videoId  : null;
  const rawSeriesId = typeof req.query.seriesId === "string" ? req.query.seriesId : null;
  const maxResults  = Math.min(
    typeof req.query.maxResults === "string" ? parseInt(req.query.maxResults, 10) : 120,
    200,
  );

  if (!rawVideoId && !rawSeriesId) {
    res.status(400).json({ error: "Provide videoId or seriesId" });
    return;
  }

  try {
    let resolvedSeriesId: string | null = rawSeriesId;
    let resolvedSeriesName = rawSeriesId ?? "";

    // ── Path 1: videoId → resolve to seriesId via DB lookup ─────────────────
    if (rawVideoId && !resolvedSeriesId) {
      const videoRow = await db
        .select({ seriesId: mediaLibrary.seriesId, title: mediaLibrary.title })
        .from(mediaLibrary)
        .where(ilike(mediaLibrary.videoUrl, `%${rawVideoId}%`))
        .limit(1);

      if (!videoRow.length || !videoRow[0]?.seriesId) {
        // Video is not part of any series — return empty queue, not an error
        res.json({ seriesName: "", seriesId: null, episodes: [], total: 0 });
        return;
      }

      resolvedSeriesId   = videoRow[0].seriesId;
      resolvedSeriesName = resolvedSeriesId;
    }

    if (!resolvedSeriesId) {
      res.json({ seriesName: "", seriesId: null, episodes: [], total: 0 });
      return;
    }

    // ── Path 2: exact seriesId lookup — strictly same series, ordered EP1→N ──
    const rows = await db
      .select({
        videoUrl:      mediaLibrary.videoUrl,
        title:         mediaLibrary.title,
        thumbnailUrl:  mediaLibrary.thumbnailUrl,
        seriesId:      mediaLibrary.seriesId,
        episodeNumber: mediaLibrary.episodeNumber,
        seasonNumber:  mediaLibrary.seasonNumber,
      })
      .from(mediaLibrary)
      .where(
        and(
          eq(mediaLibrary.seriesId, resolvedSeriesId),
          eq(mediaLibrary.isActive, true),
        ),
      )
      .orderBy(
        asc(mediaLibrary.seasonNumber),
        asc(mediaLibrary.episodeNumber),
        asc(mediaLibrary.id),
      )
      .limit(maxResults);

    // Use the first episode's title prefix as the series display name
    if (rows.length > 0 && rows[0]?.title) {
      resolvedSeriesName = extractSeriesName(rows[0].title);
    }

    const episodes = rows.map(r => {
      const ytId = r.videoUrl?.match(/[?&]v=([^&]+)/)?.[1] ?? r.videoUrl;
      return {
        videoId:       ytId ?? "",
        title:         r.title,
        episodeNumber: r.episodeNumber ?? null,
        seasonNumber:  r.seasonNumber  ?? null,
        thumbnailUrl:  r.thumbnailUrl  ?? (ytId ? `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg` : null),
        seriesId:      r.seriesId      ?? null,
      };
    });

    res.json({
      seriesName: resolvedSeriesName,
      seriesId:   resolvedSeriesId,
      episodes,
      total: episodes.length,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch series episodes");
    res.status(500).json({ error: "Failed to fetch series episodes" });
  }
});

// ── GET /api/videos/quota-status — YouTube API quota state ───────────────────
// MUST be before /videos/:videoId so it isn't swallowed by the param route
router.get("/videos/quota-status", (_req, res) => {
  res.json(getYouTubeQuotaStatus());
});

router.get("/videos/:videoId", async (req, res) => {
  try {
    const { videoId } = req.params;
    const video = await getVideoById(videoId);
    if (!video) {
      res.status(404).json({ error: "Video not found or blocked by safety filter" });
      return;
    }
    res.json(video);
  } catch (err) {
    req.log.error({ err }, "Failed to fetch video");
    res.status(500).json({ error: "Failed to fetch video" });
  }
});

export default router;
