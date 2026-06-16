/**
 * Mock YouTube service — returns static hardcoded data.
 * Uses real YouTube video IDs so iFrame embeds and ytimg.com thumbnails work
 * with zero API keys required.
 */
import { MOCK_VIDEOS, MOCK_CATEGORIES, type MockVideo } from "./mock-data.js";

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

function toVideoItem(v: MockVideo, regionCode: string, feedType: string): VideoItem {
  return {
    id: v.id,
    title: v.title,
    description: v.description,
    channelId: v.channelId,
    channelTitle: v.channelTitle,
    publishedAt: v.publishedAt,
    thumbnails: ytThumbs(v.id),
    duration: v.duration || null,
    viewCount: v.viewCount || null,
    likeCount: v.likeCount || null,
    categoryId: v.categoryId || null,
    regionCode,
    liveStatus: v.liveStatus || null,
    feedType,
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
  const v = MOCK_VIDEOS.find((m) => m.id === videoId);
  if (!v) return null;
  return toVideoItem(v, "US", v.feedTypes[0] || "trending");
}

export async function getRelatedVideos(
  videoId: string,
  regionCode = "US",
  maxResults = 10
): Promise<VideoFeed> {
  const source = MOCK_VIDEOS.find((v) => v.id === videoId);
  const catId = source?.categoryId;
  const regional = byRegion(MOCK_VIDEOS, regionCode);
  const related = regional
    .filter((v) => v.id !== videoId && (!catId || v.categoryId === catId))
    .slice(0, maxResults)
    .map((v) => toVideoItem(v, regionCode, "related"));
  return { items: related, nextPageToken: null, prevPageToken: null, totalResults: related.length, regionCode, feedType: "related" };
}

export async function getCategories(regionCode = "US", _hl = "en"): Promise<VideoCategory[]> {
  // Return full category list; in real implementation this would be region-filtered
  void regionCode;
  return MOCK_CATEGORIES;
}
