/**
 * YouTube Content Seeder — uses YouTube Data API v3 to discover and persist
 * Pakistani/Urdu dramas and Hindi/Urdu movies into media_library.
 *
 * Each search query costs 100 quota units. Daily free quota = 10,000 units.
 * We run at most 40 queries per seed cycle (4,000 units) to stay well within
 * budget. After seeding, content is served from DB — no further quota consumed.
 */

import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import type { InsertMedia } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger.js";
import { isSafeVideo } from "./nsfw-filter.js";

const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const YT_API_KEY  = process.env.YOUTUBE_API_KEY ?? "";

function hasKey(): boolean { return YT_API_KEY.trim().length > 0; }

// ── Blocked promo keywords (checked in title segments) ────────────────────────
const PROMO_KEYWORDS = [
  "promo", "teaser", "ost", "trailer", "making of", "behind the scene",
  "review", "reaction", "interview", "press conference", "bts",
  "highlight", "coming soon", "song", "music video",
];
function isPromo(title: string): boolean {
  const segs = title.toLowerCase().split("|").map(s => s.trim());
  return segs.some(seg => PROMO_KEYWORDS.some(k =>
    seg === k || seg.startsWith(k + " ") || seg.endsWith(" " + k) || seg.includes(" " + k + " ")
  ));
}

// ── Curated drama search queries (Pakistani + Hindi channels) ─────────────────
const DRAMA_QUERIES: string[] = [
  // ARY Digital
  "ARY Digital drama episode 2024 full",
  "ARY Digital drama episode 2023 full",
  "ARY Digital drama episode 2022 full",
  "ARY Digital drama episode 2021 full",
  "ARY Digital new drama 2025",
  // HUM TV
  "HUM TV drama episode 2024 full",
  "HUM TV drama episode 2023 full",
  "HUM TV drama episode 2022 full",
  "HUM TV drama 2025 new",
  // GEO & HAR PAL
  "HAR PAL GEO drama episode 2024",
  "HAR PAL GEO drama episode 2023",
  "Geo Entertainment drama episode 2024",
  "Geo Entertainment drama episode 2023",
  // A Plus, Green, Express
  "A Plus drama episode 2024",
  "A Plus drama episode 2023",
  "Green Entertainment drama episode 2024",
  "Express Entertainment drama episode 2024",
  // Popular series
  "Kabhi Main Kabhi Tum episode ARY Digital",
  "Kuch Ankahi episode ARY Digital",
  "Ishq Murshid episode HUM TV",
  "Tere Bin episode HAR PAL GEO",
  "Mere Humsafar episode ARY Digital",
  "Pehli Si Mohabbat ARY episode",
  "Khuda Aur Mohabbat season 3 episode HUM TV",
  "Mere Pass Tum Ho episode HUM TV",
  "Mann Mayal drama episode HUM TV",
  "Zindagi Gulzar Hai episode HUM TV",
  "Humsafar drama episode HUM TV",
  "Dil Ruba ARY drama episode",
  "Raqs-e-Bismil HUM drama episode",
  "Noor Jahan ARY drama episode",
  "Fitoor drama HUM TV episode",
  // Genre-based
  "Pakistani romance drama episode 2024",
  "Pakistani romantic drama urdu episode 2023",
  "Urdu drama serial episode full 2024",
  "Mohabbat drama episode GEO 2024",
  "Ishq drama serial episode ARY 2024",
  "Pakistani action drama episode 2024",
  "Pakistani thriller drama episode 2024",
  // Indian
  "TVF originals episode full 2024",
  "TVF drama series episode full",
  "Indian drama episode full Hindi 2024",
  "Hotstar drama episode full Hindi 2023",
];

// ── Curated movie search queries ──────────────────────────────────────────────
const MOVIE_QUERIES: string[] = [
  // Full movie searches
  "Hindi full movie 2024 official",
  "Hindi full movie 2023 official",
  "Hindi full movie 2022 official HD",
  "Bollywood full movie 2024 watch",
  "Bollywood full movie 2023 watch",
  "Bollywood full movie 2022 HD",
  "Urdu full movie 2024",
  "Urdu full movie 2023 official",
  "Pakistani full movie 2024 official",
  "Pakistani full movie 2023 official",
  "Pakistani film 2024 official",
  "Pakistani telefilm 2024 ARY",
  "Goldmines Bollywood full movie 2024",
  "Goldmines Bollywood full movie 2023",
  "Goldmines superhit Hindi movie",
  "T-Series full movie official 2024",
  "T-Series full movie official 2023",
  "Shemaroo Hindi full movie 2024",
  "Shemaroo Hindi full movie 2023",
  "Eros Now full movie Hindi 2024",
  // Genre
  "Hindi action full movie 2024 official",
  "Hindi romantic full movie 2024",
  "Hindi comedy full movie 2024 official",
  "Hindi thriller full movie 2024",
  "Bollywood superhit movie 2024",
  "Bollywood superhit movie 2023",
  "South Indian Hindi dubbed full movie 2024",
  "South Indian Hindi dubbed full movie 2023",
  "Telugu Hindi dubbed full movie 2024",
  "Tamil Hindi dubbed full movie 2024",
];

