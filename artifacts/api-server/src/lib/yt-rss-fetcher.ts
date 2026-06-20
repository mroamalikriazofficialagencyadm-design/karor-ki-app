/**
 * YouTube RSS Channel Fetcher — ZERO quota cost.
 *
 * YouTube publishes a free Atom feed for every channel:
 *   https://www.youtube.com/feeds/videos.xml?channel_id=CHANNEL_ID
 *   https://www.youtube.com/feeds/videos.xml?user=USERNAME
 *
 * No API key, no OAuth, no quota units consumed. Each feed returns the 15
 * most-recent public videos from that channel.
 *
 * This bot runs independently from the YouTube Data API quota cycle and
 * is the primary way to grow the media_library when quota is exhausted.
 */

import { db, mediaLibrary } from "@workspace/db";
import { logger } from "./logger.js";
import { isSafeVideo } from "./nsfw-filter.js";
import type { InsertMedia } from "@workspace/db";

// ── Channel definitions ────────────────────────────────────────────────────────

interface ChannelDef {
  name:     string;
  /** YouTube username (for ?user= URL) */
  user?:    string;
  /** YouTube channel ID (for ?channel_id= URL, more reliable) */
  id?:      string;
  country:  string;
  language: string;
  type:     "drama" | "movie" | "clip";
}

const DRAMA_CHANNELS: ChannelDef[] = [
  // ── username-based (legacy, still works for most channels) ─────────────────
  { name: "ARY Digital HD",          user: "ARYDigitalHD",         country: "PK", language: "ur", type: "drama" },
  { name: "HUM TV",                  user: "HUMTV",                country: "PK", language: "ur", type: "drama" },
  { name: "HAR PAL GEO",             user: "HarPalGeo",            country: "PK", language: "ur", type: "drama" },
  { name: "Geo Entertainment",       user: "GeoEntertainment",     country: "PK", language: "ur", type: "drama" },
  { name: "A Plus Entertainment",    user: "APlus",                country: "PK", language: "ur", type: "drama" },
  { name: "Express Entertainment",   user: "expressent",           country: "PK", language: "ur", type: "drama" },
  { name: "BOL Entertainment",       user: "BOLEntertainment",     country: "PK", language: "ur", type: "drama" },
  { name: "TV One",                  user: "tvonepk",              country: "PK", language: "ur", type: "drama" },
  { name: "Green Entertainment TV",  user: "GreenEntertainmentTV", country: "PK", language: "ur", type: "drama" },
  { name: "Hum Sitaray",             user: "HumSitaray",           country: "PK", language: "ur", type: "drama" },
  { name: "Aaj Entertainment",       user: "AajEntertainmentTV",   country: "PK", language: "ur", type: "drama" },
  { name: "Urdu1",                   user: "Urdu1TV",              country: "PK", language: "ur", type: "drama" },
  { name: "Channel 7",               user: "Channel7PK",           country: "PK", language: "ur", type: "drama" },
  { name: "ARY Zindagi",             user: "ARYZindagi",           country: "PK", language: "ur", type: "drama" },
  { name: "HUM 2",                   user: "HUM2Official",         country: "PK", language: "ur", type: "drama" },
  { name: "Roze TV",                 user: "RozeTVpk",             country: "PK", language: "ur", type: "drama" },
  { name: "Samaa TV Entertainment",  user: "SAMAATelevision",      country: "PK", language: "ur", type: "drama" },
  { name: "Abb Tak",                 user: "AbbTak",               country: "PK", language: "ur", type: "drama" },
  { name: "PTV Home",                user: "PakistanTelevision",   country: "PK", language: "ur", type: "drama" },
  // ── Channel ID-based (more reliable for channels that migrated to @handles) ─
  { name: "ARY Digital",             id: "UCqECaJ8Gagnn7ywil_8is7Q", country: "PK", language: "ur", type: "drama" },
  { name: "HUM TV (ID)",             id: "UCqjjVNkbW0JHFLdKITfbKEQ", country: "PK", language: "ur", type: "drama" },
  { name: "HAR PAL GEO (ID)",        id: "UCt7fwAhXDy3oNFTAzF2o8Hg", country: "PK", language: "ur", type: "drama" },
  { name: "Geo TV",                  id: "UCfqF6AQjbWjcWNIXNbmhZcQ", country: "PK", language: "ur", type: "drama" },
  { name: "HUM Masala",              id: "UCnl5F8DLx2RlPBDJMXMoThQ", country: "PK", language: "ur", type: "drama" },
];

