/**
 * Market Hub — consolidated gateway for Shopping, Trading & Books.
 *
 * Three tabs in one place so users never need to hunt through the sidebar.
 * Each tab shows a rich feature card with highlights, then links into the
 * full dedicated page.
 */
import { useState } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShoppingBag, TrendingUp, BookOpen,
  ChevronRight, Star, Shield, Zap,
  BarChart3, Globe2, Sparkles, GraduationCap,
  Tag, BadgeCheck, Flame, ArrowRight,
} from "lucide-react";
import { Shell } from "@/components/layout/Shell";
import { cn } from "@/lib/utils";

// ── Tab config ────────────────────────────────────────────────────────────────

const TABS = [
  { id: "shopping", label: "Shopping",  Icon: ShoppingBag, emoji: "🛍️" },
  { id: "trading",  label: "Trading",   Icon: TrendingUp,  emoji: "📈" },
  { id: "books",    label: "Books",     Icon: BookOpen,    emoji: "📚" },
] as const;

type TabId = typeof TABS[number]["id"];

// ── Shopping panel ────────────────────────────────────────────────────────────

function ShoppingPanel() {
  return (
    <div className="space-y-5">
      {/* Hero card */}
      <div className="relative rounded-2xl overflow-hidden p-6"
        style={{ background: "linear-gradient(135deg,#1a0d00 0%,#2a1800 60%,#3a2000 100%)" }}>
        <div className="absolute inset-0 opacity-10"
          style={{ backgroundImage: "radial-gradient(circle at 80% 20%,#f59e0b 0%,transparent 50%)" }} />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-3">
            <ShoppingBag className="w-5 h-5 text-yellow-400" />
            <span className="text-yellow-400 text-xs font-bold tracking-widest uppercase">Affiliate Marketplace</span>
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Smart Shopping</h2>
          <p className="text-white/55 text-sm leading-relaxed mb-5">
            Curated deals from Amazon, AliExpress, Daraz & Noon — all vetted,
            NSFW-free, with affiliate discounts you won't find elsewhere.
          </p>
          <Link href="/shopping">
            <button className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-black transition-all active:scale-95"
              style={{ background: "linear-gradient(135deg,#f59e0b,#d97706)" }}>
              Browse Products <ChevronRight className="w-4 h-4" />
            </button>
          </Link>
        </div>
      </div>

      {/* Feature highlights */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { Icon: Tag,       label: "Best Prices",    desc: "Daily deal alerts",      color: "text-yellow-400" },
          { Icon: Shield,    label: "Safe Links",     desc: "Verified affiliate URLs", color: "text-green-400"  },
          { Icon: Globe2,    label: "195 Countries",  desc: "Global platforms",        color: "text-blue-400"   },
          { Icon: BadgeCheck,label: "FTC Compliant",  desc: "Full disclosure shown",   color: "text-purple-400" },
        ].map(({ Icon, label, desc, color }) => (
          <div key={label}
            className="rounded-xl border border-white/8 bg-white/3 p-4 flex flex-col gap-1.5">
            <Icon className={cn("w-4 h-4", color)} />
            <p className="text-white text-xs font-semibold">{label}</p>
            <p className="text-white/40 text-[10px]">{desc}</p>
          </div>
        ))}
      </div>

      {/* Categories strip */}
      <div>
        <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2.5">Top Categories</p>
        <div className="flex flex-wrap gap-2">
          {["📱 Electronics","👗 Fashion","🏠 Home","💄 Beauty","📦 More deals"].map(cat => (
            <Link key={cat} href="/shopping">
              <span className="px-3 py-1.5 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-yellow-300/70 text-xs font-medium cursor-pointer hover:bg-yellow-500/20 transition-colors">
                {cat}
              </span>
            </Link>
          ))}
        </div>
      </div>

      <Link href="/shopping">
        <div className="flex items-center justify-between p-4 rounded-xl border border-yellow-500/20 bg-yellow-500/5 cursor-pointer hover:bg-yellow-500/10 transition-colors">
          <span className="text-yellow-300 text-sm font-semibold">Open Full Store →</span>
          <ArrowRight className="w-4 h-4 text-yellow-400" />
        </div>
      </Link>
    </div>
  );
}

// ── Trading panel ─────────────────────────────────────────────────────────────

function TradingPanel() {
  return (
    <div className="space-y-5">
      {/* Hero card */}
      <div className="relative rounded-2xl overflow-hidden p-6"
        style={{ background: "linear-gradient(135deg,#001a0a 0%,#002a14 60%,#003a1e 100%)" }}>
        <div className="absolute inset-0 opacity-10"
          style={{ backgroundImage: "radial-gradient(circle at 80% 20%,#10b981 0%,transparent 50%)" }} />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-5 h-5 text-emerald-400" />
            <span className="text-emerald-400 text-xs font-bold tracking-widest uppercase">Crypto & Finance</span>
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Trading Hub</h2>
          <p className="text-white/55 text-sm leading-relaxed mb-5">
            Live crypto prices (60s refresh), trending coins, licensed broker
            portals, and educational guides — all for information only.
          </p>
          <Link href="/trading">
            <button className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-black transition-all active:scale-95"
              style={{ background: "linear-gradient(135deg,#10b981,#059669)" }}>
              Open Trading Hub <ChevronRight className="w-4 h-4" />
            </button>
          </Link>
        </div>
      </div>

      {/* Stats cards */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { Icon: Flame,    label: "Live Prices",    desc: "BTC · ETH · BNB · more", color: "text-orange-400" },
          { Icon: Shield,   label: "Not Financial Advice", desc: "Info only — always disclosed", color: "text-yellow-400" },
          { Icon: Zap,      label: "60s Refresh",    desc: "CoinGecko public API",    color: "text-emerald-400" },
          { Icon: Star,     label: "Top Brokers",    desc: "Licensed referral links",  color: "text-blue-400"   },
        ].map(({ Icon, label, desc, color }) => (
          <div key={label}
            className="rounded-xl border border-white/8 bg-white/3 p-4 flex flex-col gap-1.5">
            <Icon className={cn("w-4 h-4", color)} />
            <p className="text-white text-xs font-semibold">{label}</p>
            <p className="text-white/40 text-[10px]">{desc}</p>
          </div>
        ))}
      </div>

      {/* Coin strip */}
      <div>
        <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2.5">Tracked Assets</p>
        <div className="flex flex-wrap gap-2">
          {["₿ Bitcoin","Ξ Ethereum","BNB","SOL","XRP","ADA","DOGE"].map(coin => (
            <Link key={coin} href="/trading">
              <span className="px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300/70 text-xs font-medium cursor-pointer hover:bg-emerald-500/20 transition-colors">
                {coin}
              </span>
            </Link>
          ))}
        </div>
      </div>

      <Link href="/trading">
        <div className="flex items-center justify-between p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 cursor-pointer hover:bg-emerald-500/10 transition-colors">
          <span className="text-emerald-300 text-sm font-semibold">Open Trading Page →</span>
          <ArrowRight className="w-4 h-4 text-emerald-400" />
        </div>
      </Link>
    </div>
  );
}

