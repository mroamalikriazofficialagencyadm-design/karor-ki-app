/**
 * Content Robot — Autonomous Content Management Orchestrator
 *
 * Runs three background loops:
 *
 *   Loop 1 — Channel Refresh (every 6 hours)
 *     Fetches the iptv-org master index (~12,000+ channels) PLUS all 250
 *     country-specific feeds for country/language metadata enrichment.
 *     Upserts in batches of 500 using ON CONFLICT DO UPDATE.
 *
 *   Loop 2 — Movie Refresh (every 12 hours)
 *     Fetches public-domain movies from Internet Archive. Upserts into content_movies.
 *
 *   Loop 3 — Link Validation (every 30 minutes)
 *     Checks 500 channels per pass (oldest-checked first) and disables dead streams.
 *     Dead streams (fail ≥ 3) are disabled; recovered streams are re-enabled.
 *
 * On startup:
 *   - 15s warm-up delay to let the DB connection pool settle
 *   - Initial channel fetch only if the DB has < 1000 channels
 *   - First validation pass 2 minutes after boot
 */

import { db } from "@workspace/db";
import { contentChannels, contentMovies } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "./logger.js";
import { fetchAllChannels, fetchArchiveMovies } from "./content-fetcher.js";
import { runValidationPass, getValidatorStatus, getValidationLog } from "./link-validator.js";
import { resilientInterval } from "./bot-watchdog.js";

// ── Robot state ───────────────────────────────────────────────────────────────

let channelRefreshAt: Date | null = null;
let movieRefreshAt:   Date | null = null;
let channelCount  = 0;
let movieCount    = 0;
let cycleCount    = 0;

// ── Batch upsert ──────────────────────────────────────────────────────────────

const UPSERT_BATCH = 500;

async function upsertChannels(
  channels: Awaited<ReturnType<typeof fetchAllChannels>>,
): Promise<{ inserted: number; updated: number }> {

  let inserted = 0;
  let updated  = 0;

  // Work in batches to avoid hitting Postgres parameter limits
  for (let i = 0; i < channels.length; i += UPSERT_BATCH) {
    const batch = channels.slice(i, i + UPSERT_BATCH);

    const values = batch.map((ch) => ({
      externalId:  ch.externalId,
      name:        ch.name,
      logo:        ch.logo || null,
      category:    ch.category,
      country:     ch.country || null,
      language:    ch.language || null,
      streamUrl:   ch.streamUrl,
      sourceRepo:  ch.sourceRepo,
      isActive:    true,
      failCount:   0,
    }));

    // ON CONFLICT (external_id) DO UPDATE — update stream URL + metadata
    // but do NOT reset failCount or isActive for already-known channels
    await db
      .insert(contentChannels)
      .values(values)
      .onConflictDoUpdate({
        target: contentChannels.externalId,
        set: {
          streamUrl: sql`EXCLUDED.stream_url`,
          name:      sql`EXCLUDED.name`,
          logo:      sql`COALESCE(EXCLUDED.logo, content_channels.logo)`,
          // Enrich country/language only if not already set
          country:   sql`COALESCE(content_channels.country, EXCLUDED.country)`,
          language:  sql`COALESCE(content_channels.language, EXCLUDED.language)`,
        },
      });

    // Approximate inserted vs updated (exact count needs a RETURNING clause — skip for perf)
    inserted += batch.length; // treated as "processed"
  }

  updated = 0; // not tracked separately; all processed = inserted or updated
  return { inserted, updated };
}

// ── Channel refresh ───────────────────────────────────────────────────────────

async function refreshChannels(): Promise<void> {
  logger.info("ContentRobot: refreshing channels (master index + all 250 country feeds)");
  cycleCount++;

  try {
    const channels = await fetchAllChannels();

    logger.info({ count: channels.length }, "ContentRobot: upserting channels");
    const { inserted } = await upsertChannels(channels);

    channelRefreshAt = new Date();
    channelCount     = channels.length;
    logger.info({ processed: inserted, total: channels.length }, "ContentRobot: channel refresh complete");
  } catch (err) {
    logger.error({ err }, "ContentRobot: channel refresh failed");
  }
}

