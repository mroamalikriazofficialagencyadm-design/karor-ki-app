import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import compression from "compression";
import { rateLimit } from "express-rate-limit";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { WebhookHandlers } from "./lib/webhookHandlers.js";
import { handlePaymentSuccess } from "./routes/stripe.js";
import { startPatrolBot }    from "./lib/moderation.js";
import { startLinkPatrol }    from "./lib/link-patrol.js";
import { startDiscoveryBot }  from "./lib/sports-discovery.js";
import { startSportsScanner } from "./lib/sports-scanner.js";
import { cdnHeaders }        from "./middleware/cdn-headers.js";
import { startContentRobot }        from "./lib/content-robot.js";
import { startBotScheduler }        from "./lib/bot-scheduler.js";
import { startSelfHealingScheduler } from "./lib/self-healing/scheduler.js";
import { alertServerStarted, alertMemoryPressure } from "./lib/alerting.js";

const app: Express = express();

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
app.use(cors());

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

      // After sync: handle checkout.session.completed for VIP grants
      try {
        const event = JSON.parse((req.body as Buffer).toString()) as {
          type: string;
          data: { object: {
            metadata?: { userId?: string; planId?: string; durationDays?: string; priceUsd?: string };
            id?: string;
            payment_status?: string;
          }};
        };
        if (event.type === "checkout.session.completed") {
          const s    = event.data.object;
          const meta = s.metadata ?? {};
          if (meta.userId && meta.planId && s.payment_status === "paid") {
            await handlePaymentSuccess({
              userId:      meta.userId,
              planId:      meta.planId,
              durationDays: parseInt(meta.durationDays ?? "30", 10),
              priceUsd:    parseFloat(meta.priceUsd ?? "10"),
              sessionId:   s.id ?? "unknown",
            }).catch(err => logger.error({ err }, "handlePaymentSuccess failed"));
          }
        }
      } catch { /* non-fatal parse error */ }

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
// (Movie/Drama: every 24h, Clips: every 6h, Live: every 30m)
startBotScheduler();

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
