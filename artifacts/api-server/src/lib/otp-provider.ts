/**
 * OTP Provider abstraction — swap providers via OTP_PROVIDER env var.
 *
 * To add a new provider:
 *   1. Implement IOtpProvider
 *   2. Add a case to getOtpProvider()
 *   3. Set OTP_PROVIDER=yourprovider in Replit Secrets
 *   → Zero frontend or route changes needed.
 */
import { createHmac, randomInt } from "crypto";
import { logger }    from "./logger.js";
import { AUTH_CONFIG, type OtpProviderName } from "../config/auth-config.js";

/* ── Interfaces ──────────────────────────────────────────────────────────────*/

export interface OtpSendResult {
  ok:          boolean;
  error?:      string;
  retryAfter?: number;
}

export interface OtpVerifyResult {
  ok:      boolean;
  error?:  string;
  userId?: string;   // stable ID for this phone (to identify the user)
}

export interface IOtpProvider {
  send(phone: string): Promise<OtpSendResult>;
  verify(phone: string, code: string): Promise<OtpVerifyResult>;
}

/* ── Shared helpers ──────────────────────────────────────────────────────────*/

/** Convert E.164 (+923001234567) → Msg91 format (923001234567, no '+') */
function toDialFormat(phone: string): string {
  return phone.replace(/^\+/, "");
}

/** Deterministic user ID derived from phone (never stored, always computable) */
function stableUserId(phone: string): string {
  return createHmac("sha256", AUTH_CONFIG.session.secret)
    .update(`phone:${phone}`)
    .digest("hex")
    .slice(0, 32);
}

/* ── In-memory OTP store (used by Console and Vonage providers) ──────────────*/

interface StoredOtp {
  codeHash:  string;
  expiresAt: number;
  attempts:  number;
}

const _store = new Map<string, StoredOtp>();

function hashCode(code: string): string {
  return createHmac("sha256", AUTH_CONFIG.session.secret).update(code).digest("hex");
}

function makeCode(len = 6): string {
  return String(randomInt(0, 10 ** len)).padStart(len, "0");
}

function storeOtp(phone: string, code: string): void {
  _store.set(phone, {
    codeHash:  hashCode(code),
    expiresAt: Date.now() + AUTH_CONFIG.otp.ttlSeconds * 1000,
    attempts:  0,
  });
}

function verifyStored(phone: string, code: string): OtpVerifyResult {
  const entry = _store.get(phone);
  if (!entry) return { ok: false, error: "No code found — please request a new one" };
  if (Date.now() > entry.expiresAt) {
    _store.delete(phone);
    return { ok: false, error: "Code expired — please request a new one" };
  }
  entry.attempts += 1;
  if (entry.attempts > AUTH_CONFIG.otp.maxAttempts) {
    _store.delete(phone);
    return { ok: false, error: "Too many attempts — please request a new code" };
  }
  if (hashCode(code) !== entry.codeHash) return { ok: false, error: "Incorrect code" };
  _store.delete(phone);
  return { ok: true, userId: stableUserId(phone) };
}

/* ══════════════════════════════════════════════════════════════════════════
 * Msg91 Provider  (primary — cheapest, fastest for South Asia & Middle East)
 * Docs: https://docs.msg91.com/reference/send-otp
 * ══════════════════════════════════════════════════════════════════════════*/

class Msg91OtpProvider implements IOtpProvider {
  private get cfg() { return AUTH_CONFIG.providers.msg91; }

  private get isConfigured(): boolean {
    return Boolean(this.cfg.authKey && this.cfg.templateId);
  }

  async send(phone: string): Promise<OtpSendResult> {
    if (!this.isConfigured) {
      logger.warn("Msg91 credentials missing — using console fallback");
      return getOtpProvider("console").send(phone);
    }

    const mobile = toDialFormat(phone);   // strip leading +

    try {
      const url = new URL("https://control.msg91.com/api/v5/otp");
      url.searchParams.set("authkey",     this.cfg.authKey);
      url.searchParams.set("template_id", this.cfg.templateId);
      url.searchParams.set("mobile",      mobile);
      url.searchParams.set("otp_expiry",  String(Math.ceil(AUTH_CONFIG.otp.ttlSeconds / 60)));
      url.searchParams.set("otp_length",  "6");

      const res  = await fetch(url.toString(), { method: "POST" });
      const body = await res.json().catch(() => ({})) as { type?: string; message?: string };

      if (body.type === "success") {
        logger.info({ mobile }, "Msg91 OTP sent");
        return { ok: true };
      }

      logger.warn({ mobile, msg91: body }, "Msg91 send rejected");
      return { ok: false, error: body.message ?? "Failed to send OTP" };
    } catch (err) {
      logger.error({ err, mobile }, "Msg91 network error");
      return { ok: false, error: "Network error — please try again" };
    }
  }

