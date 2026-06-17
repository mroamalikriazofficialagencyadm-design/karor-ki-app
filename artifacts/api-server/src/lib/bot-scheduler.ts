/**
 * Bot Scheduler — manages all four content bots with their individual intervals.
 *
 * Schedule:
 *   MovieBot  — every 24 hours  (fills Movies tab daily)
 *   DramaBot  — every 24 hours  (fills Dramas tab daily)
 *   ClipBot   — every  6 hours  (keeps Clips fresh)
 *   LiveBot   — every 30 minutes (keeps live matches current)
 *
 * All intervals are stored so they can be cancelled via stopBotScheduler().
 * The scheduler also exposes a getStatus() call used by the admin API.
 */
import { logger } from "./logger.js";
import {
  runMovieBot,
  runDramaBot,
  runClipBot,
  runLiveBot,
  runAllBotsOnce,
} from "./media-bot.js";
import { runTmdbBot } from "./tmdb-bot.js";
import { runArchiveBot, runArchiveBotInitial } from "./archive-bot.js";

interface BotEntry {
  section:          string;
  intervalMs:       number;
  lastRunAt:        Date | null;
  nextRunAt:        Date | null;
  isRunning:        boolean;
  handle:           ReturnType<typeof setInterval> | null;
}

const BOTS: Record<string, BotEntry> = {
  movie:   { section:"movie",   intervalMs: 24 * 60 * 60 * 1000, lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  drama:   { section:"drama",   intervalMs: 24 * 60 * 60 * 1000, lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  clip:    { section:"clip",    intervalMs:  6 * 60 * 60 * 1000, lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  live:    { section:"live",    intervalMs: 30 * 60 * 1000,       lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  tmdb:    { section:"tmdb",    intervalMs:  6 * 60 * 60 * 1000, lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
  archive: { section:"archive", intervalMs:  2 * 60 * 60 * 1000, lastRunAt:null, nextRunAt:null, isRunning:false, handle:null },
};

const RUNNERS: Record<string, () => Promise<void>> = {
  movie:   runMovieBot,
  drama:   runDramaBot,
  clip:    runClipBot,
  live:    runLiveBot,
  tmdb:    runTmdbBot,
  archive: runArchiveBot,
};

function scheduleBot(key: string): void {
  const bot = BOTS[key]!;
  const run = RUNNERS[key]!;

  const tick = async () => {
    if (bot.isRunning) return; // prevent overlap
    bot.isRunning = true;
    bot.lastRunAt = new Date();
    bot.nextRunAt = new Date(Date.now() + bot.intervalMs);
    try {
      await run();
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

export function startBotScheduler(): void {
  if (started) return;
  started = true;
  logger.info("BotScheduler: starting — Movie(24h) Drama(24h) Clip(6h) Live(30m) TMDB(6h)");

  // Run legacy bots once on startup (movie/drama/clip/live)
  void runAllBotsOnce().then(() => {
    logger.info("BotScheduler: initial population run complete");
    const now = Date.now();
    for (const bot of Object.values(BOTS)) {
      bot.lastRunAt = new Date(now);
      bot.nextRunAt = new Date(now + bot.intervalMs);
    }
  });

  // Archive bot: kick off large initial population in background (non-blocking)
  void runArchiveBotInitial().catch((err) =>
    logger.error({ err }, "BotScheduler: archive initial population error"),
  );

  // Schedule periodic runs
  for (const key of Object.keys(BOTS)) {
    scheduleBot(key);
  }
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
    movie:"Every 24h", drama:"Every 24h", clip:"Every 6h", live:"Every 30m", tmdb:"Every 6h", archive:"Every 2h",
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
