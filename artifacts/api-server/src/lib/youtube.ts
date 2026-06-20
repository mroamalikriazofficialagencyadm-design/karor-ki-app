/**
 * YouTube service — two operating modes:
 *
 *  LIVE MODE   (YOUTUBE_API_KEY is set)
 *    Search, feeds, and trending all hit the YouTube Data API v3 directly
 *    through this backend proxy. The browser never sees youtube.com in its
 *    network tab. NSFW filter + safeSearch=strict are applied as a core
 *    system requirement. Results are returned in our VideoItem format.
 *
 *  OFFLINE MODE  (no API key)
 *    Falls back to the indexed media_library DB + a curated mock pool so
 *    the app stays functional without a quota-consuming API key.
 */
import { MOCK_VIDEOS, MOCK_CATEGORIES, type MockVideo } from "./mock-data.js";
import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { eq, ilike, or, and, sql, desc } from "drizzle-orm";
import type { MediaItem, InsertMedia } from "@workspace/db";
import { isSafeVideo } from "./nsfw-filter.js";

// ── Live YouTube API config ───────────────────────────────────────────────────
const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const YT_API_KEY  = process.env.YOUTUBE_API_KEY ?? "";

/** True when the YouTube Data API key is configured — enables live mode */
export function hasYouTubeApiKey(): boolean {
  return YT_API_KEY.trim().length > 0;
}

// ── Quota tracking ────────────────────────────────────────────────────────────
/** Unix timestamp (ms) until which the YouTube quota is considered exhausted */
let quotaExhaustedUntil: number | null = null;

/**
 * Mark YouTube quota as exhausted until midnight Pacific Time (08:00 UTC next day).
 * YouTube quota resets at midnight PT regardless of server timezone.
 */
function markQuotaExhausted(): void {
  const now = new Date();
  // Next 08:00 UTC (≈ midnight PT) — quota always resets there
  const reset = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 8, 0, 0));
  quotaExhaustedUntil = reset.getTime();
}

function isQuotaExhaustedNow(): boolean {
  if (!quotaExhaustedUntil) return false;
  if (Date.now() >= quotaExhaustedUntil) { quotaExhaustedUntil = null; return false; }
  return true;
}

/** Exported quota status — consumed by the admin dashboard API route */
export function getYouTubeQuotaStatus(): { exhausted: boolean; resetsAt: string | null } {
  if (!quotaExhaustedUntil || Date.now() >= quotaExhaustedUntil) {
    quotaExhaustedUntil = null;
    return { exhausted: false, resetsAt: null };
  }
  return { exhausted: true, resetsAt: new Date(quotaExhaustedUntil).toISOString() };
}

/**
 * Read a fetch Response text and mark quota exhausted if YouTube returned a
 * quotaExceeded / dailyLimitExceeded / rateLimitExceeded reason.
 * Returns the text so callers can include it in their error message.
 */
async function checkAndMarkQuota(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  if (
    res.status === 403 &&
    (text.includes("quotaExceeded") || text.includes("dailyLimitExceeded") || text.includes("rateLimitExceeded"))
  ) {
    markQuotaExhausted();
  }
  return text;
}

export interface Thumbnail {
  url: string;
  width?: number | null;
  height?: number | null;
}

export interface Thumbnails {
  default: Thumbnail;
  medium?: Thumbnail;
  high?: Thumbnail;
}

export interface VideoItem {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnails: Thumbnails;
  duration: string | null;
  viewCount: string | null;
  likeCount: string | null;
  categoryId: string | null;
  regionCode: string | null;
  liveStatus: string | null;
  feedType: string | null;
  // Series membership — only populated for DB-sourced (media_library) videos
  seriesId: string | null;
  episodeNumber: number | null;
}

export interface VideoFeed {
  items: VideoItem[];
  nextPageToken: string | null;
  prevPageToken: string | null;
  totalResults: number | null;
  regionCode: string;
  feedType: string;
}

