/**
 * Link Patrol — 24/7 Self-Healing Broken Link Robot Network
 *
 * Architecture:
 *  • One patrol bot per channel, all running on a shared 60-second tick.
 *  • Health check: YouTube's free oEmbed endpoint (no API key required).
 *    - 200 OK  → feed is healthy
 *    - 404/401/non-2xx → feed is dead, promote next backup
 *    - Network timeout (5 s) → mark degraded, retry next tick
 *  • When a swap happens: logs the event, zeroes `lastChecked` for new feed.
 *  • Patrol log: ring-buffer of last 200 events; exposed via API for the UI.
 *  • Viewers count: jitter-updated every tick to simulate live view fluctuation.
 */

import { logger } from "./logger.js";
import {
  SPORTS_CHANNELS,
  getActiveFeedId,
  type SportChannel,
  type FeedHealth,
} from "./sports-catalog.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PatrolEvent {
  timestamp:   string;
  channelId:   string;
  channelName: string;
  type:        "healthy" | "dead" | "degraded" | "swapped" | "exhausted";
  feedLabel:   string;
  message:     string;
}

// ── Ring-buffer log ───────────────────────────────────────────────────────────

const MAX_LOG = 200;
const patrolLog: PatrolEvent[] = [];

function pushLog(event: PatrolEvent): void {
  patrolLog.unshift(event);
  if (patrolLog.length > MAX_LOG) patrolLog.length = MAX_LOG;
}

export function getPatrolLog(): PatrolEvent[] {
  return [...patrolLog];
}

// ── Health check via YouTube oEmbed (no API key needed) ───────────────────────

async function checkFeedHealth(videoId: string): Promise<FeedHealth> {
  // Channel IDs (UC…) are live-stream embeds — they can't be verified via oEmbed.
  // Mark them as healthy so the patrol doesn't erroneously rotate away from them.
  // Actual offline detection happens client-side via YouTube IFrame API postMessage.
  if (videoId.startsWith("UC") && videoId.length >= 20) return "healthy";

  const url = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
  try {
    const res = await fetch(url, {
      signal:  AbortSignal.timeout(5_000),
      headers: { "User-Agent": "KarorKiApp/1.0 LinkPatrol" },
    });
    if (res.ok)                    return "healthy";
    if (res.status === 404 || res.status === 401 || res.status === 403) return "dead";
    return "degraded";
  } catch (err: unknown) {
    // Timeout or network error → treat as degraded (not confirmed dead yet)
    if (err instanceof Error && err.name === "TimeoutError") return "degraded";
    return "degraded";
  }
}

// ── Per-channel patrol logic ─────────────────────────────────────────────────

async function patrolChannel(ch: SportChannel): Promise<void> {
  const videoId   = getActiveFeedId(ch);
  const feedLabel = ch.feeds[ch.activeFeedIndex]?.label ?? "Primary";

  const health = await checkFeedHealth(videoId);
  ch.healthStatus = health;
  ch.lastChecked  = new Date();

  if (health === "healthy") {
    pushLog({
      timestamp:   new Date().toISOString(),
      channelId:   ch.id,
      channelName: ch.name,
      type:        "healthy",
      feedLabel,
      message:     `Feed OK — ${videoId}`,
    });
    return;
  }

  if (health === "degraded") {
    pushLog({
      timestamp:   new Date().toISOString(),
      channelId:   ch.id,
      channelName: ch.name,
      type:        "degraded",
      feedLabel,
      message:     `Feed slow/timeout — ${videoId} — will retry`,
    });
    return;
  }

  // ── Feed is dead — find the next healthy backup ───────────────────────────
  const totalFeeds = ch.feeds.length;
  let promoted = false;

  for (let offset = 1; offset < totalFeeds; offset++) {
    const nextIdx   = (ch.activeFeedIndex + offset) % totalFeeds;
    const nextFeed  = ch.feeds[nextIdx];
    const nextLabel = nextFeed.label;
    // HLS/IPTV stream feeds (streamUrl present, no youtubeVideoId) are 24/7 channels
    // — skip the YouTube API health-check and treat them as always-healthy.
    const backupHealth = nextFeed.youtubeVideoId
      ? await checkFeedHealth(nextFeed.youtubeVideoId)
      : "healthy";

    if (backupHealth === "healthy") {
      const prevFeedLabel = feedLabel;
      ch.activeFeedIndex  = nextIdx;
      ch.lastSwappedAt    = new Date();
      ch.swapCount       += 1;
      ch.healthStatus     = "healthy";
      promoted = true;

      const feedId = nextFeed.streamUrl ?? nextFeed.youtubeVideoId ?? "iptv";
      const msg = `SWAP: "${prevFeedLabel}" dead → promoting "${nextLabel}" (${feedId}) for ${ch.name}`;
      logger.warn({ channelId: ch.id }, msg);
      pushLog({
        timestamp:   new Date().toISOString(),
        channelId:   ch.id,
        channelName: ch.name,
        type:        "swapped",
        feedLabel:   nextLabel,
        message:     msg,
      });
      break;
    }
  }

  if (!promoted) {
    ch.healthStatus = "dead";
    const msg = `ALL FEEDS EXHAUSTED for ${ch.name} — manual intervention required`;
    logger.error({ channelId: ch.id }, msg);
    pushLog({
      timestamp:   new Date().toISOString(),
      channelId:   ch.id,
      channelName: ch.name,
      type:        "exhausted",
      feedLabel,
      message:     msg,
    });
  }
}

