/**
 * YouTube Maximum-Quota Fetcher — background worker
 *
 * Uses the full 10,000-unit daily YouTube Data API v3 quota across two phases:
 *
 *  PHASE 1 — Film & Animation trending  (/videos?chart=mostPopular = 1 unit/call)
 *    55 regions × 1 category × up to 10 pages + contentDetails (free, same 1 unit)
 *    Local filters: duration ≥ 60 min + title must contain a movie indicator
 *
 *  PHASE 2 — Targeted "Full Movie" search  (101 units per query)
 *    88 queries, every single one forced to include "Full Movie" or "Hindi Dubbed"
 *    YouTube-side: videoDuration=long (>20 min), safeSearch=strict
 *    Local-side: duration ≥ 60 min + title movie validator
 *
 *  Hard quota cap: 9,500 units/run (500-unit buffer for live user searches).
 *
 *  Quality gates (applied in order, all must pass):
 *    1. videoDuration=long in search calls  → YouTube drops <20 min server-side
 *    2. contentDetails duration ≥ 3,600 s   → drops 20–59 min clips locally
 *    3. hasMovieIndicator(title)             → title must contain "Full Movie",
 *       "Hindi Dubbed", "Full Film", "Full Episode", "Dubbed In Hindi", etc.
 *    4. isShortFormContent(title)            → rejects #shorts/#fyp/#viral titles
 *    5. isBlacklistedChannel(channelTitle)   → rejects known viral/shorts channels
 *    6. isSafeVideo(title, desc, cat)        → NSFW keyword + category blacklist
 */

import { isSafeVideo }                                       from "./nsfw-filter.js";
import { bulkUpsert, isSupabaseEnabled, purgeShorts }        from "./supabase-client.js";
import { logger }                                            from "./logger.js";

const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
const getApiKey   = () => process.env["YOUTUBE_API_KEY"] ?? "";

// ── Quota budget ──────────────────────────────────────────────────────────────
// 10,000 units/day split across 3 windows (3,000 each, 1,000 buffer for searches).
// Window 0 (08:30 UTC) — trending phase + queries slice A (South Indian / Bollywood stars)
// Window 1 (14:00 UTC) — queries slice B (genres / Hollywood dubbed / PK films + dramas)
// Window 2 (20:30 UTC) — queries slice C (Tamil/Telugu / classics / docs / intl)

const QUOTA_LIMIT        = 3_000;   // per window — 3 × 3,000 = 9,000/day (1,000 search buffer)
const TRENDING_UNIT_COST = 1;
const SEARCH_UNIT_COST   = 101;

/** Minimum video length — 60 minutes */
const MIN_DURATION_SECONDS = 60 * 60;

// ── Phase 1 — regions ─────────────────────────────────────────────────────────

const REGIONS = [
  "US", "GB", "CA", "AU", "NZ",
  "PK", "IN", "BD", "LK", "NP",
  "SA", "EG", "IQ", "MA", "TN", "DZ", "LB", "JO", "KW", "AE", "QA", "SD", "LY",
  "ID", "MY", "PH", "TH", "VN", "SG", "MM",
  "NG", "KE", "GH", "ET", "TZ", "UG", "ZA", "CM", "SN", "CI",
  "BR", "MX", "CO", "AR", "PE", "VE", "CL",
  "DE", "FR", "TR", "KR", "JP", "RU", "IT", "ES",
];

/** Film & Animation only — most likely to contain feature films */
const CATEGORIES = ["1"];

const PAGES_PER_COMBO = 10;

// ── Phase 2 — "Full Movie" focused search queries ─────────────────────────────

/**
 * Every query is crafted to surface feature-length movies only.
 * All queries include "Full Movie", "Hindi Dubbed", "Full Film", or "Full Episode"
 * so YouTube returns movie-like content from the start.
 */
