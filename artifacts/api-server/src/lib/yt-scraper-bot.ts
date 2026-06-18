/**
 * YouTube Search Scraper Bot — Auto-discovers Pakistani/Hindi/Urdu drama episodes.
 *
 * Key capabilities:
 *   - 95+ curated search queries targeting ARY Digital HD, HUM TV, HAR PAL GEO,
 *     GEO Entertainment, TVF, Green Entertainment, A Plus, Express Entertainment.
 *   - Genre-first priority: Drama → Romance → Action → Thriller → Movies.
 *   - Series detection: extracts seriesId slug + episodeNumber from title.
 *   - Episode chaining: when Episode 1 found, queues Episode 2, 3, 4 searches.
 *   - Scrapes ytInitialData from YouTube search (no API key needed).
 *   - Filters by known safe channels; rejects trailers/teasers/reviews.
 *
 * Runs every 4 hours. Rotates through all queries, then loops again.
 */

import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger.js";
import { checkSeriesCompleteness } from "./series-checker.js";
import type { InsertMedia } from "@workspace/db";

// ── Known safe Pakistani/Hindi channels (lowercase match) ────────────────────
const SAFE_CHANNELS = [
  "ary digital hd", "ary digital", "ary films", "ary entertainment",
  "hum tv", "hum television", "hum films",
  "har pal geo", "harpal geo", "geo entertainment", "geo tv",
  "a plus entertainment", "aplus entertainment", "aplus tv",
  "green entertainment", "green tv",
  "md productions",
  "six sigma plus",
  "express entertainment",
  "seven colors tv",
  "urdu1", "urdu 1",
  "tvf", "the viral fever", "tvf originals", "tvf play",
  "omeleto",
  "filmwala pictures",
  "momina mustehsan",
  "big bang entertainment",
  "idream entertainment",
  "roze tv", "rozetv",
  "dawn news",
];

// ── Search queries — 95 targets, genre-first priority ────────────────────────
const YT_QUERIES: string[] = [
  // ── DRAMA (Pakistani channels by year) ─────────────────────────────────────
  "ARY Digital drama episode 2024 english subtitles",
  "ARY Digital drama episode 2023 english subtitles",
  "ARY Digital drama episode 2022 english subtitles",
  "ARY Digital drama episode 2021 english subtitles",
  "ARY Digital new drama 2024",
  "HUM TV drama episode 2024 english sub",
  "HUM TV drama episode 2023 english sub",
  "HUM TV drama episode 2022 english sub",
  "HUM TV drama episode 2021 english sub",
  "HUM TV new drama 2024",
  "HAR PAL GEO drama episode 2024",
  "HAR PAL GEO drama episode 2023",
  "HAR PAL GEO drama episode 2022",
  "Geo Entertainment drama episode 2024",
  "Geo Entertainment drama episode 2023",
  "A Plus drama episode 2024",
  "A Plus drama episode 2023",
  "Green Entertainment drama episode 2024",
  "Green Entertainment drama episode 2023",
  "Express Entertainment drama episode 2024",

  // ── ROMANCE genre ──────────────────────────────────────────────────────────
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
  "Mujhe Pyaar Hua Tha HUM episode",
  "Dil Ruba ARY drama episode",
  "Raqs-e-Bismil HUM drama episode",
  "Noor Jahan ARY drama episode",
  "Fitoor drama HUM TV episode",
  "Mohabbat Ranjha drama episode",
  "Suno Chanda ARY Digital episode",
  "Pyar Ke Sadqay episode ARY",
  "Pakistani romance drama episode 2024",
  "Pakistani romantic drama urdu episode 2023",
  "Urdu love story drama episode full HUM TV",
  "Mohabbat drama episode GEO 2024",
  "Ishq drama serial episode ARY 2024",
  "Pyaar drama serial episode HUM 2023",

  // ── ACTION genre ──────────────────────────────────────────────────────────
  "Pakistani action drama episode 2024",
  "Sinf-e-Aahan episode ARY Digital",
  "Ehd-e-Wafa episode HUM TV",
  "Sang-e-Mah episode HUM TV",
  "Akhara drama episode ARY",
  "Fraud ARY drama episode 2022",
  "Meray Qatil Meray Dildar episode",
  "Pakistani action thriller drama episode full",
  "Army drama Pakistan episode ARY HUM",
  "Crime drama Pakistan episode full 2024",
  "Suspense drama Pakistani episode 2024 full",
  "Mushkil drama episode HUM TV",

  // ── THRILLER genre ─────────────────────────────────────────────────────────
  "Pakistani thriller drama episode 2024",
  "Pakistani suspense drama serial episode full",
  "Crime serial Pakistan episode HUM TV 2023",
  "Mystery drama Pakistan ARY episode full",
  "Raaz drama episode ARY Digital thriller",
  "Pakistani horror suspense drama full episode",

  // ── TOP SERIALS by title ───────────────────────────────────────────────────
  "Parizaad episode HUM TV",
  "Dastaan drama episode HUM TV",
  "Kala Doriya episode HUM TV",
  "Joyland drama episode",
  "Dobara drama episode HUM TV",
  "Darlings drama episode ARY Digital",
  "Tinkay Ka Sahara drama episode",
  "Bay Dardi drama episode ARY",
  "Kaisi Teri Khudgharzi drama episode",
  "Jaan e Jahan episode HUM TV",
  "Kuch Ankahi 2 episode ARY",
  "Akhara 2 drama ARY episode",

  // ── PAKISTANI TELEFILMS / MOVIES ───────────────────────────────────────────
  "HAR PAL GEO telefilm 2024",
  "HAR PAL GEO telefilm 2023",
  "HAR PAL GEO telefilm 2022",
  "ARY Films movie full 2024",
  "HUM Films movie full 2024",
  "Pakistani movie full urdu 2024",
  "Pakistani movie full urdu 2023",
  "Pakistani movie action full 2024",
  "Pakistani movie romance full 2023",
  "Urdu movie full length 2024",

  // ── HINDI WEB SERIES (TVF) ─────────────────────────────────────────────────
  "TVF Aspirants episode Hindi",
  "TVF Panchayat episode Hindi",
  "Kota Factory episode TVF season",
  "TVF drama series 2023 episode Hindi",
  "TVF web series episode 2024",
  "Hindi web series drama episode 2024",
  "Hindi web series romance episode full",
  "Hindi drama series action episode full 2024",

  // ── SHORT FILMS ────────────────────────────────────────────────────────────
  "Omeleto award winning short drama film",
  "Short film Urdu Pakistan 2024",
  "Short film Hindi 2024 award winning",
  "Pakistani short film full 2023",

  // ── SERIES COMPLETION QUERIES (episode chaining) ───────────────────────────
  "ARY Digital episode 1 drama 2024",
  "HUM TV episode 1 drama 2024",
  "HAR PAL GEO episode 1 drama 2024",
  "ARY Digital drama last episode 2024",
  "HUM TV drama last episode 2024",
];

