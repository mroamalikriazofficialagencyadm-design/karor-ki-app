/**
 * Market Hub — consolidated gateway for Shopping, Trading & Books.
 *
 * Three tabs in one place so users never need to hunt through the sidebar.
 * Each tab shows a rich feature card with highlights, then links into the
 * full dedicated page.
 */
import { Link } from "wouter";
import { motion } from "framer-motion";
import {
  ShoppingBag, TrendingUp, BookOpen,
  ChevronRight, Star, Shield, Zap,
  BarChart3, Globe2, Sparkles, GraduationCap,
  Tag, BadgeCheck, Flame, ArrowRight,
  Brain, Crown, Check, Lock,
  PlayCircle, Heart, Eye, Repeat2,
} from "lucide-react";
import { Shell } from "@/components/layout/Shell";
import { cn } from "@/lib/utils";

// ── Tab config ────────────────────────────────────────────────────────────────

const TABS = [
  { id: "reels",    label: "Reels",    Icon: PlayCircle,  emoji: "🎬" },
  { id: "shopping", label: "Shopping", Icon: ShoppingBag, emoji: "🛍️" },
  { id: "trading",  label: "Trading",  Icon: TrendingUp,  emoji: "📈" },
  { id: "books",    label: "Books",    Icon: BookOpen,    emoji: "📚" },
  { id: "ai",       label: "AI Hub",   Icon: Brain,       emoji: "🤖" },
] as const;

type TabId = typeof TABS[number]["id"];

// ── Reels panel ───────────────────────────────────────────────────────────────

