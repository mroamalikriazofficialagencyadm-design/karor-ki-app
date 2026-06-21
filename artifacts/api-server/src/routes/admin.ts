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
  siteSettings,
  adminNotifications,
} from "@workspace/db/schema";
import { mediaLibrary } from "@workspace/db";
import { desc, ilike, or, count, sql, eq } from "drizzle-orm";
import os from "node:os";
import { getUncachableStripeClient } from "../lib/stripeClient.js";
import { fireNotification } from "../lib/notify.js";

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

    // Enrich with lock status
    const lockedMap: Record<string, boolean> = {};
    if (userIds.length > 0) {
      try {
        const placeholders2 = userIds.map((_, i) => `$${i + 1}`).join(", ");
        const lockRes = await pool.query(
          `SELECT id, is_locked FROM profiles WHERE id IN (${placeholders2})`,
          userIds,
        );
        for (const row of lockRes.rows) {
          lockedMap[row.id] = row.is_locked ?? false;
        }
      } catch { /* ok */ }
    }

    const users = rows.map(r => ({
      ...r,
      isLocked:     lockedMap[r.id] ?? false,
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

// ── GET /api/admin/settings ───────────────────────────────────────────────────
router.get("/admin/settings", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const rows = await db.select().from(siteSettings).orderBy(siteSettings.key);
    const map: Record<string, string> = {};
    for (const r of rows) map[r.key] = r.value;
    res.json({ settings: map });
  } catch (err) {
    req.log.error({ err }, "admin/settings GET failed");
    res.status(500).json({ error: "Failed to fetch settings" });
  }
});

// ── PUT /api/admin/settings ───────────────────────────────────────────────────
router.put("/admin/settings", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const updates = req.body as Record<string, string>;
  if (!updates || typeof updates !== "object") {
    res.status(400).json({ error: "Body must be a key/value object" }); return;
  }
  try {
    for (const [key, value] of Object.entries(updates)) {
      if (typeof key !== "string" || typeof value !== "string") continue;
      await db.insert(siteSettings)
        .values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } });
    }
    res.json({ ok: true, updated: Object.keys(updates).length });
  } catch (err) {
    req.log.error({ err }, "admin/settings PUT failed");
    res.status(500).json({ error: "Failed to save settings" });
  }
});

// ── GET /api/admin/notifications ──────────────────────────────────────────────
router.get("/admin/notifications", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const rows = await db
      .select()
      .from(adminNotifications)
      .orderBy(desc(adminNotifications.createdAt))
      .limit(50);
    const unreadCount = rows.filter(r => !r.isRead).length;
    res.json({ notifications: rows, unreadCount });
  } catch (err) {
    req.log.error({ err }, "admin/notifications failed");
    res.status(500).json({ error: "Failed to fetch notifications" });
  }
});

// ── POST /api/admin/notifications/read-all ────────────────────────────────────
router.post("/admin/notifications/read-all", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    await pool.query("UPDATE admin_notifications SET is_read = TRUE WHERE is_read = FALSE");
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "admin/notifications/read-all failed");
    res.status(500).json({ error: "Failed to mark notifications read" });
  }
});

// ── POST /api/admin/users/:id/ban ────────────────────────────────────────────
router.post("/admin/users/:id/ban", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  const { reason = "Admin action", isPermanent = false } = req.body as {
    reason?: string; isPermanent?: boolean;
  };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    await pool.query(
      `INSERT INTO banned_users (user_id, reason, is_permanent, banned_by)
       VALUES ($1, $2, $3, 'admin')
       ON CONFLICT (user_id) DO UPDATE
         SET reason = EXCLUDED.reason,
             is_permanent = EXCLUDED.is_permanent,
             banned_by = 'admin',
             banned_at = NOW()`,
      [userId, reason, isPermanent],
    );
    void fireNotification("ban", `🚫 User Banned`, `User ${userId.slice(0, 12)}… — ${reason}`, { userId, reason });
    res.json({ ok: true, banned: true });
  } catch (err) {
    req.log.error({ err }, "admin/users ban failed");
    res.status(500).json({ error: "Failed to ban user" });
  }
});