// ── Series ID slug generator ──────────────────────────────────────────────────
function makeSeriesId(seriesName: string): string {
  return seriesName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

// ── Extract episode metadata from title ───────────────────────────────────────
interface EpInfo { seriesName: string; episodeNum: number; seasonNum?: number }

const EP_PATTERNS: Array<{ re: RegExp; isSxEx: boolean }> = [
  { re: /\bS(\d{1,2})E(\d{1,3})\b/i,                              isSxEx: true  },
  { re: /\bSeason\s*(\d+)\s*[,·\-–|]?\s*Ep(?:isode)?\.?\s*(\d+)/i, isSxEx: true  },
  { re: /\bEp(?:isode)?\.?\s*(\d{1,4})\b/i,                       isSxEx: false },
  { re: /\bEP\.?\s*(\d{1,4})\b/i,                                  isSxEx: false },
  { re: /\bPart\.?\s*(\d{1,4})\b/i,                                isSxEx: false },
];

function extractEpisodeInfo(title: string): EpInfo | null {
  for (const { re, isSxEx } of EP_PATTERNS) {
    const m = title.match(re);
    if (!m) continue;
    const seasonNum  = isSxEx ? parseInt(m[1]!, 10) : undefined;
    const episodeNum = isSxEx ? parseInt(m[2]!, 10) : parseInt(m[1]!, 10);
    if (isNaN(episodeNum) || episodeNum <= 0 || episodeNum > 9999) continue;
    const seriesName = title
      .replace(re, " ")
      .replace(/[-–|:·,]\s*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    return { seriesName, episodeNum, seasonNum };
  }
  return null;
}

// ── Category + genre inference ────────────────────────────────────────────────
function inferType(title: string, channel: string): "drama" | "movie" | "clip" {
  const t = title.toLowerCase();
  const c = channel.toLowerCase();
  if (t.includes("full movie") || t.includes("telefilm") || t.includes("film (") || t.includes("| film")) return "movie";
  if (t.includes("short") || c.includes("omeleto")) return "clip";
  if (t.includes("episode") || t.includes("ep ") || t.includes("ep.") || /\s+0*\d+\s+\|/.test(t)) return "drama";
  if (c.includes("ary films") || c.includes("hum films")) return "movie";
  return "drama";
}

function inferGenre(title: string, query: string): string {
  const t = (title + " " + query).toLowerCase();
  if (t.includes("action"))                                                       return "Action";
  if (t.includes("thriller") || t.includes("suspense") || t.includes("crime"))   return "Thriller";
  if (
    t.includes("romance") || t.includes("romantic") || t.includes("love") ||
    t.includes("ishq")    || t.includes("pyaar")    || t.includes("mohabbat")
  )                                                                                return "Romance";
  return "Drama";
}

function inferLanguage(channel: string): string {
  const c = channel.toLowerCase();
  if (c.includes("tvf") || c.includes("viral fever")) return "hi";
  return "ur";
}

function inferCountry(channel: string): string {
  const c = channel.toLowerCase();
  if (c.includes("tvf") || c.includes("viral fever")) return "IN";
  return "PK";
}

// ── Promo / short-content title keywords (checked per "|"-segment) ────────────
const BLOCKED_SEGMENTS = [
  "promo", "teaser", "ost", "trailer", "making of", "behind the scene",
  "review", "reaction", "interview", "press conference", "bts",
  "highlight", "song", "music video", "mv",
];

/** Parse a YouTube duration string ("1:23:45" or "43:21" or "2:03") to seconds. */
function parseDurationSecs(text: string | undefined): number | null {
  if (!text) return null;
  const parts = text.trim().split(":").map(Number);
  if (parts.some(isNaN)) return null;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 1) return parts[0]!;
  return null;
}

/** True if the title contains a blocked keyword in ANY "|"-delimited segment. */
function hasBlockedSegment(title: string): boolean {
  const segments = title.toLowerCase().split("|").map(s => s.trim());
  return segments.some(seg =>
    BLOCKED_SEGMENTS.some(kw => seg === kw || seg.startsWith(kw + " ") || seg.endsWith(" " + kw) || seg.includes(" " + kw + " "))
  );
}

// Minimum duration for a video to be indexed as an Episode/Drama (15 minutes)
const MIN_EPISODE_SECS = 900;

// ── YouTube page scraper (no API key) ─────────────────────────────────────────
interface ScrapedVideo {
  videoId:       string;
  title:         string;
  channel:       string;
  type:          "drama" | "movie" | "clip";
  genre:         string;
  lang:          string;
  country:       string;
  seriesId:      string | null;
  episodeNumber: number | null;
  seasonNumber:  number | null;
  durationSecs:  number | null;
}

async function scrapeQuery(query: string): Promise<ScrapedVideo[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%3D%3D`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(14_000),
    });
    if (!res.ok) return [];

    const html = await res.text();
    const m = html.match(/var ytInitialData = ({.*?});<\/script>/s);
    if (!m?.[1]) return [];

    const data = JSON.parse(m[1]) as Record<string, unknown>;
    const items = (data as any)?.contents
      ?.twoColumnSearchResultsRenderer
      ?.primaryContents
      ?.sectionListRenderer
      ?.contents?.[0]
      ?.itemSectionRenderer
      ?.contents ?? [];

    const results: ScrapedVideo[] = [];

    for (const item of items as unknown[]) {
      const v = (item as any).videoRenderer;
      if (!v?.videoId) continue;

      const videoId: string = v.videoId;
      const title:   string = v.title?.runs?.[0]?.text ?? "";
      const channel: string = v.ownerText?.runs?.[0]?.text ?? "";
      const chanLow = channel.toLowerCase();

      const trusted = SAFE_CHANNELS.some(c => chanLow.includes(c));
      if (!trusted) continue;

      const titleLow = title.toLowerCase();
      const looksLikeContent =
        titleLow.includes("episode") || titleLow.includes("ep ") ||
        titleLow.includes("full movie") || titleLow.includes("telefilm") ||
        titleLow.includes("drama") || titleLow.includes("serial") ||
        titleLow.includes("short film") || titleLow.includes("short drama") ||
        titleLow.includes("omeleto") || chanLow.includes("omeleto");

      if (!looksLikeContent) continue;

      // ── Segment-aware title guard (catches "| Promo |", "| OST |", etc.) ──
      if (hasBlockedSegment(title)) continue;

      // ── Parse duration from ytInitialData ────────────────────────────────
      const durationText: string | undefined =
        v.lengthText?.simpleText ?? v.lengthText?.accessibility?.accessibilityData?.label;
      const durationSecs = parseDurationSecs(durationText);

      // ── Enforce 15-minute minimum for drama episodes ──────────────────────
      const videoType = inferType(title, channel);
      if (videoType === "drama" && durationSecs !== null && durationSecs < MIN_EPISODE_SECS) {
        logger.debug(
          { videoId, title: title.substring(0, 60), durationSecs },
          "YtScraperBot: skipping short drama (< 15 min)",
        );
        continue;
      }

      // ── Series + episode extraction ─────────────────────────────────────
      const epInfo = extractEpisodeInfo(title);
      const seriesId      = epInfo ? makeSeriesId(epInfo.seriesName) : null;
      const episodeNumber = epInfo?.episodeNum ?? null;
      const seasonNumber  = epInfo?.seasonNum  ?? null;

      results.push({
        videoId,
        title,
        channel,
        type:    videoType,
        genre:   inferGenre(title, query),
        lang:    inferLanguage(channel),
        country: inferCountry(channel),
        seriesId,
        episodeNumber,
        seasonNumber,
        durationSecs,
      });

      if (results.length >= 20) break;
    }

    return results;
  } catch {
    return [];
  }
}

// ── DB batch insert ────────────────────────────────────────────────────────────
async function insertVideos(videos: ScrapedVideo[]): Promise<number> {
  let inserted = 0;
  for (const v of videos) {
    // ── Second-pass safety check: block any promo/teaser/OST that slipped through ──
    if (hasBlockedSegment(v.title)) continue;
    // ── Enforce 15-min minimum for dramas as a DB-layer guard ─────────────────
    if (v.type === "drama" && v.durationSecs !== null && v.durationSecs < MIN_EPISODE_SECS) continue;

    try {
      const r = await db
        .insert(mediaLibrary)
        .values({
          title:         v.title,
          type:          v.type,
          videoUrl:      `https://www.youtube.com/watch?v=${v.videoId}`,
          country:       v.country,
          language:      v.lang,
          thumbnailUrl:  `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          description:   `${v.channel} — auto-discovered`,
          genre:         v.genre,
          source:        "yt-scraper",
          isActive:      true,
          addedBy:       "bot:yt-scraper",
          seriesId:      v.seriesId,
          episodeNumber: v.episodeNumber,
          seasonNumber:  v.seasonNumber,
          durationSecs:  v.durationSecs,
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

// ── Rotating query cursor ─────────────────────────────────────────────────────
let queryIdx  = 0;
let isRunning = false;
const PER_RUN = 8; // queries per cycle (increased from 5)

// ── Bot entry point ────────────────────────────────────────────────────────────
export async function runYtScraperBot(): Promise<void> {
  if (isRunning) {
    logger.info("YtScraperBot: already running, skipping");
    return;
  }

  isRunning = true;
  const startIdx = queryIdx;
  logger.info({ startIdx, perRun: PER_RUN, total: YT_QUERIES.length }, "YtScraperBot: cycle starting");

  let totalFound    = 0;
  let totalInserted = 0;

  try {
    for (let i = 0; i < PER_RUN; i++) {
      const query = YT_QUERIES[queryIdx % YT_QUERIES.length]!;
      queryIdx++;

      const videos = await scrapeQuery(query);
      totalFound += videos.length;

      if (videos.length > 0) {
        const inserted = await insertVideos(videos);
        totalInserted += inserted;
        logger.info(
          { q: query.substring(0, 55), found: videos.length, inserted },
          "YtScraperBot: query complete",
        );
      }

      await new Promise<void>(r => setTimeout(r, 700));
    }

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(mediaLibrary);

    logger.info(
      { totalFound, totalInserted, dbTotal: total, nextQueryIdx: queryIdx },
      "YtScraperBot: cycle complete",
    );

    // ── Full Series Only Policy ───────────────────────────────────────────────
    // After each scrape cycle, re-evaluate all series for completeness.
    // New episodes inserted this cycle may promote a 'pending' series to 'complete'.
    if (totalInserted > 0) {
      logger.info("YtScraperBot: running series completeness check …");
      const stats = await checkSeriesCompleteness();
      logger.info(stats, "YtScraperBot: series completeness check done");
    }
  } finally {
    isRunning = false;
  }
}