function ReelsPanel() {
  const HIGHLIGHTS = [
    { icon: <PlayCircle className="w-4 h-4" />,  label: "Short-form videos",  desc: "Vertical clips from creators worldwide"  },
    { icon: <Globe2 className="w-4 h-4" />,      label: "195 Nations",         desc: "Localised content in your language"      },
    { icon: <Shield className="w-4 h-4" />,      label: "100% Safe",           desc: "Strict NSFW filter on every reel"        },
    { icon: <Flame className="w-4 h-4" />,       label: "Trending Now",        desc: "Real-time top clips by region"           },
    { icon: <Heart className="w-4 h-4" />,       label: "Like & Engage",       desc: "React to content you love"              },
    { icon: <Eye className="w-4 h-4" />,         label: "Auto-Play Feed",      desc: "Seamless infinite scroll experience"     },
  ];

  const CATEGORIES = [
    { label: "Funny 😂",      color: "bg-yellow-500/15 text-yellow-300  border-yellow-500/20" },
    { label: "Sports ⚽",     color: "bg-green-500/15  text-green-300   border-green-500/20"  },
    { label: "Music 🎵",      color: "bg-pink-500/15   text-pink-300    border-pink-500/20"   },
    { label: "News 📰",       color: "bg-blue-500/15   text-blue-300    border-blue-500/20"   },
    { label: "Tech 💻",       color: "bg-cyan-500/15   text-cyan-300    border-cyan-500/20"   },
    { label: "Food 🍔",       color: "bg-orange-500/15 text-orange-300  border-orange-500/20" },
    { label: "Travel ✈️",    color: "bg-purple-500/15 text-purple-300  border-purple-500/20" },
    { label: "Science 🔬",    color: "bg-indigo-500/15 text-indigo-300  border-indigo-500/20" },
  ];

  return (
    <div className="space-y-5">

      {/* Hero card */}
      <div className="relative rounded-2xl overflow-hidden p-6"
        style={{ background: "linear-gradient(135deg,#1a0005 0%,#200010 60%,#100020 100%)" }}>
        <div className="absolute inset-0 opacity-20 pointer-events-none"
          style={{ backgroundImage: "radial-gradient(circle at 20% 50%, #ef4444 0%, transparent 55%), radial-gradient(circle at 80% 30%, #a855f7 0%, transparent 50%)" }} />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-3">
            <PlayCircle className="w-5 h-5 text-red-400" />
            <span className="text-red-400 text-xs font-bold tracking-widest uppercase">Short Video Feed</span>
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">Reels</h2>
          <p className="text-white/55 text-sm leading-relaxed mb-5">
            Swipe through endless short clips curated from 195 nations —
            auto-detected to your region, language, and interests.
            Every reel passes our strict NSFW filter.
          </p>
          <Link href="/reels">
            <button className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-white transition-all active:scale-95"
              style={{ background: "linear-gradient(135deg,#ef4444,#dc2626)" }}>
              <PlayCircle className="w-4 h-4" /> Browse Reels
            </button>
          </Link>
        </div>
      </div>

      {/* Feature grid */}
      <div>
        <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2.5">✨ Features</p>
        <div className="grid grid-cols-2 gap-2.5">
          {HIGHLIGHTS.map(h => (
            <div key={h.label} className="flex items-start gap-3 p-3.5 rounded-xl border border-white/8 bg-white/3">
              <div className="w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/20 flex items-center justify-center flex-shrink-0 text-red-400">
                {h.icon}
              </div>
              <div className="min-w-0">
                <p className="text-white text-xs font-bold leading-tight">{h.label}</p>
                <p className="text-white/35 text-[10px] mt-0.5 leading-tight">{h.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Category pills */}
      <div>
        <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2.5">🔥 Browse by Category</p>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map(c => (
            <Link key={c.label} href="/reels">
              <span className={cn(
                "inline-flex items-center px-3 py-1.5 rounded-full border text-xs font-semibold cursor-pointer hover:opacity-80 transition-opacity",
                c.color,
              )}>
                {c.label}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { value: "195",  label: "Countries",  icon: "🌍" },
          { value: "∞",    label: "Daily Reels", icon: "🎬" },
          { value: "0",    label: "NSFW clips",  icon: "🛡️" },
        ].map(s => (
          <div key={s.label} className="rounded-xl border border-white/8 bg-white/3 p-3 text-center">
            <p className="text-xl mb-0.5">{s.icon}</p>
            <p className="text-white font-black text-sm">{s.value}</p>
            <p className="text-white/35 text-[9px]">{s.label}</p>
          </div>
        ))}
      </div>

      {/* CTA strip */}
      <Link href="/reels">
        <div className="flex items-center justify-between p-4 rounded-xl border border-red-500/25 bg-red-500/8 cursor-pointer hover:bg-red-500/15 transition-colors">
          <div className="flex items-center gap-2">
            <Repeat2 className="w-4 h-4 text-red-400" />
            <span className="text-red-300 text-sm font-semibold">Open Reels Feed →</span>
          </div>
          <ArrowRight className="w-4 h-4 text-red-400" />
        </div>
      </Link>

    </div>
  );
}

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

      <Link href="/vip">
        <div className="flex items-center gap-3 p-4 rounded-xl border border-yellow-500/25 bg-gradient-to-r from-yellow-500/8 to-amber-600/5 cursor-pointer hover:bg-yellow-500/12 transition-colors">
          <Crown className="w-5 h-5 text-yellow-400 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-yellow-300 text-xs font-bold">Go Premium · From $10/month</p>
            <p className="text-white/35 text-[10px] mt-0.5">AI Hub · HD Streams · Ad-Free · VIP Badge</p>
          </div>
          <ArrowRight className="w-4 h-4 text-yellow-400 flex-shrink-0" />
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

      <Link href="/vip">
        <div className="flex items-center gap-3 p-4 rounded-xl border border-yellow-500/25 bg-gradient-to-r from-yellow-500/8 to-amber-600/5 cursor-pointer hover:bg-yellow-500/12 transition-colors">
          <Crown className="w-5 h-5 text-yellow-400 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-yellow-300 text-xs font-bold">Go Premium · From $10/month</p>
            <p className="text-white/35 text-[10px] mt-0.5">AI Hub · Premium Analytics · Ad-Free</p>
          </div>
          <ArrowRight className="w-4 h-4 text-yellow-400 flex-shrink-0" />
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

      <Link href="/vip">
        <div className="flex items-center gap-3 p-4 rounded-xl border border-yellow-500/25 bg-gradient-to-r from-yellow-500/8 to-amber-600/5 cursor-pointer hover:bg-yellow-500/12 transition-colors">
          <Crown className="w-5 h-5 text-yellow-400 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-yellow-300 text-xs font-bold">Go Premium · From $10/month</p>
            <p className="text-white/35 text-[10px] mt-0.5">AI Hub · Premium Books · Ad-Free</p>
          </div>
          <ArrowRight className="w-4 h-4 text-yellow-400 flex-shrink-0" />
        </div>
      </Link>
    </div>
  );
}

// ── AI Hub panel ──────────────────────────────────────────────────────────────

