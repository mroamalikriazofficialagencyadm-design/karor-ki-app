/**
 * YouTube Maximum-Quota Fetcher — background worker
 *
 * Uses the full 10,000-unit daily YouTube Data API v3 quota across two phases:
 *
 *  PHASE 1 — Film & Animation trending  (/videos?chart=mostPopular = 1 unit/call)
 *    55 regions × 1 category (Film & Animation) × up to 10 pages = up to 550 units
 *    + contentDetails part included FREE (same 1 unit) → local duration filter ≥ 20 min
 *
 *  PHASE 2 — Targeted movie/drama search  (/search = 100 units + /videos = 1 unit = 101/query)
 *    88 movie-focused queries with videoDuration=long (>20 min enforced by YouTube)
 *    Each query returns up to 50 videos → ~4,400 curated video slots
 *
 *  Hard quota cap: 9,500 units/run (500-unit buffer for live user searches).
 *  Quota tracked in real-time — each phase stops the moment the budget is hit.
 *
 *  ON CONFLICT (video_id) DO NOTHING is applied on every upsert via
 *  bulkUpsert() → PostgREST "Prefer: resolution=ignore-duplicates".
 *
 *  Quality filters applied before any row touches the database:
 *    1. videoDuration=long on every search call (YouTube-side, >20 min)
 *    2. Local duration parse from contentDetails ≥ 1,200 s (Phase 1)
 *    3. Short-form title pre-filter: rejects #shorts, #fyp, #viral, #tiktok, #reels
 *    4. NSFW keyword + category blacklist (nsfw-filter.ts)
 */

import { isSafeVideo }                   from "./nsfw-filter.js";
import { bulkUpsert, isSupabaseEnabled, purgeShorts } from "./supabase-client.js";
import { logger }                        from "./logger.js";

const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const getApiKey   = () => process.env["YOUTUBE_API_KEY"] ?? "";

// ── Quota budget ──────────────────────────────────────────────────────────────

const QUOTA_LIMIT        = 9_500;
const TRENDING_UNIT_COST = 1;
const SEARCH_UNIT_COST   = 101;   // /search (100) + /videos details (1)

/** Minimum video length to accept — 20 minutes */
const MIN_DURATION_SECONDS = 20 * 60;

// ── Phase 1 — Trending configuration ─────────────────────────────────────────

const REGIONS = [
  "US", "GB", "CA", "AU", "NZ",
  "PK", "IN", "BD", "LK", "NP",
  "SA", "EG", "IQ", "MA", "TN", "DZ", "LB", "JO", "KW", "AE", "QA", "SD", "LY",
  "ID", "MY", "PH", "TH", "VN", "SG", "MM",
  "NG", "KE", "GH", "ET", "TZ", "UG", "ZA", "CM", "SN", "CI",
  "BR", "MX", "CO", "AR", "PE", "VE", "CL",
  "DE", "FR", "TR", "KR", "JP", "RU", "IT", "ES",
];

/**
 * Film & Animation only — the one YouTube category that reliably contains
 * feature-length movies and trailers rather than Shorts and viral clips.
 */
const CATEGORIES = [
  "1",   // Film & Animation
];

const PAGES_PER_COMBO = 10;

// ── Phase 2 — Movie-focused search queries ────────────────────────────────────

/**
 * 88 targeted queries, all fetched with videoDuration=long (>20 min).
 * Every query targets feature films, long dramas, or documentaries.
 * Generic viral / trending / shorts queries have been removed.
 */
