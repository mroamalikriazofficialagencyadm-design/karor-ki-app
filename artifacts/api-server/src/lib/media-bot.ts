/**
 * Media Bot — automated content ingestion for all four categories.
 *
 * Bots:
 *   MovieBot — inserts movies from the curated pool (runs daily)
 *   DramaBot — inserts drama episodes (runs daily)
 *   ClipBot  — inserts short clips (runs every 6 hours)
 *   LiveBot  — replaces live matches (runs every 30 minutes)
 *
 * Each bot:
 *   1. Checks the bot_settings table to see if it's enabled for the target.
 *   2. Picks a random subset from the content pool.
 *   3. Inserts only entries whose videoUrl doesn't already exist (UNIQUE col).
 *   4. Writes a row to bot_run_log and updates bot_settings.lastRunAt.
 */
import { db } from "@workspace/db";
import {
  mediaLibrary,
  botSettings,
  botRunLog,
} from "@workspace/db";
import { eq, and, sql } from "drizzle-orm";
import { logger } from "./logger.js";
import {
  MOVIE_POOL, DRAMA_POOL, CLIP_POOL,
  generateLiveMatches,
  type PoolEntry,
} from "./content-pools.js";

type BotSection = "movie" | "drama" | "clip" | "live";

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Pick `n` random entries from an array (no repeats). */
function sample<T>(arr: T[], n: number): T[] {
  const copy = [...arr].sort(() => Math.random() - 0.5);
  return copy.slice(0, n);
}

/** Check if a bot section+country combo is enabled. Defaults to enabled if no row exists. */
async function isEnabled(section: BotSection, country: string): Promise<boolean> {
  const [row] = await db
    .select({ enabled: botSettings.enabled })
    .from(botSettings)
    .where(and(eq(botSettings.section, section), eq(botSettings.country, country)))
    .limit(1);
  return row?.enabled ?? true; // default ON if not configured
}

/** Insert pool entries, skip duplicates via ON CONFLICT DO NOTHING on videoUrl. */
async function insertBatch(
  entries: PoolEntry[],
  type:    BotSection,
  addedBy: string,
): Promise<number> {
  if (entries.length === 0) return 0;
  let inserted = 0;
  for (const e of entries) {
    try {
      const result = await db
        .insert(mediaLibrary)
        .values({
          title:        e.title,
          type,
          videoUrl:     e.videoUrl,
          country:      e.country.toUpperCase(),
          language:     e.language.toLowerCase(),
          thumbnailUrl: e.thumbnailUrl ?? null,
          description:  e.description ?? null,
          year:         e.year        ?? null,
          durationSecs: e.durationSecs ?? null,
          isActive:     true,
          addedBy,
        })
        .onConflictDoNothing({ target: mediaLibrary.videoUrl })
        .returning({ id: mediaLibrary.id });
      if (result.length > 0) inserted++;
    } catch {
      // individual row error — skip and continue
    }
  }
  return inserted;
}

/** Write a run log row and update lastRunAt + totalAdded in bot_settings. */
async function logRun(
  section:    BotSection,
  country:    string,
  added:      number,
  status:     "ok" | "error" | "skipped",
  message?:   string,
): Promise<void> {
  const now = new Date();
  try {
    await db.insert(botRunLog).values({ section, country, itemsAdded: added, status, message: message ?? null });

    // Upsert bot_settings row (update lastRunAt + totalAdded, or create if missing)
    const [existing] = await db.select({ id: botSettings.id, total: botSettings.totalAdded })
      .from(botSettings).where(and(eq(botSettings.section, section), eq(botSettings.country, country)));

    // runIntervalHours must be integer (DB constraint); live = 1h stored, actual timer is 30m
    const intervalHoursDb = section === "live" ? 1 : section === "clip" ? 6 : 24;
    const intervalMs      = section === "live" ? 30 * 60 * 1000
                          : section === "clip" ?  6 * 60 * 60 * 1000
                          : 24 * 60 * 60 * 1000;

    if (existing) {
      await db.update(botSettings).set({
        lastRunAt:  now,
        nextRunAt:  new Date(now.getTime() + intervalMs),
        totalAdded: (existing.total ?? 0) + added,
      }).where(eq(botSettings.id, existing.id));
    } else {
      await db.insert(botSettings).values({
        section, country, enabled: true,
        runIntervalHours: intervalHoursDb,
        dailyLimit:       section === "live" ? 8 : 20,
        lastRunAt:        now,
        nextRunAt:        new Date(now.getTime() + intervalMs),
        totalAdded:       added,
      });
    }

    // Prune log older than 500 rows
    await db.execute(
      sql`DELETE FROM bot_run_log WHERE id NOT IN (SELECT id FROM bot_run_log ORDER BY ran_at DESC LIMIT 500)`
    );
  } catch (err) {
    logger.warn({ err }, "bot: failed to write run log");
  }
}