export interface VideoCategory {
  id: string;
  title: string;
  assignable: boolean;
}

function ytThumbs(videoId: string): Thumbnails {
  return {
    default: { url: `https://i.ytimg.com/vi/${videoId}/default.jpg`,    width: 120, height: 90 },
    medium:  { url: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,  width: 320, height: 180 },
    high:    { url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,  width: 480, height: 360 },
  };
}

// ── DB media_library → VideoItem ──────────────────────────────────────────────

/** Extract YouTube video ID from a media_library videoUrl */
function ytIdFromUrl(videoUrl: string): string | null {
  const m = videoUrl.match(/[?&]v=([^&]+)/);
  return m?.[1] ?? null;
}

/**
 * Extract a human-readable channel name from the stored description.
 * yt-scraper stores `"ARY Digital HD — auto-discovered"` in description.
 * All other bot sources fall back to "Karor Studio" so the YouTube origin
 * is never surfaced to end users.
 */
function extractChannelTitle(row: MediaItem): string {
  // yt-scraper format: "<Channel Name> — auto-discovered"
  const fromDesc = row.description?.match(/^(.+?)\s*—\s*auto-discovered/i)?.[1]?.trim();
  if (fromDesc) return fromDesc;
  // bot names are internal — replace with branded fallback
  if (row.addedBy?.startsWith("bot:") || row.source === "yt-scraper") return "Karor Studio";
  if (row.source === "archive") return "Karor Archive";
  return row.addedBy ?? "Karor Studio";
}

function mlToVideoItem(row: MediaItem): VideoItem | null {
  const ytId = ytIdFromUrl(row.videoUrl);
  if (!ytId) return null;
  return {
    id:            ytId,
    title:         row.title,
    description:   row.description?.replace(/\s*—\s*auto-discovered$/i, "").trim() ?? "",
    channelId:     row.source ?? "karor",
    channelTitle:  extractChannelTitle(row),
    publishedAt:   row.createdAt.toISOString(),
    thumbnails:    row.thumbnailUrl
      ? {
          default: { url: row.thumbnailUrl, width: 120,  height: 90  },
          medium:  { url: row.thumbnailUrl, width: 320,  height: 180 },
          high:    { url: row.thumbnailUrl, width: 480,  height: 360 },
        }
      : ytThumbs(ytId),
    duration:      row.durationSecs != null ? `PT${row.durationSecs}S` : null,
    viewCount:     null,
    likeCount:     null,
    categoryId:    row.genre ?? null,
    regionCode:    row.country ?? null,
    liveStatus:    row.type === "live" ? "live" : null,
    feedType:      row.type ?? "drama",
    seriesId:      row.seriesId      ?? null,
    episodeNumber: row.episodeNumber ?? null,
  };
}

// ── DB full-text search ───────────────────────────────────────────────────────
/**
 * Search media_library by query terms (OR across title words) with optional
 * type filter. Returns up to maxResults items ordered by most recent.
 */
async function dbSearchVideos(q: string, feedType: string, maxResults: number): Promise<VideoItem[]> {
  const terms = q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
  if (terms.length === 0) return [];
  try {
    // Map UI feedType → DB type column value
    const typeMap: Record<string, string> = {
      movies: "movie",
      drama:  "drama",
      reels:  "clip",
      live:   "live",
    };
    const dbType = typeMap[feedType];

    const titleOr = or(...terms.map(t => ilike(mediaLibrary.title, `%${t}%`)))!;
    const conditions = [
      eq(mediaLibrary.isActive, true),
      titleOr,
      ...(dbType ? [sql`${mediaLibrary.type} = ${dbType}`] : []),
    ];

    const rows = await db
      .select()
      .from(mediaLibrary)
      .where(and(...conditions))
      .orderBy(sql`${mediaLibrary.createdAt} DESC`)
      .limit(maxResults);

    return rows.map(mlToVideoItem).filter((v): v is VideoItem => v !== null);
  } catch {
    return [];
  }
}

