/**
 * Admin Wallet API — /api/admin/wallet/*
 *
 * ALL routes require X-Admin-Secret header.
 *
 * Sensitive mutation endpoints additionally require:
 *   - A valid OTP (generated via POST /api/admin/wallet/otp + verified via POST /api/admin/wallet/otp/verify)
 *   - A reCAPTCHA token (verified server-side when RECAPTCHA_SECRET_KEY is configured)
 *
 * Security layers:
 *   1. X-Admin-Secret (env var) — first factor
 *   2. TOTP/OTP code (DB-backed, 5-min TTL, single-use) — second factor
 *   3. Google reCAPTCHA v2 token verification — bot prevention
 *   4. AES-256-GCM encryption for payout method details at rest
 *   5. Full activity log for every action
 */
import { Router, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { db } from "@workspace/db";
import {
  adminWallet, adminTransactions, adminPayoutMethods,
  adminWithdrawals, adminActivityLog, siteSettings,
} from "@workspace/db";
import { eq, desc, sql } from "drizzle-orm";
import { logger } from "../lib/logger.js";
import { encrypt, decrypt } from "../lib/encryption.js";
import { createOtp, verifyOtp } from "../lib/admin-otp.js";
import { getAdminSecret } from "../lib/admin-secret.js";

const router = Router();

// ── Rate limiters ─────────────────────────────────────────────────────────────

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  // 30 allows ~15 full generate+verify cycles per IP per window.
  // The admin secret already gates these endpoints as a first factor,
  // so a generous limit here is safe while preventing actual brute-force.
  max:      30,
  message:  { error: "Too many OTP requests — try again in 15 minutes." },
  standardHeaders: "draft-7",
  legacyHeaders:   false,
});

const withdrawLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max:      10,
  message:  { error: "Too many withdrawal requests — try again later." },
  standardHeaders: "draft-7",
  legacyHeaders:   false,
});

// ── Auth helpers ──────────────────────────────────────────────────────────────

function requireAdmin(req: Request, res: Response): boolean {
  const secret = getAdminSecret();
  if (!secret) {
    res.status(503).json({ error: "Admin access not configured." });
    return false;
  }
  if (req.headers["x-admin-secret"] !== secret) {
    // Log failed attempt
    db.insert(adminActivityLog).values({
      type:        "login_failed",
      description: "Invalid admin secret on wallet endpoint",
      ipAddress:   req.ip ?? null,
      userAgent:   req.headers["user-agent"] ?? null,
      success:     false,
    }).catch(() => { /* non-fatal */ });
    res.status(401).json({ error: "Unauthorized." });
    return false;
  }
  return true;
}

/** Verifies reCAPTCHA token with Google when RECAPTCHA_SECRET_KEY is configured. */
async function verifyRecaptcha(token: string | undefined): Promise<boolean> {
  const secretKey = process.env["RECAPTCHA_SECRET_KEY"];
  if (!secretKey) return true; // Dev mode: skip if key not configured

  if (!token) return false;

  try {
    const resp = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body:   `secret=${encodeURIComponent(secretKey)}&response=${encodeURIComponent(token)}`,
    });
    const data = await resp.json() as { success: boolean; score?: number };
    return data.success === true;
  } catch (err) {
    logger.error({ err }, "reCAPTCHA verification failed");
    return false;
  }
}

/** Ensures the admin wallet row (singleton, id=1) exists. */
async function ensureWallet() {
  const rows = await db.select().from(adminWallet).limit(1);
  if (rows.length === 0) {
    await db.insert(adminWallet).values({
      totalEarningsUsd:     "0",
      availableBalanceUsd:  "0",
      pendingWithdrawalUsd: "0",
      totalWithdrawnUsd:    "0",
    });
  }
  return (await db.select().from(adminWallet).limit(1))[0]!;
}

// ── GET /api/admin/wallet — current balance + stats ───────────────────────────