// ── Bot runners ───────────────────────────────────────────────────────────────

export async function runMovieBot(): Promise<void> {
  const section: BotSection = "movie";
  logger.info("MediaBot: MovieBot starting");
  try {
    const enabled = await isEnabled(section, "ALL");
    if (!enabled) {
      await logRun(section, "ALL", 0, "skipped", "Bot disabled");
      return;
    }
    const picked  = sample(MOVIE_POOL, 8);
    const added   = await insertBatch(picked, section, "bot:movie");
    await logRun(section, "ALL", added, "ok", `Sampled ${picked.length}, inserted ${added}`);
    logger.info({ added }, "MediaBot: MovieBot done");
  } catch (err) {
    logger.error({ err }, "MediaBot: MovieBot error");
    await logRun(section, "ALL", 0, "error", String(err));
  }
}

export async function runDramaBot(): Promise<void> {
  const section: BotSection = "drama";
  logger.info("MediaBot: DramaBot starting");
  try {
    const enabled = await isEnabled(section, "ALL");
    if (!enabled) {
      await logRun(section, "ALL", 0, "skipped", "Bot disabled");
      return;
    }
    const picked  = sample(DRAMA_POOL, 6);
    const added   = await insertBatch(picked, section, "bot:drama");
    await logRun(section, "ALL", added, "ok", `Sampled ${picked.length}, inserted ${added}`);
    logger.info({ added }, "MediaBot: DramaBot done");
  } catch (err) {
    logger.error({ err }, "MediaBot: DramaBot error");
    await logRun(section, "ALL", 0, "error", String(err));
  }
}

export async function runClipBot(): Promise<void> {
  const section: BotSection = "clip";
  logger.info("MediaBot: ClipBot starting");
  try {
    const enabled = await isEnabled(section, "ALL");
    if (!enabled) {
      await logRun(section, "ALL", 0, "skipped", "Bot disabled");
      return;
    }
    const picked  = sample(CLIP_POOL, 6);
    const added   = await insertBatch(picked, section, "bot:clip");
    await logRun(section, "ALL", added, "ok", `Sampled ${picked.length}, inserted ${added}`);
    logger.info({ added }, "MediaBot: ClipBot done");
  } catch (err) {
    logger.error({ err }, "MediaBot: ClipBot error");
    await logRun(section, "ALL", 0, "error", String(err));
  }
}

export async function runLiveBot(): Promise<void> {
  const section: BotSection = "live";
  logger.info("MediaBot: LiveBot starting");
  try {
    const enabled = await isEnabled(section, "ALL");
    if (!enabled) {
      await logRun(section, "ALL", 0, "skipped", "Bot disabled");
      return;
    }

    // Hard-delete previous live entries so fresh ones can be re-inserted
    // (soft-delete + re-insert would silently conflict on the videoUrl UNIQUE index)
    await db.delete(mediaLibrary)
      .where(and(eq(mediaLibrary.type, "live"), eq(mediaLibrary.addedBy, "bot:live")));

    // Generate fresh live matches
    const matches  = generateLiveMatches(6);
    const added    = await insertBatch(matches, section, "bot:live");
    await logRun(section, "ALL", added, "ok", `Generated ${matches.length} matches, inserted ${added}`);
    logger.info({ added }, "MediaBot: LiveBot done");
  } catch (err) {
    logger.error({ err }, "MediaBot: LiveBot error");
    await logRun(section, "ALL", 0, "error", String(err));
  }
}

/** Run all bots once immediately (used on server start to pre-populate). */
export async function runAllBotsOnce(): Promise<void> {
  await Promise.allSettled([
    runMovieBot(),
    runDramaBot(),
    runClipBot(),
    runLiveBot(),
  ]);
}
