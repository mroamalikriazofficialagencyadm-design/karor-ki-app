/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  AUTH CONFIG — OTP Provider Switch                          ║
 * ║                                                              ║
 * ║  To switch SMS provider, change ONE env var:                ║
 * ║    OTP_PROVIDER=msg91    ← Msg91 (default, cheapest)        ║
 * ║    OTP_PROVIDER=vonage   ← Vonage / Nexmo                   ║
 * ║    OTP_PROVIDER=console  ← Dev mode (prints to server log)  ║
 * ║                                                              ║
 * ║  No code changes ever needed — just swap OTP_PROVIDER       ║
 * ╚══════════════════════════════════════════════════════════════╝
 *
 * Provider comparison (per SMS):
 *   Msg91   ~$0.004–0.006  Pakistan/India/ME — fastest in region
 *   Vonage  ~$0.007–0.012  global coverage
 *   Console $0             development only, prints code to stdout
 */

export type OtpProviderName = "msg91" | "vonage" | "console";

export const AUTH_CONFIG = {
  /**
   * Active OTP provider.
   * Set OTP_PROVIDER in Replit Secrets to switch — no code changes needed.
   */
  otpProvider: (process.env["OTP_PROVIDER"] ?? "msg91") as OtpProviderName,

  otp: {
    /** Code validity window. Msg91 also enforces this server-side. */
    ttlSeconds:  5 * 60,   // 5 minutes

    /** Max wrong attempts before code is invalidated (enforced locally). */
    maxAttempts: 3,

    rateLimit: {
      /** How long to lock a phone number after one send request (seconds). */
      windowSeconds: 60,
      maxPerWindow:  1,
    },
  },

  /**
   * ── Msg91 (primary) ───────────────────────────────────────────
   * Sign up free at https://msg91.com
   * Required secrets in Replit:
   *   MSG91_AUTH_KEY      — Dashboard → API Keys → Copy Auth Key
   *   MSG91_TEMPLATE_ID   — SMS → OTP → Templates → Create → copy Template ID
   *
   * ── Vonage (alternative) ──────────────────────────────────────
   * https://dashboard.nexmo.com → API Keys
   *   VONAGE_API_KEY
   *   VONAGE_API_SECRET
   *
   * ── Console (no credentials) ──────────────────────────────────
   * Zero config — prints OTP to server stdout for local testing.
   */
  providers: {
    msg91: {
      authKey:    process.env["MSG91_AUTH_KEY"]    ?? "",
      templateId: process.env["MSG91_TEMPLATE_ID"] ?? "",
    },
    vonage: {
      apiKey:    process.env["VONAGE_API_KEY"]    ?? "",
      apiSecret: process.env["VONAGE_API_SECRET"] ?? "",
    },
  },

  session: {
    secret:     process.env["SESSION_SECRET"] ?? "dev-secret-change-me",
    ttlSeconds: 60 * 60 * 24 * 30,  // 30-day sessions
  },
} as const;
