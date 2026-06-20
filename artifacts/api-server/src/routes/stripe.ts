/**
 * Stripe Auto-Renewal Subscription Routes
 *
 * POST /api/stripe/create-checkout       — Start Stripe Checkout (subscription mode)
 * GET  /api/stripe/my-subscription       — Current subscription + renewal status for a user
 * POST /api/stripe/cancel-auto-renewal   — Set cancel_at_period_end = true (keeps VIP until period end)
 * POST /api/stripe/resume-auto-renewal   — Re-enable auto-renewal before period ends
 * GET  /api/stripe/notifications         — Unread renewal notifications for a user
 * POST /api/stripe/notifications/read    — Mark notifications read
 * GET  /api/stripe/prices                — List plan metadata
 *
 * Webhook (registered in app.ts BEFORE express.json()):
 *   POST /api/stripe/webhook
 *   Events handled: checkout.session.completed, invoice.payment_succeeded,
 *                   invoice.upcoming, customer.subscription.deleted,
 *                   customer.subscription.updated
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { getUncachableStripeClient } from "../lib/stripeClient.js";
import { pool, db }                  from "@workspace/db";
import {
  userSubscriptions,
  adminTransactions,
  renewalNotifications,
} from "@workspace/db/schema";
import { eq, and }  from "drizzle-orm";
import { logger }   from "../lib/logger.js";
import { fireNotification } from "../lib/notify.js";

const router: IRouter = Router();

// ── Plan metadata ─────────────────────────────────────────────────────────────
const PLAN_META: Record<string, {
  name: string; priceUsd: number; durationDays: number;
  interval: "month" | "year"; intervalCount: number;
}> = {
  monthly:   { name: "Karor VIP Monthly",   priceUsd: 10,  durationDays: 30,  interval: "month", intervalCount: 1 },
  quarterly: { name: "Karor VIP Quarterly", priceUsd: 27,  durationDays: 92,  interval: "month", intervalCount: 3 },
  annual:    { name: "Karor VIP Annual",    priceUsd: 105, durationDays: 365, interval: "year",  intervalCount: 1 },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Ensure the singleton admin_wallet row exists */
async function ensureWallet(): Promise<void> {
  await pool.query(`
    INSERT INTO admin_wallet
      (id, total_earnings_usd, available_balance_usd, pending_withdrawal_usd, total_withdrawn_usd, updated_at)
    VALUES (1, 0, 0, 0, 0, NOW())
    ON CONFLICT (id) DO NOTHING
  `);
}

/** Credit the admin wallet and log the transaction */
async function creditWallet(opts: {
  userId: string; planId: string; priceUsd: number; reference: string; label: string;
}): Promise<void> {
  const { userId, planId, priceUsd, reference, label } = opts;
  const amount = priceUsd.toFixed(2);
  await ensureWallet();
  await db.transaction(async tx => {
    await pool.query(`
      UPDATE admin_wallet
      SET total_earnings_usd    = total_earnings_usd    + $1,
          available_balance_usd = available_balance_usd + $1,
          updated_at            = NOW()
      WHERE id = 1
    `, [amount]);
    await tx.insert(adminTransactions).values({
      type:        "subscription",
      amountUsd:   amount,
      description: `${label} — VIP ${planId} — user ${userId.slice(0, 8)}…`,
      reference,
      userId,
    });
  });
}

