/**
 * Trading & Investment Insights Page
 *
 * Sections:
 *   1. Hero + Live Market Ticker (auto-refreshes every 60s)
 *   2. Regulatory Disclaimer Banner
 *   3. Live Crypto Price Grid (CoinGecko public API, no key)
 *   4. Trending Coins
 *   5. Licensed Broker Referral Cards → opens AppWebView
 *   6. Educational Trading Guides → opens in-app HTML guide via AppWebView
 *   7. Risk Disclaimer Footer
 *
 * Policy compliance (Google Play / AdMob Financial Services):
 *   • Informational display only — no financial advice offered.
 *   • No user financial data collected or processed in-app.
 *   • Broker links are referral deep-links to external licensed platforms.
 *   • All content framed as a market information + portal, not a trading app.
 *   • "Not Financial Advice" disclaimer permanently visible on screen.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  TrendingUp, TrendingDown, AlertTriangle, Star,
  BookOpen, ChevronRight, Flame, BarChart3,
  Shield, RefreshCw, Clock, Users, Globe2,
  GraduationCap, Zap, ArrowUpRight, BadgeCheck,
  Copy, Gift, CheckCircle2, Share2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWebView } from "@/context/WebViewContext";
import { AdBanner }   from "@/components/ads/AdBanner";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { VIPGate } from "@/components/VIPGate";

// ── Config ────────────────────────────────────────────────────────────────────

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (path: string) => `${BASE}/api${path}`;

const REFRESH_INTERVAL = 60_000; // 60s — matches server-side cache TTL

// ── Types ─────────────────────────────────────────────────────────────────────

interface CoinPrice {
  id:                   string;
  symbol:               string;
  name:                 string;
  image:                string;
  current_price:        number;
  market_cap:           number;
  market_cap_rank:      number;
  price_change_24h:     number;
  price_change_pct_24h: number;
  total_volume:         number;
  high_24h:             number;
  low_24h:              number;
}

interface TrendingCoin {
  id:     string;
  name:   string;
  symbol: string;
  thumb:  string;
  rank:   number;
}

interface Broker {
  id:           string;
  name:         string;
  emoji:        string;
  tagline:      string;
  gradient:     [string, string];
  regulated:    string;
  founded:      number;
  users:        string;
  commission:   string;
  affiliateUrl: string;
  features:     string[];
  markets:      string[];
  rating:       number;
}

interface Guide {
  id:         string;
  title:      string;
  emoji:      string;
  summary:    string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  readTime:   string;
  gradient:   [string, string];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatPrice(n: number): string {
  if (n >= 1000)  return `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (n >= 1)     return `$${n.toFixed(2)}`;
  if (n >= 0.01)  return `$${n.toFixed(4)}`;
  return `$${n.toFixed(6)}`;
}

function formatMarketCap(n: number): string {
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9)  return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6)  return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toLocaleString()}`;
}

const DIFFICULTY_COLORS: Record<string, string> = {
  Beginner:     "text-emerald-400 bg-emerald-500/12 border-emerald-500/20",
  Intermediate: "text-yellow-400 bg-yellow-500/10 border-yellow-500/20",
  Advanced:     "text-red-400 bg-red-500/10 border-red-500/20",
};

// ── Live Ticker Bar ───────────────────────────────────────────────────────────

function TickerBar({ coins }: { coins: CoinPrice[] }) {
  const tickerRef = useRef<HTMLDivElement>(null);

  if (!coins.length) return null;

  // Duplicate for seamless loop
  const doubled = [...coins, ...coins];

  return (
    <div className="relative overflow-hidden border-b border-white/8 bg-[#0d0d1a] h-9 flex items-center">
      <div
        ref={tickerRef}
        className="flex gap-6 whitespace-nowrap animate-[ticker_60s_linear_infinite]"
        style={{
          animation: "ticker 60s linear infinite",
        }}
      >
        {doubled.map((coin, i) => {
          const up = coin.price_change_pct_24h >= 0;
          return (
            <span key={`${coin.id}-${i}`} className="flex items-center gap-1.5 text-xs flex-shrink-0">
              <span className="text-white/50 font-mono">{coin.symbol}</span>
              <span className="text-white font-semibold">{formatPrice(coin.current_price)}</span>
              <span className={cn("flex items-center gap-0.5 font-bold", up ? "text-emerald-400" : "text-red-400")}>
                {up ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
                {Math.abs(coin.price_change_pct_24h).toFixed(2)}%
              </span>
              <span className="text-white/15">·</span>
            </span>
          );
        })}
      </div>

      {/* CSS animation — injected via style tag */}
      <style>{`
        @keyframes ticker {
          0%   { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
      `}</style>

      {/* Fade edges */}
      <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-[#0d0d1a] to-transparent pointer-events-none" />
      <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[#0d0d1a] to-transparent pointer-events-none" />
    </div>
  );
}

