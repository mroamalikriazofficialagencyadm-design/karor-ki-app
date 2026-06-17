/**
 * Token verification helpers — server-side validation of Supabase JWTs,
 * Firebase ID tokens, and our own HMAC-signed OTP tokens.
 *
 * Supabase:    calls /auth/v1/user with the Bearer token (Supabase validates)
 * Firebase:    calls identitytoolkit accounts:lookup   (Google validates)
 * OTP token:   verifies SESSION_SECRET HMAC signature  (local, no network call)
 */
import { createHmac } from "crypto";

const SUPABASE_URL = process.env["VITE_SUPABASE_URL"]    ?? "";
const SUPABASE_KEY = process.env["VITE_SUPABASE_ANON_KEY"] ?? "";
const FIREBASE_KEY = process.env["VITE_FIREBASE_API_KEY"]  ?? "";

export interface VerifiedIdentity {
  uid:      string;
  email?:   string;
  phone?:   string;
  provider: "supabase" | "firebase" | "otp";
}

/* ── Supabase JWT ─────────────────────────────────────────────────────────────
 * Validates via Supabase REST — no secret key needed, Supabase handles it.
 */
export async function verifySupabaseToken(token: string): Promise<VerifiedIdentity> {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("Supabase not configured on server");

  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_KEY,
    },
  });

  if (!r.ok) {
    const body = await r.text().catch(() => r.statusText);
    throw new Error(`Invalid Supabase token: ${r.status} ${body.slice(0, 120)}`);
  }

  const user = await r.json() as { id: string; email?: string };
  if (!user?.id) throw new Error("Supabase token returned no user id");

  return { uid: user.id, email: user.email, provider: "supabase" };
}

/* ── Firebase ID token ────────────────────────────────────────────────────────
 * Validates via Google's identitytoolkit REST endpoint — no Admin SDK needed.
 */
export async function verifyFirebaseToken(token: string): Promise<VerifiedIdentity> {
  if (!FIREBASE_KEY) throw new Error("Firebase API key not configured on server — add VITE_FIREBASE_API_KEY to Replit Secrets");

  const r = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_KEY}`,
    {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ idToken: token }),
    },
  );

  if (!r.ok) {
    const body = await r.text().catch(() => r.statusText);
    throw new Error(`Invalid Firebase token: ${r.status} ${body.slice(0, 120)}`);
  }

  const data = await r.json() as { users?: { localId: string; phoneNumber?: string }[] };
  const fbUser = data.users?.[0];
  if (!fbUser?.localId) throw new Error("Firebase token returned no user");

  return { uid: fbUser.localId, phone: fbUser.phoneNumber, provider: "firebase" };
}

/* ── OTP token ────────────────────────────────────────────────────────────────
 * Our own short-lived token: base64url(payload) + "." + base64url(HMAC-SHA256).
 * Issued by POST /api/otp/verify — signed with SESSION_SECRET.
 */
export function verifyOtpToken(token: string): VerifiedIdentity {
  const dotIdx = token.lastIndexOf(".");
  if (dotIdx < 0) throw new Error("Invalid OTP token format");

  const b64 = token.slice(0, dotIdx);
  const sig  = token.slice(dotIdx + 1);

  const secret   = process.env["SESSION_SECRET"] ?? "dev-secret";
  const expected = createHmac("sha256", secret).update(b64).digest("base64url");
  if (expected !== sig) throw new Error("OTP token signature invalid");

  const payload = JSON.parse(Buffer.from(b64, "base64url").toString()) as {
    uid: string; phone?: string; exp?: number; provider?: string;
  };

  if (!payload?.uid) throw new Error("OTP token has no uid");
  if (payload.exp && Date.now() > payload.exp) throw new Error("OTP token expired");
  if (payload.provider !== "otp") throw new Error("Not an OTP token");

  return { uid: payload.uid, phone: payload.phone, provider: "otp" };
}
