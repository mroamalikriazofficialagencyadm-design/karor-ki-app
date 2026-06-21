/**
 * Binance Pay — payment routes.
 *
 * POST /api/payments/binance/create    — create a Binance Pay checkout order
 * POST /api/payments/binance/webhook   — receive Binance Pay payment notifications
 * GET  /api/payments/binance/config    — public config (enabled flag, currency)
 *
 * Required secrets (set in Replit → Secrets):
 *   BINANCE_PAY_API_KEY    — Merchant API Key / Certificate SN
 *   BINANCE_PAY_SECRET_KEY — Merchant Secret Key
 */
import { Router, type Request, type Response, type IRouter } from "express";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger.js";
import {
  createBinancePayOrder,
  verifyBinanceWebhook,
  binancePayEnabled,
} from "../lib/binance-pay.js";

const router: IRouter = Router();

// ── POST /api/payments/binance/create ─────────────────────────────────────────
// Body: { planId, userId?, email? }
// Returns: { checkoutUrl, universalUrl, prepayId, merchantTradeNo, expireTime }
router.post("/payments/binance/create", async (req: Request, res: Response) => {
  if (!binancePayEnabled()) {
    res.status(503).json({
      error: "Binance Pay not configured. Add BINANCE_PAY_API_KEY and BINANCE_PAY_SECRET_KEY as secrets.",
    });
    return;
  }

  const { planId, userId, email } = req.body as {
    planId?: string;
    userId?: string;
    email?:  string;
  };

  if (!planId) {
    res.status(400).json({ error: "planId is required" });
    return;
  }

  // Map planId → price
  const PLAN_PRICES: Record<string, { amount: string; name: string; days: number }> = {
    monthly:   { amount: "10.00",  name: "Karor VIP Monthly",   days: 30  },
    quarterly: { amount: "27.00",  name: "Karor VIP Quarterly",  days: 90  },
    annual:    { amount: "105.00", name: "Karor VIP Annual",     days: 365 },
  };

  const plan = PLAN_PRICES[planId];
  if (!plan) {
    res.status(400).json({ error: `Unknown planId: ${planId}` });
    return;
  }

  // Build unique merchant trade number (max 32 chars, alphanumeric)
  const ts    = Date.now().toString(36).toUpperCase();
  const uid   = (userId ?? "GUEST").replace(/[^A-Z0-9]/gi, "").slice(0, 8).toUpperCase();
  const pid   = planId.slice(0, 3).toUpperCase();
  const merchantTradeNo = `KAROR${pid}${uid}${ts}`.slice(0, 32);

  const appDomain  = process.env["APP_DOMAIN"] ?? process.env["REPLIT_DOMAINS"]?.split(",")[0] ?? "";
  const returnUrl  = appDomain ? `https://${appDomain}/vip?paid=1` : undefined;
  const cancelUrl  = appDomain ? `https://${appDomain}/vip` : undefined;

  try {
    const order = await createBinancePayOrder({
      merchantTradeNo,
      totalFee:    plan.amount,
      currency:    "USDT",
      goodsName:   plan.name,
      goodsDetail: `${plan.name} — ${plan.days} days of VIP access on Karor Ki App`,
      buyerEmail:  email,
      returnUrl,
      cancelUrl,
    });

    // Persist pending order so webhook can activate VIP
    try {
      await pool.query(
        `INSERT INTO subscription_orders
           (merchant_trade_no, prepay_id, plan_id, user_id, email, amount_usdt, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending', NOW())
         ON CONFLICT (merchant_trade_no) DO NOTHING`,
        [merchantTradeNo, order.prepayId, planId, userId ?? null, email ?? null, plan.amount],
      );
    } catch (dbErr) {
      // Table may not exist yet — log but don't fail the checkout
      logger.warn({ dbErr }, "Could not persist Binance Pay order (table may be missing)");
    }

    res.json(order);
  } catch (err) {
    logger.error({ err }, "POST /payments/binance/create failed");
    const msg = err instanceof Error ? err.message : "Failed to create payment order";
    res.status(502).json({ error: msg });
  }
});

// ── POST /api/payments/binance/webhook ────────────────────────────────────────
// Binance Pay calls this URL when a payment succeeds or is refunded.
// Docs: https://developers.binance.com/docs/binance-pay/api-order-notify
router.post("/payments/binance/webhook", async (req: Request, res: Response) => {
  const timestamp = String(req.headers["binancepay-timestamp"] ?? "");
  const nonce     = String(req.headers["binancepay-nonce"]     ?? "");
  const signature = String(req.headers["binancepay-signature"] ?? "");
  const rawBody   = JSON.stringify(req.body);

  if (timestamp && nonce && signature) {
    const valid = verifyBinanceWebhook(timestamp, nonce, rawBody, signature);
    if (!valid) {
      logger.warn("Binance Pay webhook: invalid signature — rejected");
      res.status(401).json({ returnCode: "FAIL", returnMessage: "Invalid signature" });
      return;
    }
  }

  const payload = req.body as Record<string, unknown>;
  const bizType = String(payload["bizType"]   ?? "");
  const bizStatus = String(payload["bizStatus"] ?? "");
  const bizData = payload["bizData"] as Record<string, unknown> | undefined;

  logger.info({ bizType, bizStatus }, "Binance Pay webhook received");

  if (bizType === "PAY" && bizStatus === "PAY_SUCCESS" && bizData) {
    const merchantTradeNo = String(bizData["merchantTradeNo"] ?? "");

    try {
      // Look up the pending order
      const { rows } = await pool.query(
        `SELECT user_id, email, plan_id FROM subscription_orders WHERE merchant_trade_no = $1`,
        [merchantTradeNo],
      );

      if (rows.length > 0) {
        const order = rows[0] as { user_id: string | null; email: string | null; plan_id: string };

        const PLAN_DAYS: Record<string, number> = {
          monthly: 30, quarterly: 90, annual: 365,
        };
        const days = PLAN_DAYS[order.plan_id] ?? 30;

        // Activate VIP on matching user
        if (order.user_id) {
          await pool.query(
            `UPDATE users
             SET is_vip = true, vip_expires = NOW() + INTERVAL '${days} days', updated_at = NOW()
             WHERE id = $1`,
            [order.user_id],
          );
        } else if (order.email) {
          await pool.query(
            `UPDATE users
             SET is_vip = true, vip_expires = NOW() + INTERVAL '${days} days', updated_at = NOW()
             WHERE LOWER(email) = LOWER($1)`,
            [order.email],
          );
        }

        // Mark order paid
        await pool.query(
          `UPDATE subscription_orders SET status = 'paid', paid_at = NOW() WHERE merchant_trade_no = $1`,
          [merchantTradeNo],
        );

        logger.info({ merchantTradeNo, userId: order.user_id, email: order.email }, "VIP activated via Binance Pay");
      }
    } catch (err) {
      logger.error({ err, merchantTradeNo }, "Binance Pay webhook DB error");
    }
  }

  // Binance Pay requires this exact response
  res.json({ returnCode: "SUCCESS", returnMessage: null });
});

// ── GET /api/payments/binance/config ─────────────────────────────────────────
router.get("/payments/binance/config", (_req: Request, res: Response) => {
  res.json({
    enabled:  binancePayEnabled(),
    currency: "USDT",
    plans: {
      monthly:   { price: "10.00",  days: 30  },
      quarterly: { price: "27.00",  days: 90  },
      annual:    { price: "105.00", days: 365 },
    },
  });
});

export default router;
