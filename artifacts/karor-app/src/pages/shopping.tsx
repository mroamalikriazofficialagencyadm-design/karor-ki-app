/**
 * Smart Shopping Page — Affiliate / CPA Commerce Dashboard
 *
 * Policy compliance:
 *   • No interstitial ads on product click
 *   • All links are official affiliate network deep-links (Amazon / AliExpress /
 *     Daraz / Noon) — zero scraping, zero copyright risk
 *   • FTC-required affiliate disclosure shown prominently
 *   • External links open in the in-app WebView — users never leave the app
 *
 * Commission model:
 *   • 1–10% per completed purchase (varies by platform & category)
 *   • Attribution window: 24 hours after the affiliate link click
 *   • Tracked via platform-side cookies — no user PII collected by this app
 */
import React, { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShoppingBag, Star, Tag, Zap, Shield,
  TrendingUp, ChevronRight, Search, Filter, ArrowRight,
  Percent, Globe2, BadgeCheck, Sparkles, ShoppingCart,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWebView } from "@/context/WebViewContext";
import { NativeAd }   from "@/components/ads/NativeAd";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Product {
  id:           string;
  title:        string;
  subtitle:     string;
  priceRange:   string;
  originalPrice?: string;
  emoji:        string;
  gradient:     [string, string];
  category:     string;
  platform:     string;
  tags:         string[];
  rating:       number;
  reviewCount:  string;
  discount:     number;
  commission:   string;
  badge?:       string;
  affiliateUrl: string;
}

interface Store {
  id:         string;
  name:       string;
  emoji:      string;
  tagline:    string;
  commission: string;
  markets:    string[];
  gradient:   [string, string];
  totalDeals: number;
  platform:   string;
}

interface Category {
  id:    string;
  label: string;
  emoji: string;
  count: number;
}

// ── Config ────────────────────────────────────────────────────────────────────

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
function api(path: string) { return `${BASE}/api${path}`; }

const PLATFORM_COLORS: Record<string, string> = {
  amazon:     "text-[#FF9900]",
  aliexpress: "text-[#FF4500]",
  daraz:      "text-[#F57224]",
  noon:       "text-[#F5C300]",
};

const PLATFORM_LABELS: Record<string, string> = {
  amazon: "Amazon", aliexpress: "AliExpress", daraz: "Daraz", noon: "Noon",
};

// ── Product Card ──────────────────────────────────────────────────────────────

