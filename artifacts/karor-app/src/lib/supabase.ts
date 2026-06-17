/**
 * Supabase client — singleton used throughout the Malik module.
 *
 * Environment variables (set in Replit Secrets):
 *   VITE_SUPABASE_URL      — your project URL (https://xxxx.supabase.co)
 *   VITE_SUPABASE_ANON_KEY — public anon key (safe to expose; RLS enforces access)
 *
 * Free tier limits (Spark plan, no credit card):
 *   • 50,000 monthly active users
 *   • 500 MB database storage
 *   • 5 GB bandwidth / month
 *   • Unlimited Realtime connections
 *   • Project pauses after 1 week of inactivity (resume in dashboard)
 *
 * Scale-up path: upgrade to Supabase Pro ($25/mo) — same code, no migration.
 */
import { createClient } from "@supabase/supabase-js";

const supabaseUrl  = import.meta.env["VITE_SUPABASE_URL"]  as string | undefined;
const supabaseKey  = import.meta.env["VITE_SUPABASE_ANON_KEY"] as string | undefined;

// Returns true only when both env vars are present and non-empty.
// Supports both old JWT format (eyJ…) and new publishable key format (sb_publishable_…).
export const isSupabaseConfigured =
  Boolean(supabaseUrl?.startsWith("https://")) &&
  Boolean(supabaseKey && supabaseKey.length > 10);

// Create client — when not configured the app degrades gracefully
// (guest mode via localStorage UUID, no real-time or auth)
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseKey!, {
      auth: {
        persistSession:       true,
        autoRefreshToken:     true,
        detectSessionInUrl:   true,
        storageKey:           "malik_auth_session",
      },
      realtime: {
        params: {
          eventsPerSecond: 10, // Free-tier friendly rate limit
        },
      },
    })
  : null;

// ── Database row types ────────────────────────────────────────────────────────

export interface DbProfile {
  id:           string;          // Supabase UID (email/social) or Firebase UID (phone)
  provider:     string;          // 'email' | 'phone' | 'google' | 'facebook' | 'apple'
  identifier:   string | null;   // email address or phone number
  is_verified:  boolean;
  verified_at:  string | null;
  display_name: string | null;
  created_at:   string;
  updated_at:   string;
}

export interface DbMalikRoom {
  id:         string;
  type:       "direct" | "group";
  name:       string | null;
  created_by: string;
  created_at: string;
}

export interface DbMalikRoomMember {
  id:           number;
  room_id:      string;
  user_id:      string;
  display_name: string;
  public_key:   string;
  joined_at:    string;
}

export interface DbMalikMessage {
  id:                number;
  room_id:           string;
  sender_id:         string;
  encrypted_content: string;
  iv:                string;
  created_at:        string;
}

export interface DbCallSession {
  id:               number;
  caller_id:        string;
  callee_id:        string;
  call_type:        "audio" | "video";
  status:           string;
  duration_seconds: number | null;
  started_at:       string;
  ended_at:         string | null;
}
