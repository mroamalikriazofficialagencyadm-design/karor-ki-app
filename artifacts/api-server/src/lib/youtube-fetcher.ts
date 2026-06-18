/**
 * YouTube Maximum-Quota Fetcher — background worker
 *
 * Uses the full 10,000-unit daily YouTube Data API v3 quota across two phases:
 *
 *  PHASE 1 — Trending sweep  (/videos?chart=mostPopular = 1 unit/call)
 *    55 regions × 14 categories × up to 10 pages = up to 7,700 units
 *    Each page returns 50 videos → ~192,500 video slots before dedup
 *
 *  PHASE 2 — Targeted keyword search  (/search = 100 units + /videos = 1 unit = 101/query)
 *    ~80 targeted queries (Urdu, Pakistani, Bollywood, global entertainment)
 *    Each query returns up to 50 videos → ~4,000 curated video slots
 *
 *  Hard quota cap: 9,500 units/run (500-unit buffer for live user searches).
 *  Quota tracked in real-time — each phase stops the moment the budget is hit.
 *
 *  ON CONFLICT (video_id) DO NOTHING is applied on every upsert via
 *  bulkUpsert() → PostgREST "Prefer: resolution=ignore-duplicates".
 */

import { isSafeVideo }                   from "./nsfw-filter.js";
import { bulkUpsert, isSupabaseEnabled } from "./supabase-client.js";
import { logger }                        from "./logger.js";

const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const getApiKey   = () => process.env["YOUTUBE_API_KEY"] ?? "";

// ── Quota budget ──────────────────────────────────────────────────────────────

/** Hard stop before hitting the YouTube daily quota ceiling */
const QUOTA_LIMIT         = 9_500;   // 500-unit buffer for live user searches
const TRENDING_UNIT_COST  = 1;       // /videos?chart=mostPopular
const SEARCH_UNIT_COST    = 101;     // /search (100) + /videos details (1)

// ── Phase 1 — Trending configuration ─────────────────────────────────────────

/**
 * 55 regions — all major markets globally.
 * Each region has its own trending chart, producing unique local content.
 */
const REGIONS = [
  // English-speaking world
  "US", "GB", "CA", "AU", "NZ",
  // South Asia (core audience: Pakistan, India, Bangladesh)
  "PK", "IN", "BD", "LK", "NP",
  // Arab world
  "SA", "EG", "IQ", "MA", "TN", "DZ", "LB", "JO", "KW", "AE", "QA", "SD", "LY",
  // Southeast Asia
  "ID", "MY", "PH", "TH", "VN", "SG", "MM",
  // Sub-Saharan Africa
  "NG", "KE", "GH", "ET", "TZ", "UG", "ZA", "CM", "SN", "CI",
  // Latin America
  "BR", "MX", "CO", "AR", "PE", "VE", "CL",
  // Europe & East Asia
  "DE", "FR", "TR", "KR", "JP", "RU", "IT", "ES",
];

/**
 * 14 YouTube category IDs — all non-blocked assignable categories.
 * Category 29 (Nonprofits) is excluded by the NSFW filter.
 */
const CATEGORIES = [
  "1",   // Film & Animation
  "2",   // Autos & Vehicles
  "10",  // Music
  "15",  // Pets & Animals
  "17",  // Sports
  "19",  // Travel & Events
  "20",  // Gaming
  "22",  // People & Blogs
  "23",  // Comedy
  "24",  // Entertainment
  "25",  // News & Politics
  "26",  // Howto & Style
  "27",  // Education
  "28",  // Science & Technology
];

/** Attempt up to 10 pages per combo; stops early when YouTube has no more */
const PAGES_PER_COMBO = 10;

// ── Phase 2 — Targeted search queries ────────────────────────────────────────

/**
 * 80 targeted queries for content that may not appear in trending charts.
 * Prioritises Urdu/Pakistani/South Asian content + global safe entertainment.
 */
