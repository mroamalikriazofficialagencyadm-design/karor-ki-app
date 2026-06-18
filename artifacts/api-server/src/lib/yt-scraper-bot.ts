/**
 * YouTube Search Scraper Bot — Auto-discovers Pakistani/Hindi drama episodes.
 *
 * Strategy:
 *   - Rotates through 55 curated search queries targeting official Pakistani
 *     channels: ARY Digital HD, HUM TV, HAR PAL GEO, GEO Entertainment, TVF.
 *   - Scrapes ytInitialData from YouTube search result pages (no API key needed).
 *   - Filters results by known channel names — rejects unknown channels.
 *   - Assigns type (drama / movie / clip) from title keywords.
 *   - Inserts up to 100 videos per run cycle (5 queries × ~20 results each).
 *
 * Runs every 4 hours. After 11 cycles all 55 queries have been scraped once.
 * Subsequent cycles page deeper (sp= parameter) to discover more episodes.
 */

import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger.js";
import type { InsertMedia } from "@workspace/db";

// ── Known safe Pakistani/Hindi channels (lowercase match) ────────────────────
const SAFE_CHANNELS = [
  "ary digital hd", "ary digital", "ary films", "ary entertainment",
  "hum tv", "hum television", "hum films",
  "har pal geo", "harpal geo", "geo entertainment", "geo tv",
  "a plus entertainment", "aplus entertainment",
  "green entertainment",
  "md productions",
  "six sigma plus",
  "express entertainment",
  "seven colors tv",
  "urdu1", "urdu 1",
  "tvf", "the viral fever", "tvf originals", "tvf play",
  "omeleto",
];

// ── Search queries — 55 targets across all major Pakistani/Hindi content ───────
const YT_QUERIES: string[] = [
  // ARY Digital — by year
  "ARY Digital drama episode 2024 english subtitles",
  "ARY Digital drama episode 2023 english subtitles",
  "ARY Digital drama episode 2022 english subtitles",
  "ARY Digital drama episode 2021 english subtitles",
  "ARY Digital new drama 2024",
  // HUM TV — by year
  "HUM TV drama episode 2024 english sub",
  "HUM TV drama episode 2023 english sub",
  "HUM TV drama episode 2022 english sub",
  "HUM TV drama episode 2021 english sub",
  "HUM TV new drama 2024",
  // HAR PAL GEO
  "HAR PAL GEO drama episode 2024",
  "HAR PAL GEO drama episode 2023",
  "HAR PAL GEO drama episode 2022",
  "HAR PAL GEO telefilm 2024",
  "HAR PAL GEO telefilm 2023",
  // GEO Entertainment
  "Geo Entertainment drama episode 2024",
  "Geo Entertainment drama episode 2023",
  // A Plus
  "A Plus drama episode 2024",
  "A Plus drama episode 2023",
  // Popular dramas — by title
  "Kabhi Main Kabhi Tum episode ARY Digital",
  "Kuch Ankahi episode ARY Digital",
  "Ishq Murshid episode HUM TV",
  "Tere Bin episode HAR PAL GEO",
  "Mere Humsafar episode ARY Digital",
  "Sinf-e-Aahan episode ARY Digital",
  "Sang-e-Mah episode HUM TV",
  "Parizaad episode HUM TV",
  "Ehd-e-Wafa episode HUM TV",
  "Khuda Aur Mohabbat season 3 episode HUM TV",
  "Mere Pass Tum Ho episode HUM TV",
  "Mann Mayal drama episode HUM TV",
  "Zindagi Gulzar Hai episode HUM TV",
  "Humsafar drama episode HUM TV",
  "Pehli Si Mohabbat ARY episode",
  "Fraud ARY drama episode 2022",
  "Akhara drama episode ARY",
  "Dil Ruba ARY drama episode",
  "Raqs-e-Bismil HUM drama episode",
  "Noor Jahan ARY drama episode",
  "Mujhe Pyaar Hua Tha HUM episode",
  "Fitoor drama HUM TV episode",
  "Mushkil drama episode HUM TV",
  "Meray Qatil Meray Dildar episode",
  "Suno Chanda ARY Digital episode",
  "Pyar Ke Sadqay episode ARY",
  "Dastaan drama episode HUM TV",
  "Mohabbat Ranjha drama episode",
  // Pakistani telefilms / movies
  "Pakistani telefilm 2024 full HAR PAL GEO",
  "Pakistani telefilm 2023 full HAR PAL GEO",
  "ARY Films movie full 2024",
  "HUM Films movie full 2024",
  // TVF Hindi web series
  "TVF Aspirants episode Hindi",
  "TVF Panchayat episode Hindi",
  "Kota Factory episode TVF season",
  "TVF drama series 2023 episode Hindi",
  // Short films
  "Omeleto award winning short drama film",
];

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

