/**
 * Logo Proxy Route — /api/logo/proxy
 *
 * Fetches channel/brand logos server-side so mobile browsers never hit
 * Imgur's or Clearbit's hotlink-blocking Referer checks.
 *
 * GET /api/logo/proxy?url=https://i.imgur.com/...
 *
 * Features:
 *  - Domain allowlist (Imgur, iptv-org CDN, Clearbit, Wikimedia, etc.)
 *  - 24-hour in-memory LRU cache (avoids repeat upstream fetches)
 *  - 512 KB size cap
 *  - Serves correct Content-Type + browser-cacheable headers
 *  - Returns 404 JSON on failure (client falls back to initial letter)
 */
import { Router, type IRouter } from "express";
import { logger } from "../lib/logger.js";

const router: IRouter = Router();

// ── Allowlisted image domains ─────────────────────────────────────────────────

const ALLOWED_DOMAINS = new Set([
  "i.imgur.com",
  "imgur.com",
  "iptv-org.github.io",
  "raw.githubusercontent.com",
  "logo.clearbit.com",
  "unavatar.io",
  "icons.duckduckgo.com",
  "upload.wikimedia.org",
  "cdn.jsdelivr.net",
  "pbs.twimg.com",
  "graph.facebook.com",
  "s3.amazonaws.com",
  "storage.googleapis.com",
  "lh3.googleusercontent.com",
  "media.themoviedb.org",
  "image.tmdb.org",
  "artworks.thetvdb.com",
  "assets.fanart.tv",
  "cdn.simpleicons.org",
]);

// ── In-memory cache ───────────────────────────────────────────────────────────

interface CachedLogo {
  buffer:      Buffer;
  contentType: string;
  fetchedAt:   number;
}

const logoCache = new Map<string, CachedLogo>();
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 h
const MAX_SIZE  = 768 * 1024;           // 768 KB

function pruneCacheIfNeeded() {
  if (logoCache.size < 500) return;
  const cutoff = Date.now() - CACHE_TTL;
  for (const [k, v] of logoCache) {
    if (v.fetchedAt < cutoff) logoCache.delete(k);
  }
}

// ── Proxy handler ─────────────────────────────────────────────────────────────

router.get("/logo/proxy", async (req, res) => {
  const rawUrl = typeof req.query["url"] === "string" ? req.query["url"] : null;

  if (!rawUrl) {
    res.status(400).json({ error: "url param required" });
    return;
  }

  // Validate URL
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).json({ error: "invalid url" });
    return;
  }

  if (!ALLOWED_DOMAINS.has(parsed.hostname)) {
    res.status(403).json({ error: `domain not allowed: ${parsed.hostname}` });
    return;
  }

  // Check cache
  const cached = logoCache.get(rawUrl);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
    res.set("Content-Type", cached.contentType);
    res.set("Cache-Control", "public, max-age=86400, immutable");
    res.set("X-Logo-Cache", "HIT");
    res.send(cached.buffer);
    return;
  }

  // Fetch upstream
  try {
    const response = await fetch(rawUrl, {
      headers: {
        "User-Agent": "KarorBot/2.0 (logo-proxy; +https://karor.app)",
        "Accept":     "image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
        "Referer":    "https://karor.app/",
      },
      signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
      res.status(404).json({ error: `upstream returned ${response.status}` });
      return;
    }

    const contentType = response.headers.get("content-type") ?? "image/png";
    if (!contentType.startsWith("image/") && !contentType.startsWith("application/octet")) {
      res.status(422).json({ error: "not an image" });
      return;
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      res.status(404).json({ error: "empty image" });
      return;
    }
    if (arrayBuffer.byteLength > MAX_SIZE) {
      res.status(413).json({ error: "image too large" });
      return;
    }

    const buffer = Buffer.from(arrayBuffer);
    const finalType = contentType.split(";")[0]?.trim() ?? "image/png";

    logoCache.set(rawUrl, { buffer, contentType: finalType, fetchedAt: Date.now() });
    pruneCacheIfNeeded();

    res.set("Content-Type", finalType);
    res.set("Cache-Control", "public, max-age=86400, immutable");
    res.set("X-Logo-Cache", "MISS");
    res.send(buffer);

  } catch (err) {
    logger.warn({ err, url: rawUrl }, "logo/proxy fetch failed");
    res.status(502).json({ error: "upstream fetch failed" });
  }
});

// ── Logo cache stats (for self-healing dashboard) ─────────────────────────────

router.get("/logo/stats", (_req, res) => {
  const now  = Date.now();
  const live = [...logoCache.values()].filter((v) => now - v.fetchedAt < CACHE_TTL).length;
  res.json({
    cached:  live,
    total:   logoCache.size,
    maxSize: MAX_SIZE,
    ttlHours: 24,
  });
});

export default router;