// ── Movie refresh ─────────────────────────────────────────────────────────────

async function refreshMovies(): Promise<void> {
  logger.info("ContentRobot: refreshing movies from archive.org");

  try {
    const movies = await fetchArchiveMovies(100);
    let inserted = 0;

    for (const m of movies) {
      const existing = await db
        .select({ id: contentMovies.id })
        .from(contentMovies)
        .where(eq(contentMovies.archiveId, m.archiveId))
        .limit(1);

      if (existing.length === 0) {
        await db.insert(contentMovies).values({
          archiveId:    m.archiveId,
          title:        m.title,
          description:  m.description,
          year:         m.year ?? null,
          thumbnailUrl: m.thumbnailUrl,
          streamUrl:    m.streamUrl,
          pageUrl:      m.pageUrl,
          category:     m.category,
          language:     m.language,
          isActive:     true,
          failCount:    0,
        });
        inserted++;
      }
    }

    movieRefreshAt = new Date();
    movieCount     = movies.length;
    logger.info({ inserted, total: movies.length }, "ContentRobot: movie refresh complete");
  } catch (err) {
    logger.error({ err }, "ContentRobot: movie refresh failed");
  }
}

// ── Bootstrap check ───────────────────────────────────────────────────────────

async function getDbChannelCount(): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)` })
    .from(contentChannels);
  return Number(rows[0]?.count ?? 0);
}

async function getDbMovieCount(): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)` })
    .from(contentMovies);
  return Number(rows[0]?.count ?? 0);
}

// ── Public: start the robot ───────────────────────────────────────────────────

export function startContentRobot(): void {
  logger.info("ContentRobot: initialising");

  setTimeout(async () => {
    const channels = await getDbChannelCount();
    const movies   = await getDbMovieCount();
    logger.info({ channels, movies }, "ContentRobot: DB counts on boot");

    // Run initial heavy fetch if we have fewer than 1000 channels
    // (covers fresh DB and partially-filled DB from old limited fetcher)
    if (channels < 1000) {
      logger.info("ContentRobot: channel count below 1000 — running full fetch");
      await refreshChannels();
    } else {
      logger.info({ channels }, "ContentRobot: DB already populated — skipping initial fetch");
      channelCount = channels;
    }

    if (movies === 0) {
      logger.info("ContentRobot: no movies — running initial movie fetch");
      await refreshMovies();
    } else {
      movieCount = movies;
    }

    // First validation pass 2 minutes after boot
    setTimeout(() => runValidationPass(), 2 * 60_000);
  }, 15_000);

  // Scheduled refresh loops — all wrapped in resilientInterval for error isolation
  resilientInterval("content-channels",  refreshChannels,   6  * 60 * 60_000);
  resilientInterval("content-movies",    refreshMovies,     12 * 60 * 60_000);
  resilientInterval("content-validator", runValidationPass, 15 * 60_000);
}

// ── Status export for API ─────────────────────────────────────────────────────

export function getRobotStatus() {
  return {
    channelRefreshAt,
    movieRefreshAt,
    channelCount,
    movieCount,
    cycleCount,
    validator: getValidatorStatus(),
    nextChannelRefresh: channelRefreshAt
      ? new Date(channelRefreshAt.getTime() + 6 * 60 * 60_000)
      : null,
    nextValidation: new Date(Date.now() + 30 * 60_000),
  };
}

// ── Manual trigger (for the API) ─────────────────────────────────────────────

export async function triggerManualRefresh(
  type: "channels" | "movies" | "validate" | "all",
): Promise<void> {
  if (type === "channels" || type === "all") await refreshChannels();
  if (type === "movies"   || type === "all") await refreshMovies();
  if (type === "validate" || type === "all") await runValidationPass();
}
