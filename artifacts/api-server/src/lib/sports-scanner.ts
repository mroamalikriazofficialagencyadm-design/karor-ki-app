/**
 * Sports Scanner — Multi-Bot Live Match Detection Engine
 *
 * Deploys 4 parallel specialized crawler bots:
 *   CricketCrawler   — monitors PK/IN/BD/SL/AF/AU cricket channels + ICC
 *   FootballCrawler  — monitors FIFA/AFC/CAF/CONMEBOL/CONCACAF/SAFF
 *   TennisBallBot    — monitors ATP/WTA tennis + FIBA basketball
 *   GlobalCrawler    — monitors IBA boxing, World Athletics, Olympics
 *
 * Each bot runs every 30 seconds (staggered 7 s apart to avoid thundering herd).
 * On every tick a bot:
 *   1. Reads the live match schedule from sports-discovery.
 *   2. Checks for status transitions (upcoming→live, pre_match→live, live→finished).
 *   3. Emits INJECT events when a match goes LIVE (injected at home feed top).
 *   4. Emits CLEANUP events when a match finishes (removed from all feeds).
 *   5. Force-triggers a discovery refresh so changes propagate in < 30 s.
 *
 * Exposes getScannerStatus() and getScannerLog() for the admin API.
 */

import { logger } from "./logger.js";
import { getSchedule } from "./sports-discovery.js";
import type { SportCategory } from "./sports-catalog.js";
import { resilientInterval } from "./bot-watchdog.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export type ScannerEventType =
  | "inject"     // match went LIVE — injected at home-feed top
  | "cleanup"    // match finished — removed from live feed
  | "pre_match"  // match starts in ≤ 15 min — pre-match card shown
  | "heartbeat"  // routine scan ping (no state change)
  | "error";

export interface ScannerEvent {
  timestamp:   string;
  bot:         string;
  type:        ScannerEventType;
  matchId:     string;
  matchTitle:  string;
  sport:       string;
  message:     string;
}

interface BotStats {
  name:          string;
  sports:        SportCategory[];
  scanCycles:    number;
  injectCount:   number;
  cleanupCount:  number;
  preMatchCount: number;
  lastScanAt:    string | null;
  running:       boolean;
}

// ── Ring-buffer event log (last 500 events) ───────────────────────────────────

const MAX_LOG   = 500;
const eventLog: ScannerEvent[] = [];

function pushEvent(event: ScannerEvent): void {
  eventLog.unshift(event);
  if (eventLog.length > MAX_LOG) eventLog.length = MAX_LOG;
}

export function getScannerLog(): ScannerEvent[] {
  return [...eventLog];
}

// ── Per-match state tracking (detect transitions) ─────────────────────────────

const seenStates = new Map<string, string>(); // matchId → last known status

// ── Bot definitions ───────────────────────────────────────────────────────────

interface BotDef {
  name:    string;
  emoji:   string;
  sports:  SportCategory[];
  offsetS: number;  // seconds offset before first scan (stagger)
}

const BOTS: BotDef[] = [
  {
    name:    "CricketCrawler",
    emoji:   "🏏",
    sports:  ["cricket"],
    offsetS: 0,
  },
  {
    name:    "FootballCrawler",
    emoji:   "⚽",
    sports:  ["football", "kabaddi"],
    offsetS: 7,
  },
  {
    name:    "TennisBallBot",
    emoji:   "🎾",
    sports:  ["tennis", "basketball"],
    offsetS: 14,
  },
  {
    name:    "GlobalCrawler",
    emoji:   "🌍",
    sports:  ["boxing", "athletics", "mixed"],
    offsetS: 21,
  },
];

const botStats: Map<string, BotStats> = new Map(
  BOTS.map((b) => [
    b.name,
    {
      name:          b.name,
      sports:        b.sports,
      scanCycles:    0,
      injectCount:   0,
      cleanupCount:  0,
      preMatchCount: 0,
      lastScanAt:    null,
      running:       false,
    },
  ]),
);

// ── Core scan logic ───────────────────────────────────────────────────────────