const SEARCH_QUERIES: Array<{ q: string; region: string }> = [
  // ── Full-length Hollywood (Hindi dubbed) ─────────────────────────
  { q: "Hollywood action movie Hindi dubbed full",          region: "IN" },
  { q: "Hollywood thriller movie Hindi dubbed full",        region: "IN" },
  { q: "Hollywood comedy movie Hindi dubbed full",          region: "IN" },
  { q: "Hollywood sci-fi movie Hindi dubbed full",          region: "IN" },
  { q: "Hollywood romantic movie Hindi dubbed full",        region: "IN" },
  { q: "Hollywood adventure movie Hindi dubbed full",       region: "IN" },
  // ── Full-length Bollywood ─────────────────────────────────────────
  { q: "Bollywood full movie 2024",                         region: "IN" },
  { q: "Bollywood full movie 2023",                         region: "IN" },
  { q: "Bollywood action full movie",                       region: "IN" },
  { q: "Bollywood comedy full movie",                       region: "IN" },
  { q: "Bollywood drama full movie",                        region: "IN" },
  { q: "Bollywood romantic full movie",                     region: "IN" },
  { q: "Bollywood thriller full movie",                     region: "IN" },
  { q: "Bollywood historical full movie",                   region: "IN" },
  { q: "Bollywood war movie full",                          region: "IN" },
  // ── Pakistani films & dramas (full episodes/movies) ──────────────
  { q: "Pakistani film full movie 2024",                    region: "PK" },
  { q: "Lollywood full movie",                              region: "PK" },
  { q: "Punjabi movie Pakistan full",                       region: "PK" },
  { q: "ARY Digital drama full episode 2024",               region: "PK" },
  { q: "HUM TV drama full episode 2024",                    region: "PK" },
  { q: "Geo TV drama full episode 2024",                    region: "PK" },
  { q: "Express TV drama full episode",                     region: "PK" },
  { q: "Urdu telefilm full 2024",                           region: "PK" },
  { q: "Pakistani drama full episode 2023",                 region: "PK" },
  // ── Classic cinema & public domain ───────────────────────────────
  { q: "classic Hollywood movie 1950s full movie",          region: "US" },
  { q: "classic Hollywood movie 1960s full movie",          region: "US" },
  { q: "public domain classic film full movie",             region: "US" },
  { q: "Charlie Chaplin full movie",                        region: "US" },
  { q: "classic black and white film full",                 region: "US" },
  { q: "classic cinema full length film",                   region: "GB" },
  // ── Documentaries (all >20 min) ───────────────────────────────────
  { q: "documentary film full length 2024",                 region: "US" },
  { q: "history documentary full film",                     region: "GB" },
  { q: "nature documentary full film",                      region: "AU" },
  { q: "science documentary full length",                   region: "US" },
  { q: "war documentary full film",                         region: "US" },
  { q: "true crime documentary full",                       region: "US" },
  { q: "travel documentary full film",                      region: "US" },
  { q: "sports documentary full film",                      region: "US" },
  // ── South Indian (Tamil / Telugu / Malayalam / Kannada) ──────────
  { q: "Tamil full movie 2024",                             region: "IN" },
  { q: "Telugu full movie 2024",                            region: "IN" },
  { q: "Malayalam full movie 2024",                         region: "IN" },
  { q: "Kannada full movie 2024",                           region: "IN" },
  { q: "South Indian movie Hindi dubbed full",              region: "IN" },
  // ── Arabic & Turkish ─────────────────────────────────────────────
  { q: "Arabic movie full length 2024",                     region: "SA" },
  { q: "Egyptian movie full 2024",                          region: "EG" },
  { q: "Turkish movie full length 2024",                    region: "TR" },
  { q: "Turkish drama full episode 2024",                   region: "TR" },
  // ── Korean & Japanese ────────────────────────────────────────────
  { q: "Korean movie full length 2024",                     region: "KR" },
  { q: "K-drama full episode 2024",                         region: "KR" },
  { q: "Japanese movie full length 2024",                   region: "JP" },
  { q: "anime movie full length 2024",                      region: "JP" },
  // ── Nollywood & African ───────────────────────────────────────────
  { q: "Nigerian Nollywood movie full 2024",                region: "NG" },
  { q: "Ghana full movie 2024",                             region: "GH" },
  // ── Full-length English movies by genre ──────────────────────────
  { q: "full length action movie English",                  region: "US" },
  { q: "full length thriller movie English",                region: "US" },
  { q: "full length comedy movie English",                  region: "US" },
  { q: "full length drama movie English",                   region: "US" },
  { q: "full length horror movie English",                  region: "US" },
  { q: "full length sci-fi movie English",                  region: "US" },
  { q: "full length romance movie English",                 region: "US" },
  { q: "full length western movie English",                 region: "US" },
  { q: "full length war movie English",                     region: "US" },
  { q: "full length animation movie English",               region: "US" },
  // ── Long-form TV shows (full episodes) ───────────────────────────
  { q: "crime drama TV series full episode",                region: "US" },
  { q: "reality show full episode 2024",                    region: "US" },
  { q: "comedy TV show full episode 2024",                  region: "GB" },
  { q: "Indian drama serial full episode 2024",             region: "IN" },
  // ── Indian drama serials ─────────────────────────────────────────
  { q: "Star Plus drama full episode 2024",                 region: "IN" },
  { q: "Sony TV drama full episode 2024",                   region: "IN" },
  { q: "Colors TV drama full episode 2024",                 region: "IN" },
  { q: "Zee TV drama full episode 2024",                    region: "IN" },
  // ── Indonesian / Malay ────────────────────────────────────────────
  { q: "Indonesian film full movie 2024",                   region: "ID" },
  { q: "Malay movie full length 2024",                      region: "MY" },
  // ── European cinema ───────────────────────────────────────────────
  { q: "French film full length 2024",                      region: "FR" },
  { q: "Spanish film full length 2024",                     region: "ES" },
  { q: "Italian film full length 2024",                     region: "IT" },
  { q: "Russian movie full length 2024",                    region: "RU" },
  // ── More Pakistani content ────────────────────────────────────────
  { q: "PTV drama full episode",                            region: "PK" },
  { q: "Pakistani morning show full 2024",                  region: "PK" },
  { q: "Urdu drama 2023 full episode",                      region: "PK" },
  // ── Classic Bollywood / Urdu films ───────────────────────────────
  { q: "old Hindi movie classic full",                      region: "IN" },
  { q: "old Urdu movie classic full",                       region: "PK" },
  { q: "Punjabi movie India full length",                   region: "IN" },
  // ── Bangla ────────────────────────────────────────────────────────
  { q: "Bangla full movie 2024",                            region: "BD" },
  // ── More Hollywood ────────────────────────────────────────────────
  { q: "free full movie on YouTube",                        region: "US" },
  { q: "full movie in English free",                        region: "GB" },
  { q: "Academy Award winning movie full",                  region: "US" },
];

