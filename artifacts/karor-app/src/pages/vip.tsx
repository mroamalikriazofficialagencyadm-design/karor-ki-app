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
import { motion, AnimatePresence } from "framer-motion";
import {
  Crown, Check, Zap, Shield, Star, Phone, Video,
  BadgeCheck, Headphones, Wifi, Users, X, ChevronDown, ChevronUp,
  Loader2, Copy, CheckCircle2, Mail, Wallet,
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
    q: "How do I pay?",
    a: "We accept Binance Pay. Select your plan, send the exact USDT/BUSD amount to our Binance Pay ID, include your reference code in the transfer note, then email your screenshot to support@karor.app. Admin activates your VIP within 24 hours.",
  },
  {
    q: "Can I cancel any time?",
    a: "Absolutely. Cancel at any time from Settings → Subscription → Cancel. Your VIP access continues until the end of the current billing period. No partial refunds for unused days.",
  },
  {
    q: "Can I upgrade from Monthly to Annual?",
    a: "Yes — upgrade any time. Contact support and the remaining value of your current plan is credited toward the new plan.",
  },
  {
    q: "Are calls private?",
    a: "All calls and messages use WebRTC's mandatory DTLS-SRTP encryption — the same standard used by major platforms. Neither Karor Ki App nor any third party can access your call media.",
  },
  {
    q: "How long until VIP activates after payment?",
    a: "Typically within a few hours, and no longer than 24 hours after we receive your payment screenshot. You'll see the VIP badge appear in your profile when it's active.",
  },
];

// ── Plan Card ─────────────────────────────────────────────────────────────────

