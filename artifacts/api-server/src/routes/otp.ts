/**
 * OTP routes — WhatsApp → SMS fallback delivery + secure verify.
 *
 * POST /otp/send
 *   Body: { phone: string }
 *   Returns: { channel: "whatsapp" | "sms" }
 *   Behaviour: tries WhatsApp first; if unconfigured or fails, falls back to MSG91 SMS.
 *
 * POST /otp/verify
 *   Body: { phone: string, code: string }
 *   Returns: { verified: true, uid: string, token: string }
 *   The returned token is a SESSION_SECRET-signed JWT; send it as
 *   `Authorization: Bearer <token>` to POST /api/auth/mark-verified.
 */
import { Router, type IRouter } from "express";
import { createHmac }            from "crypto";
import { logger }                from "../lib/logger.js";
import {
  normalizePhone, generateCode,
  checkRateLimit, storeOtp, verifyOtp,
  type OtpChannel,
} from "../lib/otp-store.js";
import { isWhatsAppConfigured, sendWhatsAppOtp } from "../lib/whatsapp-otp.js";
import { isSmsConfigured, sendSmsOtp }           from "../lib/sms-otp.js";

const router: IRouter = Router();

/* ── Helpers ─────────────────────────────────────────────────────────────────*/

/** Returns a short-lived signed token so the client can call mark-verified. */
function createOtpToken(phone: string): string {
  const uid     = `phone:${phone}`;
  const payload = Buffer.from(JSON.stringify({
    uid,
    phone,
    provider: "otp",
    exp: Date.now() + 5 * 60 * 1000,   // 5 min — enough to call mark-verified
  })).toString("base64url");

  const secret = process.env["SESSION_SECRET"] ?? "dev-secret";
  const sig    = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

/* ── POST /otp/send ──────────────────────────────────────────────────────────*/
router.post("/otp/send", async (req, res) => {
  const { phone: rawPhone } = req.body as { phone?: string };

  if (!rawPhone || typeof rawPhone !== "string" || rawPhone.length < 7) {
    res.status(400).json({ error: "phone is required (E.164 format, e.g. +923001234567)" });
    return;
  }

  const phone = normalizePhone(rawPhone);

  // ── Rate limit ─────────────────────────────────────────────────────────────
  if (!checkRateLimit(phone)) {
    res.status(429).json({ error: "Too many OTP requests — please wait an hour before trying again" });
    return;
  }

  const code = generateCode();
  let channel: OtpChannel | null = null;
  const errors: string[] = [];

  // ── 1. Try WhatsApp first ──────────────────────────────────────────────────
  if (isWhatsAppConfigured()) {
    try {
      await sendWhatsAppOtp(phone, code);
      channel = "whatsapp";
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn({ phone, err: msg }, "WhatsApp OTP failed — falling back to SMS");
      errors.push(`WhatsApp: ${msg}`);
    }
  }

  // ── 2. SMS fallback ────────────────────────────────────────────────────────
  if (!channel && isSmsConfigured()) {
    try {
      await sendSmsOtp(phone, code);
      channel = "sms";
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ phone, err: msg }, "SMS OTP failed");
      errors.push(`SMS: ${msg}`);
    }
  }

  if (!channel) {
    const detail = errors.length
      ? errors.join("; ")
      : "Neither WhatsApp nor SMS is configured — add WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_ACCESS_TOKEN and/or MSG91_AUTH_KEY + MSG91_TEMPLATE_ID to Replit Secrets";
    res.status(503).json({ error: detail });
    return;
  }

  // Store AFTER successful send — if sending fails we don't litter the store
  storeOtp(phone, code, channel);

  res.json({ ok: true, channel });
});

/* ── POST /otp/verify ────────────────────────────────────────────────────────*/
router.post("/otp/verify", (req, res) => {
  const { phone: rawPhone, code } = req.body as { phone?: string; code?: string };

  if (!rawPhone || !code) {
    res.status(400).json({ error: "phone and code are required" });
    return;
  }

  const phone  = normalizePhone(rawPhone);
  const result = verifyOtp(phone, code);

  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }

  const token = createOtpToken(phone);
  const uid   = `phone:${phone}`;

  res.json({ verified: true, uid, phone, token });
});

export default router;
