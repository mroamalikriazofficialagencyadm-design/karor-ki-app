/**
 * Content Robot API Routes — /content/*
 *
 * GET  /content/channels           — active auto-fetched IPTV channels
 * GET  /content/channels/countries — distinct countries that have active channels
 * GET  /content/movies             — active public-domain movies
 * GET  /content/robot/status       — robot health, last run times, counts
 * POST /content/robot/refresh      — manual trigger (admin)
 *
 * All GET routes return only isActive=true content (verified by link validator).
 */
import { Router } from "express";
import { db } from "@workspace/db";
import { contentChannels, contentMovies, contentHealthLog } from "@workspace/db";
import { eq, desc, and, sql, ilike, isNotNull, ne } from "drizzle-orm";
import { getRobotStatus, triggerManualRefresh } from "../lib/content-robot.js";
import { getValidationLog } from "../lib/link-validator.js";
import { logger } from "../lib/logger.js";

const router = Router();

// ── GET /content/channels ─────────────────────────────────────────────────────
router.get("/content/channels", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : null;
  const country  = typeof req.query.country  === "string" ? req.query.country  : null;
  const q        = typeof req.query.q        === "string" ? req.query.q.trim() : null;
  const limit    = Math.min(parseInt(String(req.query.limit ?? "50"), 10), 500);

  try {
    const channels = await db
      .select()
      .from(contentChannels)
      .where(
        and(
          eq(contentChannels.isActive, true),
          ...(category ? [eq(contentChannels.category,         category)]         : []),
          ...(country  ? [eq(contentChannels.country,          country)]           : []),
          ...(q        ? [ilike(contentChannels.name, `%${q}%`)]                   : []),
        ),
      )
      .orderBy(
        sql`last_healthy DESC NULLS LAST`,
        sql`latency_ms ASC NULLS LAST`,
      )
      .limit(limit);

    const categories = [...new Set(channels.map((c) => c.category))];

    res.json({
      channels,
      total:      channels.length,
      categories,
      source:     "iptv-org (free-to-air public broadcasters)",
      policy:     "AdMob compliant · No adult/pirated/copyright content",
    });
  } catch (err) {
    logger.error({ err }, "content/channels failed");
    res.status(500).json({ error: "Failed to fetch channels" });
  }
});

// ── GET /content/channels/countries ──────────────────────────────────────────
// Returns every country that has ≥1 active channel, sorted by channel count desc.
router.get("/content/channels/countries", async (_req, res) => {
  try {
    const rows = await db
      .select({
        country: contentChannels.country,
        count:   sql<number>`count(*)`,
      })
      .from(contentChannels)
      .where(
        and(
          eq(contentChannels.isActive, true),
          isNotNull(contentChannels.country),
          ne(contentChannels.country, ""),
        ),
      )
      .groupBy(contentChannels.country)
      .orderBy(sql`count(*) desc`);

    res.json({
      countries: rows.map((r) => ({
        code:  r.country!,
        count: Number(r.count),
      })),
    });
  } catch (err) {
    logger.error({ err }, "content/channels/countries failed");
    res.status(500).json({ error: "Failed to fetch countries" });
  }
});

// ── GET /content/movies ───────────────────────────────────────────────────────
router.get("/content/movies", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : null;
  const limit    = Math.min(parseInt(String(req.query.limit ?? "24"), 10), 100);

  try {
    const movies = await db
      .select()
      .from(contentMovies)
      .where(
        and(
          eq(contentMovies.isActive, true),
          ...(category ? [eq(contentMovies.category, category)] : []),
        ),
      )
      .orderBy(desc(contentMovies.year))
      .limit(limit);

    res.json({
      movies,
      total:   movies.length,
      source:  "Internet Archive (public domain)",
      policy:  "100% copyright-free · Creative Commons / Pre-1928 public domain",
    });
  } catch (err) {
    logger.error({ err }, "content/movies failed");
    res.status(500).json({ error: "Failed to fetch movies" });
  }
});

// ── GET /content/robot/status ─────────────────────────────────────────────────
router.get("/content/robot/status", async (_req, res) => {
  try {
    const [
      [activeChannels],
      [totalChannels],
      [activeMovies],
      [totalMovies],
      recentEvents,
      [lastHealthRow],
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)` }).from(contentChannels).where(eq(contentChannels.isActive, true)),
      db.select({ count: sql<number>`count(*)` }).from(contentChannels),
      db.select({ count: sql<number>`count(*)` }).from(contentMovies).where(eq(contentMovies.isActive, true)),
      db.select({ count: sql<number>`count(*)` }).from(contentMovies),
      db.select().from(contentHealthLog).orderBy(desc(contentHealthLog.checkedAt)).limit(20),
      // Read last validation timestamp from DB so it survives server restarts
      db.select({ checkedAt: contentHealthLog.checkedAt }).from(contentHealthLog).orderBy(desc(contentHealthLog.checkedAt)).limit(1),
    ]);

    const robotStatus = getRobotStatus();

    // If in-memory timestamp is null (server just restarted), fall back to DB record
    const validatorLastRunAt = robotStatus.validator.lastRunAt
      ?? (lastHealthRow?.checkedAt?.toISOString() ?? null);

    res.json({
      robot: {
        ...robotStatus,
        validator: {
          ...robotStatus.validator,
          lastRunAt: validatorLastRunAt,
        },
      },
      stats: {
        channels: {
          active: Number(activeChannels?.count ?? 0),
          total:  Number(totalChannels?.count  ?? 0),
        },
        movies: {
          active: Number(activeMovies?.count ?? 0),
          total:  Number(totalMovies?.count  ?? 0),
        },
      },
      recentHealthEvents: recentEvents,
    });
  } catch (err) {
    logger.error({ err }, "content/robot/status failed");
    res.status(500).json({ error: "Failed to fetch robot status" });
  }
});

// ── POST /content/robot/refresh ───────────────────────────────────────────────
router.post("/content/robot/refresh", async (req, res) => {
  const type = (req.body?.type as string) ?? "all";
  const validTypes = ["channels", "movies", "validate", "all"];

  if (!validTypes.includes(type)) {
    res.status(400).json({ error: `type must be one of: ${validTypes.join(", ")}` });
    return;
  }

  logger.info({ type }, "ContentRobot: manual refresh triggered via API");

  // Run async — don't block the HTTP response
  void triggerManualRefresh(type as Parameters<typeof triggerManualRefresh>[0]);

  res.json({
    ok:      true,
    message: `${type} refresh triggered — running in background`,
    type,
  });
});

// ── GET /content/validation-log ───────────────────────────────────────────────
// Real-time ring buffer of last 200 validation events (disabled, recovered, pruned)
router.get("/content/validation-log", (_req, res) => {
  const log   = getValidationLog();
  const stats = getRobotStatus().validator;
  res.json({
    events:      log,
    totalEvents: log.length,
    config:      stats.config,
    lastRunAt:   stats.lastRunAt,
    lastStats:   stats.lastStats,
  });
});

export default router;