// ── Viewers jitter (simulates real-time fluctuation) ─────────────────────────

function jitterViewers(ch: SportChannel): void {
  const delta = Math.floor(Math.random() * 4000) - 2000;
  ch.viewers = Math.max(1000, ch.viewers + delta);
}

// ── Patrol scheduler ─────────────────────────────────────────────────────────

const PATROL_INTERVAL_MS = 60_000; // 60 seconds
let   patrolTimer: ReturnType<typeof setInterval> | null = null;
let   isRunning = false;

async function runPatrolCycle(): Promise<void> {
  if (isRunning) return; // prevent overlapping cycles
  isRunning = true;

  logger.info("LinkPatrol: starting patrol cycle across all sports channels");

  const tasks = SPORTS_CHANNELS.map((ch) =>
    patrolChannel(ch)
      .catch((err) =>
        logger.error({ channelId: ch.id, err }, "LinkPatrol: unhandled error patrolling channel"),
      )
  );

  await Promise.allSettled(tasks);

  // Update viewer counts after patrol
  SPORTS_CHANNELS.forEach(jitterViewers);

  logger.info(
    { healthy: SPORTS_CHANNELS.filter((c) => c.healthStatus === "healthy").length,
      dead:    SPORTS_CHANNELS.filter((c) => c.healthStatus === "dead").length },
    "LinkPatrol: patrol cycle complete",
  );

  isRunning = false;
}

export function startLinkPatrol(): void {
  if (patrolTimer) return; // already running

  logger.info("LinkPatrol: 24/7 self-healing patrol bot started (60 s interval)");

  // First patrol fires after a short warm-up delay so the server finishes booting
  setTimeout(() => {
    void runPatrolCycle();
    patrolTimer = setInterval(() => void runPatrolCycle(), PATROL_INTERVAL_MS);
  }, 5_000);
}

export function stopLinkPatrol(): void {
  if (patrolTimer) {
    clearInterval(patrolTimer);
    patrolTimer = null;
    logger.info("LinkPatrol: patrol bot stopped");
  }
}

/** Force an immediate patrol cycle — used by the admin API endpoint */
export async function forcePatrol(): Promise<void> {
  await runPatrolCycle();
}

/** Summary stats for the API health endpoint */
export function getPatrolStats() {
  const total    = SPORTS_CHANNELS.length;
  const healthy  = SPORTS_CHANNELS.filter((c) => c.healthStatus === "healthy").length;
  const degraded = SPORTS_CHANNELS.filter((c) => c.healthStatus === "degraded").length;
  const dead     = SPORTS_CHANNELS.filter((c) => c.healthStatus === "dead").length;
  const swaps    = SPORTS_CHANNELS.reduce((s, c) => s + c.swapCount, 0);

  return {
    total, healthy, degraded, dead,
    swapsTotal:  swaps,
    uptime:      `${healthy}/${total} feeds healthy`,
    running:     patrolTimer !== null,
    lastCycleAt: SPORTS_CHANNELS.find((c) => c.lastChecked)?.lastChecked ?? null,
  };
}
