/**
 * OTP Provider abstraction.
 *
 * Adding a new SMS provider:
 *   1. Implement IOtpProvider below.
 *   2. Add a case to getOtpProvider().
 *   3. Set OTP_PROVIDER=yourprovider in Replit Secrets.
 *   Done — zero frontend changes required.
 */
import { createHmac, randomInt } from "crypto";
import { logger } from "./logger.js";
import { AUTH_CONFIG, type OtpProviderName } from "../config/auth-config.js";

/* ── Interface ───────────────────────────────────────────────────────────────*/

export interface IOtpProvider {
  /**
   * Send an OTP to the given E.164-format phone number.
   * Implementations may generate the code themselves (Console, Vonage)
   * or delegate generation to the provider (Twilio Verify).
   */
  send(phone: string): Promise<OtpSendResult>;

  /**
   * Verify the code the user entered.
   * Returns `valid: true` on success, with a `userId` that callers
   * should store in the session token.
   */
  verify(phone: string, code: string): Promise<OtpVerifyResult>;
}

export interface OtpSendResult {
  ok:       boolean;
  error?:   string;
  /** Seconds until a resend is allowed */
  retryAfter?: number;
}

export interface OtpVerifyResult {
  ok:        boolean;
  error?:    string;
  /** Stable ID for this phone number (provider-generated or derived) */
  userId?:   string;
}

/* ── In-memory OTP store (used by non-Twilio providers) ─────────────────────*/

interface StoredOtp {
  codeHash:   string;
  expiresAt:  number;
  attempts:   number;
}

const otpStore = new Map<string, StoredOtp>();

function hashCode(code: string): string {
  return createHmac("sha256", AUTH_CONFIG.session.secret).update(code).digest("hex");
}

function generateCode(len = 6): string {
  return String(randomInt(0, 10 ** len)).padStart(len, "0");
}

function stableUserId(phone: string): string {
  return createHmac("sha256", AUTH_CONFIG.session.secret).update(`phone:${phone}`).digest("hex").slice(0, 32);
}

/* ── Console provider (development) ─────────────────────────────────────────*/

class ConsoleOtpProvider implements IOtpProvider {
  async send(phone: string): Promise<OtpSendResult> {
    const code = generateCode();
    otpStore.set(phone, {
      codeHash:  hashCode(code),
      expiresAt: Date.now() + AUTH_CONFIG.otp.ttlSeconds * 1000,
      attempts:  0,
    });
    // Print clearly in server logs — visible in Replit console
    logger.info({ phone, code }, "🔑 [DEV] OTP code — would be sent via SMS in production");
    console.log(`\n📱 OTP for ${phone}: ${code}  (dev mode)\n`);
    return { ok: true };
  }

  async verify(phone: string, code: string): Promise<OtpVerifyResult> {
    const entry = otpStore.get(phone);
    if (!entry) return { ok: false, error: "No OTP found — please request a new code" };
    if (Date.now() > entry.expiresAt) {
      otpStore.delete(phone);
      return { ok: false, error: "Code expired — please request a new code" };
    }
    entry.attempts += 1;
    if (entry.attempts > AUTH_CONFIG.otp.maxAttempts) {
      otpStore.delete(phone);
      return { ok: false, error: "Too many attempts — please request a new code" };
    }
    if (hashCode(code) !== entry.codeHash) {
      return { ok: false, error: "Incorrect code" };
    }
    otpStore.delete(phone);
    return { ok: true, userId: stableUserId(phone) };
  }
}

/* ── Twilio Verify provider ──────────────────────────────────────────────────*/

class TwilioVerifyProvider implements IOtpProvider {
  private readonly baseUrl: string;
  private readonly authHeader: string;
  private readonly verifySid: string;

