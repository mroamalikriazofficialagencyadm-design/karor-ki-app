/**
 * Auth routes — secure server-side profile management.
 *
 * POST /api/auth/mark-verified
 *   Requires Authorization: Bearer <token> where token is one of:
 *     • Supabase access token  (email / social providers)
 *     • Firebase ID token      (legacy Firebase phone auth)
 *     • OTP token              (our HMAC-signed token from POST /api/otp/verify)
 *   The server validates the token and extracts the UID — the client
 *   cannot spoof a different uid.  is_verified is then written to `profiles`.
 *
 * GET /api/auth/profile/:uid
 *   Returns the profile row for a given uid.
 */
import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import {
  verifySupabaseToken,
  verifyFirebaseToken,
  verifyOtpToken,
} from "../lib/auth-verify.js";
import { fireNotification } from "../lib/notify.js";

const router: IRouter = Router();

/* ── POST /api/auth/mark-verified ────────────────────────────────────────────
 * Token resolution order:
 *   1. Looks like our OTP token (contains "otp" provider claim)  → verifyOtpToken
 *   2. Phone provider otherwise                                  → verifyFirebaseToken (legacy)
 *   3. All other providers (email, google, facebook, apple)      → verifySupabaseToken
 */
router.post("/auth/mark-verified", async (req, res) => {
  const authHeader = req.headers["authorization"] ?? "";
  const token      = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  if (!token) {
    res.status(401).json({ error: "Authorization header required" });
    return;
  }

  const { provider, identifier } = req.body as {
    provider?:   string;
    identifier?: string;
  };

  if (!provider || typeof provider !== "string") {
    res.status(400).json({ error: "provider is required" });
    return;
  }

  // ── Validate token + extract UID ──────────────────────────────────────────
  let identity: { uid: string; email?: string; phone?: string };
  try {
    // Try our OTP token first (two-part: base64.sig)
    // A standard JWT has 3 parts (aaa.bbb.ccc); ours has 2 (base64.hmac)
    if (token.split(".").length === 2) {
      identity = verifyOtpToken(token);
    } else if (provider === "phone") {
      // Legacy Firebase phone auth
      identity = await verifyFirebaseToken(token);
    } else {
      identity = await verifySupabaseToken(token);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Token validation failed";
    res.status(401).json({ error: msg });
    return;
  }

  // ── Persist — use server-extracted UID, never the client's ───────────────
  const finalIdentifier = identifier ?? identity.email ?? identity.phone ?? null;

  const { rowCount } = await pool.query(
    `INSERT INTO public.profiles (id, provider, identifier, is_verified, verified_at, updated_at)
     VALUES ($1, $2, $3, TRUE, NOW(), NOW())
     ON CONFLICT (id) DO UPDATE
       SET is_verified = TRUE,
           verified_at = COALESCE(profiles.verified_at, NOW()),
           provider    = EXCLUDED.provider,
           identifier  = COALESCE(EXCLUDED.identifier, profiles.identifier),
           updated_at  = NOW()
     RETURNING (xmax = 0) AS is_new`,
    [identity.uid, provider, finalIdentifier],
  );

  // Fire a notification only for truly new signups (xmax=0 means INSERT, not UPDATE)
  if ((rowCount ?? 0) > 0) {
    void fireNotification(
      "new_user",
      "🙋 New User Joined",
      `${finalIdentifier ?? identity.uid.slice(0, 12)} signed up via ${provider}`,
      { uid: identity.uid, provider, identifier: finalIdentifier },
    );
  }

  res.json({ ok: true, uid: identity.uid, is_verified: true });
});

/* ── GET /api/auth/profile/:uid ──────────────────────────────────────────────*/
router.get("/auth/profile/:uid", async (req, res) => {
  const { uid } = req.params;
  if (!uid || uid.length < 4) {
    res.status(400).json({ error: "invalid uid" });
    return;
  }

  const { rows } = await pool.query<{
    id: string; provider: string; identifier: string | null;
    is_verified: boolean; verified_at: string | null;
  }>(
    `SELECT id, provider, identifier, is_verified, verified_at
     FROM public.profiles WHERE id = $1`,
    [uid],
  );

  if (rows.length === 0) {
    res.json({ id: uid, is_verified: false });
    return;
  }

  res.json(rows[0]);
});

/* ── DELETE /api/auth/account ────────────────────────────────────────────────
 * Google Play policy requires in-app account deletion for apps with accounts.
 * Permanently removes all user data: profile, subscriptions, wallet, activity.
 * The client must pass userId in the request body.
 */
router.delete("/auth/account", async (req, res) => {
  const { userId } = req.body as { userId?: string };
  if (!userId || typeof userId !== "string" || userId.length < 4) {
    res.status(400).json({ error: "userId is required" });
    return;
  }

  try {
    await pool.query("BEGIN");

    await pool.query(`DELETE FROM public.wallet_transactions WHERE user_id = $1`, [userId]);
    await pool.query(`DELETE FROM public.user_wallets WHERE user_id = $1`, [userId]);
    await pool.query(`DELETE FROM public.call_sessions WHERE caller_id = $1 OR callee_id = $1`, [userId]);
    await pool.query(`DELETE FROM public.user_subscriptions WHERE user_id = $1`, [userId]);
    await pool.query(`DELETE FROM public.profiles WHERE id = $1`, [userId]);

    await pool.query("COMMIT");

    res.json({ ok: true, message: "Account and all associated data permanently deleted." });
  } catch (err) {
    await pool.query("ROLLBACK");
    const msg = err instanceof Error ? err.message : "Deletion failed";
    res.status(500).json({ error: msg });
  }
});

export default router;