/** Look up a video by its YouTube ID in the media_library table */
async function dbGetVideoById(videoId: string): Promise<VideoItem | null> {
  try {
    const rows = await db
      .select()
      .from(mediaLibrary)
      .where(ilike(mediaLibrary.videoUrl, `%${videoId}%`))
      .limit(1);
    if (!rows.length || !rows[0]) return null;
    return mlToVideoItem(rows[0]);
  } catch {
    return null;
  }
}

// ── DB browse by type (for drama/movie feeds) ─────────────────────────────────
const PAGE_SIZE_FEED = 50;

/**
 * Browse media_library by type with pagination.
 * Uses a numeric string pageToken as an offset so the caller can paginate
 * without needing YouTube cursor tokens.
 */
async function dbGetByType(
  type: "drama" | "movie",
  pageToken: string | undefined,
): Promise<VideoFeed> {
  const offset = pageToken ? parseInt(pageToken, 10) : 0;
  try {
    const rows = await db
      .select()
      .from(mediaLibrary)
      .where(and(eq(mediaLibrary.isActive, true), sql`${mediaLibrary.type} = ${type}`))
      .orderBy(desc(mediaLibrary.createdAt))
      .limit(PAGE_SIZE_FEED)
      .offset(isNaN(offset) ? 0 : offset);

    const items = rows.map(mlToVideoItem).filter((v): v is VideoItem => v !== null);
    const nextOffset = offset + PAGE_SIZE_FEED;
    const nextPageToken = items.length >= PAGE_SIZE_FEED ? String(nextOffset) : null;

    return {
      items,
      nextPageToken,
      prevPageToken: offset > 0 ? String(Math.max(0, offset - PAGE_SIZE_FEED)) : null,
      totalResults:  null,
      regionCode:    "ALL",
      feedType:      type,
    };
  } catch {
    return { items: [], nextPageToken: null, prevPageToken: null, totalResults: 0, regionCode: "ALL", feedType: type };
  }
}

/**
 * Persist VideoItems from a live YouTube search back to media_library
 * so they're served from DB on subsequent requests (quota-free).
 */
function persistYtItemsToDb(items: VideoItem[], type: "drama" | "movie"): void {
  void (async () => {
    for (const v of items) {
      try {
        await db.insert(mediaLibrary).values({
          title:        v.title,
          type,
          videoUrl:     `https://www.youtube.com/watch?v=${v.id}`,
          thumbnailUrl: v.thumbnails.high?.url ?? v.thumbnails.medium?.url ?? v.thumbnails.default.url,
          description:  `${v.channelTitle} — auto-discovered`,
          country:      v.regionCode ?? "PK",
          language:     type === "drama" ? "ur" : "hi",
          source:       "yt-live-feed",
          isActive:     true,
          addedBy:      "bot:live-feed",
          durationSecs: v.duration ? (() => {
            const m = v.duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
            if (!m) return null;
            return (parseInt(m[1] ?? "0") * 3600) + (parseInt(m[2] ?? "0") * 60) + parseInt(m[3] ?? "0");
          })() : null,
        } satisfies Partial<InsertMedia>)
        .onConflictDoNothing({ target: mediaLibrary.videoUrl });
      } catch { /* ignore */ }
    }
  })();
}

/** Get media_library rows that share words with the given title (for related videos) */
async function dbGetRelated(videoId: string, maxResults: number): Promise<VideoItem[]> {
  try {
    const rows = await db
      .select()
      .from(mediaLibrary)
      .where(
        and(
          eq(mediaLibrary.isActive, true),
          // exclude the video itself
          sql`NOT (${mediaLibrary.videoUrl} ILIKE ${'%' + videoId + '%'})`,
        ),
      )
      .orderBy(sql`random()`)
      .limit(maxResults);
    return rows.map(mlToVideoItem).filter((v): v is VideoItem => v !== null);
  } catch {
    return [];
  }
}

