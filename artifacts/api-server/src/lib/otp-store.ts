/**
 * OTP Store — server-side 6-digit code generation, storage, and verification.
 *
 * Uses the existing in-memory TTL cache.
 * Security:
 *   • 10-minute code expiry
 *   • 5 max verification attempts (brute-force guard)
 *   • 3 sends per phone per hour (spam guard)
 *   • Code consumed on first successful verify (replay guard)
 */
import { cache } from "./cache.js";

const OTP_TTL_MS    = 10 * 60 * 1000;  // 10 min
const RATE_TTL_MS   = 60 * 60 * 1000;  // 1 hr rate-limit window
const MAX_ATTEMPTS  = 5;
const MAX_SENDS_HR  = 3;

export type OtpChannel = "whatsapp" | "sms";

interface OtpEntry {
  code:      string;
  channel:   OtpChannel;
  attempts:  number;
}

interface RateEntry { count: number }

/** Normalise to E.164 (e.g. "+923001234567"). Adds "+" if missing. */
export function normalizePhone(raw: string): string {
  const stripped = raw.replace(/[^\d+]/g, "");
  return stripped.startsWith("+") ? stripped : `+${stripped}`;
}

export function generateCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** Returns false if the phone has already hit the hourly send limit. */
export function checkRateLimit(phone: string): boolean {
  const key   = `otp-rate:${phone}`;
  const entry = cache.get<RateEntry>(key);
  if (!entry) {
    cache.set<RateEntry>(key, { count: 1 }, RATE_TTL_MS, 1);
    return true;
  }
  if (entry.count >= MAX_SENDS_HR) return false;
  entry.count++;   // mutates the stored reference in-place — cache stores the object
  return true;
}

export function storeOtp(phone: string, code: string, channel: OtpChannel): void {
  cache.set<OtpEntry>(`otp:${phone}`, { code, channel, attempts: 0 }, OTP_TTL_MS, 1);
}

export function verifyOtp(
  phone: string,
  input: string,
): { ok: boolean; error?: string } {
  const key   = `otp:${phone}`;
  const entry = cache.get<OtpEntry>(key);

  if (!entry) return { ok: false, error: "Code expired or not found — request a new one" };

  if (entry.attempts >= MAX_ATTEMPTS) {
    cache.delete(key);
    return { ok: false, error: "Too many attempts — please request a new code" };
  }

  entry.attempts++;

  if (entry.code !== input.trim()) {
    return { ok: false, error: "Incorrect code — please try again" };
  }

  cache.delete(key);   // consume on success (one-time use)
  return { ok: true };
}
