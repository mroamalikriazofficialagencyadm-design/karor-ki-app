/**
 * Profile page — /profile
 *
 * Shows the authenticated user's details with the Verified badge.
 * Includes a subscription management panel: plan info, renewal date,
 * auto-renewal toggle, and renewal notifications.
 */
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  LogOut, Mail, Phone, Shield, ShieldCheck, ChevronLeft, User,
  Crown, RefreshCcw, RefreshCw, Bell, BellOff, Loader2, CheckCircle2,
  AlertTriangle, Calendar, XCircle, ChevronRight, Lock, Trash2,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

/* ── Types ───────────────────────────────────────────────────────────────────*/
interface SubInfo {
  planId:              string;
  status:              "active" | "cancelled" | "expired";
  autoRenewalEnabled:  boolean;
  cancelAtPeriodEnd:   boolean;
  startedAt:           string;
  expiresAt:           string;
  stripeSubscriptionId?: string;
  unreadNotifications: number;
}

interface RenewalNotif {
  id:          number;
  message:     string;
  renewalDate: string;
  read:        boolean;
  createdAt:   string;
}

/* ── Provider label helpers ──────────────────────────────────────────────────*/
const PROVIDER_META: Record<string, { label: string; color: string; bg: string }> = {
  email:    { label: "Email OTP",   color: "#a78bfa", bg: "rgba(124,58,237,0.12)"  },
  phone:    { label: "Phone OTP",   color: "#34d399", bg: "rgba(52,211,153,0.12)"  },
  google:   { label: "Google",      color: "#4285F4", bg: "rgba(66,133,244,0.12)"  },
  facebook: { label: "Facebook",    color: "#1877F2", bg: "rgba(24,119,242,0.12)"  },
  apple:    { label: "Apple ID",    color: "#f5f5f7", bg: "rgba(255,255,255,0.06)" },
};

const PLAN_LABELS: Record<string, string> = {
  monthly:   "Monthly (Auto-Renews)",
  quarterly: "Quarterly (Auto-Renews)",
  annual:    "Annual (Auto-Renews)",
};

/* ── InfoRow ─────────────────────────────────────────────────────────────────*/
function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
      <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
        style={{ background: "rgba(168,85,247,0.15)" }}>
        <span className="text-purple-400">{icon}</span>
      </div>
      <div className="min-w-0">
        <p className="text-white/40 text-[10px] font-medium uppercase tracking-widest">{label}</p>
        <p className="text-white text-sm font-medium truncate mt-0.5">{value}</p>
      </div>
    </div>
  );
}

