import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import compression from "compression";
import { rateLimit } from "express-rate-limit";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { WebhookHandlers } from "./lib/webhookHandlers.js";
import { handlePaymentSuccess, handleRenewal, handleUpcomingRenewal } from "./routes/stripe.js";
import { db } from "@workspace/db";
import { userSubscriptions } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { startPatrolBot }    from "./lib/moderation.js";
import { startLinkPatrol }    from "./lib/link-patrol.js";
import { startDiscoveryBot }  from "./lib/sports-discovery.js";
import { startSportsScanner } from "./lib/sports-scanner.js";
import { cdnHeaders }        from "./middleware/cdn-headers.js";
import { startContentRobot }        from "./lib/content-robot.js";
import { startBotScheduler }        from "./lib/bot-scheduler.js";
import { autoSeedIfSparse }         from "./lib/youtube-content-seeder.js";
import { startSelfHealingScheduler } from "./lib/self-healing/scheduler.js";
import { startHealthChecker }        from "./lib/health-checker.js";
import { alertServerStarted, alertMemoryPressure } from "./lib/alerting.js";

const app: Express = express();

// ── Trust proxy ───────────────────────────────────────────────────────────────
// Replit sits exactly one hop behind its own reverse proxy.
// `1` (not `true`) trusts only the nearest proxy, preventing spoofing via a
// crafted X-Forwarded-For header while still surfacing the real client IP.
// express-rate-limit also requires a numeric value — `true` triggers
// ERR_ERL_PERMISSIVE_TRUST_PROXY and breaks per-IP rate limiting.
app.set("trust proxy", 1);

// ── Security headers ──────────────────────────────────────────────────────────
// Applied before all other middleware so every response is covered.
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.removeHeader("X-Powered-By");
  res.setHeader("X-Content-Type-Options",    "nosniff");
  res.setHeader("X-Frame-Options",           "DENY");
  res.setHeader("X-XSS-Protection",          "1; mode=block");
  res.setHeader("Referrer-Policy",           "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy",        "camera=(), microphone=(), geolocation=()");
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});

// ── Gzip/Brotli compression ───────────────────────────────────────────────────
// Compresses all responses > 1 KB. Saves 60–85% bandwidth on JSON payloads.
// Node 24 handles Brotli natively; the `compression` package uses gzip by default
// and negotiates with the client's Accept-Encoding header.
app.use(compression({
  level:     6,          // Balanced CPU/ratio (0–9)
  threshold: 1024,       // Don't compress tiny responses < 1 KB
  filter:    (req, res) => {
    // Never compress server-sent events or streaming responses
    if (req.headers["accept"] === "text/event-stream") return false;
    return compression.filter(req, res);
  },
}));

// ── Global rate limiter ───────────────────────────────────────────────────────
// Protects against DDoS and quota exhaustion. Generous limits for real users.
// Per-IP: 300 req/min for general API, stricter for heavy search endpoints.
const globalLimiter = rateLimit({
  windowMs:         60_000,   // 1 minute window
  max:              300,       // 300 req/min per IP
  standardHeaders:  "draft-7",
  legacyHeaders:    false,
  message:          { error: "Too many requests — please wait a moment and retry." },
  skip:             (req) => req.path === "/api/healthz" || req.path === "/api/health/live",
});

// Stricter limiter for search and book lookup (external API quota protection)
const searchLimiter = rateLimit({
  windowMs:        60_000,
  max:             30,
  standardHeaders: "draft-7",
  legacyHeaders:   false,
  message:         { error: "Search rate limit reached — please wait 60 seconds." },
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
// ── CORS — allow Replit domains + localhost dev; reject unknown origins ────────
const _replitDomains = (process.env["REPLIT_DOMAINS"] ?? "")
  .split(",").map(d => d.trim()).filter(Boolean)
  .map(d => `https://${d}`);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // curl / server-to-server
    const ok =
      origin.endsWith(".replit.dev") ||
      origin.endsWith(".repl.co")    ||
      origin.endsWith(".replit.app") ||
      origin.startsWith("http://localhost") ||
      _replitDomains.includes(origin);
    cb(null, ok);
  },
  credentials: true,
}));

