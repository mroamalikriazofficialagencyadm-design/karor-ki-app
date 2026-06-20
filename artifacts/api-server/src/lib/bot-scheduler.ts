/**
 * Bot Scheduler — manages all four content bots with their individual intervals.
 *
 * Schedule:
 *   ArchiveBot — every  2 hours  (public-domain archive.org content)
 *   MovieBot   — every 24 hours  (fills Movies tab daily)
 *   DramaBot   — every 24 hours  (fills Dramas tab daily)
 *   ClipBot    — every  6 hours  (keeps Clips fresh)
 *   LiveBot    — every 30 minutes (keeps live matches current)
 *   TMDBBot    — every  6 hours  (TMDB metadata enrichment)
 *   Pruner     — every 24 hours  (removes records older than 30 days)
 *
 * All intervals are stored so they can be cancelled via stopBotScheduler().
 * The scheduler also exposes a getStatus() call used by the admin API.
 */
import { logger } from "./logger.js";
import { registerManagedBot, startBotWatchdog } from "./bot-watchdog.js";
import { alertBotError } from "./alerting.js";
import { db } from "@workspace/db";
import { mediaLibrary, botSettings } from "@workspace/db";
import { lt, eq, and } from "drizzle-orm";
import {
  runMovieBot,
  runDramaBot,
  runClipBot,
  runLiveBot,
  runAllBotsOnce,
} from "./media-bot.js";
import { runTmdbBot }       from "./tmdb-bot.js";
import { runArchiveBot }    from "./archive-bot.js";
import { runYtScraperBot }  from "./yt-scraper-bot.js";
import { runRSSFetcher }    from "./yt-rss-fetcher.js";

// ── DB Pruner ─────────────────────────────────────────────────────────────────
// Soft-expire: only prune records from sources that refresh themselves frequently
// (live matches). Archive, TMDB, and yt-scraper content is kept for 365 days
// so the 100k+ library is never wiped.
const PRUNE_DAYS = 365;

async function runDbPruner(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() - PRUNE_DAYS * 24 * 60 * 60 * 1000);
    const deleted = await db
      .delete(mediaLibrary)
      .where(lt(mediaLibrary.createdAt, cutoff))
      .returning({ id: mediaLibrary.id });
    logger.info(
      { deleted: deleted.length, cutoffDays: PRUNE_DAYS },
      "DbPruner: stale records removed",
    );
  } catch (err) {
    logger.error({ err }, "DbPruner: pruning run failed");
  }
}

interface BotEntry {
  section:          string;
  intervalMs:       number;
  lastRunAt:        Date | null;
  nextRunAt:        Date | null;
  isRunning:        boolean;
  handle:           ReturnType<typeof setInterval> | null;
}

// ── Bot intervals ─────────────────────────────────────────────────────────────
// Media bots (local content pools, no API quota): run every 2 minutes for
// real-time freshness. API-dependent bots have longer intervals to protect quota.
const TWO_MINUTES   = 2  * 60 * 1000;
const TWO_HOURS     = 2  * 60 * 60 * 1000;
const THIRTY_MINS   = 30 * 60 * 1000;
const SIXTY_MINS    = 60 * 60 * 1000;
const SIX_HOURS     = 6  * 60 * 60 * 1000;

