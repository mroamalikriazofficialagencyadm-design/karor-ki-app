/**
 * Auth routes — secure server-side profile management.
 *
 * POST /api/auth/mark-verified
 *   Requires a valid auth token in the Authorization header.
 *   The server validates the token and extracts the UID — the client
 *   cannot forge a different UID. is_verified is then written to `profiles`.
 *
 *   Header:  Authorization: Bearer <supabase-access-token | firebase-id-token>
 *   Body:    { provider: "email"|"phone"|"google"|"facebook"|"apple", identifier?: string }
 *
 * GET /api/auth/profile/:uid
 *   Returns the profile row for a given uid.
 */
import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import { verifySupabaseToken, verifyFirebaseToken } from "../lib/auth-verify.js";

const router: IRouter = Router();

/* ── POST /api/auth/mark-verified ────────────────────────────────────────────
 * Security model:
 *   1. Extract Bearer token from Authorization header
 *   2. Phone provider  → validate via Firebase identitytoolkit (Google verifies)
 *   3. All other providers → validate via Supabase /auth/v1/user (Supabase verifies)
 *   4. Use the UID returned by the validated token — ignore any client-sent uid
 *   5. Write is_verified = TRUE to the profiles table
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

  // ── Validate token and extract UID ────────────────────────────────────────
  let identity: { uid: string; email?: string; phone?: string };
  try {
    if (provider === "phone") {
      identity = await verifyFirebaseToken(token);
    } else {
      identity = await verifySupabaseToken(token);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Token validation failed";
    res.status(401).json({ error: msg });
    return;
  }

  // ── Persist verification — use server-extracted UID, never client's ───────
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
