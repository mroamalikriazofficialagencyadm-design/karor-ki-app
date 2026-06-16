/**
 * Content Robot API Routes — /content/*
 *
 * GET  /content/channels           — active auto-fetched IPTV channels
 * GET  /content/movies             — active public-domain movies
 * GET  /content/robot/status       — robot health, last run times, counts
 * POST /content/robot/refresh      — manual trigger (admin)
 *
 * All GET routes return only isActive=true content (verified by link validator).
 */
import { Router } from "express";
import { db } from "@workspace/db";
import { contentChannels, contentMovies, contentHealthLog } from "@workspace/db";
import { eq, desc, and, sql } from "drizzle-orm";
import { getRobotStatus, triggerManualRefresh } from "../lib/content-robot.js";
import { logger } from "../lib/logger.js";

const router = Router();

// ── GET /content/channels ─────────────────────────────────────────────────────
router.get("/content/channels", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : null;
  const country  = typeof req.query.country  === "string" ? req.query.country  : null;
  const limit    = Math.min(parseInt(String(req.query.limit ?? "50"), 10), 200);

  try {
    const conditions = [eq(contentChannels.isActive, true)];

    // Build query dynamically
    let query = db
      .select()
      .from(contentChannels)
      .where(
        and(
          eq(contentChannels.isActive, true),
          ...(category ? [eq(contentChannels.category, category)] : []),
          ...(country  ? [eq(contentChannels.country,  country)]  : []),
        ),
      )
      .orderBy(contentChannels.latencyMs) // fastest channels first
      .limit(limit);

    const channels = await query;

    // Group by category for discovery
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
    // Live counts from DB
    const [activeChannels] = await db
      .select({ count: sql<number>`count(*)` })
      .from(contentChannels)
      .where(eq(contentChannels.isActive, true));

    const [totalChannels] = await db
      .select({ count: sql<number>`count(*)` })
      .from(contentChannels);

    const [activeMovies] = await db
      .select({ count: sql<number>`count(*)` })
      .from(contentMovies)
      .where(eq(contentMovies.isActive, true));

    const [totalMovies] = await db
      .select({ count: sql<number>`count(*)` })
      .from(contentMovies);

    // Recent health events
    const recentEvents = await db
      .select()
      .from(contentHealthLog)
      .orderBy(desc(contentHealthLog.checkedAt))
      .limit(20);

    const robotStatus = getRobotStatus();

    res.json({
      robot: robotStatus,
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

export default router;
