/**
 * AuthContext — unified authentication for the entire app.
 *
 * OTP methods:
 *   • Email OTP  — Supabase Auth (free, works immediately)
 *   • Phone OTP  — Server-side: WhatsApp (Meta Cloud API) → SMS (MSG91) fallback
 *
 * Verification flow:
 *   • Any successful OTP → profile row upserted with is_verified = true
 *   • `isVerified` exposed on context → blue badge renders everywhere
 *   • `deliveryChannel` tells the UI whether WhatsApp or SMS was used
 */
import {
  createContext, useContext, useEffect, useState, useCallback,
  type ReactNode,
} from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

/* ── Types ───────────────────────────────────────────────────────────────────*/

export interface AuthError { message: string }

interface PhoneSession {
  uid:   string;
  phone: string;
}

interface AuthCtx {
  user:            SupabaseUser | null;
  userId:          string;
  displayName:     string;
  isLoading:       boolean;
  isGuest:         boolean;
  isVerified:      boolean;
  deliveryChannel: "whatsapp" | "sms" | null;

  hasSupabase:  boolean;
  hasPhoneOtp:  boolean;    // always true — server handles provider config

  /* Email OTP — Supabase */
  sendEmailOtp:   (email: string) => Promise<{ error?: AuthError }>;
  verifyEmailOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;

  /* Phone OTP — WhatsApp → SMS (server-side) */
  sendPhoneOtp:   (phone: string) => Promise<{ error?: AuthError }>;
  verifyPhoneOtp: (phone: string, code: string) => Promise<{ error?: AuthError }>;

  /* Social OAuth */
  signInWithGoogle:   () => Promise<{ error?: AuthError }>;
  signInWithFacebook: () => Promise<{ error?: AuthError }>;
  signInWithApple:    () => Promise<{ error?: AuthError }>;

  signOut:      () => Promise<void>;
  setGuestName: (name: string) => void;
}

/* ── Guest + phone-session helpers ───────────────────────────────────────────*/

const PHONE_SESSION_KEY = "malik_phone_session";

function getGuestId(): string {
  let id = localStorage.getItem("malik_user_id");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("malik_user_id", id); }
  return id;
}
function getGuestName(): string { return localStorage.getItem("malik_display_name") ?? ""; }

function getStoredPhoneSession(): PhoneSession | null {
  try {
    const s = localStorage.getItem(PHONE_SESSION_KEY);
    return s ? JSON.parse(s) as PhoneSession : null;
  } catch { return null; }
}

/* ── Profile DB helpers ──────────────────────────────────────────────────────
 * All writes go through the Express API server (direct pg), bypassing PostgREST.
 */

const BASE = import.meta.env["BASE_URL"] ?? "/";
const API  = `${BASE.replace(/\/$/, "")}/api`;

async function upsertVerifiedProfile(opts: {
  provider:    "email" | "phone" | "google" | "facebook" | "apple";
  identifier?: string;
  token:       string;   // Supabase access token | Firebase ID token | OTP token
}): Promise<void> {
  try {
    await fetch(`${API}/auth/mark-verified`, {
      method:  "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": `Bearer ${opts.token}`,
      },
      body: JSON.stringify({ provider: opts.provider, identifier: opts.identifier }),
    });
  } catch { /* badge is best-effort; never breaks the UX */ }
}

async function fetchIsVerified(uid: string): Promise<boolean> {
  try {
    const r = await fetch(`${API}/auth/profile/${encodeURIComponent(uid)}`);
    if (!r.ok) return false;
    const d = await r.json() as { is_verified?: boolean };
    return d.is_verified ?? false;
  } catch { return false; }
}

