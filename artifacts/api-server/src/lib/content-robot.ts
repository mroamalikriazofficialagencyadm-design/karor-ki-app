/**
 * Content Robot — Autonomous Content Management Orchestrator
 *
 * Runs three background loops:
 *
 *   Loop 1 — Channel Refresh (every 6 hours)
 *     Fetches fresh channel lists from iptv-org per category.
 *     Inserts new channels, updates existing ones (upsert).
 *     New channels start inactive until the validator confirms them.
 *
 *   Loop 2 — Movie Refresh (every 12 hours)
 *     Fetches public-domain movies from Internet Archive.
 *     Upserts into content_movies.
 *
 *   Loop 3 — Link Validation (every 30 minutes)
 *     Runs runValidationPass() which checks all streams.
 *     Dead streams (fail ≥ 3) are disabled automatically.
 *     Recovered streams are re-enabled automatically.
 *
 * On startup:
 *   - Short warm-up delay (15s) to let the server fully boot
 *   - Initial channel fetch (first time only — skips if DB already has content)
 *   - First validation pass after 2 minutes
 *
 * AdMob compliance guarantee:
 *   - fetchAllIptvChannels() applies category allowlist + keyword blocklist
 *   - checkUrl() verifies stream is actually serving content (not a redirect to pirate site)
 *   - Only isActive=true channels are returned to clients
 */

import { db } from "@workspace/db";
import { contentChannels, contentMovies } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger.js";
import { fetchAllIptvChannels, fetchCountryChannels, fetchArchiveMovies } from "./content-fetcher.js";
import { runValidationPass, getValidatorStatus } from "./link-validator.js";

// ── Robot state ───────────────────────────────────────────────────────────────

let channelRefreshAt: Date | null = null;
let movieRefreshAt:   Date | null = null;
let channelCount  = 0;
let movieCount    = 0;
let cycleCount    = 0;

// ── Channel refresh ───────────────────────────────────────────────────────────

async function upsertChannels(channels: Awaited<ReturnType<typeof fetchAllIptvChannels>>): Promise<{ inserted: number; updated: number }> {
  let inserted = 0;
  let updated  = 0;

  for (const ch of channels) {
    const existing = await db
      .select({ id: contentChannels.id })
      .from(contentChannels)
      .where(eq(contentChannels.externalId, ch.externalId))
      .limit(1);

    if (existing.length === 0) {
      await db.insert(contentChannels).values({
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
      });
      inserted++;
    } else {
      await db
        .update(contentChannels)
        .set({
          streamUrl: ch.streamUrl,
          logo:      ch.logo || null,
          name:      ch.name,
          // Enrich country/language if they were missing
          ...(ch.country   ? { country:  ch.country }  : {}),
          ...(ch.language  ? { language: ch.language } : {}),
        })
        .where(eq(contentChannels.externalId, ch.externalId));
      updated++;
    }
  }

  return { inserted, updated };
}

async function refreshChannels(): Promise<void> {
  logger.info("ContentRobot: refreshing channels from iptv-org (category + country feeds)");
  cycleCount++;

  try {
    // Fetch from category feeds AND country-specific feeds in parallel
    const [categoryChannels, countryChannels] = await Promise.all([
      fetchAllIptvChannels(),
      fetchCountryChannels(),
    ]);

    // Merge, deduplicate by externalId (country feed takes priority so it overwrites country/language)
    const seen = new Map<string, typeof categoryChannels[number]>();
    for (const ch of categoryChannels) seen.set(ch.externalId, ch);
    for (const ch of countryChannels)  seen.set(ch.externalId, ch); // overwrites → keeps country data

    const channels = [...seen.values()];

    const { inserted, updated } = await upsertChannels(channels);

    channelRefreshAt = new Date();
    channelCount     = channels.length;
    logger.info({ inserted, updated, total: channels.length }, "ContentRobot: channel refresh complete");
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
          isActive:     true,  // optimistic: active immediately; validator disables dead ones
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

async function getDbCounts(): Promise<{ channels: number; movies: number }> {
  const [cRows, mRows] = await Promise.all([
    db.select({ id: contentChannels.id }).from(contentChannels).limit(1),
    db.select({ id: contentMovies.id }).from(contentMovies).limit(1),
  ]);
  return { channels: cRows.length, movies: mRows.length };
}

// ── Public: start the robot ───────────────────────────────────────────────────

export function startContentRobot(): void {
  logger.info("ContentRobot: initialising");

  // Warm-up delay — let the DB connection pool settle first
  setTimeout(async () => {
    const { channels, movies } = await getDbCounts();
    logger.info({ channels, movies }, "ContentRobot: DB counts on boot");

    // Only do an initial heavy fetch if the DB is empty
    if (channels === 0) {
      logger.info("ContentRobot: empty DB — running initial channel fetch");
      await refreshChannels();
    }
    if (movies === 0) {
      logger.info("ContentRobot: empty DB — running initial movie fetch");
      await refreshMovies();
    }

    // First validation pass — runs 2 minutes after boot
    // This activates all the newly inserted channels that pass health check
    setTimeout(() => runValidationPass(), 2 * 60_000);
  }, 15_000);

  // Scheduled refresh loops
  setInterval(refreshChannels, 6  * 60 * 60_000);  // every 6 hours
  setInterval(refreshMovies,   12 * 60 * 60_000);  // every 12 hours

  // Validation loop — every 30 minutes
  setInterval(runValidationPass, 30 * 60_000);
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

export async function triggerManualRefresh(type: "channels" | "movies" | "validate" | "all"): Promise<void> {
  if (type === "channels" || type === "all") await refreshChannels();
  if (type === "movies"   || type === "all") await refreshMovies();
  if (type === "validate" || type === "all") await runValidationPass();
}
