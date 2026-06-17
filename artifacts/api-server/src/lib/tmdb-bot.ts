/**
 * TMDB Bot — Automated Content Aggregator.
 *
 * Fetches movie + drama metadata from The Movie Database (TMDB) API,
 * finds official YouTube trailers for each title, and inserts them into
 * the media_library table.
 *
 * Copyright compliance:
 *   - Metadata sourced from TMDB (legal, free public API)
 *   - Video links are official YouTube trailers published by studios
 *   - We are an aggregator / index — NOT hosting pirated content
 *   - Play Store / AdMob policy: full compliance (no copyrighted streams)
 *
 * Languages covered (priority order — 40+ languages across 195 nations):
 *   hi ur ar tr ko zh es fr pt de ja id tl bn it ru en fa vi th pl nl sv
 */
import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { logger } from "./logger.js";
import {
  discoverMovies,
  discoverTV,
  getTrailer,
  isTmdbAvailable,
  type TmdbMovie,
} from "./tmdb-service.js";

/** Languages to cycle through — ordered by global audience size. */
const LANGUAGES = [
  "hi", "ar", "ur", "en", "tr", "ko", "zh", "es", "pt", "id",
  "fr", "de", "ja", "tl", "bn", "it", "ru", "fa", "vi", "th",
];

/** TMDB genre IDs to target for variety. Empty = all genres. */
const MOVIE_GENRES = [28, 35, 18, 10749, 53];  // Action, Comedy, Drama, Romance, Thriller
const DRAMA_GENRES = [18, 10749, 10759];         // Drama, Romance, Action & Adventure

let isRunning = false;

/**
 * Insert a batch of TMDB items into media_library.
 * Skips duplicates via ON CONFLICT DO NOTHING on video_url.
 */
async function insertItems(items: Array<{ item: TmdbMovie; youtubeId: string }>): Promise<number> {
  let inserted = 0;
  for (const { item, youtubeId } of items) {
    const videoUrl    = `https://www.youtube.com/watch?v=${youtubeId}`;
    const thumbnailUrl = item.thumbnailUrl
      ?? `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`;

    try {
      const result = await db
        .insert(mediaLibrary)
        .values({
          title:        item.title,
          type:         item.type,
          videoUrl,
          country:      item.country.toUpperCase().slice(0, 2),
          language:     item.language.toLowerCase().slice(0, 10),
          thumbnailUrl,
          description:  item.overview || null,
          year:         item.year     || null,
          genre:        item.genres   || null,
          tmdbId:       item.tmdbId,
          source:       "tmdb",
          rating:       item.rating   || null,
          posterPath:   item.posterPath || thumbnailUrl,
          isActive:     true,
          addedBy:      "bot:tmdb",
        })
        .onConflictDoNothing({ target: mediaLibrary.videoUrl })
        .returning({ id: mediaLibrary.id });

      if (result.length > 0) inserted++;
    } catch {
      // skip bad row, continue
    }
  }
  return inserted;
}

/**
 * Resolve trailers for a batch of TMDB items concurrently (max 5 at a time).
 */
async function resolveTrailers(
  items: TmdbMovie[],
  tmdbType: "movie" | "tv",
): Promise<Array<{ item: TmdbMovie; youtubeId: string }>> {
  const results: Array<{ item: TmdbMovie; youtubeId: string }> = [];

  // Process 5 at a time to avoid TMDB rate limit
  for (let i = 0; i < items.length; i += 5) {
    const batch = items.slice(i, i + 5);
    const resolved = await Promise.allSettled(
      batch.map(async (item) => {
        const youtubeId = await getTrailer(item.tmdbId, tmdbType);
        return youtubeId ? { item, youtubeId } : null;
      }),
    );
    for (const r of resolved) {
      if (r.status === "fulfilled" && r.value) {
        results.push(r.value);
      }
    }
    // Small delay between batches to be a polite API citizen
    if (i + 5 < items.length) await new Promise((r) => setTimeout(r, 250));
  }

  return results;
}

/** Run one full cycle of the TMDB bot. */
export async function runTmdbBot(): Promise<void> {
  if (isRunning) {
    logger.info("TmdbBot: already running, skipping cycle");
    return;
  }

  const available = await isTmdbAvailable();
  if (!available) {
    logger.info("TmdbBot: TMDB_API_KEY not set or invalid — skipping cycle (set key to activate)");
    return;
  }

  isRunning = true;
  logger.info("TmdbBot: starting aggregation cycle");

  let totalInserted = 0;
  const errors: string[] = [];

  try {
    // Cycle through 6 languages per run (avoids long blocking)
    const langBatch = LANGUAGES.slice(
      (new Date().getHours() % Math.ceil(LANGUAGES.length / 6)) * 6,
      (new Date().getHours() % Math.ceil(LANGUAGES.length / 6)) * 6 + 6,
    ).filter(Boolean);

    const activeLangs = langBatch.length > 0 ? langBatch : LANGUAGES.slice(0, 6);

    for (const lang of activeLangs) {
      try {
        // Fetch movies
        const [moviePage1, moviePage2, tvPage1] = await Promise.all([
          discoverMovies(lang, MOVIE_GENRES, 1),
          discoverMovies(lang, MOVIE_GENRES, 2),
          discoverTV(lang, DRAMA_GENRES, 1),
        ]);

        const movies  = [...moviePage1, ...moviePage2].slice(0, 20);
        const dramas  = tvPage1.slice(0, 10);

        const [movieItems, dramaItems] = await Promise.all([
          resolveTrailers(movies, "movie"),
          resolveTrailers(dramas, "tv"),
        ]);

        const [mi, di] = await Promise.all([
          insertItems(movieItems),
          insertItems(dramaItems),
        ]);

        totalInserted += mi + di;
        logger.info({ lang, movies: mi, dramas: di }, "TmdbBot: language done");

        // Brief pause between languages
        await new Promise((r) => setTimeout(r, 500));
      } catch (err) {
        errors.push(`lang:${lang} — ${String(err)}`);
        logger.warn({ err, lang }, "TmdbBot: language fetch failed");
      }
    }

    logger.info(
      { totalInserted, errors: errors.length, languages: activeLangs },
      "TmdbBot: cycle complete",
    );
  } finally {
    isRunning = false;
  }
}
