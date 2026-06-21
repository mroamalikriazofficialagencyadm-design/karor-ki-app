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
  Lock, Unlock, Eye, EyeOff, Plus, Pencil, Trash2, X, Check, RefreshCw,
  Search, ShieldCheck, Globe, Mail, Link2, ToggleLeft, ToggleRight,
  Loader2, AlertCircle, ChevronDown, ChevronUp, Radio, Tv, PlaySquare,
  Ban, LogOut, Star, Crown, Activity, Zap, Server, Bot, TrendingUp,
  Save, ExternalLink, Copy, RotateCcw, CheckCircle2, XCircle,
  Terminal, CloudUpload, Network, KeyRound, Power, RotateCw, Wifi,
  HardDrive, MemoryStick, MapPin, AlertTriangle,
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
  provider: string; createdAt: string; isLocked: boolean;
  subscription: { status: string; planId: string; expiresAt: string } | null;
}
interface DODroplet {
  id: number; name: string; status: "active" | "off" | "archive" | "new";
  memory: number; vcpus: number; disk: number;
  region: { name: string; slug: string };
  size_slug: string;
  networks: { v4: { ip_address: string; type: string }[] };
  created_at: string;
}
interface AdminStats {
  totalUsers: number; totalRevenue: number; activeSubscriptions: number;
  totalContent: number; botHealth: string; serverUptime: string;
}

