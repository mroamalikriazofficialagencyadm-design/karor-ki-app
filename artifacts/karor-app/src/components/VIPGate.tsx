/**
 * VIPGate — Hard paywall wrapper for Premium-only pages.
 *
 * Usage:
 *   function ExpensivePage() { ... all hooks and API calls ... }
 *   export default function ExpensivePageWrapper() {
 *     return <VIPGate module="..."><ExpensivePage /></VIPGate>;
 *   }
 *
 * How it works:
 *   • While the subscription check is in flight → shows a spinner
 *     (prevents any flash of content while loading)
 *   • If the user is NOT VIP → renders a full-screen upgrade wall;
 *     the child component NEVER mounts, so zero API calls fire
 *   • If the user IS VIP → mounts children normally
 */
import { type ReactNode } from "react";
import { motion } from "framer-motion";
import { Crown, Lock, Loader2, TrendingUp, MessageSquare, Upload, Radio, Zap, Shield, Star, Check } from "lucide-react";
import { useSubscription } from "@/context/SubscriptionContext";
import { useLocation } from "wouter";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";

const MODULE_META: Record<string, {
  icon: ReactNode;
  tagline: string;
  perks: string[];
  gradient: [string, string];
}> = {
  trading: {
    icon: <TrendingUp className="w-8 h-8" />,
    tagline: "Live crypto markets, licensed brokers & trading education",
    perks: [
      "Real-time prices for 20+ cryptocurrencies",
      "11 licensed & regulated broker portals",
      "6 in-depth trading education guides",
      "Live market trending coins (24h)",
    ],
    gradient: ["#00D4AA", "#FFD700"],
  },
  chat: {
    icon: <MessageSquare className="w-8 h-8" />,
    tagline: "End-to-end encrypted messaging & HD video calls",
    perks: [
      "Unlimited E2EE messages (AES-GCM-256)",
      "HD video & audio calls — no time limit",
      "Group calls up to 8 people",
      "Persistent chat history across devices",
    ],
    gradient: ["#a855f7", "#6366f1"],
  },
  upload: {
    icon: <Upload className="w-8 h-8" />,
    tagline: "Publish your videos to a global audience of 195 nations",
    perks: [
      "Upload videos up to 500 MB",
      "AI-powered content moderation scan",
      "Visible across all 195 supported regions",
      "Full Creator Studio dashboard",
    ],
    gradient: ["#f59e0b", "#ef4444"],
  },
  studio: {
    icon: <Radio className="w-8 h-8" />,
    tagline: "Creator dashboard — manage uploads, live streams & earnings",
    perks: [
      "Upload & manage your video library",
      "Go live with real-time gift events",
      "Earnings dashboard with coin tracking",
      "AI content safety patrol reports",
    ],
    gradient: ["#10b981", "#3b82f6"],
  },
};

const DEFAULT_META = {
  icon: <Zap className="w-8 h-8" />,
  tagline: "This feature is exclusive to VIP subscribers",
  perks: [
    "Unlimited access to all Premium features",
    "Zero ads — completely ad-free experience",
    "Priority customer support",
    "Early access to new features",
  ],
  gradient: ["#f59e0b", "#a855f7"] as [string, string],
};

interface VIPGateProps {
  children: ReactNode;
  module?: keyof typeof MODULE_META;
  title?: string;
}

export function VIPGate({ children, module = "trading", title }: VIPGateProps) {
  const { subStatus, isLoading } = useSubscription();
  const [, navigate] = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col" style={{ background: "linear-gradient(160deg,#07070f,#0a0a14)" }}>
        <Header />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-white/20 animate-spin" />
        </div>
        <BottomNav />
      </div>
    );
  }

  if (!subStatus.isVIP) {
    const meta = MODULE_META[module] ?? DEFAULT_META;
    const displayTitle = title ?? module.charAt(0).toUpperCase() + module.slice(1);

    return (
      <div className="min-h-screen flex flex-col pb-20" style={{ background: "linear-gradient(160deg,#07070f 0%,#0a0a14 60%,#0d070f 100%)" }}>
        <Header />

        <div className="flex-1 flex flex-col items-center justify-center px-5 py-10">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: "easeOut" }}
            className="w-full max-w-sm flex flex-col items-center gap-6"
          >
            {/* Module icon with gradient glow */}
            <div className="relative">
              <div
                className="absolute inset-0 rounded-full blur-2xl opacity-30"
                style={{ background: `radial-gradient(circle, ${meta.gradient[0]}, ${meta.gradient[1]})` }}
              />
              <div
                className="relative w-20 h-20 rounded-2xl flex items-center justify-center border border-white/10"
                style={{ background: `linear-gradient(135deg, ${meta.gradient[0]}22, ${meta.gradient[1]}22)` }}
              >
                <span style={{ color: meta.gradient[0] }}>{meta.icon}</span>
              </div>
            </div>

            {/* Lock badge */}
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-yellow-500/30 bg-yellow-500/8">
              <Lock className="w-3.5 h-3.5 text-yellow-400" />
              <span className="text-yellow-300/80 text-xs font-bold tracking-wide">VIP EXCLUSIVE</span>
            </div>

            {/* Title + tagline */}
            <div className="text-center">
              <h1 className="text-2xl font-black text-white mb-2">{displayTitle}</h1>
              <p className="text-white/45 text-sm leading-relaxed">{meta.tagline}</p>
            </div>

            {/* Perks list */}
            <div className="w-full rounded-2xl border border-white/8 bg-white/3 p-5 space-y-3">
              <p className="text-white/35 text-[10px] font-bold uppercase tracking-wider mb-4">What you unlock</p>
              {meta.perks.map((perk) => (
                <div key={perk} className="flex items-start gap-3">
                  <div
                    className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
                    style={{ background: `linear-gradient(135deg, ${meta.gradient[0]}33, ${meta.gradient[1]}33)` }}
                  >
                    <Check className="w-3 h-3" style={{ color: meta.gradient[0] }} />
                  </div>
                  <span className="text-white/65 text-sm leading-snug">{perk}</span>
                </div>
              ))}
            </div>

            {/* Plan teaser */}
            <div className="w-full rounded-2xl border border-white/6 bg-white/2 p-4 flex items-center justify-between">
              <div>
                <p className="text-white/50 text-xs">Starting from</p>
                <p className="text-white font-black text-xl">$10<span className="text-white/30 text-sm font-normal">/mo</span></p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <div className="flex items-center gap-1 text-[10px] text-emerald-400">
                  <Shield className="w-3 h-3" /> Instant access
                </div>
                <div className="flex items-center gap-1 text-[10px] text-white/30">
                  <Star className="w-3 h-3" /> Cancel any time
                </div>
              </div>
            </div>

            {/* CTA */}
            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate("/vip")}
              className="w-full py-4 rounded-2xl font-black text-base text-black flex items-center justify-center gap-2.5 shadow-[0_0_40px_rgba(212,175,55,0.25)]"
              style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700, #D4AF37)" }}
            >
              <Crown className="w-5 h-5" />
              Unlock with VIP
            </motion.button>

            <p className="text-white/20 text-xs text-center">
              Already a member?{" "}
              <button
                onClick={() => navigate("/vip")}
                className="text-white/40 hover:text-white/60 underline transition-colors"
              >
                Restore your plan
              </button>
            </p>
          </motion.div>
        </div>

        <BottomNav />
      </div>
    );
  }

  return <>{children}</>;
}