// ── Duration & short-form helpers ─────────────────────────────────────────────

/**
 * Parse an ISO 8601 duration string (e.g. "PT1H23M45S") to total seconds.
 * Returns 0 for unparseable strings.
 */
function parseDurationSeconds(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return (
    (parseInt(m[1] ?? "0", 10) * 3_600) +
    (parseInt(m[2] ?? "0", 10) * 60)   +
     parseInt(m[3] ?? "0", 10)
  );
}

/** Known short-form hashtag patterns in video titles */
const SHORT_FORM_PATTERNS = [
  /#shorts?\b/i,
  /#fyp\b/i,
  /#foryou\b/i,
  /#viral\b/i,
  /#tiktok/i,
  /#reels?\b/i,
  /#trending\b/i,
  /\byt\s*shorts?\b/i,
];

/**
 * Returns true if the title looks like a short-form / viral clip.
 * Applied before the NSFW filter to avoid saving junk to the DB.
 */
function isShortFormContent(title: string): boolean {
  return SHORT_FORM_PATTERNS.some((p) => p.test(title));
}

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
  statistics?:     { viewCount?: string };
  contentDetails?: { duration: string };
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

/**
 * Fetch one trending page — 1 unit.
 * Includes contentDetails (duration) at no extra quota cost.
 */