const SEARCH_QUERIES: Array<{ q: string; region: string }> = [
  // ── South Indian Movies — Hindi Dubbed (highest demand) ──────────
  { q: "South Indian Movies Dubbed In Hindi Full Movie 2024",     region: "IN" },
  { q: "South Indian Movies Dubbed In Hindi Full Movie 2023",     region: "IN" },
  { q: "New South Indian Movies Dubbed In Hindi Full Movie",      region: "IN" },
  { q: "Prabhas Full Movie Hindi Dubbed",                         region: "IN" },
  { q: "Allu Arjun Full Movie Hindi Dubbed",                      region: "IN" },
  { q: "Yash Full Movie Hindi Dubbed",                            region: "IN" },
  { q: "Ram Charan Full Movie Hindi Dubbed",                      region: "IN" },
  { q: "Jr NTR Full Movie Hindi Dubbed",                          region: "IN" },
  { q: "Vijay Full Movie Hindi Dubbed",                           region: "IN" },
  { q: "Thalapathy Vijay Full Movie Hindi Dubbed",                region: "IN" },
  { q: "Mahesh Babu Full Movie Hindi Dubbed",                     region: "IN" },
  { q: "Tiger Shroff Full Movie Hindi Dubbed",                    region: "IN" },
  // ── Bollywood Full Movies by star ────────────────────────────────
  { q: "Akshay Kumar Full Movie 2024",                            region: "IN" },
  { q: "Salman Khan Full Movie 2024",                             region: "IN" },
  { q: "Ajay Devgn Full Movie 2024",                              region: "IN" },
  { q: "Hrithik Roshan Full Movie 2024",                          region: "IN" },
  { q: "Shah Rukh Khan Full Movie 2024",                          region: "IN" },
  { q: "Ranbir Kapoor Full Movie 2024",                           region: "IN" },
  { q: "Varun Dhawan Full Movie 2024",                            region: "IN" },
  { q: "Kartik Aaryan Full Movie 2024",                           region: "IN" },
  // ── Bollywood Full Movies by genre ───────────────────────────────
  { q: "Bollywood Action Full Movie 2024",                        region: "IN" },
  { q: "Bollywood Comedy Full Movie 2024",                        region: "IN" },
  { q: "Bollywood Romantic Full Movie 2024",                      region: "IN" },
  { q: "Bollywood Thriller Full Movie 2024",                      region: "IN" },
  { q: "Bollywood Drama Full Movie 2024",                         region: "IN" },
  { q: "Bollywood Horror Full Movie 2024",                        region: "IN" },
  { q: "Bollywood Action Full Movie 2023",                        region: "IN" },
  { q: "Bollywood Comedy Full Movie 2023",                        region: "IN" },
  // ── Hollywood Hindi Dubbed Full Movies ──────────────────────────
  { q: "Hollywood Action Movie Full Movie Hindi Dubbed",          region: "IN" },
  { q: "Hollywood Thriller Full Movie Hindi Dubbed",              region: "IN" },
  { q: "Hollywood Adventure Full Movie Hindi Dubbed",             region: "IN" },
  { q: "Hollywood Sci-Fi Full Movie Hindi Dubbed",                region: "IN" },
  { q: "Hollywood Comedy Full Movie Hindi Dubbed",                region: "IN" },
  { q: "Hollywood Blockbuster Full Movie Hindi Dubbed",           region: "IN" },
  // ── Shemaroo & Known Channels ─────────────────────────────────────
  { q: "Shemaroo Movies Full Movie",                              region: "IN" },
  { q: "Goldmines Full Movie Hindi Dubbed",                       region: "IN" },
  { q: "Ultra Bollywood Full Movie",                              region: "IN" },
  { q: "Eros Now Full Movie Hindi",                               region: "IN" },
  { q: "T-Series Full Movie",                                     region: "IN" },
  { q: "Rajshri Movies Full Movie",                               region: "IN" },
  // ── Pakistani Feature Films ───────────────────────────────────────
  { q: "Pakistani Full Movie 2024",                               region: "PK" },
  { q: "Pakistani Full Movie 2023",                               region: "PK" },
  { q: "Lollywood Full Movie 2024",                               region: "PK" },
  { q: "Lollywood Full Movie 2023",                               region: "PK" },
  { q: "Punjabi Movie Pakistan Full Movie",                       region: "PK" },
  { q: "Humayun Saeed Full Movie",                                region: "PK" },
  { q: "Mahira Khan Full Movie",                                  region: "PK" },
  { q: "The Legend of Maula Jatt Full Movie",                     region: "PK" },
  { q: "London Nahi Jaunga Full Movie",                           region: "PK" },
  { q: "Jawani Phir Nahi Ani Full Movie",                         region: "PK" },
  // ── Pakistani TV Dramas — Full Episodes ──────────────────────────
  { q: "ARY Digital Drama Full Episode 2024",                     region: "PK" },
  { q: "ARY Digital Drama Full Episode 2023",                     region: "PK" },
  { q: "HUM TV Drama Full Episode 2024",                          region: "PK" },
  { q: "HUM TV Drama Full Episode 2023",                          region: "PK" },
  { q: "Geo TV Drama Full Episode 2024",                          region: "PK" },
  { q: "Express Entertainment Drama Full Episode 2024",           region: "PK" },
  { q: "BOL Entertainment Drama Full Episode 2024",               region: "PK" },
  { q: "A Plus Drama Full Episode 2024",                          region: "PK" },
  { q: "Urdu Drama Full Episode 2024",                            region: "PK" },
  { q: "Urdu Drama Full Episode 2023",                            region: "PK" },
  { q: "Tere Bin Drama Full Episode",                             region: "PK" },
  { q: "Mere Humsafar Drama Full Episode",                        region: "PK" },
  { q: "Feroze Khan Drama Full Episode",                          region: "PK" },
  { q: "Wahaj Ali Drama Full Episode",                            region: "PK" },
  { q: "Bilal Abbas Drama Full Episode",                          region: "PK" },
  { q: "Imran Ashraf Drama Full Episode",                         region: "PK" },
  { q: "Yumna Zaidi Drama Full Episode",                          region: "PK" },
  { q: "Pakistani Telefilm Full Movie 2024",                      region: "PK" },
  // ── Tamil & Telugu Full Movies ───────────────────────────────────
  { q: "Tamil Full Movie 2024",                                   region: "IN" },
  { q: "Telugu Full Movie 2024",                                  region: "IN" },
  { q: "Tamil Action Full Movie 2024",                            region: "IN" },
  { q: "Telugu Action Full Movie 2024",                           region: "IN" },
  { q: "Tamil Comedy Full Movie 2024",                            region: "IN" },
  { q: "Malayalam Full Movie 2024",                               region: "IN" },
  { q: "Kannada Full Movie Hindi Dubbed",                         region: "IN" },
  // ── Classic & Old Bollywood Full Movies ─────────────────────────
  { q: "Old Bollywood Full Movie Classic Hindi",                  region: "IN" },
  { q: "Classic Hindi Full Movie 1990s",                          region: "IN" },
  { q: "Classic Hindi Full Movie 1980s",                          region: "IN" },
  { q: "Old Punjabi Full Movie Classic",                          region: "IN" },
  // ── Documentaries (Full Film) ─────────────────────────────────────
  { q: "Documentary Full Film 2024",                              region: "US" },
  { q: "History Documentary Full Film",                           region: "GB" },
  { q: "Nature Documentary Full Film",                            region: "AU" },
  { q: "Crime Documentary Full Film",                             region: "US" },
  { q: "War Documentary Full Film",                               region: "US" },
  // ── Arabic Full Movies ───────────────────────────────────────────
  { q: "Arabic Movie Full Movie 2024",                            region: "SA" },
  { q: "Egyptian Movie Full Movie 2024",                          region: "EG" },
  { q: "Arabic Comedy Full Movie",                                region: "SA" },
  // ── Turkish Full Movies ──────────────────────────────────────────
  { q: "Turkish Movie Full Movie 2024",                           region: "TR" },
  { q: "Turkish Drama Full Episode 2024",                         region: "TR" },
  // ── Korean Full Movies ───────────────────────────────────────────
  { q: "Korean Movie Full Movie 2024",                            region: "KR" },
  { q: "K-Drama Full Episode 2024",                               region: "KR" },
  // ── English Hollywood Full Movies ────────────────────────────────
  { q: "Full Length Action Movie English",                        region: "US" },
  { q: "Full Length Thriller Movie English",                      region: "US" },
  { q: "Full Length Comedy Movie English",                        region: "US" },
  { q: "Full Length Horror Movie English",                        region: "US" },
  { q: "Classic Hollywood Full Movie English",                    region: "US" },
  { q: "Free Full Movie on YouTube English",                      region: "US" },
  // ── Indonesian & Bangla ──────────────────────────────────────────
  { q: "Indonesian Film Full Movie 2024",                         region: "ID" },
  { q: "Bangla Full Movie 2024",                                  region: "BD" },
  // ── More Bollywood & Dubbed ──────────────────────────────────────
  { q: "Blockbuster Bollywood Full Movie HD",                     region: "IN" },
  { q: "New Bollywood Full Movie 4K HD 2024",                     region: "IN" },
  { q: "South Indian Blockbuster Full Movie Hindi Dubbed",        region: "IN" },
  { q: "Best Hindi Dubbed Full Movie 2024",                       region: "IN" },
];

