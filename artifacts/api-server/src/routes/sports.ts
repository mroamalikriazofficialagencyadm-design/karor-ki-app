/**
 * Sports Routes — /api/sports/*
 *
 * GET  /api/sports/channels            — all channels (filter by ?sport= &live=true)
 * GET  /api/sports/channels/:id        — single channel detail + active feed
 * GET  /api/sports/schedule            — upcoming + live match schedule (?sport=)
 * GET  /api/sports/live                — live matches only (pinned)
 * GET  /api/sports/patrol/report       — link patrol log + health stats
 * POST /api/sports/patrol/force        — trigger immediate patrol cycle
 */

import { Router } from "express";
import {
  SPORTS_CHANNELS,
  getChannelById,
  getActiveFeedId,
  type SportCategory,
} from "../lib/sports-catalog.js";
import {
  getPatrolLog,
  getPatrolStats,
  forcePatrol,
} from "../lib/link-patrol.js";
import {
  getSchedule,
  getLiveMatches,
  getDiscoveryStats,
} from "../lib/sports-discovery.js";
import {
  getScannerStatus,
  getScannerLog,
} from "../lib/sports-scanner.js";

const router = Router();

// ── GET /api/sports/channels ─────────────────────────────────────────────────
router.get("/sports/channels", (req, res) => {
  let channels = [...SPORTS_CHANNELS];

  const sport   = req.query["sport"]   as string | undefined;
  const live    = req.query["live"];
  const country = req.query["country"] as string | undefined;

  if (sport) {
    channels = channels.filter((c) => c.sport === (sport as SportCategory));
  }
  if (live === "true") {
    channels = channels.filter((c) => c.isLive);
  }
  if (country) {
    channels = channels.filter((c) => c.country.toUpperCase() === country.toUpperCase());
  }

  const items = channels.map((ch) => ({
    id:              ch.id,
    name:            ch.name,
    sport:           ch.sport,
    country:         ch.country,
    flag:            ch.flag,
    description:     ch.description,
    isLive:          ch.isLive,
    viewers:         ch.viewers,
    tags:            ch.tags,
    legalNote:       ch.legalNote,
    healthStatus:    ch.healthStatus,
    activeFeedIndex: ch.activeFeedIndex,
    activeFeedId:    getActiveFeedId(ch),
    activeFeedLabel: ch.feeds[ch.activeFeedIndex]?.label ?? "Primary",
    swapCount:       ch.swapCount,
    lastChecked:     ch.lastChecked?.toISOString() ?? null,
    lastSwappedAt:   ch.lastSwappedAt?.toISOString() ?? null,
    feedCount:       ch.feeds.length,
    logoUrl:         ch.logoUrl,
  }));

  res.json({ items, total: items.length });
});

// ── GET /api/sports/channels/:id ─────────────────────────────────────────────
router.get("/sports/channels/:id", (req, res) => {
  const ch = getChannelById(req.params["id"] ?? "");
  if (!ch) {
    res.status(404).json({ error: "Channel not found" });
    return;
  }

  res.json({
    id:              ch.id,
    name:            ch.name,
    sport:           ch.sport,
    country:         ch.country,
    flag:            ch.flag,
    description:     ch.description,
    isLive:          ch.isLive,
    viewers:         ch.viewers,
    tags:            ch.tags,
    legalNote:       ch.legalNote,
    healthStatus:    ch.healthStatus,
    activeFeedId:    getActiveFeedId(ch),
    activeFeedLabel: ch.feeds[ch.activeFeedIndex]?.label ?? "Primary",
    activeFeedIndex: ch.activeFeedIndex,
    swapCount:       ch.swapCount,
    feeds:           ch.feeds.map((f, i) => ({
      ...f,
      isActive: i === ch.activeFeedIndex,
    })),
    lastChecked:   ch.lastChecked?.toISOString()   ?? null,
    lastSwappedAt: ch.lastSwappedAt?.toISOString() ?? null,
  });
});

// ── GET /api/sports/schedule ─────────────────────────────────────────────────
router.get("/sports/schedule", (req, res) => {
  const sport = req.query["sport"] as SportCategory | undefined;
  const matches = getSchedule(sport);
  res.json({ matches, total: matches.length, discovery: getDiscoveryStats() });
});

// ── GET /api/sports/live ─────────────────────────────────────────────────────
router.get("/sports/live", (_req, res) => {
  const live = getLiveMatches();
  res.json({ matches: live, total: live.length });
});

// ── GET /api/sports/patrol/report ────────────────────────────────────────────
router.get("/sports/patrol/report", (_req, res) => {
  res.json({
    stats:  getPatrolStats(),
    log:    getPatrolLog().slice(0, 50),
  });
});

// ── POST /api/sports/patrol/force ────────────────────────────────────────────
router.post("/sports/patrol/force", async (_req, res) => {
  await forcePatrol();
  res.json({ ok: true, stats: getPatrolStats() });
});

// ── GET /api/sports/scanner/status ───────────────────────────────────────────
router.get("/sports/scanner/status", (_req, res) => {
  res.json(getScannerStatus());
});

// ── GET /api/sports/scanner/log ──────────────────────────────────────────────
router.get("/sports/scanner/log", (req, res) => {
  const limit = Math.min(Number(req.query["limit"] ?? 100), 500);
  res.json({ events: getScannerLog().slice(0, limit), total: getScannerLog().length });
});

export default router;