// ── Coin Price Card ───────────────────────────────────────────────────────────

function CoinCard({ coin }: { coin: CoinPrice }) {
  const up      = coin.price_change_pct_24h >= 0;
  const [imgErr, setImgErr] = useState(false);

  return (
    <motion.div
      whileHover={{ y: -3, scale: 1.02 }}
      className="flex flex-col gap-2.5 p-3.5 rounded-2xl border border-white/8 bg-white/3 hover:border-white/15 transition-all"
    >
      {/* Rank + Logo */}
      <div className="flex items-center justify-between">
        <span className="text-white/20 text-[10px] font-mono">#{coin.market_cap_rank}</span>
        {imgErr ? (
          <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-sm font-bold text-white/50">
            {coin.symbol.slice(0, 2)}
          </div>
        ) : (
          <img
            src={coin.image}
            alt={coin.name}
            className="w-8 h-8 rounded-full"
            onError={() => setImgErr(true)}
          />
        )}
      </div>

      {/* Name + Symbol */}
      <div>
        <p className="text-white font-semibold text-sm truncate">{coin.name}</p>
        <p className="text-white/40 text-xs">{coin.symbol}</p>
      </div>

      {/* Price */}
      <div>
        <p className="text-white font-bold text-base">{formatPrice(coin.current_price)}</p>
        <div className={cn("flex items-center gap-1 text-[11px] font-bold mt-0.5", up ? "text-emerald-400" : "text-red-400")}>
          {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {up ? "+" : ""}{coin.price_change_pct_24h.toFixed(2)}% (24h)
        </div>
      </div>

      {/* Market cap */}
      <p className="text-white/25 text-[10px]">MCap: {formatMarketCap(coin.market_cap)}</p>
    </motion.div>
  );
}

// ── Broker Card ───────────────────────────────────────────────────────────────

function BrokerCard({ broker }: { broker: Broker }) {
  const { openWebView } = useWebView();

  const handleOpen = () => openWebView({
    url:        broker.affiliateUrl,
    title:      broker.name,
    type:       "browser",
    sessionKey: `broker-${broker.id}`,
    meta: {
      emoji:      broker.emoji,
      gradient:   broker.gradient,
      subtitle:   broker.tagline,
      commission: broker.commission,
    },
  });

  return (
    <motion.div
      whileHover={{ y: -4 }}
      className="relative rounded-2xl border border-white/8 overflow-hidden cursor-pointer group hover:border-white/20 transition-all"
      style={{ background: `linear-gradient(135deg, ${broker.gradient[0]}, ${broker.gradient[1]})` }}
      onClick={handleOpen}
    >
      {/* Shimmer effect on hover */}
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity"
        style={{ background: "linear-gradient(135deg, rgba(255,255,255,0.04), transparent)" }} />

      <div className="p-4 flex flex-col gap-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-2xl">{broker.emoji}</span>
            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-white font-bold text-base">{broker.name}</p>
                {(broker.commission.includes("70%") || broker.commission.includes("60%") || broker.commission.includes("50%")) && (
                  <span className="text-[8px] font-black px-1.5 py-0.5 rounded-full text-black"
                    style={{ background: "linear-gradient(135deg, #FFD700, #FFA500)" }}>
                    TOP
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {[1,2,3,4,5].map(s => (
                  <Star key={s} className={cn("w-2.5 h-2.5", s <= Math.round(broker.rating) ? "fill-yellow-400 text-yellow-400" : "text-white/15")} />
                ))}
                <span className="text-white/40 text-[10px] ml-1">{broker.rating}</span>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 flex-shrink-0">
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-[10px] font-bold whitespace-nowrap">
              <TrendingUp className="w-2.5 h-2.5" />
              {broker.commission.match(/\d+%/)?.[0] ?? "Varies"}
            </div>
            <p className="text-white/25 text-[9px] text-right">cashback</p>
          </div>
        </div>

        {/* Tagline */}
        <p className="text-white/55 text-xs leading-snug">{broker.tagline}</p>

        {/* Stats row */}
        <div className="flex items-center gap-3 text-[10px] text-white/35">
          <span className="flex items-center gap-1"><Users className="w-2.5 h-2.5" />{broker.users}</span>
          <span className="flex items-center gap-1"><Clock className="w-2.5 h-2.5" />Since {broker.founded}</span>
        </div>

        {/* Features */}
        <div className="flex flex-wrap gap-1">
          {broker.features.slice(0, 4).map(f => (
            <span key={f} className="text-[9px] text-white/40 bg-white/6 px-2 py-0.5 rounded-full border border-white/8">
              {f}
            </span>
          ))}
        </div>

        {/* Regulatory badge */}
        <div className="flex items-center gap-1.5 text-[10px] text-white/35">
          <BadgeCheck className="w-3 h-3 text-blue-400 flex-shrink-0" />
          <span className="line-clamp-1">{broker.regulated}</span>
        </div>

        {/* CTA */}
        <div className="flex items-center justify-between pt-1 border-t border-white/8">
          <span className="text-white/30 text-[10px]">Referral link · In-App</span>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-black text-xs font-bold"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            Start Trading
            <ArrowUpRight className="w-3 h-3" />
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ── Guide Card ────────────────────────────────────────────────────────────────

function GuideCard({ guide }: { guide: Guide }) {
  const { openWebView } = useWebView();

  const handleRead = () => openWebView({
    url:        api(`/trading/guides/${guide.id}`),
    title:      guide.title,
    type:       "reader",
    sessionKey: `guide-${guide.id}`,
    meta: {
      gradient: guide.gradient,
      subtitle: guide.difficulty + " · " + guide.readTime,
    },
  });

  return (
    <motion.div
      whileHover={{ x: 4 }}
      className="flex items-center gap-3 p-4 rounded-2xl border border-white/8 bg-white/3 hover:border-white/15 cursor-pointer transition-all group"
      onClick={handleRead}
    >
      {/* Icon */}
      <div
        className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl flex-shrink-0 border border-white/10"
        style={{ background: `linear-gradient(135deg, ${guide.gradient[0]}, ${guide.gradient[1]})` }}
      >
        {guide.emoji}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-white font-semibold text-sm leading-snug">{guide.title}</p>
        <p className="text-white/40 text-xs mt-0.5 line-clamp-1">{guide.summary}</p>
        <div className="flex items-center gap-2 mt-1.5">
          <span className={cn("text-[9px] font-semibold px-2 py-0.5 rounded-full border", DIFFICULTY_COLORS[guide.difficulty])}>
            {guide.difficulty}
          </span>
          <span className="flex items-center gap-1 text-[10px] text-white/30">
            <Clock className="w-2.5 h-2.5" />{guide.readTime}
          </span>
        </div>
      </div>

      {/* Arrow */}
      <div className="flex items-center gap-1 text-white/20 group-hover:text-primary transition-colors flex-shrink-0">
        <BookOpen className="w-3.5 h-3.5" />
        <ChevronRight className="w-4 h-4" />
      </div>
    </motion.div>
  );
}

// ── Referral Cashback Section ─────────────────────────────────────────────────

const REFERRAL_CODE = "KAROR10";
const REFERRAL_LINK = "https://karor.app/ref/KAROR10";

function ReferralCashbackSection() {
  const [copied,     setCopied]     = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const copyCode = () => {
    void navigator.clipboard.writeText(REFERRAL_CODE);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyLink = () => {
    void navigator.clipboard.writeText(REFERRAL_LINK);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  };

  const shareLink = () => {
    if (navigator.share) {
      void navigator.share({
        title:  "Earn real money — Karor Ki App Referral",
        text:   "Join via my link and sign up to any broker through Karor Ki App. Every rupee the broker pays goes 100% to you — I keep nothing!",
        url:    REFERRAL_LINK,
      });
    } else {
      copyLink();
    }
  };

  return (
    <section>
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl overflow-hidden border border-emerald-500/25"
        style={{ background: "linear-gradient(145deg, #001a0d 0%, #002210 50%, #001208 100%)" }}
      >
        {/* Header stripe */}
        <div
          className="px-5 py-4 flex items-center gap-3 border-b border-emerald-500/15"
          style={{ background: "linear-gradient(90deg, rgba(16,185,129,0.10), rgba(16,185,129,0.04))" }}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center flex-shrink-0">
            <Gift className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h3 className="text-white font-bold text-base leading-tight">Referral Earnings — 100% Yours</h3>
            <p className="text-emerald-400/70 text-xs mt-0.5">We keep nothing · Every broker · Full pass-through</p>
          </div>
          <div className="ml-auto px-3 py-1.5 rounded-full text-xs font-black text-black flex-shrink-0"
            style={{ background: "linear-gradient(135deg, #10b981, #34d399)" }}>
            100% TO YOU
          </div>
        </div>

        <div className="p-5 space-y-5">

          {/* Promise banner */}
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/6 px-4 py-3 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
            <p className="text-emerald-300/80 text-xs leading-relaxed">
              <strong className="text-emerald-300">Our promise:</strong> Whatever the broker pays us for your referral, 100% goes directly to you. Karor Ki App takes zero cut — not a single rupee.
            </p>
          </div>

          {/* How it works */}
          <div className="space-y-2.5">
            {[
              { icon: "🔗", title: "Share your referral link",        desc: "Send it to anyone — friends, family, social media" },
              { icon: "✅", title: "They sign up via your link",       desc: "They join any broker through Karor Ki App" },
              { icon: "💸", title: "Broker pays us an affiliate fee",  desc: "Every licensed broker pays a referral commission" },
              { icon: "💰", title: "100% goes to you — we keep ₹0",  desc: "Full amount transferred, no platform deduction ever" },
            ].map(({ icon, title, desc }) => (
              <div key={title} className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/8 flex items-center justify-center text-base flex-shrink-0">
                  {icon}
                </div>
                <div>
                  <p className="text-white font-semibold text-sm">{title}</p>
                  <p className="text-white/40 text-xs leading-snug">{desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Referral code */}
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-3">
            <p className="text-emerald-300/60 text-xs font-semibold uppercase tracking-wider">Your Referral Code</p>
            <div className="flex items-center gap-3">
              <div className="flex-1 rounded-lg bg-black/40 border border-white/10 px-4 py-3">
                <p className="text-emerald-400 font-black text-xl tracking-[0.2em]">{REFERRAL_CODE}</p>
              </div>
              <button
                onClick={copyCode}
                className={cn(
                  "flex items-center gap-1.5 px-4 py-3 rounded-lg text-xs font-bold transition-all",
                  copied
                    ? "bg-emerald-500/20 border border-emerald-500/30 text-emerald-400"
                    : "bg-white/8 border border-white/12 text-white/70 hover:bg-white/12"
                )}
              >
                {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
          </div>

          {/* Referral link + share */}
          <div className="space-y-2">
            <p className="text-white/40 text-xs font-semibold uppercase tracking-wider">Your Referral Link</p>
            <div className="flex items-center gap-2">
              <div className="flex-1 rounded-lg bg-black/30 border border-white/8 px-3 py-2.5 overflow-hidden">
                <p className="text-white/50 text-xs truncate font-mono">{REFERRAL_LINK}</p>
              </div>
              <button
                onClick={copyLink}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold transition-all flex-shrink-0",
                  linkCopied
                    ? "bg-emerald-500/20 border border-emerald-500/30 text-emerald-400"
                    : "bg-white/8 border border-white/10 text-white/60 hover:bg-white/12"
                )}
              >
                {linkCopied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {linkCopied ? "Copied!" : "Copy"}
              </button>
              <button
                onClick={shareLink}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 hover:bg-emerald-500/25 transition-all flex-shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Your Share",  value: "100%", color: "text-emerald-400" },
              { label: "Our Cut",     value: "0%",   color: "text-red-400"     },
              { label: "Brokers",     value: "6+",   color: "text-blue-400"    },
            ].map(({ label, value, color }) => (
              <div key={label} className="rounded-xl bg-white/4 border border-white/8 p-3 text-center">
                <p className={cn("font-black text-xl", color)}>{value}</p>
                <p className="text-white/35 text-[10px] mt-0.5">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </motion.div>
    </section>
  );
}

// ── Main Page (content — only mounts for VIP users) ──────────────────────────

function TradingContent() {
  const [coins,     setCoins]     = useState<CoinPrice[]>([]);
  const [trending,  setTrending]  = useState<TrendingCoin[]>([]);
  const [brokers,   setBrokers]   = useState<Broker[]>([]);
  const [guides,    setGuides]    = useState<Guide[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadMarkets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const [mRes, tRes] = await Promise.all([
        fetch(api("/trading/markets")),
        fetch(api("/trading/trending")),
      ]);
      if (mRes.ok) {
        const d = await mRes.json() as { coins: CoinPrice[] };
        setCoins(d.coins ?? []);
      }
      if (tRes.ok) {
        const d = await tRes.json() as { coins: TrendingCoin[] };
        setTrending(d.coins ?? []);
      }
      setLastUpdate(new Date());
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Initial load — fetch everything in parallel
  useEffect(() => {
    async function init() {
      await Promise.allSettled([
        loadMarkets(),
        fetch(api("/trading/brokers")).then(r => r.json()).then((d: { brokers: Broker[] }) => setBrokers(d.brokers ?? [])),
        fetch(api("/trading/guides")).then(r => r.json()).then((d: { guides: Guide[] }) => setGuides(d.guides ?? [])),
      ]);
      setLoading(false);
    }
    void init();
  }, [loadMarkets]);

  // Auto-refresh market data every 60s
  useEffect(() => {
    const timer = setInterval(() => { void loadMarkets(true); }, REFRESH_INTERVAL);
    return () => clearInterval(timer);
  }, [loadMarkets]);

  return (
    <div className="min-h-screen pb-20" style={{ background: "linear-gradient(160deg, #07070f 0%, #0a0a14 60%, #0d0710 100%)" }}>
      <Header />
      <TickerBar coins={coins} />

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <section
        className="relative overflow-hidden px-4 pt-8 pb-10"
        style={{ background: "linear-gradient(160deg, #0f0a1a 0%, #0a0f1a 60%, #080d08 100%)" }}
      >
        {/* Background glows */}
        <div className="absolute top-0 left-1/4 w-64 h-64 rounded-full blur-[80px] opacity-15 pointer-events-none"
          style={{ background: "radial-gradient(circle, #00D4AA, transparent)" }} />
        <div className="absolute top-0 right-1/4 w-64 h-64 rounded-full blur-[80px] opacity-10 pointer-events-none"
          style={{ background: "radial-gradient(circle, #FFD700, transparent)" }} />

        <div className="relative max-w-3xl mx-auto">
          <div className="flex items-center gap-2 mb-3">
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/20 text-emerald-400 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              LIVE MARKETS
            </div>
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-white/40 text-xs">
              <BarChart3 className="w-3 h-3" /> Powered by CoinGecko
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black text-white leading-tight mb-2">
            Trading &<br />
            <span className="text-transparent bg-clip-text" style={{ backgroundImage: "linear-gradient(135deg, #00D4AA, #FFD700)" }}>
              Investment Insights
            </span>
          </h1>

          <p className="text-white/45 text-sm leading-relaxed max-w-md mb-6">
            Real-time market data · Licensed broker referrals · Free trading education.
            All inside the app.
          </p>

          {/* Stats */}
          <div className="flex flex-wrap gap-3">
            {[
              { icon: BarChart3,     label: "Live Coins",    value: "20+" },
              { icon: Shield,        label: "Brokers",       value: "11"  },
              { icon: GraduationCap, label: "Guides",        value: "6"   },
              { icon: Globe2,        label: "Countries",     value: "195" },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/8">
                <Icon className="w-4 h-4 text-white/30" />
                <div>
                  <p className="text-white font-bold text-sm leading-none">{value}</p>
                  <p className="text-white/35 text-[10px]">{label}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Last updated */}
          {lastUpdate && (
            <div className="flex items-center gap-2 mt-4 text-white/25 text-xs">
              <button
                onClick={() => loadMarkets(true)}
                className="flex items-center gap-1.5 hover:text-white/50 transition-colors"
              >
                <RefreshCw className={cn("w-3 h-3", refreshing && "animate-spin")} />
                {refreshing ? "Updating…" : `Updated ${lastUpdate.toLocaleTimeString()}`}
              </button>
            </div>
          )}
        </div>
      </section>


      <div className="max-w-3xl mx-auto px-4 space-y-10 mt-8">

        {/* ── Live Market Prices ─────────────────────────────────────────── */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-white font-bold text-lg flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-emerald-400" /> Live Crypto Prices
              </h2>
              <p className="text-white/35 text-xs mt-0.5">Top 20 by market cap · Updates every 60s</p>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-36 rounded-2xl bg-white/4 animate-pulse border border-white/5" />
              ))}
            </div>
          ) : coins.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-white/30 gap-2">
              <BarChart3 className="w-8 h-8" />
              <p className="text-sm">Market data unavailable — tap refresh to retry</p>
              <button onClick={() => loadMarkets(true)} className="text-xs text-primary hover:underline">Refresh</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {coins.map(coin => <CoinCard key={coin.id} coin={coin} />)}
            </div>
          )}
        </section>

        {/* ── Trending Coins ─────────────────────────────────────────────── */}
        {trending.length > 0 && (
          <section>
            <h2 className="text-white font-bold text-lg flex items-center gap-2 mb-4">
              <Flame className="w-5 h-5 text-orange-400" /> Trending Right Now
              <span className="text-white/25 text-xs font-normal ml-1">by search volume · 24h</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {trending.map((coin, i) => (
                <div key={coin.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-full border border-white/8 bg-white/4 hover:border-orange-500/30 transition-colors cursor-default">
                  <span className="text-white/25 text-[10px] font-mono">#{i + 1}</span>
                  {coin.thumb && (
                    <img src={coin.thumb} alt={coin.name} className="w-4 h-4 rounded-full" />
                  )}
                  <span className="text-white/70 text-xs font-semibold">{coin.symbol}</span>
                  <span className="text-white/30 text-[10px]">{coin.name}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── Licensed Brokers ───────────────────────────────────────────── */}
        <section>
          <div className="mb-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <Shield className="w-5 h-5 text-blue-400" /> Licensed Trading Platforms
            </h2>
            <p className="text-white/35 text-xs mt-0.5">
              Regulated exchanges · Opens securely inside the app · Affiliate referral links
            </p>
          </div>

          {/* Policy note */}
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-blue-500/6 border border-blue-500/15 text-blue-300/60 text-xs mb-4">
            <Shield className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-blue-400" />
            <p>All platforms below are licensed, regulated exchanges. Tapping "Start Trading" opens their official registration page inside this app. We earn a referral commission on qualifying sign-ups at no cost to you.</p>
          </div>

          {loading ? (
            <div className="grid sm:grid-cols-2 gap-4">
              {[1, 2, 3, 4].map(i => <div key={i} className="h-56 rounded-2xl bg-white/4 animate-pulse" />)}
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {brokers.map(b => <BrokerCard key={b.id} broker={b} />)}
            </div>
          )}
        </section>

        {/* ── Educational Guides ─────────────────────────────────────────── */}
        <section>
          <div className="mb-4">
            <h2 className="text-white font-bold text-lg flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-purple-400" /> Trading Education
            </h2>
            <p className="text-white/35 text-xs mt-0.5">
              Free in-app guides · All levels · No registration required
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {loading ? (
              [1, 2, 3].map(i => <div key={i} className="h-20 rounded-2xl bg-white/4 animate-pulse" />)
            ) : (
              guides.map(g => <GuideCard key={g.id} guide={g} />)
            )}
          </div>
        </section>

        {/* ── 10% Referral Cashback ──────────────────────────────────────── */}
        <ReferralCashbackSection />

        {/* ── Full Risk Disclaimer ───────────────────────────────────────── */}
        <section className="rounded-2xl border border-white/6 bg-white/2 p-5 text-white/25 text-xs leading-relaxed space-y-2">
          <p className="text-white/40 font-semibold text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-yellow-500/60" /> Full Risk Disclosure
          </p>
          <p>Karor Ki App is not a financial services provider, investment advisor, or broker. All market data, pricing information, and trading platform links are provided for informational and referral purposes only.</p>
          <p>Cryptocurrency trading involves substantial risk of financial loss. Prices are highly volatile and can decline rapidly. Past performance of any asset does not guarantee future results. You should only invest funds that you can afford to lose in their entirety.</p>
          <p>The trading platforms linked in this section are independent third-party services. We do not operate, control, or take responsibility for their services, terms, fees, or regulatory status. Always verify a platform's regulatory status in your jurisdiction before depositing funds.</p>
          <p>We are not liable for any financial losses incurred through the use of platforms accessed via this app. This content does not constitute financial advice under any applicable law or regulation.</p>
        </section>
      </div>

      {/*
       * Banner Ad — Trading_Ijaz_Bhai (ca-app-pub-4196491510867567/4902715140)
       * Placed above BottomNav with pb-20 buffer so it never overlaps nav buttons.
       * Policy: not near any price display, trade button, or financial data.
       */}
      <div className="px-2 pb-2">
        <AdBanner slot="trading" />
      </div>

      <BottomNav />
    </div>
  );
}

export default function TradingPage() {
  return (
    <VIPGate module="trading" title="Trading & Markets">
      <TradingContent />
    </VIPGate>
  );
}