// ── DELETE /api/admin/users/:id/ban ──────────────────────────────────────────
router.delete("/admin/users/:id/ban", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    await pool.query("DELETE FROM banned_users WHERE user_id = $1", [userId]);
    res.json({ ok: true, unbanned: true });
  } catch (err) {
    req.log.error({ err }, "admin/users unban failed");
    res.status(500).json({ error: "Failed to unban user" });
  }
});

// ── POST /api/admin/users/:id/vip ────────────────────────────────────────────
router.post("/admin/users/:id/vip", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  const { planId = "monthly", days = 30 } = req.body as { planId?: string; days?: number };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await pool.query(
      `INSERT INTO user_subscriptions
         (user_id, plan_id, status, expires_at, auto_renewal_enabled, started_at, updated_at)
       VALUES ($1, $2, 'active', $3, false, NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE
         SET plan_id = EXCLUDED.plan_id,
             status = 'active',
             expires_at = EXCLUDED.expires_at,
             updated_at = NOW()`,
      [userId, planId, expiresAt],
    );
    void fireNotification("system", `👑 VIP Granted Manually`, `User ${userId.slice(0, 12)}… → ${planId} for ${days} days`, { userId, planId, days });
    res.json({ ok: true, vipGranted: true, expiresAt });
  } catch (err) {
    req.log.error({ err }, "admin/users grant-vip failed");
    res.status(500).json({ error: "Failed to grant VIP" });
  }
});

// ── DELETE /api/admin/users/:id/vip ──────────────────────────────────────────
router.delete("/admin/users/:id/vip", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    await pool.query(
      `UPDATE user_subscriptions SET status = 'cancelled', updated_at = NOW()
       WHERE user_id = $1`,
      [userId],
    );
    res.json({ ok: true, vipRevoked: true });
  } catch (err) {
    req.log.error({ err }, "admin/users revoke-vip failed");
    res.status(500).json({ error: "Failed to revoke VIP" });
  }
});

// ── POST /api/admin/users/:id/lock ───────────────────────────────────────────
router.post("/admin/users/:id/lock", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    await pool.query("UPDATE profiles SET is_locked = true WHERE id = $1", [userId]);
    void fireNotification("system", "🔒 User Locked", `User ${userId.slice(0, 12)}… locked from premium features`, { userId });
    res.json({ ok: true, isLocked: true });
  } catch (err) {
    req.log.error({ err }, "admin/users lock failed");
    res.status(500).json({ error: "Failed to lock user" });
  }
});

// ── DELETE /api/admin/users/:id/lock ─────────────────────────────────────────
router.delete("/admin/users/:id/lock", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    await pool.query("UPDATE profiles SET is_locked = false WHERE id = $1", [userId]);
    res.json({ ok: true, isLocked: false });
  } catch (err) {
    req.log.error({ err }, "admin/users unlock failed");
    res.status(500).json({ error: "Failed to unlock user" });
  }
});

