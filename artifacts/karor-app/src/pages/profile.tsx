/**
 * Profile page — /profile
 *
 * Shows the authenticated user's details with the Verified badge
 * (Facebook/WhatsApp Business style). The badge is conditional:
 * only renders when isVerified === true.
 */
import { motion } from "framer-motion";
import { LogOut, Mail, Phone, Shield, ShieldCheck, ChevronLeft, User } from "lucide-react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";

/* ── Provider label helpers ──────────────────────────────────────────────────*/
const PROVIDER_META: Record<string, { label: string; color: string; bg: string }> = {
  email:    { label: "Email OTP",   color: "#a78bfa", bg: "rgba(124,58,237,0.12)"  },
  phone:    { label: "Phone OTP",   color: "#34d399", bg: "rgba(52,211,153,0.12)"  },
  google:   { label: "Google",      color: "#4285F4", bg: "rgba(66,133,244,0.12)"  },
  facebook: { label: "Facebook",    color: "#1877F2", bg: "rgba(24,119,242,0.12)"  },
  apple:    { label: "Apple ID",    color: "#f5f5f7", bg: "rgba(255,255,255,0.06)" },
};

/* ── Stat card ───────────────────────────────────────────────────────────────*/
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

export default function ProfilePage() {
  const { user, displayName, isVerified, isGuest, signOut } = useAuth();
  const [, navigate] = useLocation();

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  /* Derive display info */
  const name       = displayName || user?.email?.split("@")[0] || "Guest";
  const initials   = name.slice(0, 2).toUpperCase();
  const email      = user?.email ?? null;
  const phone      = (user?.phone ?? user?.user_metadata?.["phone"] as string | undefined) ?? null;
  const rawProvider = (user?.app_metadata?.["provider"] as string | undefined)
                   ?? (user?.user_metadata?.["provider"] as string | undefined)
                   ?? "email";
  const providerMeta = PROVIDER_META[rawProvider] ?? PROVIDER_META["email"]!;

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

          {/* Avatar circle */}
          <div className="relative">
            <div className="w-24 h-24 rounded-full flex items-center justify-center text-3xl font-black text-white"
              style={{ background: "linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)", boxShadow: "0 0 32px rgba(124,58,237,0.4)" }}>
              {initials}
            </div>
            {/* Verified ring */}
            {isVerified && (
              <div className="absolute inset-0 rounded-full pointer-events-none"
                style={{ boxShadow: "0 0 0 3px #1D9BF0, 0 0 20px rgba(29,155,240,0.35)" }} />
            )}
          </div>

          {/* Name + badge */}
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

          {/* Provider badge */}
          {!isGuest && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold"
              style={{ background: providerMeta.bg, color: providerMeta.color }}>
              Signed in via {providerMeta.label}
            </div>
          )}
        </motion.div>

        {/* ── Verification status card ── */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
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
                <button className="mt-2 text-xs text-purple-400 hover:text-purple-300 transition-colors">
                  Verify now →
                </button>
              </Link>
            )}
            {isGuest && (
              <Link href="/login">
                <button className="mt-2 text-xs text-purple-400 hover:text-purple-300 transition-colors">
                  Sign in to get verified →
                </button>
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
              <InfoRow icon={<User className="w-4 h-4" />} label="Account" value={user?.id ? user.id.slice(0, 20) + "…" : "—"} />
            )}
          </motion.div>
        )}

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
      </div>
    </div>
  );
}