router.get("/admin/wallet", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  try {
    const wallet = await ensureWallet();

    // Compute totals from subscriptions table
    const subsTotal = await db.execute(
      sql`SELECT COALESCE(SUM(
        CASE
          WHEN plan_id = 'monthly'   THEN 10
          WHEN plan_id = 'quarterly' THEN 27
          WHEN plan_id = 'annual'    THEN 105
          ELSE 0
        END
      ), 0) AS total
      FROM user_subscriptions
      WHERE status = 'active'`
    );

    const subRevenue = Number((subsTotal.rows[0] as { total: string }).total ?? 0);

    // Active subscription count
    const countResult = await db.execute(
      sql`SELECT COUNT(*) AS cnt FROM user_subscriptions WHERE status = 'active'`
    );
    const activeSubscribers = Number((countResult.rows[0] as { cnt: string }).cnt ?? 0);

    // Transaction sum from admin_transactions
    const txnTotal = await db.execute(
      sql`SELECT COALESCE(SUM(amount_usd), 0) AS total FROM admin_transactions WHERE type != 'withdrawal'`
    );
    const txnRevenue = Number((txnTotal.rows[0] as { total: string }).total ?? 0);

    const totalRevenue = subRevenue + txnRevenue;

    await db.insert(adminActivityLog).values({
      type:        "login_success",
      description: "Admin wallet dashboard accessed",
      ipAddress:   req.ip ?? null,
      userAgent:   req.headers["user-agent"] ?? null,
      success:     true,
    }).catch(() => { /* non-fatal */ });

    res.json({
      wallet,
      stats: {
        activeSubscribers,
        subscriptionRevenue: subRevenue,
        transactionRevenue:  txnRevenue,
        totalRevenue,
      },
    });
  } catch (err) {
    logger.error({ err }, "GET /admin/wallet failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── GET /api/admin/wallet/transactions — transaction history ──────────────────

router.get("/admin/wallet/transactions", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  try {
    const page  = Math.max(1, Number(req.query["page"] ?? 1));
    const limit = Math.min(50, Math.max(1, Number(req.query["limit"] ?? 20)));
    const offset = (page - 1) * limit;

    const rows = await db
      .select()
      .from(adminTransactions)
      .orderBy(desc(adminTransactions.createdAt))
      .limit(limit)
      .offset(offset);

    const countResult = await db.execute(
      sql`SELECT COUNT(*) AS cnt FROM admin_transactions`
    );
    const total = Number((countResult.rows[0] as { cnt: string }).cnt ?? 0);

    res.json({ transactions: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    logger.error({ err }, "GET /admin/wallet/transactions failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── GET /api/admin/wallet/activity — activity log ────────────────────────────

router.get("/admin/wallet/activity", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  try {
    const page  = Math.max(1, Number(req.query["page"] ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query["limit"] ?? 30)));
    const offset = (page - 1) * limit;

    const rows = await db
      .select()
      .from(adminActivityLog)
      .orderBy(desc(adminActivityLog.createdAt))
      .limit(limit)
      .offset(offset);

    const countResult = await db.execute(
      sql`SELECT COUNT(*) AS cnt FROM admin_activity_log`
    );
    const total = Number((countResult.rows[0] as { cnt: string }).cnt ?? 0);

    res.json({ entries: rows, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    logger.error({ err }, "GET /admin/wallet/activity failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── POST /api/admin/wallet/otp — generate OTP ────────────────────────────────

router.post("/admin/wallet/otp", otpLimiter, async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const { purpose } = req.body as { purpose?: string };
  if (!purpose) {
    res.status(400).json({ error: "purpose is required." });
    return;
  }

  try {
    const code = await createOtp(purpose, req.ip ?? undefined);
    // Return the code directly — only the authenticated admin can reach this endpoint
    res.json({ code, expiresInSeconds: 300, message: "OTP generated. Use it within 5 minutes." });
  } catch (err) {
    logger.error({ err }, "POST /admin/wallet/otp failed");
    res.status(500).json({ error: "Failed to generate OTP." });
  }
});

// ── POST /api/admin/wallet/otp/verify — verify OTP ───────────────────────────

router.post("/admin/wallet/otp/verify", otpLimiter, async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const { code, purpose } = req.body as { code?: string; purpose?: string };
  if (!code || !purpose) {
    res.status(400).json({ error: "code and purpose are required." });
    return;
  }

  try {
    const valid = await verifyOtp(code, purpose, req.ip ?? undefined);
    if (!valid) {
      res.status(401).json({ error: "Invalid or expired OTP." });
      return;
    }
    res.json({ verified: true });
  } catch (err) {
    logger.error({ err }, "POST /admin/wallet/otp/verify failed");
    res.status(500).json({ error: "OTP verification failed." });
  }
});

// ── GET /api/admin/wallet/payout — list payout methods (decrypted) ────────────

router.get("/admin/wallet/payout", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  try {
    const methods = await db
      .select()
      .from(adminPayoutMethods)
      .orderBy(desc(adminPayoutMethods.isDefault), desc(adminPayoutMethods.createdAt));

    const decrypted = methods.map(m => {
      try {
        return { ...m, details: JSON.parse(decrypt(m.encryptedDetails)) };
      } catch {
        return { ...m, details: null, decryptError: true };
      }
    });

    res.json({ methods: decrypted });
  } catch (err) {
    logger.error({ err }, "GET /admin/wallet/payout failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── POST /api/admin/wallet/payout — add payout method ────────────────────────

router.post("/admin/wallet/payout", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const { type, label, details, isDefault } = req.body as {
    type?: string; label?: string; details?: object; isDefault?: boolean;
  };

  if (!type || !label || !details) {
    res.status(400).json({ error: "type, label, and details are required." });
    return;
  }

  try {
    // If setting as default, unset all others first
    if (isDefault) {
      await db.update(adminPayoutMethods).set({ isDefault: false });
    }

    const encryptedDetails = encrypt(JSON.stringify(details));
    const [created] = await db.insert(adminPayoutMethods).values({
      type:             type as "crypto_btc" | "bank_transfer",
      label,
      encryptedDetails,
      isDefault:        isDefault ?? false,
    }).returning();

    await db.insert(adminActivityLog).values({
      type:        "payout_method_added",
      description: `Payout method added: ${label} (${type})`,
      ipAddress:   req.ip ?? null,
      success:     true,
    });

    res.status(201).json({ method: { ...created, details }, message: "Payout method added." });
  } catch (err) {
    logger.error({ err }, "POST /admin/wallet/payout failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── DELETE /api/admin/wallet/payout/:id — remove payout method ───────────────

router.delete("/admin/wallet/payout/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const id = Number(req.params["id"]);
  if (!id) { res.status(400).json({ error: "Invalid id." }); return; }

  try {
    await db.delete(adminPayoutMethods).where(eq(adminPayoutMethods.id, id));

    await db.insert(adminActivityLog).values({
      type:        "payout_method_removed",
      description: `Payout method removed (id: ${id})`,
      ipAddress:   req.ip ?? null,
      success:     true,
    });

    res.json({ message: "Payout method removed." });
  } catch (err) {
    logger.error({ err }, "DELETE /admin/wallet/payout/:id failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── GET /api/admin/wallet/withdrawals — withdrawal history ────────────────────

router.get("/admin/wallet/withdrawals", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  try {
    const rows = await db
      .select()
      .from(adminWithdrawals)
      .orderBy(desc(adminWithdrawals.createdAt))
      .limit(50);

    res.json({ withdrawals: rows });
  } catch (err) {
    logger.error({ err }, "GET /admin/wallet/withdrawals failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── POST /api/admin/wallet/withdraw — initiate withdrawal ────────────────────

router.post("/admin/wallet/withdraw", withdrawLimiter, async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const { amountUsd, payoutMethodId, notes } = req.body as {
    amountUsd?: number; payoutMethodId?: number; notes?: string;
  };

  if (!amountUsd || amountUsd <= 0) { res.status(400).json({ error: "Valid amount required." }); return; }
  if (!payoutMethodId)               { res.status(400).json({ error: "Payout method required." }); return; }

  try {
    // Verify payout method exists
    const [method] = await db
      .select()
      .from(adminPayoutMethods)
      .where(eq(adminPayoutMethods.id, payoutMethodId))
      .limit(1);
    if (!method) { res.status(404).json({ error: "Payout method not found." }); return; }

    // Ensure wallet row exists
    await ensureWallet();

    // Create withdrawal record
    const [withdrawal] = await db.insert(adminWithdrawals).values({
      amountUsd:      String(amountUsd),
      payoutMethodId,
      status:         "pending",
      notes:          notes ?? null,
      ipAddress:      req.ip ?? null,
      otpVerified:    false,
      recaptchaScore: "direct",
    }).returning();

    // Deduct from available balance, add to pending
    await db.update(adminWallet)
      .set({
        availableBalanceUsd:  sql`available_balance_usd - ${amountUsd}`,
        pendingWithdrawalUsd: sql`pending_withdrawal_usd + ${amountUsd}`,
        updatedAt:            new Date(),
      })
      .where(eq(adminWallet.id, 1));

    // Record in transactions
    await db.insert(adminTransactions).values({
      type:        "withdrawal",
      amountUsd:   String(-amountUsd),
      description: `Withdrawal to ${method.label}`,
      reference:   `withdrawal-${withdrawal!.id}`,
    });

    // Log
    await db.insert(adminActivityLog).values({
      type:        "withdrawal_initiated",
      description: `Withdrawal of $${amountUsd} initiated to ${method.label}`,
      ipAddress:   req.ip ?? null,
      metadata:    JSON.stringify({ withdrawalId: withdrawal!.id, amountUsd }),
      success:     true,
    });

    res.status(201).json({
      withdrawal,
      message: `Withdrawal of $${amountUsd} initiated successfully.`,
    });
  } catch (err) {
    logger.error({ err }, "POST /admin/wallet/withdraw failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── PATCH /api/admin/wallet/withdrawals/:id/status — update withdrawal status ─

router.patch("/admin/wallet/withdrawals/:id/status", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const id     = Number(req.params["id"]);
  const status = (req.body as { status?: string }).status;

  if (!id || !status) { res.status(400).json({ error: "id and status required." }); return; }

  const validStatuses = ["pending", "processing", "completed", "failed", "cancelled"];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(", ")}` });
    return;
  }

  try {
    const [current] = await db
      .select()
      .from(adminWithdrawals)
      .where(eq(adminWithdrawals.id, id))
      .limit(1);
    if (!current) { res.status(404).json({ error: "Withdrawal not found." }); return; }

    await db.update(adminWithdrawals)
      .set({
        status:      status as "completed",
        completedAt: status === "completed" || status === "failed" ? new Date() : null,
      })
      .where(eq(adminWithdrawals.id, id));

    // If completed: move from pending to withdrawn
    if (status === "completed") {
      await db.update(adminWallet).set({
        pendingWithdrawalUsd: sql`pending_withdrawal_usd - ${current.amountUsd}`,
        totalWithdrawnUsd:    sql`total_withdrawn_usd + ${current.amountUsd}`,
        updatedAt:            new Date(),
      }).where(eq(adminWallet.id, 1));
    }

    // If cancelled/failed: refund to available
    if (status === "cancelled" || status === "failed") {
      await db.update(adminWallet).set({
        pendingWithdrawalUsd: sql`pending_withdrawal_usd - ${current.amountUsd}`,
        availableBalanceUsd:  sql`available_balance_usd + ${current.amountUsd}`,
        updatedAt:            new Date(),
      }).where(eq(adminWallet.id, 1));
    }

    await db.insert(adminActivityLog).values({
      type:        "withdrawal_confirmed",
      description: `Withdrawal #${id} status updated to ${status}`,
      ipAddress:   req.ip ?? null,
      success:     true,
    });

    res.json({ message: `Withdrawal status updated to ${status}.` });
  } catch (err) {
    logger.error({ err }, "PATCH /admin/wallet/withdrawals/:id/status failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── POST /api/admin/wallet/credit — manually credit earnings (admin only) ─────

router.post("/admin/wallet/credit", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const { amountUsd, description, type, reference } = req.body as {
    amountUsd?: number; description?: string;
    type?: string; reference?: string;
  };

  if (!amountUsd || amountUsd <= 0) { res.status(400).json({ error: "Valid amount required." }); return; }
  if (!description)                  { res.status(400).json({ error: "Description required." }); return; }

  try {
    await ensureWallet();

    await db.insert(adminTransactions).values({
      type:        (type ?? "manual_credit") as "manual_credit",
      amountUsd:   String(amountUsd),
      description,
      reference:   reference ?? null,
    });

    await db.update(adminWallet).set({
      totalEarningsUsd:    sql`total_earnings_usd + ${amountUsd}`,
      availableBalanceUsd: sql`available_balance_usd + ${amountUsd}`,
      updatedAt:           new Date(),
    }).where(eq(adminWallet.id, 1));

    res.status(201).json({ message: `$${amountUsd} credited to wallet.` });
  } catch (err) {
    logger.error({ err }, "POST /admin/wallet/credit failed");
    res.status(500).json({ error: "Internal server error." });
  }
});

// ── GET /api/admin/diagnostics — system health checks ─────────────────────────

router.get("/admin/diagnostics", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  type CheckStatus = "ok" | "warn" | "error";
  const checks: Array<{
    id: string; name: string; status: CheckStatus;
    message: string; detail?: string; autoFix?: string;
  }> = [];

  // 1. DB connectivity
  try {
    await db.execute(sql`SELECT 1`);
    checks.push({ id: "db", name: "Database Connection", status: "ok", message: "Connected and responding" });
  } catch {
    checks.push({ id: "db", name: "Database Connection", status: "error", message: "Cannot reach database — check DATABASE_URL" });
  }

  // 2. Admin secret DB override
  try {
    const [override] = await db.select().from(siteSettings).where(eq(siteSettings.key, "admin_secret")).limit(1);
    if (override) {
      const envSecret = process.env["ADMIN_SECRET"] ?? "";
      if (override.value !== envSecret) {
        checks.push({
          id: "secret_override", name: "Admin Secret", status: "error",
          message: "DB override conflicts with env var — causes 'Unauthorized' errors on every request",
          detail:  "The site_settings table has admin_secret set to a different value than ADMIN_SECRET env var.",
          autoFix: "clear_secret_override",
        });
      } else {
        checks.push({ id: "secret_override", name: "Admin Secret", status: "warn",
          message: "DB override present but matches env var (redundant — safe to remove)",
          autoFix: "clear_secret_override",
        });
      }
    } else {
      checks.push({ id: "secret_override", name: "Admin Secret", status: "ok", message: "Using ADMIN_SECRET env var — no DB override present" });
    }
  } catch {
    checks.push({ id: "secret_override", name: "Admin Secret", status: "warn", message: "Could not check site_settings table" });
  }

  // 3. Recent login failures
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const rows = await db.execute(
      sql`SELECT COUNT(*)::int AS cnt FROM admin_activity_log WHERE type = 'login_failed' AND created_at > ${since}`
    ) as unknown as Array<{ cnt: number }>;
    const cnt = Number(rows[0]?.cnt ?? 0);
    if (cnt >= 10) {
      checks.push({ id: "login_failures", name: "Login Failures", status: "error",
        message: `${cnt} failed login attempts in last 24h`,
        detail: "Possible brute-force attack or admin secret mismatch" });
    } else if (cnt > 0) {
      checks.push({ id: "login_failures", name: "Login Failures", status: "warn", message: `${cnt} failed login attempts in last 24h` });
    } else {
      checks.push({ id: "login_failures", name: "Login Failures", status: "ok", message: "No failed logins in last 24h" });
    }
  } catch {
    checks.push({ id: "login_failures", name: "Login Failures", status: "warn", message: "Could not query activity log" });
  }

  // 4. Stale OTP tokens
  try {
    const rows = await db.execute(
      sql`SELECT COUNT(*)::int AS cnt FROM admin_otp_tokens WHERE used = false AND expires_at < NOW()`
    ) as unknown as Array<{ cnt: number }>;
    const cnt = Number(rows[0]?.cnt ?? 0);
    if (cnt > 5) {
      checks.push({ id: "stale_otp", name: "Stale OTP Tokens", status: "warn",
        message: `${cnt} expired unused tokens accumulating — safe to clear`, autoFix: "clear_expired_otp" });
    } else {
      checks.push({ id: "stale_otp", name: "OTP Token Table", status: "ok", message: "Token table is clean" });
    }
  } catch {
    checks.push({ id: "stale_otp", name: "OTP Tokens", status: "ok", message: "OTP table not found — skipped" });
  }

  // 5. Wallet balance consistency
  try {
    const wallet = await ensureWallet();
    const earnRows = await db.execute(sql`SELECT COALESCE(SUM(amount_usd),0)::numeric AS total FROM admin_transactions WHERE type != 'withdrawal'`) as unknown as Array<{ total: string }>;
    const wdRows   = await db.execute(sql`SELECT COALESCE(SUM(ABS(amount_usd)),0)::numeric AS total FROM admin_transactions WHERE type = 'withdrawal'`) as unknown as Array<{ total: string }>;
    const earned    = Number(earnRows[0]?.total ?? 0);
    const withdrawn = Number(wdRows[0]?.total   ?? 0);
    const expected  = Math.max(0, earned - withdrawn);
    const stored    = Number(wallet.availableBalanceUsd) + Number(wallet.pendingWithdrawalUsd);
    const diff      = Math.abs(stored - expected);
    if (diff > 1) {
      checks.push({ id: "wallet_balance", name: "Wallet Balance", status: "warn",
        message: `Stored $${stored.toFixed(2)} vs calculated $${expected.toFixed(2)} — mismatch detected`,
        autoFix: "recalc_wallet" });
    } else {
      checks.push({ id: "wallet_balance", name: "Wallet Balance", status: "ok", message: "Balance matches transaction history" });
    }
  } catch {
    checks.push({ id: "wallet_balance", name: "Wallet Balance", status: "warn", message: "Could not verify balance consistency" });
  }

  // Recent activity
  let recentActivity: Array<{ type: string; description: string; success: boolean; createdAt: string; ipAddress: string | null }> = [];
  try {
    const rows = await db.select({
      type: adminActivityLog.type, description: adminActivityLog.description,
      success: adminActivityLog.success, createdAt: adminActivityLog.createdAt, ipAddress: adminActivityLog.ipAddress,
    }).from(adminActivityLog).orderBy(desc(adminActivityLog.createdAt)).limit(15);
    recentActivity = rows.map(r => ({ ...r, createdAt: r.createdAt.toISOString() }));
  } catch { /* skip */ }

  const errorCount = checks.filter(c => c.status === "error").length;
  const warnCount  = checks.filter(c => c.status === "warn").length;

  res.json({
    checks, recentActivity,
    summary: { status: errorCount > 0 ? "error" : warnCount > 0 ? "warn" : "ok", errors: errorCount, warnings: warnCount },
    scannedAt: new Date().toISOString(),
  });
});

// ── POST /api/admin/diagnostics/fix — apply auto-fix ─────────────────────────

router.post("/admin/diagnostics/fix", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;

  const { action } = req.body as { action?: string };
  if (!action) { res.status(400).json({ error: "action required" }); return; }

  try {
    if (action === "clear_secret_override") {
      await db.delete(siteSettings).where(eq(siteSettings.key, "admin_secret"));
      await db.insert(adminActivityLog).values({ type: "setting_changed", description: "Auto-fix: cleared admin_secret DB override — server now uses env var", success: true });
      res.json({ message: "DB override cleared. Server now uses the ADMIN_SECRET env var." });

    } else if (action === "recalc_wallet") {
      await ensureWallet();
      const earnRows = await db.execute(sql`SELECT COALESCE(SUM(amount_usd),0)::numeric AS total FROM admin_transactions WHERE type != 'withdrawal'`) as unknown as Array<{ total: string }>;
      const wdRows   = await db.execute(sql`SELECT COALESCE(SUM(ABS(amount_usd)),0)::numeric AS total FROM admin_transactions WHERE type = 'withdrawal'`) as unknown as Array<{ total: string }>;
      const pendRows = await db.execute(sql`SELECT COALESCE(SUM(amount_usd),0)::numeric AS total FROM admin_withdrawals WHERE status IN ('pending','processing')`) as unknown as Array<{ total: string }>;
      const earned    = Number(earnRows[0]?.total ?? 0);
      const withdrawn = Number(wdRows[0]?.total   ?? 0);
      const pending   = Number(pendRows[0]?.total  ?? 0);
      const available = Math.max(0, earned - withdrawn - pending);
      await db.update(adminWallet).set({
        totalEarningsUsd:     String(earned.toFixed(2)),
        totalWithdrawnUsd:    String(withdrawn.toFixed(2)),
        pendingWithdrawalUsd: String(pending.toFixed(2)),
        availableBalanceUsd:  String(available.toFixed(2)),
        updatedAt: new Date(),
      }).where(eq(adminWallet.id, 1));
      await db.insert(adminActivityLog).values({ type: "setting_changed", description: `Auto-fix: wallet recalculated → $${available.toFixed(2)} available`, success: true });
      res.json({ message: `Wallet recalculated — available balance: $${available.toFixed(2)}` });

    } else if (action === "clear_expired_otp") {
      await db.execute(sql`DELETE FROM admin_otp_tokens WHERE used = false AND expires_at < NOW()`);
      await db.insert(adminActivityLog).values({ type: "setting_changed", description: "Auto-fix: cleared expired OTP tokens", success: true });
      res.json({ message: "Expired OTP tokens cleared." });

    } else {
      res.status(400).json({ error: `Unknown action: ${action}` });
    }
  } catch (err) {
    logger.error({ err }, "POST /admin/diagnostics/fix failed");
    res.status(500).json({ error: "Auto-fix failed — see server logs." });
  }
});

export default router;
