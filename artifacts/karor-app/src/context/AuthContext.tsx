/**
 * AuthContext — Supabase authentication for the entire app.
 *
 * Supported providers:
 *   • Email / Password
 *   • Google OAuth
 *   • Facebook OAuth  (needs FACEBOOK_APP_ID in Supabase dashboard)
 *   • Apple OAuth     (needs Apple credentials in Supabase dashboard)
 *   • Phone OTP       (needs Twilio SID+Token in Supabase dashboard)
 *
 * Gracefully degrades to Guest Mode when Supabase is not yet configured.
 */
import {
  createContext, useContext, useEffect, useState, useCallback,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

interface AuthError { message: string }

interface AuthCtx {
  user:          User | null;
  userId:        string;
  displayName:   string;
  isLoading:     boolean;
  isGuest:       boolean;
  isConfigured:  boolean;
  setGuestName:  (name: string) => void;
  signInWithEmail:    (email: string, password: string) => Promise<{ error?: AuthError }>;
  signUpWithEmail:    (email: string, password: string, name: string) => Promise<{ error?: AuthError }>;
  signInWithGoogle:   () => Promise<{ error?: AuthError }>;
  signInWithFacebook: () => Promise<{ error?: AuthError }>;
  signInWithApple:    () => Promise<{ error?: AuthError }>;
  sendPhoneOtp:       (phone: string) => Promise<{ error?: AuthError }>;
  verifyPhoneOtp:     (phone: string, token: string) => Promise<{ error?: AuthError }>;
  signOut:            () => Promise<void>;
}

function getGuestId(): string {
  let id = localStorage.getItem("malik_user_id");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("malik_user_id", id); }
  return id;
}
function getGuestName(): string { return localStorage.getItem("malik_display_name") ?? ""; }

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,      setUser]      = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [guestName, setGuestNameState] = useState<string>(getGuestName);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) { setIsLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setIsLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string, name: string) => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signUp({
      email, password,
      options: { data: { display_name: name } },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + "/" },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const signInWithFacebook = useCallback(async () => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "facebook",
      options: { redirectTo: window.location.origin + "/" },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const signInWithApple = useCallback(async () => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "apple",
      options: { redirectTo: window.location.origin + "/" },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const sendPhoneOtp = useCallback(async (phone: string) => {
    try {
      const res  = await fetch(`${import.meta.env.BASE_URL}api/otp/send`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ phone }),
      });
      const data = await res.json() as { ok: boolean; error?: string; hint?: string };
      if (!data.ok) {
        if (data.error === "TRIAL_UNVERIFIED") {
          return { error: { message: data.hint ?? "This number is not verified in your Twilio trial account. Visit console.twilio.com → Verified Caller IDs to add it." } };
        }
        return { error: { message: data.error ?? "Failed to send OTP" } };
      }
      return {};
    } catch {
      return { error: { message: "Network error — please check your connection" } };
    }
  }, []);

  const verifyPhoneOtp = useCallback(async (phone: string, token: string) => {
    try {
      const res  = await fetch(`${import.meta.env.BASE_URL}api/otp/verify`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ phone, code: token }),
      });
      const data = await res.json() as { ok: boolean; error?: string; token?: string; user?: { id: string; phone: string } };
      if (!data.ok) return { error: { message: data.error ?? "Incorrect code" } };
      // Persist the app-level session token
      if (data.token) localStorage.setItem("app_session_token", data.token);
      return {};
    } catch {
      return { error: { message: "Network error — please check your connection" } };
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
  }, []);

  const setGuestName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 32);
    localStorage.setItem("malik_display_name", trimmed);
    setGuestNameState(trimmed);
  }, []);

  const isGuest     = !user;
  const userId      = user?.id ?? getGuestId();
  const displayName = user?.user_metadata?.["display_name"] as string
                    ?? user?.email?.split("@")[0]
                    ?? user?.phone
                    ?? guestName;

  return (
    <AuthContext.Provider value={{
      user, userId, displayName, isLoading,
      isGuest, isConfigured: isSupabaseConfigured,
      setGuestName,
      signInWithEmail, signUpWithEmail,
      signInWithGoogle, signInWithFacebook, signInWithApple,
      sendPhoneOtp, verifyPhoneOtp,
      signOut,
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