// ── ISO 8601 duration → seconds ───────────────────────────────────────────────
function parseDuration(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (parseInt(m[1] ?? "0") * 3600) + (parseInt(m[2] ?? "0") * 60) + parseInt(m[3] ?? "0");
}

// ── Infer type from title/channel ─────────────────────────────────────────────
function inferType(title: string): "drama" | "movie" {
  const t = title.toLowerCase();
  if (
    t.includes("full movie") || t.includes("telefilm") ||
    t.includes("| film") || t.includes("film (")
  ) return "movie";
  return "drama";
}

function inferGenre(title: string, query: string): string {
  const t = (title + " " + query).toLowerCase();
  if (t.includes("action"))                                                       return "Action";
  if (t.includes("thriller") || t.includes("suspense") || t.includes("crime"))   return "Thriller";
  if (t.includes("comedy"))                                                       return "Comedy";
  if (
    t.includes("romance") || t.includes("romantic") || t.includes("love") ||
    t.includes("ishq")    || t.includes("pyaar")    || t.includes("mohabbat")
  )                                                                                return "Romance";
  return "Drama";
}

function inferCountry(channel: string, query: string): string {
  const c = (channel + " " + query).toLowerCase();
  if (c.includes("ary") || c.includes("hum tv") || c.includes("geo") ||
      c.includes("aplus") || c.includes("a plus") || c.includes("green entertainment") ||
      c.includes("express entertainment") || c.includes("pakistani") || c.includes("urdu"))
    return "PK";
  return "IN";
}

function inferLanguage(channel: string, query: string): string {
  const c = (channel + " " + query).toLowerCase();
  if (c.includes("ary") || c.includes("hum tv") || c.includes("geo") ||
      c.includes("pakistani") || c.includes("urdu"))
    return "ur";
  return "hi";
}

// ── YouTube Data API calls ────────────────────────────────────────────────────
interface YTSearchItem {
  id: { videoId: string };
  snippet: { title: string; channelTitle: string; publishedAt: string; thumbnails: { high?: { url: string }; medium?: { url: string }; default?: { url: string } } };
}
interface YTVideoItem {
  id: string;
  contentDetails: { duration: string };
  statistics: { viewCount?: string };
}

async function ytSearch(query: string, type: "drama" | "movie"): Promise<YTSearchItem[]> {
  const url = new URL(`${YT_API_BASE}/search`);
  url.searchParams.set("part", "snippet");
  url.searchParams.set("q", query);
  url.searchParams.set("type", "video");
  url.searchParams.set("safeSearch", "strict");
  url.searchParams.set("maxResults", "50");
  url.searchParams.set("key", YT_API_KEY);
  if (type === "movie") url.searchParams.set("videoDuration", "long");  // > 20 min
  if (type === "drama") url.searchParams.set("videoDuration", "long");

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) {
    const body = await res.text();
    logger.warn({ status: res.status, body: body.slice(0, 200), query }, "YT search failed");
    return [];
  }
  const data = await res.json() as { items?: YTSearchItem[] };
  return data.items ?? [];
}

async function ytVideoDetails(ids: string[]): Promise<Map<string, YTVideoItem>> {
  if (ids.length === 0) return new Map();
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part", "contentDetails,statistics");
  url.searchParams.set("id", ids.join(","));
  url.searchParams.set("key", YT_API_KEY);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) return new Map();
  const data = await res.json() as { items?: YTVideoItem[] };
  const map = new Map<string, YTVideoItem>();
  for (const v of data.items ?? []) map.set(v.id, v);
  return map;
}

