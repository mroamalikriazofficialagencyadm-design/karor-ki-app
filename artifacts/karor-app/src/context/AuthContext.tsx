/**
 * AuthContext — Supabase authentication state for the Malik module.
 *
 * Provides:
 *   • user         — Supabase User object (null if signed out)
 *   • userId       — UUID string (Supabase user.id or fallback localStorage UUID)
 *   • displayName  — user's display name
 *   • isLoading    — true while session is being restored
 *   • isGuest      — using anonymous localStorage identity (no Supabase auth)
 *   • signInWithEmail / signUpWithEmail / signInWithGoogle / signOut
 *
 * Degradation:
 *   When VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set, the hook
 *   returns guest mode automatically (localStorage UUID). This lets the app
 *   work in development without Supabase credentials.
 */
import {
  createContext, useContext, useEffect, useState, useCallback,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

// ── Types ─────────────────────────────────────────────────────────────────────

interface AuthError { message: string }

interface AuthCtx {
  user:          User | null;
  userId:        string;
  displayName:   string;
  isLoading:     boolean;
  isGuest:       boolean;
  isConfigured:  boolean;
  setGuestName:  (name: string) => void;
  signInWithEmail:  (email: string, password: string) => Promise<{ error?: AuthError }>;
  signUpWithEmail:  (email: string, password: string, name: string) => Promise<{ error?: AuthError }>;
  signInWithGoogle: () => Promise<{ error?: AuthError }>;
  signOut:          () => Promise<void>;
}

// ── Guest ID helpers ──────────────────────────────────────────────────────────

function getGuestId(): string {
  let id = localStorage.getItem("malik_user_id");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("malik_user_id", id); }
  return id;
}
function getGuestName(): string { return localStorage.getItem("malik_display_name") ?? ""; }

// ── Context ───────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,      setUser]      = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);
  const [guestName, setGuestNameState] = useState<string>(getGuestName);

  // ── Restore session on mount ──────────────────────────────────────────────
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setIsLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setIsLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  // ── Auth actions ──────────────────────────────────────────────────────────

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
      options: { redirectTo: window.location.origin + "/malik" },
    });
    return error ? { error: { message: error.message } } : {};
  }, []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
  }, []);

  const setGuestName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 32);
    localStorage.setItem("malik_display_name", trimmed);
    setGuestNameState(trimmed);
  }, []);

  // ── Derived state ─────────────────────────────────────────────────────────
  const isGuest      = !user;
  const userId       = user?.id ?? getGuestId();
  const displayName  = user?.user_metadata?.["display_name"] as string
                     ?? user?.email?.split("@")[0]
                     ?? guestName;

  return (
    <AuthContext.Provider value={{
      user, userId, displayName, isLoading,
      isGuest, isConfigured: isSupabaseConfigured,
      setGuestName,
      signInWithEmail, signUpWithEmail, signInWithGoogle, signOut,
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
