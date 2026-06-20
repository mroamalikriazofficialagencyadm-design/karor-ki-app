/**
 * User routes — rating + security settings.
 *
 * POST /api/user/rating
 *   Saves 1-5 star rating for an authenticated user.
 *   Body: { userId, rating: 1|2|3|4|5 }
 *
 * GET /api/user/rating/:uid
 *   Returns { rated: boolean, rating: number|null }
 *
 * GET /api/user/security/:uid
 *   Returns security setting flags for a user.
 *
 * POST /api/user/security/:uid
 *   Saves security setting flags.
 */
import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";

const router: IRouter = Router();

// ── POST /api/user/rating ─────────────────────────────────────────────────────
router.post("/user/rating", async (req, res) => {
  const { userId, rating } = req.body as { userId?: string; rating?: number };

  if (!userId || typeof userId !== "string") {
    res.status(400).json({ error: "userId required" });
    return;
  }
  if (!rating || typeof rating !== "number" || rating < 1 || rating > 5) {
    res.status(400).json({ error: "rating must be 1–5" });
    return;
  }

  try {
    await pool.query(
      `UPDATE profiles SET rating = $1, rated_at = NOW() WHERE id = $2`,
      [rating, userId],
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: "Failed to save rating" });
  }
});

// ── GET /api/user/rating/:uid ─────────────────────────────────────────────────
router.get("/user/rating/:uid", async (req, res) => {
  const { uid } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT rating, rated_at FROM profiles WHERE id = $1`,
      [uid],
    );
    if (rows.length === 0) {
      res.json({ rated: false, rating: null });
      return;
    }
    const row = rows[0] as { rating: number | null; rated_at: string | null };
    res.json({ rated: row.rating === 5, rating: row.rating });
  } catch {
    res.json({ rated: false, rating: null });
  }
});

// ── GET /api/user/security/:uid ───────────────────────────────────────────────
router.get("/user/security/:uid", async (req, res) => {
  const { uid } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT app_lock_enabled, biometric_enabled, privacy_shield,
              secure_clipboard, auto_lock_minutes
       FROM profiles WHERE id = $1`,
      [uid],
    );
    if (rows.length === 0) {
      res.json({
        appLockEnabled:   false,
        biometricEnabled: false,
        privacyShield:    true,
        secureClipboard:  true,
        autoLockMinutes:  5,
      });
      return;
    }
    const r = rows[0] as {
      app_lock_enabled:  boolean;
      biometric_enabled: boolean;
      privacy_shield:    boolean;
      secure_clipboard:  boolean;
      auto_lock_minutes: number;
    };
    res.json({
      appLockEnabled:   r.app_lock_enabled,
      biometricEnabled: r.biometric_enabled,
      privacyShield:    r.privacy_shield,
      secureClipboard:  r.secure_clipboard,
      autoLockMinutes:  r.auto_lock_minutes,
    });
  } catch {
    res.status(500).json({ error: "Failed to fetch security settings" });
  }
});

// ── POST /api/user/security/:uid ──────────────────────────────────────────────
router.post("/user/security/:uid", async (req, res) => {
  const { uid } = req.params;
  const {
    appLockEnabled,
    biometricEnabled,
    privacyShield,
    secureClipboard,
    autoLockMinutes,
  } = req.body as {
    appLockEnabled?:  boolean;
    biometricEnabled?:boolean;
    privacyShield?:   boolean;
    secureClipboard?: boolean;
    autoLockMinutes?: number;
  };

  try {
    await pool.query(
      `UPDATE profiles
       SET app_lock_enabled  = COALESCE($1, app_lock_enabled),
           biometric_enabled = COALESCE($2, biometric_enabled),
           privacy_shield    = COALESCE($3, privacy_shield),
           secure_clipboard  = COALESCE($4, secure_clipboard),
           auto_lock_minutes = COALESCE($5, auto_lock_minutes)
       WHERE id = $6`,
      [appLockEnabled, biometricEnabled, privacyShield, secureClipboard, autoLockMinutes, uid],
    );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Failed to save security settings" });
  }
});

// ── POST /api/user/pin/:uid ───────────────────────────────────────────────────
// Stores a SHA-256 hash of the PIN (never the raw PIN).
router.post("/user/pin/:uid", async (req, res) => {
  const { uid }     = req.params;
  const { pinHash } = req.body as { pinHash?: string };
  if (!pinHash || typeof pinHash !== "string" || pinHash.length !== 64) {
    res.status(400).json({ error: "pinHash must be a 64-char hex SHA-256 digest" });
    return;
  }
  try {
    await pool.query(
      `UPDATE profiles SET security_pin_hash = $1, app_lock_enabled = true WHERE id = $2`,
      [pinHash, uid],
    );
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Failed to save PIN" });
  }
});

// ── GET /api/user/pin/:uid ────────────────────────────────────────────────────
router.get("/user/pin/:uid", async (req, res) => {
  const { uid } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT security_pin_hash FROM profiles WHERE id = $1`,
      [uid],
    );
    const row = (rows[0] ?? {}) as { security_pin_hash: string | null };
    res.json({ hasPin: !!row.security_pin_hash, pinHash: row.security_pin_hash });
  } catch {
    res.status(500).json({ error: "Failed" });
  }
});

export default router;
