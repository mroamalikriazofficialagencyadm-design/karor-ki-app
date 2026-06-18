/**
 * YouTube Daily Fetcher — background worker
 *
 * Sweeps YouTube trending across 20 regions × 10 categories × 2 pages:
 *   400 API calls/day → ~20,000 new videos/day → 100k+ in ~5 days
 *
 * YouTube Data API v3 quota breakdown (free tier = 10,000 units/day):
 *   /videos?chart=mostPopular  →  1 unit per call, 50 results per page
 *   20 regions × 10 cats × 2 pages = 400 units/day  (uses only 4% of quota)
 *   Remaining 9,600 units/day stays available for user searches
 *
 * No external cron dependency — pure Node.js setTimeout scheduling.
 * First run fires 60 seconds after startup to seed the database quickly.
 */

import { isSafeVideo }                from "./nsfw-filter.js";
import { bulkUpsert, isSupabaseEnabled } from "./supabase-client.js";
import { logger }                     from "./logger.js";

const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const getApiKey   = () => process.env["YOUTUBE_API_KEY"] ?? "";

// ── Sweep configuration ───────────────────────────────────────────────────────

/** 20 high-traffic regions covering ~80% of global internet users */
const REGIONS = [
  "US", "GB", "PK", "IN", "NG", "BD",
  "EG", "ID", "BR", "MX", "SA", "TR",
  "PH", "KE", "GH", "DE", "FR", "JP", "KR", "ZA",
];

/** YouTube video category IDs for content diversity */
const CATEGORIES = [
  "1",   // Film & Animation
  "10",  // Music
  "17",  // Sports
  "20",  // Gaming
  "22",  // People & Blogs
  "23",  // Comedy
  "24",  // Entertainment
  "25",  // News & Politics
  "27",  // Education
  "28",  // Science & Technology
];

/** Pages per region+category (each page = 50 videos → 100 per combo) */
const PAGES_PER_COMBO = 2;

/** ms between YouTube API calls — polite pacing */
const REQUEST_DELAY_MS = 60;

// ── YouTube API types ─────────────────────────────────────────────────────────

interface YTVideoItem {
  id: string;
  snippet: {
    title:        string;
    description:  string;
    channelTitle: string;
    publishedAt:  string;
    thumbnails: {
      default?: { url: string };
      medium?:  { url: string };
      high?:    { url: string };
      maxres?:  { url: string };
    };
  };
  statistics?: { viewCount?: string };
}

interface YTListResponse {
  nextPageToken?: string;
  items?: YTVideoItem[];
}

// ── Internal helpers ──────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function toRow(v: YTVideoItem, region: string, categoryId: string): Record<string, unknown> {
  const sn = v.snippet;
  const thumb =
    sn.thumbnails.maxres?.url ??
    sn.thumbnails.high?.url   ??
    sn.thumbnails.medium?.url ??
    sn.thumbnails.default?.url ?? null;

  return {
    video_id:      v.id,
    title:         sn.title.slice(0, 300),
    description:   sn.description.slice(0, 500),
    thumbnail_url: thumb,
    channel_title: sn.channelTitle.slice(0, 200),
    category:      categoryId,
    region,
    view_count:    v.statistics?.viewCount ? parseInt(v.statistics.viewCount, 10) : 0,
    published_at:  sn.publishedAt ?? null,
    is_active:     true,
  };
}