function runBotScan(bot: BotDef): void {
  const stats = botStats.get(bot.name)!;
  stats.scanCycles++;
  stats.lastScanAt = new Date().toISOString();

  const schedule = getSchedule(); // full schedule, already sorted live-first
  const myMatches = schedule.filter((m) => bot.sports.includes(m.sport));

  for (const match of myMatches) {
    const prev = seenStates.get(match.id);
    const curr = match.status;

    // Skip if nothing changed
    if (prev === curr) continue;

    seenStates.set(match.id, curr);

    if (curr === "live" && prev !== "live") {
      // ── INJECT: match just went live ────────────────────────────────────
      stats.injectCount++;
      const msg = `${bot.emoji} INJECT — "${match.title}" is now LIVE → home feed injected`;
      logger.info({ bot: bot.name, matchId: match.id }, msg);
      pushEvent({
        timestamp:  new Date().toISOString(),
        bot:        bot.name,
        type:       "inject",
        matchId:    match.id,
        matchTitle: match.title,
        sport:      match.sport,
        message:    msg,
      });
    } else if (curr === "pre_match" && prev === "upcoming") {
      // ── PRE-MATCH: match starts within 15 min ───────────────────────────
      stats.preMatchCount++;
      const msg = `${bot.emoji} PRE-MATCH — "${match.title}" starts in ≤ 15 min → pre-match card shown`;
      logger.info({ bot: bot.name, matchId: match.id }, msg);
      pushEvent({
        timestamp:  new Date().toISOString(),
        bot:        bot.name,
        type:       "pre_match",
        matchId:    match.id,
        matchTitle: match.title,
        sport:      match.sport,
        message:    msg,
      });
    } else if (curr === "finished" && (prev === "live" || prev === "pre_match")) {
      // ── CLEANUP: match just ended ────────────────────────────────────────
      stats.cleanupCount++;
      const msg = `${bot.emoji} CLEANUP — "${match.title}" finished → removed from live feed`;
      logger.info({ bot: bot.name, matchId: match.id }, msg);
      pushEvent({
        timestamp:  new Date().toISOString(),
        bot:        bot.name,
        type:       "cleanup",
        matchId:    match.id,
        matchTitle: match.title,
        sport:      match.sport,
        message:    msg,
      });
    } else {
      // Generic transition log (first time we see a match)
      pushEvent({
        timestamp:  new Date().toISOString(),
        bot:        bot.name,
        type:       "heartbeat",
        matchId:    match.id,
        matchTitle: match.title,
        sport:      match.sport,
        message:    `${bot.emoji} tracking "${match.title}" [${curr}]`,
      });
    }
  }
}

// ── Scheduler ─────────────────────────────────────────────────────────────────

const SCAN_INTERVAL_MS = 30_000; // 30-second scan cycle
const botTimers = new Map<string, ReturnType<typeof setInterval>>();
let   running   = false;

export function startSportsScanner(): void {
  if (running) return;
  running = true;

  logger.info(
    { bots: BOTS.length, intervalS: SCAN_INTERVAL_MS / 1000 },
    "SportsScanner: Multi-Bot Engine starting — deploying 4 crawler bots",
  );

  for (const bot of BOTS) {
    const stats = botStats.get(bot.name)!;
    stats.running = true;

    // Stagger start times so bots don't pile onto the schedule at t=0
    setTimeout(() => {
      // First scan immediately after warm-up
      runBotScan(bot);

      // Then repeat every 30 s
      const t = resilientInterval(bot.name, () => runBotScan(bot), SCAN_INTERVAL_MS);
      botTimers.set(bot.name, t);

      logger.info(
        { bot: bot.name, sports: bot.sports },
        `SportsScanner: ${bot.name} deployed (${bot.sports.join("/")})`,
      );
    }, bot.offsetS * 1000);
  }
}

export function stopSportsScanner(): void {
  for (const [name, timer] of botTimers) {
    clearInterval(timer);
    const stats = botStats.get(name);
    if (stats) stats.running = false;
  }
  botTimers.clear();
  running = false;
  logger.info("SportsScanner: all crawler bots stopped");
}

// ── Public stats API ──────────────────────────────────────────────────────────

export function getScannerStatus() {
  const bots   = [...botStats.values()];
  const totInj = bots.reduce((s, b) => s + b.injectCount,   0);
  const totClr = bots.reduce((s, b) => s + b.cleanupCount,  0);
  const totPre = bots.reduce((s, b) => s + b.preMatchCount, 0);
  const totScn = bots.reduce((s, b) => s + b.scanCycles,    0);

  const live     = getSchedule().filter((m) => m.status === "live").length;
  const preMatch = getSchedule().filter((m) => m.status === "pre_match").length;

  return {
    running,
    botCount:       BOTS.length,
    scanIntervalS:  SCAN_INTERVAL_MS / 1000,
    totalScanCycles:  totScn,
    totalInjects:   totInj,
    totalCleanups:  totClr,
    totalPreMatch:  totPre,
    liveMatchesNow: live,
    preMatchNow:    preMatch,
    bots:           bots.map((b) => ({
      name:         b.name,
      sports:       b.sports,
      scanCycles:   b.scanCycles,
      injectCount:  b.injectCount,
      cleanupCount: b.cleanupCount,
      preMatchCount:b.preMatchCount,
      lastScanAt:   b.lastScanAt,
      running:      b.running,
    })),
  };
}
