/**
 * VIPGate — Premium paywall wrapper for VIP-only pages.
 *
 * Architecture:
 *   • isLoading  → spinner only (zero content flash)
 *   • !isVIP     → full-screen premium upgrade prompt (child NEVER mounts → zero API calls)
 *   • isVIP      → renders children normally
 *
 * Usage:
 *   function HeavyPage() { ... hooks, useEffects, API calls ... }
 *   export default function HeavyPageRoute() {
 *     return <VIPGate module="trading"><HeavyPage /></VIPGate>;
 *   }
 */
import { type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  Crown, Lock, Loader2, TrendingUp, MessageSquare,
  Upload, Radio, ArrowLeft, Check, Zap, Shield,
  Sparkles, BadgeCheck,
} from "lucide-react";
import { useSubscription } from "@/context/SubscriptionContext";
import { useLocation } from "wouter";
import { BottomNav } from "@/components/layout/BottomNav";

// ── Module catalogue ───────────────────────────────────────────────────────────

interface ModuleMeta {
  icon: ReactNode;
  label: string;
  headline: string;
  sub: string;
  perks: { icon: ReactNode; text: string }[];
  accent: string;         // CSS color for icon tint
  glowA: string;          // radial-gradient start
  glowB: string;          // radial-gradient end
  borderColor: string;    // card border tint
}

const MODULES: Record<string, ModuleMeta> = {
  trading: {
    icon:    <TrendingUp className="w-9 h-9" />,
    label:   "Trading & Markets",
    headline: "Unlock Live Crypto Markets",
    sub:     "Real-time prices, licensed brokers & full trading education — all inside the app.",
    perks: [
      { icon: <Sparkles className="w-3.5 h-3.5" />, text: "Live prices for 20+ cryptocurrencies (60 s refresh)" },
      { icon: <BadgeCheck className="w-3.5 h-3.5" />, text: "11 licensed & regulated broker portals" },
      { icon: <Zap className="w-3.5 h-3.5" />,       text: "Trending coins by 24 h search volume" },
      { icon: <Shield className="w-3.5 h-3.5" />,    text: "6 in-depth trading education guides" },
    ],
    accent:      "#00D4AA",
    glowA:       "#00D4AA",
    glowB:       "#0052cc",
    borderColor: "rgba(0,212,170,0.18)",
  },
  chat: {
    icon:    <MessageSquare className="w-9 h-9" />,
    label:   "Malik Chat",
    headline: "Unlock Encrypted Messaging",
    sub:     "End-to-end encrypted messages & HD video calls — zero plaintext ever reaches the server.",
    perks: [
      { icon: <Lock className="w-3.5 h-3.5" />,      text: "Unlimited E2EE messages (AES-GCM-256)" },
      { icon: <Sparkles className="w-3.5 h-3.5" />,  text: "HD video & audio calls — no time limit" },
      { icon: <BadgeCheck className="w-3.5 h-3.5" />,text: "Group video calls up to 8 people" },
      { icon: <Zap className="w-3.5 h-3.5" />,       text: "Full chat history synced across devices" },
    ],
    accent:      "#a78bfa",
    glowA:       "#7c3aed",
    glowB:       "#4f46e5",
    borderColor: "rgba(167,139,250,0.18)",
  },
  upload: {
    icon:    <Upload className="w-9 h-9" />,
    label:   "Video Upload",
    headline: "Unlock Creator Publishing",
    sub:     "Publish your videos to a global audience across all 195 supported nations.",
    perks: [
      { icon: <Sparkles className="w-3.5 h-3.5" />,  text: "Upload videos up to 500 MB" },
      { icon: <Shield className="w-3.5 h-3.5" />,    text: "AI-powered content moderation on every upload" },
      { icon: <BadgeCheck className="w-3.5 h-3.5" />,text: "Visible in all 195 supported regions" },
      { icon: <Zap className="w-3.5 h-3.5" />,       text: "Full Creator Studio & earnings dashboard" },
    ],
    accent:      "#fbbf24",
    glowA:       "#d97706",
    glowB:       "#dc2626",
    borderColor: "rgba(251,191,36,0.18)",
  },
  studio: {
    icon:    <Radio className="w-9 h-9" />,
    label:   "Creator Studio",
    headline: "Unlock Creator Studio",
    sub:     "Manage uploads, go live with gift events, and track your earnings — all in one place.",
    perks: [
      { icon: <Sparkles className="w-3.5 h-3.5" />,  text: "Full video library with moderation reports" },
      { icon: <Zap className="w-3.5 h-3.5" />,       text: "Go Live with real-time coin gift events" },
      { icon: <BadgeCheck className="w-3.5 h-3.5" />,text: "Earnings dashboard with coin tracking" },
      { icon: <Shield className="w-3.5 h-3.5" />,    text: "AI content safety patrol logs" },
    ],
    accent:      "#34d399",
    glowA:       "#059669",
    glowB:       "#2563eb",
    borderColor: "rgba(52,211,153,0.18)",
  },
};