const MOVIE_CHANNELS: ChannelDef[] = [
  // ── username-based ─────────────────────────────────────────────────────────
  { name: "Goldmines Telefilms",     user: "GoldminesTelefilms",   country: "IN", language: "hi", type: "movie" },
  { name: "Shemaroo Movies",         user: "ShemarooEnt",          country: "IN", language: "hi", type: "movie" },
  { name: "BollyPictures",           user: "BollyPictures",        country: "IN", language: "hi", type: "movie" },
  { name: "Ultra Movie Parlour",     user: "ultramovies",          country: "IN", language: "hi", type: "movie" },
  { name: "Rajshri Films",           user: "RajshriFilms",         country: "IN", language: "hi", type: "movie" },
  { name: "Eros Now",                user: "erosnow",              country: "IN", language: "hi", type: "movie" },
  { name: "Planet Marathi",          user: "PlanetMarathi",        country: "IN", language: "hi", type: "movie" },
  { name: "Shemaroo Filmi Gaane",    user: "ShemarooFilmiGaane",   country: "IN", language: "hi", type: "movie" },
  { name: "Tips Films",              user: "TIPSfilms",            country: "IN", language: "hi", type: "movie" },
  { name: "B4U Movies",              user: "B4UMovies",            country: "IN", language: "hi", type: "movie" },
  { name: "Pen Movies",              user: "PenMovies",            country: "IN", language: "hi", type: "movie" },
  { name: "Excel Movies",            user: "excelmovies",          country: "IN", language: "hi", type: "movie" },
  { name: "Zee Studios",             user: "ZeeStudios",           country: "IN", language: "hi", type: "movie" },
  { name: "Ultra Bollywood",         user: "UltraBollywood",       country: "IN", language: "hi", type: "movie" },
  { name: "Dharmatic Entertainment", user: "DharmaticEntertainment",country:"IN", language: "hi", type: "movie" },
  // ── Channel ID-based ───────────────────────────────────────────────────────
  { name: "Goldmines (ID)",          id: "UCyR01z4T_LlHTe-MbC5JXFA", country: "IN", language: "hi", type: "movie" },
  { name: "YRF Films",               id: "UCVAFWnGs6F4n1HzEgW8VgIw", country: "IN", language: "hi", type: "movie" },
];

// ── XML parsing ────────────────────────────────────────────────────────────────

interface RSSEntry {
  videoId:     string;
  title:       string;
  thumbnail:   string;
  description: string;
  published:   string;
}

/**
 * Minimal Atom XML parser for YouTube RSS feeds.
 * YouTube's feed format is stable and consistent — simple regex extraction is safe.
 */
function parseRSSFeed(xml: string): RSSEntry[] {
  const entries: RSSEntry[] = [];

  // Split on <entry> tags
  const entryPattern = /<entry>([\s\S]*?)<\/entry>/g;
  let match: RegExpExecArray | null;

  while ((match = entryPattern.exec(xml)) !== null) {
    const block = match[1]!;

    const videoIdMatch  = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(block);
    const titleMatch    = /<title>([^<]*)<\/title>/.exec(block);
    const thumbMatch    = /<media:thumbnail\s+url="([^"]+)"/.exec(block);
    const pubMatch      = /<published>([^<]+)<\/published>/.exec(block);
    const descMatch     = /<media:description>([^<]*)<\/media:description>/.exec(block);

    const videoId = videoIdMatch?.[1]?.trim();
    const title   = titleMatch?.[1]?.trim();

    if (!videoId || !title) continue;

    const thumbnail   = thumbMatch?.[1]  ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const description = descMatch?.[1]?.trim() ?? "";
    const published   = pubMatch?.[1]?.trim() ?? "";

    // Decode HTML entities
    entries.push({
      videoId,
      title:       decodeEntities(title),
      thumbnail,
      description: decodeEntities(description),
      published,
    });
  }

  return entries;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g,  "&")
    .replace(/&lt;/g,   "<")
    .replace(/&gt;/g,   ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g,  "'")
    .replace(/&apos;/g, "'");
}

// ── Fetch one channel feed ─────────────────────────────────────────────────────