// ── Stripe webhook — MUST be registered BEFORE express.json() ─────────────────
// Stripe requires the raw Buffer body to verify the signature.
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req: Request, res: Response) => {
    const sig = req.headers["stripe-signature"];
    if (!sig) { res.status(400).json({ error: "Missing stripe-signature header" }); return; }
    const signature = Array.isArray(sig) ? sig[0]! : sig;
    try {
      await WebhookHandlers.processWebhook(req.body as Buffer, signature);

      // Parse and dispatch all relevant Stripe events
      try {
        type StripeEventObj = {
          // checkout.session.completed
          payment_status?: string;
          customer?: string;
          subscription?: string;
          metadata?: Record<string, string>;
          id?: string;
          // invoice.payment_succeeded / invoice.upcoming
          amount_paid?: number;
          currency?: string;
          period_end?: number;
          lines?: { data: Array<{ metadata?: Record<string, string>; plan?: { interval: string; interval_count: number } }> };
          // customer.subscription.*
          cancel_at_period_end?: boolean;
          current_period_end?: number;
          items?: { data: Array<{ price?: { unit_amount?: number }; metadata?: Record<string, string> }> };
          status?: string;
        };
        const event = JSON.parse((req.body as Buffer).toString()) as {
          type: string;
          data: { object: StripeEventObj };
        };
        const obj  = event.data.object;

        // Helper: look up our userId for a stripe customer/subscription
        const findUserId = async (stripeCustomerId?: string, stripeSubscriptionId?: string): Promise<string | undefined> => {
          if (stripeSubscriptionId) {
            const rows = await db.select({ userId: userSubscriptions.userId })
              .from(userSubscriptions)
              .where(eq(userSubscriptions.stripeSubscriptionId, stripeSubscriptionId))
              .limit(1);
            if (rows[0]) return rows[0].userId;
          }
          if (stripeCustomerId) {
            const rows = await db.select({ userId: userSubscriptions.userId })
              .from(userSubscriptions)
              .where(eq(userSubscriptions.stripeCustomerId, stripeCustomerId))
              .limit(1);
            if (rows[0]) return rows[0].userId;
          }
          return undefined;
        };

        // ── checkout.session.completed — initial subscription purchase ────────
        if (event.type === "checkout.session.completed") {
          const meta = obj.metadata ?? {};
          if (meta["userId"] && meta["planId"] && obj.payment_status === "paid") {
            await handlePaymentSuccess({
              userId:               meta["userId"],
              planId:               meta["planId"],
              durationDays:         parseInt(meta["durationDays"] ?? "30", 10),
              priceUsd:             parseFloat(meta["priceUsd"] ?? "10"),
              sessionId:            obj.id ?? "unknown",
              stripeCustomerId:     obj.customer ?? undefined,
              stripeSubscriptionId: obj.subscription ?? undefined,
              label:                "Initial payment",
            }).catch(err => logger.error({ err }, "handlePaymentSuccess failed"));
          }
        }

        // ── invoice.payment_succeeded — auto-renewal charge succeeded ─────────
        else if (event.type === "invoice.payment_succeeded") {
          // Only handle renewal invoices (billing_reason = subscription_cycle), not the first payment
          const billingReason = (obj as Record<string, unknown>)["billing_reason"] as string | undefined;
          if (billingReason === "subscription_cycle") {
            const subscriptionId = (obj as Record<string, unknown>)["subscription"] as string | undefined;
            const customerId     = (obj as Record<string, unknown>)["customer"] as string | undefined;
            const userId         = await findUserId(customerId, subscriptionId);
            const meta           = obj.lines?.data?.[0]?.metadata ?? {};
            const planId         = meta["planId"] ?? "monthly";
            const durationDays   = parseInt(meta["durationDays"] ?? "30", 10);
            const amountPaid     = (obj.amount_paid ?? 0) / 100; // in USD

            if (userId) {
              await handleRenewal({
                userId, planId, durationDays,
                priceUsd:  amountPaid,
                invoiceId: obj.id ?? "unknown",
              }).catch(err => logger.error({ err }, "handleRenewal failed"));
            } else {
              logger.warn({ subscriptionId, customerId }, "invoice.payment_succeeded — userId not found in DB");
            }
          }
        }

        // ── invoice.upcoming — fires 24–72h before renewal ────────────────────
        else if (event.type === "invoice.upcoming") {
          const subscriptionId = (obj as Record<string, unknown>)["subscription"] as string | undefined;
          const customerId     = (obj as Record<string, unknown>)["customer"] as string | undefined;
          const periodEnd      = (obj as Record<string, unknown>)["period_end"] as number | undefined;
          const userId         = await findUserId(customerId, subscriptionId);
          const meta           = obj.lines?.data?.[0]?.metadata ?? {};
          const planId         = meta["planId"] ?? "monthly";
          const amountDue      = ((obj as Record<string, unknown>)["amount_due"] as number | undefined ?? 0) / 100;

          if (userId && subscriptionId && periodEnd) {
            await handleUpcomingRenewal({
              userId, subscriptionId, planId,
              priceUsd:         amountDue,
              renewalTimestamp: periodEnd,
            }).catch(err => logger.error({ err }, "handleUpcomingRenewal failed"));
          }
        }

        // ── customer.subscription.deleted — subscription fully cancelled ──────
        else if (event.type === "customer.subscription.deleted") {
          const subscriptionId = obj.id;
          const customerId     = obj.customer ?? undefined;
          const userId         = await findUserId(
            typeof customerId === "string" ? customerId : undefined,
            subscriptionId,
          );
          if (userId) {
            await db.update(userSubscriptions)
              .set({ status: "cancelled", autoRenewalEnabled: false, updatedAt: new Date() })
              .where(eq(userSubscriptions.userId, userId));
            logger.info({ userId, subscriptionId }, "Subscription cancelled via webhook");
          }
        }

        // ── customer.subscription.updated — catches cancel_at_period_end flips ─
        else if (event.type === "customer.subscription.updated") {
          const subscriptionId    = obj.id;
          const customerId        = obj.customer ?? undefined;
          const cancelAtPeriodEnd = obj.cancel_at_period_end ?? false;
          const userId            = await findUserId(
            typeof customerId === "string" ? customerId : undefined,
            subscriptionId,
          );
          if (userId) {
            await db.update(userSubscriptions)
              .set({
                cancelAtPeriodEnd,
                autoRenewalEnabled: !cancelAtPeriodEnd,
                updatedAt:          new Date(),
              })
              .where(eq(userSubscriptions.userId, userId));
          }
        }

      } catch (parseErr) {
        logger.warn({ parseErr }, "Stripe webhook event handler non-fatal error");
      }

      res.status(200).json({ received: true });
    } catch (err) {
      logger.error({ err }, "Stripe webhook processing failed");
      res.status(400).json({ error: "Webhook processing failed" });
    }
  }
);