  constructor() {
    const { accountSid, authToken, verifySid } = AUTH_CONFIG.providers.twilio;
    this.baseUrl     = `https://verify.twilio.com/v2/Services/${verifySid}`;
    this.authHeader  = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`;
    this.verifySid   = verifySid;
  }

  private get isConfigured(): boolean {
    const { accountSid, authToken, verifySid } = AUTH_CONFIG.providers.twilio;
    return Boolean(accountSid && authToken && verifySid);
  }

  async send(phone: string): Promise<OtpSendResult> {
    if (!this.isConfigured) {
      logger.warn("Twilio credentials missing — falling back to console provider");
      return new ConsoleOtpProvider().send(phone);
    }

    try {
      const res = await fetch(`${this.baseUrl}/Verifications`, {
        method:  "POST",
        headers: {
          Authorization:  this.authHeader,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: phone, Channel: "sms" }).toString(),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { message?: string; code?: number };
        logger.error({ phone, status: res.status, twilio: body }, "Twilio send error");

        // Trial account — number not verified in Twilio console
        if (body.code === 21608 || body.code === 60203) {
          return {
            ok:    false,
            error: "TRIAL_UNVERIFIED",
          };
        }
        return { ok: false, error: body.message ?? "Failed to send OTP" };
      }

      logger.info({ phone }, "Twilio OTP sent");
      return { ok: true };
    } catch (err) {
      logger.error({ err, phone }, "Twilio network error");
      return { ok: false, error: "Network error — please try again" };
    }
  }

  async verify(phone: string, code: string): Promise<OtpVerifyResult> {
    if (!this.isConfigured) {
      return new ConsoleOtpProvider().verify(phone, code);
    }

    try {
      const res = await fetch(`${this.baseUrl}/VerificationChecks`, {
        method:  "POST",
        headers: {
          Authorization:  this.authHeader,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ To: phone, Code: code }).toString(),
      });

      const body = await res.json().catch(() => ({})) as { status?: string; valid?: boolean; message?: string };

      if (!res.ok || body.status !== "approved") {
        logger.warn({ phone, status: body.status }, "Twilio verify rejected");
        return { ok: false, error: "Incorrect code — please try again" };
      }

      logger.info({ phone }, "Twilio OTP verified");
      return { ok: true, userId: stableUserId(phone) };
    } catch (err) {
      logger.error({ err, phone }, "Twilio verify network error");
      return { ok: false, error: "Network error — please try again" };
    }
  }
}

/* ── Vonage (Nexmo) provider — ready to activate ────────────────────────────*/

class VonageOtpProvider implements IOtpProvider {
  async send(phone: string): Promise<OtpSendResult> {
    const { apiKey, apiSecret } = AUTH_CONFIG.providers.vonage;
    if (!apiKey || !apiSecret) {
      logger.warn("Vonage credentials missing — falling back to console");
      return new ConsoleOtpProvider().send(phone);
    }
    const res = await fetch("https://api.nexmo.com/v2/verify", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brand:      "Global Stream",
        to:         [{ type: "phone", number: phone.replace("+", "") }],
        channel_timeout: 60,
        workflow:   [{ channel: "sms", to: phone }],
        api_key:    apiKey,
        api_secret: apiSecret,
      }),
    });
    const body = await res.json().catch(() => ({})) as { request_id?: string; title?: string };
    if (!res.ok || !body.request_id) {
      return { ok: false, error: body.title ?? "Vonage send failed" };
    }
    // Store request_id so we can verify later
    otpStore.set(`vonage:${phone}`, {
      codeHash:  hashCode(body.request_id),   // reuse store for request_id
      expiresAt: Date.now() + 180_000,
      attempts:  0,
    });
    return { ok: true };
  }

  async verify(phone: string, code: string): Promise<OtpVerifyResult> {
    // Vonage verify is done by sending the code to their API
    const { apiKey, apiSecret } = AUTH_CONFIG.providers.vonage;
    const res = await fetch(`https://api.nexmo.com/v2/verify/${code}`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey, api_secret: apiSecret }),
    });
    const body = await res.json().catch(() => ({})) as { status?: string };
    if (!res.ok || body.status !== "completed") {
      return { ok: false, error: "Incorrect code" };
    }
    otpStore.delete(`vonage:${phone}`);
    return { ok: true, userId: stableUserId(phone) };
  }
}

/* ── Firebase Phone Auth provider — skeleton ready to fill ──────────────────*/

class FirebaseOtpProvider implements IOtpProvider {
  async send(_phone: string): Promise<OtpSendResult> {
    // Firebase phone auth flow requires the client SDK (reCAPTCHA verification).
    // For server-side: use Firebase Admin SDK with custom phone auth flow.
    // Fill in when switching: https://firebase.google.com/docs/auth/admin/create-custom-tokens
    logger.warn("Firebase OTP provider not yet implemented — using console fallback");
    return new ConsoleOtpProvider().send(_phone);
  }

  async verify(_phone: string, _code: string): Promise<OtpVerifyResult> {
    logger.warn("Firebase OTP provider not yet implemented — using console fallback");
    return new ConsoleOtpProvider().verify(_phone, _code);
  }
}

/* ── Factory ─────────────────────────────────────────────────────────────────*/

const _cache: Partial<Record<OtpProviderName, IOtpProvider>> = {};

export function getOtpProvider(name?: OtpProviderName): IOtpProvider {
  const key = name ?? AUTH_CONFIG.otpProvider;
  if (!_cache[key]) {
    switch (key) {
      case "twilio":   _cache[key] = new TwilioVerifyProvider();  break;
      case "vonage":   _cache[key] = new VonageOtpProvider();     break;
      case "firebase": _cache[key] = new FirebaseOtpProvider();   break;
      case "console":
      default:         _cache[key] = new ConsoleOtpProvider();    break;
    }
  }
  return _cache[key]!;
}
