/**
 * Movies Search Route  — GET /api/movies/search
 *
 * Read-through cache pattern:
 *   1. Query Supabase `movies` table for the search term  →  instant if cached
 *   2. If results < requested limit, call YouTube Data API for the gap
 *   3. Save every new YouTube result to Supabase (background, non-blocking)
 *   4. Return merged, NSFW-filtered results in one unified response
 *
 * This means every search permanently grows the database — future users get
 * instant results for queries that have been searched before.
 *
 * Response shape:
 *   {
 *     items:     DbMovie[],
 *     source:    "supabase" | "youtube" | "supabase+youtube",
 *     total:     number,
 *     query:     string,
 *     savedToDb: number,   // new videos saved from YouTube this request
 *   }
 */
import { Router } from "express";
import { searchVideos, hasYouTubeApiKey } from "../lib/youtube.js";
import { isSafeVideo } from "../lib/nsfw-filter.js";
import { cache, TTL } from "../lib/cache.js";
import {
  isSupabaseEnabled,
  bulkUpsert,
  browseMovies,
  purgeShorts,
  clearAllMovies,
} from "../lib/supabase-client.js";
import { runYoutubeFetch } from "../lib/youtube-fetcher.js";
import type { VideoItem } from "../lib/youtube.js";

const router = Router();

// ── Legacy single-insert Supabase credentials (kept for sbSearch / persistToSupabase) ──
// These are still read directly here for the search route's fire-and-forget save.
const SUPABASE_URL          = process.env["VITE_SUPABASE_URL"]      ?? "";
const SUPABASE_ANON_KEY     = process.env["VITE_SUPABASE_ANON_KEY"] ?? "";
const SUPABASE_SERVICE_KEY  = process.env["SUPABASE_SERVICE_KEY"]   ?? "";
const WRITE_KEY             = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;

function sbReadHeaders(): Record<string, string> {
  return {
    "apikey":        SUPABASE_ANON_KEY,
    "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type":  "application/json",
  };
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DbMovie {
  id:            number;
  video_id:      string;
  title:         string;
  description:   string | null;
  thumbnail_url: string | null;
  channel_title: string | null;
  category:      string | null;
  region:        string | null;
  view_count:    number;
  published_at:  string | null;
  /** true when this row came fresh from YouTube this request (not yet in DB) */
  _fresh?:       boolean;
}

export interface MovieSearchResponse {
  items:      DbMovie[];
  source:     "supabase" | "youtube" | "supabase+youtube" | "none";
  total:      number;
  query:      string;
  savedToDb:  number;
}

// ── Supabase helpers ──────────────────────────────────────────────────────────

/**
 * Full-text search in Supabase movies table.
 * Uses Supabase's PostgREST `ilike` OR across title + channel_title.
 * Each word in the query is matched independently with OR semantics.
 */
async function sbSearch(q: string, limit: number): Promise<DbMovie[]> {
  if (!isSupabaseEnabled()) return [];

  try {
    // Build OR filter: each space-separated word is a separate ilike
    // e.g. "pakistan drama" → or=(title.ilike.*pakistan*,title.ilike.*drama*)
    const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 6);
    const orClauses = words
      .map((w) => {
        const enc = encodeURIComponent(`*${w}*`);
        return `title.ilike.${enc},channel_title.ilike.${enc}`;
      })
      .join(",");

    const params = new URLSearchParams({
      or:     `(${orClauses})`,
      order:  "view_count.desc",
      limit:  String(limit),
      select: "id,video_id,title,thumbnail_url,channel_title,category,region,view_count,published_at,description",
    });

    const res = await fetch(`${SUPABASE_URL}/rest/v1/movies?${params}`, {
      headers: sbReadHeaders(),
      signal:  AbortSignal.timeout(5_000),
    });
    if (!res.ok) return [];
    return (await res.json()) as DbMovie[];
  } catch {
    return [];
  }
}

/**
 * Convert a VideoItem (YouTube API shape) to a Supabase movies row.
 */
