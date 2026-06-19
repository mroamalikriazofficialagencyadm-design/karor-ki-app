/**
 * Admin Control API — /api/admin/*
 *
 * All routes require X-Admin-Secret header matching ADMIN_SECRET env var.
 *
 * GET  /api/admin/stats     — aggregate overview (users, revenue, bots, health)
 * GET  /api/admin/users     — paginated user list with search
 * POST /api/admin/command   — smart command interpreter terminal
 */
import { Router, type Request, type Response, type IRouter } from "express";
import { pool, db } from "@workspace/db";
import {
  profiles,
  adminWallet,
  adminTransactions,
  adminActivityLog,
} from "@workspace/db/schema";
import { desc, ilike, or, count, sql } from "drizzle-orm";
import os from "node:os";
import { getUncachableStripeClient } from "../lib/stripeClient.js";

const router: IRouter = Router();

// ── Auth guard ────────────────────────────────────────────────────────────────
function requireAdmin(req: Request, res: Response): boolean {
  const secret = req.headers["x-admin-secret"];
  const env    = process.env["ADMIN_SECRET"];
  if (!env || secret !== env) {
    res.status(401).json({ error: "Unauthorized — invalid admin secret" });
    return false;
  }
  return true;
}

// ── GET /api/admin/stats ──────────────────────────────────────────────────────
router.get("/admin/stats", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  try {
    // User count
    const [userRow] = await db.select({ total: count() }).from(profiles);
    const totalUsers = Number(userRow?.total ?? 0);

    // Wallet stats
    const [wallet] = await db.select().from(adminWallet).limit(1);

    // Transaction count (last 30 days)
    const [txnRow] = await db
      .select({ total: count() })
      .from(adminTransactions)
      .where(sql`created_at >= NOW() - INTERVAL '30 days'`);
    const recentTxns = Number(txnRow?.total ?? 0);

    // Recent activity (last 5 entries)
    const recentActivity = await db
      .select()
      .from(adminActivityLog)
      .orderBy(desc(adminActivityLog.createdAt))
      .limit(5);

    // Active bots (from bot_config table via raw SQL)
    let activeBots = 0;
    try {
      const botRes = await pool.query(
        "SELECT COUNT(*) AS cnt FROM bot_config WHERE enabled = true"
      );
      activeBots = Number(botRes.rows[0]?.cnt ?? 0);
    } catch { /* bot_config may not exist */ }

    // Active subscriptions via raw SQL (table may exist)
    let activeSubscriptions = 0;
    try {
      const subRes = await pool.query(
        "SELECT COUNT(*) AS cnt FROM user_subscriptions WHERE status = 'active' AND expires_at > NOW()"
      );
      activeSubscriptions = Number(subRes.rows[0]?.cnt ?? 0);
    } catch { /* table may not exist */ }

    // Server vitals
    const memUsed = process.memoryUsage();
    const uptime  = process.uptime();

    res.json({
      users: {
        total: totalUsers,
        activeSubscriptions,
      },
      wallet: {
        totalEarnings:     wallet?.totalEarningsUsd     ?? "0.00",
        availableBalance:  wallet?.availableBalanceUsd  ?? "0.00",
        pendingWithdrawal: wallet?.pendingWithdrawalUsd ?? "0.00",
        totalWithdrawn:    wallet?.totalWithdrawnUsd    ?? "0.00",
      },
      bots: {
        active: activeBots,
      },
      transactions: {
        last30Days: recentTxns,
      },
      server: {
        uptimeSeconds: Math.floor(uptime),
        uptimeHuman:   formatUptime(uptime),
        memHeapUsedMb: Math.round(memUsed.heapUsed / 1024 / 1024),
        memRssMb:      Math.round(memUsed.rss       / 1024 / 1024),
        cpuCores:      os.cpus().length,
        nodeVersion:   process.version,
      },
      recentActivity,
    });
  } catch (err) {
    req.log.error({ err }, "admin/stats failed");
    res.status(500).json({ error: "Failed to fetch stats" });
  }
});

