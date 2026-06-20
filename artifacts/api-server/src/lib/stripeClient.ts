/**
 * Stripe client factory — works on Replit AND on any standard host.
 *
 * Priority order for credentials:
 *   1. Standard env vars: STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET
 *      (set these on Render / Vercel / any host)
 *   2. Replit Connectors API (legacy — only present when running inside Replit
 *      with the Stripe integration connected)
 *
 * This means the app deploys identically on Replit, Render, Railway, or Fly.io.
 */
import Stripe from "stripe";

async function getStripeCredentials(): Promise<{ secretKey: string; webhookSecret?: string }> {
  // ── Priority 1: standard env vars (Render, Vercel, any non-Replit host) ─────
  const envKey     = process.env["STRIPE_SECRET_KEY"];
  const envWebhook = process.env["STRIPE_WEBHOOK_SECRET"];
  if (envKey) {
    return { secretKey: envKey, webhookSecret: envWebhook };
  }

  // ── Priority 2: Replit Connectors API (only works inside Replit) ─────────────
  const hostname     = process.env["REPLIT_CONNECTORS_HOSTNAME"];
  const xReplitToken = process.env["REPL_IDENTITY"]
    ? "repl " + process.env["REPL_IDENTITY"]
    : process.env["WEB_REPL_RENEWAL"]
    ? "depl " + process.env["WEB_REPL_RENEWAL"]
    : null;

  if (hostname && xReplitToken) {
    const resp = await fetch(
      `https://${hostname}/api/v2/connection?include_secrets=true&connector_names=stripe`,
      {
        headers: { Accept: "application/json", "X-Replit-Token": xReplitToken },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!resp.ok) throw new Error(`Replit Stripe connector fetch failed: ${resp.status}`);
    const data     = await resp.json() as { items?: Array<{ settings?: { secret?: string; webhook_secret?: string } }> };
    const settings = data.items?.[0]?.settings;
    if (!settings?.secret) throw new Error("Stripe integration not connected in Replit. Add STRIPE_SECRET_KEY env var instead.");
    return { secretKey: settings.secret, webhookSecret: settings.webhook_secret };
  }

  throw new Error(
    "Stripe not configured. Set STRIPE_SECRET_KEY (and optionally STRIPE_WEBHOOK_SECRET) " +
    "as environment variables on your hosting platform.",
  );
}

export async function getUncachableStripeClient(): Promise<Stripe> {
  const { secretKey } = await getStripeCredentials();
  return new Stripe(secretKey);
}

export async function getStripeWebhookSecret(): Promise<string> {
  const { webhookSecret } = await getStripeCredentials();
  return webhookSecret ?? "";
}

// ── StripeSync (used by webhook handler) ──────────────────────────────────────
// Import lazily so non-Replit hosts that don't have stripe-replit-sync installed
// don't crash on import.  The package is a devDependency only needed on Replit.
export async function getStripeSync() {
  const { StripeSync } = await import("stripe-replit-sync");
  const databaseUrl = process.env["DATABASE_URL"];
  if (!databaseUrl) throw new Error("DATABASE_URL environment variable is required");
  const { secretKey, webhookSecret } = await getStripeCredentials();
  return new StripeSync({
    poolConfig:          { connectionString: databaseUrl },
    stripeSecretKey:     secretKey,
    stripeWebhookSecret: webhookSecret ?? "",
  });
}
