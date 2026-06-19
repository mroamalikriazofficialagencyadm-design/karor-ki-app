/**
 * Stripe payment routes
 *
 * POST /api/stripe/create-checkout   — create a Stripe Checkout session for a VIP plan
 * GET  /api/stripe/prices            — list available Stripe prices (synced from Stripe)
 * POST /api/stripe/webhook           — NOTE: registered in app.ts BEFORE express.json()
 *
 * After a successful payment, the webhook fires checkout.session.completed which:
 *   1. Grants the user's VIP subscription in the DB
 *   2. Credits the admin wallet
 *   3. Logs the transaction
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { getUncachableStripeClient } from "../lib/stripeClient.js";
import { pool, db }           from "@workspace/db";
import { adminWallet, adminTransactions, userSubscriptions } from "@workspace/db/schema";
import { eq, sql }            from "drizzle-orm";
import { logger }             from "../lib/logger.js";

const router: IRouter = Router();

// Plan metadata — maps our planId to Stripe price lookup_key / amount
const PLAN_META: Record<string, { name: string; priceUsd: number; durationDays: number }> = {
  monthly:   { name: "Karor VIP Monthly",   priceUsd: 10,  durationDays: 30  },
  quarterly: { name: "Karor VIP Quarterly", priceUsd: 27,  durationDays: 92  },
  annual:    { name: "Karor VIP Annual",    priceUsd: 105, durationDays: 365 },
};

// ── POST /api/stripe/create-checkout ─────────────────────────────────────────
router.post("/stripe/create-checkout", async (req: Request, res: Response) => {
  const { planId, userId, successUrl, cancelUrl } = req.body as {
    planId?:     string;
    userId?:     string;
    successUrl?: string;
    cancelUrl?:  string;
  };

  if (!planId || !userId) {
    res.status(400).json({ error: "planId and userId are required" });
    return;
  }

  const meta = PLAN_META[planId];
  if (!meta) {
    res.status(400).json({ error: `Unknown planId: ${planId}` });
    return;
  }

  const origin = successUrl ?? `https://${process.env["REPLIT_DOMAINS"]?.split(",")[0] ?? "localhost"}/vip`;

  try {
    const stripe  = await getUncachableStripeClient();

    // Try to look up an existing Stripe price via lookup_key, otherwise use price_data
    const lookupKey = `karor_vip_${planId}`;
    let priceId: string | undefined;

    try {
      const prices = await stripe.prices.list({ lookup_keys: [lookupKey], limit: 1 });
      priceId = prices.data[0]?.id;
    } catch { /* first time, no prices yet */ }

    const lineItem = priceId
      ? { price: priceId, quantity: 1 }
      : {
          price_data: {
            currency:    "usd",
            unit_amount: meta.priceUsd * 100,
            product_data: {
              name:        meta.name,
              description: `${meta.durationDays}-day VIP access — unlimited HD, ad-free, VIP badge`,
            },
          },
          quantity: 1,
        };

    const session = await stripe.checkout.sessions.create({
      mode:                 "payment",
      payment_method_types: ["card"],
      line_items:           [lineItem],
      success_url:          `${origin}?payment=success&plan=${planId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:           `${origin}?payment=cancelled`,
      metadata: {
        userId,
        planId,
        durationDays: String(meta.durationDays),
        priceUsd:     String(meta.priceUsd),
      },
      customer_email: undefined, // collected by Stripe Checkout
    });

    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    logger.error({ err }, "stripe/create-checkout failed");
    res.status(500).json({ error: "Could not create checkout session" });
  }
});

// ── GET /api/stripe/prices ────────────────────────────────────────────────────
router.get("/stripe/prices", async (_req: Request, res: Response) => {
  // Return our plan metadata — prices are created on-demand during checkout
  const plans = Object.entries(PLAN_META).map(([id, meta]) => ({
    planId:      id,
    name:        meta.name,
    priceUsd:    meta.priceUsd,
    durationDays: meta.durationDays,
  }));
  res.json({ plans });
});

// ── Internal: grant subscription + credit wallet after confirmed payment ──────
export async function handlePaymentSuccess(opts: {
  userId:      string;
  planId:      string;
  durationDays: number;
  priceUsd:    number;
  sessionId:   string;
}): Promise<void> {
  const { userId, planId, durationDays, priceUsd, sessionId } = opts;

  const now       = new Date();
  const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000);

  // 1. Grant / renew subscription
  await db
    .insert(userSubscriptions)
    .values({ userId, planId, status: "active", paymentReference: sessionId, startedAt: now, expiresAt })
    .onConflictDoUpdate({
      target: userSubscriptions.userId,
      set: {
        planId,
        status:           "active",
        paymentReference: sessionId,
        startedAt:        now,
        expiresAt,
        updatedAt:        now,
      },
    });

  // 2. Credit admin wallet
  const amount = priceUsd.toFixed(2);
  await db.transaction(async tx => {
    // Ensure wallet row exists (singleton id=1)
    await pool.query(`
      INSERT INTO admin_wallet (id, total_earnings_usd, available_balance_usd, pending_withdrawal_usd, total_withdrawn_usd, updated_at)
      VALUES (1, 0, 0, 0, 0, NOW())
      ON CONFLICT (id) DO NOTHING
    `);

    // Add to earnings + available balance
    await pool.query(`
      UPDATE admin_wallet
      SET total_earnings_usd    = total_earnings_usd    + $1,
          available_balance_usd = available_balance_usd + $1,
          updated_at            = NOW()
      WHERE id = 1
    `, [amount]);

    // Log the transaction
    await tx.insert(adminTransactions).values({
      type:        "subscription",
      amountUsd:   amount,
      description: `VIP ${planId} purchase by user ${userId.slice(0, 8)}…`,
      reference:   sessionId,
      userId,
    });
  });

  logger.info({ userId, planId, amount, sessionId }, "Payment success — subscription granted + wallet credited");
}

export default router;