function toVideoItem(v: MockVideo, regionCode: string, feedType: string): VideoItem {
  return {
    id:            v.id,
    title:         v.title,
    description:   v.description,
    channelId:     v.channelId,
    channelTitle:  v.channelTitle,
    publishedAt:   v.publishedAt,
    thumbnails:    ytThumbs(v.id),
    duration:      v.duration || null,
    viewCount:     v.viewCount || null,
    likeCount:     v.likeCount || null,
    categoryId:    v.categoryId || null,
    regionCode,
    liveStatus:    v.liveStatus || null,
    feedType,
    seriesId:      null,  // mock/pool videos are standalone
    episodeNumber: null,
  };
}

/** Filter videos by region — include global (empty regions array) + region-specific content */
function byRegion(videos: MockVideo[], regionCode: string): MockVideo[] {
  return videos.filter(
    (v) => v.regions.length === 0 || v.regions.includes(regionCode)
  );
}

/** Simple deterministic pagination using page tokens encoded as "offset:N" */
const PAGE_SIZE = 12;

function paginate(
  items: VideoItem[],
  pageToken?: string
): { items: VideoItem[]; nextPageToken: string | null; prevPageToken: string | null } {
  const offset = pageToken ? parseInt(pageToken.replace("offset:", ""), 10) || 0 : 0;
  const page = items.slice(offset, offset + PAGE_SIZE);
  const next = offset + PAGE_SIZE < items.length ? `offset:${offset + PAGE_SIZE}` : null;
  const prev = offset > 0 ? `offset:${Math.max(0, offset - PAGE_SIZE)}` : null;
  return { items: page, nextPageToken: next, prevPageToken: prev };
}

// ── Live YouTube API types ─────────────────────────────────────────────────────

interface YTSnippet {
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnails: {
    default?: { url: string; width?: number; height?: number };
    medium?:  { url: string; width?: number; height?: number };
    high?:    { url: string; width?: number; height?: number };
    maxres?:  { url: string; width?: number; height?: number };
  };
  liveBroadcastContent?: string;
  categoryId?: string;
}

interface YTSearchItem {
  id: { videoId: string };
  snippet: YTSnippet;
}

interface YTVideoItem {
  id: string;
  snippet: YTSnippet;
  contentDetails?: { duration: string };
  statistics?: { viewCount?: string; likeCount?: string };
}

interface YTListResponse<T> {
  nextPageToken?: string;
  prevPageToken?: string;
  pageInfo?: { totalResults?: number };
  items: T[];
}

/** Map a raw YouTube /videos item → our VideoItem format */
function ytVideoToItem(v: YTVideoItem, regionCode: string, feedType: string): VideoItem {
  const sn = v.snippet;
  return {
    id:            v.id,
    title:         sn.title,
    description:   sn.description,
    channelId:     sn.channelId,
    channelTitle:  sn.channelTitle,
    publishedAt:   sn.publishedAt,
    thumbnails: {
      default: sn.thumbnails.default ?? { url: `https://i.ytimg.com/vi/${v.id}/default.jpg` },
      medium:  sn.thumbnails.medium  ?? sn.thumbnails.high,
      high:    sn.thumbnails.maxres  ?? sn.thumbnails.high,
    },
    duration:      v.contentDetails?.duration ?? null,
    viewCount:     v.statistics?.viewCount    ?? null,
    likeCount:     v.statistics?.likeCount    ?? null,
    categoryId:    sn.categoryId              ?? null,
    regionCode,
    liveStatus:    sn.liveBroadcastContent === "live" ? "live" : null,
    feedType,
    seriesId:      null,
    episodeNumber: null,
  };
}

/**
 * Batch-fetch full video details (duration, stats) for a list of IDs.
 * One call to /videos?part=snippet,contentDetails,statistics
 */
