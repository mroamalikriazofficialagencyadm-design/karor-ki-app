/**
 * Karor Admin — God Mode Control Panel
 * Route: /admin
 *
 * Auth: Step 1 — Google OAuth (Supabase)
 *       Step 2 — Admin password (ADMIN_SECRET env var)
 *
 * Tabs: Overview · Content Engine · Business · Global Config · Users & Security · System
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard, Film, DollarSign, Settings, Users, Cpu,
  Lock, Eye, EyeOff, Plus, Pencil, Trash2, X, Check, RefreshCw,
  Search, ShieldCheck, Globe, Mail, Link2, ToggleLeft, ToggleRight,
  Loader2, AlertCircle, ChevronDown, ChevronUp, Radio, Tv, PlaySquare,
  Ban, LogOut, Star, Crown, Activity, Zap, Server, Bot, TrendingUp,
  Save, ExternalLink, Copy, RotateCcw, CheckCircle2, XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";

const BASE        = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api         = (p: string) => `${BASE}/api${p}`;
const SS_KEY      = "karor_admin_secret";
// Allowed admin Gmail — set via VITE_ADMIN_EMAIL env var (falls back to open if not set)
const ADMIN_EMAIL = (import.meta.env["VITE_ADMIN_EMAIL"] as string | undefined)?.toLowerCase().trim() ?? "";

// ─── Types ─────────────────────────────────────────────────────────────────
interface Plan {
  id: string; label: string; price: number; duration_days: number;
  stripe_price_id: string | null;
  features: Record<string, boolean>;
  is_active: boolean; updated_at: string;
}
interface MediaItem {
  id: number; title: string; type: "movie" | "drama" | "clip";
  videoUrl: string; country: string; language: string;
  thumbnailUrl: string | null; description: string | null;
  year: number | null; isActive: boolean; createdAt: string;
}
interface Channel {
  id: number; name: string; stream_url: string; country: string;
  language: string; category: string; logo: string | null; is_active: boolean;
}
interface UserRow {
  id: string; identifier: string; displayName: string | null;
  provider: string; createdAt: string;
  subscription: { status: string; planId: string; expiresAt: string } | null;
}
interface AdminStats {
  totalUsers: number; totalRevenue: number; activeSubscriptions: number;
  totalContent: number; botHealth: string; serverUptime: string;
}

const TABS = [
  { id: "overview",  label: "Overview",       icon: LayoutDashboard },
  { id: "content",   label: "Content Engine",  icon: Film },
  { id: "business",  label: "Business",        icon: DollarSign },
  { id: "config",    label: "Global Config",   icon: Settings },
  { id: "users",     label: "Users & Security",icon: Users },
  { id: "system",    label: "System",          icon: Cpu },
] as const;
type TabId = typeof TABS[number]["id"];

const FEATURES: { key: string; label: string; desc: string }[] = [
  { key: "adFree",          label: "Ad-Free",          desc: "No advertisements" },
  { key: "vipBadge",        label: "VIP Badge",        desc: "Gold badge on profile" },
  { key: "hdQuality",       label: "HD Quality",       desc: "720p / 1080p streams" },
  { key: "prioritySupport", label: "Priority Support", desc: "Front-of-queue support" },
  { key: "earlyAccess",     label: "Early Access",     desc: "New features first" },
  { key: "downloadable",    label: "Offline Downloads", desc: "Save for offline" },
];

// ─── Helpers ───────────────────────────────────────────────────────────────
async function apiFetch(path: string, secret: string, opts: RequestInit = {}) {
  const r = await fetch(api(path), {
    ...opts,
    headers: { "Content-Type": "application/json", "X-Admin-Secret": secret, ...(opts.headers ?? {}) },
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `HTTP ${r.status}`);
  return r.json();
}

function toast(msg: string, ok = true) {
  const el = document.createElement("div");
  el.className = cn(
    "fixed bottom-6 right-6 z-[9999] px-4 py-2.5 rounded-lg text-sm font-medium shadow-xl transition-all",
    ok ? "bg-emerald-600 text-white" : "bg-red-600 text-white",
  );
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// ─── Admin Login Card (unified: Google + email display + password) ──────────
function AuthGate({ onAuth }: { onAuth: (s: string) => void }) {
  const { userId, user } = useAuth();

  const authProvider = user?.app_metadata?.["provider"] as string | undefined;
  const isGoogleUser = !!userId && authProvider === "google";

  // Always-editable email field — auto-filled after Google OAuth
  const [emailInput, setEmailInput] = useState("");
  const [googleVerified, setGoogleVerified] = useState(false);

  // Password state
  const [password, setPassword] = useState("");
  const [showPw, setShowPw]     = useState(false);
  const [formErr, setFormErr]   = useState("");
  const [busy, setBusy]         = useState(false);

  // Google OAuth state
  const [gLoading, setGLoading] = useState(false);
  const [gErr, setGErr]         = useState("");

  // After Google OAuth redirect — auto-fill email (keep field editable)
  useEffect(() => {
    if (isGoogleUser && supabase) {
      supabase.auth.getUser().then(({ data }) => {
        const email = data.user?.email ?? "";
        if (email) { setEmailInput(email); setGoogleVerified(true); }
      });
    } else if (!isGoogleUser) {
      setGoogleVerified(false);
    }
  }, [isGoogleUser]);

  async function handleGoogleLogin() {
    if (!supabase) { setGErr("Supabase is not configured."); return; }
    setGLoading(true); setGErr("");
    try {
      const redirectTo = window.location.origin + window.location.pathname;
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      if (error) throw error;
    } catch (e: unknown) {
      setGErr(e instanceof Error ? e.message : "Google sign-in failed.");
      setGLoading(false);
    }
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setFormErr("");
    const email = emailInput.toLowerCase().trim();
    if (!email) { setFormErr("Please enter your email address."); return; }
    if (!password.trim()) { setFormErr("Please enter the admin password."); return; }
    // Email whitelist gate
    if (ADMIN_EMAIL && email !== ADMIN_EMAIL) {
      setFormErr("This email is not authorised to access the admin panel.");
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/admin/stats", password.trim());
      sessionStorage.setItem(SS_KEY, password.trim());
      onAuth(password.trim());
    } catch { setFormErr("Wrong admin password — try again."); }
    setBusy(false);
  }

  async function handleSignOut() {
    await supabase?.auth.signOut();
    sessionStorage.removeItem(SS_KEY);
    setEmailInput(""); setGoogleVerified(false); setPassword(""); setFormErr("");
  }

  // Header icon derived from state
  const headerState: "idle" | "verified" | "denied" =
    !googleVerified ? "idle"
    : (ADMIN_EMAIL && emailInput.toLowerCase().trim() !== ADMIN_EMAIL) ? "denied"
    : "verified";

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4">
      {/* Ambient glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[500px] h-[500px] rounded-full bg-amber-500/5 blur-3xl" />
        <div className="absolute bottom-1/4 right-1/3 w-64 h-64 rounded-full bg-violet-500/4 blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="relative w-full max-w-[380px]"
      >
        {/* ── Main card ── */}
        <div className="bg-[#111]/95 backdrop-blur-xl border border-white/[0.08] rounded-2xl shadow-2xl overflow-hidden">

          {/* Top accent line */}
          <div className={cn(
            "h-0.5 w-full transition-colors duration-500",
            headerState === "denied"   ? "bg-gradient-to-r from-transparent via-red-500 to-transparent"
            : headerState === "verified" ? "bg-gradient-to-r from-transparent via-emerald-500 to-transparent"
            : "bg-gradient-to-r from-transparent via-amber-500 to-transparent",
          )} />

          <div className="p-8 space-y-6">
            {/* ── Header ── */}
            <div className="flex items-center gap-4">
              <div className={cn(
                "w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 transition-all duration-300",
                headerState === "denied"   ? "bg-red-500/10 border-red-500/30"
                : headerState === "verified" ? "bg-emerald-500/10 border-emerald-500/30"
                : "bg-amber-500/10 border-amber-500/30",
              )}>
                {headerState === "denied"   ? <Ban className="w-6 h-6 text-red-400" />
                : headerState === "verified" ? <ShieldCheck className="w-6 h-6 text-emerald-400" />
                : <Zap className="w-6 h-6 text-amber-400" />}
              </div>
              <div>
                <h1 className="text-white font-bold text-lg leading-tight tracking-tight">God Mode</h1>
                <p className="text-white/35 text-xs mt-0.5">Karor Admin Control Panel</p>
              </div>
            </div>

            {/* ── Google button ── */}
            <div className="space-y-2">
              <label className="text-white/40 text-[11px] font-medium uppercase tracking-widest">
                Step 1 · Google Account
              </label>
              {!supabase ? (
                <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-3 text-amber-400 text-xs">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  Supabase not configured — set <code className="ml-1">VITE_SUPABASE_*</code> vars.
                </div>
              ) : googleVerified ? (
                /* Logged-in pill */
                <div className={cn(
                  "flex items-center gap-3 border rounded-xl px-4 py-3 transition-colors",
                  headerState === "verified"
                    ? "bg-emerald-500/[0.07] border-emerald-500/25"
                    : "bg-red-500/[0.07] border-red-500/25",
                )}>
                  <div className={cn(
                    "w-6 h-6 rounded-full flex items-center justify-center shrink-0",
                    headerState === "verified" ? "bg-emerald-500/20" : "bg-red-500/20",
                  )}>
                    {headerState === "verified"
                      ? <Check className="w-3.5 h-3.5 text-emerald-400" />
                      : <X className="w-3.5 h-3.5 text-red-400" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-xs font-medium", headerState === "verified" ? "text-emerald-400" : "text-red-400")}>
                      {headerState === "verified" ? "Google verified" : "Wrong account"}
                    </p>
                    <p className="text-white/40 text-[11px] truncate">{emailInput}</p>
                  </div>
                  <button
                    onClick={handleSignOut}
                    className="text-white/20 hover:text-white/60 transition-colors ml-1"
                    title="Sign out of Google"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                /* Google sign-in button */
                <button
                  onClick={handleGoogleLogin}
                  disabled={gLoading}
                  className="w-full flex items-center justify-center gap-3 bg-white hover:bg-white/90 disabled:opacity-60 text-gray-800 font-semibold py-3 rounded-xl text-sm transition-colors shadow-sm"
                >
                  {gLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-gray-500" />
                  ) : (
                    <>
                      <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                      </svg>
                      Continue with Google
                    </>
                  )}
                </button>
              )}
              {gErr && (
                <p className="flex items-center gap-1.5 text-red-400 text-xs px-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />{gErr}
                </p>
              )}
            </div>

            {/* ── Divider ── */}
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-white/[0.06]" />
              <span className="text-white/20 text-[10px] uppercase tracking-widest">Step 2 · Enter details</span>
              <div className="flex-1 h-px bg-white/[0.06]" />
            </div>

            {/* ── Combined email + password form (always visible & interactive) ── */}
            <form onSubmit={handleUnlock} className="space-y-3">
              {/* Email field — always typeable; auto-filled after Google OAuth */}
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/25" />
                <input
                  type="email"
                  value={emailInput}
                  onChange={e => { setEmailInput(e.target.value); setFormErr(""); }}
                  placeholder="Enter your email"
                  autoComplete="email"
                  className={cn(
                    "w-full bg-white/[0.04] border rounded-xl pl-10 pr-4 py-3 text-white text-sm transition-colors outline-none focus:ring-0",
                    googleVerified && headerState === "verified"
                      ? "border-emerald-500/30 focus:border-emerald-500/50"
                      : googleVerified && headerState === "denied"
                        ? "border-red-500/30 focus:border-red-500/50"
                        : "border-white/[0.10] focus:border-amber-500/50",
                  )}
                />
              </div>

              {/* Password field — always active */}
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/25" />
                <input
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={e => { setPassword(e.target.value); setFormErr(""); }}
                  placeholder="Enter your admin password"
                  autoComplete="current-password"
                  className="w-full bg-white/[0.04] border border-white/[0.10] rounded-xl pl-10 pr-10 py-3 text-white text-sm transition-colors outline-none focus:border-amber-500/50"
                />
                <button
                    type="button"
                    onClick={() => setShowPw(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/25 hover:text-white/60 transition-colors"
                  >
                    {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {formErr && (
                  <div className="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />{formErr}
                  </div>
                )}

                {/* Unlock button */}
                <button
                  type="submit"
                  disabled={busy || !emailInput.trim() || !password.trim()}
                  className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-black font-bold py-3 rounded-xl text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-amber-500/10"
                >
                  {busy
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <><Zap className="w-4 h-4" /> Unlock God Mode</>}
                </button>
              </form>
          </div>
        </div>

        {/* Footer note */}
        <p className="text-center text-white/15 text-[11px] mt-4 flex items-center justify-center gap-1.5">
          <ShieldCheck className="w-3 h-3" />
          Google OAuth · Email whitelist · Admin password
        </p>
      </motion.div>
    </div>
  );
}

// ─── Stat Card ─────────────────────────────────────────────────────────────
function StatCard({ label, value, icon: Icon, color }: { label: string; value: string | number; icon: React.FC<{ className?: string }>; color: string }) {
  return (
    <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4 flex items-center gap-4">
      <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center", color)}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-white/40 text-xs">{label}</p>
        <p className="text-white font-bold text-lg">{value}</p>
      </div>
    </div>
  );
}

// ─── Overview Tab ──────────────────────────────────────────────────────────
function OverviewTab({ secret }: { secret: string }) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const d = await apiFetch("/admin/stats", secret);
        setStats({
          totalUsers:          d.users?.total          ?? d.totalUsers  ?? 0,
          totalRevenue:        d.wallet?.totalEarnings ?? d.totalRevenue ?? 0,
          activeSubscriptions: d.users?.activeSubscriptions ?? d.activeSubscriptions ?? 0,
          totalContent:        d.totalContent          ?? d.content      ?? 0,
          botHealth:           d.bots?.active !== undefined ? `${d.bots.active} active` : (d.botHealth ?? "OK"),
          serverUptime:        d.server?.uptimeHuman   ?? d.serverUptime ?? "–",
        });
      } catch { /* ok */ }
      setLoading(false);
    }
    void load();
  }, [secret]);

  if (loading) return <div className="flex items-center justify-center h-40"><Loader2 className="w-6 h-6 text-white/30 animate-spin" /></div>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Users"       value={stats?.totalUsers ?? 0}          icon={Users}      color="bg-blue-500/10 text-blue-400" />
        <StatCard label="Revenue"           value={`$${stats?.totalRevenue ?? 0}`}   icon={DollarSign} color="bg-emerald-500/10 text-emerald-400" />
        <StatCard label="Active VIP"        value={stats?.activeSubscriptions ?? 0}  icon={Crown}      color="bg-amber-500/10 text-amber-400" />
        <StatCard label="Content Items"     value={stats?.totalContent ?? 0}         icon={Film}       color="bg-purple-500/10 text-purple-400" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[
          { href: "/admin/content",        label: "Content Manager",  icon: Film,        color: "text-blue-400" },
          { href: "/admin/wallet",         label: "Wallet & Finance", icon: DollarSign,  color: "text-emerald-400" },
          { href: "/admin/infrastructure", label: "Infrastructure",   icon: Server,      color: "text-violet-400" },
          { href: "/admin/bots",           label: "Bot Manager",      icon: Bot,         color: "text-amber-400" },
          { href: "/admin/health",         label: "Health Monitor",   icon: Activity,    color: "text-rose-400" },
          { href: "/admin/users",          label: "User Management",  icon: Users,       color: "text-cyan-400" },
        ].map(({ href, label, icon: Icon, color }) => (
          <a key={href} href={href}
            className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4 flex items-center gap-3 hover:border-white/20 transition-colors group">
            <Icon className={cn("w-5 h-5", color)} />
            <span className="text-white/70 group-hover:text-white text-sm font-medium transition-colors">{label}</span>
            <ExternalLink className="w-3.5 h-3.5 text-white/20 ml-auto" />
          </a>
        ))}
      </div>

      <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4">
        <p className="text-white/40 text-xs font-medium mb-3 uppercase tracking-widest">Server Health</p>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-emerald-400 text-sm font-medium">All systems operational</span>
          <span className="text-white/30 text-xs ml-auto">Bot health: {stats?.botHealth}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Content Engine Tab ────────────────────────────────────────────────────