async function fetchChannelFeed(channel: ChannelDef): Promise<RSSEntry[]> {
  const urls: string[] = [];

  if (channel.id) {
    urls.push(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel.id}`);
  }
  if (channel.user) {
    urls.push(`https://www.youtube.com/feeds/videos.xml?user=${channel.user}`);
  }

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; KarorBot/1.0)" },
        signal: AbortSignal.timeout(10_000),
      });

      if (!res.ok) {
        logger.debug({ url, status: res.status }, "YT-RSS: feed returned non-200, skipping URL");
        continue;
      }

      const xml     = await res.text();
      const entries = parseRSSFeed(xml);

      if (entries.length > 0) {
        logger.debug({ channel: channel.name, url, count: entries.length }, "YT-RSS: feed fetched");
        return entries;
      }
    } catch (err) {
      logger.debug({ err, url, channel: channel.name }, "YT-RSS: fetch error, trying next URL");
    }
  }

  return [];
}

// ── DB insert ──────────────────────────────────────────────────────────────────

async function insertEntries(
  entries: RSSEntry[],
  channel: ChannelDef,
): Promise<number> {
  let inserted = 0;

  for (const entry of entries) {
    const { videoId, title, thumbnail, description } = entry;

    // NSFW gate
    if (!isSafeVideo(title, description, null)) continue;

    // Quality gates — reject low-quality or irrelevant titles
    if (title.length < 10) continue;                           // too short
    if (/^[0-9]/.test(title)) continue;                        // starts with digit (date titles)
    if (!/[a-zA-Z\u0600-\u06FF\u0900-\u097F]/.test(title)) continue; // no real letters
    if (/^[\W\d]+$/.test(title)) continue;                    // only punctuation/numbers
    // Reject promo/concert/cabaret content
    const titleLow = title.toLowerCase();
    if (titleLow.includes("promo")) continue;
    if (titleLow.includes("cabaret")) continue;
    if (titleLow.includes("concert")) continue;
    if (/part \d+ of \d+/i.test(title)) continue;             // "Part 3 of 7" style series clips
    if (/\.mov\b/i.test(title)) continue;                     // file extension in title
    if (/\.mp4\b/i.test(title)) continue;

    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

    try {
      const r = await db
        .insert(mediaLibrary)
        .values({
          title,
          type:         channel.type,
          videoUrl,
          thumbnailUrl: thumbnail,
          description:  description ? `${channel.name} — ${description.slice(0, 200)}` : channel.name,
          country:      channel.country,
          language:     channel.language,
          source:       "yt-rss",
          isActive:     true,
          addedBy:      "bot:rss",
        } satisfies Partial<InsertMedia>)
        .onConflictDoNothing({ target: mediaLibrary.videoUrl })
        .returning({ id: mediaLibrary.id });

      if (r.length > 0) inserted++;
    } catch {
      // Duplicate or constraint error — ignore
    }
  }

  return inserted;
}

// ── Main export ────────────────────────────────────────────────────────────────

export interface RSSRunResult {
  channels:  number;
  fetched:   number;
  inserted:  number;
  errors:    number;
}

/**
 * Run the RSS fetcher across all drama + movie channels.
 * Completely quota-free. Safe to call any time.
 */
export async function runRSSFetcher(): Promise<RSSRunResult> {
  const allChannels = [...DRAMA_CHANNELS, ...MOVIE_CHANNELS];
  let totalFetched  = 0;
  let totalInserted = 0;
  let errors        = 0;
  let channelsDone  = 0;

  logger.info({ channels: allChannels.length }, "YT-RSS: starting channel sweep");

  for (const channel of allChannels) {
    try {
      const entries = await fetchChannelFeed(channel);
      totalFetched += entries.length;

      if (entries.length > 0) {
        const ins = await insertEntries(entries, channel);
        totalInserted += ins;
        channelsDone++;
        logger.info({ channel: channel.name, fetched: entries.length, inserted: ins }, "YT-RSS: channel done");
      } else {
        logger.debug({ channel: channel.name }, "YT-RSS: no entries returned — channel may use @handle format only");
      }
    } catch (err) {
      errors++;
      logger.warn({ err, channel: channel.name }, "YT-RSS: channel error");
    }

    // Brief pause between channels to be polite
    await new Promise<void>(r => setTimeout(r, 300));
  }

  logger.info({ channelsDone, totalFetched, totalInserted, errors }, "YT-RSS: sweep complete");
  return { channels: channelsDone, fetched: totalFetched, inserted: totalInserted, errors };
}
