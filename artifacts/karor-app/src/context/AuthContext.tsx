/**
 * AuthContext — unified authentication for the entire app.
 *
 * OTP methods (both 100% free):
 *   • Email OTP  — Supabase Auth (free forever, works immediately)
 *   • Phone OTP  — Firebase Phone Auth (free up to 10,000 SMS/month, no credit card)
 *
 * Verification flow (fully automated):
 *   • Any successful OTP → profile upserted with is_verified = true
 *   • `isVerified` exposed on context → blue badge renders everywhere
 */
import {
  createContext, useContext, useEffect, useState, useCallback, useRef,
  type ReactNode,
} from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type ConfirmationResult,
} from "firebase/auth";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { firebaseAuth, isFirebaseConfigured } from "@/lib/firebase";

/* ── Types ───────────────────────────────────────────────────────────────────*/

export interface AuthError { message: string }

interface AuthCtx {
  user:         SupabaseUser | null;
  userId:       string;
  displayName:  string;
  isLoading:    boolean;
  isGuest:      boolean;
  isVerified:   boolean;

  hasSupabase:  boolean;
  hasFirebase:  boolean;

  /* Email OTP — Supabase (free, instant) */
  sendEmailOtp:   (email: string) => Promise<{ error?: AuthError }>;
  verifyEmailOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;

  /* Phone OTP — Firebase (free up to 10k/month) */
  sendPhoneOtp:   (phone: string, recaptchaContainerId: string) => Promise<{ error?: AuthError }>;
  verifyPhoneOtp: (code: string) => Promise<{ error?: AuthError }>;

  /* Social OAuth */
  signInWithGoogle:   () => Promise<{ error?: AuthError }>;
  signInWithFacebook: () => Promise<{ error?: AuthError }>;
  signInWithApple:    () => Promise<{ error?: AuthError }>;

  signOut:      () => Promise<void>;
  setGuestName: (name: string) => void;
}

/* ── Guest helpers ───────────────────────────────────────────────────────────*/

function getGuestId(): string {
  let id = localStorage.getItem("malik_user_id");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("malik_user_id", id); }
  return id;
}
function getGuestName(): string { return localStorage.getItem("malik_display_name") ?? ""; }

/* ── Profile DB helpers ──────────────────────────────────────────────────────
 * All profile reads/writes go through the Express API server (direct pg),
 * avoiding PostgREST schema-cache delays entirely.
 */

const BASE = import.meta.env["BASE_URL"] ?? "/";
const API  = `${BASE.replace(/\/$/, "")}/api`;

async function upsertVerifiedProfile(opts: {
  provider:   "email" | "phone" | "google" | "facebook" | "apple";
  identifier?: string;
  token:       string;   // Supabase access token OR Firebase ID token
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
  } catch { /* badge is best-effort — never blocks the login UX */ }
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
  const [user,       setUser]       = useState<SupabaseUser | null>(null);
  const [isLoading,  setIsLoading]  = useState(isSupabaseConfigured);
  const [isVerified, setIsVerified] = useState(false);
  const [guestName,  setGuestNameState] = useState<string>(getGuestName);

  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const recaptchaRef    = useRef<RecaptchaVerifier   | null>(null);
  const firebaseUidRef  = useRef<string | null>(null);

  /* ── Supabase session sync ── */
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) { setIsLoading(false); return; }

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
      }
      setIsLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (u && session) {
        const metaVerified = u.user_metadata?.["is_verified"] === true;
        if (metaVerified) {
          setIsVerified(true);
        } else if (event === "SIGNED_IN") {
          // Auto-verify social OAuth users (Google, Facebook, Apple) the moment they land back
          // from the OAuth redirect. Email/phone OTP providers mark themselves verified explicitly.
          const provider = u.app_metadata?.["provider"] as string | undefined;
          const isSocial = ["google", "facebook", "apple"].includes(provider ?? "");
          if (isSocial) {
            await upsertVerifiedProfile({
              provider: provider as "google" | "facebook" | "apple",
              identifier: u.email ?? undefined,
              token: session.access_token,
            });
            await supabase!.auth.updateUser({ data: { is_verified: true } });
            setIsVerified(true);
          } else {
            const dbVerified = await fetchIsVerified(u.id);
            setIsVerified(dbVerified);
          }
        } else {
          // TOKEN_REFRESHED / USER_UPDATED — read existing DB state, don't write
          const dbVerified = await fetchIsVerified(u.id);
          setIsVerified(dbVerified);
        }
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
    const { data, error } = await supabase.auth.verifyOtp({
      email, token, type: "email",
    });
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

  /* ── Phone OTP — Firebase ── */

  const sendPhoneOtp = useCallback(async (phone: string, recaptchaContainerId: string) => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      return { error: { message: "Firebase not configured — follow the free setup guide below" } };
    }
    try {
      recaptchaRef.current?.clear();
      const verifier = new RecaptchaVerifier(firebaseAuth, recaptchaContainerId, {
        size: "invisible",
        callback: () => {},
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(firebaseAuth, phone, verifier);
      confirmationRef.current = result;
      return {};
    } catch (err) {
      return { error: { message: err instanceof Error ? err.message : "Failed to send OTP" } };
    }
  }, []);

  const verifyPhoneOtp = useCallback(async (code: string) => {
    if (!confirmationRef.current) {
      return { error: { message: "No OTP session — please request a new code" } };
    }
    try {
      const credential = await confirmationRef.current.confirm(code);
      confirmationRef.current = null;

      const fbUser = credential.user;
      firebaseUidRef.current = fbUser.uid;
      const idToken = await fbUser.getIdToken();

      await upsertVerifiedProfile({
        provider:   "phone",
        identifier: fbUser.phoneNumber ?? undefined,
        token:      idToken,
      });
      setIsVerified(true);
      return {};
    } catch {
      return { error: { message: "Incorrect code — please try again" } };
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
    confirmationRef.current = null;
    firebaseUidRef.current  = null;
    setIsVerified(false);
  }, []);

  const setGuestName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 32);
    localStorage.setItem("malik_display_name", trimmed);
    setGuestNameState(trimmed);
  }, []);

  /* ── Derived ── */

  const isGuest     = !user && !firebaseUidRef.current;
  const userId      = user?.id ?? firebaseUidRef.current ?? getGuestId();
  const displayName = (user?.user_metadata?.["display_name"] as string | undefined)
                   ?? user?.email?.split("@")[0]
                   ?? user?.phone
                   ?? guestName;

  return (
    <AuthContext.Provider value={{
      user, userId, displayName, isLoading, isGuest, isVerified,
      hasSupabase: isSupabaseConfigured,
      hasFirebase: isFirebaseConfigured,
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
