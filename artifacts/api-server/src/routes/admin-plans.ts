/**
 * Admin God Mode — supplementary routes.
 *
 * GET  /api/admin/plans               — list subscription plans
 * PUT  /api/admin/plans/:id           — update plan pricing / features
 * POST /api/admin/users/:id/force-logout — add to blocklist
 * GET  /api/admin/live-channels       — list live channels (admin)
 * POST /api/admin/live-channels       — add live channel
 * PUT  /api/admin/live-channels/:id   — edit live channel
 * DELETE /api/admin/live-channels/:id — remove live channel
 * GET  /api/admin/config              — full global config (settings + app meta)
 * PUT  /api/admin/config              — save global config
 */
import { Router, type Request, type Response, type IRouter } from "express";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger.js";
import { requireAdmin, setAdminSecret, getAdminSecret, getAdminSecretSource } from "../lib/admin-secret.js";
import { createOtp, verifyOtp } from "../lib/admin-otp.js";

const router: IRouter = Router();

// ── GET /api/admin/plans ──────────────────────────────────────────────────────
router.get("/admin/plans", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(
      `SELECT id, label, price::float, duration_days, stripe_price_id, features, is_active, updated_at
       FROM subscription_plans ORDER BY price ASC`,
    );
    res.json({ plans: rows });
  } catch (err) {
    logger.error({ err }, "GET /admin/plans failed");
    res.status(500).json({ error: "Failed to fetch plans" });
  }
});

// ── PUT /api/admin/plans/:id ──────────────────────────────────────────────────
router.put("/admin/plans/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { id } = req.params;
  const { label, price, durationDays, stripePriceId, features, isActive } =
    req.body as {
      label?:        string;
      price?:        number;
      durationDays?: number;
      stripePriceId?:string;
      features?:     Record<string, boolean>;
      isActive?:     boolean;
    };

  try {
    await pool.query(
      `UPDATE subscription_plans
       SET label           = COALESCE($1, label),
           price           = COALESCE($2, price),
           duration_days   = COALESCE($3, duration_days),
           stripe_price_id = COALESCE($4, stripe_price_id),
           features        = COALESCE($5::jsonb, features),
           is_active       = COALESCE($6, is_active),
           updated_at      = NOW()
       WHERE id = $7`,
      [label, price, durationDays, stripePriceId, features ? JSON.stringify(features) : null, isActive, id],
    );
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "PUT /admin/plans/:id failed");
    res.status(500).json({ error: "Failed to update plan" });
  }
});

// ── POST /api/admin/users/:id/force-logout ────────────────────────────────────
router.post("/admin/users/:id/force-logout", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const userId = req.params["id"];
  const reason = (req.body as { reason?: string }).reason ?? "Admin force-logout";
  try {
    await pool.query(
      `INSERT INTO force_logout_tokens (user_id, reason)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET logged_out_at = NOW(), reason = EXCLUDED.reason`,
      [userId, reason],
    );
    logger.info({ userId, reason }, "admin: force-logout");
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "POST /admin/users/:id/force-logout failed");
    res.status(500).json({ error: "Failed to force logout" });
  }
});

// ── GET /api/admin/live-channels ─────────────────────────────────────────────
router.get("/admin/live-channels", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const q    = String(req.query["q"] ?? "").trim();
  const page = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10));
  const size = 50;
  try {
    const where = q ? `WHERE (name ILIKE $3 OR country ILIKE $3)` : "";
    const params: unknown[] = q ? [size, (page - 1) * size, `%${q}%`] : [size, (page - 1) * size];
    const countParams: unknown[] = q ? [`%${q}%`] : [];
    const countWhere = q ? `WHERE (name ILIKE $1 OR country ILIKE $1)` : "";

    const [{ rows }, { rows: cnt }] = await Promise.all([
      pool.query(
        `SELECT id, name, stream_url, country, language, category, logo, is_active, created_at
         FROM content_channels ${where}
         ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
        params,
      ),
      pool.query(`SELECT COUNT(*) AS total FROM content_channels ${countWhere}`, countParams),
    ]);

    res.json({ channels: rows, total: parseInt((cnt[0] as { total: string }).total), page, size });
  } catch (err) {
    logger.error({ err }, "GET /admin/live-channels failed");
    res.status(500).json({ error: "Failed to fetch channels" });
  }
});

// ── POST /api/admin/live-channels ─────────────────────────────────────────────
router.post("/admin/live-channels", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { name, streamUrl, country, language, category, logo } =
    req.body as {
      name:       string;
      streamUrl:  string;
      country?:   string;
      language?:  string;
      category?:  string;
      logo?:      string;
    };

  if (!name?.trim() || !streamUrl?.trim()) {
    res.status(400).json({ error: "name and streamUrl are required" });
    return;
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO content_channels (name, stream_url, country, language, category, logo, is_active, last_checked_at)
       VALUES ($1, $2, $3, $4, $5, $6, true, NOW())
       RETURNING id`,
      [name.trim(), streamUrl.trim(), country ?? "", language ?? "", category ?? "General", logo ?? null],
    );
    res.json({ ok: true, id: (rows[0] as { id: number }).id });
  } catch (err) {
    logger.error({ err }, "POST /admin/live-channels failed");
    res.status(500).json({ error: "Failed to add channel" });
  }
});

