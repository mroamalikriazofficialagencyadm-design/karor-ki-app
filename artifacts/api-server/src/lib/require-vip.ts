/**
 * requireVIP — Freemium gate middleware.
 *
 * Blocks any route it is applied to unless the requesting user has an
 * active paid subscription in the `user_subscriptions` table.
 *
 * TIER MAP:
 *   FREE  — YouTube videos, categories, catalog browse, movies, sports,
 *            books, shopping, region/geo, auth, profile, health checks.
 *   PAID  — Trading/markets, Malik E2EE Chat, UGC uploads, Live streaming.
 *
 * HOW IT WORKS:
 *   1. Extracts userId from the request (query param → body → senderId/creatorId).
 *   2. Looks up `user_subscriptions` — result is cached 60 s per userId so a
 *      single user hitting paid routes rapidly only costs one DB round-trip/min.
 *   3. Active VIP → next().
 *   4. No userId, expired sub, or no sub → HTTP 402 with a JSON upgrade prompt
 *      the frontend can display as a modal/banner.
 *
 * COST GUARANTEE:
 *   Free users are rejected before any business logic runs, so they cannot
 *   trigger CoinGecko calls, E2EE DB writes, AI moderation, or live-session
 *   in-memory state. Server cost from free users on gated routes = zero.
 */
import { type Request, type Response, type NextFunction } from "express";
import { db } from "@workspace/db";
import { userSubscriptions } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

// ── 60-second per-user VIP status cache ───────────────────────────────────────
interface CacheEntry { isVip: boolean; cachedAt: number }
const vipCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60_000;

// Evict stale entries every 5 minutes so the map doesn't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of vipCache) {
    if (now - entry.cachedAt > CACHE_TTL_MS * 5) vipCache.delete(key);
  }
}, 5 * 60_000).unref();

async function isActiveVip(userId: string): Promise<boolean> {
  const cached = vipCache.get(userId);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached.isVip;
  }

  try {
    const [sub] = await db
      .select({ status: userSubscriptions.status, expiresAt: userSubscriptions.expiresAt })
      .from(userSubscriptions)
      .where(eq(userSubscriptions.userId, userId))
      .limit(1);

    const isVip =
      sub !== undefined &&
      sub.status === "active" &&
      new Date(sub.expiresAt) > new Date();

    vipCache.set(userId, { isVip, cachedAt: Date.now() });
    return isVip;
  } catch {
    // On DB error fail closed — don't grant access we can't verify.
    vipCache.set(userId, { isVip: false, cachedAt: Date.now() });
    return false;
  }
}

/** Pull userId from wherever the route stores it. */
function extractUserId(req: Request): string | null {
  // GET requests — query param
  if (typeof req.query["userId"] === "string" && req.query["userId"]) {
    return req.query["userId"];
  }
  // POST / PUT — request body (various field names used across routes)
  const body = req.body as Record<string, unknown> | undefined;
  if (body) {
    for (const field of ["userId", "senderId", "creatorId"]) {
      const val = body[field];
      if (typeof val === "string" && val && val !== "anonymous" && val !== "viewer") {
        return val;
      }
    }
  }
  return null;
}

/** Standard 402 response shape — frontend should show upgrade prompt. */
function denyAccess(res: Response, reason: "no_user" | "no_subscription"): void {
  const messages: Record<typeof reason, string> = {
    no_user:
      "Sign in to access Premium features. Create a free account and choose a plan to continue.",
    no_subscription:
      "This feature requires an active Premium subscription. Upgrade your plan to unlock it.",
  };
  res.status(402).json({
    error:      "premium_required",
    reason,
    message:    messages[reason],
    upgradeUrl: "/vip",
  });
}

/**
 * Express middleware — apply to any route that should be Premium-only.
 *
 * Usage:
 *   import { requireVIP } from "../lib/require-vip.js";
 *   router.get("/trading/markets", requireVIP, async (req, res) => { ... });
 *   // OR gate the entire router:
 *   router.use(requireVIP);
 */
export function requireVIP(req: Request, res: Response, next: NextFunction): void {
  const userId = extractUserId(req);

  if (!userId) {
    denyAccess(res, "no_user");
    return;
  }

  isActiveVip(userId)
    .then((vip) => {
      if (vip) {
        next();
      } else {
        denyAccess(res, "no_subscription");
      }
    })
    .catch(() => denyAccess(res, "no_subscription"));
}

/** Invalidate a user's cached VIP status immediately.
 *  Call this after granting or cancelling a subscription. */
export function invalidateVipCache(userId: string): void {
  vipCache.delete(userId);
}
