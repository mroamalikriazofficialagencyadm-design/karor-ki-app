/**
 * Token verification helpers — server-side validation of Supabase JWTs
 * and Firebase ID tokens. No Admin SDKs required.
 *
 * Supabase:  calls /auth/v1/user with the Bearer token  (Supabase validates it)
 * Firebase:  calls identitytoolkit accounts:lookup       (Google validates it)
 */

const SUPABASE_URL = process.env["VITE_SUPABASE_URL"]   ?? "";
const SUPABASE_KEY = process.env["VITE_SUPABASE_ANON_KEY"] ?? "";
const FIREBASE_KEY = process.env["VITE_FIREBASE_API_KEY"]  ?? "";

export interface VerifiedIdentity {
  uid:      string;
  email?:   string;
  phone?:   string;
  provider: "supabase" | "firebase";
}

/**
 * Validate a Supabase access token.
 * Returns the user's uid + email on success; throws on invalid/expired token.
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

/**
 * Validate a Firebase ID token via Google's identitytoolkit REST endpoint.
 * Returns the user's uid + phone on success; throws on invalid/expired token.
 * Falls back gracefully when VITE_FIREBASE_API_KEY is not yet configured.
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