const SEARCH_QUERIES: Array<{ q: string; region: string }> = [
  // ── Pakistani & Urdu dramas (core content) ────────────────────────
  { q: "Pakistani drama 2024",       region: "PK" },
  { q: "ARY Digital drama 2024",     region: "PK" },
  { q: "HUM TV drama 2024",          region: "PK" },
  { q: "Geo TV drama 2024",          region: "PK" },
  { q: "Urdu drama serial 2024",     region: "PK" },
  { q: "PTV drama serial",           region: "PK" },
  { q: "Express TV drama",           region: "PK" },
  { q: "Harp TV drama",              region: "PK" },
  { q: "Pakistani romantic drama",   region: "PK" },
  { q: "Pakistani comedy drama",     region: "PK" },
  { q: "Urdu telefilm 2024",         region: "PK" },
  { q: "Pakistani film 2024",        region: "PK" },
  { q: "Punjabi movie Pakistan",     region: "PK" },
  { q: "Lollywood movie 2024",       region: "PK" },
  { q: "Pakistani variety show",     region: "PK" },
  { q: "morning show Pakistan 2024", region: "PK" },
  // ── Bollywood & Hindi ─────────────────────────────────────────────
  { q: "Bollywood movie 2024",       region: "IN" },
  { q: "Hindi drama serial 2024",    region: "IN" },
  { q: "Star Plus drama 2024",       region: "IN" },
  { q: "Sony TV drama 2024",         region: "IN" },
  { q: "Colors TV drama 2024",       region: "IN" },
  { q: "Zee TV drama 2024",          region: "IN" },
  { q: "Hindi comedy show 2024",     region: "IN" },
  { q: "Bollywood song 2024",        region: "IN" },
  { q: "Tamil movie 2024",           region: "IN" },
  { q: "Telugu movie 2024",          region: "IN" },
  { q: "Malayalam movie 2024",       region: "IN" },
  // ── Arabic content ────────────────────────────────────────────────
  { q: "Arabic drama 2024",          region: "SA" },
  { q: "Egyptian drama 2024",        region: "EG" },
  { q: "Turkish drama Arabic dub",   region: "SA" },
  { q: "MBC drama 2024",             region: "SA" },
  { q: "Arabic comedy show",         region: "EG" },
  // ── Global entertainment ──────────────────────────────────────────
  { q: "Korean drama 2024",          region: "KR" },
  { q: "K-drama 2024",               region: "KR" },
  { q: "Turkish drama 2024",         region: "TR" },
  { q: "Japanese anime 2024",        region: "JP" },
  { q: "Indonesian drama 2024",      region: "ID" },
  { q: "Nigerian Nollywood 2024",    region: "NG" },
  { q: "Ghana movie 2024",           region: "GH" },
  { q: "Kenyan drama 2024",          region: "KE" },
  { q: "French film 2024",           region: "FR" },
  { q: "Spanish series 2024",        region: "ES" },
  { q: "Brazilian series 2024",      region: "BR" },
  // ── Cricket & Sports ─────────────────────────────────────────────
  { q: "cricket highlights 2024",    region: "PK" },
  { q: "PSL cricket 2024",           region: "PK" },
  { q: "cricket match full",         region: "IN" },
  { q: "football highlights 2024",   region: "GB" },
  { q: "Champions League 2024",      region: "DE" },
  { q: "NBA highlights 2024",        region: "US" },
  // ── Comedy & Entertainment ────────────────────────────────────────
  { q: "stand up comedy 2024",       region: "US" },
  { q: "comedy show 2024",           region: "GB" },
  { q: "late night show clips",      region: "US" },
  { q: "reality show 2024",          region: "US" },
  { q: "talent show 2024",           region: "GB" },
  // ── Music & Performance ───────────────────────────────────────────
  { q: "music video 2024",           region: "US" },
  { q: "pop music 2024",             region: "GB" },
  { q: "Punjabi song 2024",          region: "IN" },
  { q: "classical music concert",    region: "DE" },
  { q: "folk music 2024",            region: "PK" },
  // ── Education & Documentary ───────────────────────────────────────
  { q: "documentary 2024",           region: "US" },
  { q: "history documentary 2024",   region: "GB" },
  { q: "nature documentary 2024",    region: "AU" },
  { q: "science documentary 2024",   region: "US" },
  { q: "ted talk 2024",              region: "US" },
  { q: "motivational speech 2024",   region: "US" },
  // ── Kids & Family ─────────────────────────────────────────────────
  { q: "kids cartoon 2024",          region: "US" },
  { q: "nursery rhymes 2024",        region: "GB" },
  { q: "children educational show",  region: "US" },
  { q: "animation cartoon 2024",     region: "US" },
  // ── Tech & Gaming ─────────────────────────────────────────────────
  { q: "tech review 2024",           region: "US" },
  { q: "gaming highlights 2024",     region: "US" },
  { q: "esports tournament 2024",    region: "KR" },
  // ── Lifestyle & Food ─────────────────────────────────────────────
  { q: "cooking show 2024",          region: "US" },
  { q: "Pakistani food recipe",      region: "PK" },
  { q: "travel vlog 2024",           region: "US" },
  { q: "fitness workout 2024",       region: "US" },
];