// ── Quality-gate helpers ──────────────────────────────────────────────────────

/**
 * Parse an ISO 8601 duration (e.g. "PT2H17M49S") to total seconds.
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

/**
 * Title must contain at least one of these phrases to be considered a
 * real movie / drama / documentary rather than a clip or viral video.
 *
 * Examples from the target screenshots:
 *   "BOAT | Full Movie | New (2026) Released South Indian Movie Dubbed In Hindi"
 *   "Mission Masti (2026) Blockbuster Movie | Ajay Devgn..."
 *   "Housefull 5 (Full Movie) | Akshay Kumar..."
 *   "Ladies Tailor (Comedy Movie) - Rajpal Yadav | Full Movie"
 *   "ARY Digital Drama Full Episode 2024"
 */
const MOVIE_TITLE_PATTERNS = [
  /full\s+movie/i,
  /full\s+film/i,
  /full\s+feature/i,
  /full\s+length/i,
  /hindi\s+dubbed/i,
  /dubbed\s+in\s+hindi/i,
  /dubbed\s+movie/i,
  /full\s+episode/i,
  /complete\s+movie/i,
  /complete\s+film/i,
  /\bHD\s+full\b/i,
  /\bfull\s+drama\b/i,
  /full\s+documentary/i,
  /\bblockbuster\s+movie\b/i,
  /\bsuperhit\s+movie\b/i,
  /\bcomedy\s+movie\b/i,
  /\baction\s+movie\b/i,
  /\bhorror\s+movie\b/i,
  /\bthriller\s+movie\b/i,
  // Non-English movie indicators
  /فيلم\s+كامل/i,           // Arabic
  /film\s+complet/i,        // French
  /película\s+completa/i,   // Spanish
  /filme\s+completo/i,      // Portuguese
];