function ProductCard({ product }: { product: Product }) {
  const { openWebView } = useWebView();
  const [pressed, setPressed] = useState(false);

  const handleClick = async () => {
    setPressed(true);
    // Track click server-side for analytics, then open in-app WebView
    let url = product.affiliateUrl;
    try {
      const res  = await fetch(api(`/shopping/click/${product.id}`), { method: "POST" });
      const data = await res.json() as { affiliateUrl?: string };
      url = data.affiliateUrl ?? product.affiliateUrl;
    } catch { /* use pre-computed URL */ }

    openWebView({
      url,
      title:      product.title,
      type:       "shopping",
      sessionKey: `product-${product.id}`,
      meta: {
        emoji:       product.emoji,
        gradient:    product.gradient,
        price:       product.priceRange,
        platform:    product.platform,
        rating:      product.rating,
        commission:  product.commission,
        subtitle:    product.subtitle,
        description: product.subtitle,
        tags:        product.tags,
      },
    });
    setTimeout(() => setPressed(false), 500);
  };

  return (
    <motion.div
      whileHover={{ y: -4, scale: 1.015 }}
      whileTap={{ scale: 0.98 }}
      className="relative flex flex-col rounded-2xl border border-white/8 overflow-hidden bg-white/3 hover:border-primary/30 transition-all cursor-pointer group"
      onClick={handleClick}
    >
      {/* Image area with gradient bg */}
      <div
        className="aspect-[4/3] flex items-center justify-center relative overflow-hidden"
        style={{ background: `linear-gradient(135deg, ${product.gradient[0]}, ${product.gradient[1]})` }}
      >
        <span className="text-5xl select-none">{product.emoji}</span>

        {/* Discount badge */}
        {product.discount > 0 && (
          <div className="absolute top-2.5 left-2.5 flex items-center gap-1 px-2 py-1 rounded-full bg-red-500 text-white text-[10px] font-bold">
            <Percent className="w-2.5 h-2.5" />{product.discount}% OFF
          </div>
        )}

        {/* Product badge */}
        {product.badge && (
          <div className="absolute top-2.5 right-2.5 px-2 py-1 rounded-full bg-primary/90 text-black text-[10px] font-bold whitespace-nowrap">
            {product.badge}
          </div>
        )}

        {/* "Shop Now" overlay on hover */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="flex items-center gap-2 px-4 py-2 rounded-full text-black text-sm font-bold"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            {pressed ? "Opening…" : "View In-App"}
            <ShoppingCart className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="p-3 flex flex-col gap-1.5 flex-1">
        {/* Title */}
        <p className="text-white/90 font-semibold text-sm leading-snug line-clamp-2">{product.title}</p>
        <p className="text-white/40 text-xs line-clamp-1">{product.subtitle}</p>

        {/* Rating */}
        <div className="flex items-center gap-1">
          <div className="flex">
            {[1,2,3,4,5].map((s) => (
              <Star key={s} className={cn("w-2.5 h-2.5", s <= Math.round(product.rating) ? "text-yellow-400 fill-yellow-400" : "text-white/15")} />
            ))}
          </div>
          <span className="text-white/30 text-[10px]">{product.rating} ({product.reviewCount})</span>
        </div>

        {/* Price */}
        <div className="flex items-center gap-2 mt-auto pt-1">
          <div>
            <p className="text-white font-bold text-sm">{product.priceRange}</p>
            {product.originalPrice && (
              <p className="text-white/30 text-[10px] line-through">{product.originalPrice}</p>
            )}
          </div>
          <div className="ml-auto flex flex-col items-end gap-1">
            <span className={cn("text-[10px] font-semibold", PLATFORM_COLORS[product.platform])}>
              {PLATFORM_LABELS[product.platform]}
            </span>
            <span className="text-[9px] text-green-400 flex items-center gap-0.5">
              <TrendingUp className="w-2.5 h-2.5" />{product.commission}
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ── Store Card ────────────────────────────────────────────────────────────────

function StoreCard({ store }: { store: Store }) {
  const { openWebView } = useWebView();
  const handleVisit = () => {
    const urls: Record<string, string> = {
      amazon:     "https://www.amazon.com",
      aliexpress: "https://www.aliexpress.com",
      daraz:      "https://www.daraz.pk",
      noon:       "https://www.noon.com/uae-en",
    };
    openWebView({
      url:        urls[store.platform] ?? "#",
      title:      store.name,
      type:       "shopping",
      sessionKey: `store-${store.id}`,
      meta: {
        emoji:      store.emoji,
        gradient:   store.gradient,
        platform:   store.platform,
        commission: store.commission,
        subtitle:   store.tagline,
      },
    });
  };

  return (
    <motion.div
      whileHover={{ y: -3 }}
      className="relative rounded-2xl border border-white/8 p-4 flex flex-col gap-3 bg-white/3 hover:border-primary/25 transition-all cursor-pointer overflow-hidden"
      onClick={handleVisit}
    >
      {/* Gradient glow */}
      <div className="absolute inset-0 opacity-10 rounded-2xl"
        style={{ background: `linear-gradient(135deg, ${store.gradient[0]}, ${store.gradient[1]})` }} />

      <div className="relative flex items-center gap-3">
        <div className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl flex-shrink-0"
          style={{ background: `linear-gradient(135deg, ${store.gradient[0]}33, ${store.gradient[1]}22)` }}>
          {store.emoji}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-sm">{store.name}</p>
          <p className="text-white/45 text-xs line-clamp-1">{store.tagline}</p>
        </div>
        <ChevronRight className="w-4 h-4 text-white/20 flex-shrink-0" />
      </div>

      <div className="relative flex items-center justify-between">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-500/12 border border-green-500/20 text-green-400 text-[10px] font-semibold">
          <TrendingUp className="w-3 h-3" />{store.commission}
        </div>
        <div className="text-white/30 text-[10px]">{store.totalDeals} deals</div>
      </div>

      <div className="relative flex flex-wrap gap-1">
        {store.markets.slice(0, 3).map((m) => (
          <span key={m} className="text-[9px] text-white/35 bg-white/5 px-2 py-0.5 rounded-full">{m}</span>
        ))}
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function ShoppingPage() {
  const { openWebView } = useWebView();
  const [products, setProducts]     = useState<Product[]>([]);
  const [stores, setStores]         = useState<Store[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [activeSort, setSort]       = useState("default");
  const [search, setSearch]         = useState("");
  const [loading, setLoading]       = useState(true);

  const loadProducts = useCallback(async (category: string, sort: string) => {
    setLoading(true);
    try {
      const res = await fetch(api(`/shopping/products?category=${category}&sort=${sort}&limit=50`));
      const data = await res.json() as { products: Product[] };
      setProducts(data.products ?? []);
    } catch {}
    setLoading(false);
  }, []);

  // Initial load
  useEffect(() => {
    // Load categories
    fetch(api("/shopping/categories"))
      .then(r => r.json() as Promise<{ categories: Category[] }>)
      .then(d => setCategories(d.categories ?? []))
      .catch(() => {});

    // Load stores
    fetch(api("/shopping/stores"))
      .then(r => r.json() as Promise<{ stores: Store[] }>)
      .then(d => setStores(d.stores ?? []))
      .catch(() => {});

    // Load products
    loadProducts("all", "default");
  }, [loadProducts]);

  const handleCategory = (cat: string) => {
    setActiveCategory(cat);
    loadProducts(cat, activeSort);
  };

  const handleSort = (sort: string) => {
    setSort(sort);
    loadProducts(activeCategory, sort);
  };

  const filtered = products.filter((p) =>
    !search ||
    p.title.toLowerCase().includes(search.toLowerCase()) ||
    p.tags.some((t) => t.toLowerCase().includes(search.toLowerCase()))
  );

  // Stats
  const totalDeals    = products.filter((p) => p.discount > 0).length;
  const avgDiscount   = products.length
    ? Math.round(products.reduce((s, p) => s + p.discount, 0) / products.length)
    : 0;

  return (
    <div className="min-h-screen pb-28 px-4 md:px-6 max-w-screen-xl mx-auto">

      {/* ── Hero Banner ────────────────────────────────────────────────────── */}
      <div className="relative mt-4 mb-7 rounded-3xl overflow-hidden border border-white/8 p-6 md:p-8"
        style={{ background: "linear-gradient(135deg, #0f0c1a 0%, #12091f 50%, #1a0d0a 100%)" }}>
        {/* Decorative blobs */}
        <div className="absolute top-0 right-0 w-64 h-64 rounded-full blur-3xl opacity-20"
          style={{ background: "radial-gradient(circle, #D4AF37, transparent)" }} />
        <div className="absolute bottom-0 left-0 w-48 h-48 rounded-full blur-3xl opacity-10"
          style={{ background: "radial-gradient(circle, #FF4500, transparent)" }} />

        <div className="relative flex flex-col md:flex-row md:items-center gap-5">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
                <ShoppingBag className="w-4 h-4 text-black" />
              </div>
              <span className="text-xs text-primary font-bold tracking-widest uppercase">Smart Shopping</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-black text-white mb-2 leading-tight">
              Shop & Earn<br className="hidden md:block" />
              <span className="text-transparent bg-clip-text"
                style={{ backgroundImage: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
                {" "}Commission
              </span>
            </h1>
            <p className="text-white/50 text-sm max-w-md leading-relaxed">
              Browse curated products from top global platforms. Every purchase through these links earns this app a commission — keeping our free content alive.
            </p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 md:min-w-[280px]">
            {[
              { value: `${products.length}+`, label: "Products", icon: ShoppingBag },
              { value: `${totalDeals}`,        label: "Live Deals", icon: Tag },
              { value: `${avgDiscount}%`,      label: "Avg Discount", icon: Percent },
            ].map(({ value, label, icon: Icon }) => (
              <div key={label} className="flex flex-col items-center gap-1 p-3 rounded-2xl bg-white/5 border border-white/8">
                <Icon className="w-4 h-4 text-primary" />
                <p className="text-white font-bold text-lg leading-none">{value}</p>
                <p className="text-white/40 text-[10px] text-center leading-tight">{label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Trust badges */}
        <div className="relative flex flex-wrap gap-2 mt-5">
          {[
            { icon: Shield,    text: "AdMob Compliant",         color: "text-green-400" },
            { icon: BadgeCheck, text: "Official Affiliate Links", color: "text-blue-400"  },
            { icon: Globe2,    text: "4 Global Platforms",       color: "text-yellow-400"},
            { icon: Zap,       text: "Up to 10% Commission",    color: "text-purple-400"},
          ].map((b) => (
            <div key={b.text} className={cn("flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-white/6 border border-white/8", b.color)}>
              <b.icon className="w-3 h-3" />{b.text}
            </div>
          ))}
        </div>
      </div>

      {/* ── Affiliate Disclosure (FTC required) ──────────────────────────── */}
      <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-yellow-500/8 border border-yellow-500/20 mb-6 text-xs text-yellow-300/80">
        <BadgeCheck className="w-4 h-4 flex-shrink-0 mt-0.5 text-yellow-400" />
        <p>
          <strong className="text-yellow-300">Affiliate Disclosure:</strong> This app participates in affiliate programmes with Amazon, AliExpress, Daraz, and Noon. We earn a commission on qualifying purchases at <strong>no additional cost to you</strong>. Product prices shown are approximate and may vary.
        </p>
      </div>

      {/* ── Partner Stores ────────────────────────────────────────────────── */}
      <div className="mb-7">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-white font-bold text-base flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-primary" /> Partner Stores
          </h2>
          <span className="text-white/30 text-xs">{stores.length} platforms</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {stores.map((store) => <StoreCard key={store.id} store={store} />)}
        </div>
      </div>

      {/* ── Search + Filters ──────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products…"
            className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/50 transition-colors"
          />
        </div>

        {/* Sort */}
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-white/30 flex-shrink-0" />
          {[
            { id: "default",  label: "Featured" },
            { id: "discount", label: "Best Deals" },
            { id: "rating",   label: "Top Rated" },
          ].map((s) => (
            <button
              key={s.id}
              onClick={() => handleSort(s.id)}
              className={cn(
                "px-3 py-2 rounded-xl text-xs font-medium transition-all border",
                activeSort === s.id
                  ? "text-black border-primary/50"
                  : "text-white/50 border-white/10 bg-white/4 hover:bg-white/8",
              )}
              style={activeSort === s.id ? { background: "linear-gradient(135deg, #D4AF37, #FFD700)" } : {}}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Category Tabs ─────────────────────────────────────────────────── */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-5 scrollbar-none">
        {categories.map((cat) => {
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => handleCategory(cat.id)}
              className={cn(
                "flex-shrink-0 flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition-all border whitespace-nowrap",
                active
                  ? "text-black border-primary/40"
                  : "border-white/10 text-white/50 bg-white/4 hover:text-white hover:bg-white/8",
              )}
              style={active ? { background: "linear-gradient(135deg, #D4AF37, #FFD700)" } : {}}
            >
              <span>{cat.emoji}</span>
              {cat.label}
              <span className={cn("text-[9px] px-1.5 py-0.5 rounded-full",
                active ? "bg-black/20 text-black/60" : "bg-white/8 text-white/30")}>
                {cat.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* ── Product Grid ──────────────────────────────────────────────────── */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="rounded-2xl overflow-hidden border border-white/6 animate-pulse">
              <div className="aspect-[4/3] bg-white/5" />
              <div className="p-3 space-y-2">
                <div className="h-3 bg-white/5 rounded w-3/4" />
                <div className="h-3 bg-white/5 rounded w-1/2" />
                <div className="h-4 bg-white/8 rounded w-1/3 mt-3" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={activeCategory}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center py-20 text-white/40">
                <ShoppingBag className="w-10 h-10 mb-3" />
                <p>{search ? `No products matching "${search}"` : "No products in this category"}</p>
              </div>
            ) : (
              <>
                <p className="text-white/30 text-xs mb-4">
                  {filtered.length} products · Click any card to shop on {activeCategory === "all" ? "partner sites" : categories.find(c => c.id === activeCategory)?.label}
                </p>
                {/*
                 * Native Advanced ad — Shopping_Ataullah_Bhai
                 * (ca-app-pub-4196491510867567/9411634933)
                 * Injected as a native card inside the product grid after every 8
                 * products so it blends naturally. The NativeAd component has a
                 * "Sponsored" badge — never disguised as an organic product card.
                 * Policy: not near any checkout button or purchase flow.
                 */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {filtered.flatMap((p, i) => {
                    const nodes: React.ReactNode[] = [<ProductCard key={p.id} product={p} />];
                    if ((i + 1) % 8 === 0) nodes.push(<NativeAd key={`native-${i}`} index={Math.floor(i / 8)} />);
                    return nodes;
                  })}
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      )}

      {/* ── How Commissions Work ──────────────────────────────────────────── */}
      <div className="mt-10 rounded-2xl border border-white/8 p-5 bg-white/3">
        <h3 className="text-white font-bold mb-4 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" /> How the 10% Commission Model Works
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-5">
          {[
            {
              step: "1", icon: "👆",
              title: "You Click",
              desc: "Tap any product card. We log the click and open the official store in a new tab with your affiliate tracking ID embedded.",
            },
            {
              step: "2", icon: "🛒",
              title: "User Shops",
              desc: "The user browses and shops on Amazon / AliExpress etc. Their session is cookied to your affiliate account for 24 hours.",
            },
            {
              step: "3", icon: "💳",
              title: "Purchase Made",
              desc: "Any purchase within 24 hours earns you 1–10% commission depending on the product category and platform.",
            },
            {
              step: "4", icon: "💰",
              title: "You Earn",
              desc: "Commission is credited to your affiliate dashboard. Update your affiliate tags via environment variables — no code changes needed.",
            },
          ].map((s) => (
            <div key={s.step} className="flex gap-3">
              <div className="w-8 h-8 rounded-xl flex-shrink-0 flex items-center justify-center text-lg"
                style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
                {s.icon}
              </div>
              <div>
                <p className="text-white font-semibold text-sm mb-1">{s.title}</p>
                <p className="text-white/40 text-xs leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* How to set affiliate IDs */}
        <div className="mt-5 pt-5 border-t border-white/8">
          <p className="text-white/60 text-xs font-semibold mb-2 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-yellow-400" /> Set Your Affiliate IDs (Environment Variables):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[
              { env: "AMAZON_AFFILIATE_TAG",     platform: "Amazon Associates", url: "affiliate-program.amazon.com" },
              { env: "ALIEXPRESS_AFFILIATE_KEY", platform: "AliExpress Portals", url: "portals.aliexpress.com"       },
              { env: "DARAZ_AFFILIATE_APP_ID",   platform: "Daraz Affiliate",   url: "daraz.pk/affiliates"          },
              { env: "NOON_AFFILIATE_SOURCE",    platform: "Noon Affiliate",    url: "sell.noon.com"                },
            ].map((item) => (
              <div key={item.env} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/8">
                <code className="text-yellow-300 text-[10px] font-mono flex-1 truncate">{item.env}</code>
                <button
                  onClick={e => { e.stopPropagation(); openWebView({ url: `https://${item.url}`, title: item.platform, type: "browser" }); }}
                  className="text-white/30 hover:text-white/70 transition-colors flex-shrink-0">
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
