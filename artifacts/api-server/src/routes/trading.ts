/**
 * Trading & Investment Insights Routes
 *
 * GET /api/trading/markets   — Top 20 coins by market cap (CoinGecko, 60s cache)
 * GET /api/trading/trending  — Trending coins by search volume (5min cache)
 * GET /api/trading/brokers   — Licensed broker referral links (env-var affiliate codes)
 * GET /api/trading/guides    — In-app educational trading guides (static)
 *
 * Policy compliance:
 *   • No financial advice — all endpoints return informational data only.
 *   • No user financial data collected or stored.
 *   • Broker links are affiliate deep-links to external licensed platforms.
 *   • CoinGecko data is publicly available market information.
 */
import { Router, type IRouter } from "express";
import { fetchMarkets, fetchTrending, getBrokers, getGuides } from "../lib/trading.js";

const router: IRouter = Router();

// ── GET /api/trading/markets ───────────────────────────────────────────────────
// Top 20 coins by market cap with 24h price changes.
// Cached 60s — respects CoinGecko free tier rate limits.
router.get("/trading/markets", async (req, res) => {
  try {
    const coins = await fetchMarkets();
    res.json({ coins, count: coins.length, source: "CoinGecko", cached: true });
  } catch (err) {
    req.log.error({ err }, "trading/markets failed");
    res.status(502).json({ error: "Market data temporarily unavailable" });
  }
});

// ── GET /api/trading/trending ──────────────────────────────────────────────────
// Top trending coins by search volume on CoinGecko (last 24h).
router.get("/trading/trending", async (req, res) => {
  try {
    const coins = await fetchTrending();
    res.json({ coins, count: coins.length });
  } catch (err) {
    req.log.error({ err }, "trading/trending failed");
    res.status(502).json({ error: "Trending data temporarily unavailable" });
  }
});

// ── GET /api/trading/brokers ───────────────────────────────────────────────────
// Licensed broker referral data with affiliate URLs built from env vars.
// Static data — affiliate URLs change only if env vars change.
router.get("/trading/brokers", (_req, res) => {
  const brokers = getBrokers();
  res.json({ brokers, count: brokers.length });
});

// ── GET /api/trading/guides ────────────────────────────────────────────────────
// Educational trading guides (in-app HTML content).
// Returns all guides with their inline HTML content for in-app rendering.
router.get("/trading/guides", (_req, res) => {
  const guides = getGuides();
  // Strip full HTML content from list view — only send it for individual guides
  const list = guides.map(({ content: _, ...g }) => g);
  res.json({ guides: list, count: list.length });
});

// ── GET /api/trading/guides/:id ────────────────────────────────────────────────
// Returns full guide content (HTML) for in-app WebView rendering.
router.get("/trading/guides/:id", (req, res) => {
  const guides = getGuides();
  const guide  = guides.find(g => g.id === req.params["id"]);
  if (!guide) {
    res.status(404).json({ error: "Guide not found" });
    return;
  }
  // Serve as standalone HTML page for iframe embedding
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-Frame-Options", "SAMEORIGIN"); // allow embedding within app
  res.send(guide.content);
});

export default router;