// ── PUT /api/admin/live-channels/:id ──────────────────────────────────────────
router.put("/admin/live-channels/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { id } = req.params;
  const { name, streamUrl, country, language, category, logo, isActive } =
    req.body as {
      name?:      string;
      streamUrl?: string;
      country?:   string;
      language?:  string;
      category?:  string;
      logo?:      string;
      isActive?:  boolean;
    };

  try {
    await pool.query(
      `UPDATE content_channels
       SET name       = COALESCE($1, name),
           stream_url = COALESCE($2, stream_url),
           country    = COALESCE($3, country),
           language   = COALESCE($4, language),
           category   = COALESCE($5, category),
           logo       = COALESCE($6, logo),
           is_active  = COALESCE($7, is_active)
       WHERE id = $8`,
      [name, streamUrl, country, language, category, logo, isActive, id],
    );
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "PUT /admin/live-channels/:id failed");
    res.status(500).json({ error: "Failed to update channel" });
  }
});

// ── DELETE /api/admin/live-channels/:id ───────────────────────────────────────
router.delete("/admin/live-channels/:id", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { id } = req.params;
  try {
    await pool.query(`UPDATE content_channels SET is_active = false WHERE id = $1`, [id]);
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "DELETE /admin/live-channels/:id failed");
    res.status(500).json({ error: "Failed to delete channel" });
  }
});

// ── GET /api/admin/config ─────────────────────────────────────────────────────
// Returns all site_settings keys as a flat object
router.get("/admin/config", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  try {
    const { rows } = await pool.query(`SELECT key, value FROM site_settings`);
    const cfg: Record<string, string> = {};
    for (const r of rows as { key: string; value: string }[]) cfg[r.key] = r.value;
    res.json({ config: cfg });
  } catch (err) {
    logger.error({ err }, "GET /admin/config failed");
    res.status(500).json({ error: "Failed to fetch config" });
  }
});

// ── PUT /api/admin/config ─────────────────────────────────────────────────────
router.put("/admin/config", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const cfg = req.body as Record<string, string>;
  if (!cfg || typeof cfg !== "object") {
    res.status(400).json({ error: "Body must be a key-value object" });
    return;
  }
  try {
    for (const [key, value] of Object.entries(cfg)) {
      await pool.query(
        `INSERT INTO site_settings (key, value) VALUES ($1, $2)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [key, String(value)],
      );
    }
    res.json({ ok: true, saved: Object.keys(cfg).length });
  } catch (err) {
    logger.error({ err }, "PUT /admin/config failed");
    res.status(500).json({ error: "Failed to save config" });
  }
});

// ── GET /api/admin/current-password — reveal active admin secret ─────────────
router.get("/admin/current-password", (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  res.json({ password: getAdminSecret(), source: getAdminSecretSource() });
});

// ── POST /api/admin/wallet/otp/generate — generate OTP (for god-mode panel) ──
// Alias that generates an OTP for any purpose; admin must be authenticated.
router.post("/admin/otp/generate", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { purpose } = req.body as { purpose?: string };
  if (!purpose?.trim()) {
    res.status(400).json({ error: "purpose is required." });
    return;
  }
  try {
    const code = await createOtp(purpose.trim(), req.ip ?? undefined);
    res.json({ code, expiresInSeconds: 300, message: "OTP generated. Valid for 5 minutes." });
  } catch (err) {
    logger.error({ err }, "POST /admin/otp/generate failed");
    res.status(500).json({ error: "Failed to generate OTP." });
  }
});

// ── POST /api/admin/change-password — OTP-gated password change ───────────
router.post("/admin/change-password", async (req: Request, res: Response) => {
  if (!requireAdmin(req, res)) return;
  const { newPassword, otpCode } = req.body as { newPassword?: string; otpCode?: string };
  if (!newPassword || newPassword.trim().length < 8) {
    res.status(400).json({ error: "New password must be at least 8 characters." });
    return;
  }
  if (!otpCode?.trim()) {
    res.status(400).json({ error: "OTP code is required." });
    return;
  }
  try {
    const valid = await verifyOtp(otpCode.trim(), "password_change", req.ip ?? undefined);
    if (!valid) {
      res.status(401).json({ error: "Invalid or expired OTP." });
      return;
    }
    await setAdminSecret(newPassword.trim());
    logger.info("Admin password changed via OTP");
    res.json({ ok: true, message: "Password changed. Please sign in again with your new password." });
  } catch (err) {
    logger.error({ err }, "POST /admin/change-password failed");
    res.status(500).json({ error: "Failed to change password." });
  }
});

export default router;
