/**
 * CDN Headers Middleware — Cloudflare/Edge Cache Integration
 *
 * Adds the correct HTTP caching headers to every GET/HEAD API response so that:
 *
 *   1. Browser HTTP cache: stores responses locally → zero re-fetches on reload
 *   2. Cloudflare Free Tier (or any CDN): caches at the edge node nearest the
 *      user → zero hits to our origin server for cache-warm requests
 *   3. stale-while-revalidate: user gets instant (stale) response while a
 *      background fetch silently refreshes the cache — zero perceived latency
 *   4. ETag / 304 Not Modified: if content hasn't changed, only a 26-byte
 *      304 response is sent instead of the full JSON payload
 *
 * Scale math:
 *   - 1,000,000 users load the trending feed
 *   - First user (cold): 1 origin fetch, CDN caches it
 *   - Users 2–1,000,000 (cache warm): 0 origin fetches — pure CDN edge serve
 *   - Result: origin server sees EXACTLY 1 request regardless of user count
 *
 * Also adds:
 *   - X-Cache-TTL — human-readable TTL for debugging
 *   - CDN-Cache-Control — Cloudflare-specific edge TTL (separate from browser)
 *   - Surrogate-Control — Varnish/Fastly compatible edge TTL
 *   - X-Powered-By — removed (security: hides stack)
 *   - X-Coalescer-InFlight — current in-flight dedup count (monitoring)
 */

import { createHash } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { inFlightCount } from "../lib/request-coalescer.js";

// ── Per-route TTL configuration ───────────────────────────────────────────────
// maxAge: browser + CDN fresh TTL (seconds)
// swr:    stale-while-revalidate window (seconds) — serve stale while refreshing
// cdn:    CDN edge TTL (can be longer — CDN has more bandwidth than origin)

interface RouteTTL {
  prefix: string;
  maxAge: number;
  swr:    number;
  cdn:    number;
}

const ROUTE_TTLS: RouteTTL[] = [
  // Live/sports data — short TTL (changes every minute)
  { prefix: "/api/sports/live",           maxAge: 30,   swr: 15,   cdn: 60   },
  { prefix: "/api/sports/schedule",       maxAge: 60,   swr: 30,   cdn: 120  },
  { prefix: "/api/sports/channels",       maxAge: 60,   swr: 30,   cdn: 120  },
  { prefix: "/api/sports/patrol",         maxAge: 10,   swr: 5,    cdn: 15   },
  // Video feeds — 5 min fresh, 1 min stale window
  { prefix: "/api/videos/trending",       maxAge: 300,  swr: 60,   cdn: 600  },
  { prefix: "/api/videos/feed",           maxAge: 300,  swr: 60,   cdn: 600  },
  { prefix: "/api/videos/search",         maxAge: 300,  swr: 60,   cdn: 600  },
  { prefix: "/api/videos",               maxAge: 1800, swr: 60,   cdn: 3600 },
  // UGC — moderate TTL
  { prefix: "/api/ugc",                  maxAge: 30,   swr: 10,   cdn: 30   },
  // Mostly static — long TTL
  { prefix: "/api/categories",            maxAge: 3600, swr: 300,  cdn: 7200 },
  { prefix: "/api/region",               maxAge: 3600, swr: 300,  cdn: 7200 },
  // Health endpoints — never cache readiness/liveness probes
  { prefix: "/api/health/live",          maxAge: 0,    swr: 0,    cdn: 0    },
  { prefix: "/api/health/ready",         maxAge: 0,    swr: 0,    cdn: 0    },
  { prefix: "/api/health/status",        maxAge: 10,   swr: 5,    cdn: 10   },
  { prefix: "/api/healthz",             maxAge: 10,   swr: 5,    cdn: 10   },
  // Shopping — static catalog, cache aggressively
  { prefix: "/api/shopping/categories", maxAge: 3600, swr: 600,  cdn: 7200 },
  { prefix: "/api/shopping/stores",     maxAge: 3600, swr: 600,  cdn: 7200 },
  { prefix: "/api/shopping/products",   maxAge: 300,  swr: 60,   cdn: 600  },
  { prefix: "/api/shopping/stats",      maxAge: 30,   swr: 10,   cdn: 30   },
  // Books — backed by external APIs with 15-min in-memory cache
  { prefix: "/api/books/categories",    maxAge: 3600, swr: 600,  cdn: 7200 },
  { prefix: "/api/books/featured",      maxAge: 900,  swr: 300,  cdn: 1800 },
  { prefix: "/api/books/search",        maxAge: 300,  swr: 60,   cdn: 600  },
  { prefix: "/api/books/read",          maxAge: 3600, swr: 600,  cdn: 7200 },
  // Content — IPTV channels and Archive.org movies
  { prefix: "/api/content/channels",    maxAge: 1800, swr: 300,  cdn: 3600 },
  { prefix: "/api/content/movies",      maxAge: 3600, swr: 600,  cdn: 7200 },
  // Support tickets — don't cache (user-specific data)
  { prefix: "/api/support",            maxAge: 0,    swr: 0,    cdn: 0    },
  // Trading — market data refreshes often, guides are static
  { prefix: "/api/trading/markets",    maxAge: 60,   swr: 30,   cdn: 60   },
  { prefix: "/api/trading/trending",   maxAge: 300,  swr: 60,   cdn: 300  },
  { prefix: "/api/trading/brokers",    maxAge: 3600, swr: 600,  cdn: 7200 },
  { prefix: "/api/trading/guides",     maxAge: 3600, swr: 600,  cdn: 7200 },
];

function getRouteTTL(path: string): RouteTTL {
  return (
    ROUTE_TTLS.find((r) => path.startsWith(r.prefix)) ?? {
      prefix: "*",
      maxAge: 60,
      swr:    30,
      cdn:    120,
    }
  );
}

function etag(body: string): string {
  return `"${createHash("sha1").update(body).digest("hex").slice(0, 16)}"`;
}

export function cdnHeaders() {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Remove fingerprinting header
    res.removeHeader("X-Powered-By");

    // Only cache-control GET/HEAD responses
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }

    // Intercept res.json to add cache headers + ETag before sending
    const originalJson = res.json.bind(res) as (body: unknown) => Response;

    res.json = (body: unknown): Response => {
      const { maxAge, swr, cdn } = getRouteTTL(req.path);
      const bodyStr              = JSON.stringify(body);
      const etagValue            = etag(bodyStr);
      const ifNoneMatch          = req.headers["if-none-match"];

      // Standard HTTP cache headers
      res.setHeader("Cache-Control", `public, max-age=${maxAge}, stale-while-revalidate=${swr}`);
      res.setHeader("ETag",          etagValue);
      res.setHeader("Vary",          "Accept-Encoding");

      // CDN-specific headers (Cloudflare, Fastly, Varnish)
      res.setHeader("CDN-Cache-Control",  `public, max-age=${cdn}`);
      res.setHeader("Surrogate-Control",  `max-age=${cdn}`);
      res.setHeader("Surrogate-Key",      req.path.split("/").slice(0, 3).join("_"));

      // Debug / monitoring
      res.setHeader("X-Cache-TTL",           `${maxAge}s fresh, ${swr}s swr, ${cdn}s cdn`);
      res.setHeader("X-Coalescer-InFlight",  String(inFlightCount()));

      // 304 Not Modified — tiny response, zero bandwidth
      if (ifNoneMatch === etagValue) {
        res.status(304).end();
        return res;
      }

      return originalJson(body);
    };

    next();
  };
}