// ── GET /api/admin/stripe-transactions ───────────────────────────────────────
router.get("/admin/stripe-transactions", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  try {
    const stripe = await getUncachableStripeClient();

    // Fetch recent checkout sessions from Stripe (includes status + metadata)
    const sessions = await stripe.checkout.sessions.list({
      limit: 20,
      expand: ["data.payment_intent"],
    });

    // Load our own DB transactions for cross-reference
    const dbTxns = await db
      .select()
      .from(adminTransactions)
      .orderBy(desc(adminTransactions.createdAt))
      .limit(50);

    // Build a lookup set from references we've already logged
    const dbRefSet = new Set(dbTxns.map(t => t.reference ?? ""));

    const items = sessions.data.map(session => {
      const amountTotal = session.amount_total != null
        ? (session.amount_total / 100).toFixed(2)
        : null;
      const piId = typeof session.payment_intent === "string"
        ? session.payment_intent
        : (session.payment_intent as { id?: string } | null)?.id ?? null;

      return {
        sessionId:    session.id,
        paymentIntent: piId,
        status:       session.status,           // "open" | "complete" | "expired"
        paymentStatus: session.payment_status, // "paid" | "unpaid" | "no_payment_required"
        amountUsd:    amountTotal,
        currency:     session.currency?.toUpperCase() ?? "USD",
        customerEmail: session.customer_details?.email ?? null,
        planId:       session.metadata?.["planId"] ?? null,
        userId:       session.metadata?.["userId"] ?? null,
        createdAt:    new Date(session.created * 1000).toISOString(),
        // true = our webhook already processed this session and credited wallet
        syncedToDb:   dbRefSet.has(session.id) || (piId != null && dbRefSet.has(piId)),
      };
    });

    // Also send the 5 most recent DB subscription transactions
    const recentDbTxns = dbTxns
      .filter(t => t.type === "subscription")
      .slice(0, 5)
      .map(t => ({
        id:          t.id,
        amountUsd:   t.amountUsd,
        description: t.description,
        reference:   t.reference,
        createdAt:   t.createdAt,
      }));

    res.json({ stripeTransactions: items, dbTransactions: recentDbTxns });
  } catch (err) {
    req.log.error({ err }, "admin/stripe-transactions failed");
    res.status(500).json({ error: "Could not fetch Stripe transactions" });
  }
});

// ── GET /api/admin/users?page=1&q=search ─────────────────────────────────────
router.get("/admin/users", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const page     = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10));
  const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query["pageSize"] ?? "20"), 10)));
  const q        = String(req.query["q"] ?? "").trim();
  const offset   = (page - 1) * pageSize;

  try {
    // Build where clause
    const whereClause = q
      ? or(
          ilike(profiles.identifier, `%${q}%`),
          ilike(profiles.displayName, `%${q}%`),
          ilike(profiles.provider, `%${q}%`),
        )
      : undefined;

    const [totalRow] = whereClause
      ? await db.select({ total: count() }).from(profiles).where(whereClause)
      : await db.select({ total: count() }).from(profiles);

    const total     = Number(totalRow?.total ?? 0);
    const pages     = Math.ceil(total / pageSize);

    const rows = whereClause
      ? await db.select().from(profiles).where(whereClause).orderBy(desc(profiles.createdAt)).limit(pageSize).offset(offset)
      : await db.select().from(profiles).orderBy(desc(profiles.createdAt)).limit(pageSize).offset(offset);

    // Optionally enrich with subscription status
    const userIds = rows.map(r => r.id);
    const subMap: Record<string, { status: string; planId: string; expiresAt: string }> = {};
    if (userIds.length > 0) {
      try {
        const placeholders = userIds.map((_, i) => `$${i + 1}`).join(", ");
        const subRes = await pool.query(
          `SELECT user_id, status, plan_id, expires_at FROM user_subscriptions WHERE user_id IN (${placeholders})`,
          userIds,
        );
        for (const row of subRes.rows) {
          subMap[row.user_id] = {
            status:    row.status,
            planId:    row.plan_id,
            expiresAt: row.expires_at,
          };
        }
      } catch { /* subscriptions table may not exist */ }
    }

    const users = rows.map(r => ({
      ...r,
      subscription: subMap[r.id] ?? null,
    }));

    res.json({ users, total, page, pages, pageSize });
  } catch (err) {
    req.log.error({ err }, "admin/users failed");
    res.status(500).json({ error: "Failed to fetch users" });
  }
});

