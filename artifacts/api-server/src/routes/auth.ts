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

  await pool.query(
    `INSERT INTO public.profiles (id, provider, identifier, is_verified, verified_at, updated_at)
     VALUES ($1, $2, $3, TRUE, NOW(), NOW())
     ON CONFLICT (id) DO UPDATE
       SET is_verified = TRUE,
           verified_at = COALESCE(profiles.verified_at, NOW()),
           provider    = EXCLUDED.provider,
           identifier  = COALESCE(EXCLUDED.identifier, profiles.identifier),
           updated_at  = NOW()`,
    [identity.uid, provider, finalIdentifier],
  );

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

export default router;