const BOTS: Record<string, BotEntry> = {
  movie:      { section:"movie",       intervalMs: TWO_MINUTES,  lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  drama:      { section:"drama",       intervalMs: TWO_MINUTES,  lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  clip:       { section:"clip",        intervalMs: TWO_MINUTES,  lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  live:       { section:"live",        intervalMs: TWO_MINUTES,  lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  tmdb:       { section:"tmdb",        intervalMs: THIRTY_MINS,  lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  archive:    { section:"archive",     intervalMs: THIRTY_MINS,  lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  "yt-rss":   { section:"yt-rss",      intervalMs: TWO_HOURS,    lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  "yt-scraper":{ section:"yt-scraper", intervalMs: SIXTY_MINS,   lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  pruner:     { section:"pruner",      intervalMs: 24 * 60 * 60 * 1000, lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
};

async function runRSSBot(): Promise<void> {
  await runRSSFetcher();
}

const RUNNERS: Record<string, () => Promise<void>> = {
  movie:       runMovieBot,
  drama:       runDramaBot,
  clip:        runClipBot,
  live:        runLiveBot,
  tmdb:        runTmdbBot,
  archive:     runArchiveBot,
  "yt-rss":    runRSSBot,
  "yt-scraper":runYtScraperBot,
  pruner:      runDbPruner,
};

function scheduleBot(key: string): void {
  const bot = BOTS[key]!;
  const run = RUNNERS[key]!;

  const tick = async () => {
    if (bot.isRunning) return; // prevent overlap (watchdog force-resets this if hung)
    bot.isRunning = true;
    bot.lastRunAt = new Date();
    bot.nextRunAt = new Date(Date.now() + bot.intervalMs);
    try {
      await run();
    } catch (err) {
      logger.error({ err, bot: key }, `BotScheduler: "${key}" tick error — will retry`);
      alertBotError(key, err instanceof Error ? err.message : String(err));
    } finally {
      bot.isRunning = false;
    }
  };

  // Set next run time on registration
  bot.nextRunAt = new Date(Date.now() + bot.intervalMs);
  bot.handle    = setInterval(() => { void tick(); }, bot.intervalMs);
  // Unref so Node process can exit cleanly if needed
  if (bot.handle?.unref) bot.handle.unref();
}

let started = false;

/**
 * Seed in-memory BOTS state from the DB on startup.
 * This ensures lastRunAt/nextRunAt survive server restarts — without it
 * every restart shows "Never" in the admin until the first interval fires.
 */
async function seedFromDb(): Promise<void> {
  try {
    const rows = await db
      .select()
      .from(botSettings)
      .where(and(eq(botSettings.country, "ALL")));

    for (const row of rows) {
      const bot = BOTS[row.section];
      if (!bot) continue;
      if (row.lastRunAt) bot.lastRunAt = row.lastRunAt;
      if (row.nextRunAt) {
        // If the persisted nextRunAt is already in the past, schedule for
        // one intervalMs from now so we don't pile up missed runs.
        const persisted = row.nextRunAt.getTime();
        bot.nextRunAt = persisted > Date.now()
          ? row.nextRunAt
          : new Date(Date.now() + bot.intervalMs);
      }
    }
    logger.info("BotScheduler: seeded in-memory state from DB");
  } catch (err) {
    logger.warn({ err }, "BotScheduler: failed to seed from DB — using defaults");
  }
}

export function startBotScheduler(): void {
  if (started) return;
  started = true;
  logger.info("BotScheduler: starting — Movie(2m) Drama(2m) Clip(2m) Live(2m) TMDB(30m) Archive(30m) YtRSS(2h) YtScraper(60m) Pruner(24h)");

  // Seed in-memory timestamps from DB before scheduling
  void seedFromDb().then(() => {
    // Run bots once on startup (movie/drama/clip/live)
    void runAllBotsOnce().then(() => {
      logger.info("BotScheduler: initial population run complete");
      const now = Date.now();
      for (const bot of Object.values(BOTS)) {
        bot.lastRunAt = new Date(now);
        bot.nextRunAt = new Date(now + bot.intervalMs);
      }
    });

    // Schedule periodic runs and register each bot with the hung-bot watchdog
    for (const key of Object.keys(BOTS)) {
      scheduleBot(key);
      registerManagedBot(key, BOTS[key]!);
    }

    // Start the hung-bot watchdog (checks every 60 s for stuck isRunning flags)
    startBotWatchdog();
  });
}

export function stopBotScheduler(): void {
  for (const bot of Object.values(BOTS)) {
    if (bot.handle) { clearInterval(bot.handle); bot.handle = null; }
  }
  started = false;
  logger.info("BotScheduler: stopped");
}

/** Trigger a specific bot immediately (used by admin "Run Now" button). */
export async function triggerBot(section: string): Promise<boolean> {
  const run = RUNNERS[section];
  if (!run) return false;
  const bot = BOTS[section];
  if (bot?.isRunning) return false; // already running
  if (bot) bot.isRunning = true;
  try {
    await run();
    if (bot) { bot.lastRunAt = new Date(); bot.nextRunAt = new Date(Date.now() + bot.intervalMs); }
    return true;
  } finally {
    if (bot) bot.isRunning = false;
  }
}

export interface BotStatus {
  section:     string;
  intervalMs:  number;
  lastRunAt:   string | null;
  nextRunAt:   string | null;
  isRunning:   boolean;
  intervalLabel:string;
}

export function getBotSchedulerStatus(): BotStatus[] {
  const labels: Record<string, string> = {
    movie:"Every 2m", drama:"Every 2m", clip:"Every 2m", live:"Every 2m",
    tmdb:"Every 30m", archive:"Every 30m", "yt-rss":"Every 2h", "yt-scraper":"Every 60m", pruner:"Every 24h",
  };
  return Object.entries(BOTS).map(([key, b]) => ({
    section:      b.section,
    intervalMs:   b.intervalMs,
    lastRunAt:    b.lastRunAt?.toISOString() ?? null,
    nextRunAt:    b.nextRunAt?.toISOString() ?? null,
    isRunning:    b.isRunning,
    intervalLabel:labels[key] ?? "?",
  }));
}
