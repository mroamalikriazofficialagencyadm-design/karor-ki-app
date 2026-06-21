/**
 * env-check.ts — Startup environment variable validator.
 *
 * Logs a clear table of all known env vars (PRESENT / MISSING / OPTIONAL-MISSING)
 * at boot time so you can diagnose misconfigured deployments in seconds.
 *
 * Call validateEnv() at the very top of index.ts (before any service starts).
 * If any REQUIRED var is missing, the process exits immediately with a helpful message.
 */
import { logger } from "./logger.js";

interface EnvSpec {
  key:         string;
  required:    boolean;
  description: string;
  sensitive?:  boolean;
}

const ENV_SPECS: EnvSpec[] = [
  // ── Always required ────────────────────────────────────────────────────────
  { key: "PORT",               required: true,  description: "HTTP port the server binds to" },
  { key: "DATABASE_URL",       required: true,  description: "PostgreSQL connection string (Supabase/Neon/etc.)" },
  { key: "SESSION_SECRET",     required: true,  description: "HMAC secret for signed session tokens", sensitive: true },

  // ── Required for core features ─────────────────────────────────────────────
  { key: "YOUTUBE_API_KEY",    required: true,  description: "YouTube Data API v3 key", sensitive: true },
  { key: "SUPABASE_SERVICE_KEY", required: true, description: "Supabase service-role key (DB admin access)", sensitive: true },
  { key: "ADMIN_SECRET",       required: true,  description: "Admin panel password", sensitive: true },

  // ── Optional — app works without these ────────────────────────────────────
  { key: "APP_DOMAIN",         required: false, description: "Public domain of this app (used for webhook callbacks and alerts)" },
  { key: "NODE_ENV",           required: false, description: "Runtime environment (production | development)" },
  { key: "LOG_LEVEL",          required: false, description: "Pino log level (default: info)" },

  // ── Optional Lemon Squeezy ────────────────────────────────────────────────
  { key: "LEMONSQUEEZY_API_KEY",        required: false, description: "Lemon Squeezy API key (activates subscription checkout)", sensitive: true },
  { key: "LEMONSQUEEZY_WEBHOOK_SECRET", required: false, description: "Lemon Squeezy webhook signing secret", sensitive: true },
  { key: "LEMONSQUEEZY_STORE_ID",       required: false, description: "Lemon Squeezy store ID" },
  { key: "LEMONSQUEEZY_VARIANT_ID",     required: false, description: "Lemon Squeezy product variant ID for VIP Monthly plan" },

  // ── Optional Binance Pay ──────────────────────────────────────────────────
  { key: "BINANCE_PAY_API_KEY",         required: false, description: "Binance Pay Merchant API Key (Certificate SN)", sensitive: true },
  { key: "BINANCE_PAY_SECRET_KEY",      required: false, description: "Binance Pay Merchant Secret Key", sensitive: true },

  // ── Optional alerting ──────────────────────────────────────────────────────
  { key: "ALERT_WEBHOOK_URL",  required: false, description: "Discord/Slack webhook URL for server alerts", sensitive: true },
  { key: "WEBHOOK_SECRET",     required: false, description: "Shared secret for incoming webhooks" },

  // ── Optional AI / affiliate ───────────────────────────────────────────────
  { key: "TMDB_API_KEY",       required: false, description: "TMDB API key (activates drama/movie aggregation)", sensitive: true },
  { key: "RECAPTCHA_SECRET_KEY", required: false, description: "Google reCAPTCHA v3 secret", sensitive: true },
  { key: "VITE_SUPABASE_URL",  required: false, description: "Supabase project URL (frontend env)" },
  { key: "VITE_SUPABASE_ANON_KEY", required: false, description: "Supabase anon key (frontend env)", sensitive: true },

  // ── Replit-only (ignored on other platforms) ───────────────────────────────
  { key: "REPLIT_CONNECTORS_HOSTNAME", required: false, description: "Replit Connectors proxy host (Replit only)" },
  { key: "REPLIT_DEV_DOMAIN",  required: false, description: "Replit dev domain (Replit only)" },
  { key: "REPLIT_DOMAINS",     required: false, description: "Replit production domains (Replit only)" },
];

type VarStatus = "PRESENT" | "MISSING_REQUIRED" | "MISSING_OPTIONAL";

interface VarResult {
  key:    string;
  status: VarStatus;
  desc:   string;
}

export function validateEnv(): void {
  const results: VarResult[] = [];
  const missingRequired: string[] = [];

  for (const spec of ENV_SPECS) {
    const val    = process.env[spec.key];
    const exists = val !== undefined && val !== "";

    let status: VarStatus;
    if (exists) {
      status = "PRESENT";
    } else if (spec.required) {
      status = "MISSING_REQUIRED";
      missingRequired.push(spec.key);
    } else {
      status = "MISSING_OPTIONAL";
    }
    results.push({ key: spec.key, status, desc: spec.description });
  }

  // ── Log summary table ──────────────────────────────────────────────────────
  const present  = results.filter((r) => r.status === "PRESENT").length;
  const missing  = missingRequired.length;
  const optional = results.filter((r) => r.status === "MISSING_OPTIONAL").length;

  logger.info(
    { present, missingRequired: missing, optionalMissing: optional },
    "Environment variable check",
  );

  for (const r of results) {
    if (r.status === "PRESENT") {
      logger.debug({ key: r.key }, "  ✅  env present");
    } else if (r.status === "MISSING_REQUIRED") {
      logger.error({ key: r.key, description: r.desc }, "  ❌  REQUIRED env missing");
    } else {
      logger.debug({ key: r.key }, "  ○   optional env absent (feature disabled)");
    }
  }

  // ── Fail fast if any required vars are absent ──────────────────────────────
  if (missingRequired.length > 0) {
    logger.fatal(
      { missingRequired },
      `Server cannot start: ${missingRequired.length} required environment variable(s) missing. ` +
      `Set them in your hosting platform's environment configuration.`,
    );
    process.exit(1);
  }
}