function vtToRow(v: VideoItem, regionCode: string): Record<string, unknown> {
  const thumb =
    v.thumbnails.high?.url ??
    v.thumbnails.medium?.url ??
    v.thumbnails.default.url;
  return {
    video_id:      v.id,
    title:         v.title.slice(0, 300),
    description:   (v.description ?? "").slice(0, 500),
    thumbnail_url: thumb,
    channel_title: v.channelTitle.slice(0, 200),
    category:      v.categoryId   ?? "trending",
    region:        v.regionCode   ?? regionCode,
    view_count:    v.viewCount    ? parseInt(v.viewCount, 10) : 0,
    published_at:  v.publishedAt  ?? null,
    is_active:     true,
  };
}

/**
 * Persist a batch of VideoItems to Supabase.
 * Fire-and-forget — does NOT block the HTTP response.
 * Uses bulkUpsert (500-row chunks) from supabase-client.
 */
function persistToSupabase(videos: VideoItem[], regionCode: string): void {
  const safe = videos.filter((v) => isSafeVideo(v.title, v.description, v.categoryId));
  if (!safe.length) return;
  const rows = safe.map((v) => vtToRow(v, regionCode));
  // Fire-and-forget — no await
  bulkUpsert("movies", rows, 500).catch(() => {});
}

/**
 * Convert a VideoItem to the DbMovie shape for the response
 * (before it's been confirmed saved — uses negative id as placeholder).
 */
function vtToDbMovie(v: VideoItem, regionCode: string, idx: number): DbMovie {
  const thumb =
    v.thumbnails.high?.url ??
    v.thumbnails.medium?.url ??
    v.thumbnails.default.url;
  return {
    id:            -(idx + 1),   // negative = freshly fetched, not yet confirmed in DB
    video_id:      v.id,
    title:         v.title,
    description:   v.description ?? null,
    thumbnail_url: thumb,
    channel_title: v.channelTitle,
    category:      v.categoryId ?? null,
    region:        v.regionCode ?? regionCode,
    view_count:    v.viewCount ? parseInt(v.viewCount, 10) : 0,
    published_at:  v.publishedAt ?? null,
    _fresh:        true,         // client can show a "Saved to DB" badge
  };
}

// ── Routes ────────────────────────────────────────────────────────────────────

/**
 * GET /api/movies
 *
 * Server-side paginated browse — fast even at 100k+ rows thanks to DB indexes.
 *
 * Query params:
 *   page     — 1-based page number (default 1)
 *   limit    — items per page (default 20, max 50)
 *   category — YouTube category ID or "all" (default "all")
 *   region   — ISO 3166-1 alpha-2 or "all" (default "all")
 *   sort     — "view_count" | "published_at" (default "view_count")
 *
 * Response:
 *   { items, total, page, totalPages, hasNextPage }
 */
router.get("/movies", async (req, res) => {
  const page  = Math.max(1, parseInt(req.query.page as string  ?? "1",  10) || 1);
  const limit = Math.min(50, Math.max(1,
    parseInt(req.query.limit as string ?? "20", 10) || 20,
  ));
  const category = (req.query.category as string | undefined) ?? "all";
  const region   = (req.query.region   as string | undefined) ?? "all";
  const sort     = (req.query.sort as string | undefined) === "published_at"
    ? "published_at" : "view_count";

  const cacheKey = `movies:browse:${category}:${region}:${sort}:p${page}:l${limit}`;
  const cached = cache.get<ReturnType<typeof browseMovies>>(cacheKey);
  if (cached) {
    res.setHeader("X-Cache", "HIT");
    res.json(await cached);
    return;
  }
  res.setHeader("X-Cache", "MISS");

  const result = await browseMovies({ page, limit, category, region, sort });
  // Cache browse pages for 2 minutes — content changes from the daily fetcher
  cache.set(cacheKey, result, 120);
  res.json(result);
});

/**
 * POST /api/movies/fetch
 *
 * Admin endpoint to manually trigger a YouTube content sweep.
 * Responds immediately (202 Accepted) — sweep runs in the background.
 * Requires the server to have YOUTUBE_API_KEY + Supabase configured.
 */
router.post("/movies/fetch", (_req, res) => {
  res.status(202).json({ status: "accepted", message: "YouTube fetch sweep started in background" });
  runYoutubeFetch().catch(() => {});
});

/**
 * POST /api/movies/purge-shorts
 *
 * Deletes rows with short-form hashtag patterns in their titles.
 */
