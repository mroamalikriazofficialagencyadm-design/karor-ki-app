import { Router } from "express";
import {
  getVideoFeed,
  getTrendingVideos,
  searchVideos,
  getVideoById,
  getRelatedVideos,
} from "../lib/youtube.js";
import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { sql, ilike, or, eq, asc, isNotNull } from "drizzle-orm";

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
    const feedType = typeof req.query.feedType === "string" ? req.query.feedType : "trending";
    const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken : undefined;
    const hl = typeof req.query.hl === "string" ? req.query.hl : "en";

    const feed = await getVideoFeed(regionCode, categoryId, feedType, pageToken, hl);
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

    const feed = await getTrendingVideos(regionCode, categoryId, maxResults);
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
    const feedType = typeof req.query.feedType === "string" ? req.query.feedType : "any";
    const pageToken = typeof req.query.pageToken === "string" ? req.query.pageToken : undefined;
    const hl = typeof req.query.hl === "string" ? req.query.hl : "en";

    const results = await searchVideos(q, regionCode, feedType, pageToken, hl);
    res.json(results);
  } catch (err) {
    req.log.error({ err }, "Failed to search videos");
    res.status(500).json({ error: "Failed to search videos" });
  }
});

// ── GET /api/videos/series-episodes ──────────────────────────────────────────
// Must be registered BEFORE /videos/:videoId to avoid param collision.
router.get("/videos/series-episodes", async (req, res) => {
  const rawTitle    = typeof req.query.title    === "string" ? req.query.title    : null;
  const rawSeriesId = typeof req.query.seriesId === "string" ? req.query.seriesId : null;
  const maxResults  = Math.min(
    typeof req.query.maxResults === "string" ? parseInt(req.query.maxResults, 10) : 60,
    200,
  );

  if (!rawTitle && !rawSeriesId) {
    res.status(400).json({ error: "Provide title or seriesId" });
    return;
  }

  try {
    let rows;
    let resolvedSeriesName = rawTitle ?? rawSeriesId ?? "";
    let resolvedSeriesId: string | null = rawSeriesId;

    if (rawSeriesId) {
      // Direct series_id lookup — fastest path
      rows = await db
        .select({
          videoUrl:      mediaLibrary.videoUrl,
          title:         mediaLibrary.title,
          thumbnailUrl:  mediaLibrary.thumbnailUrl,
          seriesId:      mediaLibrary.seriesId,
          episodeNumber: mediaLibrary.episodeNumber,
          seasonNumber:  mediaLibrary.seasonNumber,
        })
        .from(mediaLibrary)
        .where(eq(mediaLibrary.seriesId, rawSeriesId))
        .orderBy(
          asc(mediaLibrary.seasonNumber),
          asc(mediaLibrary.episodeNumber),
        )
        .limit(maxResults);
    } else {
      // Title-based: strip episode token → fuzzy LIKE match
      const seriesBase = extractSeriesName(rawTitle!);
      resolvedSeriesName = seriesBase;
      const words = seriesBase
        .split(/\s+/)
        .filter(w => w.length > 2)
        .slice(0, 4); // use top-4 words to avoid too-broad queries

      if (!words.length) {
        res.json({ seriesName: seriesBase, seriesId: null, episodes: [], total: 0 });
        return;
      }

      const conditions = words.map(w => ilike(mediaLibrary.title, `%${w}%`));
      rows = await db
        .select({
          videoUrl:      mediaLibrary.videoUrl,
          title:         mediaLibrary.title,
          thumbnailUrl:  mediaLibrary.thumbnailUrl,
          seriesId:      mediaLibrary.seriesId,
          episodeNumber: mediaLibrary.episodeNumber,
          seasonNumber:  mediaLibrary.seasonNumber,
        })
        .from(mediaLibrary)
        .where(or(...conditions))
        .orderBy(
          asc(mediaLibrary.seasonNumber),
          asc(mediaLibrary.episodeNumber),
          asc(mediaLibrary.id),
        )
        .limit(maxResults);

      if (rows.length > 0 && rows[0]?.seriesId) {
        resolvedSeriesId = rows[0].seriesId;
      }
    }

    const episodes = rows.map(r => {
      const ytId = r.videoUrl?.match(/[?&]v=([^&]+)/)?.[1] ?? r.videoUrl;
      return {
        videoId:       ytId ?? "",
        title:         r.title,
        episodeNumber: r.episodeNumber ?? null,
        seasonNumber:  r.seasonNumber  ?? null,
        thumbnailUrl:  r.thumbnailUrl  ?? null,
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
