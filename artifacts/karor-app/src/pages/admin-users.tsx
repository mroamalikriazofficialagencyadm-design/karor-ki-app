/**
 * Admin Users — /admin/users
 *
 * Live user database with search, pagination, and subscription status.
 * Secured with ADMIN_SECRET (same as all other admin pages).
 */
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Users, Search, RefreshCw, ChevronLeft, ChevronRight,
  Shield, CheckCircle2, Crown, Loader2, ArrowLeft,
  Phone, Mail, User, Eye, EyeOff, AlertTriangle, X,
  Ban, UserCheck, Star, StarOff, ChevronDown,
} from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

const BASE   = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api    = (p: string) => `${BASE}/api${p}`;
const SS_KEY = "karor_admin_secret";

// ── Types ──────────────────────────────────────────────────────────────────────

interface UserRow {
  id:          string;
  provider:    string;
  identifier:  string | null;
  isVerified:  boolean;
  verifiedAt:  string | null;
  displayName: string | null;
  createdAt:   string;
  updatedAt:   string;
  subscription: {
    status:    string;
    planId:    string;
    expiresAt: string;
  } | null;
}

interface UsersResponse {
  users:    UserRow[];
  total:    number;
  page:     number;
  pages:    number;
  pageSize: number;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function adminFetch(path: string, secret: string, opts: RequestInit = {}) {
  return fetch(api(path), {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Secret": secret,
      ...(opts.headers ?? {}),
    },
  });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric", month: "short", day: "numeric",
  });
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m    = Math.floor(diff / 60000);
  if (m < 60)   return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24)   return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30)   return `${d}d ago`;
  return formatDate(iso);
}

const PROVIDER_ICON: Record<string, React.ReactNode> = {
  phone:    <Phone className="w-3.5 h-3.5" />,
  email:    <Mail  className="w-3.5 h-3.5" />,
  google:   <span className="text-xs font-bold">G</span>,
  facebook: <span className="text-xs font-bold">f</span>,
  apple:    <span className="text-xs">🍎</span>,
  otp:      <Shield className="w-3.5 h-3.5" />,
};

const PLAN_LABELS: Record<string, string> = {
  monthly:   "$10/mo",
  quarterly: "$27/3mo",
  annual:    "$105/yr",
};

const SUB_STATUS_COLOR: Record<string, string> = {
  active:    "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
  cancelled: "bg-red-500/15 text-red-300 border-red-500/25",
  expired:   "bg-white/5 text-white/30 border-white/10",
};

// ── Auth gate ──────────────────────────────────────────────────────────────────

function AuthGate({ onAuth }: { onAuth: (s: string) => void }) {
  const [secret, setSecret]   = useState("");
  const [show, setShow]       = useState(false);
  const [error, setError]     = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!secret.trim()) return;
    setLoading(true); setError("");
    try {
      const res = await fetch(api("/admin/stats"), {
        headers: { "X-Admin-Secret": secret.trim() },
      });
      if (res.ok) { sessionStorage.setItem(SS_KEY, secret.trim()); onAuth(secret.trim()); }
      else         setError("Invalid admin secret.");
    } catch { setError("Could not connect."); }
    finally  { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="w-full max-w-sm">
        <div className="flex justify-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-pink-500/10 border border-pink-500/25 flex items-center justify-center">
            <Users className="w-7 h-7 text-pink-400" />
          </div>
        </div>
        <h1 className="text-xl font-bold text-white text-center mb-1">User Management</h1>
        <p className="text-white/40 text-sm text-center mb-6">Enter admin secret to view user database</p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type={show ? "text" : "password"} value={secret}
              onChange={e => setSecret(e.target.value)}
              placeholder="Admin Secret"
              className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-10 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-pink-500/50"
            />
            <button type="button" onClick={() => setShow(v => !v)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/30">
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button type="submit" disabled={loading || !secret.trim()}
            className="w-full py-3 rounded-xl bg-pink-600 hover:bg-pink-500 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}
            {loading ? "Verifying…" : "Access Users"}
          </button>
        </form>
        <div className="mt-4 text-center">
          <Link href="/admin"><span className="text-white/30 hover:text-white/60 text-xs flex items-center justify-center gap-1"><ArrowLeft className="w-3 h-3" /> Back to Admin Hub</span></Link>
        </div>
      </motion.div>
    </div>
  );
}

// ── User detail drawer ─────────────────────────────────────────────────────────