const TABS = [
  { id: "overview",  label: "Overview",        icon: LayoutDashboard },
  { id: "servers",   label: "Infrastructure",  icon: Server          },
  { id: "business",  label: "Business",        icon: DollarSign      },
  { id: "content",   label: "Content Engine",  icon: Film            },
  { id: "config",    label: "Global Config",   icon: Settings        },
  { id: "users",     label: "Users & Security",icon: Users           },
  { id: "system",    label: "System",          icon: Cpu             },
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
function OverviewTab({ secret, onTabSwitch }: { secret: string; onTabSwitch: (id: TabId) => void }) {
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
          { tab: "content"  as TabId, label: "Content Manager",   icon: Film,        color: "text-blue-400"    },
          { tab: "business" as TabId, label: "Wallet & Finance",  icon: DollarSign,  color: "text-emerald-400" },
          { tab: "servers"  as TabId, label: "Infrastructure ★",  icon: Server,      color: "text-violet-400"  },
          { tab: "system"   as TabId, label: "Bot Manager",       icon: Bot,         color: "text-amber-400"   },
          { tab: "system"   as TabId, label: "Health Monitor",    icon: Activity,    color: "text-rose-400"    },
          { tab: "users"    as TabId, label: "User Management",   icon: Users,       color: "text-cyan-400"    },
          { tab: "business" as TabId, label: "Server Billing",    icon: TrendingUp,  color: "text-emerald-400" },
        ].map(({ tab, label, icon: Icon, color }) => (
          <button key={label} onClick={() => onTabSwitch(tab)}
            className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4 flex items-center gap-3 hover:border-white/20 transition-colors group text-left">
            <Icon className={cn("w-5 h-5", color)} />
            <span className="text-white/70 group-hover:text-white text-sm font-medium transition-colors">{label}</span>
            <ChevronDown className="w-3.5 h-3.5 text-white/20 ml-auto -rotate-90" />
          </button>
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
                <label className="text-white/40 text-xs">Lemon Squeezy Variant ID</label>
                <input value={(e.stripe_price_id as string | undefined) ?? plan.stripe_price_id ?? ""}
                  onChange={ev => updateEdit(plan.id, "stripe_price_id", ev.target.value)}
                  placeholder="ls_variant_xxx"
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
type PwStep = "idle" | "form" | "done";

function SecuritySection({ secret, onPasswordChanged }: { secret: string; onPasswordChanged: () => void }) {
  const [step, setStep]           = useState<PwStep>("idle");
  const [newPw, setNewPw]         = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showPw, setShowPw]       = useState(false);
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

  async function updatePassword() {
    if (newPw.length < 8) { setErr("Password must be at least 8 characters"); return; }
    if (newPw !== confirmPw) { setErr("Passwords do not match"); return; }
    setBusy(true); setErr("");
    try {
      await apiFetch("/admin/change-password", secret, {
        method: "POST",
        body: JSON.stringify({ newPassword: newPw }),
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
          Enter and confirm your new password. After success you will be signed out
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
              <button onClick={updatePassword} disabled={busy}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Lock className="w-3.5 h-3.5" /> Update Password</>}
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
          <li>Every change attempt is permanently logged in the activity log</li>
        </ul>
      </div>
    </div>
  );
}

// ─── Business Control Tab ────────────────────────────────────────────────────
function GrantVipSection({ secret }: { secret: string }) {
  const [userId,  setUserId]  = useState("");
  const [planId,  setPlanId]  = useState("monthly");
  const [days,    setDays]    = useState(30);
  const [ref,     setRef]     = useState("");
  const [loading, setLoading] = useState(false);
  const [msg,     setMsg]     = useState<{ ok: boolean; text: string } | null>(null);

  const PLAN_DAYS: Record<string, number> = { monthly: 30, quarterly: 92, annual: 365 };

  async function handleGrant() {
    const uid = userId.trim();
    if (!uid) { setMsg({ ok: false, text: "User ID is required." }); return; }
    setLoading(true); setMsg(null);
    try {
      const d = await apiFetch(`/admin/users/${encodeURIComponent(uid)}/vip`, secret, {
        method: "POST",
        body: JSON.stringify({ planId, days, paymentReference: ref.trim() || undefined }),
      });
      setMsg({ ok: true, text: `✅ VIP granted — ${planId} plan for ${days} days. Expires: ${new Date((d as { expiresAt?: string }).expiresAt ?? "").toLocaleDateString()}` });
      setUserId(""); setRef("");
    } catch (e) { setMsg({ ok: false, text: String(e) }); }
    setLoading(false);
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 px-4 py-3">
        <p className="text-yellow-400 text-xs font-semibold mb-1">Manual VIP Activation — Binance Payments</p>
        <p className="text-white/40 text-[11px]">After confirming a Binance payment, enter the user's ID and activate their VIP plan here. Their status updates immediately.</p>
      </div>

      <div className="space-y-3">
        <div>
          <label className="text-white/40 text-xs font-medium block mb-1">User ID <span className="text-red-400">*</span></label>
          <input value={userId} onChange={e => setUserId(e.target.value)} placeholder="Paste full user UUID from Users tab…"
            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-white/40 text-xs font-medium block mb-1">Plan</label>
            <select value={planId} onChange={e => { setPlanId(e.target.value); setDays(PLAN_DAYS[e.target.value] ?? 30); }}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50">
              <option value="monthly">Monthly (30 days)</option>
              <option value="quarterly">Quarterly (92 days)</option>
              <option value="annual">Annual (365 days)</option>
            </select>
          </div>
          <div>
            <label className="text-white/40 text-xs font-medium block mb-1">Days override</label>
            <input type="number" value={days} onChange={e => setDays(Number(e.target.value))} min={1} max={3650}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
          </div>
        </div>

        <div>
          <label className="text-white/40 text-xs font-medium block mb-1">Binance TxID / Reference (optional)</label>
          <input value={ref} onChange={e => setRef(e.target.value)} placeholder="e.g. KAROR-MONTHLY-ABC12345 or Binance TxID"
            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
        </div>

        <button onClick={() => void handleGrant()} disabled={loading || !userId.trim()}
          className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-black font-bold text-sm hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-2">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
          {loading ? "Activating…" : "Grant VIP Access"}
        </button>

        {msg && (
          <div className={cn("rounded-xl px-4 py-3 text-sm", msg.ok ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300" : "bg-red-500/10 border border-red-500/20 text-red-300")}>
            {msg.text}
          </div>
        )}
      </div>
    </div>
  );
}

type BizSubTab = "plans" | "wallet" | "security" | "grant-vip";

function BusinessTab({ secret, onPasswordChanged }: { secret: string; onPasswordChanged: () => void }) {
  const [bizTab, setBizTab] = useState<BizSubTab>("plans");

  const BIZ_TABS: { id: BizSubTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: "plans",     label: "Plans",     icon: DollarSign  },
    { id: "wallet",    label: "Wallet",    icon: TrendingUp  },
    { id: "grant-vip", label: "Grant VIP", icon: Crown       },
    { id: "security",  label: "Security",  icon: ShieldCheck },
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

      {bizTab === "plans"     && <PlansSection secret={secret} />}
      {bizTab === "wallet"    && <WalletSection secret={secret} />}
      {bizTab === "grant-vip" && <GrantVipSection secret={secret} />}
      {bizTab === "security"  && <SecuritySection secret={secret} onPasswordChanged={onPasswordChanged} />}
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
  { key: "binance_pay_id",  label: "Binance Pay ID",      icon: DollarSign, placeholder: "Enter your Binance Pay ID" },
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
  const [total, setTotal]     = useState(0);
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
      setTotal(d.total ?? 0);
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
  async function toggleLock(id: string, currentlyLocked: boolean) {
    setActing(id);
    try {
      if (currentlyLocked) {
        await apiFetch(`/admin/users/${id}/lock`, secret, { method: "DELETE" });
        toast("User unlocked — premium features restored");
      } else {
        await apiFetch(`/admin/users/${id}/lock`, secret, { method: "POST" });
        toast("User locked — premium features blocked");
      }
      void load(page);
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }

  const vipCount    = users.filter(u => u.subscription?.status === "active").length;
  const lockedCount = users.filter(u => u.isLocked).length;
  const freeCount   = users.filter(u => !u.subscription || u.subscription.status !== "active").length;

  return (
    <div className="space-y-4">
      {/* Stats header */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: "Total Users",  value: total,       color: "text-white/70",    bg: "bg-white/[0.04]"      },
          { label: "VIP Active",   value: vipCount,    color: "text-amber-400",   bg: "bg-amber-500/[0.07]"  },
          { label: "Free Users",   value: freeCount,   color: "text-blue-400",    bg: "bg-blue-500/[0.07]"   },
          { label: "Locked",       value: lockedCount, color: "text-red-400",     bg: "bg-red-500/[0.07]"    },
        ].map(s => (
          <div key={s.label} className={cn("rounded-xl border border-white/[0.06] p-3 text-center", s.bg)}>
            <p className={cn("text-xl font-bold", s.color)}>{s.value}</p>
            <p className="text-white/30 text-xs mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Search bar */}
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
                  {["User", "Plan", "Expires", "Lock", "Actions"].map(h => (
                    <th key={h} className="text-left text-white/40 text-xs py-2.5 px-3 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {users.length === 0
                  ? <tr><td colSpan={5} className="text-center text-white/30 py-8 text-xs">No users found</td></tr>
                  : users.map(user => {
                    const isVIP = user.subscription?.status === "active";
                    const busy  = acting === user.id;
                    const expiry = user.subscription?.expiresAt
                      ? new Date(user.subscription.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" })
                      : null;
                    return (
                      <tr key={user.id}
                        className={cn(
                          "border-t border-white/[0.04] transition-colors",
                          user.isLocked ? "bg-red-500/[0.04]" : "hover:bg-white/[0.02]",
                        )}>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            {user.isLocked && <Lock className="w-3 h-3 text-red-400 shrink-0" />}
                            <div>
                              <p className="text-white/80 text-xs font-medium truncate max-w-[140px]">{user.displayName ?? user.identifier}</p>
                              <p className="text-white/30 text-xs truncate max-w-[140px]">{user.identifier}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {isVIP
                            ? <span className="flex items-center gap-1 text-amber-400 text-xs"><Crown className="w-3 h-3" /> {user.subscription?.planId ?? "VIP"}</span>
                            : <span className="text-white/30 text-xs">Free</span>}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-white/40 text-xs">{expiry ?? "—"}</span>
                        </td>
                        <td className="py-2.5 px-3">
                          {busy
                            ? <Loader2 className="w-4 h-4 text-white/30 animate-spin" />
                            : (
                              <button onClick={() => void toggleLock(user.id, user.isLocked)}
                                title={user.isLocked ? "Unlock user" : "Lock user"}
                                className={cn(
                                  "flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition-all",
                                  user.isLocked
                                    ? "bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20"
                                    : "bg-white/5 text-white/40 border-white/10 hover:text-emerald-400 hover:border-emerald-500/20 hover:bg-emerald-500/10",
                                )}>
                                {user.isLocked ? <><Lock className="w-3 h-3" /> Locked</> : <><Unlock className="w-3 h-3" /> Open</>}
                              </button>
                            )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1">
                            {!busy && (
                              <>
                                {isVIP
                                  ? <ActionBtn icon={Crown} label="Revoke VIP" color="text-amber-400" onClick={() => revokeVIP(user.id)} />
                                  : <ActionBtn icon={Crown} label="Grant VIP" color="text-amber-300" onClick={() => grantVIP(user.id)} />}
                                <ActionBtn icon={LogOut} label="Force Logout" color="text-blue-400" onClick={() => forceLogout(user.id)} />
                                <ActionBtn icon={Ban} label="Ban User" color="text-red-400" onClick={() => {
                                  const reason = prompt("Ban reason?") ?? "Policy violation";
                                  void banUser(user.id, reason);
                                }} />
                              </>
                            )}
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

// API returns: { section, enabled, isRunning, lastRunAt, nextRunAt, totalAdded, intervalLabel }
interface BotStatus {
  section: string; enabled: boolean; isRunning: boolean;
  lastRunAt: string | null; nextRunAt: string | null;
  totalAdded: number; intervalLabel: string;
}

const VALID_SECTIONS = ["movie", "drama", "clip", "live", "tmdb", "archive", "yt-scraper", "pruner"];

function SystemTab({ secret }: { secret: string }) {
  const [bots, setBots]         = useState<BotStatus[]>([]);
  const [toggling, setToggling] = useState<string | null>(null);
  const [loading, setLoading]   = useState(true);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [showAdd, setShowAdd]   = useState(false);
  const [newSection, setNewSection]   = useState("");
  const [newInterval, setNewInterval] = useState("24");
  const [adding, setAdding]     = useState(false);
  const [triggering, setTriggering] = useState<string | null>(null);

  const loadBots = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch("/bots/team-status", secret);
      const all: BotStatus[] = [...(d.contentBots ?? []), ...(d.utilityBots ?? [])];
      setBots(all);
    } catch { /* ok */ }
    setLoading(false);
  }, [secret]);

  useEffect(() => { void loadBots(); }, [loadBots]);

  async function toggle(section: string, currentEnabled: boolean) {
    setToggling(section);
    try {
      await apiFetch("/bots/toggle", secret, {
        method: "PUT",
        body: JSON.stringify({ section, enabled: !currentEnabled }),
      });
      setBots(prev => prev.map(b => b.section === section ? { ...b, enabled: !currentEnabled } : b));
      toast(`${section} ${!currentEnabled ? "enabled ✓" : "disabled"}`);
    } catch (e) { toast(String(e), false); }
    setToggling(null);
  }

  async function runAll(enable: boolean) {
    for (const b of bots) {
      if (VALID_SECTIONS.includes(b.section)) {
        await apiFetch("/bots/toggle", secret, {
          method: "PUT", body: JSON.stringify({ section: b.section, enabled: enable }),
        });
      }
    }
    await loadBots();
    toast(enable ? "All bots enabled ✓" : "All bots disabled");
  }

  async function triggerNow(section: string) {
    setTriggering(section);
    try {
      await apiFetch(`/bots/trigger/${section}`, secret, { method: "POST" });
      toast(`${section} triggered — running now ⚡`);
      setTimeout(() => void loadBots(), 2000);
    } catch (e) { toast(String(e), false); }
    setTriggering(null);
  }

  async function deleteBot(section: string) {
    if (!confirm(`Remove "${section}" bot config from the database? The bot will stop being tracked.`)) return;
    setDeleting(section);
    try {
      await apiFetch(`/bots/config/${section}`, secret, { method: "DELETE" });
      setBots(prev => prev.filter(b => b.section !== section));
      toast(`${section} removed`);
    } catch (e) { toast(String(e), false); }
    setDeleting(null);
  }

  async function addBot() {
    if (!newSection.trim()) { toast("Bot name is required", false); return; }
    setAdding(true);
    try {
      await apiFetch("/bots/config", secret, {
        method: "POST",
        body: JSON.stringify({ section: newSection.trim(), runIntervalHours: Number(newInterval) || 24 }),
      });
      toast(`${newSection} added ✓`);
      setNewSection(""); setNewInterval("24"); setShowAdd(false);
      await loadBots();
    } catch (e) { toast(String(e), false); }
    setAdding(false);
  }

  const enabledCount  = bots.filter(b => b.enabled).length;
  const runningCount  = bots.filter(b => b.isRunning).length;

  return (
    <div className="space-y-4">
      {/* Stats row */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Total Bots",  value: bots.length,  color: "text-white/70" },
          { label: "Enabled",     value: enabledCount,  color: "text-emerald-400" },
          { label: "Running Now", value: runningCount,  color: "text-blue-400" },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-center">
            <p className={cn("text-xl font-bold", s.color)}>{s.value}</p>
            <p className="text-white/30 text-xs mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Action bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={() => runAll(true)}
          className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-medium hover:bg-emerald-500/25 border border-emerald-500/20 transition-colors">
          All ON
        </button>
        <button onClick={() => runAll(false)}
          className="px-3 py-1.5 rounded-lg bg-red-500/15 text-red-400 text-xs font-medium hover:bg-red-500/25 border border-red-500/20 transition-colors">
          All OFF
        </button>
        <button onClick={() => setShowAdd(v => !v)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-400 text-xs font-medium hover:bg-amber-500/20 border border-amber-500/20 transition-colors">
          <Plus className="w-3.5 h-3.5" /> Add Bot
        </button>
        <button onClick={() => void loadBots()}
          className="ml-auto p-1.5 rounded-lg bg-white/5 border border-white/10 text-white/40 hover:text-white transition-colors">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Add bot form */}
      {showAdd && (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-4 space-y-3">
          <p className="text-amber-400 text-sm font-medium">Add Bot to Config</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-white/40 text-xs block mb-1">Bot section name</label>
              <input value={newSection} onChange={e => setNewSection(e.target.value)}
                placeholder="e.g. movie, drama, clip…"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
            </div>
            <div>
              <label className="text-white/40 text-xs block mb-1">Run interval (hours)</label>
              <input value={newInterval} onChange={e => setNewInterval(e.target.value)} type="number" min="1"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void addBot()} disabled={adding}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400 disabled:opacity-50 transition-colors">
              {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Add
            </button>
            <button onClick={() => setShowAdd(false)}
              className="px-4 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white/50 text-xs hover:text-white transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Bot cards */}
      {loading
        ? <div className="flex items-center justify-center h-40"><Loader2 className="w-5 h-5 text-white/30 animate-spin" /></div>
        : bots.length === 0
          ? (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center">
              <Bot className="w-8 h-8 text-white/20 mx-auto mb-2" />
              <p className="text-white/30 text-sm">No bots found — click "Add Bot" to create one</p>
            </div>
          )
          : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {bots.map(bot => {
                const meta = BOT_NAMES[bot.section] ?? { label: bot.section, icon: Bot, color: "text-white/60" };
                const Icon = meta.icon;
                const isToggling  = toggling === bot.section;
                const isDeleting  = deleting === bot.section;
                const isTriggering = triggering === bot.section;
                return (
                  <div key={bot.section} className={cn(
                    "bg-white/[0.03] border rounded-xl p-4 transition-all",
                    bot.enabled
                      ? "border-white/[0.08]"
                      : "border-white/[0.03] opacity-60",
                    bot.isRunning && "border-blue-500/30 bg-blue-500/[0.04]",
                  )}>
                    <div className="flex items-center gap-3">
                      <div className={cn("w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center shrink-0 relative", meta.color)}>
                        <Icon className="w-4 h-4" />
                        {bot.isRunning && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-blue-400 border-2 border-[#0f0f14] animate-pulse" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-white/80 text-sm font-medium">{meta.label}</p>
                        <p className="text-white/30 text-xs truncate">
                          {bot.isRunning
                            ? "⚡ Running now…"
                            : bot.lastRunAt
                              ? `Last: ${new Date(bot.lastRunAt).toLocaleString()}`
                              : "Never run"}
                        </p>
                      </div>
                      {/* Toggle */}
                      {isToggling
                        ? <Loader2 className="w-5 h-5 text-white/30 animate-spin shrink-0" />
                        : (
                          <button onClick={() => void toggle(bot.section, bot.enabled)}
                            title={bot.enabled ? "Click to disable" : "Click to enable"}
                            className={cn(
                              "w-11 h-6 rounded-full transition-all relative shrink-0",
                              bot.enabled ? "bg-emerald-500" : "bg-white/10",
                            )}>
                            <span className={cn(
                              "absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform",
                              bot.enabled ? "translate-x-5" : "translate-x-0.5",
                            )} />
                          </button>
                        )}
                    </div>

                    {/* Sub-info + action row */}
                    <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-white/[0.05]">
                      <span className="text-white/20 text-xs">{bot.intervalLabel ?? "24h"}</span>
                      {bot.totalAdded > 0 && (
                        <span className="text-white/20 text-xs">· {bot.totalAdded} added</span>
                      )}
                      <div className="ml-auto flex items-center gap-1">
                        {/* Run now */}
                        <button onClick={() => void triggerNow(bot.section)}
                          disabled={!!isTriggering || bot.isRunning}
                          title="Trigger bot run now"
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 text-xs hover:bg-blue-500/20 disabled:opacity-40 transition-colors">
                          {isTriggering ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                          Run
                        </button>
                        {/* Delete */}
                        <button onClick={() => void deleteBot(bot.section)}
                          disabled={!!isDeleting}
                          title="Remove bot from config"
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20 text-xs hover:bg-red-500/20 disabled:opacity-40 transition-colors">
                          {isDeleting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
    </div>
  );
}

// ─── Server Hub — types ──────────────────────────────────────────────────────
interface ManagedServer {
  id: number; name: string; url: string; role: string; is_active: boolean;
  health_status: string; response_time_ms: number | null;
  consecutive_failures: number; last_check_at: string | null; notes: string;
  provider: string; type: string; api_key: string; app_link: string;
  capacity: number; priority: number; total_requests: number; revenue_usd: string;
  created_at: string;
}
interface ServerCacheEntry {
  id: number; name: string; role: string; isActive: boolean;
  status: string; responseTimeMs: number; consecutiveFails: number;
  lastCheckedAt: string | null;
  cpuPercent?: number; ramPercent?: number; hasPendingRetry?: boolean;
}
interface OrchestratorStatus {
  selectedServer: ServerCacheEntry | null; reason: string;
  overloaded: string[]; pendingRecovery: string[];
  onlineCount: number; degradedCount: number; offlineCount: number;
  totalServers: number; lastCheckedAt: string | null; probeGeneration: number;
  autoFailoverEnabled: boolean;
}
interface RoutingCfg {
  strategy: string; auto_failover: boolean;
  traffic_threshold: number; cost_optimization: boolean; notes: string;
}

function statusDot(h: string) {
  if (h === "online")   return "bg-emerald-400";
  if (h === "degraded") return "bg-amber-400";
  if (h === "offline")  return "bg-red-500";
  return "bg-white/20";
}
function statusLabel(h: string) {
  if (h === "online")   return <span className="text-emerald-400 text-xs font-medium">Online</span>;
  if (h === "degraded") return <span className="text-amber-400  text-xs font-medium">Degraded</span>;
  if (h === "offline")  return <span className="text-red-400    text-xs font-medium">Offline</span>;
  return <span className="text-white/30 text-xs">Unknown</span>;
}

// ─── Inventory Section ────────────────────────────────────────────────────────
const BLANK_FORM = { name:"", provider:"", type:"free", url:"", api_key:"", app_link:"", capacity:1000, priority:10, role:"backup", notes:"" };

function ServerInventorySection({ secret }: { secret: string }) {
  const [servers, setServers] = useState<ManagedServer[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [form, setForm] = useState({ ...BLANK_FORM });
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); setTimeout(() => setMsg(null), 4000); };

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(api("/admin/infrastructure/servers"), { headers: { "X-Admin-Secret": secret } });
      const d = await r.json() as { servers: ManagedServer[] };
      setServers(d.servers ?? []);
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  function startAdd() { setForm({ ...BLANK_FORM }); setEditId(null); setShowForm(true); setShowKey(false); }
  function startEdit(s: ManagedServer) {
    setForm({ name: s.name, provider: s.provider, type: s.type, url: s.url,
      api_key: "", app_link: s.app_link, capacity: s.capacity,
      priority: s.priority, role: s.role, notes: s.notes ?? "" });
    setEditId(s.id); setShowForm(true); setShowKey(false);
  }

  async function save() {
    if (!form.name.trim() || !form.url.trim()) { flash(false, "Name and Endpoint URL are required"); return; }
    setBusy("save");
    try {
      const method = editId ? "PUT" : "POST";
      const url    = editId ? api(`/admin/infrastructure/servers/${editId}`) : api("/admin/infrastructure/servers");
      const body   = { ...form, ...(editId && !form.api_key ? { api_key: undefined } : {}) };
      const r = await fetch(url, { method, headers: { "Content-Type": "application/json", "X-Admin-Secret": secret }, body: JSON.stringify(body) });
      if (!r.ok) { const e = await r.json() as { error: string }; flash(false, e.error ?? "Error"); return; }
      flash(true, editId ? "Server updated" : "Server added");
      setShowForm(false); setEditId(null); void load();
    } finally { setBusy(null); }
  }

  async function del(id: number, name: string) {
    if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
    setBusy(`del-${id}`);
    try {
      await fetch(api(`/admin/infrastructure/servers/${id}`), { method: "DELETE", headers: { "X-Admin-Secret": secret } });
      flash(true, "Deleted"); void load();
    } finally { setBusy(null); }
  }

  async function killSwitch(id: number, name: string) {
    if (!confirm(`Make "${name}" the PRIMARY server now? Traffic will immediately reroute.`)) return;
    setBusy(`ks-${id}`);
    try {
      const r = await fetch(api(`/admin/infrastructure/servers/${id}/kill-switch`), { method: "POST", headers: { "X-Admin-Secret": secret } });
      const d = await r.json() as { message?: string; error?: string };
      if (!r.ok) { flash(false, d.error ?? "Error"); return; }
      flash(true, d.message ?? "Switched!"); void load();
    } finally { setBusy(null); }
  }

  async function toggle(id: number) {
    setBusy(`tgl-${id}`);
    try {
      await fetch(api(`/admin/infrastructure/servers/${id}/toggle`), { method: "PUT", headers: { "X-Admin-Secret": secret } });
      void load();
    } finally { setBusy(null); }
  }

  const fld = (label: string, node: React.ReactNode) => (
    <div className="space-y-1">
      <label className="text-white/40 text-xs">{label}</label>
      {node}
    </div>
  );
  const inp = (k: keyof typeof form, opts?: { type?: string; placeholder?: string; min?: number }) => (
    <input value={String(form[k])} onChange={e => setForm(p => ({ ...p, [k]: opts?.type === "number" ? Number(e.target.value) : e.target.value }))}
      type={opts?.type ?? "text"} placeholder={opts?.placeholder} min={opts?.min}
      className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-white/20 focus:outline-none focus:border-amber-500/50" />
  );

  return (
    <div className="space-y-4">
      {msg && (
        <div className={cn("flex items-center gap-2 p-3 rounded-xl text-sm border", msg.ok ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-red-500/10 border-red-500/20 text-red-400")}>
          {msg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {msg.text}
        </div>
      )}

      {/* Add button */}
      <div className="flex items-center justify-between">
        <p className="text-white/40 text-xs font-medium uppercase tracking-widest">
          {servers.length} server{servers.length !== 1 ? "s" : ""} registered
        </p>
        <div className="flex gap-2">
          <button onClick={() => void load()} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-white/40 hover:text-white border border-white/[0.06] hover:border-white/[0.12] transition-colors">
            <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} /> Refresh
          </button>
          <button onClick={startAdd} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 border border-amber-500/20 transition-colors">
            <Plus className="w-3 h-3" /> Add Server
          </button>
        </div>
      </div>

      {/* Add / Edit form */}
      {showForm && (
        <div className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-white text-sm font-semibold">{editId ? "Edit Server" : "Register New Server"}</p>
            <button onClick={() => { setShowForm(false); setEditId(null); }} className="text-white/30 hover:text-white"><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {fld("Server Name *", inp("name", { placeholder: "e.g. Cloudflare Primary" }))}
            {fld("Provider", inp("provider", { placeholder: "e.g. AWS, Vercel, Cloudflare" }))}
            {fld("Type", (
              <select value={form.type} onChange={e => setForm(p => ({ ...p, type: e.target.value }))}
                className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50">
                <option value="free">Free</option>
                <option value="paid">Paid</option>
              </select>
            ))}
            {fld("Role", (
              <select value={form.role} onChange={e => setForm(p => ({ ...p, role: e.target.value }))}
                className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50">
                <option value="primary">Primary</option>
                <option value="backup">Backup</option>
                <option value="monitor">Monitor</option>
              </select>
            ))}
            {fld("Endpoint / Health URL *", inp("url", { placeholder: "https://api.myserver.com/health" }))}
            {fld("App Link / Service URL", inp("app_link", { placeholder: "https://myapp.com" }))}
            {fld("API Key / Token", (
              <div className="relative">
                <input value={form.api_key} onChange={e => setForm(p => ({ ...p, api_key: e.target.value }))}
                  type={showKey ? "text" : "password"} placeholder={editId ? "Leave blank to keep existing" : "Paste API key or token"}
                  className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 pr-9 text-white text-sm placeholder-white/20 focus:outline-none focus:border-amber-500/50" />
                <button onClick={() => setShowKey(v => !v)} className="absolute right-2.5 top-2.5 text-white/30 hover:text-white">
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            ))}
            {fld("Capacity (concurrent users)", inp("capacity", { type: "number", min: 1 }))}
            {fld("Priority (1 = highest)", inp("priority", { type: "number", min: 1 }))}
          </div>
          {fld("Notes", (
            <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={2} placeholder="Optional notes..."
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-white/20 focus:outline-none focus:border-amber-500/50 resize-none" />
          ))}
          <div className="flex gap-2 pt-1">
            <button onClick={() => void save()} disabled={busy === "save"}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold hover:bg-amber-400 disabled:opacity-50 transition-colors">
              {busy === "save" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {editId ? "Save Changes" : "Register Server"}
            </button>
            <button onClick={() => { setShowForm(false); setEditId(null); }} className="px-4 py-2 rounded-xl text-white/40 hover:text-white text-xs border border-white/[0.08] transition-colors">Cancel</button>
          </div>
        </div>
      )}

      {/* Server list */}
      {loading && servers.length === 0 && (
        <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-white/20 animate-spin" /></div>
      )}
      <div className="space-y-3">
        {servers.map(s => (
          <div key={s.id} className={cn("bg-white/[0.03] border rounded-2xl p-4 transition-all",
            s.role === "primary" ? "border-amber-500/30 bg-amber-500/[0.04]" : "border-white/[0.06]")}>
            <div className="flex items-start gap-3">
              {/* Status dot */}
              <div className="mt-1 flex-shrink-0">
                <span className={cn("w-2.5 h-2.5 rounded-full block", statusDot(s.health_status))} />
              </div>
              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="text-white font-semibold text-sm">{s.name}</span>
                  {s.role === "primary" && (
                    <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-400 text-[10px] font-bold">
                      <Crown className="w-2.5 h-2.5" /> PRIMARY
                    </span>
                  )}
                  <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-semibold",
                    s.type === "paid" ? "bg-violet-500/15 text-violet-400" : "bg-emerald-500/15 text-emerald-400")}>
                    {s.type === "paid" ? "Paid" : "Free"}
                  </span>
                  {s.provider && <span className="text-white/30 text-xs">{s.provider}</span>}
                </div>
                <p className="text-white/30 text-xs truncate">{s.url}</p>
                {s.app_link && <p className="text-white/20 text-xs truncate mt-0.5">App: {s.app_link}</p>}
                <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-white/30">
                  <span>{statusLabel(s.health_status)}</span>
                  {s.response_time_ms != null && <span>{s.response_time_ms} ms</span>}
                  <span>Priority: {s.priority}</span>
                  <span>Capacity: {s.capacity.toLocaleString()}</span>
                  {s.consecutive_failures > 0 && <span className="text-red-400">{s.consecutive_failures} fails</span>}
                </div>
              </div>
              {/* Actions */}
              <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                {/* is_active toggle */}
                <button onClick={() => void toggle(s.id)} disabled={busy === `tgl-${s.id}`}
                  className={cn("w-8 h-4.5 rounded-full transition-all relative flex-shrink-0 disabled:opacity-50", s.is_active ? "bg-emerald-500" : "bg-white/10")}
                  title={s.is_active ? "Active — click to disable" : "Inactive — click to enable"}>
                  {busy === `tgl-${s.id}`
                    ? <Loader2 className="absolute top-0.5 left-0.5 w-3.5 h-3.5 animate-spin text-white" />
                    : <span className={cn("absolute top-0.5 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform", s.is_active ? "translate-x-[14px]" : "translate-x-0.5")} />
                  }
                </button>
                {/* Kill Switch */}
                {s.role !== "primary" && (
                  <button onClick={() => void killSwitch(s.id, s.name)} disabled={busy === `ks-${s.id}`}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 text-[11px] font-semibold border border-amber-500/20 transition-colors disabled:opacity-50"
                    title="Instantly make this server primary">
                    {busy === `ks-${s.id}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                    Switch
                  </button>
                )}
                <button onClick={() => startEdit(s)} className="text-white/30 hover:text-white transition-colors p-1" title="Edit">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => void del(s.id, s.name)} disabled={busy === `del-${s.id}`} className="text-white/30 hover:text-red-400 transition-colors p-1 disabled:opacity-50" title="Delete">
                  {busy === `del-${s.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        ))}
        {!loading && servers.length === 0 && (
          <div className="text-center py-12 text-white/30">
            <Server className="w-8 h-8 mx-auto mb-3 opacity-20" />
            <p className="text-sm">No servers registered yet</p>
            <p className="text-xs mt-1">Click "Add Server" to register your first server</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Health Monitor Section ───────────────────────────────────────────────────
function ResourceBar({ label, pct }: { label: string; pct: number | undefined }) {
  if (pct == null) return null;
  const color = pct < 60 ? "bg-emerald-500" : pct < 80 ? "bg-amber-400" : "bg-red-500";
  return (
    <div className="mt-1.5">
      <div className="flex justify-between text-[10px] text-white/30 mb-0.5">
        <span>{label}</span>
        <span className={pct >= 80 ? "text-red-400 font-semibold" : ""}>{pct}%</span>
      </div>
      <div className="w-full h-1 bg-white/10 rounded-full">
        <div className={cn("h-1 rounded-full transition-all", color)} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

function ServerHealthSection({ secret }: { secret: string }) {
  const [servers,       setServers]   = useState<ManagedServer[]>([]);
  const [cache,         setCache]     = useState<ServerCacheEntry[]>([]);
  const [orchestrator,  setOrch]      = useState<OrchestratorStatus | null>(null);
  const [checking,      setChecking]  = useState(false);
  const [probing,       setProbing]   = useState<number | null>(null);
  const [msg,           setMsg]       = useState<{ ok: boolean; text: string } | null>(null);

  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); setTimeout(() => setMsg(null), 4000); };

  async function load() {
    try {
      const [r1, r2, r3] = await Promise.all([
        fetch(api("/admin/infrastructure/servers"),     { headers: { "X-Admin-Secret": secret } }),
        fetch(api("/admin/infrastructure/health-cache"),{ headers: { "X-Admin-Secret": secret } }),
        fetch(api("/admin/infrastructure/orchestrator"),{ headers: { "X-Admin-Secret": secret } }),
      ]);
      const d1 = await r1.json() as { servers: ManagedServer[] };
      const d2 = await r2.json() as { servers: ServerCacheEntry[] };
      const d3 = await r3.json() as OrchestratorStatus;
      setServers(d1.servers ?? []);
      setCache(d2.servers ?? []);
      setOrch(d3);
    } catch { /* ignore */ }
  }

  async function checkAll() {
    setChecking(true);
    try {
      const r = await fetch(api("/admin/infrastructure/health-check"), { method: "POST", headers: { "X-Admin-Secret": secret } });
      const d = await r.json() as { servers: ManagedServer[]; ok: boolean };
      if (d.servers) setServers(d.servers);
      flash(true, "Health check complete");
      void load();
    } catch { flash(false, "Health check failed"); }
    finally { setChecking(false); }
  }

  async function probe(id: number) {
    setProbing(id);
    try {
      const r = await fetch(api(`/admin/infrastructure/servers/${id}/probe`), { headers: { "X-Admin-Secret": secret } });
      const d = await r.json() as { status: string; responseTimeMs: number };
      flash(true, `${d.status} — ${d.responseTimeMs} ms`);
      void load();
    } catch { flash(false, "Probe failed"); }
    finally { setProbing(null); }
  }

  useEffect(() => { void load(); const t = setInterval(() => void load(), 10_000); return () => clearInterval(t); }, []);

  const cacheMap = new Map(cache.map(c => [c.id, c]));

  const latencyBar = (ms: number | null) => {
    if (ms == null) return null;
    const pct   = Math.min(100, (ms / 3000) * 100);
    const color = ms < 500 ? "bg-emerald-500" : ms < 2000 ? "bg-amber-400" : "bg-red-500";
    return (
      <div className="mt-1.5">
        <div className="flex justify-between text-[10px] text-white/30 mb-0.5"><span>Latency</span><span>{ms} ms</span></div>
        <div className="w-full h-1 bg-white/10 rounded-full"><div className={cn("h-1 rounded-full", color)} style={{ width: `${pct}%` }} /></div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {msg && (
        <div className={cn("flex items-center gap-2 p-3 rounded-xl text-sm border",
          msg.ok ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-red-500/10 border-red-500/20 text-red-400")}>
          {msg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {msg.text}
        </div>
      )}

      {/* ── Orchestrator status strip ─────────────────────────────────── */}
      {orchestrator && (
        <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-white/50 text-xs font-medium uppercase tracking-widest">Orchestrator · Load Balancer</p>
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-emerald-400 text-[10px] font-medium">Auto-Failover ON</span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3">
            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-2.5 text-center">
              <p className="text-emerald-400 text-lg font-bold">{orchestrator.onlineCount}</p>
              <p className="text-white/30 text-[10px]">Online</p>
            </div>
            <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-2.5 text-center">
              <p className="text-amber-400 text-lg font-bold">{orchestrator.degradedCount}</p>
              <p className="text-white/30 text-[10px]">Degraded</p>
            </div>
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-2.5 text-center">
              <p className="text-red-400 text-lg font-bold">{orchestrator.offlineCount}</p>
              <p className="text-white/30 text-[10px]">Offline</p>
            </div>
            <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-2.5 text-center">
              <p className="text-white text-lg font-bold">{orchestrator.totalServers}</p>
              <p className="text-white/30 text-[10px]">Total</p>
            </div>
          </div>
          {orchestrator.selectedServer && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-white/30">Routing to:</span>
              <span className="flex items-center gap-1.5 px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {orchestrator.selectedServer.name}
              </span>
              <span className="text-white/20">—</span>
              <span className="text-white/30">{orchestrator.reason}</span>
            </div>
          )}
          {!orchestrator.selectedServer && (
            <p className="text-red-400 text-xs flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" /> No healthy servers — all traffic may be failing
            </p>
          )}
          {orchestrator.overloaded.length > 0 && (
            <p className="text-amber-400 text-xs mt-2 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5" />
              Overloaded (CPU/RAM &gt; 80%): {orchestrator.overloaded.join(", ")}
            </p>
          )}
          {orchestrator.pendingRecovery.length > 0 && (
            <p className="text-sky-400 text-xs mt-1.5 flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Auto-recovery re-probe in 30 s: {orchestrator.pendingRecovery.join(", ")}
            </p>
          )}
          {orchestrator.lastCheckedAt && (
            <p className="text-white/20 text-[10px] mt-2">
              Probe #{orchestrator.probeGeneration} · last at {new Date(orchestrator.lastCheckedAt).toLocaleTimeString()}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center justify-between">
        <p className="text-white/40 text-xs font-medium uppercase tracking-widest">Live Health · auto-refreshes every 10 s</p>
        <button onClick={() => void checkAll()} disabled={checking}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 border border-amber-500/20 disabled:opacity-50 transition-colors">
          {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5" />}
          Check All
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {servers.map(s => {
          const cached        = cacheMap.get(s.id);
          const isSelected    = orchestrator?.selectedServer?.id === s.id;
          const isOverloaded  = orchestrator?.overloaded.includes(s.name);
          const hasPendingRty = cached?.hasPendingRetry ?? false;

          return (
            <div key={s.id} className={cn(
              "bg-white/[0.03] border rounded-2xl p-4 transition-all",
              isSelected ? "border-emerald-500/30 ring-1 ring-emerald-500/20" : "border-white/[0.06]",
            )}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn("w-2 h-2 rounded-full flex-shrink-0", statusDot(s.health_status))} />
                    <span className="text-white text-sm font-semibold truncate">{s.name}</span>
                    {isSelected && (
                      <span className="flex items-center gap-1 px-1.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-400 text-[9px] font-semibold">
                        <Zap className="w-2.5 h-2.5" /> ACTIVE
                      </span>
                    )}
                    {isOverloaded && (
                      <span className="flex items-center gap-1 px-1.5 py-0.5 bg-red-500/10 border border-red-500/20 rounded-full text-red-400 text-[9px] font-semibold">
                        ⚠ OVERLOAD
                      </span>
                    )}
                    {hasPendingRty && (
                      <span className="flex items-center gap-1 px-1.5 py-0.5 bg-sky-500/10 border border-sky-500/20 rounded-full text-sky-400 text-[9px] font-semibold">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" /> RETRYING
                      </span>
                    )}
                  </div>
                  <p className="text-white/30 text-xs mt-0.5">{s.provider || s.role} · {s.type}</p>
                </div>
                <button onClick={() => void probe(s.id)} disabled={probing === s.id}
                  className="flex-shrink-0 flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] text-white/40 hover:text-white border border-white/[0.08] hover:border-white/20 transition-colors disabled:opacity-50">
                  {probing === s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Activity className="w-3 h-3" />} Probe
                </button>
              </div>
              {statusLabel(s.health_status)}
              {latencyBar(s.response_time_ms)}
              <ResourceBar label="CPU" pct={cached?.cpuPercent} />
              <ResourceBar label="RAM" pct={cached?.ramPercent} />
              {s.consecutive_failures > 0 && (
                <p className={cn(
                  "text-xs mt-2 flex items-center gap-1",
                  s.consecutive_failures >= 3 ? "text-red-400 font-semibold" : "text-amber-400",
                )}>
                  <AlertCircle className="w-3 h-3" />
                  {s.consecutive_failures} consecutive failure{s.consecutive_failures !== 1 ? "s" : ""}
                  {s.consecutive_failures >= 3 && " — alert fired"}
                </p>
              )}
              {s.last_check_at && (
                <p className="text-white/20 text-[10px] mt-1.5">Last checked {new Date(s.last_check_at).toLocaleTimeString()}</p>
              )}
              <div className="mt-2 flex items-center gap-1.5">
                <span className={cn("w-1.5 h-1.5 rounded-full", s.is_active ? "bg-emerald-400" : "bg-white/20")} />
                <span className="text-white/30 text-[10px]">{s.is_active ? "Active" : "Inactive"}</span>
                <span className="text-white/20 text-[10px] ml-auto">Cap: {s.capacity.toLocaleString()}</span>
              </div>
            </div>
          );
        })}
        {servers.length === 0 && (
          <div className="col-span-3 text-center py-12 text-white/30">
            <Activity className="w-8 h-8 mx-auto mb-3 opacity-20" />
            <p className="text-sm">No servers to monitor</p>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Routing Config Section ───────────────────────────────────────────────────
const STRATEGIES = [
  { id: "free_first",    label: "Free First",       desc: "Use free servers first; switch to paid under high load" },
  { id: "premium_first", label: "Premium First",    desc: "Always use premium servers for maximum reliability" },
  { id: "round_robin",   label: "Round Robin",      desc: "Distribute traffic evenly across all active servers" },
  { id: "least_latency", label: "Lowest Latency",   desc: "Always route to the fastest-responding server" },
];

function RoutingConfigSection({ secret }: { secret: string }) {
  const [cfg, setCfg] = useState<RoutingCfg>({ strategy: "free_first", auto_failover: true, traffic_threshold: 1000000, cost_optimization: true, notes: "" });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving]   = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); setTimeout(() => setMsg(null), 4000); };

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(api("/admin/infrastructure/routing"), { headers: { "X-Admin-Secret": secret } });
      const d = await r.json() as { config: RoutingCfg };
      if (d.config) setCfg(d.config);
    } finally { setLoading(false); }
  }

  async function save() {
    setSaving(true);
    try {
      const r = await fetch(api("/admin/infrastructure/routing"), { method: "PUT", headers: { "Content-Type": "application/json", "X-Admin-Secret": secret }, body: JSON.stringify(cfg) });
      if (!r.ok) { const e = await r.json() as { error: string }; flash(false, e.error ?? "Error"); return; }
      flash(true, "Routing config saved");
    } finally { setSaving(false); }
  }

  useEffect(() => { void load(); }, []);

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-white/20 animate-spin" /></div>;

  return (
    <div className="space-y-5">
      {msg && (
        <div className={cn("flex items-center gap-2 p-3 rounded-xl text-sm border", msg.ok ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-red-500/10 border-red-500/20 text-red-400")}>
          {msg.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {msg.text}
        </div>
      )}

      {/* Strategy */}
      <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-5">
        <p className="text-white text-sm font-semibold mb-1">Load Balancing Strategy</p>
        <p className="text-white/30 text-xs mb-4">Determines which server gets traffic when multiple are active</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {STRATEGIES.map(s => (
            <button key={s.id} onClick={() => setCfg(p => ({ ...p, strategy: s.id }))}
              className={cn("text-left p-3 rounded-xl border transition-all",
                cfg.strategy === s.id ? "border-amber-500/40 bg-amber-500/10" : "border-white/[0.06] hover:border-white/[0.12]")}>
              <div className="flex items-center gap-2 mb-1">
                <span className={cn("w-3 h-3 rounded-full border-2 flex-shrink-0",
                  cfg.strategy === s.id ? "border-amber-400 bg-amber-400" : "border-white/20")} />
                <span className={cn("text-sm font-medium", cfg.strategy === s.id ? "text-amber-400" : "text-white/70")}>{s.label}</span>
              </div>
              <p className="text-white/30 text-xs pl-5">{s.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Toggles */}
      <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-5 space-y-4">
        <p className="text-white text-sm font-semibold">Failover & Optimization</p>
        {([
          { key: "auto_failover",     label: "Auto-Failover",       desc: "Automatically switch to backup if primary goes offline (3 consecutive failures)" },
          { key: "cost_optimization", label: "Cost Optimization",   desc: "Prefer lower-cost servers when latency is within acceptable range" },
        ] as { key: keyof RoutingCfg; label: string; desc: string }[]).map(item => (
          <div key={item.key} className="flex items-start justify-between gap-4">
            <div>
              <p className="text-white text-sm">{item.label}</p>
              <p className="text-white/30 text-xs mt-0.5">{item.desc}</p>
            </div>
            <button onClick={() => setCfg(p => ({ ...p, [item.key]: !p[item.key] }))}
              className={cn("flex-shrink-0 w-10 h-5 rounded-full transition-all relative", cfg[item.key] ? "bg-emerald-500" : "bg-white/10")}>
              <span className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform", cfg[item.key] ? "translate-x-5" : "translate-x-0.5")} />
            </button>
          </div>
        ))}

        <div className="pt-1 border-t border-white/[0.06]">
          <label className="text-white/40 text-xs block mb-1.5">Auto-Scale Threshold (concurrent users)</label>
          <p className="text-white/30 text-[11px] mb-2">When active server load exceeds this number, backup servers are brought online automatically.</p>
          <div className="flex items-center gap-3">
            <input type="number" min={1000} step={100000} value={cfg.traffic_threshold}
              onChange={e => setCfg(p => ({ ...p, traffic_threshold: Number(e.target.value) }))}
              className="w-48 bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500/50" />
            <span className="text-white/30 text-sm">{(cfg.traffic_threshold ?? 0).toLocaleString()} users</span>
          </div>
        </div>

        <div>
          <label className="text-white/40 text-xs block mb-1.5">Routing Notes</label>
          <textarea value={cfg.notes} onChange={e => setCfg(p => ({ ...p, notes: e.target.value }))} rows={2} placeholder="Internal notes about routing decisions..."
            className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-white/20 focus:outline-none focus:border-amber-500/50 resize-none" />
        </div>
      </div>

      <button onClick={() => void save()} disabled={saving}
        className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 text-black text-sm font-bold hover:bg-amber-400 disabled:opacity-50 transition-colors">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Routing Config
      </button>

      {/* Info card */}
      <div className="bg-blue-500/5 border border-blue-500/15 rounded-xl p-4 text-xs text-blue-300/70 space-y-1">
        <p className="font-semibold text-blue-300">How routing works in production</p>
        <p>The active routing config is stored in the database. Your app reads it via <code className="bg-white/10 px-1 rounded">GET /api/admin/infrastructure/routing</code> to decide which server to direct traffic to. Deploy a reverse proxy (nginx / Cloudflare) and point it at the active server URL from your inventory for true zero-downtime switching.</p>
      </div>
    </div>
  );
}

// ─── Stats Section ────────────────────────────────────────────────────────────
function ServerStatsSection({ secret }: { secret: string }) {
  const [servers, setServers] = useState<ManagedServer[]>([]);
  const [totals, setTotals]   = useState<{ totalRequests: number; totalRevenue: string }>({ totalRequests: 0, totalRevenue: "0.00" });
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(api("/admin/infrastructure/stats"), { headers: { "X-Admin-Secret": secret } });
      const d = await r.json() as { servers: ManagedServer[]; totalRequests: number; totalRevenue: string };
      setServers(d.servers ?? []);
      setTotals({ totalRequests: d.totalRequests ?? 0, totalRevenue: d.totalRevenue ?? "0.00" });
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  const maxReqs = Math.max(1, ...servers.map(s => Number(s.total_requests ?? 0)));

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4">
          <p className="text-white/30 text-xs mb-1">Total Requests Tracked</p>
          <p className="text-white text-2xl font-bold">{totals.totalRequests.toLocaleString()}</p>
        </div>
        <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4">
          <p className="text-white/30 text-xs mb-1">Total Revenue Attributed</p>
          <p className="text-emerald-400 text-2xl font-bold">${totals.totalRevenue}</p>
        </div>
      </div>

      {loading && servers.length === 0
        ? <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-white/20 animate-spin" /></div>
        : (
          <div className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-white text-sm font-semibold">Per-Server Breakdown</p>
              <button onClick={() => void load()} className="text-white/30 hover:text-white transition-colors"><RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} /></button>
            </div>
            {servers.length === 0 && (
              <p className="text-white/30 text-sm text-center py-8">No servers registered yet</p>
            )}
            {servers.map(s => {
              const reqs = Number(s.total_requests ?? 0);
              const rev  = parseFloat(s.revenue_usd ?? "0");
              const pct  = Math.round((reqs / maxReqs) * 100);
              return (
                <div key={s.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className={cn("w-2 h-2 rounded-full", statusDot(s.health_status))} />
                      <span className="text-white font-medium">{s.name}</span>
                      <span className={cn("text-[10px] px-1 rounded", s.type === "paid" ? "text-violet-400" : "text-emerald-400")}>{s.type}</span>
                    </div>
                    <div className="flex items-center gap-4 text-white/40">
                      <span>{reqs.toLocaleString()} req</span>
                      <span className="text-emerald-400 font-semibold">${rev.toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-white/[0.06] rounded-full">
                    <div className={cn("h-1.5 rounded-full", s.type === "paid" ? "bg-violet-500" : "bg-emerald-500")} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

      {/* Info */}
      <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-4 text-xs text-white/30 space-y-1.5">
        <p className="text-white/50 font-semibold">How to track revenue per server</p>
        <p>When a user completes a purchase, call <code className="bg-white/10 px-1 rounded">PUT /api/admin/infrastructure/servers/:id</code> with an incremented <code className="bg-white/10 px-1 rounded">revenue_usd</code> or use a direct SQL update from your payment webhook to attribute revenue to the active server at that moment.</p>
      </div>
    </div>
  );
}

// ─── VPS Marketplace provider data ───────────────────────────────────────────
const VPS_PROVIDERS = [
  {
    id: "digitalocean",
    name: "DigitalOcean",
    tagline: "Simple, scalable cloud · 15 global regions",
    color: "from-blue-500/10 to-blue-600/5",
    border: "border-blue-500/20",
    accent: "text-blue-400",
    dot: "bg-blue-500",
    link: "https://cloud.digitalocean.com/droplets/new",
    plans: [
      { name: "Basic 1 GB", cpu: "1 vCPU", ram: "1 GB", disk: "25 GB SSD", price: "$6/mo",
        preset: { label: "DigitalOcean — 1 GB", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "DigitalOcean Droplet · Ubuntu 24.04 LTS" } },
      { name: "Basic 2 GB", cpu: "1 vCPU", ram: "2 GB", disk: "50 GB SSD", price: "$12/mo",
        preset: { label: "DigitalOcean — 2 GB", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "DigitalOcean Droplet · Ubuntu 24.04 LTS" } },
      { name: "Pro 4 GB",   cpu: "2 vCPU", ram: "4 GB", disk: "80 GB SSD", price: "$24/mo",
        preset: { label: "DigitalOcean — 4 GB Pro", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "DigitalOcean Premium Droplet · high-performance" } },
    ],
  },
  {
    id: "hetzner",
    name: "Hetzner Cloud",
    tagline: "European powerhouse · lowest price/GB",
    color: "from-red-500/10 to-orange-500/5",
    border: "border-red-500/20",
    accent: "text-red-400",
    dot: "bg-red-500",
    link: "https://console.hetzner.cloud/",
    plans: [
      { name: "CX22",   cpu: "2 vCPU",     ram: "4 GB",  disk: "40 GB SSD", price: "€4.5/mo",
        preset: { label: "Hetzner CX22", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Hetzner Cloud · Frankfurt or Helsinki" } },
      { name: "CX32",   cpu: "4 vCPU",     ram: "8 GB",  disk: "80 GB SSD", price: "€8.5/mo",
        preset: { label: "Hetzner CX32", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Hetzner Cloud · Frankfurt or Helsinki" } },
      { name: "CAX21",  cpu: "4 vCPU ARM", ram: "8 GB",  disk: "80 GB SSD", price: "€7/mo",
        preset: { label: "Hetzner CAX21 ARM", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Hetzner ARM64 Cloud · energy-efficient" } },
    ],
  },
  {
    id: "vultr",
    name: "Vultr",
    tagline: "32 global locations · NVMe SSD storage",
    color: "from-teal-500/10 to-cyan-500/5",
    border: "border-teal-500/20",
    accent: "text-teal-400",
    dot: "bg-teal-500",
    link: "https://my.vultr.com/deploy/",
    plans: [
      { name: "Cloud 1 GB",   cpu: "1 vCPU", ram: "1 GB", disk: "25 GB SSD",  price: "$5/mo",
        preset: { label: "Vultr Cloud 1 GB", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Vultr Cloud Compute · choose nearest datacenter" } },
      { name: "Cloud 2 GB",   cpu: "1 vCPU", ram: "2 GB", disk: "55 GB SSD",  price: "$10/mo",
        preset: { label: "Vultr Cloud 2 GB", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Vultr Cloud Compute · choose nearest datacenter" } },
      { name: "High Freq 1G", cpu: "1 vCPU", ram: "1 GB", disk: "32 GB NVMe", price: "$6/mo",
        preset: { label: "Vultr High Frequency 1 GB", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Vultr High Frequency · NVMe SSD" } },
    ],
  },
  {
    id: "linode",
    name: "Linode / Akamai",
    tagline: "Developer-friendly · global Akamai CDN edge",
    color: "from-green-500/10 to-emerald-500/5",
    border: "border-green-500/20",
    accent: "text-green-400",
    dot: "bg-green-500",
    link: "https://cloud.linode.com/linodes/create",
    plans: [
      { name: "Nanode 1 GB",  cpu: "1 vCPU", ram: "1 GB", disk: "25 GB SSD", price: "$5/mo",
        preset: { label: "Linode Nanode 1 GB", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Linode / Akamai Cloud · pick nearest region" } },
      { name: "Linode 2 GB",  cpu: "1 vCPU", ram: "2 GB", disk: "50 GB SSD", price: "$12/mo",
        preset: { label: "Linode 2 GB", username: "root", port: "22", deploy_path: "/app",
          deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
          notes: "Linode / Akamai Cloud · pick nearest region" } },
    ],
  },
] as const;

// ─── VPS Marketplace Section ─────────────────────────────────────────────────
function VpsMarketplaceSection({ onConfigure }: { onConfigure: (preset: Partial<typeof BLANK_VPS>) => void }) {
  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <h3 className="text-white font-semibold text-sm flex items-center gap-2">
          <Globe className="w-4 h-4 text-amber-400" /> VPS Provider Marketplace
        </h3>
        <p className="text-white/30 text-xs mt-0.5">
          Pick a provider and plan — click <strong className="text-white/50">Configure</strong> to pre-fill your credentials in the VPS Manager.
        </p>
      </div>

      {/* Quick-start guide */}
      <div className="flex items-start gap-2.5 px-3 py-3 bg-amber-500/[0.06] border border-amber-500/20 rounded-xl">
        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs space-y-0.5">
          <p className="text-amber-400 font-semibold">How to get started</p>
          <p className="text-white/40">1 · Create a server at your chosen provider &amp; note its IP</p>
          <p className="text-white/40">2 · Add your SSH key in the provider console</p>
          <p className="text-white/40">3 · Click <strong className="text-white/60">Configure →</strong> below to open the VPS form pre-filled for that provider</p>
          <p className="text-white/40">4 · Paste your SSH key, set the IP, then <strong className="text-white/60">Test Connection</strong></p>
        </div>
      </div>

      {/* Provider cards */}
      <div className="grid gap-4">
        {VPS_PROVIDERS.map(prov => (
          <div key={prov.id}
            className={`bg-gradient-to-br ${prov.color} border ${prov.border} rounded-2xl p-4`}>
            {/* Provider header */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${prov.dot}`} />
                <span className={`font-bold text-sm ${prov.accent}`}>{prov.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-white/30 text-[10px]">{prov.tagline}</span>
                <a href={prov.link} target="_blank" rel="noreferrer"
                  className="text-white/20 hover:text-white/60 transition-colors ml-1">
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
            {/* Plan cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {prov.plans.map(plan => (
                <div key={plan.name}
                  className="bg-black/20 border border-white/[0.05] rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-white text-xs font-semibold">{plan.name}</span>
                    <span className={`text-xs font-bold ${prov.accent}`}>{plan.price}</span>
                  </div>
                  <div className="text-white/40 text-[10px] space-y-0.5">
                    <div>{plan.cpu} · {plan.ram} RAM</div>
                    <div>{plan.disk}</div>
                  </div>
                  <button
                    onClick={() => onConfigure({ ...plan.preset })}
                    className="w-full py-1.5 rounded-lg text-[10px] font-semibold border transition-colors bg-white/[0.04] hover:bg-white/[0.10] text-white/70 border-white/[0.08] hover:border-white/[0.16]">
                    Configure →
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── VPS Config types ──────────────────────────────────────────────────────────
interface VpsConfig {
  id: number; label: string; ip: string; port: string; username: string;
  ssh_key: string | null; ssh_password: string | null;
  deploy_path: string | null; deploy_command: string | null;
  health_url: string | null; is_active: boolean; is_routed_live: boolean;
  last_status: string; last_tested_at: string | null;
  last_deployed_at: string | null; deploy_log: string | null;
  notes: string | null; created_at: string;
}
const BLANK_VPS = {
  label: "", ip: "", port: "22", username: "root",
  ssh_key: "", ssh_password: "",
  deploy_path: "/app",
  deploy_command: "cd /app && git pull && pnpm install && pm2 restart all",
  health_url: "", notes: "",
};

function vpsStatusBadge(s: string) {
  if (s === "connected")  return <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">Connected</span>;
  if (s === "failed")     return <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-500/15 text-red-400 border border-red-500/20">Failed</span>;
  if (s === "deploying")  return <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-500/15 text-blue-400 border border-blue-500/20 animate-pulse">Deploying…</span>;
  return <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/[0.06] text-white/40 border border-white/[0.08]">Unchecked</span>;
}

// ─── VPS Configuration Section ────────────────────────────────────────────────
function VpsConfigSection({
  secret, preset, onPresetConsumed,
}: {
  secret: string;
  preset?: Partial<typeof BLANK_VPS> | null;
  onPresetConsumed?: () => void;
}) {
  const [vps,            setVps]            = useState<VpsConfig[]>([]);
  const [loading,        setLoading]        = useState(false);
  const [showForm,       setShowForm]       = useState(false);
  const [editId,         setEditId]         = useState<number | null>(null);
  const [form,           setForm]           = useState({ ...BLANK_VPS });
  const [busy,           setBusy]           = useState<Record<number, string>>({});
  const [logs,           setLogs]           = useState<Record<number, string>>({});
  const [showLog,        setShowLog]        = useState<Record<number, boolean>>({});
  const [msg,            setMsg]            = useState<{ ok: boolean; text: string } | null>(null);
  const [showDeployMenu, setShowDeployMenu] = useState(false);
  const deployMenuRef = useRef<HTMLDivElement>(null);

  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); setTimeout(() => setMsg(null), 5000); };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch("/admin/infrastructure/vps", secret) as { vps: VpsConfig[] };
      setVps(d.vps ?? []);
    } finally { setLoading(false); }
  }, [secret]);

  useEffect(() => { void load(); }, [load]);

  // Apply a marketplace preset when one is passed in from the Marketplace tab
  useEffect(() => {
    if (!preset) return;
    setForm(f => ({ ...f, ...preset }));
    setEditId(null);
    setShowForm(true);
    onPresetConsumed?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  // Close the deploy dropdown on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (deployMenuRef.current && !deployMenuRef.current.contains(e.target as Node)) {
        setShowDeployMenu(false);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  async function save() {
    try {
      if (editId) {
        await apiFetch(`/admin/infrastructure/vps/${editId}`, secret, { method: "PUT", body: JSON.stringify(form) });
        flash(true, "VPS updated");
      } else {
        await apiFetch("/admin/infrastructure/vps", secret, { method: "POST", body: JSON.stringify(form) });
        flash(true, "VPS added");
      }
      setShowForm(false); setEditId(null); setForm({ ...BLANK_VPS });
      await load();
    } catch { flash(false, "Save failed"); }
  }

  async function remove(id: number) {
    if (!confirm("Delete this VPS config?")) return;
    await apiFetch(`/admin/infrastructure/vps/${id}`, secret, { method: "DELETE" });
    flash(true, "Deleted"); await load();
  }

  async function testSsh(id: number) {
    setBusy(b => ({ ...b, [id]: "test" }));
    try {
      const d = await apiFetch(`/admin/infrastructure/vps/${id}/test`, secret, { method: "POST" }) as { ok: boolean; output: string; durationMs: number };
      setLogs(l => ({ ...l, [id]: d.output }));
      setShowLog(s => ({ ...s, [id]: true }));
      flash(d.ok, d.ok ? `Connected in ${d.durationMs} ms` : "SSH connection failed");
      await load();
    } catch { flash(false, "Test request failed"); }
    finally { setBusy(b => { const n = { ...b }; delete n[id]; return n; }); }
  }

  async function deploy(id: number) {
    if (!confirm("Run deploy command on this VPS now?")) return;
    setBusy(b => ({ ...b, [id]: "deploy" }));
    try {
      const d = await apiFetch(`/admin/infrastructure/vps/${id}/deploy`, secret, { method: "POST" }) as { ok: boolean; output: string; durationMs: number };
      setLogs(l => ({ ...l, [id]: d.output }));
      setShowLog(s => ({ ...s, [id]: true }));
      flash(d.ok, d.ok ? `Deploy finished in ${(d.durationMs / 1000).toFixed(1)} s` : "Deploy command failed");
      await load();
    } catch { flash(false, "Deploy request failed"); }
    finally { setBusy(b => { const n = { ...b }; delete n[id]; return n; }); }
  }

  async function toggleRoute(id: number, current: boolean) {
    const routed = !current;
    await apiFetch(`/admin/infrastructure/vps/${id}/route`, secret, { method: "PUT", body: JSON.stringify({ routed }) });
    flash(true, routed ? "Traffic routing ENABLED for this VPS" : "Traffic routing disabled");
    await load();
  }

  function startEdit(v: VpsConfig) {
    setEditId(v.id);
    setForm({ label: v.label, ip: v.ip, port: v.port, username: v.username,
              ssh_key: "", ssh_password: "",
              deploy_path: v.deploy_path ?? "/app",
              deploy_command: v.deploy_command ?? "",
              health_url: v.health_url ?? "", notes: v.notes ?? "" });
    setShowForm(true);
  }

  // Is there at least one VPS that's been tested and connected?
  const hasConnected = vps.some(v => v.last_status === "connected");
  const canDeploy    = vps.length > 0;

  return (
    <div className="space-y-4">
      {/* ── Always-visible Deploy to VPS CTA ─────────────────────────────── */}
      <div className={cn(
        "flex items-center gap-4 px-4 py-3 rounded-2xl border transition-colors",
        canDeploy
          ? "bg-gradient-to-r from-cyan-500/[0.08] to-blue-500/[0.05] border-cyan-500/25"
          : "bg-white/[0.02] border-white/[0.06]",
      )}>
        <div className="flex-1 min-w-0">
          <p className={cn("font-semibold text-sm", canDeploy ? "text-white" : "text-white/30")}>
            Deploy to VPS
          </p>
          <p className="text-white/30 text-xs mt-0.5 truncate">
            {vps.length === 0
              ? "Add a VPS server below to enable one-click deployment"
              : hasConnected
                ? `${vps.filter(v => v.last_status === "connected").length} server(s) ready — pick one to run deploy command`
                : `${vps.length} server(s) configured — test connection first to enable deploy`}
          </p>
        </div>

        {/* Button / dropdown */}
        {!canDeploy ? (
          <button disabled
            className="shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-white/[0.03] text-white/20 border border-white/[0.06] cursor-not-allowed select-none">
            <CloudUpload className="w-3.5 h-3.5" /> Deploy to VPS
          </button>
        ) : (
          <div className="relative shrink-0" ref={deployMenuRef}>
            <button
              onClick={() => setShowDeployMenu(m => !m)}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors",
                hasConnected
                  ? "bg-cyan-500/15 text-cyan-400 hover:bg-cyan-500/25 border-cyan-500/20"
                  : "bg-white/[0.04] text-white/40 hover:bg-white/[0.08] border-white/[0.08]",
              )}>
              <CloudUpload className="w-3.5 h-3.5" />
              Deploy to VPS
              <ChevronDown className="w-3 h-3 ml-0.5" />
            </button>
            {showDeployMenu && (
              <div className="absolute right-0 top-full mt-1.5 z-50 min-w-[220px] bg-[#141414] border border-white/[0.08] rounded-xl shadow-2xl overflow-hidden">
                <div className="px-3 py-2 border-b border-white/[0.06]">
                  <p className="text-white/30 text-[10px] font-medium uppercase tracking-wider">Select server</p>
                </div>
                {vps.map(v => (
                  <button key={v.id}
                    onClick={() => { void deploy(v.id); setShowDeployMenu(false); }}
                    className="flex items-center gap-2.5 w-full px-3 py-2.5 text-left hover:bg-white/[0.04] transition-colors group">
                    <span className={cn("w-1.5 h-1.5 rounded-full shrink-0 mt-px",
                      v.last_status === "connected" ? "bg-emerald-400" :
                      v.last_status === "failed"    ? "bg-red-400"     : "bg-white/20")} />
                    <div className="flex-1 min-w-0">
                      <p className="text-white/80 text-xs font-medium truncate group-hover:text-white">{v.label || v.ip}</p>
                      <p className="text-white/30 text-[10px] truncate">{v.ip}:{v.port}</p>
                    </div>
                    {v.last_status !== "connected" && (
                      <span className="text-amber-400 text-[9px] font-medium">untested</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Header row */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-white font-semibold text-sm flex items-center gap-2">
            <Terminal className="w-4 h-4 text-cyan-400" /> VPS Manager
          </h3>
          <p className="text-white/30 text-xs mt-0.5">SSH credentials · live traffic routing · DigitalOcean · Hetzner · Vultr</p>
        </div>
        <button onClick={() => { setShowForm(true); setEditId(null); setForm({ ...BLANK_VPS }); }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 border border-cyan-500/20 transition-colors">
          <Plus className="w-3.5 h-3.5" /> Add VPS
        </button>
      </div>

      {/* Flash */}
      {msg && (
        <div className={cn("flex items-center gap-2 px-3 py-2 rounded-xl text-xs border",
          msg.ok ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : "bg-red-500/10 text-red-400 border-red-500/20")}>
          {msg.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
          {msg.text}
        </div>
      )}

      {/* Add / Edit form */}
      {showForm && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="bg-white/[0.03] border border-cyan-500/20 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-cyan-400 font-semibold text-xs">{editId ? "Edit VPS" : "New VPS"}</span>
            <button onClick={() => setShowForm(false)}><X className="w-4 h-4 text-white/40 hover:text-white/70" /></button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {([
              ["label",    "Label / Nickname", "My DigitalOcean VPS"],
              ["ip",       "IP Address",       "192.168.1.1"],
              ["port",     "SSH Port",         "22"],
              ["username", "SSH Username",     "root"],
            ] as [keyof typeof form, string, string][]).map(([k, label, ph]) => (
              <div key={k}>
                <label className="block text-white/40 text-[10px] mb-1">{label}</label>
                <input value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))}
                  placeholder={ph}
                  className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-cyan-500/40" />
              </div>
            ))}
          </div>
          {/* SSH Auth */}
          <div>
            <label className="flex items-center gap-1 text-white/40 text-[10px] mb-1"><KeyRound className="w-3 h-3" /> SSH Private Key (PEM)</label>
            <textarea rows={4} value={form.ssh_key}
              onChange={e => setForm(f => ({ ...f, ssh_key: e.target.value }))}
              placeholder={"-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----"}
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-cyan-500/40 font-mono resize-none" />
          </div>
          <div>
            <label className="block text-white/40 text-[10px] mb-1">SSH Password (if no key)</label>
            <input type="password" value={form.ssh_password}
              onChange={e => setForm(f => ({ ...f, ssh_password: e.target.value }))}
              placeholder="Leave blank to use key above"
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-cyan-500/40" />
          </div>
          {/* Deploy settings */}
          <div>
            <label className="block text-white/40 text-[10px] mb-1">Deploy Path</label>
            <input value={form.deploy_path}
              onChange={e => setForm(f => ({ ...f, deploy_path: e.target.value }))}
              placeholder="/app"
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-cyan-500/40" />
          </div>
          <div>
            <label className="flex items-center gap-1 text-white/40 text-[10px] mb-1"><CloudUpload className="w-3 h-3" /> Deploy Command</label>
            <input value={form.deploy_command}
              onChange={e => setForm(f => ({ ...f, deploy_command: e.target.value }))}
              placeholder="cd /app && git pull && pnpm install && pm2 restart all"
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-cyan-500/40 font-mono" />
          </div>
          <div>
            <label className="flex items-center gap-1 text-white/40 text-[10px] mb-1"><Network className="w-3 h-3" /> Health URL (optional)</label>
            <input value={form.health_url}
              onChange={e => setForm(f => ({ ...f, health_url: e.target.value }))}
              placeholder="http://IP:8080/api/healthz"
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-cyan-500/40" />
          </div>
          <div>
            <label className="block text-white/40 text-[10px] mb-1">Notes</label>
            <input value={form.notes}
              onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              placeholder="DigitalOcean nyc1 — production node"
              className="w-full bg-white/[0.04] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/20 focus:outline-none focus:border-cyan-500/40" />
          </div>
          <button onClick={save}
            className="w-full py-2 rounded-xl text-xs font-semibold bg-cyan-500/15 text-cyan-400 hover:bg-cyan-500/25 border border-cyan-500/20 transition-colors">
            <Save className="w-3.5 h-3.5 inline mr-1.5" />{editId ? "Save Changes" : "Add VPS"}
          </button>
        </motion.div>
      )}

      {/* Empty state */}
      {!loading && vps.length === 0 && !showForm && (
        <div className="text-center py-12 bg-white/[0.02] border border-dashed border-white/[0.06] rounded-2xl">
          <Terminal className="w-8 h-8 text-white/20 mx-auto mb-2" />
          <p className="text-white/30 text-sm">No VPS configured yet</p>
          <p className="text-white/20 text-xs mt-1">Add a DigitalOcean or Hetzner VPS to enable one-click deployment</p>
        </div>
      )}

      {/* VPS Cards */}
      <div className="space-y-3">
        {vps.map(v => (
          <motion.div key={v.id} layout
            className="bg-white/[0.03] border border-white/[0.06] rounded-2xl p-4 space-y-3">
            {/* Card header */}
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center shrink-0 mt-0.5">
                <Server className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-white font-semibold text-sm">{v.label}</span>
                  {vpsStatusBadge(v.last_status)}
                  {v.is_routed_live && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/20 animate-pulse">
                      ● Live Traffic
                    </span>
                  )}
                </div>
                <p className="text-white/40 text-xs mt-0.5 font-mono">
                  {v.username}@{v.ip}:{v.port}
                </p>
                {v.last_tested_at && (
                  <p className="text-white/25 text-[10px] mt-0.5">
                    Last tested {new Date(v.last_tested_at).toLocaleString()}
                  </p>
                )}
              </div>
              {/* Edit / Delete */}
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => startEdit(v)}
                  className="p-1.5 rounded-lg hover:bg-white/[0.06] text-white/40 hover:text-white/70 transition-colors">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => remove(v.id)}
                  className="p-1.5 rounded-lg hover:bg-red-500/10 text-white/40 hover:text-red-400 transition-colors">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Action bar */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Test SSH */}
              <button onClick={() => testSsh(v.id)} disabled={!!busy[v.id]}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20 transition-colors disabled:opacity-50">
                {busy[v.id] === "test"
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <Terminal className="w-3.5 h-3.5" />}
                Test SSH
              </button>
              {/* Deploy */}
              <button onClick={() => deploy(v.id)} disabled={!!busy[v.id]}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/20 transition-colors disabled:opacity-50">
                {busy[v.id] === "deploy"
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : <CloudUpload className="w-3.5 h-3.5" />}
                {busy[v.id] === "deploy" ? "Deploying…" : "Deploy Now"}
              </button>
              {/* Route traffic toggle */}
              <button onClick={() => toggleRoute(v.id, v.is_routed_live)}
                className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ml-auto",
                  v.is_routed_live
                    ? "bg-amber-500/15 text-amber-400 border-amber-500/25 hover:bg-amber-500/25"
                    : "bg-white/[0.04] text-white/40 border-white/[0.08] hover:text-white/70")}>
                <Network className="w-3.5 h-3.5" />
                {v.is_routed_live ? "Live Route: ON" : "Route Traffic"}
              </button>
            </div>

            {/* Deploy info row */}
            {v.deploy_command && (
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[10px] text-white/30 font-mono bg-white/[0.03] px-2 py-1 rounded-lg truncate">
                  {v.deploy_command}
                </code>
                {(logs[v.id] ?? v.deploy_log) && (
                  <button onClick={() => setShowLog(s => ({ ...s, [v.id]: !s[v.id] }))}
                    className="shrink-0 flex items-center gap-1 text-[10px] text-white/40 hover:text-white/70">
                    {showLog[v.id] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    Log
                  </button>
                )}
              </div>
            )}

            {/* Deploy log */}
            {showLog[v.id] && (logs[v.id] ?? v.deploy_log) && (
              <pre className="bg-black/40 border border-white/[0.06] rounded-xl p-3 text-[10px] text-emerald-400 font-mono overflow-x-auto max-h-48 overflow-y-auto whitespace-pre-wrap">
                {logs[v.id] ?? v.deploy_log}
              </pre>
            )}
          </motion.div>
        ))}
      </div>

      {/* Orchestrator note */}
      {vps.some(v => v.is_routed_live) && (
        <div className="flex items-start gap-2.5 px-3 py-3 bg-amber-500/[0.06] border border-amber-500/20 rounded-xl">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-amber-400 text-xs font-semibold">VPS Live Routing Active</p>
            <p className="text-white/40 text-xs mt-0.5">
              Point your DNS / reverse proxy (Cloudflare / nginx) to the VPS IP to complete the traffic switch.
              The orchestrator will include this server in its health pool once a health URL is configured.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Diagnostic Report type ───────────────────────────────────────────────────
interface DiagnosticReport {
  reportGeneratedAt: string;
  summary: { total: number; online: number; offline: number; degraded: number; overloaded: number; stale: number; scaleNeeded: boolean };
  offlineServers:   { id: number; name: string; url: string; failures: number }[];
  degradedServers:  { id: number; name: string; url: string; responseTimeMs: number | null }[];
  overloadedServers:{ id: number; name: string; url: string; responseTimeMs: number | null }[];
  recommendations: string[];
}

// ─── Centralized Admin Command Center ────────────────────────────────────────
function CommandCenterSection({ secret }: { secret: string }) {
  const [droplets,    setDroplets]    = useState<DODroplet[]>([]);
  const [servers,     setServers]     = useState<ManagedServer[]>([]);
  const [bots,        setBots]        = useState<BotStatus[]>([]);
  const [diagnostic,  setDiagnostic]  = useState<DiagnosticReport | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [doError,     setDoError]     = useState<string | null>(null);
  const [toggling,    setToggling]    = useState<string | null>(null);
  const [triggering,  setTriggering]  = useState<string | null>(null);
  const [acting,      setActing]      = useState<number | null>(null);
  const [probing,     setProbing]     = useState<number | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [showDiag,    setShowDiag]    = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const loadAll = useCallback(async () => {
    const [doRes, srvRes, botRes] = await Promise.allSettled([
      fetch(api("/admin/droplets"),               { headers: { "X-Admin-Secret": secret } }).then(r => r.json()),
      fetch(api("/admin/infrastructure/servers"), { headers: { "X-Admin-Secret": secret } }).then(r => r.json()),
      apiFetch("/bots/team-status", secret),
    ]);
    if (doRes.status === "fulfilled") {
      const d = doRes.value as { droplets?: DODroplet[]; error?: string };
      if (String(d.error ?? "").includes("DO_API_TOKEN")) { setDoError("DO_API_TOKEN not configured"); }
      else { setDroplets(d.droplets ?? []); setDoError(null); }
    }
    if (srvRes.status === "fulfilled") {
      setServers(((srvRes.value as { servers?: ManagedServer[] }).servers) ?? []);
    }
    if (botRes.status === "fulfilled") {
      const d = botRes.value as { contentBots?: BotStatus[]; utilityBots?: BotStatus[] };
      setBots([...(d.contentBots ?? []), ...(d.utilityBots ?? [])]);
    }
    setLoading(false);
  }, [secret]);

  useEffect(() => {
    void loadAll();
    timerRef.current = setInterval(() => void loadAll(), 30_000);
    return () => clearInterval(timerRef.current);
  }, [loadAll]);

  async function doAction(id: number, type: "power_on" | "power_off" | "reboot" | "shutdown") {
    setActing(id);
    try {
      await apiFetch(`/admin/droplets/${id}/action`, secret, { method: "POST", body: JSON.stringify({ type }) });
      toast(`Droplet ${type.replace("_", " ")} triggered`);
      setTimeout(() => void loadAll(), 3000);
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }

  async function probeServer(id: number) {
    setProbing(id);
    try {
      await fetch(api(`/admin/infrastructure/servers/${id}/probe`), { headers: { "X-Admin-Secret": secret } });
      void loadAll();
      toast("Probe complete — status updated");
    } catch (e) { toast(String(e), false); }
    setProbing(null);
  }

  async function toggleBot(section: string, cur: boolean) {
    setToggling(section);
    try {
      await apiFetch("/bots/toggle", secret, { method: "PUT", body: JSON.stringify({ section, enabled: !cur }) });
      setBots(prev => prev.map(b => b.section === section ? { ...b, enabled: !cur } : b));
      toast(`${section} ${!cur ? "enabled ✓" : "disabled"}`);
    } catch (e) { toast(String(e), false); }
    setToggling(null);
  }

  async function triggerBotNow(section: string) {
    setTriggering(section);
    try {
      await apiFetch(`/bots/trigger/${section}`, secret, { method: "POST" });
      toast(`${section} triggered ⚡`);
      setTimeout(() => void loadAll(), 2000);
    } catch (e) { toast(String(e), false); }
    setTriggering(null);
  }

  async function allBotsToggle(enable: boolean) {
    for (const b of bots) {
      if (VALID_SECTIONS.includes(b.section)) {
        await apiFetch("/bots/toggle", secret, { method: "PUT", body: JSON.stringify({ section: b.section, enabled: enable }) }).catch(() => {});
      }
    }
    await loadAll();
    toast(enable ? "All bots enabled ✓" : "All bots disabled");
  }

  async function runDiagnostic() {
    setDiagLoading(true);
    try {
      const d = await apiFetch("/admin/infrastructure/diagnostic", secret) as DiagnosticReport;
      setDiagnostic(d);
      setShowDiag(true);
    } catch (e) { toast(String(e), false); }
    setDiagLoading(false);
  }

  const activeDroplets  = droplets.filter(d => d.status === "active").length;
  const onlineServers   = servers.filter(s => s.health_status === "online").length;
  const enabledBots     = bots.filter(b => b.enabled).length;
  const runningBots     = bots.filter(b => b.isRunning).length;

  if (loading) return (
    <div className="flex items-center justify-center h-48">
      <Loader2 className="w-5 h-5 text-white/30 animate-spin" />
    </div>
  );

  return (
    <div className="space-y-6">

      {/* ── Global Status Bar ─────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {([
          { label: "Droplets Online",  value: `${activeDroplets}/${droplets.length}`,  color: "text-emerald-400", icon: Server   },
          { label: "Servers Healthy",  value: `${onlineServers}/${servers.length}`,    color: "text-cyan-400",    icon: Activity },
          { label: "Bots Active",      value: `${enabledBots}/${bots.length}`,          color: "text-violet-400",  icon: Bot      },
          { label: "Running Now",      value: String(runningBots),                      color: "text-amber-400",   icon: Zap      },
        ] as { label: string; value: string; color: string; icon: React.FC<{ className?: string }> }[]).map(s => (
          <div key={s.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <s.icon className={cn("w-4 h-4 mb-1", s.color)} />
            <p className={cn("text-xl font-bold font-mono", s.color)}>{s.value}</p>
            <p className="text-white/30 text-xs mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* ── DO Droplets Table ─────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-white/80 text-sm font-semibold flex items-center gap-2">
            <CloudUpload className="w-4 h-4 text-cyan-400" /> DigitalOcean Droplets
          </h3>
          <div className="flex items-center gap-2">
            <span className="text-white/20 text-xs">Auto-refreshes 30s</span>
            <button onClick={() => void loadAll()} className="p-1 rounded-lg bg-white/5 border border-white/10 text-white/40 hover:text-white transition-colors">
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>
        </div>

        {doError === "DO_API_TOKEN not configured" ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center">
            <Server className="w-8 h-8 text-white/20 mx-auto mb-2" />
            <p className="text-white/50 text-sm font-medium">DigitalOcean not connected</p>
            <p className="text-white/25 text-xs mt-1 mb-3">Add <code className="text-amber-400 font-mono">DO_API_TOKEN</code> in Secrets (Publishing pane) to see live droplet data</p>
            <p className="text-white/20 text-[11px]">Get it from: digitalocean.com → API → Generate New Token</p>
          </div>
        ) : doError ? (
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-3 flex items-center gap-2 text-sm">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span className="text-red-300">{doError}</span>
          </div>
        ) : droplets.length === 0 ? (
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-6 text-center">
            <Server className="w-6 h-6 text-white/20 mx-auto mb-1" />
            <p className="text-white/30 text-sm">No droplets found in your DigitalOcean account</p>
          </div>
        ) : (
          <div className="rounded-xl border border-white/[0.08] overflow-x-auto">
            <table className="w-full text-xs min-w-[540px]">
              <thead>
                <tr className="border-b border-white/[0.06] bg-white/[0.03]">
                  {["Server / IP", "Status", "vCPU", "RAM", "Disk", "Region", "Actions"].map(h => (
                    <th key={h} className={cn("px-3 py-2 text-white/30 font-medium", h === "Actions" ? "text-right" : "text-left")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {droplets.map((d, i) => {
                  const isActive = d.status === "active";
                  const busy     = acting === d.id;
                  const pubIP    = d.networks.v4.find(n => n.type === "public")?.ip_address ?? "—";
                  const ramLabel = d.memory >= 1024 ? `${d.memory / 1024}GB` : `${d.memory}MB`;
                  return (
                    <tr key={d.id} className={cn("border-b border-white/[0.04] transition-colors", i % 2 === 0 ? "bg-white/[0.01]" : "", isActive ? "hover:bg-emerald-500/[0.03]" : "hover:bg-red-500/[0.03]")}>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", isActive ? "bg-emerald-400 animate-pulse" : "bg-red-400")} />
                          <div>
                            <p className="text-white/80 font-medium">{d.name}</p>
                            <p className="text-white/25 font-mono text-[10px]">{pubIP}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cn("px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase", isActive ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-red-500/10 border-red-500/20 text-red-400")}>
                          {isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-white/50 font-mono">{d.vcpus}</td>
                      <td className="px-3 py-2.5 text-white/50 font-mono">{ramLabel}</td>
                      <td className="px-3 py-2.5 text-white/50 font-mono">{d.disk}GB</td>
                      <td className="px-3 py-2.5 text-white/40">{d.region.name}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          {busy ? <Loader2 className="w-3.5 h-3.5 text-white/30 animate-spin" /> : (
                            <>
                              {isActive ? (
                                <>
                                  <button onClick={() => void doAction(d.id, "reboot")}
                                    className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 hover:bg-blue-500/20 transition-colors">
                                    <RotateCw className="w-2.5 h-2.5" /> Restart
                                  </button>
                                  <button onClick={() => void doAction(d.id, "shutdown")}
                                    className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20 transition-colors" title="Shutdown">
                                    <Power className="w-2.5 h-2.5" />
                                  </button>
                                </>
                              ) : (
                                <button onClick={() => void doAction(d.id, "power_on")}
                                  className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition-colors">
                                  <Power className="w-2.5 h-2.5" /> Fix / On
                                </button>
                              )}
                              <a href={`https://cloud.digitalocean.com/droplets/${d.id}`} target="_blank" rel="noreferrer"
                                className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-white/30 hover:text-white transition-colors" title="Open in DO Console">
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Internal Server Registry ──────────────────────────────── */}
      {servers.length > 0 && (
        <section>
          <h3 className="text-white/80 text-sm font-semibold flex items-center gap-2 mb-2">
            <Network className="w-4 h-4 text-violet-400" /> Internal Server Registry
            <span className="text-white/20 text-[10px] font-normal">(centralized config)</span>
          </h3>
          <div className="rounded-xl border border-white/[0.08] overflow-x-auto">
            <table className="w-full text-xs min-w-[480px]">
              <thead>
                <tr className="border-b border-white/[0.06] bg-white/[0.03]">
                  {["Server", "Health", "Role", "Latency", "Failures", "Actions"].map(h => (
                    <th key={h} className={cn("px-3 py-2 text-white/30 font-medium", h === "Actions" ? "text-right" : "text-left")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {servers.map((s, i) => {
                  const isOnline   = s.health_status === "online";
                  const isDegraded = s.health_status === "degraded";
                  const isOffline  = s.health_status === "offline";
                  const isProbing  = probing === s.id;
                  const latColor   = s.response_time_ms == null ? "text-white/30"
                    : s.response_time_ms < 500  ? "text-emerald-400"
                    : s.response_time_ms < 2000 ? "text-yellow-400"
                    : "text-red-400";
                  return (
                    <tr key={s.id} className={cn("border-b border-white/[0.04]", i % 2 === 0 ? "bg-white/[0.01]" : "")}>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className={cn("w-1.5 h-1.5 rounded-full shrink-0",
                            isOnline ? "bg-emerald-400" : isDegraded ? "bg-yellow-400" : isOffline ? "bg-red-400" : "bg-white/20")} />
                          <div>
                            <p className="text-white/80 font-medium">{s.name}</p>
                            <p className="text-white/25 font-mono text-[10px] truncate max-w-[140px]">{s.url || "—"}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cn("px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase",
                          isOnline   ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                          : isDegraded ? "bg-yellow-500/10 border-yellow-500/20 text-yellow-400"
                          : isOffline  ? "bg-red-500/10 border-red-500/20 text-red-400"
                          : "bg-white/5 border-white/10 text-white/30")}>
                          {s.health_status || "unknown"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-white/40 capitalize">{s.role}</td>
                      <td className={cn("px-3 py-2.5 font-mono", latColor)}>
                        {s.response_time_ms != null ? `${s.response_time_ms}ms` : "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-white/40">
                        {s.consecutive_failures > 0 ? <span className="text-red-400">{s.consecutive_failures}×</span> : <span className="text-emerald-400">✓</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => void probeServer(s.id)} disabled={isProbing}
                            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 hover:bg-cyan-500/20 disabled:opacity-40 transition-colors">
                            {isProbing ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Zap className="w-2.5 h-2.5" />}
                            {isProbing ? "…" : "Probe"}
                          </button>
                          {(isOffline || isDegraded) && (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20 text-[10px] font-medium">⚠ Fix</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ── Bot Control — Direct Server Connection ────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-white/80 text-sm font-semibold flex items-center gap-2">
            <Bot className="w-4 h-4 text-violet-400" /> Bot Control
            <span className="text-white/20 text-[10px] font-normal">connected to primary server</span>
          </h3>
          <div className="flex gap-1.5">
            <button onClick={() => void allBotsToggle(true)}
              className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-medium hover:bg-emerald-500/25 border border-emerald-500/20 transition-colors">
              All ON
            </button>
            <button onClick={() => void allBotsToggle(false)}
              className="px-2 py-1 rounded-lg bg-red-500/15 text-red-400 text-xs font-medium hover:bg-red-500/25 border border-red-500/20 transition-colors">
              All OFF
            </button>
          </div>
        </div>

        {bots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-6 text-center">
            <Bot className="w-7 h-7 text-white/20 mx-auto mb-2" />
            <p className="text-white/30 text-sm">No bots configured — use the System tab to add bots</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {bots.map(bot => {
              const meta      = BOT_NAMES[bot.section] ?? { label: bot.section, icon: Bot, color: "text-white/60" };
              const BotIcon   = meta.icon;
              const isTogg    = toggling   === bot.section;
              const isTrigg   = triggering === bot.section;
              return (
                <div key={bot.section} className={cn(
                  "rounded-xl border p-3 transition-all",
                  bot.enabled ? "border-white/10 bg-white/[0.03]" : "border-white/[0.04] bg-white/[0.01] opacity-55",
                )}>
                  <div className="flex items-start justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <BotIcon className={cn("w-3.5 h-3.5", meta.color)} />
                      <span className="text-white/70 text-xs font-medium leading-tight">{meta.label}</span>
                    </div>
                    {bot.isRunning && (
                      <span className="flex items-center gap-0.5 text-[9px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded px-1 py-0.5 shrink-0">
                        <span className="w-1 h-1 rounded-full bg-emerald-400 animate-ping inline-block" /> Live
                      </span>
                    )}
                  </div>
                  <p className="text-white/25 text-[10px] mb-2 leading-tight">
                    {bot.totalAdded} added · {bot.intervalLabel || "—"}
                  </p>
                  <div className="flex gap-1">
                    <button
                      onClick={() => void toggleBot(bot.section, bot.enabled)}
                      disabled={isTogg}
                      className={cn(
                        "flex-1 py-1 rounded-lg text-[10px] font-semibold border transition-all flex items-center justify-center gap-1",
                        bot.enabled
                          ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/25"
                          : "bg-white/5 text-white/30 border-white/10 hover:text-white/60",
                      )}>
                      {isTogg ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : bot.enabled ? <ToggleRight className="w-2.5 h-2.5" /> : <ToggleLeft className="w-2.5 h-2.5" />}
                      {bot.enabled ? "ON" : "OFF"}
                    </button>
                    <button
                      onClick={() => void triggerBotNow(bot.section)}
                      disabled={isTrigg || bot.isRunning}
                      title="Run now"
                      className="px-2 py-1 rounded-lg border bg-amber-500/10 text-amber-400 border-amber-500/20 hover:bg-amber-500/20 disabled:opacity-40 transition-all flex items-center justify-center">
                      {isTrigg ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Zap className="w-2.5 h-2.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Diagnostic Report ─────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-white/80 text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" /> Diagnostic Report
          </h3>
          <button onClick={() => void runDiagnostic()} disabled={diagLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 hover:bg-amber-500/20 disabled:opacity-50 text-xs font-medium transition-colors">
            {diagLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
            {diagLoading ? "Analyzing…" : "Run Diagnostic"}
          </button>
        </div>

        {showDiag && diagnostic ? (
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <p className="text-white/30 text-xs">Generated {new Date(diagnostic.reportGeneratedAt).toLocaleTimeString()}</p>
              {diagnostic.summary.scaleNeeded && (
                <span className="px-2.5 py-0.5 rounded-full bg-red-500/15 border border-red-500/25 text-red-400 text-xs font-bold animate-pulse">
                  ⚡ Scaling Recommended
                </span>
              )}
              {!diagnostic.summary.scaleNeeded && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
                  ✓ Infrastructure Healthy
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {([
                { label: "Total",      value: diagnostic.summary.total,      color: "text-white/60"  },
                { label: "Online",     value: diagnostic.summary.online,     color: "text-emerald-400"},
                { label: "Offline",    value: diagnostic.summary.offline,    color: "text-red-400"   },
                { label: "Degraded",   value: diagnostic.summary.degraded,   color: "text-yellow-400"},
                { label: "Overloaded", value: diagnostic.summary.overloaded, color: "text-orange-400"},
                { label: "Stale",      value: diagnostic.summary.stale,      color: "text-white/40"  },
              ] as { label: string; value: number; color: string }[]).map(p => (
                <div key={p.label} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2 text-center">
                  <p className={cn("text-lg font-bold font-mono", p.color)}>{p.value}</p>
                  <p className="text-white/25 text-[9px] mt-0.5">{p.label}</p>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider">Recommendations</p>
              {diagnostic.recommendations.map((rec, idx) => (
                <p key={idx} className="text-white/60 text-xs bg-white/[0.02] border border-white/[0.05] rounded-lg px-3 py-2 leading-relaxed">
                  {rec}
                </p>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-white/[0.06] bg-white/[0.01] p-5 text-center">
            <Activity className="w-6 h-6 text-white/20 mx-auto mb-2" />
            <p className="text-white/25 text-xs">Click "Run Diagnostic" to analyze server health and get scaling recommendations</p>
          </div>
        )}
      </section>
    </div>
  );
}

// ─── DigitalOcean Droplets Section ───────────────────────────────────────────
function DODropletsSection({ secret }: { secret: string }) {
  const [droplets, setDroplets] = useState<DODroplet[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);
  const [acting,   setActing]   = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const d = await apiFetch("/admin/droplets", secret);
      setDroplets(d.droplets ?? []);
      setError(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg.includes("503") || msg.includes("DO_API_TOKEN")
        ? "DO_API_TOKEN not configured"
        : msg);
    }
    setLoading(false);
  }, [secret]);

  useEffect(() => {
    void load();
    intervalRef.current = setInterval(() => void load(), 30_000);
    return () => clearInterval(intervalRef.current);
  }, [load]);

  async function doAction(id: number, type: "power_on" | "power_off" | "reboot" | "shutdown") {
    setActing(id);
    try {
      await apiFetch(`/admin/droplets/${id}/action`, secret, {
        method: "POST", body: JSON.stringify({ type }),
      });
      toast(`Droplet ${type.replace("_", " ")} triggered`);
      setTimeout(() => void load(), 3000);
    } catch (e) { toast(String(e), false); }
    setActing(null);
  }

  const activeCount  = droplets.filter(d => d.status === "active").length;
  const offCount     = droplets.filter(d => d.status !== "active").length;

  if (loading) return (
    <div className="flex items-center justify-center h-40">
      <Loader2 className="w-5 h-5 text-white/30 animate-spin" />
    </div>
  );

  if (error === "DO_API_TOKEN not configured") return (
    <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center">
      <Server className="w-10 h-10 text-white/20 mx-auto mb-3" />
      <p className="text-white/60 font-medium mb-1">DigitalOcean not connected</p>
      <p className="text-white/30 text-sm mb-4">Add your DigitalOcean API token to see live droplet data</p>
      <div className="bg-black/30 border border-white/10 rounded-xl p-3 text-left max-w-sm mx-auto">
        <p className="text-white/50 text-xs font-mono mb-1">Secret name:</p>
        <p className="text-amber-400 text-xs font-mono">DO_API_TOKEN</p>
        <p className="text-white/30 text-xs mt-2">Get it from: digitalocean.com → API → Generate New Token</p>
      </div>
    </div>
  );

  if (error) return (
    <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-4 text-center">
      <AlertTriangle className="w-5 h-5 text-red-400 mx-auto mb-2" />
      <p className="text-red-400 text-sm">{error}</p>
      <button onClick={() => { setLoading(true); void load(); }}
        className="mt-3 px-4 py-1.5 bg-white/5 border border-white/10 rounded-lg text-white/60 text-xs hover:text-white transition-colors">
        Retry
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: "Total Droplets", value: droplets.length, color: "text-white/70" },
          { label: "Online",         value: activeCount,      color: "text-emerald-400" },
          { label: "Offline",        value: offCount,         color: "text-red-400" },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-center">
            <p className={cn("text-xl font-bold", s.color)}>{s.value}</p>
            <p className="text-white/30 text-xs mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Auto-refresh badge */}
      <div className="flex items-center justify-between">
        <p className="text-white/30 text-xs flex items-center gap-1.5">
          <Wifi className="w-3 h-3" /> Auto-refreshes every 30s
        </p>
        <button onClick={() => { setLoading(true); void load(); }}
          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-white/40 hover:text-white text-xs transition-colors">
          <RefreshCw className="w-3 h-3" /> Refresh
        </button>
      </div>

      {/* Droplet cards */}
      {droplets.length === 0
        ? (
          <div className="rounded-xl border border-white/[0.06] p-8 text-center">
            <Server className="w-8 h-8 text-white/20 mx-auto mb-2" />
            <p className="text-white/30 text-sm">No droplets found in your account</p>
          </div>
        )
        : (
          <div className="space-y-2">
            {droplets.map(d => {
              const publicIP = d.networks.v4.find(n => n.type === "public")?.ip_address ?? "—";
              const isActive = d.status === "active";
              const busy     = acting === d.id;
              return (
                <div key={d.id}
                  className={cn(
                    "rounded-xl border p-4 transition-colors",
                    isActive
                      ? "border-emerald-500/20 bg-emerald-500/[0.04]"
                      : "border-red-500/20 bg-red-500/[0.04]",
                  )}>
                  {/* Header row */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <div className={cn("w-2 h-2 rounded-full shrink-0", isActive ? "bg-emerald-400" : "bg-red-400")} />
                      <div>
                        <p className="text-white font-semibold text-sm">{d.name}</p>
                        <p className="text-white/40 text-xs">{d.size_slug} · {d.region.name}</p>
                      </div>
                    </div>
                    <span className={cn(
                      "px-2 py-0.5 rounded-full text-xs font-medium border",
                      isActive
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : "bg-red-500/10 text-red-400 border-red-500/20",
                    )}>
                      {d.status}
                    </span>
                  </div>

                  {/* Specs grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                    {[
                      { icon: Cpu,        label: "vCPUs",  value: String(d.vcpus) },
                      { icon: MemoryStick,label: "RAM",    value: `${d.memory >= 1024 ? `${d.memory / 1024}GB` : `${d.memory}MB`}` },
                      { icon: HardDrive,  label: "Disk",   value: `${d.disk}GB` },
                      { icon: MapPin,     label: "IP",     value: publicIP },
                    ].map(spec => (
                      <div key={spec.label} className="bg-white/[0.03] border border-white/[0.06] rounded-lg p-2">
                        <div className="flex items-center gap-1 mb-0.5">
                          <spec.icon className="w-3 h-3 text-white/30" />
                          <span className="text-white/30 text-xs">{spec.label}</span>
                        </div>
                        <p className="text-white/80 text-xs font-mono font-medium">{spec.value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Quick Actions */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-white/20 text-xs mr-1">Quick actions:</span>
                    {busy
                      ? <Loader2 className="w-4 h-4 text-white/30 animate-spin" />
                      : (
                        <>
                          {isActive
                            ? <>
                                <button onClick={() => void doAction(d.id, "reboot")}
                                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 text-xs hover:bg-blue-500/20 transition-colors">
                                  <RotateCw className="w-3 h-3" /> Reboot
                                </button>
                                <button onClick={() => void doAction(d.id, "shutdown")}
                                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 text-xs hover:bg-amber-500/20 transition-colors">
                                  <Power className="w-3 h-3" /> Shutdown
                                </button>
                                <button onClick={() => void doAction(d.id, "power_off")}
                                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20 text-xs hover:bg-red-500/20 transition-colors">
                                  <Power className="w-3 h-3" /> Force Off
                                </button>
                              </>
                            : (
                              <button onClick={() => void doAction(d.id, "power_on")}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs hover:bg-emerald-500/20 transition-colors">
                                <Power className="w-3 h-3" /> Power On
                              </button>
                            )}
                          <a href={`https://cloud.digitalocean.com/droplets/${d.id}`} target="_blank" rel="noreferrer"
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 text-white/40 border border-white/10 text-xs hover:text-white transition-colors ml-auto">
                            <ExternalLink className="w-3 h-3" /> DO Console
                          </a>
                        </>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}

// ─── Server & Infrastructure Tab ─────────────────────────────────────────────
type SHSubTab = "command" | "droplets" | "vps" | "marketplace" | "inventory" | "health" | "routing" | "stats";
function ServerHubTab({ secret }: { secret: string }) {
  const [sub,      setSub]      = useState<SHSubTab>("command");
  const [vpsPreset, setVpsPreset] = useState<Partial<typeof BLANK_VPS> | null>(null);

  const SH_TABS: { id: SHSubTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: "command",     label: "Command Center", icon: Zap        },
    { id: "droplets",    label: "DO Droplets",    icon: CloudUpload},
    { id: "vps",         label: "VPS Manager",    icon: Terminal   },
    { id: "marketplace", label: "Marketplace",    icon: Globe      },
    { id: "inventory",   label: "Inventory",      icon: Server     },
    { id: "health",      label: "Health",         icon: Activity   },
    { id: "routing",     label: "Routing",        icon: Network    },
    { id: "stats",       label: "Stats",          icon: TrendingUp },
  ];

  function handleMarketplaceConfigure(preset: Partial<typeof BLANK_VPS>) {
    setVpsPreset(preset);
    setSub("vps");
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-white font-bold text-lg">Server &amp; Infrastructure</h2>
          <p className="text-white/30 text-sm mt-0.5">VPS management · Marketplace · Inventory · Load balancing · Auto-failover</p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/admin/billing"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20 transition-colors">
            <TrendingUp className="w-3.5 h-3.5" /> Billing
          </a>
          <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-xl">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-amber-400 text-xs font-medium">Hub Active</span>
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-1 bg-white/[0.03] border border-white/[0.06] rounded-xl p-1 overflow-x-auto">
        {SH_TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setSub(id)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium transition-all flex-1 justify-center whitespace-nowrap shrink-0",
              sub === id
                ? "bg-amber-500/15 text-amber-400 border border-amber-500/20"
                : "text-white/40 hover:text-white/70",
            )}>
            <Icon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {sub === "command"     && <CommandCenterSection     secret={secret} />}
      {sub === "droplets"    && <DODropletsSection        secret={secret} />}
      {sub === "vps"         && (
        <VpsConfigSection
          secret={secret}
          preset={vpsPreset}
          onPresetConsumed={() => setVpsPreset(null)}
        />
      )}
      {sub === "marketplace" && <VpsMarketplaceSection onConfigure={handleMarketplaceConfigure} />}
      {sub === "inventory"   && <ServerInventorySection secret={secret} />}
      {sub === "health"      && <ServerHealthSection    secret={secret} />}
      {sub === "routing"     && <RoutingConfigSection   secret={secret} />}
      {sub === "stats"       && <ServerStatsSection     secret={secret} />}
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
        <div className="max-w-7xl mx-auto px-4 overflow-x-auto scrollbar-none">
          <div className="flex gap-0.5 min-w-max">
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
                  <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{t.label}</span>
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
            {tab === "overview"  && <OverviewTab secret={secret} onTabSwitch={setTab} />}
            {tab === "content"   && <ContentEngineTab secret={secret} />}
            {tab === "business"  && <BusinessTab secret={secret} onPasswordChanged={() => { sessionStorage.removeItem(SS_KEY); window.location.reload(); }} />}
            {tab === "servers"   && <ServerHubTab secret={secret} />}
            {tab === "config"    && <GlobalConfigTab secret={secret} />}
            {tab === "users"     && <UsersTab secret={secret} />}
            {tab === "system"    && <SystemTab secret={secret} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