const AI_MODELS = [
  { name: "ChatGPT",    emoji: "🤖", by: "OpenAI",     desc: "World's most popular AI chat assistant.",        color: "text-green-400",   bg: "from-green-500/10 to-teal-600/10",    border: "border-green-500/20"   },
  { name: "Gemini",     emoji: "✨", by: "Google",     desc: "Google's multimodal AI — text, images, code.",   color: "text-blue-400",    bg: "from-blue-500/10 to-indigo-600/10",   border: "border-blue-500/20"    },
  { name: "Claude",     emoji: "🌊", by: "Anthropic",  desc: "Safe, helpful, honest long-context AI.",          color: "text-orange-400",  bg: "from-orange-500/10 to-red-600/10",    border: "border-orange-500/20"  },
  { name: "Copilot",    emoji: "🪟", by: "Microsoft",  desc: "AI-powered help for productivity & browsing.",    color: "text-sky-400",     bg: "from-sky-500/10 to-blue-600/10",      border: "border-sky-500/20"     },
  { name: "Perplexity", emoji: "🔍", by: "Perplexity", desc: "Real-time AI search with cited sources.",         color: "text-purple-400",  bg: "from-purple-500/10 to-violet-600/10", border: "border-purple-500/20"  },
  { name: "Grok",       emoji: "⚡", by: "xAI",        desc: "Elon Musk's X platform AI — real-time data.",    color: "text-yellow-400",  bg: "from-yellow-500/10 to-amber-600/10",  border: "border-yellow-500/20"  },
  { name: "DeepSeek",   emoji: "🐳", by: "DeepSeek",   desc: "Open-source reasoning AI, top benchmark scores.", color: "text-cyan-400",    bg: "from-cyan-500/10 to-teal-600/10",     border: "border-cyan-500/20"    },
  { name: "Meta AI",    emoji: "🎯", by: "Meta",       desc: "Built into WhatsApp, Instagram & Facebook.",     color: "text-indigo-400",  bg: "from-indigo-500/10 to-blue-600/10",   border: "border-indigo-500/20"  },
];