  async verify(phone: string, code: string): Promise<OtpVerifyResult> {
    if (!this.isConfigured) {
      return getOtpProvider("console").verify(phone, code);
    }

    const mobile = toDialFormat(phone);

    try {
      const url = new URL("https://control.msg91.com/api/v5/otp/verify");
      url.searchParams.set("authkey", this.cfg.authKey);
      url.searchParams.set("mobile",  mobile);
      url.searchParams.set("otp",     code);

      const res  = await fetch(url.toString(), { method: "POST" });
      const body = await res.json().catch(() => ({})) as { type?: string; message?: string };

      if (body.type === "success") {
        logger.info({ mobile }, "Msg91 OTP verified");
        return { ok: true, userId: stableUserId(phone) };
      }

      logger.warn({ mobile, msg91: body }, "Msg91 verify rejected");
      return { ok: false, error: "Incorrect code — please try again" };
    } catch (err) {
      logger.error({ err, mobile }, "Msg91 verify network error");
      return { ok: false, error: "Network error — please try again" };
    }
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 * Vonage Provider  (global fallback — good for non-South-Asia numbers)
 * ══════════════════════════════════════════════════════════════════════════*/

class VonageOtpProvider implements IOtpProvider {
  private get cfg() { return AUTH_CONFIG.providers.vonage; }

  private get isConfigured(): boolean {
    return Boolean(this.cfg.apiKey && this.cfg.apiSecret);
  }

  async send(phone: string): Promise<OtpSendResult> {
    if (!this.isConfigured) {
      logger.warn("Vonage credentials missing — using console fallback");
      return getOtpProvider("console").send(phone);
    }

    const mobile = toDialFormat(phone);

    try {
      const res = await fetch("https://api.nexmo.com/v2/verify", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brand:    "Global Stream",
          workflow: [{ channel: "sms", to: mobile }],
          api_key:    this.cfg.apiKey,
          api_secret: this.cfg.apiSecret,
        }),
      });
      const body = await res.json().catch(() => ({})) as { request_id?: string; title?: string };
      if (!body.request_id) return { ok: false, error: body.title ?? "Vonage send failed" };
      // Store request_id as the "code" so we can pass it to verify
      storeOtp(`vonage:${phone}`, body.request_id);
      return { ok: true };
    } catch (err) {
      logger.error({ err }, "Vonage network error");
      return { ok: false, error: "Network error" };
    }
  }

  async verify(phone: string, code: string): Promise<OtpVerifyResult> {
    if (!this.isConfigured) return getOtpProvider("console").verify(phone, code);

    const entry = _store.get(`vonage:${phone}`);
    if (!entry) return { ok: false, error: "No OTP found — please request a new code" };
    const requestId = Buffer.from(entry.codeHash, "hex").toString(); // recover request_id

    try {
      const res = await fetch(`https://api.nexmo.com/v2/verify/${requestId}`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          api_key:    this.cfg.apiKey,
          api_secret: this.cfg.apiSecret,
        }),
      });
      const body = await res.json().catch(() => ({})) as { status?: string };
      if (body.status !== "completed") return { ok: false, error: "Incorrect code" };
      _store.delete(`vonage:${phone}`);
      return { ok: true, userId: stableUserId(phone) };
    } catch (err) {
      logger.error({ err }, "Vonage verify error");
      return { ok: false, error: "Network error" };
    }
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 * Console Provider  (development — no credentials, prints code to stdout)
 * ══════════════════════════════════════════════════════════════════════════*/

class ConsoleOtpProvider implements IOtpProvider {
  async send(phone: string): Promise<OtpSendResult> {
    const code = makeCode();
    storeOtp(phone, code);
    logger.info({ phone, code }, "🔑 [DEV] OTP — printed because OTP_PROVIDER=console");
    console.log(`\n${"─".repeat(50)}\n📱  OTP for ${phone}:  ${code}  (dev mode)\n${"─".repeat(50)}\n`);
    return { ok: true };
  }

  async verify(phone: string, code: string): Promise<OtpVerifyResult> {
    return verifyStored(phone, code);
  }
}

/* ── Singleton factory ───────────────────────────────────────────────────────*/

const _instances: Partial<Record<OtpProviderName, IOtpProvider>> = {};

export function getOtpProvider(name?: OtpProviderName): IOtpProvider {
  const key = name ?? AUTH_CONFIG.otpProvider;
  if (!_instances[key]) {
    switch (key) {
      case "msg91":   _instances[key] = new Msg91OtpProvider();   break;
      case "vonage":  _instances[key] = new VonageOtpProvider();  break;
      case "console":
      default:        _instances[key] = new ConsoleOtpProvider(); break;
    }
  }
  return _instances[key]!;
}