/* ── Context ─────────────────────────────────────────────────────────────────*/

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,            setUser]            = useState<SupabaseUser | null>(null);
  const [isLoading,       setIsLoading]       = useState(isSupabaseConfigured);
  const [isVerified,      setIsVerified]      = useState(false);
  const [guestName,       setGuestNameState]  = useState<string>(getGuestName);
  const [phoneSession,    setPhoneSessionSt]  = useState<PhoneSession | null>(getStoredPhoneSession);
  const [deliveryChannel, setDeliveryChannel] = useState<"whatsapp" | "sms" | null>(null);

  function persistPhoneSession(s: PhoneSession | null) {
    setPhoneSessionSt(s);
    if (s) localStorage.setItem(PHONE_SESSION_KEY, JSON.stringify(s));
    else   localStorage.removeItem(PHONE_SESSION_KEY);
  }

  /* ── Supabase session sync ── */
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setIsLoading(false);
      // Check stored phone session verification even without Supabase
      const ps = getStoredPhoneSession();
      if (ps) fetchIsVerified(ps.uid).then(v => { if (v) setIsVerified(true); });
      return;
    }

    supabase.auth.getSession().then(async ({ data }) => {
      const u = data.session?.user ?? null;
      setUser(u);
      if (u) {
        const metaVerified = u.user_metadata?.["is_verified"] === true;
        if (metaVerified) {
          setIsVerified(true);
        } else {
          const dbVerified = await fetchIsVerified(u.id);
          setIsVerified(dbVerified);
        }
      } else {
        // No Supabase session — check stored phone session
        const ps = getStoredPhoneSession();
        if (ps) {
          const dbVerified = await fetchIsVerified(ps.uid);
          if (dbVerified) setIsVerified(true);
        }
      }
      setIsLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (_e, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (u) {
        const metaVerified = u.user_metadata?.["is_verified"] === true;
        setIsVerified(metaVerified || await fetchIsVerified(u.id));
      } else {
        setIsVerified(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  /* ── Email OTP — Supabase ── */

  const sendEmailOtp = useCallback(async (email: string) => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const verifyEmailOtp = useCallback(async (email: string, token: string) => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error) return { error: { message: error.message } };

    const uid = data.user?.id;
    if (uid && data.session?.access_token) {
      await supabase.auth.updateUser({ data: { is_verified: true } });
      await upsertVerifiedProfile({
        provider:   "email",
        identifier: email,
        token:      data.session.access_token,
      });
      setIsVerified(true);
    }
    return {};
  }, []);

  /* ── Phone OTP — WhatsApp → SMS (server-side) ── */

  const sendPhoneOtp = useCallback(async (phone: string) => {
    try {
      const r = await fetch(`${API}/otp/send`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ phone }),
      });
      const data = await r.json() as { channel?: "whatsapp" | "sms"; error?: string };
      if (!r.ok) return { error: { message: data.error ?? "Failed to send OTP" } };
      setDeliveryChannel(data.channel ?? null);
      return {};
    } catch {
      return { error: { message: "Network error — please try again" } };
    }
  }, []);

  const verifyPhoneOtp = useCallback(async (phone: string, code: string) => {
    try {
      const r = await fetch(`${API}/otp/verify`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ phone, code }),
      });
      const data = await r.json() as {
        verified?: boolean; uid?: string; token?: string; error?: string;
      };
      if (!r.ok || !data.verified || !data.uid || !data.token) {
        return { error: { message: data.error ?? "Incorrect code — please try again" } };
      }
      persistPhoneSession({ uid: data.uid, phone });
      await upsertVerifiedProfile({ provider: "phone", identifier: phone, token: data.token });
      setIsVerified(true);
      return {};
    } catch {
      return { error: { message: "Verification failed — please try again" } };
    }
  }, []);

  /* ── Social OAuth — Supabase ── */

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options:  { redirectTo: window.location.origin + "/" },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const signInWithFacebook = useCallback(async () => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "facebook",
      options:  { redirectTo: window.location.origin + "/" },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const signInWithApple = useCallback(async () => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "apple",
      options:  { redirectTo: window.location.origin + "/" },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  /* ── Sign out ── */

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    persistPhoneSession(null);
    setIsVerified(false);
    setDeliveryChannel(null);
  }, []);

  const setGuestName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 32);
    localStorage.setItem("malik_display_name", trimmed);
    setGuestNameState(trimmed);
  }, []);

  /* ── Derived ── */

  const isGuest    = !user && !phoneSession;
  const userId     = user?.id ?? phoneSession?.uid ?? getGuestId();
  const displayName =
    (user?.user_metadata?.["display_name"] as string | undefined)
    ?? user?.email?.split("@")[0]
    ?? user?.phone
    ?? phoneSession?.phone
    ?? guestName;

  return (
    <AuthContext.Provider value={{
      user, userId, displayName, isLoading, isGuest, isVerified,
      deliveryChannel,
      hasSupabase: isSupabaseConfigured,
      hasPhoneOtp: true,   // server handles provider config — always expose the tab
      sendEmailOtp, verifyEmailOtp,
      sendPhoneOtp, verifyPhoneOtp,
      signInWithGoogle, signInWithFacebook, signInWithApple,
      signOut, setGuestName,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