// ── GET /api/admin/droplets ───────────────────────────────────────────────────
router.get("/admin/droplets", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const token = process.env["DO_API_TOKEN"];
  if (!token) {
    res.status(503).json({ error: "DO_API_TOKEN not configured", hint: "Add DO_API_TOKEN to your environment secrets" });
    return;
  }
  try {
    const doRes = await fetch("https://api.digitalocean.com/v2/droplets?per_page=50", {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
    if (!doRes.ok) {
      const txt = await doRes.text();
      res.status(doRes.status).json({ error: "DigitalOcean API error", detail: txt });
      return;
    }
    const data = await doRes.json() as { droplets: unknown[] };
    res.json({ droplets: data.droplets ?? [] });
  } catch (err) {
    req.log.error({ err }, "admin/droplets failed");
    res.status(500).json({ error: "Failed to fetch droplets" });
  }
});

// ── POST /api/admin/droplets/:id/action ──────────────────────────────────────
router.post("/admin/droplets/:id/action", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const token    = process.env["DO_API_TOKEN"];
  const dropletId = req.params["id"];
  const { type } = req.body as { type?: string };
  if (!token) { res.status(503).json({ error: "DO_API_TOKEN not configured" }); return; }
  if (!dropletId || !type) { res.status(400).json({ error: "dropletId and type required" }); return; }
  const allowed = ["power_on", "power_off", "reboot", "shutdown"];
  if (!allowed.includes(type)) { res.status(400).json({ error: `type must be one of: ${allowed.join(", ")}` }); return; }
  try {
    const doRes = await fetch(`https://api.digitalocean.com/v2/droplets/${dropletId}/actions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    const data = await doRes.json() as { action?: unknown };
    void fireNotification("system", `⚡ Droplet Action: ${type}`, `Droplet ${dropletId} → ${type}`, { dropletId, type });
    res.json({ ok: true, action: data.action });
  } catch (err) {
    req.log.error({ err }, "admin/droplets action failed");
    res.status(500).json({ error: "Failed to execute droplet action" });
  }
});

// ── GET /api/admin/users/:id/status ──────────────────────────────────────────
router.get("/admin/users/:id/status", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  try {
    const banRow  = await pool.query("SELECT * FROM banned_users WHERE user_id = $1", [userId]);
    const vipRow  = await pool.query("SELECT * FROM user_subscriptions WHERE user_id = $1", [userId]);
    res.json({
      isBanned: (banRow.rowCount ?? 0) > 0,
      ban:      banRow.rows[0] ?? null,
      vip:      vipRow.rows[0] ?? null,
    });
  } catch (err) {
    req.log.error({ err }, "admin/users status failed");
    res.status(500).json({ error: "Failed to fetch user status" });
  }
});

// ── GET /api/admin/resource-limits ───────────────────────────────────────────
router.get("/admin/resource-limits", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    // DB size
    const dbRes   = await pool.query("SELECT pg_database_size(current_database()) AS bytes");
    const dbBytes = Number(dbRes.rows[0]?.bytes ?? 0);
    const dbMB    = parseFloat((dbBytes / 1_048_576).toFixed(2));
    const dbPct   = Math.round((dbMB / 500) * 100);

    // Row counts + content breakdown
    let mediaRows = 0, profileRows = 0, botLogRows = 0;
    let drama = 0, movie = 0, clip = 0;
    let runsToday = 0, itemsToday = 0;
    try {
      const [mRes, pRes, bRes, typeRes, todayRes] = await Promise.all([
        pool.query("SELECT COUNT(*) AS cnt FROM media_library WHERE is_active = true"),
        pool.query("SELECT COUNT(*) AS cnt FROM profiles"),
        pool.query("SELECT COUNT(*) AS cnt FROM bot_run_log"),
        pool.query("SELECT section, COUNT(*) AS cnt FROM media_library WHERE is_active = true GROUP BY section"),
        pool.query("SELECT COUNT(*) AS runs, COALESCE(SUM(items_added),0) AS items FROM bot_run_log WHERE ran_at >= NOW() - INTERVAL '24 hours'"),
      ]);
      mediaRows   = Number(mRes.rows[0]?.cnt ?? 0);
      profileRows = Number(pRes.rows[0]?.cnt ?? 0);
      botLogRows  = Number(bRes.rows[0]?.cnt ?? 0);
      runsToday   = Number(todayRes.rows[0]?.runs  ?? 0);
      itemsToday  = Number(todayRes.rows[0]?.items ?? 0);
      for (const row of typeRes.rows) {
        if      (row.section === "drama") drama = Number(row.cnt);
        else if (row.section === "movie") movie = Number(row.cnt);
        else if (row.section === "clip")  clip  = Number(row.cnt);
      }
    } catch { /* non-fatal */ }

    // Memory
    const mem    = process.memoryUsage();
    const memMB  = parseFloat((mem.rss / 1_048_576).toFixed(1));
    const memPct = Math.round((memMB / 512) * 100);

    // YouTube quota estimate: each bot run fires ~30 search queries (100 units each) + 1 unit/item
    const estQuota  = Math.min(10000, runsToday * 30 * 100 + itemsToday);
    const quotaPct  = Math.round((estQuota / 10000) * 100);

    // Build alerts
    type AlertLevel = "info" | "warning" | "critical";
    const alerts: Array<{ level: AlertLevel; resource: string; message: string; estimatedCost: string }> = [];

    if (dbPct >= 90)   alerts.push({ level: "critical", resource: "Database",          message: `${dbMB} MB used — ${dbPct}% of 500 MB free limit. Upgrade now.`,            estimatedCost: "$25/mo — Supabase Pro" });
    else if (dbPct >= 70) alerts.push({ level: "warning",  resource: "Database",       message: `${dbMB} MB used — ${dbPct}% of 500 MB. Plan for upgrade soon.`,              estimatedCost: "$25/mo if needed" });

    if (memPct >= 90)  alerts.push({ level: "critical", resource: "Server Memory",      message: `${memMB} MB RSS — ${memPct}% of 512 MB. Risk of OOM crash.`,               estimatedCost: "$7–$20/mo for upgrade" });
    else if (memPct >= 70) alerts.push({ level: "warning", resource: "Server Memory",  message: `${memMB} MB RSS — ${memPct}% of 512 MB. Monitor closely.`,                  estimatedCost: "$7–$20/mo if needed" });

    if (quotaPct >= 90)  alerts.push({ level: "critical", resource: "YouTube Quota",   message: `~${estQuota} of 10,000 units used today. Searches may fail.`,                estimatedCost: "Free — register 2nd API project" });
    else if (quotaPct >= 70) alerts.push({ level: "warning", resource: "YouTube Quota",message: `~${estQuota} of 10,000 units used today. Approaching limit.`,               estimatedCost: "Free — register 2nd API project" });

    const overallLevel = alerts.some(a => a.level === "critical") ? "red"
      : alerts.some(a => a.level === "warning") ? "yellow" : "green";

    const estimatedMonthlyCost =
      overallLevel === "red"    ? "$7–$50/mo (upgrade needed now)"
      : overallLevel === "yellow" ? "$0 now · budget $25–$50/mo when revenue starts"
      : "$0/mo — fully within free tier";

    res.json({
      database:  { sizeMB: dbMB, freeLimitMB: 500, percentUsed: dbPct, rows: { mediaLibrary: mediaRows, profiles: profileRows, botRunLog: botLogRows } },
      memory:    { usedMB: memMB, freeLimitMB: 512, percentUsed: memPct },
      youtube:   { dailyLimitUnits: 10000, estimatedUsedToday: estQuota, percentUsed: quotaPct, runsToday, itemsAddedToday: itemsToday },
      content:   { total: mediaRows, drama, movie, clip },
      alerts,
      overallLevel,
      estimatedMonthlyCost,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "admin/resource-limits failed");
    res.status(500).json({ error: "Failed to check resource limits" });
  }
});

// ── GET /api/admin/billing/summary ───────────────────────────────────────────
router.get("/admin/billing/summary", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    // DB size
    const dbRes   = await pool.query("SELECT pg_database_size(current_database()) AS bytes");
    const dbBytes = Number(dbRes.rows[0]?.bytes ?? 0);
    const dbMB    = parseFloat((dbBytes / 1_048_576).toFixed(2));
    const dbPct   = Math.round((dbMB / 500) * 100);

    // Memory
    const mem    = process.memoryUsage();
    const memMB  = parseFloat((mem.rss / 1_048_576).toFixed(1));
    const memPct = Math.round((memMB / 512) * 100);

    // YouTube quota estimate
    let runsToday = 0, itemsToday = 0;
    try {
      const todayRes = await pool.query(
        `SELECT COUNT(*) AS runs, COALESCE(SUM(items_added),0) AS items
         FROM bot_run_log WHERE ran_at >= NOW() - INTERVAL '24 hours'`,
      );
      runsToday  = Number(todayRes.rows[0]?.runs  ?? 0);
      itemsToday = Number(todayRes.rows[0]?.items ?? 0);
    } catch { /* non-fatal */ }
    const estQuota = Math.min(10000, runsToday * 30 * 100 + itemsToday);
    const quotaPct = Math.round((estQuota / 10000) * 100);

    // Stripe revenue this month from wallet_transactions
    const now        = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    let revenueThisMonth = 0, revenueAllTime = 0, txCountThisMonth = 0;
    try {
      const [revMonth, revAll] = await Promise.all([
        pool.query(
          `SELECT COALESCE(SUM(amount_usd),0) AS total, COUNT(*) AS cnt
           FROM wallet_transactions WHERE type = 'subscription' AND created_at >= $1`,
          [monthStart],
        ),
        pool.query(
          `SELECT COALESCE(SUM(amount_usd),0) AS total
           FROM wallet_transactions WHERE type = 'subscription'`,
        ),
      ]);
      revenueThisMonth = parseFloat(String(revMonth.rows[0]?.total ?? 0));
      txCountThisMonth = Number(revMonth.rows[0]?.cnt ?? 0);
      revenueAllTime   = parseFloat(String(revAll.rows[0]?.total ?? 0));
    } catch { /* non-fatal — table may not have subscription rows yet */ }
    const stripeFeesEstimate = parseFloat(
      (revenueThisMonth * 0.029 + txCountThisMonth * 0.30).toFixed(2),
    );

    // Server stats
    type ServerRow = { id: number; name: string; provider: string; type: string; role: string; is_active: boolean; health_status: string; total_requests: string; revenue_usd: string; response_time_ms: number | null; capacity: number; last_check_at: string | null };
    let serverStats: ServerRow[] = [];
    try {
      const r = await pool.query(
        `SELECT id, name, provider, type, role, is_active, health_status,
                total_requests, revenue_usd, response_time_ms, capacity, last_check_at
         FROM server_configs ORDER BY total_requests DESC`,
      );
      serverStats = r.rows as ServerRow[];
    } catch { /* non-fatal */ }

    // Build service definitions
    const month = now.toLocaleDateString("en-US", { month: "long", year: "numeric" });

    const services = [
      {
        id: "replit", name: "Replit Hosting", provider: "Replit",
        plan: "Free / Core", costUsd: 0,
        status: memPct >= 90 ? "critical" : memPct >= 70 ? "warning" : "free",
        usagePercent: memPct, usageLabel: `${memMB} MB / 512 MB RAM`,
        link: "https://replit.com/pricing",
        notes: "App hosting + code environment. Upgrade to Hacker ($7/mo) or Pro ($20/mo) for more RAM & CPU.",
        payCta: "Upgrade Plan",
      },
      {
        id: "supabase", name: "Supabase Database", provider: "Supabase",
        plan: "Free", costUsd: 0,
        status: dbPct >= 90 ? "critical" : dbPct >= 70 ? "warning" : "free",
        usagePercent: dbPct, usageLabel: `${dbMB} MB / 500 MB`,
        link: "https://supabase.com/pricing",
        notes: "PostgreSQL database. Free: 500 MB storage, 50K MAU. Pro plan $25/mo for 8 GB DB.",
        payCta: "Upgrade to Pro",
      },
      {
        id: "youtube", name: "YouTube Data API v3", provider: "Google",
        plan: "Free (10K units/day)", costUsd: 0,
        status: quotaPct >= 90 ? "critical" : quotaPct >= 70 ? "warning" : "free",
        usagePercent: quotaPct, usageLabel: `~${estQuota.toLocaleString()} / 10,000 units today`,
        link: "https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas",
        notes: "Content search & video metadata. Quota resets daily at midnight PST. Register a 2nd project if needed.",
        payCta: "View Quotas",
      },
      {
        id: "stripe", name: "Stripe Payments", provider: "Stripe",
        plan: "Pay-as-you-go", costUsd: stripeFeesEstimate,
        status: stripeFeesEstimate > 0 ? "paid" : "free",
        usagePercent: null, usageLabel: `${txCountThisMonth} transactions this month`,
        link: "https://dashboard.stripe.com/billing",
        notes: "2.9% + $0.30 per transaction. No monthly fee. Fees auto-deducted from payouts.",
        payCta: "Stripe Dashboard",
      },
      {
        id: "admob", name: "Google AdMob", provider: "Google",
        plan: "Revenue Share", costUsd: 0, status: "free",
        usagePercent: null, usageLabel: "Google keeps 32% of ad revenue",
        link: "https://admob.google.com/home/",
        notes: "No upfront cost. Monthly payout when $100 threshold is reached. VIP users are ad-free.",
        payCta: "AdMob Console",
      },
      {
        id: "firebase", name: "Firebase Auth", provider: "Google",
        plan: "Free (Spark)", costUsd: 0, status: "free",
        usagePercent: null, usageLabel: "Phone OTP via HMAC + WhatsApp/SMS fallback",
        link: "https://firebase.google.com/pricing",
        notes: "Email/social auth unlimited on free plan. Phone OTP handled server-side via HMAC tokens.",
        payCta: "Firebase Console",
      },
    ];

    const totalCostThisMonth = parseFloat(
      services.reduce((s, svc) => s + (svc.costUsd ?? 0), 0).toFixed(2),
    );

    res.json({
      month,
      services,
      revenue: {
        thisMonth:          revenueThisMonth,
        allTime:            revenueAllTime,
        transactionCount:   txCountThisMonth,
        stripeFeesEstimate,
        netThisMonth:       parseFloat((revenueThisMonth - stripeFeesEstimate).toFixed(2)),
      },
      serverStats,
      resources: {
        database: { sizeMB: dbMB, percentUsed: dbPct },
        memory:   { usedMB: memMB, percentUsed: memPct },
        youtube:  { estimatedUsedToday: estQuota, percentUsed: quotaPct, runsToday, itemsAddedToday: itemsToday },
      },
      totalCostThisMonth,
      checkedAt: now.toISOString(),
    });
  } catch (err) {
    req.log.error({ err }, "admin/billing/summary failed");
    res.status(500).json({ error: "Failed to fetch billing summary" });
  }
});

// ── POST /api/admin/media/:id/feature ────────────────────────────────────────
// Pin a media item to the homepage Featured Spotlight.
// Body: { order?: number }  (lower order = shown first, default 0)
router.post("/admin/media/:id/feature", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id    = parseInt(String(req.params["id"] ?? ""), 10);
  const order = typeof req.body?.order === "number" ? req.body.order : 0;
  if (Number.isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  try {
    const [updated] = await db.update(mediaLibrary)
      .set({ isFeatured: true, featuredOrder: order, updatedAt: new Date() })
      .where(eq(mediaLibrary.id, id))
      .returning({ id: mediaLibrary.id, title: mediaLibrary.title, isFeatured: mediaLibrary.isFeatured });

    if (!updated) { res.status(404).json({ error: "Item not found" }); return; }
    req.log.info({ id, order }, "media item pinned to featured spotlight");
    res.json({ ok: true, item: updated });
  } catch (err) {
    req.log.error({ err }, "admin/media/:id/feature POST failed");
    res.status(500).json({ error: "Failed to feature item" });
  }
});

// ── DELETE /api/admin/media/:id/feature ──────────────────────────────────────
// Unpin a media item from the homepage Featured Spotlight.
router.delete("/admin/media/:id/feature", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const id = parseInt(String(req.params["id"] ?? ""), 10);
  if (Number.isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  try {
    const [updated] = await db.update(mediaLibrary)
      .set({ isFeatured: false, featuredOrder: 0, updatedAt: new Date() })
      .where(eq(mediaLibrary.id, id))
      .returning({ id: mediaLibrary.id });

    if (!updated) { res.status(404).json({ error: "Item not found" }); return; }
    req.log.info({ id }, "media item unpinned from featured spotlight");
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "admin/media/:id/feature DELETE failed");
    res.status(500).json({ error: "Failed to unfeature item" });
  }
});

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
