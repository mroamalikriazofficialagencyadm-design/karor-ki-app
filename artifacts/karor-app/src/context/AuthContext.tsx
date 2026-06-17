/**
 * AuthContext — unified authentication for the entire app.
 *
 * Two free OTP methods (no paid SMS ever):
 *   • Email OTP   — via Supabase Auth (free, works immediately, no extra setup)
 *   • Phone OTP   — via Firebase Phone Auth (free up to 10k/month, needs free Firebase project)
 *
 * Social OAuth (all free):
 *   • Google, Facebook, Apple — via Supabase OAuth
 *
 * Gracefully degrades to Guest Mode when neither is configured.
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
  /* State */
  user:         SupabaseUser | null;
  userId:       string;
  displayName:  string;
  isLoading:    boolean;
  isGuest:      boolean;

  /* Capabilities */
  hasSupabase:  boolean;
  hasFirebase:  boolean;

  /* Email OTP (Supabase — free, works now) */
  sendEmailOtp:   (email: string) => Promise<{ error?: AuthError }>;
  verifyEmailOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;

  /* Phone OTP (Firebase — free, needs free Firebase project) */
  sendPhoneOtp:   (phone: string, recaptchaContainerId: string) => Promise<{ error?: AuthError }>;
  verifyPhoneOtp: (code: string) => Promise<{ error?: AuthError }>;

  /* Social OAuth */
  signInWithGoogle:   () => Promise<{ error?: AuthError }>;
  signInWithFacebook: () => Promise<{ error?: AuthError }>;
  signInWithApple:    () => Promise<{ error?: AuthError }>;

  signOut:     () => Promise<void>;
  setGuestName:(name: string) => void;
}

/* ── Guest helpers ───────────────────────────────────────────────────────────*/

function getGuestId(): string {
  let id = localStorage.getItem("malik_user_id");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("malik_user_id", id); }
  return id;
}
function getGuestName(): string { return localStorage.getItem("malik_display_name") ?? ""; }

/* ── Context ─────────────────────────────────────────────────────────────────*/

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,      setUser]      = useState<SupabaseUser | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [guestName, setGuestNameState] = useState<string>(getGuestName);

  // Firebase phone confirmation result (held between send → verify)
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const recaptchaRef    = useRef<RecaptchaVerifier | null>(null);

  /* ── Supabase session sync ── */
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) { setIsLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setIsLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  /* ── Email OTP — Supabase (free, works immediately) ── */

  const sendEmailOtp = useCallback(async (email: string) => {
    if (!supabase) return { error: { message: "Supabase not configured — add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to Replit Secrets" } };
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const verifyEmailOtp = useCallback(async (email: string, token: string) => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    return error ? { error: { message: error.message } } : {};
  }, []);

  /* ── Phone OTP — Firebase (free, up to 10k/month) ── */

  const sendPhoneOtp = useCallback(async (phone: string, recaptchaContainerId: string) => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      return { error: { message: "Firebase not configured — see the setup guide below to activate free phone OTP" } };
    }
    try {
      // Tear down any existing reCAPTCHA before creating a new one
      recaptchaRef.current?.clear();

      const verifier = new RecaptchaVerifier(firebaseAuth, recaptchaContainerId, {
        size:     "invisible",
        callback: () => { /* auto-resolved */ },
      });
      recaptchaRef.current = verifier;

      const result = await signInWithPhoneNumber(firebaseAuth, phone, verifier);
      confirmationRef.current = result;
      return {};
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to send OTP";
      return { error: { message: msg } };
    }
  }, []);

  const verifyPhoneOtp = useCallback(async (code: string) => {
    if (!confirmationRef.current) {
      return { error: { message: "No OTP session — please request a new code" } };
    }
    try {
      await confirmationRef.current.confirm(code);
      confirmationRef.current = null;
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
  }, []);

  const setGuestName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 32);
    localStorage.setItem("malik_display_name", trimmed);
    setGuestNameState(trimmed);
  }, []);

  /* ── Derived state ── */

  const isGuest     = !user;
  const userId      = user?.id ?? getGuestId();
  const displayName = (user?.user_metadata?.["display_name"] as string | undefined)
                   ?? user?.email?.split("@")[0]
                   ?? user?.phone
                   ?? guestName;

  return (
    <AuthContext.Provider value={{
      user, userId, displayName, isLoading, isGuest,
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
