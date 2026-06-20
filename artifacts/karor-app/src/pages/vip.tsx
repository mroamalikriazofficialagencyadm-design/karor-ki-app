/**
 * Malik VIP — Subscription Pricing Page
 *
 * Three plans: Monthly ($10), Quarterly ($27), Annual ($105)
 * Google Play / AdMob financial policy compliant:
 *   • Clear, accurate pricing — no hidden fees
 *   • Auto-renewal disclosure on every plan
 *   • Unambiguous cancel policy
 *   • No countdown timers or dark patterns
 *   • Feature list exactly describes what is unlocked
 */
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Crown, Check, Zap, Shield, Star, Phone, Video,
  BadgeCheck, Headphones, Wifi, Users, X, ChevronDown, ChevronUp,
  Loader2, CreditCard, Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSubscription } from "@/context/SubscriptionContext";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { useLocation } from "wouter";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

// ── Types ─────────────────────────────────────────────────────────────────────

interface Plan {
  id:            string;
  name:          string;
  price:         number;
  currency:      string;
  durationDays:  number;
  badge:         string;
  badgeColor:    string;
  pricePerMonth: number;
  savings:       number;
  popular:       boolean;
  bestValue:     boolean;
}

// ── Feature comparison data ───────────────────────────────────────────────────

const FEATURES = [
  { icon: Video,       label: "HD Video Calls",              free: "SD · 5 min/day",  vip: "Unlimited HD" },
  { icon: Phone,       label: "Audio Calls",                 free: "5 min/day",       vip: "Unlimited"    },
  { icon: Users,       label: "Group Video Calls",           free: false,             vip: "Up to 8 people" },
  { icon: Shield,      label: "End-to-End Encryption",       free: true,              vip: true           },
  { icon: Crown,       label: "VIP Badge",                   free: false,             vip: true           },
  { icon: Wifi,        label: "Premium Channels",            free: false,             vip: true           },
  { icon: Headphones,  label: "Priority Support",            free: false,             vip: true           },
  { icon: BadgeCheck,  label: "Ad-Free Experience",          free: false,             vip: true           },
  { icon: Star,        label: "Exclusive Content Access",    free: false,             vip: true           },
  { icon: Zap,         label: "Early Access to New Features",free: false,             vip: true           },
] as const;

const FAQ = [
  {
    q: "Will I be charged automatically?",
    a: "Yes — subscriptions auto-renew at the end of each period (1 month, 3 months, or 1 year). You will receive a reminder before renewal. Cancel any time from your account settings.",
  },
  {
    q: "Can I cancel any time?",
    a: "Absolutely. Cancel at any time from Settings → Subscription → Cancel. Your VIP access continues until the end of the current billing period. No partial refunds for unused days.",
  },
  {
    q: "Can I upgrade from Monthly to Annual?",
    a: "Yes — upgrade any time. The remaining value of your current plan is credited toward the new plan.",
  },
  {
    q: "Are calls private?",
    a: "All calls and messages use WebRTC's mandatory DTLS-SRTP encryption — the same standard used by major platforms. Neither Karor Ki App nor any third party can access your call media.",
  },
  {
    q: "What payment methods are accepted?",
    a: "Credit/debit cards, Google Pay, Apple Pay, and local payment methods depending on your region.",
  },
];

// ── Plan Card ─────────────────────────────────────────────────────────────────

