/**
 * OTP routes — provider-agnostic SMS verification.
 *
 * POST /api/otp/send    — rate-limited, sends OTP via active provider
 * POST /api/otp/verify  — verifies code, returns a signed session token
 * GET  /api/otp/status  — health check: shows active provider + config state
 */
import { Router, type Request, type Response } from "express";
import { createHmac }     from "crypto";
import { rateLimit }      from "express-rate-limit";
import { getOtpProvider } from "../lib/otp-provider.js";
import { AUTH_CONFIG }    from "../config/auth-config.js";
import { logger }         from "../lib/logger.js";

const router = Router();

/* ── Helpers ─────────────────────────────────────────────────────────────────*/

/** Validate E.164 phone number (+<country><number>, 7-15 digits) */
function isValidE164(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test(phone);
}

/** Sign a simple JWT-shaped token with HMAC-SHA256 + SESSION_SECRET */
function signSessionToken(payload: Record<string, unknown>): string {
  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  const header  = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body    = b64(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000) }));
  const sig     = createHmac("sha256", AUTH_CONFIG.session.secret)
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${sig}`;
}

/* ── Rate limiter: 1 OTP per phone per 60s ───────────────────────────────────*/

const otpSendLimiter = rateLimit({
  windowMs:        AUTH_CONFIG.otp.rateLimit.windowSeconds * 1000,
  max:             AUTH_CONFIG.otp.rateLimit.maxPerWindow,
  standardHeaders: "draft-7",
  legacyHeaders:   false,
  // Key by phone number (from body) — safer than IP, works behind any proxy
  keyGenerator: (req: Request) => {
    const phone = (req.body as { phone?: string })?.phone ?? "unknown";
    return `otp:${phone}`;
  },
  validate: { ip: false, xForwardedForHeader: false },
  message: {
    error:       "Please wait before requesting another code",
    retryAfter:  AUTH_CONFIG.otp.rateLimit.windowSeconds,
  },
  skip: (_req: Request) => process.env["NODE_ENV"] === "test",
});

/* ── POST /api/otp/send ──────────────────────────────────────────────────────*/

router.post("/api/otp/send", otpSendLimiter, async (req: Request, res: Response) => {
  const { phone } = req.body as { phone?: string };

  if (!phone || !isValidE164(phone)) {
    res.status(400).json({
      ok:    false,
      error: "phone must be in E.164 format (+12025551234)",
    });
    return;
  }

  req.log?.info({ phone: phone.slice(0, 6) + "****" }, "OTP send request");

  const provider = getOtpProvider();
  const result   = await provider.send(phone);

  if (!result.ok) {
    // Surface a helpful hint for Twilio trial accounts
    if (result.error === "TRIAL_UNVERIFIED") {
      res.status(403).json({
        ok:    false,
        error: "TRIAL_UNVERIFIED",
        hint:  "Twilio trial accounts can only SMS verified numbers. Go to console.twilio.com → Phone Numbers → Verified Caller IDs and add this number first.",
      });
      return;
    }

    logger.warn({ phone: phone.slice(0, 5) + "***", error: result.error }, "OTP send failed");
    res.status(500).json({ ok: false, error: result.error });
    return;
  }

  res.json({
    ok:          true,
    provider:    AUTH_CONFIG.otpProvider,
    retryAfter:  AUTH_CONFIG.otp.rateLimit.windowSeconds,
    expiresIn:   AUTH_CONFIG.otp.ttlSeconds,
  });
});

/* ── POST /api/otp/verify ────────────────────────────────────────────────────*/

router.post("/api/otp/verify", async (req: Request, res: Response) => {
  const { phone, code } = req.body as { phone?: string; code?: string };

  if (!phone || !isValidE164(phone)) {
    res.status(400).json({ ok: false, error: "Invalid phone number" });
    return;
  }
  if (!code || !/^\d{4,8}$/.test(code)) {
    res.status(400).json({ ok: false, error: "Invalid code format" });
    return;
  }

  req.log?.info({ phone: phone.slice(0, 6) + "****" }, "OTP verify request");

  const provider = getOtpProvider();
  const result   = await provider.verify(phone, code);

  if (!result.ok) {
    res.status(401).json({ ok: false, error: result.error });
    return;
  }

  // Issue a signed session token (30-day expiry)
  const exp   = Math.floor(Date.now() / 1000) + AUTH_CONFIG.session.ttlSeconds;
  const token = signSessionToken({
    sub:      result.userId ?? phone,
    phone,
    provider: AUTH_CONFIG.otpProvider,
    exp,
  });

  req.log?.info({ phone: phone.slice(0, 6) + "****" }, "OTP verified — session issued");

  res.json({
    ok:        true,
    token,
    expiresAt: exp,
    user: {
      id:    result.userId,
      phone,
    },
  });
});

/* ── GET /api/otp/status ─────────────────────────────────────────────────────*/

router.get("/api/otp/status", (_req: Request, res: Response) => {
  const cfg = AUTH_CONFIG.providers.twilio;
  res.json({
    provider:    AUTH_CONFIG.otpProvider,
    configured: {
      twilio: Boolean(cfg.accountSid && cfg.authToken && cfg.verifySid),
    },
    otp: {
      ttlSeconds:  AUTH_CONFIG.otp.ttlSeconds,
      maxAttempts: AUTH_CONFIG.otp.maxAttempts,
      rateLimit:   AUTH_CONFIG.otp.rateLimit,
    },
  });
});

export default router;
