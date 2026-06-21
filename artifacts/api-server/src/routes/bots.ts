/**
 * Bot Control API — /api/bots/*
 *
 * All write endpoints require X-Admin-Secret header.
 *
 * GET  /api/bots/status          — live scheduler status + DB settings
 * GET  /api/bots/logs            — recent bot run log (last 100)
 * PUT  /api/bots/toggle          — enable/disable a section (+ optional country)
 * POST /api/bots/trigger/:section — manually run a bot now
 */
import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { botSettings, botRunLog, mediaLibrary } from "@workspace/db";
import { eq, and, desc, gte, sql } from "drizzle-orm";
import { logger } from "../lib/logger.js";
import { getBotSchedulerStatus, triggerBot } from "../lib/bot-scheduler.js";
import { getHealthCheckerStatus } from "../lib/health-checker.js";
import { getWatchdogStatus } from "../lib/bot-watchdog.js";
import { seedContent } from "../lib/youtube-content-seeder.js";

const router = Router();

// ── Auth helper ───────────────────────────────────────────────────────────────
function requireAdmin(req: Request, res: Response): boolean {
  const secret = process.env["ADMIN_SECRET"];
  if (!secret) { res.status(503).json({ error: "Admin not configured" }); return false; }
  if (req.headers["x-admin-secret"] !== secret) { res.status(401).json({ error: "Unauthorized" }); return false; }
  return true;
}

// ── GET /api/bots/status ──────────────────────────────────────────────────────
router.get("/bots/status", async (req, res) => {
  if (!requireAdmin(req, res)) return;
  try {
    const schedulerStatus = getBotSchedulerStatus();
    const dbSettings      = await db.select().from(botSettings).orderBy(botSettings.section);

    // Merge scheduler live state with DB settings.
    // Prefer the DB lastRunAt when the in-memory value is null (e.g. after a restart
    // before seedFromDb() completes).
    const merged = schedulerStatus.map(s => {
      const dbRow     = dbSettings.find(d => d.section === s.section && d.country === "ALL");
      const lastRunAt = s.lastRunAt ?? dbRow?.lastRunAt?.toISOString() ?? null;
      const nextRunAt = s.nextRunAt ?? dbRow?.nextRunAt?.toISOString() ?? null;
      return {
        ...s,
        lastRunAt,
        nextRunAt,
        enabled:     dbRow?.enabled     ?? true,
        dailyLimit:  dbRow?.dailyLimit  ?? 20,
        totalAdded:  dbRow?.totalAdded  ?? 0,
        dbLastRunAt: dbRow?.lastRunAt?.toISOString() ?? null,
        dbNextRunAt: dbRow?.nextRunAt?.toISOString() ?? null,
      };
    });

    // Per-country overrides
    const countryOverrides = dbSettings.filter(d => d.country !== "ALL");

    res.json({ bots: merged, countryOverrides });
  } catch (err) {
    logger.error({ err }, "GET /bots/status failed");
    res.status(500).json({ error: "Failed to fetch bot status" });
  }
});

// ── GET /api/bots/logs ────────────────────────────────────────────────────────
router.get("/bots/logs", async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const limit = Math.min(parseInt(String(req.query["limit"] ?? "50"), 10), 200);
  try {
    const logs = await db.select().from(botRunLog)
      .orderBy(desc(botRunLog.ranAt)).limit(limit);
    res.json({ logs, total: logs.length });
  } catch (err) {
    logger.error({ err }, "GET /bots/logs failed");
    res.status(500).json({ error: "Failed to fetch logs" });
  }
});

// ── PUT /api/bots/toggle ──────────────────────────────────────────────────────
router.put("/bots/toggle", async (req, res) => {
  if (!requireAdmin(req, res)) return;

  // Accept both "section" and "name" for compatibility
  const section = (req.body?.section ?? req.body?.name) as string | undefined;
  const country = (req.body?.country as string | undefined) ?? "ALL";
  const enabled = req.body?.enabled as boolean | undefined;

  const validSections = ["movie", "drama", "clip", "live", "tmdb", "archive", "yt-scraper", "pruner"];
  if (!section || !validSections.includes(section)) {
    res.status(400).json({ error: `section must be one of: ${validSections.join(", ")}` });
    return;
  }
  if (typeof enabled !== "boolean") {
    res.status(400).json({ error: "enabled must be boolean" });
    return;
  }

  try {
    const [existing] = await db.select({ id: botSettings.id })
      .from(botSettings)
      .where(and(eq(botSettings.section, section), eq(botSettings.country, country)));

    if (existing) {
      await db.update(botSettings).set({ enabled }).where(eq(botSettings.id, existing.id));
    } else {
      await db.insert(botSettings).values({ section, country, enabled, runIntervalHours: 24, dailyLimit: 20 });
    }

    logger.info({ section, country, enabled }, "bot: toggle updated");
    res.json({ ok: true, section, country, enabled });
  } catch (err) {
    logger.error({ err }, "PUT /bots/toggle failed");
    res.status(500).json({ error: "Failed to update toggle" });
  }
});

