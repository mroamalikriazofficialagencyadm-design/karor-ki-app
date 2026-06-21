/**
 * Subscription Routes
 *
 * GET  /api/subscriptions/plans          — list all VIP plans (public)
 * GET  /api/subscriptions/status         — get user subscription status (userId query param)
 * POST /api/subscriptions/grant          — grant VIP access (admin/payment-provider webhook)
 * POST /api/subscriptions/cancel         — cancel active subscription
 *
 * Payment processing is handled externally (Binance Pay / Lemon Squeezy / Google Play IAB).
 * This API only reads/writes the resulting subscription records.
 * The /grant endpoint will be called by the payment provider webhook after a
 * successful payment to activate a user's VIP status.
 *
 * Google Play / AdMob policy compliance:
 *   • No payment data stored or processed here.
 *   • Subscription state only: active | cancelled | expired.
 *   • Plans are clearly priced with no hidden fees.
 *   • Auto-renewal disclosure is served with every plan listing.
 */
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import { userSubscriptions, SUBSCRIPTION_PLANS, siteSettings } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { invalidateVipCache } from "../lib/require-vip.js";

const router: IRouter = Router();

// ── GET /api/subscriptions/plans ──────────────────────────────────────────────
router.get("/subscriptions/plans", async (_req, res) => {
  let binancePayId = "";
  try {
    const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, "binance_pay_id")).limit(1);
    binancePayId = row?.value ?? "";
  } catch { /* ok — table may be empty */ }

  res.json({
    plans:        SUBSCRIPTION_PLANS,
    currency:     "USD",
    binancePayId,
    disclosure:   "Subscriptions automatically renew at the end of each period. Cancel any time in your account settings or app store subscription management. No refund for partial periods.",
  });
});

// ── GET /api/subscriptions/status?userId=xxx ──────────────────────────────────
router.get("/subscriptions/status", async (req, res) => {
  const userId = String(req.query["userId"] ?? "").trim();
  if (!userId) {
    res.json({ isVIP: false, status: "free", expiresAt: null });
    return;
  }

  try {
    const [sub] = await db
      .select()
      .from(userSubscriptions)
      .where(eq(userSubscriptions.userId, userId))
      .limit(1);

    if (!sub) {
      res.json({ isVIP: false, status: "free", expiresAt: null });
      return;
    }

    // Mark expired subscriptions
    const now     = new Date();
    const isAlive = sub.status === "active" && new Date(sub.expiresAt) > now;

    res.json({
      isVIP:      isAlive,
      status:     isAlive ? "active" : sub.status,
      planId:     sub.planId,
      expiresAt:  sub.expiresAt,
    });
  } catch (err) {
    req.log.error({ err }, "subscriptions/status failed");
    res.status(500).json({ error: "Could not fetch subscription status" });
  }
});

// ── POST /api/subscriptions/grant ─────────────────────────────────────────────
// Called by the payment provider webhook (Binance Pay / Lemon Squeezy / Google Play IAB) after
// a successful payment. Protected by a shared secret (WEBHOOK_SECRET env var).
router.post("/subscriptions/grant", async (req, res) => {
  const webhookSecret = process.env["WEBHOOK_SECRET"];
  const authHeader    = req.headers["x-webhook-secret"];

  if (webhookSecret && authHeader !== webhookSecret) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const { userId, planId, paymentReference } = req.body as {
    userId?:           string;
    planId?:           string;
    paymentReference?: string;
  };

  if (!userId || !planId) {
    res.status(400).json({ error: "userId and planId are required" });
    return;
  }

  const plan = SUBSCRIPTION_PLANS.find(p => p.id === planId);
  if (!plan) {
    res.status(400).json({ error: `Unknown planId: ${planId}` });
    return;
  }

  const now       = new Date();
  const expiresAt = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

  try {
    await db
      .insert(userSubscriptions)
      .values({
        userId,
        planId,
        status:           "active",
        paymentReference: paymentReference ?? null,
        startedAt:        now,
        expiresAt,
      })
      .onConflictDoUpdate({
        target:  userSubscriptions.userId,
        set: {
          planId,
          status:           "active",
          paymentReference: paymentReference ?? null,
          startedAt:        now,
          expiresAt,
          updatedAt:        now,
        },
      });

    // Bust the VIP cache so the user gets access immediately (no 60s wait)
    invalidateVipCache(userId);
    res.json({ success: true, userId, planId, expiresAt });
  } catch (err) {
    req.log.error({ err }, "subscriptions/grant failed");
    res.status(500).json({ error: "Could not activate subscription" });
  }
});

// ── POST /api/subscriptions/cancel ────────────────────────────────────────────
router.post("/subscriptions/cancel", async (req, res) => {
  const { userId } = req.body as { userId?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  try {
    await db
      .update(userSubscriptions)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(userSubscriptions.userId, userId));

    // Bust the VIP cache so access is revoked immediately (no 60s wait)
    invalidateVipCache(userId);
    res.json({ success: true });
  } catch (err) {
    req.log.error({ err }, "subscriptions/cancel failed");
    res.status(500).json({ error: "Could not cancel subscription" });
  }
});

export default router;