const CONTENT_TYPES = [
  { value: "",       label: "All Content" },
  { value: "movie",  label: "Movies" },
  { value: "drama",  label: "Dramas" },
  { value: "clip",   label: "Clips" },
  { value: "live",   label: "Live Channels" },
];

function ContentEngineTab({ secret }: { secret: string }) {
  const [typeFilter, setTypeFilter] = useState("");
  const [q, setQ]                   = useState("");
  const [items, setItems]           = useState<MediaItem[]>([]);
  const [channels, setChannels]     = useState<Channel[]>([]);
  const [loading, setLoading]       = useState(false);
  const [editItem, setEditItem]     = useState<MediaItem | null>(null);
  const [editChan, setEditChan]     = useState<Channel | null>(null);
  const [showAddMedia, setShowAddMedia] = useState(false);
  const [showAddChan, setShowAddChan]  = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const isLive = typeFilter === "live";

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: "1", pageSize: "50" });
      if (typeFilter && !isLive) params.set("type", typeFilter);
      if (q) params.set("q", q);
      const d = await apiFetch(`/media?${params}`, secret);
      setItems(d.items ?? []);
    } catch { /* ok */ }
    setLoading(false);
  }, [secret, typeFilter, q, isLive]);

  const loadChannels = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: "1" });
      if (q) params.set("q", q);
      const d = await apiFetch(`/admin/live-channels?${params}`, secret);
      setChannels(d.channels ?? []);
    } catch { /* ok */ }
    setLoading(false);
  }, [secret, q]);

  useEffect(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { void (isLive ? loadChannels() : loadMedia()); }, 300);
  }, [typeFilter, q, isLive, loadMedia, loadChannels]);

  async function deleteMedia(id: number) {
    if (!confirm("Delete this item?")) return;
    try {
      await apiFetch(`/media/${id}`, secret, { method: "DELETE" });
      toast("Deleted"); void loadMedia();
    } catch (e) { toast(String(e), false); }
  }
  async function toggleMedia(id: number, active: boolean) {
    try {
      await apiFetch(`/media/${id}`, secret, { method: "PUT", body: JSON.stringify({ isActive: !active }) });
      toast(active ? "Hidden" : "Visible"); void loadMedia();
    } catch (e) { toast(String(e), false); }
  }
  async function toggleChan(id: number, active: boolean) {
    try {
      await apiFetch(`/admin/live-channels/${id}`, secret, { method: "PUT", body: JSON.stringify({ isActive: !active }) });
      toast(active ? "Hidden" : "Visible"); void loadChannels();
    } catch (e) { toast(String(e), false); }
  }
  async function deleteChan(id: number) {
    if (!confirm("Remove this channel?")) return;
    try {
      await apiFetch(`/admin/live-channels/${id}`, secret, { method: "DELETE" });
      toast("Removed"); void loadChannels();
    } catch (e) { toast(String(e), false); }
  }

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex gap-1.5 flex-wrap">
          {CONTENT_TYPES.map(t => (
            <button key={t.value} onClick={() => setTypeFilter(t.value)}
              className={cn("px-3 py-1.5 rounded-lg text-xs font-medium transition-colors",
                typeFilter === t.value
                  ? "bg-amber-500 text-black"
                  : "bg-white/5 text-white/60 hover:text-white")}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search…"
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-white text-sm focus:outline-none focus:border-amber-500/50" />
        </div>
        <button onClick={() => isLive ? setShowAddChan(true) : setShowAddMedia(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-black rounded-lg text-xs font-semibold transition-colors whitespace-nowrap">
          <Plus className="w-3.5 h-3.5" /> Add {isLive ? "Channel" : "Content"}
        </button>
      </div>

      {loading && <div className="text-center py-8"><Loader2 className="w-5 h-5 text-white/30 animate-spin mx-auto" /></div>}

      {/* Media Table */}
      {!isLive && !loading && (
        <div className="rounded-xl border border-white/[0.06] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.04]">
              <tr>
                {["Title", "Type", "Country", "Year", "Status", "Actions"].map(h => (
                  <th key={h} className="text-left text-white/40 text-xs py-2.5 px-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.length === 0
                ? <tr><td colSpan={6} className="text-center text-white/30 py-8 text-xs">No content found</td></tr>
                : items.map(item => (
                  <tr key={item.id} className="border-t border-white/[0.04] hover:bg-white/[0.02] transition-colors">
                    <td className="py-2.5 px-3 text-white/80 max-w-[200px] truncate">{item.title}</td>
                    <td className="py-2.5 px-3">
                      <span className={cn("px-2 py-0.5 rounded-full text-xs",
                        item.type === "movie" ? "bg-blue-500/15 text-blue-300"
                          : item.type === "drama" ? "bg-purple-500/15 text-purple-300"
                          : "bg-emerald-500/15 text-emerald-300")}>
                        {item.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-white/50">{item.country || "–"}</td>
                    <td className="py-2.5 px-3 text-white/50">{item.year || "–"}</td>
                    <td className="py-2.5 px-3">
                      <button onClick={() => toggleMedia(item.id, item.isActive)}
                        className={cn("flex items-center gap-1 text-xs font-medium",
                          item.isActive ? "text-emerald-400" : "text-white/30")}>
                        {item.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        {item.isActive ? "Visible" : "Hidden"}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setEditItem(item)} className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-amber-400 transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => deleteMedia(item.id)} className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              }
            </tbody>
          </table>
        </div>
      )}

      {/* Live Channels Table */}
      {isLive && !loading && (
        <div className="rounded-xl border border-white/[0.06] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.04]">
              <tr>
                {["Channel Name", "Country", "Category", "Status", "Actions"].map(h => (
                  <th key={h} className="text-left text-white/40 text-xs py-2.5 px-3 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {channels.length === 0
                ? <tr><td colSpan={5} className="text-center text-white/30 py-8 text-xs">No channels found</td></tr>
                : channels.map(ch => (
                  <tr key={ch.id} className="border-t border-white/[0.04] hover:bg-white/[0.02] transition-colors">
                    <td className="py-2.5 px-3 text-white/80 max-w-[200px] truncate">{ch.name}</td>
                    <td className="py-2.5 px-3 text-white/50">{ch.country || "–"}</td>
                    <td className="py-2.5 px-3 text-white/50">{ch.category || "General"}</td>
                    <td className="py-2.5 px-3">
                      <button onClick={() => toggleChan(ch.id, ch.is_active)}
                        className={cn("flex items-center gap-1 text-xs font-medium",
                          ch.is_active ? "text-emerald-400" : "text-white/30")}>
                        {ch.is_active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        {ch.is_active ? "Live" : "Hidden"}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => setEditChan(ch)} className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-amber-400 transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                        <button onClick={() => deleteChan(ch.id)} className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))
              }
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Media Modal */}
      <AnimatePresence>
        {(editItem || showAddMedia) && (
          <MediaFormModal
            secret={secret}
            item={editItem ?? undefined}
            onClose={() => { setEditItem(null); setShowAddMedia(false); }}
            onSaved={() => { setEditItem(null); setShowAddMedia(false); void loadMedia(); }}
          />
        )}
        {(editChan || showAddChan) && (
          <ChannelFormModal
            secret={secret}
            channel={editChan ?? undefined}
            onClose={() => { setEditChan(null); setShowAddChan(false); }}
            onSaved={() => { setEditChan(null); setShowAddChan(false); void loadChannels(); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Media Form Modal ──────────────────────────────────────────────────────
function MediaFormModal({ secret, item, onClose, onSaved }: {
  secret: string; item?: MediaItem;
  onClose: () => void; onSaved: () => void;
}) {
  const [form, setForm] = useState({
    title: item?.title ?? "", type: item?.type ?? "movie",
    videoUrl: item?.videoUrl ?? "", country: item?.country ?? "",
    language: item?.language ?? "", thumbnailUrl: item?.thumbnailUrl ?? "",
    description: item?.description ?? "", year: String(item?.year ?? ""),
  });
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...form, year: form.year ? parseInt(form.year) : null };
      if (item) await apiFetch(`/media/${item.id}`, secret, { method: "PUT", body: JSON.stringify(body) });
      else       await apiFetch(`/media`, secret, { method: "POST", body: JSON.stringify(body) });
      toast(item ? "Updated!" : "Added!"); onSaved();
    } catch (e) { toast(String(e), false); }
    setSaving(false);
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
        className="bg-[#111] border border-white/10 rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-white font-semibold">{item ? "Edit Content" : "Add Content"}</h3>
          <button onClick={onClose} className="text-white/40 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={save} className="space-y-3">
          {[
            { key: "title",        label: "Title",        type: "text",   required: true },
            { key: "videoUrl",     label: "YouTube URL",  type: "url",    required: true },
            { key: "thumbnailUrl", label: "Thumbnail URL",type: "url",    required: false },
            { key: "country",      label: "Country Code", type: "text",   required: false },
            { key: "language",     label: "Language Code",type: "text",   required: false },
            { key: "year",         label: "Year",         type: "number", required: false },
          ].map(({ key, label, type, required }) => (
            <div key={key}>
              <label className="block text-white/50 text-xs mb-1">{label}</label>
              <input type={type} required={required}
                value={form[key as keyof typeof form]}
                onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
            </div>
          ))}
          <div>
            <label className="block text-white/50 text-xs mb-1">Type</label>
            <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as "movie" | "drama" | "clip" }))}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none">
              <option value="movie">Movie</option>
              <option value="drama">Drama</option>
              <option value="clip">Short Clip</option>
            </select>
          </div>
          <div>
            <label className="block text-white/50 text-xs mb-1">Description</label>
            <textarea rows={3} value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none resize-none" />
          </div>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 py-2 rounded-lg border border-white/10 text-white/60 text-sm hover:text-white transition-colors">Cancel</button>
            <button type="submit" disabled={saving}
              className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm transition-colors disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : (item ? "Update" : "Add")}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

// ─── Channel Form Modal ────────────────────────────────────────────────────
function ChannelFormModal({ secret, channel, onClose, onSaved }: {
  secret: string; channel?: Channel;
  onClose: () => void; onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: channel?.name ?? "", streamUrl: channel?.stream_url ?? "",
    country: channel?.country ?? "", language: channel?.language ?? "",
    category: channel?.category ?? "General", logo: channel?.logo ?? "",
  });
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setSaving(true);
    try {
      if (channel) await apiFetch(`/admin/live-channels/${channel.id}`, secret, { method: "PUT", body: JSON.stringify(form) });
      else         await apiFetch(`/admin/live-channels`, secret, { method: "POST", body: JSON.stringify(form) });
      toast(channel ? "Channel updated!" : "Channel added!"); onSaved();
    } catch (e) { toast(String(e), false); }
    setSaving(false);
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }}
        className="bg-[#111] border border-white/10 rounded-2xl p-6 w-full max-w-md">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-white font-semibold">{channel ? "Edit Channel" : "Add Live Channel"}</h3>
          <button onClick={onClose} className="text-white/40 hover:text-white"><X className="w-4 h-4" /></button>
        </div>
        <form onSubmit={save} className="space-y-3">
          {[
            { key: "name",      label: "Channel Name",  required: true },
            { key: "streamUrl", label: "Stream URL (M3U8 / YouTube)", required: true },
            { key: "logo",      label: "Logo URL",      required: false },
            { key: "country",   label: "Country Code",  required: false },
            { key: "language",  label: "Language Code", required: false },
            { key: "category",  label: "Category",      required: false },
          ].map(({ key, label, required }) => (
            <div key={key}>
              <label className="block text-white/50 text-xs mb-1">{label}</label>
              <input required={required}
                value={form[key as keyof typeof form]}
                onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
            </div>
          ))}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 py-2 rounded-lg border border-white/10 text-white/60 text-sm hover:text-white transition-colors">Cancel</button>
            <button type="submit" disabled={saving}
              className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm transition-colors disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : (channel ? "Update" : "Add")}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

// ─── Business Control Tab ──────────────────────────────────────────────────
// ─── Business / Finance types ──────────────────────────────────────────────
interface WalletData {
  totalEarningsUsd:     string;
  availableBalanceUsd:  string;
  pendingWithdrawalUsd: string;
  totalWithdrawnUsd:    string;
}
interface PayoutMethod { id: number; type: string; label: string; isDefault: boolean; isActive: boolean; }

// ─── Plans sub-section (unchanged logic) ───────────────────────────────────
function PlansSection({ secret }: { secret: string }) {
  const [plans, setPlans]     = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState<string | null>(null);
  const [edits, setEdits]     = useState<Record<string, Partial<Plan>>>({});

  useEffect(() => {
    async function load() {
      try { const d = await apiFetch("/admin/plans", secret); setPlans(d.plans ?? []); }
      catch { /* ok */ }
      setLoading(false);
    }
    void load();
  }, [secret]);

  function updateEdit(planId: string, field: string, value: unknown) {
    setEdits(e => ({ ...e, [planId]: { ...e[planId], [field]: value } }));
  }

  async function savePlan(plan: Plan) {
    setSaving(plan.id);
    try {
      const patch = edits[plan.id] ?? {};
      await apiFetch(`/admin/plans/${plan.id}`, secret, { method: "PUT", body: JSON.stringify(patch) });
      toast("Plan saved!");
      setPlans(ps => ps.map(p => p.id === plan.id ? { ...p, ...patch } : p));
      setEdits(e => { const n = { ...e }; delete n[plan.id]; return n; });
    } catch (e) { toast(String(e), false); }
    setSaving(null);
  }

  if (loading) return <div className="flex items-center justify-center h-40"><Loader2 className="w-6 h-6 text-white/30 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <p className="text-white/40 text-sm">Edit subscription plan prices and feature flags. Changes take effect immediately for new subscriptions.</p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plans.map(plan => {
          const e        = edits[plan.id] ?? {};
          const price    = (e.price    as number    | undefined) ?? plan.price;
          const label    = (e.label    as string    | undefined) ?? plan.label;
          const features = (e.features as Record<string, boolean> | undefined) ?? plan.features;
          const isActive = (e.is_active as boolean  | undefined) ?? plan.is_active;
          const dirty    = Object.keys(e).length > 0;
          return (
            <div key={plan.id} className={cn(
              "bg-white/[0.03] border rounded-xl p-5 space-y-4 transition-colors",
              dirty ? "border-amber-500/40" : "border-white/[0.06]",
            )}>
              <div className="flex items-center justify-between">
                <input value={label} onChange={ev => updateEdit(plan.id, "label", ev.target.value)}
                  className="bg-transparent text-white font-bold text-base focus:outline-none w-32" />
                <button onClick={() => updateEdit(plan.id, "is_active", !isActive)}
                  className={cn("flex items-center gap-1 text-xs px-2 py-1 rounded-full transition-colors",
                    isActive ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400")}>
                  {isActive ? <ToggleRight className="w-3.5 h-3.5" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                  {isActive ? "Active" : "Disabled"}
                </button>
              </div>
              <div>
                <label className="text-white/40 text-xs">Price (USD)</label>
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-white/40 text-lg">$</span>
                  <input type="number" step="0.01" min="0" value={price}
                    onChange={ev => updateEdit(plan.id, "price", parseFloat(ev.target.value))}
                    className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xl font-bold w-24 focus:outline-none focus:border-amber-500/50" />
                  <span className="text-white/30 text-sm">/ {plan.duration_days}d</span>
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-white/40 text-xs font-medium uppercase tracking-widest">Features</p>
                {FEATURES.map(f => {
                  const on = features[f.key] ?? false;
                  return (
                    <button key={f.key} onClick={() => updateEdit(plan.id, "features", { ...features, [f.key]: !on })}
                      className={cn("flex items-center gap-2 w-full text-left group",
                        on ? "text-white/80" : "text-white/30")}>
                      {on ? <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                          : <XCircle className="w-4 h-4 text-white/20 flex-shrink-0" />}
                      <span className="text-xs">{f.label}</span>
                      <span className="text-xs text-white/20 hidden group-hover:inline ml-auto">{f.desc}</span>
                    </button>
                  );
                })}
              </div>
              <div>
                <label className="text-white/40 text-xs">Stripe Price ID</label>
                <input value={(e.stripe_price_id as string | undefined) ?? plan.stripe_price_id ?? ""}
                  onChange={ev => updateEdit(plan.id, "stripe_price_id", ev.target.value)}
                  placeholder="price_xxx"
                  className="w-full mt-1 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-white/60 text-xs focus:outline-none focus:border-amber-500/50" />
              </div>
              {dirty && (
                <button onClick={() => savePlan(plan)} disabled={saving === plan.id}
                  className="w-full py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors">
                  {saving === plan.id ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <><Save className="w-3.5 h-3.5" /> Save Plan</>}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Wallet sub-section ─────────────────────────────────────────────────────
type WithdrawStep = "idle" | "amount" | "otp" | "done";

function WalletSection({ secret }: { secret: string }) {
  const [walletData, setWalletData] = useState<WalletData | null>(null);
  const [methods, setMethods]       = useState<PayoutMethod[]>([]);
  const [loading, setLoading]       = useState(true);
  const [step, setStep]             = useState<WithdrawStep>("idle");
  const [amount, setAmount]         = useState("");
  const [methodId, setMethodId]     = useState<number | "">("");
  const [genCode, setGenCode]       = useState("");
  const [otpInput, setOtpInput]     = useState("");
  const [err, setErr]               = useState("");
  const [busy, setBusy]             = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const [wb, pm] = await Promise.all([
          apiFetch("/admin/wallet", secret),
          apiFetch("/admin/wallet/payout", secret),
        ]);
        setWalletData(wb.wallet as WalletData);
        setMethods(((pm.methods ?? []) as PayoutMethod[]).filter((m: PayoutMethod) => m.isActive));
      } catch { /* ok */ }
      setLoading(false);
    }
    void load();
  }, [secret]);

  async function requestOtp() {
    if (!amount || Number(amount) <= 0) { setErr("Enter a valid withdrawal amount"); return; }
    if (methodId === "") { setErr("Select a payout method"); return; }
    setBusy(true); setErr("");
    try {
      const d = await apiFetch("/admin/wallet/otp", secret, {
        method: "POST", body: JSON.stringify({ purpose: "withdrawal" }),
      });
      setGenCode(d.code as string);
      setStep("otp");
    } catch (e) { setErr(String(e)); }
    setBusy(false);
  }

  async function confirmWithdrawal() {
    if (!otpInput.trim()) { setErr("Enter the OTP code shown above"); return; }
    setBusy(true); setErr("");
    try {
      await apiFetch("/admin/wallet/withdraw", secret, {
        method: "POST",
        body: JSON.stringify({ amountUsd: Number(amount), payoutMethodId: methodId, otpCode: otpInput.trim() }),
      });
      setStep("done");
      const wb = await apiFetch("/admin/wallet", secret);
      setWalletData(wb.wallet as WalletData);
    } catch (e) { setErr(String(e)); }
    setBusy(false);
  }

  const fmt = (v: string | undefined) => `$${parseFloat(v ?? "0").toFixed(2)}`;

  if (loading) return <div className="flex items-center justify-center h-40"><Loader2 className="w-6 h-6 text-white/30 animate-spin" /></div>;

  return (
    <div className="space-y-5">
      {walletData && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {([
            { label: "Total Earnings",    value: fmt(walletData.totalEarningsUsd),     color: "text-emerald-400" },
            { label: "Available Balance", value: fmt(walletData.availableBalanceUsd),   color: "text-white" },
            { label: "Pending",           value: fmt(walletData.pendingWithdrawalUsd),  color: "text-amber-400" },
            { label: "Withdrawn",         value: fmt(walletData.totalWithdrawnUsd),     color: "text-blue-400" },
          ] as { label: string; value: string; color: string }[]).map(card => (
            <div key={card.label} className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4">
              <p className="text-white/40 text-xs mb-1">{card.label}</p>
              <p className={cn("text-lg font-bold", card.color)}>{card.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-amber-400" />
          <h3 className="text-white font-semibold text-sm">Initiate Withdrawal</h3>
        </div>

        {methods.length === 0 && step !== "done" && (
          <div className="flex items-start gap-2 bg-amber-500/10 border border-amber-500/20 rounded-lg px-4 py-3">
            <AlertCircle className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
            <p className="text-amber-300/80 text-sm">
              No active payout methods.{" "}
              <a href="/admin/wallet" className="underline text-amber-400 hover:text-amber-300">Open Wallet</a>
              {" "}to add a bank account or crypto address first.
            </p>
          </div>
        )}

        {step === "idle" && methods.length > 0 && (
          <button onClick={() => setStep("amount")}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500/15 border border-amber-500/25 text-amber-400 text-sm hover:bg-amber-500/25 transition-colors">
            <Zap className="w-4 h-4" /> Start Withdrawal
          </button>
        )}

        {step === "amount" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-white/40 text-xs">Amount (USD)</label>
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-white/40">$</span>
                  <input type="number" min="1" step="0.01"
                    value={amount} onChange={e => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
                </div>
              </div>
              <div>
                <label className="text-white/40 text-xs">Payout Method</label>
                <select value={methodId} onChange={e => setMethodId(Number(e.target.value))}
                  className="w-full mt-1 bg-[#1a1a2e] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50">
                  <option value="">Select…</option>
                  {methods.map(m => (
                    <option key={m.id} value={m.id}>{m.label}{m.isDefault ? " ★" : ""}</option>
                  ))}
                </select>
              </div>
            </div>
            {err && <p className="text-red-400 text-xs">{err}</p>}
            <div className="flex gap-2">
              <button onClick={() => { setStep("idle"); setErr(""); }}
                className="px-3 py-2 rounded-lg border border-white/10 text-white/50 text-sm hover:text-white/70 transition-colors">
                Cancel
              </button>
              <button onClick={requestOtp} disabled={busy}
                className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Lock className="w-3.5 h-3.5" /> Request OTP</>}
              </button>
            </div>
          </div>
        )}

        {step === "otp" && (
          <div className="space-y-4">
            <div className="bg-black/40 border border-amber-500/20 rounded-xl p-4 text-center">
              <p className="text-white/40 text-xs mb-2">One-time withdrawal code — valid for 5 minutes</p>
              <p className="text-amber-400 font-mono text-3xl font-bold tracking-[0.35em]">{genCode}</p>
            </div>
            <div>
              <label className="text-white/40 text-xs">Enter OTP to authorise this withdrawal</label>
              <input value={otpInput} onChange={e => setOtpInput(e.target.value)}
                maxLength={6} placeholder="_ _ _ _ _ _"
                className="w-full mt-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white text-center text-xl font-mono tracking-[0.5em] focus:outline-none focus:border-amber-500/50" />
            </div>
            {err && <p className="text-red-400 text-xs">{err}</p>}
            <div className="flex gap-2">
              <button onClick={() => { setStep("amount"); setOtpInput(""); setErr(""); }}
                className="px-3 py-2 rounded-lg border border-white/10 text-white/50 text-sm hover:text-white/70 transition-colors">
                Back
              </button>
              <button onClick={confirmWithdrawal} disabled={busy}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle2 className="w-3.5 h-3.5" /> Confirm Withdrawal</>}
              </button>
            </div>
          </div>
        )}

        {step === "done" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-4 py-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <div>
                <p className="text-emerald-400 font-medium text-sm">Withdrawal initiated</p>
                <p className="text-white/50 text-xs">Track status at <a href="/admin/wallet" className="underline text-white/70">/admin/wallet</a></p>
              </div>
            </div>
            <button onClick={() => { setStep("idle"); setAmount(""); setMethodId(""); setOtpInput(""); setGenCode(""); }}
              className="text-sm text-white/40 hover:text-white/60 transition-colors">← New withdrawal</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Security sub-section ───────────────────────────────────────────────────
type PwStep = "idle" | "form" | "otp" | "done";

function SecuritySection({ secret, onPasswordChanged }: { secret: string; onPasswordChanged: () => void }) {
  const [step, setStep]           = useState<PwStep>("idle");
  const [newPw, setNewPw]         = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showPw, setShowPw]       = useState(false);
  const [genCode, setGenCode]     = useState("");
  const [otpInput, setOtpInput]   = useState("");
  const [err, setErr]             = useState("");
  const [busy, setBusy]           = useState(false);

  const [currentPw, setCurrentPw]         = useState<string | null>(null);
  const [currentPwSrc, setCurrentPwSrc]   = useState<"database" | "env">("env");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [checkBusy, setCheckBusy]         = useState(false);

  async function checkPassword() {
    setCheckBusy(true);
    try {
      const d = await apiFetch("/admin/current-password", secret);
      setCurrentPw(d.password as string);
      setCurrentPwSrc((d.source as "database" | "env") ?? "env");
      setShowCurrentPw(true);
    } catch (e) { toast(String(e), false); }
    setCheckBusy(false);
  }

  async function requestOtp() {
    if (newPw.length < 8) { setErr("Password must be at least 8 characters"); return; }
    if (newPw !== confirmPw) { setErr("Passwords do not match"); return; }
    setBusy(true); setErr("");
    try {
      const d = await apiFetch("/admin/otp/generate", secret, {
        method: "POST", body: JSON.stringify({ purpose: "password_change" }),
      });
      setGenCode(d.code as string);
      setStep("otp");
    } catch (e) { setErr(String(e)); }
    setBusy(false);
  }

  async function confirmChange() {
    if (!otpInput.trim()) { setErr("Enter the OTP code shown above"); return; }
    setBusy(true); setErr("");
    try {
      await apiFetch("/admin/change-password", secret, {
        method: "POST",
        body: JSON.stringify({ newPassword: newPw, otpCode: otpInput.trim() }),
      });
      setStep("done");
    } catch (e) { setErr(String(e)); }
    setBusy(false);
  }

  return (
    <div className="space-y-5">

      {/* ── Check Current Password card ─────────────────────────────────── */}
      <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-blue-400" />
          <h3 className="text-white font-semibold text-sm">Check Current Password</h3>
        </div>
        <p className="text-white/40 text-xs">Reveal the active admin password — useful if you changed it and need a reminder.</p>

        {currentPw === null ? (
          <button onClick={checkPassword} disabled={checkBusy}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-400 text-sm hover:bg-blue-500/20 transition-colors disabled:opacity-50">
            {checkBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
            {checkBusy ? "Fetching…" : "Show Password"}
          </button>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <div className={cn(
                "w-full bg-black/40 border border-blue-500/20 rounded-lg px-4 py-3 font-mono text-sm transition-all",
                showCurrentPw ? "text-white" : "text-transparent select-none blur-sm",
              )}>
                {currentPw}
              </div>
              <button onClick={() => setShowCurrentPw(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/70 transition-colors">
                {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <span className={cn(
                "text-xs px-2 py-0.5 rounded-full",
                currentPwSrc === "database"
                  ? "bg-emerald-500/15 text-emerald-400"
                  : "bg-white/5 text-white/40",
              )}>
                {currentPwSrc === "database" ? "Saved in database" : "From environment variable"}
              </span>
              <button onClick={() => { setCurrentPw(null); setShowCurrentPw(false); }}
                className="text-xs text-white/30 hover:text-white/50 transition-colors">
                Hide
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Change Admin Password card ───────────────────────────────────── */}
      <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <h3 className="text-white font-semibold text-sm">Change Admin Password</h3>
        </div>
        <p className="text-white/40 text-xs leading-relaxed">
          An OTP is required to authorise the change. After success you will be signed out
          and must log in again with the new password.
        </p>

        {step === "idle" && (
          <button onClick={() => setStep("form")}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm hover:bg-emerald-500/20 transition-colors">
            <Lock className="w-4 h-4" /> Change Password
          </button>
        )}

        {step === "form" && (
          <div className="space-y-3">
            <div>
              <label className="text-white/40 text-xs">New Password</label>
              <div className="relative mt-1">
                <input type={showPw ? "text" : "password"}
                  value={newPw} onChange={e => setNewPw(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 pr-10 text-white text-sm focus:outline-none focus:border-emerald-500/50" />
                <button type="button" onClick={() => setShowPw(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="text-white/40 text-xs">Confirm Password</label>
              <input type={showPw ? "text" : "password"}
                value={confirmPw} onChange={e => setConfirmPw(e.target.value)}
                placeholder="Re-enter password"
                className="w-full mt-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-emerald-500/50" />
            </div>
            {err && <p className="text-red-400 text-xs">{err}</p>}
            <div className="flex gap-2">
              <button onClick={() => { setStep("idle"); setNewPw(""); setConfirmPw(""); setErr(""); }}
                className="px-3 py-2 rounded-lg border border-white/10 text-white/50 text-sm hover:text-white/70 transition-colors">
                Cancel
              </button>
              <button onClick={requestOtp} disabled={busy}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Lock className="w-3.5 h-3.5" /> Request OTP</>}
              </button>
            </div>
          </div>
        )}

        {step === "otp" && (
          <div className="space-y-4">
            <div className="bg-black/40 border border-emerald-500/20 rounded-xl p-4 text-center">
              <p className="text-white/40 text-xs mb-2">One-time password-change code — valid for 5 minutes</p>
              <p className="text-emerald-400 font-mono text-3xl font-bold tracking-[0.35em]">{genCode}</p>
            </div>
            <div>
              <label className="text-white/40 text-xs">Enter OTP to confirm password change</label>
              <input value={otpInput} onChange={e => setOtpInput(e.target.value)}
                maxLength={6} placeholder="_ _ _ _ _ _"
                className="w-full mt-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white text-center text-xl font-mono tracking-[0.5em] focus:outline-none focus:border-emerald-500/50" />
            </div>
            {err && <p className="text-red-400 text-xs">{err}</p>}
            <div className="flex gap-2">
              <button onClick={() => { setStep("form"); setOtpInput(""); setErr(""); }}
                className="px-3 py-2 rounded-lg border border-white/10 text-white/50 text-sm hover:text-white/70 transition-colors">
                Back
              </button>
              <button onClick={confirmChange} disabled={busy}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle2 className="w-3.5 h-3.5" /> Confirm Change</>}
              </button>
            </div>
          </div>
        )}

        {step === "done" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-4 py-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <div>
                <p className="text-emerald-400 font-medium text-sm">Password changed successfully!</p>
                <p className="text-white/50 text-xs">Sign in again with your new password to continue.</p>
              </div>
            </div>
            <button onClick={onPasswordChanged}
              className="w-full py-2 rounded-lg border border-white/10 text-white/60 text-sm hover:text-white/80 transition-colors flex items-center justify-center gap-2">
              <LogOut className="w-3.5 h-3.5" /> Sign out now
            </button>
          </div>
        )}
      </div>

      <div className="bg-white/[0.02] border border-white/[0.04] rounded-xl p-4 space-y-2">
        <p className="text-white/30 text-xs font-medium uppercase tracking-widest">Security notes</p>
        <ul className="space-y-1 text-white/35 text-xs list-disc list-inside">
          <li>New password is persisted as an override in the database</li>
          <li>OTP requests are rate-limited — 5 per 15 minutes per IP</li>
          <li>Every change attempt is permanently logged in the activity log</li>
          <li>Codes expire after 5 minutes and are single-use</li>
        </ul>
      </div>
    </div>
  );
}

// ─── Business Control Tab ────────────────────────────────────────────────────
type BizSubTab = "plans" | "wallet" | "security";

function BusinessTab({ secret, onPasswordChanged }: { secret: string; onPasswordChanged: () => void }) {
  const [bizTab, setBizTab] = useState<BizSubTab>("plans");

  const BIZ_TABS: { id: BizSubTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: "plans",    label: "Plans",    icon: DollarSign  },
    { id: "wallet",   label: "Wallet",   icon: TrendingUp  },
    { id: "security", label: "Security", icon: ShieldCheck },
  ];

  return (
    <div className="space-y-4">
      <div className="flex gap-1 bg-white/[0.03] border border-white/[0.06] rounded-xl p-1">
        {BIZ_TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setBizTab(id)}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium transition-colors",
              bizTab === id ? "bg-amber-500/20 text-amber-400" : "text-white/40 hover:text-white/70",
            )}>
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {bizTab === "plans"    && <PlansSection secret={secret} />}
      {bizTab === "wallet"   && <WalletSection secret={secret} />}
      {bizTab === "security" && <SecuritySection secret={secret} onPasswordChanged={onPasswordChanged} />}
    </div>
  );
}

// ─── Global Config Tab ─────────────────────────────────────────────────────
const CONFIG_FIELDS: { key: string; label: string; type?: string; placeholder?: string; icon: React.FC<{ className?: string }> }[] = [
  { key: "app_name",         label: "App Name",           icon: Globe,      placeholder: "Karor Ki App" },
  { key: "tagline",          label: "Tagline",             icon: Star,       placeholder: "No borders. No limits." },
  { key: "logo_url",         label: "Logo URL",            icon: Link2,      placeholder: "https://…/logo.png", type: "url" },
  { key: "favicon_url",      label: "Favicon URL",         icon: Link2,      placeholder: "https://…/favicon.ico", type: "url" },
  { key: "contact_email",    label: "Contact Email",       icon: Mail,       placeholder: "support@karor.app", type: "email" },
  { key: "support_url",      label: "Support URL",         icon: Link2,      placeholder: "https://…", type: "url" },
  { key: "privacy_url",      label: "Privacy Policy URL",  icon: ShieldCheck,placeholder: "https://…", type: "url" },
  { key: "terms_url",        label: "Terms of Service URL",icon: Link2,      placeholder: "https://…", type: "url" },
  { key: "twitter_url",      label: "Twitter / X URL",     icon: Link2,      placeholder: "https://x.com/…", type: "url" },
  { key: "instagram_url",    label: "Instagram URL",       icon: Link2,      placeholder: "https://instagram.com/…", type: "url" },
  { key: "youtube_channel",  label: "YouTube Channel URL", icon: Link2,      placeholder: "https://youtube.com/…", type: "url" },
  { key: "admob_app_id",     label: "AdMob App ID",        icon: Zap,        placeholder: "ca-app-pub-…" },
];

function GlobalConfigTab({ secret }: { secret: string }) {
  const [config, setConfig]  = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [dirty, setDirty]     = useState(false);

  useEffect(() => {
    async function load() {
      try { const d = await apiFetch("/admin/config", secret); setConfig(d.config ?? {}); }
      catch { /* ok */ }
      setLoading(false);
    }
    void load();
  }, [secret]);

  function set(key: string, val: string) {
    setConfig(c => ({ ...c, [key]: val }));
    setDirty(true);
  }

  async function saveAll() {
    setSaving(true);
    try {
      await apiFetch("/admin/config", secret, { method: "PUT", body: JSON.stringify(config) });
      toast("All settings saved — changes are live instantly!");
      setDirty(false);
    } catch (e) { toast(String(e), false); }
    setSaving(false);
  }

  if (loading) return <div className="flex items-center justify-center h-40"><Loader2 className="w-6 h-6 text-white/30 animate-spin" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-white/40 text-sm">App-wide settings. Saved values are served globally within seconds.</p>
        {dirty && (
          <button onClick={saveAll} disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black font-semibold rounded-lg text-sm transition-colors disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Save className="w-3.5 h-3.5" /> Save All</>}
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {CONFIG_FIELDS.map(({ key, label, type, placeholder, icon: Icon }) => (
          <div key={key} className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <Icon className="w-3.5 h-3.5 text-white/30" />
              <label className="text-white/50 text-xs font-medium">{label}</label>
            </div>
            <input type={type ?? "text"} value={config[key] ?? ""} placeholder={placeholder}
              onChange={e => set(key, e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
          </div>
        ))}
      </div>
      {dirty && (
        <div className="sticky bottom-4">
          <button onClick={saveAll} disabled={saving}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-black font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-xl transition-colors">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Save className="w-4 h-4" /> Save All Settings</>}
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Users & Security Tab ──────────────────────────────────────────────────
function UsersTab({ secret }: { secret: string }) {
  const [q, setQ]             = useState("");
  const [users, setUsers]     = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage]       = useState(1);
  const [pages, setPages]     = useState(1);
  const [acting, setActing]   = useState<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(async (p = 1) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(p), pageSize: "20" });
      if (q) params.set("q", q);
      const d = await apiFetch(`/admin/users?${params}`, secret);
      setUsers(d.users ?? []);
      setPages(d.pages ?? 1);
      setPage(p);
    } catch { /* ok */ }
    setLoading(false);
  }, [secret, q]);

  useEffect(() => {
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void load(1), 300);
  }, [q, load]);

  async function banUser(id: string, reason: string) {
    setActing(id);
    try {
      await apiFetch(`/admin/users/${id}/ban`, secret, { method: "POST", body: JSON.stringify({ reason }) });
      toast("User banned"); void load(page);
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }
  async function unbanUser(id: string) {
    setActing(id);
    try {
      await apiFetch(`/admin/users/${id}/ban`, secret, { method: "DELETE" });
      toast("User unbanned"); void load(page);
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }
  async function grantVIP(id: string) {
    setActing(id);
    try {
      await apiFetch(`/admin/users/${id}/vip`, secret, { method: "POST", body: JSON.stringify({ planId: "monthly" }) });
      toast("VIP granted"); void load(page);
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }
  async function revokeVIP(id: string) {
    setActing(id);
    try {
      await apiFetch(`/admin/users/${id}/vip`, secret, { method: "DELETE" });
      toast("VIP revoked"); void load(page);
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }
  async function forceLogout(id: string) {
    if (!confirm("Force-logout this user? They will be signed out on next request.")) return;
    setActing(id);
    try {
      await apiFetch(`/admin/users/${id}/force-logout`, secret, { method: "POST", body: JSON.stringify({ reason: "Admin force-logout" }) });
      toast("User force-logged out");
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by phone, name or provider…"
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
        </div>
        <button onClick={() => void load(page)} className="p-2 rounded-lg bg-white/5 border border-white/10 text-white/40 hover:text-white transition-colors">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {loading
        ? <div className="flex items-center justify-center h-40"><Loader2 className="w-5 h-5 text-white/30 animate-spin" /></div>
        : (
          <div className="rounded-xl border border-white/[0.06] overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.04]">
                <tr>
                  {["User", "Provider", "Subscription", "Actions"].map(h => (
                    <th key={h} className="text-left text-white/40 text-xs py-2.5 px-3 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {users.length === 0
                  ? <tr><td colSpan={4} className="text-center text-white/30 py-8 text-xs">No users found</td></tr>
                  : users.map(user => {
                    const isVIP = user.subscription?.status === "active";
                    const busy  = acting === user.id;
                    return (
                      <tr key={user.id} className="border-t border-white/[0.04] hover:bg-white/[0.02] transition-colors">
                        <td className="py-2.5 px-3">
                          <p className="text-white/80 text-xs font-medium truncate max-w-[160px]">{user.displayName ?? user.identifier}</p>
                          <p className="text-white/30 text-xs truncate max-w-[160px]">{user.identifier}</p>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-white/40 text-xs capitalize">{user.provider}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {isVIP
                            ? <span className="flex items-center gap-1 text-amber-400 text-xs"><Crown className="w-3 h-3" /> VIP</span>
                            : <span className="text-white/30 text-xs">Free</span>}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1">
                            {busy
                              ? <Loader2 className="w-4 h-4 text-white/30 animate-spin" />
                              : <>
                                {isVIP
                                  ? <ActionBtn icon={Crown} label="Revoke VIP" color="text-amber-400" onClick={() => revokeVIP(user.id)} />
                                  : <ActionBtn icon={Crown} label="Grant VIP" color="text-amber-300" onClick={() => grantVIP(user.id)} />}
                                <ActionBtn icon={LogOut} label="Force Logout" color="text-blue-400" onClick={() => forceLogout(user.id)} />
                                <ActionBtn icon={Ban} label="Ban User" color="text-red-400" onClick={() => {
                                  const reason = prompt("Ban reason?") ?? "Policy violation";
                                  void banUser(user.id, reason);
                                }} />
                              </>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button onClick={() => void load(page - 1)} disabled={page <= 1}
            className="px-3 py-1.5 rounded-lg bg-white/5 text-white/40 text-xs disabled:opacity-30">← Prev</button>
          <span className="text-white/30 text-xs">Page {page} of {pages}</span>
          <button onClick={() => void load(page + 1)} disabled={page >= pages}
            className="px-3 py-1.5 rounded-lg bg-white/5 text-white/40 text-xs disabled:opacity-30">Next →</button>
        </div>
      )}
    </div>
  );
}

function ActionBtn({ icon: Icon, label, color, onClick }: {
  icon: React.FC<{ className?: string }>; label: string; color: string; onClick: () => void;
}) {
  return (
    <button onClick={onClick} title={label}
      className={cn("p-1.5 rounded-lg hover:bg-white/10 transition-colors", color)}>
      <Icon className="w-3.5 h-3.5" />
    </button>
  );
}

// ─── System Tab ────────────────────────────────────────────────────────────
const BOT_NAMES: Record<string, { label: string; icon: React.FC<{ className?: string }>; color: string }> = {
  movie:    { label: "Movie Bot",    icon: Film,       color: "text-blue-400" },
  drama:    { label: "Drama Bot",    icon: Tv,         color: "text-purple-400" },
  clip:     { label: "Clip Bot",     icon: PlaySquare, color: "text-emerald-400" },
  live:     { label: "Live Bot",     icon: Radio,      color: "text-red-400" },
  tmdb:     { label: "TMDB Bot",     icon: Star,       color: "text-amber-400" },
  archive:  { label: "Archive Bot",  icon: Globe,      color: "text-cyan-400" },
  scraper:  { label: "YT Scraper",   icon: TrendingUp, color: "text-rose-400" },
  pruner:   { label: "DB Pruner",    icon: RotateCcw,  color: "text-violet-400" },
};

interface BotStatus { name: string; enabled: boolean; lastRun: string | null; nextRun: string | null; running: boolean }

function SystemTab({ secret }: { secret: string }) {
  const [bots, setBots]       = useState<BotStatus[]>([]);
  const [toggling, setToggling] = useState<string | null>(null);
  const [loading, setLoading]   = useState(true);

  async function loadBots() {
    try {
      const d = await apiFetch("/bots/team-status", secret);
      const all = [...(d.contentBots ?? []), ...(d.utilityBots ?? [])];
      setBots(all);
    } catch { /* ok */ }
    setLoading(false);
  }

  useEffect(() => { void loadBots(); }, []);

  async function toggle(name: string, enabled: boolean) {
    setToggling(name);
    try {
      await apiFetch("/bots/toggle", secret, { method: "PUT", body: JSON.stringify({ name, enabled: !enabled }) });
      await loadBots();
      toast(`${name} ${!enabled ? "enabled" : "disabled"}`);
    } catch (e) { toast(String(e), false); }
    setToggling(null);
  }

  async function runAll(enable: boolean) {
    for (const b of bots) await apiFetch("/bots/toggle", secret, { method: "PUT", body: JSON.stringify({ name: b.name, enabled: enable }) });
    await loadBots();
    toast(enable ? "All bots enabled" : "All bots disabled");
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button onClick={() => runAll(true)}  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-medium hover:bg-emerald-500/25 transition-colors">All ON</button>
        <button onClick={() => runAll(false)} className="px-3 py-1.5 rounded-lg bg-red-500/15 text-red-400 text-xs font-medium hover:bg-red-500/25 transition-colors">All OFF</button>
        <button onClick={loadBots} className="ml-auto p-1.5 rounded-lg bg-white/5 text-white/40 hover:text-white transition-colors"><RefreshCw className="w-4 h-4" /></button>
      </div>

      {loading
        ? <div className="flex items-center justify-center h-40"><Loader2 className="w-5 h-5 text-white/30 animate-spin" /></div>
        : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {bots.map(bot => {
              const meta = BOT_NAMES[bot.name] ?? { label: bot.name, icon: Bot, color: "text-white/60" };
              const Icon = meta.icon;
              return (
                <div key={bot.name} className={cn(
                  "bg-white/[0.03] border rounded-xl p-4 flex items-center gap-3 transition-colors",
                  bot.enabled ? "border-white/[0.08]" : "border-white/[0.03] opacity-60",
                )}>
                  <div className={cn("w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center", meta.color)}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white/80 text-sm font-medium">{meta.label}</p>
                    <p className="text-white/30 text-xs truncate">
                      {bot.running ? "⚡ Running…" : bot.lastRun ? `Last: ${new Date(bot.lastRun).toLocaleTimeString()}` : "Never run"}
                    </p>
                  </div>
                  {toggling === bot.name
                    ? <Loader2 className="w-5 h-5 text-white/30 animate-spin" />
                    : (
                      <button onClick={() => toggle(bot.name, bot.enabled)}
                        className={cn("w-10 h-5 rounded-full transition-all relative flex-shrink-0",
                          bot.enabled ? "bg-emerald-500" : "bg-white/10")}>
                        <span className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform",
                          bot.enabled ? "translate-x-5" : "translate-x-0.5")} />
                      </button>
                    )}
                </div>
              );
            })}
          </div>
        )}

      {/* Quick server status */}
      <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4 space-y-2">
        <p className="text-white/40 text-xs font-medium uppercase tracking-widest mb-3">Deep-Dive Links</p>
        {[
          { href: "/admin/bots",          label: "Bot Manager" },
          { href: "/admin/health",         label: "Health Monitor" },
          { href: "/admin/infrastructure", label: "Server Infrastructure" },
          { href: "/admin/wallet",         label: "Wallet & Finance" },
        ].map(({ href, label }) => (
          <a key={href} href={href}
            className="flex items-center gap-2 text-white/50 hover:text-white text-sm transition-colors py-0.5">
            <ExternalLink className="w-3.5 h-3.5 text-white/20" />
            {label}
          </a>
        ))}
      </div>
    </div>
  );
}

// ─── God Mode Shell ────────────────────────────────────────────────────────
export default function GodMode() {
  const { userId, user }      = useAuth();
  const [secret, setSecret]   = useState(() => sessionStorage.getItem(SS_KEY) ?? "");
  const [tab, setTab]         = useState<TabId>("overview");

  // Admin password present = fully authed (email + password were validated inside AuthGate)
  const authProvider  = user?.app_metadata?.["provider"] as string | undefined;
  const isGoogleUser  = !!userId && authProvider === "google";
  const isFullyAuthed = !!secret;

  async function fullSignOut() {
    sessionStorage.removeItem(SS_KEY);
    setSecret("");
    await supabase?.auth.signOut();
  }

  if (!isFullyAuthed) return <AuthGate onAuth={setSecret} />;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      {/* Header */}
      <div className="border-b border-white/[0.06] bg-[#0d0d0d] sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/15 flex items-center justify-center">
            <Zap className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h1 className="text-white font-bold text-sm leading-none">God Mode</h1>
            <p className="text-white/30 text-xs">Karor Admin Control Panel</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-emerald-400 text-xs hidden sm:block">Live</span>
            {/* Google avatar indicator */}
            <div className="w-6 h-6 rounded-full bg-blue-500/20 border border-blue-500/30 flex items-center justify-center hidden sm:flex" title="Signed in with Google">
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
            </div>
            <button onClick={fullSignOut}
              className="ml-1 text-white/30 hover:text-white/70 text-xs transition-colors hidden sm:flex items-center gap-1">
              <LogOut className="w-3 h-3" /> Sign out
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div className="max-w-7xl mx-auto px-4 overflow-x-auto">
          <div className="flex gap-0.5">
            {TABS.map(t => {
              const Icon = t.icon;
              return (
                <button key={t.id} onClick={() => setTab(t.id)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors border-b-2",
                    tab === t.id
                      ? "border-amber-500 text-amber-400"
                      : "border-transparent text-white/40 hover:text-white/70",
                  )}>
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 py-6">
        <AnimatePresence mode="wait">
          <motion.div key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}>
            {tab === "overview"  && <OverviewTab secret={secret} />}
            {tab === "content"   && <ContentEngineTab secret={secret} />}
            {tab === "business"  && <BusinessTab secret={secret} onPasswordChanged={() => { sessionStorage.removeItem(SS_KEY); window.location.reload(); }} />}
            {tab === "config"    && <GlobalConfigTab secret={secret} />}
            {tab === "users"     && <UsersTab secret={secret} />}
            {tab === "system"    && <SystemTab secret={secret} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
