/**
 * Shopping API Routes — /shopping/*
 *
 * GET  /shopping/categories          — all categories with product counts
 * GET  /shopping/stores              — affiliate partner stores
 * GET  /shopping/products            — product catalog (filtered by category)
 * GET  /shopping/products/:id        — single product detail
 * POST /shopping/click/:id           — log click, return affiliate URL
 * GET  /shopping/stats               — click analytics
 *
 * AdMob/Policy safety: no user PII is collected; only product ID + timestamp.
 */
import { Router } from "express";
import {
  PRODUCTS, STORES, CATEGORIES,
  buildAffiliateUrl, logClick, getClickStats, AFFILIATE_IDS,
} from "../lib/affiliate-catalog.js";
import { logger } from "../lib/logger.js";

const router = Router();

// ── GET /shopping/categories ──────────────────────────────────────────────────
router.get("/shopping/categories", (_req, res) => {
  res.json({ categories: CATEGORIES });
});

// ── GET /shopping/stores ──────────────────────────────────────────────────────
router.get("/shopping/stores", (_req, res) => {
  res.json({
    stores:     STORES,
    disclosure: "This app uses affiliate links. We may earn a commission on qualifying purchases at no extra cost to you.",
  });
});

// ── GET /shopping/products ────────────────────────────────────────────────────
router.get("/shopping/products", (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : "all";
  const platform = typeof req.query.platform === "string" ? req.query.platform : null;
  const sort     = typeof req.query.sort     === "string" ? req.query.sort     : "default";
  const limit    = Math.min(parseInt(String(req.query.limit ?? "50"), 10), 100);

  let products = category === "all"
    ? [...PRODUCTS]
    : PRODUCTS.filter((p) => p.category === category);

  if (platform) {
    products = products.filter((p) => p.platform === platform);
  }

  // Sort options
  if (sort === "discount") {
    products.sort((a, b) => b.discount - a.discount);
  } else if (sort === "rating") {
    products.sort((a, b) => b.rating - a.rating);
  }

  // Inject affiliate URLs for the client (so it doesn't need to reconstruct them)
  const enriched = products.slice(0, limit).map((p) => ({
    ...p,
    affiliateUrl: buildAffiliateUrl(p.platform, p.searchQuery),
  }));

  res.json({
    products:   enriched,
    total:      enriched.length,
    category,
    disclosure: "Affiliate links: purchasing through these links earns us a commission at no extra cost to you.",
  });
});

// ── GET /shopping/products/:id ────────────────────────────────────────────────
router.get("/shopping/products/:id", (req, res) => {
  const product = PRODUCTS.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: "Product not found" });
    return;
  }

  res.json({
    product: {
      ...product,
      affiliateUrl: buildAffiliateUrl(product.platform, product.searchQuery),
    },
  });
});

// ── POST /shopping/click/:id ──────────────────────────────────────────────────
// Logs the click and returns the affiliate URL.
// Client then opens the URL in a new tab / in-app browser.
// No PII collected — only product ID, platform, category, and timestamp.
router.post("/shopping/click/:id", (req, res) => {
  const product = PRODUCTS.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: "Product not found" });
    return;
  }

  const affiliateUrl = buildAffiliateUrl(product.platform, product.searchQuery);
  logClick(product, affiliateUrl);

  logger.info(
    { productId: product.id, platform: product.platform, category: product.category },
    "Shopping: affiliate click",
  );

  res.json({
    ok:           true,
    affiliateUrl,
    platform:     product.platform,
    disclosure:   "Affiliate link — we earn a commission on qualifying purchases.",
  });
});

// ── GET /shopping/stats ───────────────────────────────────────────────────────
router.get("/shopping/stats", (_req, res) => {
  res.json({
    ...getClickStats(),
    affiliateConfig: {
      amazon:     AFFILIATE_IDS.amazon     ? "configured" : "using default (update AMAZON_AFFILIATE_TAG)",
      aliexpress: AFFILIATE_IDS.aliexpress ? "configured" : "not set (update ALIEXPRESS_AFFILIATE_KEY)",
      daraz:      AFFILIATE_IDS.daraz      ? "configured" : "not set (update DARAZ_AFFILIATE_APP_ID)",
      noon:       AFFILIATE_IDS.noon       ? "configured" : "not set (update NOON_AFFILIATE_SOURCE)",
    },
  });
});

export default router;