router.post("/movies/purge-shorts", async (_req, res) => {
  const deleted = await purgeShorts();
  res.json({ status: "ok", deleted, message: `Purged ${deleted} short-form rows from movies table` });
});

/**
 * POST /api/movies/clear-all
 *
 * Wipes the entire movies table and immediately kicks off a fresh
 * quality-filtered fetch sweep. Use this to replace old unfiltered
 * content with proper long-form movies.
 */
router.post("/movies/clear-all", async (_req, res) => {
  const ok = await clearAllMovies();
  res.json({ status: ok ? "ok" : "error", message: ok ? "All movies cleared — fresh fetch sweep started" : "Clear failed" });
  if (ok) runYoutubeFetch().catch(() => {});
});

/**
 * GET /api/movies/search
 *
 * Query params:
 *   q          — search term (required)
 *   limit      — max results to return (default 20, max 50)
 *   regionCode — ISO 3166-1 alpha-2 (default "US")
 */
router.get("/movies/search", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) {
    res.status(400).json({ error: "q (search query) is required" });
    return;
  }

  const limit      = Math.min(
    typeof req.query.limit === "string" ? parseInt(req.query.limit, 10) : 20,
    50,
  );
  const regionCode = typeof req.query.regionCode === "string" ? req.query.regionCode : "US";

  // 30-min cache — same query returns instantly on repeat
  const cacheKey = `movies:search:${q.toLowerCase()}:${regionCode}:${limit}`;
  const cached = cache.get<MovieSearchResponse>(cacheKey);
  if (cached) {
    res.setHeader("X-Cache", "HIT");
    res.json(cached);
    return;
  }
  res.setHeader("X-Cache", "MISS");

  // ── Step 1: Query Supabase ─────────────────────────────────────────────────
  const sbItems = await sbSearch(q, limit);

  if (sbItems.length >= limit) {
    // Full hit — database has enough results, no YouTube call needed
    const payload: MovieSearchResponse = {
      items:     sbItems,
      source:    "supabase",
      total:     sbItems.length,
      query:     q,
      savedToDb: 0,
    };
    cache.set(cacheKey, payload, TTL.SEARCH);
    res.json(payload);
    return;
  }

  // ── Step 2: Partial / no Supabase results — fill gap from YouTube ──────────
  const needed = limit - sbItems.length;

  if (!hasYouTubeApiKey()) {
    // No API key configured — return whatever Supabase had
    const payload: MovieSearchResponse = {
      items:     sbItems,
      source:    sbItems.length ? "supabase" : "none",
      total:     sbItems.length,
      query:     q,
      savedToDb: 0,
    };
    res.json(payload);
    return;
  }

  try {
    const ytFeed   = await searchVideos(q, regionCode, "any", undefined);
    const ytItems  = ytFeed.items;

    // Deduplicate: skip videos already in Supabase
    const existingIds = new Set(sbItems.map((r) => r.video_id));
    const newItems    = ytItems.filter((v) => !existingIds.has(v.id));

    // NSFW filter on new items before saving
    const safeNew = newItems.filter((v) => isSafeVideo(v.title, v.description, v.categoryId));

    // Fire-and-forget save to Supabase
    if (safeNew.length > 0) {
      persistToSupabase(safeNew, regionCode);
    }

    // Build response: Supabase rows first, then fresh YouTube rows for the gap
    const freshRows = safeNew.slice(0, needed).map((v, i) => vtToDbMovie(v, regionCode, i));
    const merged    = [...sbItems, ...freshRows];

    const source: MovieSearchResponse["source"] =
      sbItems.length > 0 && freshRows.length > 0 ? "supabase+youtube"
      : freshRows.length > 0                     ? "youtube"
      :                                            "supabase";

    const payload: MovieSearchResponse = {
      items:     merged,
      source,
      total:     merged.length,
      query:     q,
      savedToDb: safeNew.length,
    };

    cache.set(cacheKey, payload, TTL.SEARCH);
    res.json(payload);
  } catch (err) {
    req.log.error({ err }, "YouTube search failed in /api/movies/search");
    // Graceful fallback — return Supabase-only results
    const payload: MovieSearchResponse = {
      items:     sbItems,
      source:    sbItems.length ? "supabase" : "none",
      total:     sbItems.length,
      query:     q,
      savedToDb: 0,
    };
    res.json(payload);
  }
});

export default router;
