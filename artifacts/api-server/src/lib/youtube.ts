import { cache, TTL } from "./cache.js";
import { logger } from "./logger.js";
import { isSafeVideo } from "./nsfw-filter.js";

const BASE = "https://www.googleapis.com/youtube/v3";

function getApiKey(): string {
  const key = process.env["YOUTUBE_API_KEY"];
  if (!key) throw new Error("YOUTUBE_API_KEY environment variable is not set");
  return key;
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

interface YouTubeVideoResource {
  id: string;
  snippet: {
    title: string;
    description: string;
    channelId: string;
    channelTitle: string;
    publishedAt: string;
    thumbnails: {
      default?: { url: string; width?: number; height?: number };
      medium?: { url: string; width?: number; height?: number };
      high?: { url: string; width?: number; height?: number };
    };
    categoryId?: string;
    liveBroadcastContent?: string;
  };
  contentDetails?: {
    duration?: string;
  };
  statistics?: {
    viewCount?: string;
    likeCount?: string;
  };
}

interface YouTubeSearchResource {
  id: { videoId?: string; kind: string };
  snippet: {
    title: string;
    description: string;
    channelId: string;
    channelTitle: string;
    publishedAt: string;
    thumbnails: {
      default?: { url: string; width?: number; height?: number };
      medium?: { url: string; width?: number; height?: number };
      high?: { url: string; width?: number; height?: number };
    };
    liveBroadcastContent?: string;
  };
}

function mapThumbnails(raw: YouTubeVideoResource["snippet"]["thumbnails"]): Thumbnails {
  const def = raw.default || raw.medium || raw.high;
  return {
    default: { url: def?.url || "", width: def?.width, height: def?.height },
    medium: raw.medium ? { url: raw.medium.url, width: raw.medium.width, height: raw.medium.height } : undefined,
    high: raw.high ? { url: raw.high.url, width: raw.high.width, height: raw.high.height } : undefined,
  };
}

function resourceToItem(r: YouTubeVideoResource, regionCode: string, feedType: string): VideoItem | null {
  const title = r.snippet.title || "";
  const desc = r.snippet.description || "";
  const catId = r.snippet.categoryId || null;

  if (!isSafeVideo(title, desc, catId)) return null;

  return {
    id: r.id,
    title,
    description: desc,
    channelId: r.snippet.channelId,
    channelTitle: r.snippet.channelTitle,
    publishedAt: r.snippet.publishedAt,
    thumbnails: mapThumbnails(r.snippet.thumbnails),
    duration: r.contentDetails?.duration || null,
    viewCount: r.statistics?.viewCount || null,
    likeCount: r.statistics?.likeCount || null,
    categoryId: catId,
    regionCode,
    liveStatus: r.snippet.liveBroadcastContent || null,
    feedType,
  };
}

export async function getTrendingVideos(
  regionCode = "US",
  categoryId?: string,
  maxResults = 20
): Promise<VideoFeed> {
  const cacheKey = `trending:${regionCode}:${categoryId ?? ""}:${maxResults}`;
  const cached = cache.get<VideoFeed>(cacheKey);
  if (cached) return cached;

  const key = getApiKey();
  const params = new URLSearchParams({
    part: "snippet,contentDetails,statistics",
    chart: "mostPopular",
    regionCode,
    maxResults: String(maxResults),
    safeSearch: "strict",
    key,
  });
  if (categoryId) params.set("videoCategoryId", categoryId);

  const res = await fetch(`${BASE}/videos?${params}`);
  if (!res.ok) {
    const text = await res.text();
    logger.error({ status: res.status, body: text }, "YouTube videos API error");
    throw new Error(`YouTube API error: ${res.status}`);
  }

  const data = (await res.json()) as {
    items?: YouTubeVideoResource[];
    nextPageToken?: string;
    prevPageToken?: string;
    pageInfo?: { totalResults?: number };
  };

  const items = (data.items || [])
    .map((r) => resourceToItem(r, regionCode, "trending"))
    .filter(Boolean) as VideoItem[];

  const feed: VideoFeed = {
    items,
    nextPageToken: data.nextPageToken || null,
    prevPageToken: data.prevPageToken || null,
    totalResults: data.pageInfo?.totalResults || null,
    regionCode,
    feedType: "trending",
  };

  cache.set(cacheKey, feed, TTL.TRENDING);
  return feed;
}

export async function getVideoFeed(
  regionCode = "US",
  categoryId?: string,
  feedType = "trending",
  pageToken?: string,
  hl = "en"
): Promise<VideoFeed> {
  const cacheKey = `feed:${regionCode}:${categoryId ?? ""}:${feedType}:${pageToken ?? ""}:${hl}`;
  const cached = cache.get<VideoFeed>(cacheKey);
  if (cached) return cached;

  const key = getApiKey();

  if (feedType === "live") {
    const params = new URLSearchParams({
      part: "snippet",
      type: "video",
      eventType: "live",
      safeSearch: "strict",
      regionCode,
      relevanceLanguage: hl,
      maxResults: "20",
      key,
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`${BASE}/search?${params}`);
    if (!res.ok) {
      const text = await res.text();
      logger.error({ status: res.status, body: text }, "YouTube search API error");
      throw new Error(`YouTube API error: ${res.status}`);
    }

    const data = (await res.json()) as {
      items?: YouTubeSearchResource[];
      nextPageToken?: string;
      prevPageToken?: string;
      pageInfo?: { totalResults?: number };
    };

    const videoIds = (data.items || [])
      .filter((r) => r.id.videoId)
      .map((r) => r.id.videoId!);

    let items: VideoItem[] = [];
    if (videoIds.length > 0) {
      items = await getVideosByIds(videoIds, regionCode, "live");
    }

    const feed: VideoFeed = {
      items,
      nextPageToken: data.nextPageToken || null,
      prevPageToken: data.prevPageToken || null,
      totalResults: data.pageInfo?.totalResults || null,
      regionCode,
      feedType: "live",
    };

    cache.set(cacheKey, feed, TTL.FEED);
    return feed;
  }

  if (feedType === "reels") {
    const params = new URLSearchParams({
      part: "snippet",
      type: "video",
      videoDuration: "short",
      safeSearch: "strict",
      regionCode,
      relevanceLanguage: hl,
      maxResults: "20",
      order: "viewCount",
      key,
    });
    if (pageToken) params.set("pageToken", pageToken);
    if (categoryId) params.set("videoCategoryId", categoryId);

    const res = await fetch(`${BASE}/search?${params}`);
    if (!res.ok) {
      const text = await res.text();
      logger.error({ status: res.status, body: text }, "YouTube search (reels) API error");
      throw new Error(`YouTube API error: ${res.status}`);
    }

    const data = (await res.json()) as {
      items?: YouTubeSearchResource[];
      nextPageToken?: string;
      prevPageToken?: string;
      pageInfo?: { totalResults?: number };
    };

    const videoIds = (data.items || [])
      .filter((r) => r.id.videoId)
      .map((r) => r.id.videoId!);

    let items: VideoItem[] = [];
    if (videoIds.length > 0) {
      items = await getVideosByIds(videoIds, regionCode, "reels");
    }

    const feed: VideoFeed = {
      items,
      nextPageToken: data.nextPageToken || null,
      prevPageToken: data.prevPageToken || null,
      totalResults: data.pageInfo?.totalResults || null,
      regionCode,
      feedType: "reels",
    };

    cache.set(cacheKey, feed, TTL.FEED);
    return feed;
  }

  if (feedType === "movies") {
    const params = new URLSearchParams({
      part: "snippet",
      type: "video",
      videoType: "movie",
      safeSearch: "strict",
      regionCode,
      relevanceLanguage: hl,
      maxResults: "20",
      key,
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await fetch(`${BASE}/search?${params}`);
    if (!res.ok) {
      const text = await res.text();
      logger.error({ status: res.status, body: text }, "YouTube search (movies) API error");
      throw new Error(`YouTube API error: ${res.status}`);
    }

    const data = (await res.json()) as {
      items?: YouTubeSearchResource[];
      nextPageToken?: string;
      prevPageToken?: string;
      pageInfo?: { totalResults?: number };
    };

    const videoIds = (data.items || [])
      .filter((r) => r.id.videoId)
      .map((r) => r.id.videoId!);

    let items: VideoItem[] = [];
    if (videoIds.length > 0) {
      items = await getVideosByIds(videoIds, regionCode, "movies");
    }

    const feed: VideoFeed = {
      items,
      nextPageToken: data.nextPageToken || null,
      prevPageToken: data.prevPageToken || null,
      totalResults: data.pageInfo?.totalResults || null,
      regionCode,
      feedType: "movies",
    };

    cache.set(cacheKey, feed, TTL.FEED);
    return feed;
  }

  return getTrendingVideos(regionCode, categoryId, 20);
}

export async function searchVideos(
  q: string,
  regionCode = "US",
  feedType = "any",
  pageToken?: string,
  hl = "en"
): Promise<VideoFeed> {
  const cacheKey = `search:${regionCode}:${feedType}:${q}:${pageToken ?? ""}`;
  const cached = cache.get<VideoFeed>(cacheKey);
  if (cached) return cached;

  const key = getApiKey();
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    q,
    safeSearch: "strict",
    regionCode,
    relevanceLanguage: hl,
    maxResults: "20",
    key,
  });
  if (pageToken) params.set("pageToken", pageToken);
  if (feedType === "movies") params.set("videoType", "movie");
  if (feedType === "reels") params.set("videoDuration", "short");
  if (feedType === "live") params.set("eventType", "live");

  const res = await fetch(`${BASE}/search?${params}`);
  if (!res.ok) {
    const text = await res.text();
    logger.error({ status: res.status, body: text }, "YouTube search API error");
    throw new Error(`YouTube API error: ${res.status}`);
  }

  const data = (await res.json()) as {
    items?: YouTubeSearchResource[];
    nextPageToken?: string;
    prevPageToken?: string;
    pageInfo?: { totalResults?: number };
  };

  const videoIds = (data.items || [])
    .filter((r) => r.id.videoId)
    .map((r) => r.id.videoId!);

  let items: VideoItem[] = [];
  if (videoIds.length > 0) {
    items = await getVideosByIds(videoIds, regionCode, feedType);
  }

  const feed: VideoFeed = {
    items,
    nextPageToken: data.nextPageToken || null,
    prevPageToken: data.prevPageToken || null,
    totalResults: data.pageInfo?.totalResults || null,
    regionCode,
    feedType,
  };

  cache.set(cacheKey, feed, TTL.SEARCH);
  return feed;
}

export async function getVideosByIds(
  ids: string[],
  regionCode = "US",
  feedType = "trending"
): Promise<VideoItem[]> {
  const key = getApiKey();
  const params = new URLSearchParams({
    part: "snippet,contentDetails,statistics",
    id: ids.join(","),
    key,
  });

  const res = await fetch(`${BASE}/videos?${params}`);
  if (!res.ok) {
    const text = await res.text();
    logger.error({ status: res.status, body: text }, "YouTube video details API error");
    throw new Error(`YouTube API error: ${res.status}`);
  }

  const data = (await res.json()) as { items?: YouTubeVideoResource[] };
  return (data.items || [])
    .map((r) => resourceToItem(r, regionCode, feedType))
    .filter(Boolean) as VideoItem[];
}

export async function getVideoById(videoId: string): Promise<VideoItem | null> {
  const cacheKey = `video:${videoId}`;
  const cached = cache.get<VideoItem>(cacheKey);
  if (cached) return cached;

  const items = await getVideosByIds([videoId], "US", "trending");
  const item = items[0] || null;
  if (item) cache.set(cacheKey, item, TTL.VIDEO_DETAIL);
  return item;
}

export async function getRelatedVideos(
  videoId: string,
  regionCode = "US",
  maxResults = 10
): Promise<VideoFeed> {
  const cacheKey = `related:${videoId}:${regionCode}:${maxResults}`;
  const cached = cache.get<VideoFeed>(cacheKey);
  if (cached) return cached;

  const key = getApiKey();

  const videoDetail = await getVideoById(videoId);
  const searchQuery = videoDetail ? videoDetail.title : "";

  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    q: searchQuery || "popular",
    safeSearch: "strict",
    regionCode,
    maxResults: String(maxResults),
    key,
  });
  if (videoDetail?.categoryId) params.set("videoCategoryId", videoDetail.categoryId);

  const res = await fetch(`${BASE}/search?${params}`);
  if (!res.ok) {
    const text = await res.text();
    logger.error({ status: res.status, body: text }, "YouTube related API error");
    return { items: [], nextPageToken: null, prevPageToken: null, totalResults: null, regionCode, feedType: "related" };
  }

  const data = (await res.json()) as {
    items?: YouTubeSearchResource[];
    nextPageToken?: string;
    pageInfo?: { totalResults?: number };
  };

  const videoIds = (data.items || [])
    .filter((r) => r.id.videoId && r.id.videoId !== videoId)
    .map((r) => r.id.videoId!);

  let items: VideoItem[] = [];
  if (videoIds.length > 0) {
    items = await getVideosByIds(videoIds, regionCode, "related");
  }

  const feed: VideoFeed = {
    items,
    nextPageToken: data.nextPageToken || null,
    prevPageToken: null,
    totalResults: data.pageInfo?.totalResults || null,
    regionCode,
    feedType: "related",
  };

  cache.set(cacheKey, feed, TTL.FEED);
  return feed;
}

export async function getCategories(regionCode = "US", hl = "en"): Promise<VideoCategory[]> {
  const cacheKey = `categories:${regionCode}:${hl}`;
  const cached = cache.get<VideoCategory[]>(cacheKey);
  if (cached) return cached;

  const key = getApiKey();
  const params = new URLSearchParams({ part: "snippet", regionCode, hl, key });

  const res = await fetch(`${BASE}/videoCategories?${params}`);
  if (!res.ok) {
    const text = await res.text();
    logger.error({ status: res.status, body: text }, "YouTube categories API error");
    throw new Error(`YouTube API error: ${res.status}`);
  }

  const data = (await res.json()) as {
    items?: { id: string; snippet: { title: string; assignable: boolean } }[];
  };

  const cats: VideoCategory[] = (data.items || [])
    .filter((c) => c.snippet.assignable)
    .map((c) => ({ id: c.id, title: c.snippet.title, assignable: c.snippet.assignable }));

  cache.set(cacheKey, cats, TTL.CATEGORIES);
  return cats;
}