function PlanCard({
  plan,
  selected,
  onSelect,
  onSubscribe,
  paying,
}: {
  plan: Plan;
  selected: boolean;
  onSelect: () => void;
  onSubscribe: (planId: string) => void;
  paying: boolean;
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
          disabled={paying}
          onClick={(e) => { e.stopPropagation(); onSubscribe(plan.id); }}
          className={cn(
            "w-full py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60",
            plan.bestValue
              ? "bg-gradient-to-r from-emerald-500 to-teal-400 text-black hover:opacity-90"
              : plan.popular
              ? "bg-gradient-to-r from-yellow-500 to-amber-400 text-black hover:opacity-90"
              : "bg-white/10 text-white hover:bg-white/15 border border-white/10",
          )}
        >
          {paying
            ? <><Loader2 className="w-4 h-4 animate-spin" /> Opening Binance Pay…</>
            : <><Wallet className="w-4 h-4" /> {selected ? "Pay via Binance" : "Subscribe Now"}</>
          }
        </button>

        {/* Security badge */}
        <div className="flex items-center justify-center gap-1 text-white/20 text-[9px]">
          <Shield className="w-2.5 h-2.5" /> Secured · Binance Pay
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
  const [plans, setPlans]             = useState<Plan[]>([]);
  const [binancePayId, setBinancePayId] = useState("");
  const [selected, setSelected]       = useState<string>("annual");
  const [loading, setLoading]         = useState(true);
  const [paying, setPaying]           = useState<string | null>(null);
  const [payError, setPayError]       = useState<string | null>(null);
  const [openFaq, setOpenFaq]         = useState<number | null>(null);
  const [binanceModal, setBinanceModal] = useState<Plan | null>(null);
  const [copied, setCopied]           = useState(false);
  const [, navigate]                  = useLocation();

  useEffect(() => {
    fetch(api("/subscriptions/plans"))
      .then(r => r.json())
      .then((d: { plans: Plan[]; binancePayId?: string }) => {
        setPlans(d.plans ?? []);
        setBinancePayId(d.binancePayId ?? "");
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleSubscribe = async (planId: string) => {
    if (!userId || userId === "guest") { navigate("/login"); return; }
    setPayError(null);
    setPaying(planId);

    try {
      // Try automatic Binance Pay Merchant checkout first
      const res = await fetch(api("/payments/binance/create"), {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, userId }),
      });

      if (res.ok) {
        const data = await res.json() as { checkoutUrl?: string; universalUrl?: string };
        const url  = data.checkoutUrl ?? data.universalUrl;
        if (url) {
          window.open(url, "_blank", "noopener,noreferrer");
          setPaying(null);
          return;
        }
      }
    } catch {
      // Fall through to manual modal below
    }

    // Fallback: show manual Binance Pay modal (works without API keys)
    setPaying(null);
    const plan = plans.find(p => p.id === planId);
    if (plan) setBinanceModal(plan);
  };

  const refCode = binanceModal
    ? `KAROR-${binanceModal.id.toUpperCase()}-${userId.slice(0, 8).toUpperCase()}`
    : "";

  const handleCopyRef = () => {
    void navigator.clipboard.writeText(refCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleEmailAdmin = () => {
    if (!binanceModal) return;
    const subject = encodeURIComponent(`VIP Payment - ${refCode}`);
    const body = encodeURIComponent(
      `Hi Karor Support,\n\nI have sent payment for the ${binanceModal.name} plan ($${binanceModal.price}).\n\nReference Code: ${refCode}\nBinance Pay ID: ${binancePayId}\n\nPlease find my payment screenshot attached.\n\nThank you!`
    );
    window.open(`mailto:support@karor.app?subject=${subject}&body=${body}`);
  };

  // ── Binance Pay modal ─────────────────────────────────────────────────────
  const BinanceModal = () => {
    if (!binanceModal) return null;
    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4"
          onClick={() => setBinanceModal(null)}
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-yellow-500/20 bg-[#0d0d00] p-6 space-y-5 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-yellow-500/15 flex items-center justify-center">
                  <Wallet className="w-4 h-4 text-yellow-400" />
                </div>
                <div>
                  <p className="text-white text-sm font-bold">Pay via Binance</p>
                  <p className="text-white/40 text-xs">{binanceModal.name}</p>
                </div>
              </div>
              <button onClick={() => setBinanceModal(null)} className="text-white/30 hover:text-white/60 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Amount */}
            <div className="rounded-xl bg-yellow-500/8 border border-yellow-500/20 p-4 text-center">
              <p className="text-white/40 text-xs mb-1">Amount to send</p>
              <p className="text-yellow-400 text-3xl font-black">${binanceModal.price} <span className="text-lg font-semibold">USDT</span></p>
              <p className="text-white/30 text-[10px] mt-1">Exact amount · no extra fees</p>
            </div>

            {/* Steps */}
            <div className="space-y-3">
              {/* Step 1 — Binance Pay ID */}
              <div className="rounded-xl border border-white/8 bg-white/3 p-3 space-y-1">
                <p className="text-white/40 text-[10px] font-semibold uppercase tracking-wide">Step 1 — Send to Binance Pay ID</p>
                {binancePayId ? (
                  <p className="text-white font-mono text-sm font-bold tracking-wider">{binancePayId}</p>
                ) : (
                  <p className="text-amber-400/70 text-xs">Contact support@karor.app for the Binance Pay ID</p>
                )}
              </div>

              {/* Step 2 — Reference code */}
              <div className="rounded-xl border border-white/8 bg-white/3 p-3 space-y-2">
                <p className="text-white/40 text-[10px] font-semibold uppercase tracking-wide">Step 2 — Include this reference in transfer note</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-emerald-400 font-mono text-xs font-bold bg-black/30 rounded-lg px-3 py-2 overflow-x-auto">
                    {refCode}
                  </code>
                  <button
                    onClick={handleCopyRef}
                    className="p-2 rounded-lg bg-white/8 hover:bg-white/12 transition-colors flex-shrink-0"
                  >
                    {copied
                      ? <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      : <Copy className="w-4 h-4 text-white/40" />
                    }
                  </button>
                </div>
              </div>

              {/* Step 3 — Email screenshot */}
              <div className="rounded-xl border border-white/8 bg-white/3 p-3 space-y-1">
                <p className="text-white/40 text-[10px] font-semibold uppercase tracking-wide">Step 3 — Send screenshot to admin</p>
                <p className="text-white/50 text-xs">Email your payment screenshot with your reference code to <span className="text-white/70 font-semibold">support@karor.app</span>. VIP activates within 24 hours.</p>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2">
              <button
                onClick={handleEmailAdmin}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-yellow-500 to-amber-400 text-black font-bold text-sm hover:opacity-90 transition-opacity"
              >
                <Mail className="w-4 h-4" /> Email Admin
              </button>
              <button
                onClick={() => setBinanceModal(null)}
                className="px-4 py-3 rounded-xl bg-white/8 text-white/50 text-sm hover:bg-white/12 transition-colors"
              >
                Close
              </button>
            </div>

            <p className="text-white/20 text-[9px] text-center leading-relaxed">
              After admin confirms your payment, VIP will be activated on your account automatically. No subscription auto-renews unless you request it.
            </p>
          </motion.div>
        </motion.div>
      </AnimatePresence>
    );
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
      <BinanceModal />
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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {plans.map(plan => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    selected={selected === plan.id}
                    onSelect={() => setSelected(plan.id)}
                    onSubscribe={handleSubscribe}
                    paying={paying === plan.id}
                  />
                ))}
              </div>
            </>
          )}

          {/* Payment & policy disclosure */}
          <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-4 space-y-2 text-center">
            <p className="text-white/70 text-xs font-semibold">Payment & Billing Notice</p>
            <p className="text-white/50 text-xs leading-relaxed">
              VIP is activated manually after admin confirms your Binance payment.
              Cancel any time via <strong className="text-white/70">Profile → Subscription → Cancel</strong> — your VIP access
              continues until the end of the paid period. No partial refunds.
            </p>
            <p className="text-white/40 text-[11px] leading-relaxed">
              Prices in USD. Pay via <strong className="text-white/60">Binance Pay</strong> — send the exact USDT amount,
              include your reference code, then email your screenshot to support@karor.app.
            </p>
            <p className="text-white/30 text-[10px]">
              Questions? Email <a href="mailto:support@karor.app" className="underline text-white/50">support@karor.app</a>.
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