function UserDetail({
  user, secret, onClose, onRefresh,
}: {
  user: UserRow; secret: string; onClose: () => void; onRefresh: () => void;
}) {
  const isVip    = user.subscription?.status === "active" && user.subscription.expiresAt && new Date(user.subscription.expiresAt) > new Date();
  const initials = (user.displayName ?? user.identifier ?? "??").slice(0, 2).toUpperCase();

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMsg,     setActionMsg]     = useState<{ ok: boolean; text: string } | null>(null);
  const [isBanned,      setIsBanned]      = useState(false);
  const [banChecked,    setBanChecked]    = useState(false);
  const [banReason,     setBanReason]     = useState("Violation of terms of service");
  const [showBanForm,   setShowBanForm]   = useState(false);
  const [vipDays,       setVipDays]       = useState(30);
  const [showVipForm,   setShowVipForm]   = useState(false);

  useEffect(() => {
    // Check ban status
    adminFetch(`/admin/users/${user.id}/status`, secret)
      .then(r => r.json())
      .then((d: { isBanned?: boolean }) => { setIsBanned(d.isBanned ?? false); setBanChecked(true); })
      .catch(() => setBanChecked(true));
  }, [user.id, secret]);

  async function doAction(method: string, path: string, body?: object) {
    setActionLoading(path);
    setActionMsg(null);
    try {
      const res = await adminFetch(path, secret, {
        method,
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json() as { ok?: boolean; error?: string };
      if (res.ok && d.ok) {
        setActionMsg({ ok: true, text: "Done ✓" });
        onRefresh();
        if (path.includes("/ban"))  setIsBanned(method === "POST");
      } else {
        setActionMsg({ ok: false, text: d.error ?? "Failed" });
      }
    } catch {
      setActionMsg({ ok: false, text: "Network error" });
    } finally {
      setActionLoading(null);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      className="rounded-2xl border border-white/10 bg-white/3 p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-white text-sm">User Details</h3>
        <button onClick={onClose} className="text-white/30 hover:text-white/60">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Avatar + name */}
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl flex items-center justify-center text-lg font-bold text-white flex-shrink-0"
          style={{ background: `linear-gradient(135deg,${isBanned ? "#7f1d1d,#991b1b" : "#7c3aed,#4f46e5"})` }}>
          {initials}
        </div>
        <div>
          <p className="font-semibold text-white text-sm">{user.displayName ?? "No display name"}</p>
          <p className="text-white/40 text-[11px]">{user.identifier ?? "No identifier"}</p>
          {banChecked && isBanned && (
            <span className="inline-flex items-center gap-1 text-[9px] text-red-400 bg-red-500/10 border border-red-500/20 rounded px-1.5 py-0.5 mt-1">
              <Ban className="w-2.5 h-2.5" /> BANNED
            </span>
          )}
        </div>
      </div>

      {/* Fields */}
      <div className="space-y-2.5 text-xs">
        {[
          { label: "User ID",     value: user.id.slice(0, 24) + "…" },
          { label: "Provider",    value: user.provider },
          { label: "Verified",    value: user.isVerified ? `✅ Yes (${user.verifiedAt ? formatDate(user.verifiedAt) : "—"})` : "❌ No" },
          { label: "Joined",      value: formatDate(user.createdAt) },
          { label: "Last Update", value: timeAgo(user.updatedAt) },
        ].map(f => (
          <div key={f.label} className="flex justify-between">
            <span className="text-white/30">{f.label}</span>
            <span className="text-white/70 font-mono text-[11px]">{f.value}</span>
          </div>
        ))}
      </div>

      {/* Subscription */}
      <div className="rounded-xl border border-white/8 bg-white/3 p-3">
        <div className="flex items-center gap-2 mb-2">
          <Crown className="w-3.5 h-3.5 text-yellow-400" />
          <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Subscription</span>
        </div>
        {user.subscription ? (
          <div className="space-y-1.5 text-[11px]">
            <div className="flex justify-between"><span className="text-white/30">Plan</span><span className="text-white/70">{PLAN_LABELS[user.subscription.planId] ?? user.subscription.planId}</span></div>
            <div className="flex justify-between"><span className="text-white/30">Status</span>
              <span className={cn("px-1.5 py-0.5 rounded border text-[10px]", SUB_STATUS_COLOR[user.subscription.status] ?? "text-white/40")}>
                {user.subscription.status}
              </span>
            </div>
            <div className="flex justify-between"><span className="text-white/30">Expires</span><span className="text-white/70">{formatDate(user.subscription.expiresAt)}</span></div>
            <div className="flex justify-between"><span className="text-white/30">VIP Active</span><span className={isVip ? "text-emerald-400" : "text-white/30"}>{isVip ? "Yes ✅" : "No"}</span></div>
          </div>
        ) : (
          <p className="text-white/25 text-[11px]">No subscription — Free user</p>
        )}
      </div>

      {/* ── Admin Actions ── */}
      <div className="space-y-2">
        <p className="text-[10px] font-bold text-white/25 uppercase tracking-widest">Admin Actions</p>

        {/* VIP Grant */}
        <button
          onClick={() => setShowVipForm(v => !v)}
          className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-yellow-500/10 border border-yellow-500/20 hover:bg-yellow-500/15 transition-colors"
        >
          <span className="flex items-center gap-2 text-yellow-300 text-xs font-medium">
            <Star className="w-3.5 h-3.5" />
            {isVip ? "Extend / Modify VIP" : "Grant VIP Access"}
          </span>
          <ChevronDown className={cn("w-3.5 h-3.5 text-yellow-400/60 transition-transform", showVipForm && "rotate-180")} />
        </button>

        <AnimatePresence>
          {showVipForm && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="bg-yellow-500/5 border border-yellow-500/15 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-white/40 whitespace-nowrap">Days:</span>
                  {[30, 90, 365].map(d => (
                    <button key={d} onClick={() => setVipDays(d)}
                      className={cn("px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-all",
                        vipDays === d ? "bg-yellow-500/25 border-yellow-500/40 text-yellow-300" : "bg-white/5 border-white/10 text-white/40")}>
                      {d}d
                    </button>
                  ))}
                </div>
                <button
                  disabled={actionLoading === `/admin/users/${user.id}/vip`}
                  onClick={() => { void doAction("POST", `/admin/users/${user.id}/vip`, { planId: vipDays >= 365 ? "annual" : vipDays >= 90 ? "quarterly" : "monthly", days: vipDays }); setShowVipForm(false); }}
                  className="w-full py-2 rounded-lg bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-300 text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-40 transition-all"
                >
                  {actionLoading === `/admin/users/${user.id}/vip` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crown className="w-3.5 h-3.5" />}
                  Grant {vipDays} Days VIP
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Revoke VIP */}
        {isVip && (
          <button
            disabled={actionLoading === `/admin/users/${user.id}/vip-revoke`}
            onClick={() => { void doAction("DELETE", `/admin/users/${user.id}/vip`); }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-red-500/10 hover:border-red-500/20 text-white/40 hover:text-red-300 text-xs font-medium transition-all disabled:opacity-40"
          >
            {actionLoading === `/admin/users/${user.id}/vip-revoke` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <StarOff className="w-3.5 h-3.5" />}
            Revoke VIP
          </button>
        )}

        {/* Ban / Unban */}
        {banChecked && !isBanned && (
          <>
            <button
              onClick={() => setShowBanForm(v => !v)}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-red-500/8 border border-red-500/15 hover:bg-red-500/15 transition-colors"
            >
              <span className="flex items-center gap-2 text-red-400 text-xs font-medium">
                <Ban className="w-3.5 h-3.5" /> Ban User
              </span>
              <ChevronDown className={cn("w-3.5 h-3.5 text-red-400/60 transition-transform", showBanForm && "rotate-180")} />
            </button>
            <AnimatePresence>
              {showBanForm && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="bg-red-500/5 border border-red-500/15 rounded-xl p-3 space-y-2">
                    <input
                      value={banReason} onChange={e => setBanReason(e.target.value)}
                      placeholder="Reason for ban…"
                      className="w-full text-xs bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white/70 placeholder:text-white/25 focus:outline-none focus:border-red-500/30"
                    />
                    <button
                      disabled={actionLoading === `/admin/users/${user.id}/ban`}
                      onClick={() => { void doAction("POST", `/admin/users/${user.id}/ban`, { reason: banReason, isPermanent: false }); setShowBanForm(false); }}
                      className="w-full py-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-40 transition-all"
                    >
                      {actionLoading === `/admin/users/${user.id}/ban` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                      Confirm Ban
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}

        {banChecked && isBanned && (
          <button
            disabled={actionLoading === `/admin/users/${user.id}/unban`}
            onClick={() => void doAction("DELETE", `/admin/users/${user.id}/ban`)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/15 text-emerald-400 text-xs font-medium transition-all disabled:opacity-40"
          >
            {actionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
            Unban User
          </button>
        )}

        {/* Action result */}
        <AnimatePresence>
          {actionMsg && (
            <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className={cn("text-[11px] text-center font-medium", actionMsg.ok ? "text-emerald-400" : "text-red-400")}>
              {actionMsg.text}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

function UsersDashboard({ secret }: { secret: string }) {
  const [data, setData]           = useState<UsersResponse | null>(null);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState("");
  const [search, setSearch]       = useState("");
  const [debouncedQ, setDebQ]     = useState("");
  const [page, setPage]           = useState(1);
  const [selected, setSelected]   = useState<UserRow | null>(null);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => { setDebQ(search); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [search]);

  const loadUsers = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (debouncedQ) params.set("q", debouncedQ);
      const res = await adminFetch(`/admin/users?${params}`, secret);
      if (!res.ok) { setError("Failed to load users"); return; }
      setData(await res.json());
    } catch { setError("Network error"); }
    finally  { setLoading(false); }
  }, [secret, page, debouncedQ]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-40 border-b border-white/8 bg-background/95 backdrop-blur-xl">
        <div className="container mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/admin">
            <button className="flex items-center gap-1.5 text-white/40 hover:text-white/70 transition-colors">
              <ArrowLeft className="w-4 h-4" />
            </button>
          </Link>
          <Users className="w-5 h-5 text-pink-400" />
          <span className="font-bold text-white">User Management</span>
          {data && (
            <span className="ml-1 text-white/30 text-sm">({data.total.toLocaleString()} total)</span>
          )}
          <button onClick={loadUsers} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 text-xs transition-all">
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      <div className="container mx-auto px-4 py-5 max-w-4xl">

        {/* Search */}
        <div className="relative mb-5">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input
            type="text" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, email, phone, or provider…"
            className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-pink-500/40"
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-4 flex items-center gap-3 mb-4">
            <AlertTriangle className="w-4 h-4 text-red-400" /><p className="text-sm text-red-300">{error}</p>
          </div>
        )}

        {/* Layout: table + detail */}
        <div className={cn("flex gap-4", selected && "flex-col lg:flex-row")}>

          {/* User list */}
          <div className={cn("flex-1 min-w-0", selected && "lg:max-w-[55%]")}>
            {loading && !data ? (
              <div className="space-y-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="rounded-xl bg-white/3 border border-white/5 h-14 animate-pulse" />
                ))}
              </div>
            ) : data?.users.length === 0 ? (
              <div className="text-center py-16 text-white/30">
                <User className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm">No users found</p>
                {search && <p className="text-xs mt-1">Try a different search term</p>}
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  {data?.users.map(user => {
                    const isVip    = user.subscription?.status === "active" && user.subscription.expiresAt && new Date(user.subscription.expiresAt) > new Date();
                    const initials = (user.displayName ?? user.identifier ?? "??").slice(0, 2).toUpperCase();
                    const isSelected = selected?.id === user.id;

                    return (
                      <motion.button
                        key={user.id}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => setSelected(isSelected ? null : user)}
                        className={cn(
                          "w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-all",
                          isSelected
                            ? "bg-pink-500/10 border-pink-500/25"
                            : "bg-white/3 border-white/6 hover:bg-white/5 hover:border-white/10"
                        )}
                      >
                        {/* Avatar */}
                        <div className="w-9 h-9 rounded-xl flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
                          style={{ background: `linear-gradient(135deg,#7c3aed,#4f46e5)` }}>
                          {initials}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-white/85 truncate">
                              {user.displayName ?? user.identifier ?? "Anonymous"}
                            </p>
                            {user.isVerified && <CheckCircle2 className="w-3 h-3 text-blue-400 flex-shrink-0" />}
                            {isVip            && <Crown        className="w-3 h-3 text-yellow-400 flex-shrink-0" />}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-[10px] text-white/30 flex items-center gap-1">
                              {PROVIDER_ICON[user.provider] ?? <User className="w-3 h-3" />}
                              {user.provider}
                            </span>
                            <span className="text-[10px] text-white/20">•</span>
                            <span className="text-[10px] text-white/25">{timeAgo(user.createdAt)}</span>
                          </div>
                        </div>

                        {/* Status badge */}
                        <div className="flex-shrink-0 flex flex-col items-end gap-1">
                          {user.subscription ? (
                            <span className={cn("text-[9px] px-1.5 py-0.5 rounded border font-medium", SUB_STATUS_COLOR[user.subscription.status] ?? "text-white/30 border-white/10")}>
                              {user.subscription.status}
                            </span>
                          ) : (
                            <span className="text-[9px] px-1.5 py-0.5 rounded border border-white/8 text-white/25">free</span>
                          )}
                        </div>
                      </motion.button>
                    );
                  })}
                </div>

                {/* Pagination */}
                {data && data.pages > 1 && (
                  <div className="flex items-center justify-center gap-3 mt-6">
                    <button
                      onClick={() => setPage(p => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 disabled:opacity-30 text-sm transition-all"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <span className="text-white/30 text-sm">
                      Page {data.page} of {data.pages}
                    </span>
                    <button
                      onClick={() => setPage(p => Math.min(data.pages, p + 1))}
                      disabled={page === data.pages}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 disabled:opacity-30 text-sm transition-all"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Detail panel */}
          {selected && (
            <div className="lg:w-72 flex-shrink-0">
              <UserDetail
                user={selected}
                secret={secret}
                onClose={() => setSelected(null)}
                onRefresh={loadUsers}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function AdminUsersPage() {
  const [secret, setSecret] = useState<string>(() =>
    sessionStorage.getItem(SS_KEY) ?? ""
  );

  if (!secret) return <AuthGate onAuth={setSecret} />;
  return <UsersDashboard secret={secret} />;
}
