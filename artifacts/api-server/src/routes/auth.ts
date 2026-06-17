/**
 * Auth routes — server-side profile management.
 *
 * POST /api/auth/mark-verified
 *   Called automatically by the frontend after any successful OTP verification
 *   (email or phone). Writes directly to the `profiles` table via pg pool,
 *   bypassing PostgREST's schema cache entirely.
 *
 * GET /api/auth/profile/:uid
 *   Returns the profile row for a given uid (used to check is_verified on load).
 */
import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";

const router: IRouter = Router();

/* ── POST /api/auth/mark-verified ────────────────────────────────────────────*/
router.post("/auth/mark-verified", async (req, res) => {
  const { uid, provider, identifier } = req.body as {
    uid?:        string;
    provider?:   string;
    identifier?: string;
  };

  if (!uid || typeof uid !== "string" || uid.length < 4) {
    res.status(400).json({ error: "uid is required" });
    return;
  }
  if (!provider || typeof provider !== "string") {
    res.status(400).json({ error: "provider is required" });
    return;
  }

  await pool.query(
    `INSERT INTO public.profiles (id, provider, identifier, is_verified, verified_at, updated_at)
     VALUES ($1, $2, $3, TRUE, NOW(), NOW())
     ON CONFLICT (id) DO UPDATE
       SET is_verified  = TRUE,
           verified_at  = COALESCE(profiles.verified_at, NOW()),
           provider     = EXCLUDED.provider,
           identifier   = COALESCE(EXCLUDED.identifier, profiles.identifier),
           updated_at   = NOW()`,
    [uid, provider, identifier ?? null],
  );

  res.json({ ok: true, uid, is_verified: true });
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