async function fetchTrendingPage(
  region: string,
  categoryId: string,
  pageToken?: string,
): Promise<{ items: YTVideoItem[]; nextPageToken?: string }> {
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part",            "snippet,statistics,contentDetails");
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

/**
 * Search YouTube with videoDuration=long (>20 min enforced by YouTube).
 * 100 units per call; returns up to 50 video IDs.
 */
async function fetchSearchIds(
  q: string,
  region: string,
): Promise<string[]> {
  const url = new URL(`${YT_API_BASE}/search`);
  url.searchParams.set("part",           "id");
  url.searchParams.set("q",             q);
  url.searchParams.set("type",          "video");
  url.searchParams.set("videoDuration", "long");   // >20 minutes — YouTube-enforced
  url.searchParams.set("safeSearch",    "strict");
  url.searchParams.set("regionCode",    region);
  url.searchParams.set("maxResults",    "50");
  url.searchParams.set("key",           getApiKey());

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
  categoryId = "1",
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
  total:      number;
  saved:      number;
  purged:     number;
  errors:     number;
  quotaUsed:  number;
  durationMs: number;
}

/**
 * Full quota sweep — two phases, hard-stops at 9,500 units.
 *
 * Pre-run: purge short-form junk from the Supabase table.
 * Phase 1: Film & Animation trending (55 regions, duration ≥ 20 min filter)
 * Phase 2: 88 movie-focused search queries with videoDuration=long
 */
export async function runYoutubeFetch(): Promise<FetchRunResult> {
  const apiKey  = getApiKey();
  const startMs = Date.now();

  if (!apiKey) {
    logger.warn("YouTube fetcher skipped — YOUTUBE_API_KEY not set");
    return { total: 0, saved: 0, purged: 0, errors: 0, quotaUsed: 0, durationMs: 0 };
  }
  if (!isSupabaseEnabled()) {
    logger.warn("YouTube fetcher skipped — Supabase not configured");
    return { total: 0, saved: 0, purged: 0, errors: 0, quotaUsed: 0, durationMs: 0 };
  }

  // ── Pre-run: delete short-form / viral junk from DB ───────────────────────
  logger.info("Purging short-form junk from movies table…");
  const purged = await purgeShorts();
  logger.info({ purged }, "Junk purge complete");

  let quotaUsed    = 0;
  let totalFetched = 0;
  let totalSaved   = 0;
  let errors       = 0;

  logger.info(
    {
      regions: REGIONS.length,
      categories: CATEGORIES.length,
      maxPagesPerCombo: PAGES_PER_COMBO,
      searchQueries: SEARCH_QUERIES.length,
      quotaLimit: QUOTA_LIMIT,
      minDurationMin: MIN_DURATION_SECONDS / 60,
    },
    "YouTube full-quota sweep started (movies-only mode)"
  );

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 1 — Film & Animation trending sweep
  // /videos?chart=mostPopular with contentDetails → local duration filter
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

          const safe = items.filter((v) => {
            // 1. Duration filter (≥20 min) — parsed from contentDetails
            const dur = parseDurationSeconds(v.contentDetails?.duration ?? "PT0S");
            if (dur < MIN_DURATION_SECONDS) return false;
            // 2. Short-form title pre-filter
            if (isShortFormContent(v.snippet.title)) return false;
            // 3. NSFW filter
            return isSafeVideo(v.snippet.title, v.snippet.description, categoryId);
          });

          regionRows.push(...safe.map((v) => toRow(v, region, categoryId)));
          totalFetched += items.length;

          if (!nextPageToken) break;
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
  // PHASE 2 — Targeted movie search (videoDuration=long)
  // /search = 100 units + /videos details = 1 unit = 101 units per query
  // ══════════════════════════════════════════════════════════════════════════

  for (const { q, region } of SEARCH_QUERIES) {
    if (quotaUsed + SEARCH_UNIT_COST > QUOTA_LIMIT) {
      logger.info({ quotaUsed }, "Quota limit reached — stopping Phase 2");
      break;
    }

    try {
      await sleep(120);

      // Step A: search with videoDuration=long (100 units)
      const ids = await fetchSearchIds(q, region);
      quotaUsed += 100;

      if (!ids.length) continue;

      // Step B: fetch full details (1 unit)
      const details = await fetchVideoDetails(ids, region);
      quotaUsed += 1;

      const safe = details.filter((v) => {
        if (isShortFormContent(v.snippet.title)) return false;
        return isSafeVideo(v.snippet.title, v.snippet.description, v.snippet.categoryId ?? null);
      });

      if (!safe.length) continue;

      const rows = safe.map((v) => toRow(v, region, v.snippet.categoryId ?? "1"));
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
  logger.info({ totalFetched, totalSaved, purged, errors, quotaUsed, durationMs }, "Full-quota sweep complete");
  return { total: totalFetched, saved: totalSaved, purged, errors, quotaUsed, durationMs };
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