// ── DELETE /api/bots/config/:section ─────────────────────────────────────────
router.delete("/bots/config/:section", async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const section = req.params["section"] ?? "";
  if (!section) { res.status(400).json({ error: "section required" }); return; }
  try {
    await db.delete(botSettings).where(eq(botSettings.section, section));
    logger.info({ section }, "bot: config deleted");
    res.json({ ok: true, deleted: section });
  } catch (err) {
    logger.error({ err }, "DELETE /bots/config failed");
    res.status(500).json({ error: "Failed to delete bot config" });
  }
});

// ── POST /api/bots/config ─────────────────────────────────────────────────────
router.post("/bots/config", async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const { section, runIntervalHours = 24, dailyLimit = 20 } =
    req.body as { section?: string; runIntervalHours?: number; dailyLimit?: number };
  if (!section || typeof section !== "string" || !section.trim()) {
    res.status(400).json({ error: "section (bot name) is required" });
    return;
  }
  try {
    await db.insert(botSettings)
      .values({ section: section.trim(), country: "ALL", enabled: true, runIntervalHours, dailyLimit })
      .onConflictDoNothing();
    logger.info({ section, runIntervalHours, dailyLimit }, "bot: config created");
    res.json({ ok: true, section, runIntervalHours, dailyLimit });
  } catch (err) {
    logger.error({ err }, "POST /bots/config failed");
    res.status(500).json({ error: "Failed to create bot config" });
  }
});

// ── POST /api/bots/trigger/:section ──────────────────────────────────────────
router.post("/bots/trigger/:section", async (req, res) => {
  if (!requireAdmin(req, res)) return;

  const section = req.params["section"] ?? "";
  const validSections = ["movie", "drama", "clip", "live", "archive", "yt-scraper", "tmdb", "all"];

  if (!validSections.includes(section)) {
    res.status(400).json({ error: `section must be one of: ${validSections.join(", ")}` });
    return;
  }

  logger.info({ section }, "bot: manual trigger via admin");

  if (section === "all") {
    // Fire all bots in background, don't await
    void Promise.allSettled(["movie","drama","clip","live","archive","yt-scraper","tmdb"].map(s => triggerBot(s)));
    res.json({ ok: true, section: "all", message: "All bots triggered in background" });
  } else {
    const ok = await triggerBot(section);
    if (!ok) {
      res.status(409).json({ error: `Bot '${section}' is already running` });
      return;
    }
    res.json({ ok: true, section, message: `${section} bot run complete` });
  }
});

// ── GET /api/bots/team-status ─────────────────────────────────────────────────
// Combined view of all bots + health monitor + server health for the admin
// System Health widget. No DB query for bot data — all in-memory for speed.
router.get("/bots/team-status", async (req, res) => {
  if (!requireAdmin(req, res)) return;
  try {
    const [schedulerStatus, dbBotSettings, healthStatus, watchdog] = await Promise.all([
      Promise.resolve(getBotSchedulerStatus()),
      db.select({ section: botSettings.section, enabled: botSettings.enabled, totalAdded: botSettings.totalAdded, lastRunAt: botSettings.lastRunAt })
        .from(botSettings).where(eq(botSettings.country, "ALL")),
      Promise.resolve(getHealthCheckerStatus()),
      Promise.resolve(getWatchdogStatus()),
    ]);

    const bots = schedulerStatus.map(s => {
      const dbRow     = dbBotSettings.find(d => d.section === s.section);
      const lastRunAt = s.lastRunAt ?? dbRow?.lastRunAt?.toISOString() ?? null;
      return {
        section:      s.section,
        intervalLabel:s.intervalLabel,
        isRunning:    s.isRunning,
        lastRunAt,
        nextRunAt:    s.nextRunAt,
        enabled:      dbRow?.enabled ?? true,
        totalAdded:   dbRow?.totalAdded ?? 0,
      };
    });

    const contentBots  = bots.filter(b => ["movie","drama","clip","live"].includes(b.section));
    const utilityBots  = bots.filter(b => !["movie","drama","clip","live"].includes(b.section));
    const activeCount  = bots.filter(b => b.enabled).length;
    const runningCount = bots.filter(b => b.isRunning).length;

    res.json({
      summary: {
        totalBots:    bots.length,
        activeBots:   activeCount,
        runningNow:   runningCount,
        healthMonitorActive: healthStatus.servers.length > 0,
      },
      contentBots,
      utilityBots,
      healthMonitor: {
        intervalMs:    healthStatus.intervalMs,
        lastCheckedAt: healthStatus.lastCheckedAt,
        servers:       healthStatus.servers,
      },
      watchdog: watchdog.managedBots,
    });
  } catch (err) {
    logger.error({ err }, "GET /bots/team-status failed");
    res.status(500).json({ error: "Failed to fetch team status" });
  }
});