async function fetchTrendingPage(
  region: string,
  categoryId: string,
  pageToken?: string,
): Promise<{ items: YTVideoItem[]; nextPageToken?: string }> {
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part",            "snippet,statistics");
  url.searchParams.set("chart",           "mostPopular");
  url.searchParams.set("regionCode",      region);
  url.searchParams.set("videoCategoryId", categoryId);
  url.searchParams.set("maxResults",      "50");
  url.searchParams.set("key",             getApiKey());
  if (pageToken) url.searchParams.set("pageToken", pageToken);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`YouTube /videos ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json() as YTListResponse;
  return { items: data.items ?? [], nextPageToken: data.nextPageToken };
}

// ── Main fetch sweep ──────────────────────────────────────────────────────────

export interface FetchRunResult {
  total:      number;   // videos received from YouTube
  saved:      number;   // rows sent to Supabase
  errors:     number;   // per-combo fetch errors
  durationMs: number;
}

/**
 * Run one full sweep: 20 regions × 10 categories × 2 pages.
 * Each region's rows are bulk-upserted together (500-row chunks).
 */
export async function runYoutubeFetch(): Promise<FetchRunResult> {
  const apiKey  = getApiKey();
  const startMs = Date.now();

  if (!apiKey) {
    logger.warn("YouTube fetcher skipped — YOUTUBE_API_KEY not set");
    return { total: 0, saved: 0, errors: 0, durationMs: 0 };
  }
  if (!isSupabaseEnabled()) {
    logger.warn("YouTube fetcher skipped — Supabase not configured");
    return { total: 0, saved: 0, errors: 0, durationMs: 0 };
  }

  logger.info({ regions: REGIONS.length, categories: CATEGORIES.length }, "YouTube fetcher started");

  let totalFetched = 0;
  let totalSaved   = 0;
  let errors       = 0;

  for (const region of REGIONS) {
    const regionRows: Record<string, unknown>[] = [];

    for (const categoryId of CATEGORIES) {
      let pageToken: string | undefined;

      for (let p = 0; p < PAGES_PER_COMBO; p++) {
        try {
          await sleep(REQUEST_DELAY_MS);
          const { items, nextPageToken } = await fetchTrendingPage(region, categoryId, pageToken);
          pageToken = nextPageToken;

          // NSFW filter — /videos endpoint has no safeSearch param
          const safe = items.filter((v) =>
            isSafeVideo(v.snippet.title, v.snippet.description, categoryId)
          );
          regionRows.push(...safe.map((v) => toRow(v, region, categoryId)));
          totalFetched += items.length;

          if (!nextPageToken) break;
        } catch (err) {
          logger.warn({ err, region, categoryId, page: p }, "Fetch page error — skipping combo");
          errors++;
          break;
        }
      }
    }

    // Bulk-upsert all rows for this region in 500-row chunks
    if (regionRows.length > 0) {
      const { attempted } = await bulkUpsert("movies", regionRows, 500);
      totalSaved += attempted;
      logger.info({ region, rows: regionRows.length, sent: attempted }, "Region upserted");
    }
  }

  const durationMs = Date.now() - startMs;
  logger.info({ totalFetched, totalSaved, errors, durationMs }, "YouTube fetcher sweep complete");
  return { total: totalFetched, saved: totalSaved, errors, durationMs };
}

// ── Scheduler ─────────────────────────────────────────────────────────────────

let _running = false;

async function safeFetch(label: string): Promise<void> {
  if (_running) {
    logger.info(`YouTube fetcher already running — skipping ${label} trigger`);
    return;
  }
  _running = true;
  try { await runYoutubeFetch(); }
  catch (err) { logger.error({ err }, `YouTube fetch failed (${label})`); }
  finally { _running = false; }
}

/**
 * Start the daily YouTube content fetcher.
 *
 * - Startup run: 60 seconds after boot  (seeds DB on first deploy)
 * - Daily run:   02:00 UTC every day    (keeps content fresh)
 */
export function startYouTubeFetcher(): void {
  // ── One-time startup seed (60s after boot) ──────────────────────────────────
  setTimeout(() => { void safeFetch("startup"); }, 60_000).unref();

  // ── Daily 02:00 UTC run ─────────────────────────────────────────────────────
  function scheduleNext(): void {
    const now  = new Date();
    const next = new Date(now);
    next.setUTCHours(2, 0, 0, 0);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);

    const msUntil = next.getTime() - now.getTime();
    logger.info(
      { nextRunAt: next.toISOString(), hoursUntil: Math.round(msUntil / 3_600_000) },
      "YouTube fetcher next daily run scheduled"
    );

    setTimeout(() => {
      void safeFetch("daily-2am-utc");
      scheduleNext();   // reschedule for the following day
    }, msUntil).unref();
  }

  scheduleNext();
}
