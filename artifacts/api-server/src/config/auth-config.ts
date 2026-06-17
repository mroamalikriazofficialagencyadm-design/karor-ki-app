/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  AUTH CONFIG — OTP Provider Switch                          ║
 * ║                                                              ║
 * ║  To switch SMS provider, set ONE env var:                   ║
 * ║    OTP_PROVIDER=twilio      ← Twilio Verify (default)       ║
 * ║    OTP_PROVIDER=vonage      ← Vonage / Nexmo                ║
 * ║    OTP_PROVIDER=firebase    ← Firebase Phone Auth           ║
 * ║    OTP_PROVIDER=console     ← Dev mode (logs code to stdout)║
 * ║                                                              ║
 * ║  No code changes needed — just the env var + provider creds ║
 * ╚══════════════════════════════════════════════════════════════╝
 */

export type OtpProviderName = "twilio" | "vonage" | "firebase" | "console";

export const AUTH_CONFIG = {
  /**
   * Active OTP provider.
   * Change via OTP_PROVIDER env var — no code changes needed.
   */
  otpProvider: (process.env["OTP_PROVIDER"] ?? "twilio") as OtpProviderName,

  otp: {
    /** Code validity window (seconds). 300 = 5 minutes. */
    ttlSeconds: 300,

    /** Max failed verify attempts before the code is invalidated. */
    maxAttempts: 3,

    /** Rate limit: at most 1 OTP request per phone per window. */
    rateLimit: {
      windowSeconds: 60,
      maxPerWindow:  1,
    },
  },

  /**
   * Provider credential keys — read from Replit Secrets.
   *
   * TWILIO:
   *   TWILIO_ACCOUNT_SID         (ACxxxxxx...)
   *   TWILIO_AUTH_TOKEN
   *   TWILIO_VERIFY_SERVICE_SID  (VAxxxxxx...) ← create at console.twilio.com/verify
   *
   * VONAGE (future):
   *   VONAGE_API_KEY
   *   VONAGE_API_SECRET
   *
   * FIREBASE (future):
   *   FIREBASE_PROJECT_ID
   *   FIREBASE_WEB_API_KEY
   *
   * CONSOLE (dev only — no credentials needed, prints code to server log):
   *   (no credentials needed)
   */
  providers: {
    twilio: {
      accountSid: process.env["TWILIO_ACCOUNT_SID"] ?? "",
      authToken:  process.env["TWILIO_AUTH_TOKEN"]  ?? "",
      verifySid:  process.env["TWILIO_VERIFY_SERVICE_SID"] ?? "",
    },
    vonage: {
      apiKey:    process.env["VONAGE_API_KEY"]    ?? "",
      apiSecret: process.env["VONAGE_API_SECRET"] ?? "",
    },
    firebase: {
      projectId:  process.env["FIREBASE_PROJECT_ID"]  ?? "",
      webApiKey:  process.env["FIREBASE_WEB_API_KEY"] ?? "",
    },
  },

  /** App-level session JWT signed with SESSION_SECRET. */
  session: {
    secret:        process.env["SESSION_SECRET"] ?? "dev-secret-change-me",
    ttlSeconds:    60 * 60 * 24 * 30, // 30 days
    cookieName:    "app_session",
  },
} as const;