// ── POST /api/stripe/create-checkout ─────────────────────────────────────────
router.post("/stripe/create-checkout", async (req: Request, res: Response) => {
  const { planId, userId } = req.body as { planId?: string; userId?: string };

  if (!planId || !userId) {
    res.status(400).json({ error: "planId and userId are required" }); return;
  }
  const meta = PLAN_META[planId];
  if (!meta) { res.status(400).json({ error: `Unknown planId: ${planId}` }); return; }

  const domain = process.env["APP_DOMAIN"]
    ?? process.env["REPLIT_DOMAINS"]?.split(",")[0]
    ?? "localhost";
  const origin = `https://${domain}/vip`;

  try {
    const stripe = await getUncachableStripeClient();

    // Find or create a recurring Stripe price via lookup_key
    const lookupKey = `karor_vip_${planId}_recurring`;
    let priceId: string | undefined;

    try {
      const prices = await stripe.prices.list({ lookup_keys: [lookupKey], limit: 1 });
      priceId = prices.data[0]?.id;
    } catch { /* no prices yet */ }

    if (!priceId) {
      // Create product + recurring price (idempotent via lookup_key)
      const product = await stripe.products.create({
        name:        meta.name,
        description: `${meta.durationDays}-day VIP — unlimited HD, ad-free, VIP badge, auto-renews`,
        metadata:    { planId },
      });
      const price = await stripe.prices.create({
        product:        product.id,
        currency:       "usd",
        unit_amount:    meta.priceUsd * 100,
        lookup_key:     lookupKey,
        transfer_lookup_key: true,
        recurring: { interval: meta.interval, interval_count: meta.intervalCount },
      });
      priceId = price.id;
    }

    const session = await stripe.checkout.sessions.create({
      mode:                 "subscription",
      payment_method_types: ["card"],
      line_items:           [{ price: priceId, quantity: 1 }],
      success_url:          `${origin}?payment=success&plan=${planId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:           `${origin}?payment=cancelled`,
      // Allow promo codes (optional)
      allow_promotion_codes: true,
      // 24h before renewal: configure in Stripe Dashboard → Settings → Billing
      // (sends invoice.upcoming event which we handle in the webhook)
      subscription_data: {
        metadata: { userId, planId, durationDays: String(meta.durationDays), priceUsd: String(meta.priceUsd) },
      },
      metadata: { userId, planId, durationDays: String(meta.durationDays), priceUsd: String(meta.priceUsd) },
    });

    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    logger.error({ err }, "stripe/create-checkout failed");
    res.status(500).json({ error: "Could not create checkout session" });
  }
});

// ── GET /api/stripe/my-subscription ──────────────────────────────────────────
router.get("/stripe/my-subscription", async (req: Request, res: Response) => {
  const userId = req.query["userId"] as string | undefined;
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  const rows = await db.select().from(userSubscriptions).where(eq(userSubscriptions.userId, userId)).limit(1);
  const sub  = rows[0] ?? null;

  if (!sub) { res.json({ subscription: null }); return; }

  // Fetch live cancel_at_period_end from Stripe if we have a subscriptionId
  let liveInfo: { cancelAtPeriodEnd: boolean; currentPeriodEnd?: number } | null = null;
  if (sub.stripeSubscriptionId) {
    try {
      const stripe    = await getUncachableStripeClient();
      const stripeSub = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId);
      liveInfo = {
        cancelAtPeriodEnd: stripeSub.cancel_at_period_end,
        currentPeriodEnd:  (stripeSub as unknown as Record<string, unknown>)["current_period_end"] as number | undefined,
      };
    } catch { /* stripe unreachable — fall back to DB */ }
  }

  // Unread notification count
  const notifRows = await db.select().from(renewalNotifications)
    .where(and(eq(renewalNotifications.userId, userId), eq(renewalNotifications.read, false)));

  res.json({
    subscription: {
      planId:               sub.planId,
      status:               sub.status,
      autoRenewalEnabled:   sub.autoRenewalEnabled,
      cancelAtPeriodEnd:    liveInfo?.cancelAtPeriodEnd ?? sub.cancelAtPeriodEnd,
      startedAt:            sub.startedAt,
      expiresAt:            liveInfo?.currentPeriodEnd
                              ? new Date(liveInfo.currentPeriodEnd * 1000)
                              : sub.expiresAt,
      stripeSubscriptionId: sub.stripeSubscriptionId,
      unreadNotifications:  notifRows.length,
    },
  });
});

// ── POST /api/stripe/cancel-auto-renewal ─────────────────────────────────────
router.post("/stripe/cancel-auto-renewal", async (req: Request, res: Response) => {
  const { userId } = req.body as { userId?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  const rows = await db.select().from(userSubscriptions).where(eq(userSubscriptions.userId, userId)).limit(1);
  const sub  = rows[0];
  if (!sub?.stripeSubscriptionId) {
    res.status(404).json({ error: "No active Stripe subscription found" }); return;
  }

  try {
    const stripe = await getUncachableStripeClient();
    await stripe.subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: true });

    await db.update(userSubscriptions)
      .set({ cancelAtPeriodEnd: true, autoRenewalEnabled: false, updatedAt: new Date() })
      .where(eq(userSubscriptions.userId, userId));

    logger.info({ userId, subscriptionId: sub.stripeSubscriptionId }, "Auto-renewal cancelled");
    res.json({ success: true, message: "Auto-renewal cancelled. VIP access continues until your current period ends." });
  } catch (err) {
    logger.error({ err }, "cancel-auto-renewal failed");
    res.status(500).json({ error: "Could not cancel auto-renewal" });
  }
});

// ── POST /api/stripe/resume-auto-renewal ─────────────────────────────────────
router.post("/stripe/resume-auto-renewal", async (req: Request, res: Response) => {
  const { userId } = req.body as { userId?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  const rows = await db.select().from(userSubscriptions).where(eq(userSubscriptions.userId, userId)).limit(1);
  const sub  = rows[0];
  if (!sub?.stripeSubscriptionId) {
    res.status(404).json({ error: "No active Stripe subscription found" }); return;
  }

  try {
    const stripe = await getUncachableStripeClient();
    await stripe.subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: false });

    await db.update(userSubscriptions)
      .set({ cancelAtPeriodEnd: false, autoRenewalEnabled: true, updatedAt: new Date() })
      .where(eq(userSubscriptions.userId, userId));

    logger.info({ userId, subscriptionId: sub.stripeSubscriptionId }, "Auto-renewal resumed");
    res.json({ success: true, message: "Auto-renewal re-enabled. Your VIP will renew automatically." });
  } catch (err) {
    logger.error({ err }, "resume-auto-renewal failed");
    res.status(500).json({ error: "Could not resume auto-renewal" });
  }
});

// ── GET /api/stripe/notifications ─────────────────────────────────────────────
router.get("/stripe/notifications", async (req: Request, res: Response) => {
  const userId = req.query["userId"] as string | undefined;
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  const rows = await db.select().from(renewalNotifications)
    .where(eq(renewalNotifications.userId, userId))
    .orderBy(renewalNotifications.createdAt);

  res.json({ notifications: rows });
});

// ── POST /api/stripe/notifications/read ──────────────────────────────────────
router.post("/stripe/notifications/read", async (req: Request, res: Response) => {
  const { userId } = req.body as { userId?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  await db.update(renewalNotifications)
    .set({ read: true })
    .where(and(eq(renewalNotifications.userId, userId), eq(renewalNotifications.read, false)));

  res.json({ success: true });
});

// ── GET /api/stripe/prices ────────────────────────────────────────────────────
router.get("/stripe/prices", async (_req: Request, res: Response) => {
  const plans = Object.entries(PLAN_META).map(([id, meta]) => ({
    planId: id, name: meta.name, priceUsd: meta.priceUsd, durationDays: meta.durationDays,
  }));
  res.json({ plans });
});

// ── Internal: grant/renew subscription on payment + credit wallet ──────────────
export async function handlePaymentSuccess(opts: {
  userId: string; planId: string; durationDays: number; priceUsd: number;
  sessionId: string; stripeCustomerId?: string; stripeSubscriptionId?: string;
  label?: string;
}): Promise<void> {
  const { userId, planId, durationDays, priceUsd, sessionId, stripeCustomerId, stripeSubscriptionId, label } = opts;

  const now       = new Date();
  const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

  await db
    .insert(userSubscriptions)
    .values({
      userId, planId, status: "active",
      paymentReference:     sessionId,
      stripeCustomerId:     stripeCustomerId ?? null,
      stripeSubscriptionId: stripeSubscriptionId ?? null,
      cancelAtPeriodEnd:    false,
      autoRenewalEnabled:   true,
      startedAt:            now,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: userSubscriptions.userId,
      set: {
        planId,
        status:               "active",
        paymentReference:     sessionId,
        ...(stripeCustomerId     && { stripeCustomerId }),
        ...(stripeSubscriptionId && { stripeSubscriptionId }),
        cancelAtPeriodEnd:    false,
        autoRenewalEnabled:   true,
        startedAt:            now,
        expiresAt,
        updatedAt:            now,
      },
    });

  await creditWallet({ userId, planId, priceUsd, reference: sessionId, label: label ?? "Initial payment" });
  logger.info({ userId, planId, amount: priceUsd, sessionId }, "Subscription granted + wallet credited");
  void fireNotification(
    "payment",
    `💰 Payment Received — $${priceUsd.toFixed(2)}`,
    `${planId} plan purchased by user ${userId.slice(0, 12)}… • Session: ${sessionId.slice(0, 20)}…`,
    { userId, planId, priceUsd, sessionId },
  );
}

/** Extend subscription by one billing cycle on auto-renewal */
export async function handleRenewal(opts: {
  userId: string; planId: string; durationDays: number; priceUsd: number; invoiceId: string;
}): Promise<void> {
  const { userId, planId, durationDays, priceUsd, invoiceId } = opts;

  // Find current subscription and extend expiresAt from today
  const rows = await db.select().from(userSubscriptions).where(eq(userSubscriptions.userId, userId)).limit(1);
  const sub  = rows[0];

  const now       = new Date();
  // Extend from whichever is later — current expiry or now (handles early renewals)
  const base      = sub?.expiresAt && sub.expiresAt > now ? sub.expiresAt : now;
  const expiresAt = new Date(base.getTime() + durationDays * 24 * 60 * 60 * 1000);

  await db.update(userSubscriptions)
    .set({ status: "active", cancelAtPeriodEnd: false, autoRenewalEnabled: true, expiresAt, updatedAt: now })
    .where(eq(userSubscriptions.userId, userId));

  await creditWallet({ userId, planId, priceUsd, reference: invoiceId, label: "Auto-renewal" });
  logger.info({ userId, planId, amount: priceUsd, invoiceId, expiresAt }, "Auto-renewal processed + wallet credited");
}

/** Store a 24-hour pre-renewal notification */
export async function handleUpcomingRenewal(opts: {
  userId: string; subscriptionId: string; planId: string; priceUsd: number; renewalTimestamp: number;
}): Promise<void> {
  const { userId, subscriptionId, planId, priceUsd, renewalTimestamp } = opts;
  const renewalDate  = new Date(renewalTimestamp * 1000);
  const planName     = PLAN_META[planId]?.name ?? `VIP ${planId}`;

  await db.insert(renewalNotifications).values({
    userId,
    subscriptionId,
    type:        "upcoming_renewal",
    message:     `Your ${planName} subscription ($${priceUsd}/period) will auto-renew on ${renewalDate.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}. You can cancel auto-renewal in your Profile any time before then.`,
    renewalDate,
  });

  logger.info({ userId, planId, renewalDate }, "Upcoming renewal notification stored");
}

export default router;