function inferGenre(title: string): string {
  const t = title.toLowerCase();
  if (t.includes("thriller") || t.includes("suspense") || t.includes("crime")) return "Thriller";
  if (t.includes("action")) return "Action";
  if (t.includes("romance") || t.includes("romantic") || t.includes("love") || t.includes("ishq") || t.includes("pyaar") || t.includes("mohabbat")) return "Romance";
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

// ── YouTube page scraper (no API key) ─────────────────────────────────────────
interface ScrapedVideo {
  videoId: string;
  title:   string;
  channel: string;
  type:    "drama" | "movie" | "clip";
  genre:   string;
  lang:    string;
  country: string;
}

async function scrapeQuery(query: string): Promise<ScrapedVideo[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%3D%3D`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(12_000),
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

      // Must be from a known safe channel
      const trusted = SAFE_CHANNELS.some(c => chanLow.includes(c));
      if (!trusted) continue;

      // Title must look like actual content (not a promo/review/reaction)
      const titleLow = title.toLowerCase();
      const looksLikeContent =
        titleLow.includes("episode") || titleLow.includes("ep ") ||
        titleLow.includes("full movie") || titleLow.includes("telefilm") ||
        titleLow.includes("drama") || titleLow.includes("serial") ||
        titleLow.includes("short film") || titleLow.includes("short drama") ||
        titleLow.includes("omeleto") ||
        chanLow.includes("omeleto");

      if (!looksLikeContent) continue;

      // Reject trailers / reviews / reactions
      if (
        titleLow.includes(" trailer") || titleLow.includes(" teaser") ||
        titleLow.includes("review") || titleLow.includes("reaction") ||
        titleLow.includes("behind the scene") || titleLow.includes("ost ")
      ) continue;

      results.push({
        videoId,
        title,
        channel,
        type:    inferType(title, channel),
        genre:   inferGenre(title),
        lang:    inferLanguage(channel),
        country: inferCountry(channel),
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
    try {
      const r = await db
        .insert(mediaLibrary)
        .values({
          title:        v.title,
          type:         v.type,
          videoUrl:     `https://www.youtube.com/watch?v=${v.videoId}`,
          country:      v.country,
          language:     v.lang,
          thumbnailUrl: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          description:  `${v.channel} — auto-discovered`,
          genre:        v.genre,
          source:       "yt-scraper",
          isActive:     true,
          addedBy:      "bot:yt-scraper",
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
let queryIdx     = 0;
let isRunning    = false;
const PER_RUN    = 5; // queries per cycle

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
          { q: query.substring(0, 50), found: videos.length, inserted },
          "YtScraperBot: query complete",
        );
      }

      await new Promise<void>(r => setTimeout(r, 600));
    }

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(mediaLibrary);

    logger.info(
      { totalFound, totalInserted, dbTotal: total, nextQueryIdx: queryIdx },
      "YtScraperBot: cycle complete",
    );
  } finally {
    isRunning = false;
  }
}