/**
 * Returns true if the title contains a recognisable movie/drama indicator.
 * Videos that do NOT pass this check are dropped even if they're long enough.
 */
function hasMovieIndicator(title: string): boolean {
  return MOVIE_TITLE_PATTERNS.some((p) => p.test(title));
}

/** Short-form hashtag patterns — reject immediately */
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

function isShortFormContent(title: string): boolean {
  return SHORT_FORM_PATTERNS.some((p) => p.test(title));
}

/**
 * Channels known to upload viral clips, reaction videos, gaming highlights,
 * or Shorts — not feature films. Checked against channelTitle field.
 */
const BLACKLISTED_CHANNEL_PATTERNS = [
  /mrbeast/i,
  /dude\s*perfect/i,
  /unspeakable/i,
  /\bshorts\s*(hub|zone|world|factory|king|tv|channel|clips?|daily)?$/i,
  /viral\s*(media|hub|zone|clips?|videos?|nation)/i,
  /tiktok\s*(official|hub)/i,
  /reels?\s*(world|hub|daily|zone)/i,
  /\bdaily\s*dose\b/i,
  /\bfunny\s*videos?\b/i,
  /\breaction\s*time\b/i,
  /\blaugh\s*factory\b/i,
  /\bfail\s*army\b/i,
  /\bprank\s*/i,
];

/**
 * Returns true if the channel title matches a known shorts / viral channel.
 * These channels almost never post full movies.
 */