// ── Delay helper ──────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ── YouTube API types ─────────────────────────────────────────────────────────

interface YTVideoItem {
  id: string;
  snippet: {
    title:        string;
    description:  string;
    channelTitle: string;
    publishedAt:  string;
    categoryId?:  string;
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

interface YTSearchItem {
  id: { videoId: string };
}

interface YTSearchResponse {
  nextPageToken?: string;
  items?: YTSearchItem[];
}

// ── Row builder ───────────────────────────────────────────────────────────────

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

// ── YouTube API calls ─────────────────────────────────────────────────────────

/** Fetch one trending page — 1 unit */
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

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`YT /videos ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json() as YTListResponse;
  return { items: data.items ?? [], nextPageToken: data.nextPageToken };
}

/** Search YouTube — 100 units; returns up to 50 video IDs */
async function fetchSearchIds(
  q: string,
  region: string,
): Promise<string[]> {
  const url = new URL(`${YT_API_BASE}/search`);
  url.searchParams.set("part",       "id");
  url.searchParams.set("q",          q);
  url.searchParams.set("type",       "video");
  url.searchParams.set("safeSearch", "strict");
  url.searchParams.set("regionCode", region);
  url.searchParams.set("maxResults", "50");
  url.searchParams.set("key",        getApiKey());

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`YT /search ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json() as YTSearchResponse;
  return (data.items ?? []).map((i) => i.id.videoId).filter(Boolean);
}

/** Fetch full details for up to 50 IDs — 1 unit */
async function fetchVideoDetails(
  ids: string[],
  region: string,
  categoryId = "24",
): Promise<YTVideoItem[]> {
  if (!ids.length) return [];
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part",       "snippet,statistics");
  url.searchParams.set("id",         ids.join(","));
  url.searchParams.set("key",        getApiKey());

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return [];
  const data = await res.json() as YTListResponse;
  return (data.items ?? []).map((v) => ({ ...v, _region: region, _category: categoryId })) as YTVideoItem[];
}

// ── Main fetch sweep ──────────────────────────────────────────────────────────

export interface FetchRunResult {
  total:       number;    // videos received from YouTube API
  saved:       number;    // rows sent to Supabase (dupes silently skipped)
  errors:      number;    // API call errors
  quotaUsed:   number;    // estimated YouTube units consumed
  durationMs:  number;
}

/**
 * Full quota sweep — two phases, hard-stops at 9,500 units.
 *
 * Phase 1: Trending  (55 regions × 14 categories × up to 10 pages)
 * Phase 2: Search    (80 targeted queries × 101 units each)
 *
 * All inserts use ON CONFLICT (video_id) DO NOTHING via bulkUpsert().
 */
export async function runYoutubeFetch(): Promise<FetchRunResult> {
  const apiKey  = getApiKey();
  const startMs = Date.now();

  if (!apiKey) {
    logger.warn("YouTube fetcher skipped — YOUTUBE_API_KEY not set");
    return { total: 0, saved: 0, errors: 0, quotaUsed: 0, durationMs: 0 };
  }
  if (!isSupabaseEnabled()) {
    logger.warn("YouTube fetcher skipped — Supabase not configured");
    return { total: 0, saved: 0, errors: 0, quotaUsed: 0, durationMs: 0 };
  }

  let quotaUsed    = 0;
  let totalFetched = 0;
  let totalSaved   = 0;
  let errors       = 0;

  logger.info(
    { regions: REGIONS.length, categories: CATEGORIES.length, maxPagesPerCombo: PAGES_PER_COMBO, searchQueries: SEARCH_QUERIES.length, quotaLimit: QUOTA_LIMIT },
    "YouTube full-quota sweep started"
  );

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 1 — Trending sweep
  // /videos?chart=mostPopular = 1 unit per page, 50 results per page
  // ══════════════════════════════════════════════════════════════════════════

  phase1: for (const region of REGIONS) {
    const regionRows: Record<string, unknown>[] = [];

    for (const categoryId of CATEGORIES) {
      let pageToken: string | undefined;

      for (let p = 0; p < PAGES_PER_COMBO; p++) {
        if (quotaUsed + TRENDING_UNIT_COST > QUOTA_LIMIT) {
          logger.info({ quotaUsed }, "Quota limit reached — stopping Phase 1");
          break phase1;
        }

        try {
          await sleep(80);
          const { items, nextPageToken } = await fetchTrendingPage(region, categoryId, pageToken);
          quotaUsed += TRENDING_UNIT_COST;
          pageToken  = nextPageToken;

          const safe = items.filter((v) =>
            isSafeVideo(v.snippet.title, v.snippet.description, categoryId)
          );
          regionRows.push(...safe.map((v) => toRow(v, region, categoryId)));
          totalFetched += items.length;

          if (!nextPageToken) break;   // YouTube has no more pages for this combo
        } catch (err) {
          logger.warn({ err, region, categoryId, page: p }, "Trending page error");
          errors++;
          break;
        }
      }
    }

    if (regionRows.length > 0) {
      const { attempted } = await bulkUpsert("movies", regionRows, 500);
      totalSaved += attempted;
      logger.info({ region, fetched: regionRows.length, sent: attempted, quotaUsed }, "Phase 1 region done");
    }
  }

  logger.info({ quotaUsed, totalFetched, totalSaved, errors }, "Phase 1 (trending) complete");

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 2 — Targeted keyword search
  // /search = 100 units + /videos details = 1 unit = 101 units per query
  // ══════════════════════════════════════════════════════════════════════════

  for (const { q, region } of SEARCH_QUERIES) {
    if (quotaUsed + SEARCH_UNIT_COST > QUOTA_LIMIT) {
      logger.info({ quotaUsed }, "Quota limit reached — stopping Phase 2");
      break;
    }

    try {
      await sleep(120);

      // Step A: search (100 units) — returns IDs only (cheapest part)
      const ids = await fetchSearchIds(q, region);
      quotaUsed += 100;

      if (!ids.length) continue;

      // Step B: fetch full details for those IDs (1 unit)
      const details = await fetchVideoDetails(ids, region);
      quotaUsed += 1;

      const safe = details.filter((v) =>
        isSafeVideo(v.snippet.title, v.snippet.description, v.snippet.categoryId ?? null)
      );

      if (!safe.length) continue;

      const rows = safe.map((v) => toRow(v, region, v.snippet.categoryId ?? "24"));
      const { attempted } = await bulkUpsert("movies", rows, 500);
      totalSaved   += attempted;
      totalFetched += ids.length;

      logger.debug({ q, region, results: ids.length, safe: safe.length, quotaUsed }, "Search query done");
    } catch (err) {
      logger.warn({ err, q, region }, "Search query error");
      errors++;
    }
  }

  const durationMs = Date.now() - startMs;
  logger.info({ totalFetched, totalSaved, errors, quotaUsed, durationMs }, "Full-quota sweep complete");
  return { total: totalFetched, saved: totalSaved, errors, quotaUsed, durationMs };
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
 * - Startup run: 60 seconds after boot
 * - Daily run:   02:00 UTC
 */
export function startYouTubeFetcher(): void {
  setTimeout(() => { void safeFetch("startup"); }, 60_000).unref();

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
      scheduleNext();
    }, msUntil).unref();
  }

  scheduleNext();
}
