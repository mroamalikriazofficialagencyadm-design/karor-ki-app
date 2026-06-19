/**
 * scheduler.ts — Self-Healing System Orchestrator
 *
 * Runs three background loops, all server-side, no manual intervention:
 *
 *   1. Video Health Loop  (every 10 min)
 *      Checks a batch of 5 YouTube video IDs via oEmbed.
 *      Marks inactive → triggers replacement search.
 *
 *   2. App Route Monitor  (every 2 min)
 *      Pings /api/health/live, /api/health/ready, /api/videos/feed.
 *      Logs results; warns on degraded/down.
 *
 *   3. Seed Task (once on startup, after 5 s)
 *      Populates video_health with all known mock video IDs so the checker
 *      has targets on its very first run.
 *
 * All loops are fire-and-forget: errors are logged but never crash the server.
 *
 * The exported `selfHealingState` object is read by /api/health/self-healing
 * without an extra DB round-trip.
 */
import { logger }                 from "../logger.js";
import { alertHighContentFailureRate, alertRouteDown } from "../alerting.js";
import { seedVideoHealthTable, getVideosToCheck, checkAndPersist } from "./youtube-checker.js";
import { findAndStoreReplacement }                                 from "./content-replacer.js";
import { runAppHealthCheck }                                       from "./app-monitor.js";
import { db }                                                      from "@workspace/db";
import { videoHealth }                                             from "@workspace/db";
import { eq, count, sql as drizzleSql }                           from "drizzle-orm";
import { MOCK_VIDEOS }                                             from "../mock-data.js";

// ── In-memory state (queried by the health status route) ──────────────────────

export interface SelfHealingEvent {
  type:    "video_checked" | "marked_inactive" | "replacement_found" | "app_check";
  label:   string;
  at:      Date;
}

export const selfHealingState = {
  started:          false,
  lastVideoCheckAt: null as Date | null,
  lastAppCheckAt:   null as Date | null,
  videosTotal:      0,
  videosActive:     0,
  videosInactive:   0,
  videosReplaced:   0,
  appRoutes:        [] as Array<{ name: string; status: string; latencyMs: number | null; at: Date }>,
  recentEvents:     [] as SelfHealingEvent[],
};

function pushEvent(evt: SelfHealingEvent) {
  selfHealingState.recentEvents.unshift(evt);
  if (selfHealingState.recentEvents.length > 50) selfHealingState.recentEvents.length = 50;
}

// ── Video health counts (synced after each batch) ─────────────────────────────

async function refreshCounts() {
  try {
    const rows = await db.execute(
      drizzleSql`SELECT status, COUNT(*) as n FROM video_health GROUP BY status`
    );
    const counts: Record<string, number> = {};
    for (const r of rows.rows as Array<{ status: string; n: string }>) {
      counts[r.status] = parseInt(r.n, 10);
    }
    selfHealingState.videosTotal    = Object.values(counts).reduce((a, b) => a + b, 0);
    selfHealingState.videosActive   = counts["active"]   ?? 0;
    selfHealingState.videosInactive = counts["inactive"] ?? 0;
    selfHealingState.videosReplaced = counts["replaced"] ?? 0;
  } catch { /* DB not ready yet — skip */ }
}

// ── Video health loop ─────────────────────────────────────────────────────────

async function runVideoHealthBatch() {
  const batch = await getVideosToCheck(5);
  if (!batch.length) return;

  for (const { videoId, title } of batch) {
    const status = await checkAndPersist(videoId, title);

    pushEvent({ type: "video_checked", label: `${videoId}: ${status}`, at: new Date() });

    if (status === "inactive") {
      pushEvent({ type: "marked_inactive", label: title ?? videoId, at: new Date() });

      // Look up the video's category from mock data for smarter replacement
      const mock = MOCK_VIDEOS.find((v) => v.id === videoId);
      const replacement = await findAndStoreReplacement(videoId, title, mock?.categoryId ?? null);
      if (replacement) {
        pushEvent({ type: "replacement_found", label: `${videoId} → ${replacement}`, at: new Date() });
      }
    }
  }

  selfHealingState.lastVideoCheckAt = new Date();
  await refreshCounts();

  // Alert if more than 30% of content is inactive
  const { videosInactive, videosTotal } = selfHealingState;
  if (videosTotal > 0 && videosInactive / videosTotal > 0.3) {
    alertHighContentFailureRate(videosInactive, videosTotal);
  }
}

// ── App route monitor loop ────────────────────────────────────────────────────

async function runAppMonitor() {
  const results = await runAppHealthCheck();
  selfHealingState.lastAppCheckAt = new Date();
  selfHealingState.appRoutes = results.map((r) => ({
    name:      r.name,
    status:    r.status,
    latencyMs: r.latencyMs,
    at:        new Date(),
  }));

  const nonHealthy = results.filter((r) => r.status !== "healthy");
  if (nonHealthy.length) {
    pushEvent({
      type:  "app_check",
      label: nonHealthy.map((r) => `${r.name}:${r.status}`).join(", "),
      at:    new Date(),
    });
    // Fire an alert for any route that is fully down (not just degraded)
    for (const r of nonHealthy.filter((r) => r.status === "down")) {
      alertRouteDown(r.name, r.httpCode ?? null);
    }
  }
}

// ── Scheduler boot ────────────────────────────────────────────────────────────

export function startSelfHealingScheduler() {
  if (selfHealingState.started) return;
  selfHealingState.started = true;

  // Seed video_health with all mock IDs (5 s after boot)
  setTimeout(async () => {
    await seedVideoHealthTable();
    await refreshCounts();
  }, 5_000);

  // First video health check 30 s after boot (let DB settle)
  setTimeout(() => runVideoHealthBatch().catch((e) =>
    logger.warn({ err: e }, "video health batch error")), 30_000);

  // Subsequent video checks every 10 minutes
  setInterval(() =>
    runVideoHealthBatch().catch((e) =>
      logger.warn({ err: e }, "video health batch error")),
    10 * 60 * 1000
  );

  // First app route check 15 s after boot
  setTimeout(() => runAppMonitor().catch((e) =>
    logger.warn({ err: e }, "app monitor error")), 15_000);

  // Subsequent app checks every 2 minutes
  setInterval(() =>
    runAppMonitor().catch((e) =>
      logger.warn({ err: e }, "app monitor error")),
    2 * 60 * 1000
  );

  logger.info("Self-Healing Scheduler started (video health + app monitor)");
}