function AIHubPanel() {
  return (
    <div className="space-y-5">

      {/* Hero */}
      <div className="relative rounded-2xl overflow-hidden p-6"
        style={{ background: "linear-gradient(135deg, #0d0a1f 0%, #140d2e 60%, #1a0d3a 100%)" }}>
        <div className="absolute inset-0 opacity-15 pointer-events-none"
          style={{ backgroundImage: "radial-gradient(circle at 80% 20%, #6366f1 0%, transparent 55%)" }} />
        <div className="relative z-10">
          <div className="flex items-center gap-2 mb-3">
            <Brain className="w-5 h-5 text-indigo-400" />
            <span className="text-indigo-400 text-xs font-bold tracking-widest uppercase">Premium Feature</span>
          </div>
          <h2 className="text-2xl font-bold text-white mb-2">AI Hub</h2>
          <p className="text-white/55 text-sm leading-relaxed mb-5">
            Access the world's leading AI models — ChatGPT, Gemini, Claude and more —
            all in one place. Premium members get direct one-tap access.
          </p>
          <Link href="/vip">
            <button className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-white transition-all active:scale-95"
              style={{ background: "linear-gradient(135deg, #6366f1, #4f46e5)" }}>
              <Crown className="w-4 h-4 text-yellow-300" /> Unlock AI Hub
            </button>
          </Link>
        </div>
      </div>

      {/* Model list */}
      <div>
        <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2.5">🤖 Available Models</p>
        <div className="flex flex-col gap-2">
          {AI_MODELS.map(m => (
            <Link key={m.name} href="/vip">
              <div className={cn(
                "flex items-center gap-3.5 p-3.5 rounded-xl border bg-gradient-to-r cursor-pointer hover:opacity-80 transition-opacity",
                m.bg, m.border,
              )}>
                <span className="text-2xl flex-shrink-0">{m.emoji}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-white text-sm font-bold">{m.name}</p>
                    <span className={cn("text-[9px] font-semibold", m.color)}>by {m.by}</span>
                  </div>
                  <p className="text-white/40 text-xs truncate">{m.desc}</p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <Lock className="w-3.5 h-3.5 text-white/30" />
                  <span className="text-[10px] text-yellow-400 font-bold">VIP</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Pricing mini-strip */}
      <div>
        <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-2.5">💎 Choose Your Plan</p>
        <div className="grid grid-cols-3 gap-2 mb-3">
          {[
            { label: "Monthly",  price: "$10",  period: "/mo",   badge: "",           borderCls: "border-white/15" },
            { label: "3-Month",  price: "$27",  period: "/3mo",  badge: "POPULAR",    borderCls: "border-yellow-500/40" },
            { label: "Annual",   price: "$105", period: "/yr",   badge: "BEST VALUE", borderCls: "border-emerald-500/40" },
          ].map(p => (
            <Link key={p.label} href="/vip">
              <div className={cn("rounded-xl border p-3 text-center cursor-pointer hover:bg-white/5 transition-colors bg-white/2", p.borderCls)}>
                {p.badge && <p className="text-[8px] font-black tracking-wider text-yellow-400 mb-1">{p.badge}</p>}
                <p className="text-white font-black text-xl leading-none">{p.price}</p>
                <p className="text-white/35 text-[9px] mt-0.5">{p.period}</p>
                <p className="text-white/50 text-[10px] mt-1.5 font-medium">{p.label}</p>
              </div>
            </Link>
          ))}
        </div>
        <Link href="/vip">
          <div className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-gradient-to-r from-yellow-500/15 to-amber-600/10 border border-yellow-500/25 cursor-pointer hover:from-yellow-500/25 transition-colors">
            <Crown className="w-4 h-4 text-yellow-400" />
            <span className="text-yellow-300 text-sm font-bold">Get Premium Access →</span>
          </div>
        </Link>
      </div>

      {/* What's included */}
      <div className="rounded-xl border border-white/8 bg-white/2 p-4">
        <p className="text-white/60 text-xs font-bold mb-3">Premium includes everything:</p>
        <div className="grid grid-cols-2 gap-y-2 gap-x-3">
          {[
            "🤖 All 8 AI Models", "📺 HD Streams",
            "🚫 Ad-Free",         "👑 VIP Badge",
            "📞 Unlimited Calls",  "🔒 Priority Support",
          ].map(f => (
            <div key={f} className="flex items-center gap-2 text-white/50 text-xs">
              <Check className="w-3 h-3 text-emerald-400 flex-shrink-0" />
              {f}
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}

// ── Quick-nav cards (only shown inside Market page) ───────────────────────────

const MARKET_SECTIONS = [
  {
    id:       "reels",
    label:    "Reels",
    emoji:    "🎬",
    href:     "/reels",
    desc:     "Short videos",
    accent:   "#ef4444",
    bg:       "from-red-500/15 to-rose-600/10",
    border:   "border-red-500/25",
    text:     "text-red-300",
  },
  {
    id:       "shopping",
    label:    "Shopping",
    emoji:    "🛍️",
    href:     "/shopping",
    desc:     "Deals & products",
    accent:   "#f59e0b",
    bg:       "from-yellow-500/15 to-amber-600/10",
    border:   "border-yellow-500/25",
    text:     "text-yellow-300",
  },
  {
    id:       "trading",
    label:    "Trading",
    emoji:    "📈",
    href:     "/trading",
    desc:     "Crypto & finance",
    accent:   "#10b981",
    bg:       "from-emerald-500/15 to-green-600/10",
    border:   "border-emerald-500/25",
    text:     "text-emerald-300",
  },
  {
    id:       "library",
    label:    "Library",
    emoji:    "📚",
    href:     "/education",
    desc:     "70,000+ books",
    accent:   "#8b5cf6",
    bg:       "from-purple-500/15 to-violet-600/10",
    border:   "border-purple-500/25",
    text:     "text-purple-300",
  },
] as const;

// ── Main page ─────────────────────────────────────────────────────────────────

export default function MarketPage() {
  return (
    <Shell>
      <div className="container mx-auto px-4 py-6 max-w-2xl">

        {/* Page header */}
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-white mb-1">Market & AI Hub</h1>
          <p className="text-white/40 text-sm">Your gateway to content, commerce & AI</p>
        </div>

        {/* ── 4 section cards — embedded inside Market layout ─────────────── */}
        <div className="mb-6">
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-3">
            🧭 Explore Sections
          </p>
          <div className="grid grid-cols-2 gap-3">
            {MARKET_SECTIONS.map(s => (
              <Link key={s.id} href={s.href}>
                <motion.div
                  whileTap={{ scale: 0.96 }}
                  className={cn(
                    "relative rounded-2xl border p-4 cursor-pointer bg-gradient-to-br transition-all hover:brightness-110 active:scale-95",
                    s.bg, s.border,
                  )}
                >
                  {/* Icon */}
                  <div
                    className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl mb-3 shadow-lg"
                    style={{ background: `${s.accent}25`, border: `1px solid ${s.accent}40` }}
                  >
                    {s.emoji}
                  </div>

                  {/* Label + desc */}
                  <p className={cn("text-sm font-bold leading-tight mb-0.5", s.text)}>
                    {s.label}
                  </p>
                  <p className="text-white/40 text-[10px] leading-tight">{s.desc}</p>

                  {/* Arrow */}
                  <ArrowRight
                    className="absolute bottom-3 right-3 w-3.5 h-3.5 opacity-40"
                    style={{ color: s.accent }}
                  />
                </motion.div>
              </Link>
            ))}
          </div>
        </div>

        {/* Divider */}
        <div className="flex items-center gap-3 mb-6">
          <div className="flex-1 h-px bg-white/8" />
          <span className="text-white/20 text-[10px] font-bold tracking-widest uppercase">AI Hub</span>
          <div className="flex-1 h-px bg-white/8" />
        </div>

        {/* AI Hub panel — always visible on the Market page */}
        <AIHubPanel />

      </div>
    </Shell>
  );
}