// ── POST /api/admin/command ───────────────────────────────────────────────────
router.post("/admin/command", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const { command } = req.body as { command?: string };
  if (!command || typeof command !== "string" || !command.trim()) {
    res.status(400).json({ error: "command is required" });
    return;
  }

  const cmd = command.trim().toLowerCase();

  try {
    const result = await interpretCommand(cmd, req);
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "admin/command failed");
    res.status(500).json({
      status:   "error",
      message:  "Command interpreter encountered an error.",
      action:   null,
    });
  }
});

// ── Command interpreter ───────────────────────────────────────────────────────

interface CommandResult {
  status:   "success" | "info" | "action" | "error";
  message:  string;
  data?:    unknown;
  action?:  string | null;
  link?:    string;
}

async function interpretCommand(cmd: string, req: Request): Promise<CommandResult> {

  // ── Stats / Overview ──────────────────────────────────────────────────────
  if (/\b(stats|overview|summary|dashboard|numbers)\b/.test(cmd)) {
    const [userRow] = await db.select({ total: count() }).from(profiles);
    const [wallet]  = await db.select().from(adminWallet).limit(1);
    let activeSubs = 0;
    try {
      const r = await pool.query("SELECT COUNT(*) AS cnt FROM user_subscriptions WHERE status='active' AND expires_at>NOW()");
      activeSubs = Number(r.rows[0]?.cnt ?? 0);
    } catch { /* ignore */ }
    return {
      status:  "success",
      message: `📊 **Platform Overview**\n• Total Users: ${userRow?.total ?? 0}\n• Active VIP Subscribers: ${activeSubs}\n• Total Earnings: $${wallet?.totalEarningsUsd ?? "0.00"}\n• Available Balance: $${wallet?.availableBalanceUsd ?? "0.00"}`,
      action:  null,
    };
  }

  // ── User count ────────────────────────────────────────────────────────────
  if (/\b(user|users|member|members|account)\b/.test(cmd) && /\b(count|how many|total|list|show)\b/.test(cmd)) {
    const [row] = await db.select({ total: count() }).from(profiles);
    return {
      status:  "success",
      message: `👥 There are currently **${row?.total ?? 0}** registered users on the platform.`,
      action:  "navigate",
      link:    "/admin/users",
    };
  }

  // ── Wallet / Earnings ─────────────────────────────────────────────────────
  if (/\b(wallet|earnings|revenue|balance|money|withdraw|payout|income)\b/.test(cmd)) {
    const [wallet] = await db.select().from(adminWallet).limit(1);
    return {
      status:  "success",
      message: `💰 **Admin Wallet**\n• Total Earnings: $${wallet?.totalEarningsUsd ?? "0.00"}\n• Available: $${wallet?.availableBalanceUsd ?? "0.00"}\n• Pending Withdrawal: $${wallet?.pendingWithdrawalUsd ?? "0.00"}\n• Total Withdrawn: $${wallet?.totalWithdrawnUsd ?? "0.00"}`,
      action:  "navigate",
      link:    "/admin/wallet",
    };
  }

  // ── Bot status ────────────────────────────────────────────────────────────
  if (/\b(bot|bots|robot|automation|automated)\b/.test(cmd)) {
    let botInfo = "Bot configuration not available.";
    try {
      const r = await pool.query("SELECT section, enabled, last_run_at FROM bot_config ORDER BY section");
      if (r.rows.length > 0) {
        botInfo = r.rows.map((b: { section: string; enabled: boolean; last_run_at: string | null }) =>
          `• ${b.section}: ${b.enabled ? "✅ Active" : "⏸ Paused"} — Last run: ${b.last_run_at ? new Date(b.last_run_at).toLocaleString() : "Never"}`
        ).join("\n");
      }
    } catch { /* ignore */ }
    return {
      status:  "success",
      message: `🤖 **Bot Status**\n${botInfo}`,
      action:  "navigate",
      link:    "/admin/bots",
    };
  }

  // ── Server health ─────────────────────────────────────────────────────────
  if (/\b(server|health|memory|cpu|uptime|performance|infra)\b/.test(cmd)) {
    const mem = process.memoryUsage();
    const up  = formatUptime(process.uptime());
    return {
      status:  "success",
      message: `🖥️ **Server Status**\n• Uptime: ${up}\n• Memory (Heap): ${Math.round(mem.heapUsed / 1024 / 1024)} MB / ${Math.round(mem.heapTotal / 1024 / 1024)} MB\n• RSS: ${Math.round(mem.rss / 1024 / 1024)} MB\n• Node.js: ${process.version}\n• CPU Cores: ${os.cpus().length}`,
      action:  "navigate",
      link:    "/admin/health",
    };
  }

  // ── Content management ────────────────────────────────────────────────────
  if (/\b(content|video|movie|drama|clip|add|upload|media)\b/.test(cmd)) {
    let count2 = 0;
    try {
      const r = await pool.query("SELECT COUNT(*) AS cnt FROM media_library WHERE is_active=true");
      count2 = Number(r.rows[0]?.cnt ?? 0);
    } catch { /* ignore */ }
    return {
      status:  "action",
      message: `🎬 **Content Manager**\n• ${count2} active media items in the library.\n\nUse the Content panel to add/edit/delete movies, dramas, and short clips.`,
      action:  "navigate",
      link:    "/admin/content",
    };
  }

  // ── Subscription / VIP ───────────────────────────────────────────────────
  if (/\b(subscription|vip|plan|package|price|pricing)\b/.test(cmd)) {
    let activeSubs = 0;
    try {
      const r = await pool.query("SELECT COUNT(*) AS cnt FROM user_subscriptions WHERE status='active' AND expires_at>NOW()");
      activeSubs = Number(r.rows[0]?.cnt ?? 0);
    } catch { /* ignore */ }
    return {
      status:  "info",
      message: `👑 **VIP Subscriptions**\n• Active VIP users: ${activeSubs}\n\nAvailable plans: Monthly ($10), Quarterly ($27), Annual ($105).\n\nTo change pricing, update the SUBSCRIPTION_PLANS constant in the subscriptions schema and restart the API server.`,
      action:  null,
    };
  }

  // ── Grant VIP to user ────────────────────────────────────────────────────
  if (/grant.+vip|vip.+grant|make.+vip|give.+vip/.test(cmd)) {
    return {
      status:  "info",
      message: `👑 **Grant VIP Access**\n\nTo grant VIP to a specific user:\n1. Go to User Management → find the user\n2. Copy their User ID\n3. Call: POST /api/subscriptions/grant with the userId and planId\n\nOr use the Users panel to manage subscriptions directly.`,
      action:  "navigate",
      link:    "/admin/users",
    };
  }

  // ── Help ─────────────────────────────────────────────────────────────────
  if (/\b(help|commands|what can|what do|options)\b/.test(cmd)) {
    return {
      status:  "info",
      message: `🛠️ **Admin Command Terminal — Available Commands**\n\n• **show stats** — platform overview\n• **show users** — user count & management\n• **show wallet** / **earnings** — financial dashboard\n• **bot status** — background automation status\n• **server health** — performance & uptime\n• **content** / **add video** — media management\n• **subscription / vip plans** — pricing info\n• **grant vip [user]** — activate VIP access\n• **show transactions** — recent payments`,
      action:  null,
    };
  }

  // ── Transactions ─────────────────────────────────────────────────────────
  if (/\b(transaction|payment|purchase|order)\b/.test(cmd)) {
    const txns = await db
      .select()
      .from(adminTransactions)
      .orderBy(desc(adminTransactions.createdAt))
      .limit(5);
    const list = txns.length > 0
      ? txns.map(t => `• $${t.amountUsd} — ${t.description} (${new Date(t.createdAt).toLocaleDateString()})`).join("\n")
      : "No transactions yet.";
    return {
      status:  "success",
      message: `💳 **Recent Transactions**\n${list}`,
      action:  "navigate",
      link:    "/admin/wallet",
    };
  }

  // ── Default: not recognised ───────────────────────────────────────────────
  return {
    status:  "info",
    message: `🤔 I didn't recognise that command. Try:\n• **show stats** — platform overview\n• **show wallet** — earnings\n• **bot status** — automation\n• **server health** — performance\n• **show users** — user database\n• **help** — all commands`,
    action:  null,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  parts.push(`${m}m`);
  return parts.join(" ");
}

export default router;