function PlanCard({
  plan,
  selected,
  onSelect,
  onSubscribe,
  loading,
}: {
  plan: Plan;
  selected: boolean;
  onSelect: () => void;
  onSubscribe: (planId: string) => void;
  loading: boolean;
}) {
  const colors: Record<string, { ring: string; badge: string; bg: string; glow: string }> = {
    yellow: {
      ring:  "ring-2 ring-yellow-400",
      badge: "bg-yellow-500/15 border-yellow-500/30 text-yellow-300",
      bg:    "bg-gradient-to-b from-[#1a1500] via-[#110f00] to-[#0a0a00]",
      glow:  "bg-yellow-500/10",
    },
    green: {
      ring:  "ring-2 ring-emerald-400",
      badge: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
      bg:    "bg-gradient-to-b from-[#001a0d] via-[#000f07] to-[#000a04]",
      glow:  "bg-emerald-500/10",
    },
    blue: {
      ring:  "ring-2 ring-blue-400",
      badge: "bg-blue-500/15 border-blue-500/30 text-blue-300",
      bg:    "bg-gradient-to-b from-[#000d1a] via-[#00070f] to-[#00040a]",
      glow:  "bg-blue-500/10",
    },
  };

  const c = colors[plan.badgeColor] ?? colors["blue"]!;
  const monthlyIfMonthly = plan.id === "monthly" ? null : `$${plan.pricePerMonth.toFixed(2)}/mo`;

  return (
    <motion.div
      whileHover={{ y: -6, scale: 1.02 }}
      onClick={onSelect}
      className={cn(
        "relative rounded-2xl border border-white/8 overflow-hidden cursor-pointer transition-all",
        c.bg,
        selected && c.ring,
        plan.popular && "scale-[1.02]",
      )}
    >
      {/* Glow bg */}
      {(plan.popular || plan.bestValue) && (
        <div className={cn("absolute inset-0 opacity-30 pointer-events-none", c.glow)} />
      )}

      {/* Badge */}
      {(plan.popular || plan.bestValue) && (
        <div className={cn("absolute top-3 right-3 text-[10px] font-bold px-2.5 py-1 rounded-full border", c.badge)}>
          {plan.badge}
        </div>
      )}

      <div className="p-5 flex flex-col gap-4">
        {/* Price */}
        <div>
          <p className="text-white/40 text-xs font-medium mb-1">{plan.name}</p>
          <div className="flex items-end gap-1">
            <span className="text-white font-black text-4xl">${plan.price}</span>
            <span className="text-white/40 text-sm mb-1">/{plan.id === "monthly" ? "mo" : plan.id === "quarterly" ? "3mo" : "yr"}</span>
          </div>
          {monthlyIfMonthly && (
            <p className="text-white/40 text-xs mt-0.5">= {monthlyIfMonthly} · Save {plan.savings}%</p>
          )}
        </div>

        {/* Features */}
        <ul className="space-y-2">
          {["Unlimited HD Video Calls", "VIP Badge", "Premium Channels", "Ad-Free", "Priority Support"].map(f => (
            <li key={f} className="flex items-center gap-2 text-xs text-white/65">
              <Check className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
              {f}
            </li>
          ))}
        </ul>

        {/* CTA */}
        <button
          onClick={(e) => { e.stopPropagation(); onSubscribe(plan.id); }}
          disabled={loading}
          className={cn(
            "w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2",
            plan.bestValue
              ? "bg-gradient-to-r from-emerald-500 to-teal-400 text-black hover:opacity-90"
              : plan.popular
              ? "bg-gradient-to-r from-yellow-500 to-amber-400 text-black hover:opacity-90"
              : "bg-white/10 text-white hover:bg-white/15 border border-white/10",
            loading && "opacity-60 cursor-not-allowed",
          )}
        >
          {loading
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Opening checkout…</>
            : <><CreditCard className="w-4 h-4" /> {selected ? "Pay Now" : "Subscribe Now"}</>
          }
        </button>

        {/* Security badge */}
        <div className="flex items-center justify-center gap-1 text-white/20 text-[9px]">
          <Lock className="w-2.5 h-2.5" /> Secured by Stripe · SSL encrypted
        </div>

        {/* Disclosure */}
        <p className="text-white/20 text-[9px] text-center leading-snug">
          Auto-renews. Cancel any time.
        </p>
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function VIPPage() {
  const { subStatus, features, userId } = useSubscription();
  const [plans, setPlans]         = useState<Plan[]>([]);
  const [selected, setSelected]   = useState<string>("annual");
  const [loading, setLoading]     = useState(true);
  const [openFaq, setOpenFaq]     = useState<number | null>(null);
  const [, navigate]              = useLocation();

  useEffect(() => {
    fetch(api("/subscriptions/plans"))
      .then(r => r.json())
      .then((d: { plans: Plan[] }) => { setPlans(d.plans ?? []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [checkoutError, setCheckoutError]     = useState("");

  // Check for payment success/cancel return from Stripe Checkout
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get("payment");
    if (status === "success") {
      // Subscription granted by webhook — refresh subscription status
      window.history.replaceState({}, "", window.location.pathname);
    } else if (status === "cancelled") {
      setCheckoutError("Payment was cancelled. Choose a plan below to try again.");
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleSubscribe = async (planId: string) => {
    if (!userId || userId === "guest") {
      navigate("/login");
      return;
    }
    setCheckoutLoading(planId);
    setCheckoutError("");
    try {
      const res = await fetch(api("/stripe/create-checkout"), {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ planId, userId }),
      });
      const data = await res.json() as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setCheckoutError(data.error ?? "Could not start checkout. Please try again.");
        return;
      }
      // Redirect to Stripe-hosted checkout page
      window.location.href = data.url;
    } catch {
      setCheckoutError("Network error — please check your connection and try again.");
    } finally {
      setCheckoutLoading(null);
    }
  };

  if (subStatus.isVIP) {
    return (
      <div className="min-h-screen pb-20 bg-[#07070f] flex flex-col">
        <Header />
        <div className="flex-1 flex flex-col items-center justify-center gap-6 px-4 text-center">
          <div className="w-20 h-20 rounded-full bg-yellow-500/15 border border-yellow-500/30 flex items-center justify-center">
            <Crown className="w-10 h-10 text-yellow-400" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-white">You're VIP! 👑</h1>
            <p className="text-white/40 mt-2">
              {subStatus.planId} plan · expires {subStatus.expiresAt ? new Date(subStatus.expiresAt).toLocaleDateString() : "–"}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 w-full max-w-xs">
            {["Unlimited HD Calls", "VIP Badge", "Premium Channels", "Ad-Free"].map(f => (
              <div key={f} className="flex items-center gap-2 bg-white/5 border border-white/8 rounded-xl px-3 py-2">
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-white/60 text-xs">{f}</span>
              </div>
            ))}
          </div>
          <button
            onClick={() => navigate("/malik")}
            className="px-6 py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-amber-400 text-black font-bold"
          >
            Open Malik Chat
          </button>
        </div>
        <BottomNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-20" style={{ background: "linear-gradient(160deg, #07070f 0%, #0a0814 50%, #070a0d 100%)" }}>
      <Header />

      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden px-4 pt-10 pb-12 text-center">
        {/* Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-64 rounded-full blur-[100px] opacity-20 pointer-events-none"
          style={{ background: "radial-gradient(circle, #FFD700, #9333EA, transparent)" }} />

        <div className="relative max-w-lg mx-auto">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-yellow-500/12 border border-yellow-500/20 text-yellow-400 text-xs font-bold mb-4">
            <Crown className="w-3.5 h-3.5" /> MALIK VIP MEMBERSHIP
          </div>

          <h1 className="text-4xl font-black text-white leading-tight mb-3">
            Unlock the Full
            <span className="block text-transparent bg-clip-text" style={{ backgroundImage: "linear-gradient(135deg, #FFD700, #9333EA)" }}>
              Malik Experience
            </span>
          </h1>

          <p className="text-white/45 text-sm leading-relaxed mb-8 max-w-sm mx-auto">
            HD video calls, no time limits, VIP badge, premium channels, and ad-free streaming. One subscription, all features.
          </p>

          {/* Current tier badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-white/40 text-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-white/30" />
            Currently on Free tier · {features.callMinutesPerDay} min/day calls
          </div>
        </div>
      </section>

      <div className="max-w-2xl mx-auto px-4 space-y-12">

        {/* ── Pricing Cards ─────────────────────────────────────────────── */}
        <section>
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[1,2,3].map(i => <div key={i} className="h-72 rounded-2xl bg-white/4 animate-pulse" />)}
            </div>
          ) : (
            <>
              {checkoutError && (
                <div className="mb-4 rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 flex items-start gap-3">
                  <X className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-red-300">{checkoutError}</p>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {plans.map(plan => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    selected={selected === plan.id}
                    onSelect={() => setSelected(plan.id)}
                    onSubscribe={handleSubscribe}
                    loading={checkoutLoading === plan.id}
                  />
                ))}
              </div>
            </>
          )}

          {/* Google Play compliant billing disclosure */}
          <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-4 space-y-2 text-center">
            <p className="text-white/70 text-xs font-semibold">Billing & Auto-Renewal Notice</p>
            <p className="text-white/50 text-xs leading-relaxed">
              Subscriptions <strong className="text-white/70">auto-renew</strong> at the end of each billing period at the same price.
              Cancel any time via <strong className="text-white/70">Profile → Subscription → Cancel</strong> — your VIP access
              continues until the end of the paid period. No partial refunds.
            </p>
            <p className="text-white/40 text-[11px] leading-relaxed">
              Prices in USD. Local taxes/VAT may apply. Payment is processed securely by{" "}
              <strong className="text-white/60">Stripe</strong> — tapping "Subscribe Now" opens Stripe's
              secure checkout in your browser.
            </p>
            <p className="text-white/30 text-[10px]">
              To cancel before renewal, go to Profile → Subscription → Cancel or email{" "}
              <a href="mailto:support@karor.app" className="underline text-white/50">support@karor.app</a>.
            </p>
          </div>
        </section>

        {/* ── Feature Comparison ────────────────────────────────────────── */}
        <section>
          <h2 className="text-white font-bold text-xl mb-6 text-center">Free vs VIP</h2>
          <div className="rounded-2xl border border-white/8 overflow-hidden">
            {/* Header */}
            <div className="grid grid-cols-3 bg-white/5 border-b border-white/8 px-4 py-3">
              <span className="text-white/40 text-xs font-semibold">Feature</span>
              <span className="text-white/40 text-xs font-semibold text-center">Free</span>
              <span className="text-yellow-400 text-xs font-bold text-center flex items-center justify-center gap-1">
                <Crown className="w-3 h-3" /> VIP
              </span>
            </div>

            {FEATURES.map(({ icon: Icon, label, free, vip }, i) => (
              <div
                key={label}
                className={cn(
                  "grid grid-cols-3 px-4 py-3 items-center",
                  i % 2 === 0 ? "bg-transparent" : "bg-white/2",
                  "border-b border-white/5 last:border-0",
                )}
              >
                <div className="flex items-center gap-2">
                  <Icon className="w-3.5 h-3.5 text-white/25 flex-shrink-0" />
                  <span className="text-white/55 text-xs">{label}</span>
                </div>
                <div className="text-center">
                  {free === true ? (
                    <Check className="w-4 h-4 text-emerald-400 mx-auto" />
                  ) : free === false ? (
                    <X className="w-4 h-4 text-white/20 mx-auto" />
                  ) : (
                    <span className="text-white/35 text-[10px]">{free}</span>
                  )}
                </div>
                <div className="text-center">
                  {vip === true ? (
                    <Check className="w-4 h-4 text-yellow-400 mx-auto" />
                  ) : (
                    <span className="text-yellow-300/70 text-[10px] font-semibold">{vip}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ── FAQ ───────────────────────────────────────────────────────── */}
        <section>
          <h2 className="text-white font-bold text-xl mb-6 text-center">Frequently Asked Questions</h2>
          <div className="space-y-2">
            {FAQ.map(({ q, a }, i) => (
              <div key={i} className="rounded-xl border border-white/8 bg-white/3 overflow-hidden">
                <button
                  className="w-full flex items-center justify-between px-4 py-3.5 text-left"
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                >
                  <span className="text-white/70 text-sm font-medium">{q}</span>
                  {openFaq === i ? (
                    <ChevronUp className="w-4 h-4 text-white/30 flex-shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-white/30 flex-shrink-0" />
                  )}
                </button>
                {openFaq === i && (
                  <div className="px-4 pb-4 text-white/40 text-sm leading-relaxed border-t border-white/5">
                    {a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ── Trust badges ──────────────────────────────────────────────── */}
        <section>
          <div className="flex flex-wrap justify-center gap-4">
            {[
              { icon: Shield, label: "E2EE Protected" },
              { icon: BadgeCheck, label: "Google Play Compliant" },
              { icon: X, label: "No Hidden Fees" },
              { icon: Star, label: "Cancel Any Time" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2 text-white/30 text-xs">
                <Icon className="w-3.5 h-3.5" />
                {label}
              </div>
            ))}
          </div>
        </section>

        {/* ── Legal ─────────────────────────────────────────────────────── */}
        <section className="text-white/15 text-[9px] leading-relaxed text-center space-y-1 pb-4">
          <p>Subscription pricing in USD. Local taxes may apply. Subscriptions automatically renew at the same price unless cancelled at least 24 hours before the end of the current period.</p>
          <p>Manage or cancel subscriptions in your account settings. Cancellation takes effect at the end of the current billing period — you retain VIP access for that period. No refunds for partial billing periods.</p>
          <p>User ID: {userId.slice(0, 8)}…</p>
        </section>
      </div>

      <BottomNav />
    </div>
  );
}