function isBlacklistedChannel(channelTitle: string): boolean {
  return BLACKLISTED_CHANNEL_PATTERNS.some((p) => p.test(channelTitle));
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

// ── Combined quality gate ─────────────────────────────────────────────────────

/**
 * All six quality gates in one call.
 * Returns true only when ALL gates pass.
 */
function passesAllGates(
  v: YTVideoItem,
  categoryId: string,
  minDuration = MIN_DURATION_SECONDS,
): boolean {
  // Gate 1 — duration (requires contentDetails part)
  const dur = parseDurationSeconds(v.contentDetails?.duration ?? "PT0S");
  if (dur < minDuration) return false;

  // Gate 2 — short-form title hashtags
  if (isShortFormContent(v.snippet.title)) return false;

  // Gate 3 — title must contain a movie/film indicator
  if (!hasMovieIndicator(v.snippet.title)) return false;

  // Gate 4 — blacklisted viral/shorts channel
  if (isBlacklistedChannel(v.snippet.channelTitle)) return false;

  // Gate 5 — NSFW keyword + category blacklist
  if (!isSafeVideo(v.snippet.title, v.snippet.description, categoryId)) return false;

  return true;
}

// ── YouTube API calls ─────────────────────────────────────────────────────────

/** Fetch one trending page with contentDetails — 1 unit */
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
 * Search with videoDuration=long (>20 min enforced by YouTube server-side).
 * 100 units per call.
 */
async function fetchSearchIds(q: string, region: string): Promise<string[]> {
  const url = new URL(`${YT_API_BASE}/search`);
  url.searchParams.set("part",           "id");
  url.searchParams.set("q",             q);
  url.searchParams.set("type",          "video");
  url.searchParams.set("videoDuration", "long");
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

/** Fetch full details (snippet + statistics + contentDetails) for IDs — 1 unit */
async function fetchVideoDetails(ids: string[], region: string): Promise<YTVideoItem[]> {
  if (!ids.length) return [];
  const url = new URL(`${YT_API_BASE}/videos`);
  url.searchParams.set("part",       "snippet,statistics,contentDetails");
  url.searchParams.set("id",         ids.join(","));
  url.searchParams.set("key",        getApiKey());

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return [];
  const data = await res.json() as YTListResponse;
  return data.items ?? [];
}

// ── Main fetch sweep ──────────────────────────────────────────────────────────

export interface FetchRunResult {
  total:      number;
  saved:      number;
  purged:     number;
  skipped:    number;
  errors:     number;
  quotaUsed:  number;
  durationMs: number;
}

// ── Per-window query slices ────────────────────────────────────────────────────
// Divide SEARCH_QUERIES into 3 roughly equal buckets so each 3,000-unit window
// covers a different content category rather than repeating the same queries.
function getWindowQueries(windowIndex: 0 | 1 | 2): Array<{ q: string; region: string }> {
  const total  = SEARCH_QUERIES.length;
  const size   = Math.ceil(total / 3);
  const start  = windowIndex * size;
  const end    = Math.min(start + size, total);
  return SEARCH_QUERIES.slice(start, end);
}

export async function runYoutubeFetch(windowIndex: 0 | 1 | 2 = 0): Promise<FetchRunResult> {
  const apiKey  = getApiKey();
  const startMs = Date.now();

  if (!apiKey) {
    logger.warn("YouTube fetcher skipped — YOUTUBE_API_KEY not set");
    return { total: 0, saved: 0, purged: 0, skipped: 0, errors: 0, quotaUsed: 0, durationMs: 0 };
  }
  if (!isSupabaseEnabled()) {
    logger.warn("YouTube fetcher skipped — Supabase not configured");
    return { total: 0, saved: 0, purged: 0, skipped: 0, errors: 0, quotaUsed: 0, durationMs: 0 };
  }

  const windowQueries = getWindowQueries(windowIndex);

  // ── Pre-run: purge short-form junk (window 0 only to avoid repeated work) ─
  let purged = 0;
  if (windowIndex === 0) {
    logger.info("Pre-run: purging short-form junk from movies table…");
    purged = await purgeShorts();
    logger.info({ purged }, "Junk purge complete");
  }

  let quotaUsed    = 0;
  let totalFetched = 0;
  let totalSaved   = 0;
  let totalSkipped = 0;
  let errors       = 0;

  logger.info(
    {
      windowIndex,
      windowQueries:  windowQueries.length,
      totalQueries:   SEARCH_QUERIES.length,
      quotaLimit:     QUOTA_LIMIT,
      minDurationMin: MIN_DURATION_SECONDS / 60,
      runTrendingPhase: windowIndex === 0,
    },
    `YouTube quota sweep started — window ${windowIndex}`
  );

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 1 — Film & Animation trending (window 0 only)
  // contentDetails included (free) → duration filter applied locally
  // ══════════════════════════════════════════════════════════════════════════

  if (windowIndex !== 0) {
    logger.info("Phase 1 (trending) skipped — not window 0");
  }

  phase1: for (const region of (windowIndex === 0 ? REGIONS : [])) {
    const regionRows: Record<string, unknown>[] = [];
    let regionSkipped = 0;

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
          totalFetched += items.length;

          for (const v of items) {
            if (passesAllGates(v, categoryId)) {
              regionRows.push(toRow(v, region, categoryId));
            } else {
              regionSkipped++;
            }
          }

          if (!nextPageToken) break;
        } catch (err) {
          logger.warn({ err, region, categoryId, page: p }, "Trending page error");
          errors++;
          break;
        }
      }
    }

    totalSkipped += regionSkipped;

    if (regionRows.length > 0) {
      const { attempted } = await bulkUpsert("movies", regionRows, 500);
      totalSaved += attempted;
      logger.info({ region, accepted: regionRows.length, skipped: regionSkipped, sent: attempted, quotaUsed }, "Phase 1 region done");
    }
  }

  logger.info({ quotaUsed, totalFetched, totalSaved, totalSkipped, errors }, "Phase 1 (trending) complete");

  // ══════════════════════════════════════════════════════════════════════════
  // PHASE 2 — "Full Movie" targeted search (videoDuration=long)
  // ══════════════════════════════════════════════════════════════════════════

  for (const { q, region } of windowQueries) {
    if (quotaUsed + SEARCH_UNIT_COST > QUOTA_LIMIT) {
      logger.info({ quotaUsed }, "Quota limit reached — stopping Phase 2");
      break;
    }

    try {
      await sleep(120);

      const ids = await fetchSearchIds(q, region);
      quotaUsed += 100;
      if (!ids.length) continue;

      // contentDetails fetched here too so the duration gate works in Phase 2
      const details = await fetchVideoDetails(ids, region);
      quotaUsed += 1;

      let qSkipped = 0;
      const rows: Record<string, unknown>[] = [];

      for (const v of details) {
        if (passesAllGates(v, v.snippet.categoryId ?? "1")) {
          rows.push(toRow(v, region, v.snippet.categoryId ?? "1"));
        } else {
          qSkipped++;
        }
      }

      totalSkipped += qSkipped;

      if (rows.length > 0) {
        const { attempted } = await bulkUpsert("movies", rows, 500);
        totalSaved   += attempted;
        totalFetched += ids.length;
      }

      logger.debug({ q, region, results: ids.length, accepted: rows.length, skipped: qSkipped, quotaUsed }, "Search query done");
    } catch (err) {
      logger.warn({ err, q, region }, "Search query error");
      errors++;
    }
  }

  const durationMs = Date.now() - startMs;
  logger.info(
    { totalFetched, totalSaved, totalSkipped, purged, errors, quotaUsed, durationMs },
    "Full-quota sweep complete"
  );
  return { total: totalFetched, saved: totalSaved, purged, skipped: totalSkipped, errors, quotaUsed, durationMs };
}