// ── GET /api/bots/sync-status ─────────────────────────────────────────────────
// Public-facing endpoint — returns per-section content counts and last-run
// timestamps. Used by the main admin dashboard "Content Sync" widget.
router.get("/bots/sync-status", async (_req, res) => {
  try {
    const [dbRows, typeCounts] = await Promise.all([
      // Last run time + enabled flag per media section from bot_settings
      db.select({
        section:   botSettings.section,
        lastRunAt: botSettings.lastRunAt,
        nextRunAt: botSettings.nextRunAt,
        enabled:   botSettings.enabled,
        totalAdded:botSettings.totalAdded,
      }).from(botSettings).where(eq(botSettings.country, "ALL")),

      // Item count per type from the media library
      db.execute(
        sql`SELECT type, count(*)::int AS count FROM media_library GROUP BY type`
      ),
    ]);

    const countMap: Record<string, number> = {};
    for (const row of (typeCounts.rows as { type: string; count: number }[])) {
      countMap[row.type] = row.count;
    }

    const sections = ["movie", "drama", "clip", "live"].map(section => {
      const row = dbRows.find(r => r.section === section);
      return {
        section,
        lastRunAt:  row?.lastRunAt?.toISOString() ?? null,
        nextRunAt:  row?.nextRunAt?.toISOString() ?? null,
        enabled:    row?.enabled ?? true,
        totalAdded: row?.totalAdded ?? 0,
        itemCount:  countMap[section] ?? 0,
      };
    });

    const schedulerOk = sections.some(s => s.lastRunAt !== null);
    res.json({ sections, schedulerActive: schedulerOk });
  } catch (err) {
    logger.error({ err }, "GET /bots/sync-status failed");
    res.status(500).json({ error: "Failed to fetch sync status" });
  }
});

// ── GET /api/bots/index-progress ──────────────────────────────────────────────
router.get("/bots/index-progress", async (_req, res) => {
  const TARGET = 100_000;
  try {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

    const [totals, bySource, byType, recentRows] = await Promise.all([
      // total active
      db.select({ total: sql<number>`count(*)::int` }).from(mediaLibrary),
      // breakdown by source
      db.execute(sql`
        SELECT source, count(*)::int AS count
        FROM media_library
        GROUP BY source
        ORDER BY count DESC
      `),
      // breakdown by type
      db.execute(sql`
        SELECT type, count(*)::int AS count
        FROM media_library
        GROUP BY type
        ORDER BY count DESC
      `),
      // items added in last hour
      db.select({ count: sql<number>`count(*)::int` })
        .from(mediaLibrary)
        .where(gte(mediaLibrary.createdAt, oneHourAgo)),
    ]);

    const total       = totals[0]?.total ?? 0;
    const recentRate  = recentRows[0]?.count ?? 0;
    const pct         = Math.min(100, (total / TARGET) * 100);
    const remaining   = Math.max(0, TARGET - total);
    const projectedHours = recentRate > 0 ? Math.ceil(remaining / recentRate) : null;

    const sourceMap: Record<string, number> = {};
    for (const row of (bySource.rows as { source: string; count: number }[])) {
      sourceMap[row.source ?? "unknown"] = row.count;
    }

    const typeMap: Record<string, number> = {};
    for (const row of (byType.rows as { type: string; count: number }[])) {
      typeMap[row.type] = row.count;
    }

    res.json({
      total,
      target:         TARGET,
      percentage:     Math.round(pct * 10) / 10,
      remaining,
      recentHourRate: recentRate,
      projectedHours,
      bySource:       sourceMap,
      byType:         typeMap,
    });
  } catch (err) {
    logger.error({ err }, "GET /bots/index-progress failed");
    res.status(500).json({ error: "Failed to fetch progress" });
  }
});

// ── POST /api/bots/seed-content ───────────────────────────────────────────────
// Triggers the YouTube Data API content seeder — discovers and persists
// hundreds of drama/movie titles into media_library.
router.post("/bots/seed-content", async (req, res) => {
  if (!requireAdmin(req, res)) return;
  logger.info("admin: manual seed-content triggered");
  // Fire in background — seeder takes several minutes
  void seedContent({ force: true })
    .then(r => logger.info(r, "seed-content: completed"))
    .catch(err => logger.error({ err }, "seed-content: failed"));
  res.json({ ok: true, message: "Content seed started in background. Check index-progress for updates." });
});

// ── POST /api/bots/run-rss ─────────────────────────────────────────────────────
// Triggers the YouTube RSS channel fetcher — quota-free, fetches latest videos
// from Pakistani drama + Bollywood movie channels via RSS feeds.
router.post("/bots/run-rss", async (req, res) => {
  if (!requireAdmin(req, res)) return;
  logger.info("admin: manual run-rss triggered");
  void triggerBot("yt-rss")
    .then(ok => logger.info({ ok }, "run-rss: completed"))
    .catch(err => logger.error({ err }, "run-rss: failed"));
  res.json({ ok: true, message: "RSS fetch started in background (quota-free). Check index-progress for updates." });
});

export default router;