app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: true, limit: "256kb" }));

// Rate limiting — global then route-specific
app.use("/api", globalLimiter);
app.use("/api/videos/search", searchLimiter);
app.use("/api/books/search",  searchLimiter);

// CDN-compatible cache headers on all GET responses (ETag, Cache-Control, SWR)
app.use(cdnHeaders());

app.use("/api", router);

// Start the AI moderation patrol bot on server init
startPatrolBot();

// Start the 24/7 self-healing link patrol + sports discovery bots
startLinkPatrol();
startDiscoveryBot();

// Start the Multi-Bot Sports Scanner (4 parallel crawler bots, 30 s cycle)
startSportsScanner();

// Start the autonomous content management robot
// (fetches IPTV channels + Archive.org movies, validates all links every 30min)
startContentRobot();

// Start the Media Bot scheduler
// (Movie/Drama/Clip/Live: every 2m | TMDB/Archive: every 30m | YtScraper: 60m)
startBotScheduler();

// Auto-seed content on startup if media_library is sparse.
// Runs 5 s after boot to let DB pool settle. Uses YouTube Data API to discover
// hundreds of Pakistani dramas and Hindi/Urdu movies. No-ops if already seeded.
setTimeout(() => { void autoSeedIfSparse(200); }, 5_000);

// Start the Health Monitor — probes all registered servers every 2 min
// and auto-fails over to backup when the primary has 3 consecutive failures
startHealthChecker();

// Start the Self-Healing Scheduler
// (YouTube video health checks every 10min, app route pings every 2min)
startSelfHealingScheduler();

// ── Startup alert — confirms recovery after any crash ─────────────────────────
// Fires 10 s after boot (let server settle first).
// If ALERT_WEBHOOK_URL is set, you'll receive a notification every time
// the process restarts — which means you know instantly if it crashed.
setTimeout(() => alertServerStarted(), 10_000);

// ── Memory watchdog — alert if heap > 80% ────────────────────────────────────
// Runs every 5 minutes. Alerts once per pressure event (5-min cooldown).
setInterval(() => {
  const mem = process.memoryUsage();
  const usedMB  = parseFloat((mem.heapUsed  / 1_048_576).toFixed(1));
  const totalMB = parseFloat((mem.heapTotal / 1_048_576).toFixed(1));
  if (usedMB / totalMB > 0.80) {
    alertMemoryPressure(usedMB, totalMB);
  }
}, 5 * 60 * 1_000);

export default app;