// ── Books panel ───────────────────────────────────────────────────────────────

function BooksPanel() {
  return (
    <div className="space-y-5">
      {/* Hero card */}
      <div className="relative rounded-2xl overflow-hidden p-6"
        style={{ background: "linear-gradient(135deg,#0d0a1f 0%,#160f30 60%,#1e1440 100%)" }}>
        <div className="absolute inset-0 opacity-10"
          style={{ backgroundImage: "radial-gradient(circle at 80% 20%,#8b5cf6 0%,transparent 50%)" }} />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-3">
            <GraduationCap className="w-5 h-5 text-purple-400" />
            <span className="text-purple-400 text-xs font-bold tracking-widest uppercase">Free Library</span>
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Books Collection</h2>
          <p className="text-white/55 text-sm leading-relaxed mb-5">
            70,000+ public-domain e-books via Project Gutenberg, Open Library &
            Google Books. Read free classics directly in-app.
          </p>
          <Link href="/education">
            <button className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-white transition-all active:scale-95"
              style={{ background: "linear-gradient(135deg,#7c3aed,#5b21b6)" }}>
              Browse Library <ChevronRight className="w-4 h-4" />
            </button>
          </Link>
        </div>
      </div>

      {/* Feature cards */}
      <div className="grid grid-cols-2 gap-3">
        {[
          { Icon: BookOpen,   label: "70,000+ Books",  desc: "Public domain classics",  color: "text-purple-400" },
          { Icon: Shield,     label: "Copyright Safe", desc: "Pre-1928 verified",        color: "text-green-400"  },
          { Icon: Sparkles,   label: "In-App Reader",  desc: "No external browser",      color: "text-blue-400"   },
          { Icon: Globe2,     label: "All Languages",  desc: "Global collection",        color: "text-yellow-400" },
        ].map(({ Icon, label, desc, color }) => (
          <div key={label}
            className="rounded-xl border border-white/8 bg-white/3 p-4 flex flex-col gap-1.5">
            <Icon className={cn("w-4 h-4", color)} />
            <p className="text-white text-xs font-semibold">{label}</p>
            <p className="text-white/40 text-[10px]">{desc}</p>
          </div>
        ))}
      </div>

      {/* Genre strip */}
      <div>
        <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2.5">Genres</p>
        <div className="flex flex-wrap gap-2">
          {["📖 Novels","🔬 Science","💻 Tech","📐 Academic","🕌 Islamic","👶 Children"].map(g => (
            <Link key={g} href="/education">
              <span className="px-3 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-300/70 text-xs font-medium cursor-pointer hover:bg-purple-500/20 transition-colors">
                {g}
              </span>
            </Link>
          ))}
        </div>
      </div>

      <Link href="/education">
        <div className="flex items-center justify-between p-4 rounded-xl border border-purple-500/20 bg-purple-500/5 cursor-pointer hover:bg-purple-500/10 transition-colors">
          <span className="text-purple-300 text-sm font-semibold">Open Full Library →</span>
          <ArrowRight className="w-4 h-4 text-purple-400" />
        </div>
      </Link>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function MarketPage() {
  const [activeTab, setActiveTab] = useState<TabId>("shopping");

  const accentColor: Record<TabId, string> = {
    shopping: "#f59e0b",
    trading:  "#10b981",
    books:    "#8b5cf6",
  };

  return (
    <Shell>
      <div className="container mx-auto px-4 py-6 max-w-2xl">

        {/* Page header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-white mb-1">Market & Library</h1>
          <p className="text-white/40 text-sm">Shopping · Trading · Books — all in one place</p>
        </div>

        {/* Tab strip */}
        <div className="flex gap-1 p-1 rounded-2xl bg-white/5 border border-white/8 mb-6">
          {TABS.map(({ id, label, Icon, emoji }) => {
            const isActive = id === activeTab;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-200",
                  isActive
                    ? "text-black shadow-lg"
                    : "text-white/40 hover:text-white/70"
                )}
                style={isActive ? { background: accentColor[id] } : {}}
              >
                <span className="text-base">{emoji}</span>
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
          >
            {activeTab === "shopping" && <ShoppingPanel />}
            {activeTab === "trading"  && <TradingPanel />}
            {activeTab === "books"    && <BooksPanel />}
          </motion.div>
        </AnimatePresence>

      </div>
    </Shell>
  );
}