const DEFAULT_MODULE: ModuleMeta = {
  icon:    <Crown className="w-9 h-9" />,
  label:   "Premium Feature",
  headline: "Unlock This Premium Feature",
  sub:     "This area is exclusive to VIP subscribers. Upgrade to gain instant access.",
  perks: [
    { icon: <Crown className="w-3.5 h-3.5" />,     text: "Unlimited access to all Premium features" },
    { icon: <Shield className="w-3.5 h-3.5" />,    text: "Zero ads — completely ad-free experience" },
    { icon: <BadgeCheck className="w-3.5 h-3.5" />,text: "Priority customer support" },
    { icon: <Zap className="w-3.5 h-3.5" />,       text: "Early access to every new feature" },
  ],
  accent:      "#D4AF37",
  glowA:       "#D4AF37",
  glowB:       "#92400e",
  borderColor: "rgba(212,175,55,0.18)",
};

// ── Animation variants ─────────────────────────────────────────────────────────

const FADE_UP = {
  hidden:  { opacity: 0, y: 20 },
  visible: (i: number) => ({
    opacity: 1, y: 0,
    transition: { delay: i * 0.07, duration: 0.38, ease: "easeOut" as const },
  }),
};

// ── Component ──────────────────────────────────────────────────────────────────

export function VIPGate({
  children,
  module = "trading",
}: {
  children: ReactNode;
  module?: keyof typeof MODULES | string;
  title?: string;
}) {
  const { subStatus, isLoading } = useSubscription();
  const [, navigate] = useLocation();

  // ── Loading state ─────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div
        className="min-h-screen flex flex-col"
        style={{ background: "linear-gradient(160deg,#06060e 0%,#090914 100%)" }}
      >
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-4">
            <div className="relative">
              <div className="w-14 h-14 rounded-2xl border border-yellow-500/20 flex items-center justify-center"
                style={{ background: "linear-gradient(135deg,#D4AF3720,#FFD70010)" }}>
                <Crown className="w-7 h-7 text-yellow-500/60" />
              </div>
            </div>
            <Loader2 className="w-5 h-5 text-yellow-500/30 animate-spin" />
          </div>
        </div>
        <BottomNav />
      </div>
    );
  }

  // ── VIP content ───────────────────────────────────────────────────────────
  if (subStatus.isVIP) return <>{children}</>;

  // ── Upgrade wall ──────────────────────────────────────────────────────────
  const meta = MODULES[module] ?? DEFAULT_MODULE;

  return (
    <div
      className="min-h-screen flex flex-col pb-20 overflow-hidden"
      style={{ background: "linear-gradient(160deg,#06060e 0%,#08080f 55%,#06060d 100%)" }}
    >
      {/* ── Ambient glow orbs ─────────────────────────────────────────────── */}
      <div
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[600px] h-[320px] rounded-full blur-[120px] opacity-[0.12]"
        style={{ background: `radial-gradient(ellipse, ${meta.glowA}, ${meta.glowB})` }}
      />
      <div
        className="pointer-events-none fixed bottom-24 right-0 w-[300px] h-[300px] rounded-full blur-[100px] opacity-[0.07]"
        style={{ background: `radial-gradient(circle, #D4AF37, transparent)` }}
      />

      {/* ── Top nav strip ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-5 pt-5 pb-2 relative z-10">
        <button
          onClick={() => history.back()}
          className="flex items-center gap-1.5 text-white/30 hover:text-white/60 transition-colors text-sm"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-yellow-500/25 bg-yellow-500/6">
          <Crown className="w-3 h-3 text-yellow-400" />
          <span className="text-yellow-300/70 text-[11px] font-bold tracking-widest">VIP ONLY</span>
        </div>
      </div>

      {/* ── Main content ──────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center px-5 py-4 relative z-10">
        <div className="w-full max-w-[360px] flex flex-col items-center gap-5">

          {/* ── Icon hero ───────────────────────────────────────────────── */}
          <motion.div
            custom={0} variants={FADE_UP} initial="hidden" animate="visible"
            className="relative flex items-center justify-center"
          >
            {/* Outer glow ring */}
            <div
              className="absolute w-36 h-36 rounded-full blur-2xl opacity-20"
              style={{ background: `radial-gradient(circle, ${meta.glowA}, transparent)` }}
            />
            {/* Gold ring */}
            <div
              className="absolute w-24 h-24 rounded-full border opacity-30"
              style={{ borderColor: meta.accent }}
            />
            {/* Icon card */}
            <div
              className="relative w-20 h-20 rounded-2xl flex items-center justify-center border"
              style={{
                background: `linear-gradient(135deg, ${meta.glowA}28, ${meta.glowB}18)`,
                borderColor: meta.borderColor,
                boxShadow:   `0 0 32px ${meta.glowA}22`,
              }}
            >
              <span style={{ color: meta.accent }}>{meta.icon}</span>
            </div>
            {/* Lock badge */}
            <div className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-[#0e0e1c] border border-white/10 flex items-center justify-center">
              <Lock className="w-3.5 h-3.5 text-yellow-400" />
            </div>
          </motion.div>

          {/* ── Headline ────────────────────────────────────────────────── */}
          <motion.div
            custom={1} variants={FADE_UP} initial="hidden" animate="visible"
            className="text-center space-y-2"
          >
            <p className="text-white/35 text-[11px] font-bold uppercase tracking-[0.2em]">
              {meta.label}
            </p>
            <h1
              className="text-[1.65rem] font-black leading-tight tracking-tight"
              style={{
                background: "linear-gradient(135deg,#ffffff 30%,#D4AF37 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              {meta.headline}
            </h1>
            <p className="text-white/40 text-sm leading-relaxed px-2">
              {meta.sub}
            </p>
          </motion.div>

          {/* ── Perks card ──────────────────────────────────────────────── */}
          <motion.div
            custom={2} variants={FADE_UP} initial="hidden" animate="visible"
            className="w-full rounded-2xl border p-5 space-y-3.5"
            style={{
              background:   "linear-gradient(160deg,rgba(255,255,255,0.035),rgba(255,255,255,0.01))",
              borderColor:  "rgba(255,255,255,0.08)",
              boxShadow:    `inset 0 1px 0 rgba(255,255,255,0.04), 0 0 0 1px ${meta.borderColor}`,
            }}
          >
            <p className="text-white/25 text-[10px] font-bold uppercase tracking-[0.18em]">
              What you unlock
            </p>
            {meta.perks.map((perk, i) => (
              <div key={i} className="flex items-center gap-3">
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    background:  `linear-gradient(135deg, ${meta.glowA}28, ${meta.glowB}18)`,
                    color:        meta.accent,
                  }}
                >
                  {perk.icon}
                </div>
                <span className="text-white/60 text-[13px] leading-snug">{perk.text}</span>
                <Check className="w-3.5 h-3.5 flex-shrink-0 ml-auto" style={{ color: meta.accent }} />
              </div>
            ))}
          </motion.div>

          {/* ── Price strip ─────────────────────────────────────────────── */}
          <motion.div
            custom={3} variants={FADE_UP} initial="hidden" animate="visible"
            className="w-full grid grid-cols-2 gap-3"
          >
            {/* Monthly */}
            <div
              className="rounded-xl border p-3.5 flex flex-col gap-1"
              style={{
                background:  "rgba(255,255,255,0.03)",
                borderColor: "rgba(255,255,255,0.08)",
              }}
            >
              <p className="text-white/30 text-[10px] font-semibold uppercase tracking-wider">Monthly</p>
              <p className="text-white font-black text-xl leading-none">
                $10<span className="text-white/30 text-xs font-normal">/mo</span>
              </p>
              <p className="text-white/20 text-[10px]">Billed monthly</p>
            </div>
            {/* Annual — best value */}
            <div
              className="rounded-xl border p-3.5 flex flex-col gap-1 relative overflow-hidden"
              style={{
                background:   "linear-gradient(135deg,#D4AF3712,#FFD70008)",
                borderColor:  "rgba(212,175,55,0.3)",
                boxShadow:    "0 0 20px rgba(212,175,55,0.08)",
              }}
            >
              <div
                className="absolute top-2 right-2 text-[8px] font-black px-1.5 py-0.5 rounded-full text-black"
                style={{ background: "linear-gradient(135deg,#D4AF37,#FFD700)" }}
              >
                SAVE 12%
              </div>
              <p className="text-yellow-400/60 text-[10px] font-semibold uppercase tracking-wider">Annual</p>
              <p className="text-white font-black text-xl leading-none">
                $8.75<span className="text-white/30 text-xs font-normal">/mo</span>
              </p>
              <p className="text-yellow-400/40 text-[10px]">$105 billed yearly</p>
            </div>
          </motion.div>

          {/* ── CTA button ──────────────────────────────────────────────── */}
          <motion.div
            custom={4} variants={FADE_UP} initial="hidden" animate="visible"
            className="w-full"
          >
            <motion.button
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.975 }}
              onClick={() => navigate("/vip")}
              className="w-full py-4 rounded-2xl font-black text-[15px] text-black flex items-center justify-center gap-2.5 relative overflow-hidden"
              style={{
                background:  "linear-gradient(135deg, #B8942A 0%, #D4AF37 35%, #FFD700 65%, #D4AF37 100%)",
                boxShadow:   "0 0 0 1px rgba(212,175,55,0.4), 0 8px 40px rgba(212,175,55,0.30), 0 2px 8px rgba(0,0,0,0.4)",
              }}
            >
              {/* Shimmer sweep */}
              <motion.div
                className="absolute inset-0 -skew-x-12 opacity-0"
                style={{ background: "linear-gradient(90deg,transparent,rgba(255,255,255,0.3),transparent)" }}
                animate={{ opacity: [0, 0.5, 0], x: ["-100%", "200%"] }}
                transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 2.5, ease: "easeInOut" }}
              />
              <Crown className="w-5 h-5 relative z-10" />
              <span className="relative z-10">Go Premium — Unlock Now</span>
            </motion.button>

            <p className="text-center text-white/20 text-[11px] mt-3 flex items-center justify-center gap-3">
              <span className="flex items-center gap-1">
                <Shield className="w-3 h-3" /> Instant access
              </span>
              <span className="text-white/10">·</span>
              <span>Cancel anytime</span>
              <span className="text-white/10">·</span>
              <button
                onClick={() => navigate("/vip")}
                className="text-yellow-400/40 hover:text-yellow-400/70 transition-colors underline underline-offset-2"
              >
                Restore plan
              </button>
            </p>
          </motion.div>

        </div>
      </div>

      <BottomNav />
    </div>
  );
}