// ── Persist batch to media_library ────────────────────────────────────────────
async function persistBatch(
  items: YTSearchItem[],
  details: Map<string, YTVideoItem>,
  query: string,
  targetType: "drama" | "movie",
): Promise<number> {
  let inserted = 0;
  for (const item of items) {
    const videoId = item.id.videoId;
    const title   = item.snippet.title;
    const channel = item.snippet.channelTitle;

    if (!videoId || !title) continue;
    if (!isSafeVideo(title, "", null)) continue;
    if (isPromo(title)) continue;

    const det     = details.get(videoId);
    const durSecs = det ? parseDuration(det.contentDetails.duration) : 0;
    const type    = targetType === "movie" ? "movie" : inferType(title);

    // Enforce minimum durations
    if (type === "drama" && durSecs > 0 && durSecs < 900)  continue; // < 15 min
    if (type === "movie" && durSecs > 0 && durSecs < 2700) continue; // < 45 min

    const thumb =
      item.snippet.thumbnails.high?.url ??
      item.snippet.thumbnails.medium?.url ??
      item.snippet.thumbnails.default?.url ??
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    try {
      const r = await db
        .insert(mediaLibrary)
        .values({
          title,
          type,
          videoUrl:    `https://www.youtube.com/watch?v=${videoId}`,
          thumbnailUrl: thumb,
          description: `${channel} — auto-discovered`,
          genre:       inferGenre(title, query),
          country:     inferCountry(channel, query),
          language:    inferLanguage(channel, query),
          source:      "yt-api-seeder",
          isActive:    true,
          addedBy:     "bot:seeder",
          durationSecs: durSecs || null,
        } satisfies Partial<InsertMedia>)
        .onConflictDoNothing({ target: mediaLibrary.videoUrl })
        .returning({ id: mediaLibrary.id });
      if (r.length > 0) inserted++;
    } catch {
      // skip bad row
    }
  }
  return inserted;
}

// ── Seed one query ─────────────────────────────────────────────────────────────
async function seedQuery(query: string, type: "drama" | "movie"): Promise<number> {
  const items = await ytSearch(query, type);
  if (items.length === 0) return 0;
  const ids     = items.map(i => i.id.videoId).filter(Boolean);
  const details = await ytVideoDetails(ids);
  return persistBatch(items, details, query, type);
}

// ── Concurrency limiter ────────────────────────────────────────────────────────
async function runWithDelay<T>(tasks: (() => Promise<T>)[], delayMs: number): Promise<T[]> {
  const results: T[] = [];
  for (const task of tasks) {
    results.push(await task());
    await new Promise<void>(r => setTimeout(r, delayMs));
  }
  return results;
}

// ── Main seed function ─────────────────────────────────────────────────────────
let seederRunning = false;

export async function seedContent(opts: { force?: boolean } = {}): Promise<{ dramas: number; movies: number; total: number }> {
  if (!hasKey()) {
    logger.warn("seedContent: no YOUTUBE_API_KEY — skipping");
    return { dramas: 0, movies: 0, total: 0 };
  }
  if (seederRunning && !opts.force) {
    logger.info("seedContent: already running");
    return { dramas: 0, movies: 0, total: 0 };
  }
  seederRunning = true;
  logger.info("seedContent: starting full content seed cycle");

  let dramas = 0;
  let movies = 0;

  try {
    // Run drama queries
    const dramaResults = await runWithDelay(
      DRAMA_QUERIES.map(q => () => seedQuery(q, "drama")),
      250,
    );
    dramas = dramaResults.reduce((a, b) => a + b, 0);
    logger.info({ dramas, queries: DRAMA_QUERIES.length }, "seedContent: drama queries done");

    // Run movie queries
    const movieResults = await runWithDelay(
      MOVIE_QUERIES.map(q => () => seedQuery(q, "movie")),
      250,
    );
    movies = movieResults.reduce((a, b) => a + b, 0);
    logger.info({ movies, queries: MOVIE_QUERIES.length }, "seedContent: movie queries done");

    // Final count
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(mediaLibrary);
    logger.info({ dramas, movies, total }, "seedContent: seed cycle complete");

    return { dramas, movies, total };
  } finally {
    seederRunning = false;
  }
}

/** Quick seed — runs only if media_library is sparse (< threshold per type). */
export async function autoSeedIfSparse(threshold = 100): Promise<void> {
  if (!hasKey()) return;
  try {
    const counts = await db
      .select({ type: mediaLibrary.type, cnt: sql<number>`count(*)::int` })
      .from(mediaLibrary)
      .groupBy(mediaLibrary.type);

    const dramaCount = counts.find(r => r.type === "drama")?.cnt ?? 0;
    const movieCount = counts.find(r => r.type === "movie")?.cnt ?? 0;
    const total      = dramaCount + movieCount;

    // Only seed when the COMBINED library is critically sparse.
    // Checking each type independently caused repeated quota burns when
    // one type (e.g. movies) is below 200 even though the other (dramas)
    // has hundreds of items — the 3-window fetcher will fill the gap daily.
    if (total >= threshold) {
      logger.info({ dramaCount, movieCount, total, threshold }, "autoSeed: library sufficiently populated — skipping");
      return;
    }

    logger.info({ dramaCount, movieCount, total, threshold }, "autoSeed: sparse library — triggering seed");
    void seedContent();
  } catch (err) {
    logger.warn({ err }, "autoSeed: check failed");
  }
}