/* ── SubscriptionPanel ───────────────────────────────────────────────────────*/
function SubscriptionPanel({ userId }: { userId: string }) {
  const [sub,       setSub]       = useState<SubInfo | null>(null);
  const [notifs,    setNotifs]    = useState<RenewalNotif[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [busy,      setBusy]      = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);

  const fetchSub = async () => {
    try {
      const r    = await fetch(api(`/stripe/my-subscription?userId=${encodeURIComponent(userId)}`));
      const data = await r.json() as { subscription: SubInfo | null };
      setSub(data.subscription);
    } catch { /* ignore */ }
    setLoading(false);
  };

  const fetchNotifs = async () => {
    try {
      const r    = await fetch(api(`/stripe/notifications?userId=${encodeURIComponent(userId)}`));
      const data = await r.json() as { notifications: RenewalNotif[] };
      setNotifs(data.notifications ?? []);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    fetchSub();
    fetchNotifs();
  }, [userId]);

  const markNotifsRead = async () => {
    await fetch(api("/stripe/notifications/read"), {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ userId }),
    }).catch(() => {});
    setNotifs(prev => prev.map(n => ({ ...n, read: true })));
    setSub(prev => prev ? { ...prev, unreadNotifications: 0 } : prev);
  };

  const toggleAutoRenewal = async () => {
    if (!sub) return;
    setBusy(true); setActionMsg(""); setActionErr("");
    const endpoint = sub.cancelAtPeriodEnd ? "resume-auto-renewal" : "cancel-auto-renewal";
    try {
      const r    = await fetch(api(`/stripe/${endpoint}`), {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ userId }),
      });
      const data = await r.json() as { success?: boolean; message?: string; error?: string };
      if (!r.ok || !data.success) { setActionErr(data.error ?? "Something went wrong"); }
      else {
        setActionMsg(data.message ?? "Done");
        await fetchSub(); // refresh
      }
    } catch { setActionErr("Network error — please try again."); }
    setBusy(false);
  };

  if (loading) return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-5 flex items-center justify-center gap-2 text-white/30 text-sm">
      <Loader2 className="w-4 h-4 animate-spin" /> Loading subscription…
    </div>
  );

  if (!sub) return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-8 h-8 rounded-xl bg-yellow-500/10 flex items-center justify-center">
          <Crown className="w-4 h-4 text-yellow-400" />
        </div>
        <div>
          <p className="text-white font-semibold text-sm">No Active Subscription</p>
          <p className="text-white/40 text-xs">You are on the free tier</p>
        </div>
      </div>
      <Link href="/vip">
        <button className="w-full py-2.5 rounded-xl text-sm font-bold text-black"
          style={{ background: "linear-gradient(135deg, #f59e0b, #eab308)" }}>
          Upgrade to VIP →
        </button>
      </Link>
    </div>
  );

  const isActive      = sub.status === "active";
  const renewalDate   = new Date(sub.expiresAt);
  const daysLeft      = Math.ceil((renewalDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  const planLabel     = PLAN_LABELS[sub.planId] ?? `VIP ${sub.planId}`;

  return (
    <div className="space-y-3">

      {/* Notification bell */}
      {notifs.length > 0 && (
        <button
          onClick={() => { setShowNotifs(p => !p); if (!showNotifs) markNotifsRead(); }}
          className="w-full rounded-2xl bg-amber-500/8 border border-amber-500/20 px-4 py-3 flex items-center gap-3 text-left">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 flex items-center justify-center flex-shrink-0 relative">
            <Bell className="w-4 h-4 text-amber-400" />
            {sub.unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                {sub.unreadNotifications}
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-amber-300 font-semibold text-sm">Renewal Reminder</p>
            <p className="text-amber-400/60 text-xs truncate">{notifs[notifs.length - 1]?.message ?? ""}</p>
          </div>
          <span className="text-amber-400/50 text-xs">{showNotifs ? "▲" : "▼"}</span>
        </button>
      )}

      <AnimatePresence>
        {showNotifs && notifs.length > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="rounded-2xl bg-amber-500/5 border border-amber-500/15 p-4 space-y-3">
              {notifs.slice().reverse().map(n => (
                <div key={n.id} className={`text-xs leading-relaxed ${n.read ? "text-white/35" : "text-amber-300"}`}>
                  <p>{n.message}</p>
                  <p className="text-white/25 mt-1">{new Date(n.createdAt).toLocaleDateString()}</p>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main subscription card */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] overflow-hidden">

        {/* Header */}
        <div className="px-4 py-4 flex items-center gap-3"
          style={{ background: isActive ? "rgba(234,179,8,0.06)" : "rgba(239,68,68,0.06)" }}>
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: isActive ? "rgba(234,179,8,0.12)" : "rgba(239,68,68,0.12)" }}>
            <Crown className={`w-5 h-5 ${isActive ? "text-yellow-400" : "text-red-400"}`} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm">{planLabel}</p>
            <p className={`text-xs font-medium ${isActive ? "text-yellow-400/70" : "text-red-400/70"}`}>
              {isActive ? "Active VIP Member" : "Subscription ended"}
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide ${
            isActive ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"
          }`}>
            {sub.status}
          </span>
        </div>

        <div className="px-4 py-4 space-y-3">

          {/* Renewal date */}
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/[0.03]">
            <Calendar className="w-4 h-4 text-white/40 flex-shrink-0" />
            <div>
              <p className="text-white/40 text-[10px] uppercase tracking-widest">
                {sub.cancelAtPeriodEnd ? "Access ends" : "Next renewal"}
              </p>
              <p className="text-white text-sm font-semibold mt-0.5">
                {renewalDate.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
                {" "}
                <span className={`text-xs font-normal ${daysLeft <= 3 ? "text-amber-400" : "text-white/40"}`}>
                  ({daysLeft > 0 ? `${daysLeft} days left` : "expired"})
                </span>
              </p>
            </div>
          </div>

          {/* Auto-renewal status */}
          <div className={`flex items-center gap-2.5 p-3 rounded-xl ${
            sub.autoRenewalEnabled && !sub.cancelAtPeriodEnd
              ? "bg-emerald-500/8 border border-emerald-500/20"
              : "bg-red-500/8 border border-red-500/20"
          }`}>
            {sub.autoRenewalEnabled && !sub.cancelAtPeriodEnd
              ? <RefreshCw className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              : <RefreshCcw className="w-4 h-4 text-red-400 flex-shrink-0" />
            }
            <div className="flex-1">
              <p className={`text-xs font-semibold ${sub.autoRenewalEnabled && !sub.cancelAtPeriodEnd ? "text-emerald-400" : "text-red-400"}`}>
                {sub.autoRenewalEnabled && !sub.cancelAtPeriodEnd
                  ? "Auto-renewal ON — Your card is charged automatically"
                  : "Auto-renewal OFF — Access ends on renewal date"}
              </p>
              {sub.cancelAtPeriodEnd && (
                <p className="text-white/40 text-[10px] mt-0.5">
                  VIP access continues until {renewalDate.toLocaleDateString()}
                </p>
              )}
            </div>
          </div>

          {/* Action message / error */}
          <AnimatePresence>
            {actionMsg && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <p className="text-emerald-300 text-xs leading-relaxed">{actionMsg}</p>
              </motion.div>
            )}
            {actionErr && (
              <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="flex items-start gap-2 p-3 rounded-xl bg-red-500/8 border border-red-500/20">
                <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <p className="text-red-300 text-xs leading-relaxed">{actionErr}</p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Toggle auto-renewal button — only show if there's a Stripe subscription */}
          {sub.stripeSubscriptionId && isActive && (
            <button
              onClick={toggleAutoRenewal}
              disabled={busy}
              className={`w-full py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                sub.cancelAtPeriodEnd
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 hover:bg-emerald-500/20"
                  : "bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/15"
              } ${busy ? "opacity-50 cursor-not-allowed" : ""}`}>
              {busy
                ? <><Loader2 className="w-4 h-4 animate-spin" /> Working…</>
                : sub.cancelAtPeriodEnd
                ? <><RefreshCw className="w-4 h-4" /> Resume Auto-Renewal</>
                : <><XCircle className="w-4 h-4" /> Cancel Auto-Renewal</>
              }
            </button>
          )}

          {/* Cancel disclosure */}
          {!sub.cancelAtPeriodEnd && sub.stripeSubscriptionId && isActive && (
            <p className="text-white/20 text-[9px] text-center leading-snug px-2">
              Cancelling auto-renewal keeps your VIP access until {renewalDate.toLocaleDateString()}, then reverts to free.
              No refunds for unused days.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── DeleteAccountModal ──────────────────────────────────────────────────────*/
function DeleteAccountModal({
  userId,
  onClose,
  onDeleted,
}: {
  userId: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  const api  = (p: string) => `${BASE}/api${p}`;
  const [confirm, setConfirm] = useState("");
  const [busy,    setBusy]    = useState(false);
  const [error,   setError]   = useState("");

  const handleDelete = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(api("/auth/account"), {
        method:  "DELETE",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ userId }),
      });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "Deletion failed. Please try again.");
        return;
      }
      localStorage.removeItem("malik_user_id");
      localStorage.removeItem("malik_display_name");
      onDeleted();
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)" }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
        className="w-full max-w-sm rounded-2xl border border-red-500/30 p-6 space-y-5"
        style={{ background: "linear-gradient(160deg, #0f0808, #0a0505)" }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex flex-col items-center text-center gap-3">
          <div className="w-14 h-14 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center">
            <Trash2 className="w-7 h-7 text-red-400" />
          </div>
          <div>
            <h2 className="text-white font-black text-lg">Delete Account?</h2>
            <p className="text-white/45 text-sm mt-1 leading-relaxed">
              This permanently removes your profile, subscription, wallet, and all activity.
              <strong className="text-red-400"> This cannot be undone.</strong>
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-white/40 text-xs font-medium block">
            Type <span className="font-mono text-red-400 font-bold">DELETE</span> to confirm
          </label>
          <input
            type="text"
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            placeholder="DELETE"
            className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/20 focus:outline-none focus:border-red-500/50"
          />
        </div>

        {error && (
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <p className="text-red-400 text-xs">{error}</p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 rounded-xl bg-white/6 border border-white/10 text-white/60 text-sm font-semibold hover:bg-white/10 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleDelete}
            disabled={confirm !== "DELETE" || busy}
            className="flex-1 py-3 rounded-xl bg-red-500 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40 hover:bg-red-600 transition-colors"
          >
            {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Deleting…</> : "Delete Forever"}
          </button>
        </div>

        <p className="text-white/20 text-[9px] text-center leading-relaxed">
          Per Google Play policy, all account data is permanently removed within 30 days.
          Active subscriptions must be cancelled separately via Profile → Subscription → Cancel.
        </p>
      </motion.div>
    </motion.div>
  );
}

/* ── ProfilePage ─────────────────────────────────────────────────────────────*/
export default function ProfilePage() {
  const { user, displayName, isVerified, isGuest, signOut } = useAuth();
  const [, navigate] = useLocation();
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  const handleAccountDeleted = async () => {
    await signOut();
    navigate("/");
  };

  const name        = displayName || user?.email?.split("@")[0] || "Guest";
  const initials    = name.slice(0, 2).toUpperCase();
  const email       = user?.email ?? null;
  const phone       = (user?.phone ?? user?.user_metadata?.["phone"] as string | undefined) ?? null;
  const rawProvider = (user?.app_metadata?.["provider"] as string | undefined)
                   ?? (user?.user_metadata?.["provider"] as string | undefined)
                   ?? "email";
  const providerMeta = PROVIDER_META[rawProvider] ?? PROVIDER_META["email"]!;
  const userId       = user?.id ?? null;

  return (
    <div className="min-h-screen flex flex-col"
      style={{ background: "linear-gradient(160deg, #07070f 0%, #0d0b1e 50%, #07070f 100%)" }}>

      {/* Top bar */}
      <div className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3 border-b border-white/8"
        style={{ background: "rgba(7,7,15,0.85)", backdropFilter: "blur(20px)" }}>
        <Link href="/">
          <button className="p-2 rounded-xl text-white/40 hover:text-white hover:bg-white/5 transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </button>
        </Link>
        <h1 className="text-white font-bold text-base">My Profile</h1>
      </div>

      <div className="flex-1 max-w-sm mx-auto w-full px-4 py-8 space-y-5">

        {/* ── Avatar card ── */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-3 pb-6 border-b border-white/8">
          <div className="relative">
            <div className="w-24 h-24 rounded-full flex items-center justify-center text-3xl font-black text-white"
              style={{ background: "linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)", boxShadow: "0 0 32px rgba(124,58,237,0.4)" }}>
              {initials}
            </div>
            {isVerified && (
              <div className="absolute inset-0 rounded-full pointer-events-none"
                style={{ boxShadow: "0 0 0 3px #1D9BF0, 0 0 20px rgba(29,155,240,0.35)" }} />
            )}
          </div>

          <div className="text-center">
            <div className="flex items-center justify-center gap-2">
              <h2 className="text-white font-black text-xl">{name}</h2>
              {isVerified && <VerifiedBadge size="lg" />}
            </div>
            {isVerified ? (
              <p className="text-blue-400 text-xs mt-1 flex items-center justify-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> Verified Account
              </p>
            ) : (
              <p className="text-white/30 text-xs mt-1 flex items-center justify-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                {isGuest ? "Guest — sign in to get verified" : "Verification pending"}
              </p>
            )}
          </div>

          {!isGuest && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold"
              style={{ background: providerMeta.bg, color: providerMeta.color }}>
              Signed in via {providerMeta.label}
            </div>
          )}
        </motion.div>

        {/* ── Subscription Management ── */}
        {!isGuest && userId && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.03 }} className="space-y-2">
            <p className="text-white/25 text-[10px] font-medium uppercase tracking-widest px-1">
              Subscription & Billing
            </p>
            <SubscriptionPanel userId={userId} />
          </motion.div>
        )}

        {/* ── Verification status card ── */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.07 }}
          className="rounded-2xl p-4 flex items-start gap-3"
          style={isVerified
            ? { background: "rgba(29,155,240,0.08)", border: "1px solid rgba(29,155,240,0.2)" }
            : { background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}>
          <div className="mt-0.5 flex-shrink-0">
            {isVerified
              ? <ShieldCheck className="w-5 h-5 text-blue-400" />
              : <Shield className="w-5 h-5 text-white/25" />}
          </div>
          <div>
            <p className={`font-semibold text-sm ${isVerified ? "text-blue-300" : "text-white/40"}`}>
              {isVerified ? "Identity Verified" : "Not Verified"}
            </p>
            <p className={`text-xs mt-0.5 leading-relaxed ${isVerified ? "text-blue-400/70" : "text-white/25"}`}>
              {isVerified
                ? "Your account has been verified via OTP. A blue checkmark is shown next to your name across the platform."
                : "Complete an email or phone OTP to get a blue verified badge next to your name."}
            </p>
            {!isVerified && !isGuest && (
              <Link href="/login">
                <button className="mt-2 text-xs text-purple-400 hover:text-purple-300 transition-colors">Verify now →</button>
              </Link>
            )}
            {isGuest && (
              <Link href="/login">
                <button className="mt-2 text-xs text-purple-400 hover:text-purple-300 transition-colors">Sign in to get verified →</button>
              </Link>
            )}
          </div>
        </motion.div>

        {/* ── Account info ── */}
        {!isGuest && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }} className="space-y-2">
            <p className="text-white/25 text-[10px] font-medium uppercase tracking-widest px-1">Account Info</p>
            {email && <InfoRow icon={<Mail className="w-4 h-4" />} label="Email" value={email} />}
            {phone && <InfoRow icon={<Phone className="w-4 h-4" />} label="Phone" value={phone} />}
            {!email && !phone && (
              <InfoRow icon={<User className="w-4 h-4" />} label="Account"
                value={user?.id ? user.id.slice(0, 20) + "…" : "—"} />
            )}
          </motion.div>
        )}

        {/* ── Security & Privacy ── */}
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}>
          <Link href="/security">
            <button className="w-full flex items-center gap-3 px-4 py-3.5 rounded-2xl border border-purple-500/20 bg-purple-500/6 hover:bg-purple-500/10 transition-colors">
              <div className="w-8 h-8 rounded-xl bg-purple-500/20 flex items-center justify-center flex-shrink-0">
                <Shield className="w-4 h-4 text-purple-400" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-semibold text-white/85">Security & Privacy</p>
                <p className="text-[10px] text-white/35 mt-0.5">App lock, PIN, biometric, privacy shield</p>
              </div>
              <ChevronRight className="w-4 h-4 text-white/20 flex-shrink-0" />
            </button>
          </Link>
        </motion.div>

        {/* ── Sign out / Sign in ── */}
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}>
          {isGuest ? (
            <Link href="/login">
              <button className="w-full py-3.5 rounded-2xl font-bold text-white text-sm flex items-center justify-center gap-2"
                style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)", boxShadow: "0 0 20px rgba(124,58,237,0.3)" }}>
                Sign In & Get Verified
              </button>
            </Link>
          ) : (
            <button onClick={handleSignOut}
              className="w-full py-3 rounded-2xl font-semibold text-sm text-red-400 border border-red-500/20 hover:bg-red-500/8 flex items-center justify-center gap-2 transition-colors">
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          )}
        </motion.div>

        {/* ── Delete Account (Google Play policy — must be in-app) ── */}
        {!isGuest && userId && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.18 }}>
            <button
              onClick={() => setShowDeleteModal(true)}
              className="w-full flex items-center justify-center gap-2 py-2.5 text-xs text-white/20 hover:text-red-400/60 transition-colors rounded-xl hover:bg-red-500/5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Account & All Data
            </button>
          </motion.div>
        )}

        {/* Legal link */}
        <div className="text-center pb-2">
          <Link href="/legal" className="text-white/15 text-[9px] hover:text-white/30 transition-colors underline">
            Privacy Policy & Terms
          </Link>
        </div>
      </div>

      {/* ── Delete Account Modal ── */}
      <AnimatePresence>
        {showDeleteModal && userId && (
          <DeleteAccountModal
            userId={userId}
            onClose={() => setShowDeleteModal(false)}
            onDeleted={handleAccountDeleted}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