// ── Scheduler ─────────────────────────────────────────────────────────────────

let _running = false;

async function safeFetch(label: string, windowIndex: 0 | 1 | 2 = 0): Promise<void> {
  if (_running) {
    logger.info(`YouTube fetcher already running — skipping ${label} trigger`);
    return;
  }
  _running = true;
  try { await runYoutubeFetch(windowIndex); }
  catch (err) { logger.error({ err }, `YouTube fetch failed (${label})`); }
  finally { _running = false; }
}

/**
 * Start the 3-window YouTube content fetcher.
 *
 * YouTube quota resets at midnight Pacific (~08:00 UTC).
 * We split the 10,000-unit daily budget into 3 × 3,000-unit windows:
 *
 *   Window 0 — 08:30 UTC  Phase 1 trending + queries slice A
 *   Window 1 — 14:00 UTC  queries slice B
 *   Window 2 — 20:30 UTC  queries slice C
 *
 * This keeps the first ~29 search queries from each bucket running daily,
 * covering all 88 queries across the 3 windows without exceeding quota.
 */
export function startYouTubeFetcher(): void {
  interface WindowDef { windowIndex: 0 | 1 | 2; utcHour: number; utcMin: number; }
  const WINDOWS: WindowDef[] = [
    { windowIndex: 0, utcHour:  8, utcMin: 30 },
    { windowIndex: 1, utcHour: 14, utcMin:  0 },
    { windowIndex: 2, utcHour: 20, utcMin: 30 },
  ];

  function scheduleWindow(w: WindowDef): void {
    const now  = new Date();
    const next = new Date(now);
    next.setUTCHours(w.utcHour, w.utcMin, 0, 0);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
    const msUntil = next.getTime() - now.getTime();
    logger.info(
      { window: w.windowIndex, nextRunAt: next.toISOString(), hoursUntil: +(msUntil / 3_600_000).toFixed(1) },
      "YouTube fetcher window scheduled"
    );
    setTimeout(() => {
      void safeFetch(`window-${w.windowIndex}-utc${w.utcHour}h${w.utcMin}`, w.windowIndex);
      scheduleWindow(w);      // reschedule for same time tomorrow
    }, msUntil).unref();
  }

  for (const w of WINDOWS) scheduleWindow(w);
}