async function ytFetchDetails(ids: string[], regionCode: string, feedType: string): Promise<VideoItem[]> {
  if (!ids.length) return [];
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part", "snippet,contentDetails,statistics");
  url.searchParams.set("id", ids.join(","));
  url.searchParams.set("key", YT_API_KEY);
  const res = await fetch(url.toString());
  if (!res.ok) {
    const text = await checkAndMarkQuota(res);
    throw new Error(`YouTube /videos ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json() as YTListResponse<YTVideoItem>;
  return (data.items ?? [])
    .map((v) => ytVideoToItem(v, regionCode, feedType))
    .filter((v) => isSafeVideo(v.title, v.description, v.categoryId));
}

/**
 * Live search — calls /search then enriches with /videos for duration+stats.
 * safeSearch=strict + NSFW keyword filter applied as a core system requirement.
 * Results arrive in YouTube's own relevance order, untouched.
 */
async function liveYouTubeSearch(
  q: string,
  regionCode: string,
  feedType: string,
  pageToken: string | undefined,
  hl: string,
): Promise<VideoFeed> {
  const url = new URL(`${YT_API_BASE}/search`);
  url.searchParams.set("part", "snippet");
  url.searchParams.set("q", q);
  url.searchParams.set("type", "video");
  url.searchParams.set("safeSearch", "strict");
  url.searchParams.set("regionCode", regionCode);
  url.searchParams.set("hl", hl);
  url.searchParams.set("maxResults", "20");
  url.searchParams.set("key", YT_API_KEY);
  if (pageToken)             url.searchParams.set("pageToken", pageToken);
  if (feedType === "live")   url.searchParams.set("eventType", "live");
  if (feedType === "reels")  url.searchParams.set("videoDuration", "short");
  if (feedType === "movies") url.searchParams.set("videoType", "movie");

  const res = await fetch(url.toString());
  if (!res.ok) {
    const text = await checkAndMarkQuota(res);
    throw new Error(`YouTube /search ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json() as YTListResponse<YTSearchItem>;

  const ids = (data.items ?? []).map((i) => i.id.videoId).filter(Boolean);
  const items = await ytFetchDetails(ids, regionCode, feedType);

  return {
    items,
    nextPageToken: data.nextPageToken ?? null,
    prevPageToken: data.prevPageToken ?? null,
    totalResults:  data.pageInfo?.totalResults ?? items.length,
    regionCode,
    feedType,
  };
}

/**
 * Live trending/feed — YouTube mostPopular chart for the user's region.
 */
async function liveYouTubeFeed(
  regionCode: string,
  categoryId: string | undefined,
  feedType: string,
  pageToken: string | undefined,
  hl: string,
): Promise<VideoFeed> {
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part", "snippet,contentDetails,statistics");
  url.searchParams.set("chart", "mostPopular");
  url.searchParams.set("regionCode", regionCode);
  url.searchParams.set("hl", hl);
  url.searchParams.set("maxResults", "20");
  url.searchParams.set("key", YT_API_KEY);
  if (pageToken) url.searchParams.set("pageToken", pageToken);
  if (categoryId) url.searchParams.set("videoCategoryId", categoryId);

  const res = await fetch(url.toString());
  if (!res.ok) {
    const text = await checkAndMarkQuota(res);
    throw new Error(`YouTube /videos trending ${res.status}: ${text.slice(0, 200)}`);
  }
  const data = await res.json() as YTListResponse<YTVideoItem>;

  const items = (data.items ?? [])
    .map((v) => ytVideoToItem(v, regionCode, feedType))
    .filter((v) => isSafeVideo(v.title, v.description, v.categoryId));

  return {
    items,
    nextPageToken: data.nextPageToken ?? null,
    prevPageToken: data.prevPageToken ?? null,
    totalResults:  data.pageInfo?.totalResults ?? items.length,
    regionCode,
    feedType,
  };
}

/**
 * Live single-video detail lookup via /videos?id=
 */
async function liveYouTubeVideoById(videoId: string): Promise<VideoItem | null> {
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part", "snippet,contentDetails,statistics");
  url.searchParams.set("id", videoId);
  url.searchParams.set("key", YT_API_KEY);
  const res = await fetch(url.toString());
  if (!res.ok) return null;
  const data = await res.json() as YTListResponse<YTVideoItem>;
  const v = data.items?.[0];
  if (!v) return null;
  const item = ytVideoToItem(v, "US", "any");
  return isSafeVideo(item.title, item.description, item.categoryId) ? item : null;
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function getVideoFeed(
  regionCode = "US",
  categoryId?: string,
  feedType = "trending",
  pageToken?: string,
  hl = "en"
): Promise<VideoFeed> {
  // ── Drama / Movie feeds: always DB-first, supplement with YouTube search ──
  if (feedType === "drama" || feedType === "movie" || feedType === "movies") {
    const type: "drama" | "movie" = feedType === "movies" ? "movie" : (feedType as "drama" | "movie");
    const dbFeed = await dbGetByType(type, pageToken);

    // If DB has enough content, return it immediately (quota-free)
    if (dbFeed.items.length >= 20) {
      return { ...dbFeed, regionCode, feedType };
    }

    // DB is sparse — supplement with live YouTube search and persist results
    if (hasYouTubeApiKey()) {
      const queries: Record<string, string> = {
        drama: "Pakistani drama episode ARY HUM TV urdu 2024",
        movie: "Hindi Urdu full movie 2024 official",
      };
      try {
        const liveResults = await liveYouTubeSearch(
          queries[type]!,
          regionCode,
          feedType,
          undefined,
          hl,
        );
        // Persist to DB in background (seeds library for future requests)
        persistYtItemsToDb(liveResults.items, type);

        const seen = new Set(dbFeed.items.map(v => v.id));
        const fresh = liveResults.items.filter(v => !seen.has(v.id));
        const merged = [...dbFeed.items, ...fresh].slice(0, PAGE_SIZE_FEED);
        return {
          items: merged,
          nextPageToken: merged.length >= PAGE_SIZE_FEED ? dbFeed.nextPageToken : null,
          prevPageToken: dbFeed.prevPageToken,
          totalResults:  null,
          regionCode,
          feedType,
        };
      } catch {
        // Fall through to whatever DB had
      }
    }

    return { ...dbFeed, regionCode, feedType };
  }

  // ── All other feed types: live YouTube API (trending/reels/live) ──────────
  if (hasYouTubeApiKey() && !isQuotaExhaustedNow()) {
    try {
      return await liveYouTubeFeed(regionCode, categoryId, feedType, pageToken, hl);
    } catch {
      // quota or network error — fall through to offline mode
    }
  }

  // OFFLINE MODE — DB + mock pool
  const regional = byRegion(MOCK_VIDEOS, regionCode);
  let filtered = regional.filter((v) => v.feedTypes.includes(feedType));
  if (categoryId) filtered = filtered.filter((v) => v.categoryId === categoryId);
  const all = filtered.map((v) => toVideoItem(v, regionCode, feedType));
  const { items, nextPageToken, prevPageToken } = paginate(all, pageToken);
  return { items, nextPageToken, prevPageToken, totalResults: all.length, regionCode, feedType };
}

export async function getTrendingVideos(
  regionCode = "US",
  categoryId?: string,
  maxResults = 20
): Promise<VideoFeed> {
  // LIVE MODE — YouTube mostPopular chart
  if (hasYouTubeApiKey() && !isQuotaExhaustedNow()) {
    try {
      return await liveYouTubeFeed(regionCode, categoryId, "trending", undefined, "en");
    } catch {
      // quota or network error — fall through to offline mode
    }
  }
  // OFFLINE MODE
  const regional = byRegion(MOCK_VIDEOS, regionCode);
  let filtered = regional.filter((v) => v.feedTypes.includes("trending"));
  if (categoryId) filtered = filtered.filter((v) => v.categoryId === categoryId);
  const items = filtered.slice(0, maxResults).map((v) => toVideoItem(v, regionCode, "trending"));
  return { items, nextPageToken: null, prevPageToken: null, totalResults: items.length, regionCode, feedType: "trending" };
}

export async function searchVideos(
  q: string,
  regionCode = "US",
  feedType = "any",
  pageToken?: string,
  hl = "en"
): Promise<VideoFeed> {
  // LIVE MODE — direct YouTube search, results in YouTube's own order
  if (hasYouTubeApiKey() && !isQuotaExhaustedNow()) {
    try {
      return await liveYouTubeSearch(q, regionCode, feedType, pageToken, hl);
    } catch {
      // quota or network error — fall through to offline DB search
    }
  }
  // OFFLINE MODE — DB first, mock pool supplement
  const dbResults = await dbSearchVideos(q, feedType, 60);
  const lower = q.toLowerCase();
  const regional = byRegion(MOCK_VIDEOS, regionCode);
  let filtered = regional.filter(
    (v) =>
      v.title.toLowerCase().includes(lower) ||
      v.description.toLowerCase().includes(lower) ||
      v.channelTitle.toLowerCase().includes(lower)
  );
  if (feedType !== "any") filtered = filtered.filter((v) => v.feedTypes.includes(feedType));
  const mockItems = filtered.map((v) => toVideoItem(v, regionCode, feedType));
  const seen = new Set(dbResults.map((v) => v.id));
  const merged = [...dbResults, ...mockItems.filter((v) => !seen.has(v.id))];
  const { items, nextPageToken, prevPageToken } = paginate(merged, pageToken);
  return { items, nextPageToken, prevPageToken, totalResults: merged.length, regionCode, feedType };
}

export async function getVideosByIds(
  ids: string[],
  regionCode = "US",
  feedType = "trending"
): Promise<VideoItem[]> {
  if (hasYouTubeApiKey()) {
    return ytFetchDetails(ids, regionCode, feedType);
  }
  return ids
    .map((id) => MOCK_VIDEOS.find((v) => v.id === id))
    .filter(Boolean)
    .map((v) => toVideoItem(v!, regionCode, feedType));
}

export async function getVideoById(videoId: string): Promise<VideoItem | null> {
  // 1) Check mock pool (fast, synchronous)
  const v = MOCK_VIDEOS.find((m) => m.id === videoId);
  if (v) return toVideoItem(v, "US", v.feedTypes[0] || "trending");
  // 2) Check media_library DB
  const dbItem = await dbGetVideoById(videoId);
  if (dbItem) return dbItem;
  // 3) LIVE MODE — look up via YouTube API (handles live search results)
  if (hasYouTubeApiKey()) {
    return liveYouTubeVideoById(videoId);
  }
  return null;
}

export async function getRelatedVideos(
  videoId: string,
  regionCode = "US",
  maxResults = 10
): Promise<VideoFeed> {
  // 1) Try mock pool related videos
  const source = MOCK_VIDEOS.find((v) => v.id === videoId);
  const catId = source?.categoryId;
  const regional = byRegion(MOCK_VIDEOS, regionCode);
  const mockRelated = regional
    .filter((v) => v.id !== videoId && (!catId || v.categoryId === catId))
    .slice(0, maxResults)
    .map((v) => toVideoItem(v, regionCode, "related"));

  // 2) Supplement with DB results when mock pool is thin
  let items = mockRelated;
  if (mockRelated.length < maxResults) {
    const dbItems = await dbGetRelated(videoId, maxResults - mockRelated.length + 5);
    const seen = new Set(mockRelated.map(v => v.id));
    const fresh = dbItems.filter(v => !seen.has(v.id)).slice(0, maxResults - mockRelated.length);
    items = [...mockRelated, ...fresh];
  }

  return { items, nextPageToken: null, prevPageToken: null, totalResults: items.length, regionCode, feedType: "related" };
}

export async function getCategories(regionCode = "US", _hl = "en"): Promise<VideoCategory[]> {
  // Return full category list; in real implementation this would be region-filtered
  void regionCode;
  return MOCK_CATEGORIES;
}
