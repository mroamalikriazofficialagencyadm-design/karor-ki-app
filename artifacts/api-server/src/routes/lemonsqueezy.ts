/**
 * Lemon Squeezy — payment & subscription routes.
 *
 * GET  /api/payments/checkout          — generate a Lemon Squeezy checkout URL
 * POST /api/payments/webhook           — receive & verify LS webhook events
 * GET  /api/payments/subscription/:ref — check subscription status by order ref
 */
import { Router, type Request, type Response, type IRouter } from "express";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger.js";
import crypto from "node:crypto";

const router: IRouter = Router();

const LS_API_KEY       = process.env["LEMONSQUEEZY_API_KEY"]       ?? "";
const LS_WEBHOOK_SECRET = process.env["LEMONSQUEEZY_WEBHOOK_SECRET"] ?? "";
const LS_STORE_ID      = process.env["LEMONSQUEEZY_STORE_ID"]      ?? "";
const LS_VARIANT_ID    = process.env["LEMONSQUEEZY_VARIANT_ID"]    ?? "";

function lsEnabled() { return LS_API_KEY !== ""; }

// ── GET /api/payments/checkout ────────────────────────────────────────────────
// Returns a Lemon Squeezy hosted checkout URL for the VIP Monthly plan.
// Query params:
//   ?variantId=<id>   override variant (optional)
//   ?email=<email>    pre-fill checkout email (optional)
//   ?name=<name>      pre-fill user name (optional)
router.get("/payments/checkout", async (req: Request, res: Response) => {
  if (!lsEnabled()) {
    res.status(503).json({ error: "Payment provider not configured. Contact support." });
    return;
  }

  const variantId = String(req.query["variantId"] ?? LS_VARIANT_ID).trim();
  const email     = String(req.query["email"] ?? "").trim();
  const name      = String(req.query["name"]  ?? "").trim();

  if (!variantId) {
    res.status(400).json({ error: "No variant ID configured." });
    return;
  }

  try {
    const body: Record<string, unknown> = {
      data: {
        type: "checkouts",
        attributes: {
          checkout_options: { embed: false },
          product_options:  { redirect_url: process.env["APP_DOMAIN"] ? `https://${process.env["APP_DOMAIN"]}/vip?success=1` : undefined },
          checkout_data: {
            email: email || undefined,
            name:  name  || undefined,
          },
        },
        relationships: {
          store:   { data: { type: "stores",   id: LS_STORE_ID } },
          variant: { data: { type: "variants",  id: variantId   } },
        },
      },
    };

    const resp = await fetch("https://api.lemonsqueezy.com/v1/checkouts", {
      method:  "POST",
      headers: {
        "Accept":        "application/vnd.api+json",
        "Content-Type":  "application/vnd.api+json",
        "Authorization": `Bearer ${LS_API_KEY}`,
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const text = await resp.text();
      logger.error({ status: resp.status, body: text }, "Lemon Squeezy checkout creation failed");
      res.status(502).json({ error: "Failed to create checkout session." });
      return;
    }

    const data = await resp.json() as { data?: { attributes?: { url?: string } } };
    const url  = data?.data?.attributes?.url;

    if (!url) {
      res.status(502).json({ error: "No checkout URL returned." });
      return;
    }

    res.json({ url });
  } catch (err) {
    logger.error({ err }, "GET /payments/checkout error");
    res.status(500).json({ error: "Internal error generating checkout." });
  }
});

// ── POST /api/payments/webhook ─────────────────────────────────────────────────
// Receives Lemon Squeezy webhook events and activates subscriptions.
// LS signs every request with X-Signature (HMAC-SHA256).
router.post(
  "/payments/webhook",
  async (req: Request, res: Response) => {
    const signature = String(req.headers["x-signature"] ?? "");

    if (LS_WEBHOOK_SECRET && signature) {
      const rawBody = JSON.stringify(req.body);
      const expected = crypto
        .createHmac("sha256", LS_WEBHOOK_SECRET)
        .update(rawBody)
        .digest("hex");

      if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
        logger.warn("Lemon Squeezy webhook: invalid signature");
        res.status(401).json({ error: "Invalid signature" });
        return;
      }
    }

    const event    = req.body as Record<string, unknown>;
    const metaEvt  = (event["meta"] as Record<string, unknown>)?.["event_name"] as string | undefined;
    const dataAttr = (event["data"] as Record<string, unknown>)?.["attributes"] as Record<string, unknown> | undefined;

    logger.info({ event: metaEvt }, "Lemon Squeezy webhook received");

    if (
      metaEvt === "subscription_created" ||
      metaEvt === "subscription_resumed"  ||
      metaEvt === "order_created"
    ) {
      const email    = String(dataAttr?.["user_email"] ?? "").toLowerCase().trim();
      const orderId  = String((event["data"] as Record<string, unknown>)?.["id"] ?? "");
      const endsAt   = dataAttr?.["ends_at"] as string | null;
      const renewsAt = dataAttr?.["renews_at"] as string | null;
      const expiresAt = endsAt ?? renewsAt ?? null;

      if (email) {
        try {
          await pool.query(
            `UPDATE users
             SET    is_vip      = true,
                    vip_expires = $1,
                    updated_at  = NOW()
             WHERE  LOWER(email) = $2`,
            [expiresAt, email],
          );
          logger.info({ email, orderId, expiresAt }, "VIP activated via Lemon Squeezy");
        } catch (err) {
          logger.error({ err, email }, "Failed to activate VIP via webhook");
        }
      }
    }

    if (metaEvt === "subscription_cancelled" || metaEvt === "subscription_expired") {
      const email = String(dataAttr?.["user_email"] ?? "").toLowerCase().trim();
      if (email) {
        try {
          await pool.query(
            `UPDATE users SET is_vip = false, vip_expires = NULL, updated_at = NOW()
             WHERE LOWER(email) = $1`,
            [email],
          );
          logger.info({ email, event: metaEvt }, "VIP deactivated via Lemon Squeezy");
        } catch (err) {
          logger.error({ err }, "Failed to deactivate VIP via webhook");
        }
      }
    }

    res.json({ received: true });
  },
);

// ── GET /api/payments/config ───────────────────────────────────────────────────
// Returns public config the frontend needs (no secrets).
router.get("/payments/config", (_req: Request, res: Response) => {
  res.json({
    provider:  lsEnabled() ? "lemonsqueezy" : "manual",
    enabled:   lsEnabled(),
    storeId:   LS_STORE_ID  || null,
    variantId: LS_VARIANT_ID || null,
  });
});

export default router;
