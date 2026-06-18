/**
 * YouTube service — serves content from the media_library DB first,
 * with a MOCK_VIDEOS fallback for items not yet indexed.
 * Uses real YouTube video IDs so iFrame embeds and ytimg.com thumbnails work
 * with zero API keys required.
 */
import { MOCK_VIDEOS, MOCK_CATEGORIES, type MockVideo } from "./mock-data.js";
import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { eq, ne, ilike, or, and, sql } from "drizzle-orm";
import type { MediaItem } from "@workspace/db";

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

function mlToVideoItem(row: MediaItem): VideoItem | null {
  const ytId = ytIdFromUrl(row.videoUrl);
  if (!ytId) return null;
  return {
    id:            ytId,
    title:         row.title,
    description:   row.description ?? "",
    channelId:     row.source ?? "unknown",
    channelTitle:  row.addedBy ?? row.source ?? "Karor",
    publishedAt:   row.createdAt.toISOString(),
    thumbnails:    ytThumbs(ytId),
    duration:      null,
    viewCount:     null,
    likeCount:     null,
    categoryId:    null,
    regionCode:    row.country ?? null,
    liveStatus:    row.type === "live" ? "live" : null,
    feedType:      row.type ?? "trending",
    seriesId:      row.seriesId      ?? null,
    episodeNumber: row.episodeNumber ?? null,
  };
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

// ── Public API ────────────────────────────────────────────────────────────────

export async function getVideoFeed(
  regionCode = "US",
  categoryId?: string,
  feedType = "trending",
  pageToken?: string,
  _hl = "en"
): Promise<VideoFeed> {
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
  _hl = "en"
): Promise<VideoFeed> {
  const lower = q.toLowerCase();
  const regional = byRegion(MOCK_VIDEOS, regionCode);
  let filtered = regional.filter(
    (v) =>
      v.title.toLowerCase().includes(lower) ||
      v.description.toLowerCase().includes(lower) ||
      v.channelTitle.toLowerCase().includes(lower)
  );
  if (feedType !== "any") filtered = filtered.filter((v) => v.feedTypes.includes(feedType));
  const all = filtered.map((v) => toVideoItem(v, regionCode, feedType));
  const { items, nextPageToken, prevPageToken } = paginate(all, pageToken);
  return { items, nextPageToken, prevPageToken, totalResults: all.length, regionCode, feedType };
}

export async function getVideosByIds(
  ids: string[],
  regionCode = "US",
  feedType = "trending"
): Promise<VideoItem[]> {
  return ids
    .map((id) => MOCK_VIDEOS.find((v) => v.id === id))
    .filter(Boolean)
    .map((v) => toVideoItem(v!, regionCode, feedType));
}

export async function getVideoById(videoId: string): Promise<VideoItem | null> {
  // 1) Check mock pool first (fast, synchronous)
  const v = MOCK_VIDEOS.find((m) => m.id === videoId);
  if (v) return toVideoItem(v, "US", v.feedTypes[0] || "trending");
  // 2) Fall back to the indexed media_library
  return dbGetVideoById(videoId);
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
