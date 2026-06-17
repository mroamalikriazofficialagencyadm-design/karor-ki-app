/**
 * Global Stream — Media Library Browser (Infinite Scroll Edition)
 *
 * Architecture: ZERO server load on video playback.
 * - All video files are served by archive.org / YouTube CDN (via iFrame embed).
 * - This server returns only lightweight JSON metadata (~2 KB per 24 items).
 * - Discovery Algorithm: language-affinity × rating × SIN(id×seed) ordering.
 *
 * Category tabs: All · Movies · Dramas · Short Clips · Live
 * Filters:       Country (195 countries) · Language (auto-detected from country)
 * Search:        Title text search (debounced)
 * Scroll:        IntersectionObserver sentinel — bottomless feed
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Film, Tv, PlaySquare, Radio, Search, Globe, ChevronDown,
  Play, X, SlidersHorizontal, Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocation, Link } from "wouter";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { DesktopSidebar } from "@/components/layout/DesktopSidebar";
import {
  COUNTRY_OPTIONS, LANGUAGE_OPTIONS, getLangForCountry, getLangName, flagEmoji,
} from "@/lib/country-language";
import { useInfiniteCatalog, type CatalogItem, type CatalogFilters } from "@/hooks/useCatalog";

// ── Types ─────────────────────────────────────────────────────────────────────
type TabType = "all" | "movie" | "drama" | "clip" | "live";

// ── Helpers ───────────────────────────────────────────────────────────────────
function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m?.[1] ?? null;
}
function ytThumb(id: string) { return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`; }

function archiveId(url: string): string | null {
  const m = url.match(/archive\.org\/embed\/([^/?#]+)/);
  return m?.[1] ?? null;
}
function archiveThumb(id: string) { return `https://archive.org/services/img/${id}`; }
function fmtDur(s: number) {
  if (s === 0) return "LIVE";
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, "0")}`;
}

const TYPE_LABELS: Record<TabType, string> = {
  all: "All", movie: "Movies", drama: "Dramas", clip: "Short Clips", live: "Live",
};
const TYPE_ICONS: Record<TabType, React.ReactNode> = {
  all:   <Globe className="w-4 h-4" />,
  movie: <Film className="w-4 h-4" />,
  drama: <Tv className="w-4 h-4" />,
  clip:  <PlaySquare className="w-4 h-4" />,
  live:  <Radio className="w-4 h-4" />,
};
const TYPE_BADGE: Record<string, string> = {
  movie: "bg-blue-500/20 text-blue-300 border border-blue-500/20",
  drama: "bg-purple-500/20 text-purple-300 border border-purple-500/20",
  clip:  "bg-emerald-500/20 text-emerald-300 border border-emerald-500/20",
  live:  "bg-red-500/20 text-red-300 border border-red-500/20",
};

// ── Video modal for non-YouTube URLs ─────────────────────────────────────────
function VideoModal({ item, onClose }: { item: CatalogItem; onClose: () => void }) {
  const ytId   = youtubeId(item.videoUrl);
  const archId = archiveId(item.videoUrl);
  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 backdrop-blur-xl p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.92, y: 16 }} animate={{ scale: 1, y: 0 }}
        className="w-full max-w-3xl" onClick={e => e.stopPropagation()}
      >
        <div className="relative w-full bg-black rounded-2xl overflow-hidden shadow-2xl"
          style={{ paddingTop: "56.25%" }}>
          {ytId ? (
            <iframe className="absolute inset-0 w-full h-full"
              src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1`}
              allow="autoplay; fullscreen" allowFullScreen title={item.title} />
          ) : archId ? (
            <iframe className="absolute inset-0 w-full h-full"
              src={`https://archive.org/embed/${archId}?autoplay=1`}
              allow="autoplay; fullscreen" allowFullScreen title={item.title}
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
          ) : (
            <video className="absolute inset-0 w-full h-full" controls autoPlay>
              <source src={item.videoUrl} />
            </video>
          )}
        </div>
        <div className="mt-3 flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-lg leading-tight">{item.title}</p>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium",
                TYPE_BADGE[item.type] ?? "bg-white/10 text-white/60")}>
                {TYPE_LABELS[item.type as TabType]}
              </span>
              <span className="text-white/40 text-xs">{flagEmoji(item.country)} {item.country}</span>
              <span className="text-white/40 text-xs">{getLangName(item.language)}</span>
              {item.year && <span className="text-white/30 text-xs">{item.year}</span>}
              {item.rating && <span className="text-yellow-400/70 text-xs">★ {item.rating}</span>}
            </div>
            {item.description && (
              <p className="text-white/45 text-sm mt-2 line-clamp-2">{item.description}</p>
            )}
            <p className="text-purple-400/80 text-xs font-semibold mt-2 tracking-wide">
              Hosted by Malik Riaz Godra
            </p>
          </div>
          <button onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center flex-shrink-0 transition-colors">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Media card ────────────────────────────────────────────────────────────────
function MediaCard({ item, onClick }: { item: CatalogItem; onClick: () => void }) {
  const ytId  = youtubeId(item.videoUrl);
  const archId = archiveId(item.videoUrl);
  const thumb = item.thumbnailUrl
    ?? (ytId   ? ytThumb(ytId)         : null)
    ?? (archId ? archiveThumb(archId)  : null)
    ?? (item.posterPath ? `https://image.tmdb.org/t/p/w500${item.posterPath}` : null);
  const isLive = item.type === "live";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3, transition: { duration: 0.15 } }}
      className="group cursor-pointer rounded-2xl overflow-hidden bg-white/[0.03] border border-white/8 hover:border-white/18 transition-all duration-200"
      onClick={onClick}
    >
      <div className="relative w-full bg-white/5" style={{ paddingTop: "56.25%" }}>
        {thumb ? (
          <img src={thumb} alt={item.title} loading="lazy"
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-white/5 to-transparent">
            {TYPE_ICONS[item.type as TabType]}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-11 h-11 rounded-full bg-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 scale-75 group-hover:scale-100 transition-all shadow-lg">
            <Play className="w-5 h-5 text-black ml-0.5" fill="currentColor" />
          </div>
        </div>
        {/* Type badge — top left */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-semibold",
            TYPE_BADGE[item.type] ?? "bg-white/10 text-white/60")}>
            {isLive ? "🔴 LIVE" : TYPE_LABELS[item.type as TabType]}
          </span>
        </div>
        {/* Country flag + language — bottom left overlay */}
        <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/70 backdrop-blur-sm rounded-lg px-1.5 py-0.5">
          <span className="text-base leading-none">{flagEmoji(item.country)}</span>
          <span className="text-[10px] text-white/90 font-semibold uppercase tracking-wide">{item.language}</span>
        </div>
        {/* Duration / rating — bottom right */}
        {item.durationSecs != null && (
          <div className="absolute bottom-2 right-2 text-[10px] text-white bg-black/75 px-1.5 py-0.5 rounded-md">
            {fmtDur(item.durationSecs)}
          </div>
        )}
        {item.rating && !item.durationSecs && (
          <div className="absolute bottom-2 right-2 text-[10px] text-yellow-300 bg-black/75 px-1.5 py-0.5 rounded-md">
            ★ {item.rating}
          </div>
        )}
      </div>
      <div className="p-3">
        <p className="text-white text-sm font-semibold leading-snug line-clamp-2">{item.title}</p>
        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
          {item.year && <span className="text-white/30 text-[11px]">{item.year}</span>}
          {item.genre && <span className="text-white/25 text-[10px] truncate max-w-[120px]">{item.genre.split(",")[0]}</span>}
        </div>
      </div>
    </motion.div>
  );
}

// ── Skeleton card ─────────────────────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div className="rounded-2xl bg-white/[0.03] border border-white/8 overflow-hidden animate-pulse">
      <div className="bg-white/5" style={{ paddingTop: "56.25%" }} />
      <div className="p-3 space-y-2">
        <div className="h-4 bg-white/8 rounded-lg w-3/4" />
        <div className="h-3 bg-white/5 rounded-lg w-1/2" />
      </div>
    </div>
  );
}

// ── Country selector ──────────────────────────────────────────────────────────
function CountrySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open,   setOpen]   = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);

  const filtered = search
    ? COUNTRY_OPTIONS.filter(c =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.code.toLowerCase().includes(search.toLowerCase()))
    : COUNTRY_OPTIONS;

  const selected = value ? COUNTRY_OPTIONS.find(c => c.code === value) : null;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white/65 text-sm hover:border-white/20 transition-colors min-w-[148px]"
      >
        <Globe className="w-3.5 h-3.5 text-white/30 flex-shrink-0" />
        <span className="flex-1 text-left truncate">
          {selected ? `${selected.flag} ${selected.name}` : "All Countries"}
        </span>
        <ChevronDown className={cn("w-3.5 h-3.5 text-white/30 flex-shrink-0 transition-transform",
          open && "rotate-180")} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            className="absolute top-full mt-1.5 left-0 z-40 w-64 bg-[#13131f] border border-white/12 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="p-2 border-b border-white/8">
              <input autoFocus value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Search country…"
                className="w-full px-3 py-2 bg-white/5 rounded-xl text-white text-sm placeholder:text-white/25 focus:outline-none border border-white/8 focus:border-purple-500/40" />
            </div>
            <div className="max-h-64 overflow-y-auto">
              <button onClick={() => { onChange(""); setOpen(false); setSearch(""); }}
                className={cn("w-full text-left px-3 py-2.5 text-sm hover:bg-white/6 transition-colors",
                  !value ? "text-white bg-white/5" : "text-white/50")}>
                🌐 All Countries
              </button>
              {filtered.map(c => (
                <button key={c.code} onClick={() => { onChange(c.code); setOpen(false); setSearch(""); }}
                  className={cn("w-full text-left px-3 py-2.5 text-sm hover:bg-white/6 transition-colors flex items-center gap-2",
                    value === c.code ? "text-white bg-white/8" : "text-white/55")}>
                  <span className="text-base">{c.flag}</span>
                  <span className="truncate flex-1">{c.name}</span>
                  <span className="text-white/20 text-[10px]">{c.code}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function MediaBrowsePage() {
  const [, navigate]  = useLocation();
  const [activeTab,   setActiveTab]   = useState<TabType>("all");
  const [country,     setCountry]     = useState("");
  const [language,    setLanguage]    = useState("");
  const [searchQ,     setSearchQ]     = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [selected,    setSelected]    = useState<CatalogItem | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Auto-detect language from selected country
  useEffect(() => {
    if (country) setLanguage(getLangForCountry(country));
    else         setLanguage("");
  }, [country]);

  // Debounce search input → searchQ
  useEffect(() => {
    const t = setTimeout(() => setSearchQ(searchInput), 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Build filters for the catalog hook
  const filters = useMemo<CatalogFilters>(() => ({
    ...(activeTab !== "all" && { type: activeTab }),
    ...(language && { language }),
    ...(country  && { country }),
    ...(searchQ  && { q: searchQ }),
    limit: 24,
  }), [activeTab, language, country, searchQ]);

  const {
    data,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteCatalog(filters);

  // Flatten pages into a single deduplicated list
  const allItems = useMemo(() => {
    const seen = new Set<number>();
    const out: CatalogItem[] = [];
    for (const page of data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item.id)) { seen.add(item.id); out.push(item); }
      }
    }
    return out;
  }, [data]);

  const total = data?.pages[0]?.total ?? 0;

  // IntersectionObserver — fires fetchNextPage when sentinel enters viewport
  const handleIntersect = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
        void fetchNextPage();
      }
    },
    [hasNextPage, isFetchingNextPage, fetchNextPage],
  );

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(handleIntersect, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [handleIntersect]);

  // Live tab auto-refresh
  useEffect(() => {
    if (activeTab !== "live") return;
    const iv = setInterval(() => void fetchNextPage(), 60_000);
    return () => clearInterval(iv);
  }, [activeTab, fetchNextPage]);

  const handleSearch  = (e: React.FormEvent) => { e.preventDefault(); setSearchQ(searchInput); };
  const clearFilters  = () => { setCountry(""); setLanguage(""); setSearchQ(""); setSearchInput(""); };
  const hasFilters    = !!(country || language || searchQ);
  const TABS: TabType[] = ["all", "movie", "drama", "clip", "live"];

  return (
    <div className="min-h-screen bg-[#07070f] flex flex-col">
      <Header />
      <div className="flex flex-1">
        <DesktopSidebar />
        <main className="flex-1 min-w-0 overflow-x-hidden pb-28 lg:pb-10">

          <div className="px-4 pt-5 pb-0">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">Global Stream</h1>
                <p className="text-white/30 text-sm mt-0.5">🎬 Movies · 📺 Dramas · 🎞️ Short Clips · 🔴 Live — 195 Countries</p>
                <div className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-full bg-purple-600/15 border border-purple-500/25">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400 flex-shrink-0" />
                  <span className="text-purple-300 text-[11px] font-semibold tracking-wide">
                    Hosted by Malik Riaz Godra
                  </span>
                </div>
              </div>
              <button
                onClick={() => setShowFilters(v => !v)}
                className={cn(
                  "flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition-all",
                  showFilters
                    ? "bg-purple-600/80 border-purple-500/50 text-white"
                    : "bg-white/5 border-white/10 text-white/50 hover:border-white/20"
                )}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Filters
                {hasFilters && <span className="w-1.5 h-1.5 rounded-full bg-purple-400 inline-block" />}
              </button>
            </div>

            {/* Host banner */}
            <div className="mb-4">
              <div className="relative w-full rounded-t-2xl overflow-hidden border border-b-0 border-yellow-500/20 shadow-[0_0_40px_rgba(212,175,55,0.1)]"
                style={{ background: "#0d0d0d", height: 320 }}>
                <img
                  src={`${import.meta.env.BASE_URL}host-banner.jpg`}
                  alt="Malik Riaz Godra"
                  className="w-full h-full object-contain"
                />
                <div className="absolute inset-0 pointer-events-none"
                  style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.15) 0%, rgba(0,0,0,0.55) 100%)" }} />
                <div className="absolute bottom-4 left-4">
                  <p className="text-white font-black text-xl leading-tight drop-shadow-lg"
                    style={{ textShadow: "0 2px 8px rgba(0,0,0,0.8)" }}>
                    Malik Riaz Godra
                  </p>
                  <p className="text-yellow-400 text-xs font-semibold tracking-widest mt-0.5 drop-shadow"
                    style={{ textShadow: "0 1px 4px rgba(0,0,0,0.8)" }}>
                    Global Stream · 195 Countries
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 px-4 py-3 rounded-b-2xl border border-t-0 border-yellow-500/20 bg-black/60 backdrop-blur-sm">
                <Link href="/reels" className="flex-1">
                  <button className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm text-black transition-all hover:scale-105 active:scale-95"
                    style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)", boxShadow: "0 0 20px rgba(212,175,55,0.4)" }}>
                    <Play className="w-4 h-4 fill-black" />
                    Watch Now
                  </button>
                </Link>
                <Link href="/live" className="flex-1">
                  <button className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-bold text-sm text-white border border-white/15 bg-white/8 hover:bg-white/15 transition-all hover:scale-105 active:scale-95">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    Live TV
                  </button>
                </Link>
              </div>
            </div>

            {/* Search */}
            <form onSubmit={handleSearch} className="relative mb-4">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/25" />
              <input value={searchInput} onChange={e => setSearchInput(e.target.value)}
                placeholder="Search movies, dramas, clips…"
                className="w-full pl-10 pr-10 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-purple-500/40 transition-colors" />
              {searchInput && (
                <button type="button" onClick={() => { setSearchInput(""); setSearchQ(""); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2">
                  <X className="w-4 h-4 text-white/25 hover:text-white/50 transition-colors" />
                </button>
              )}
            </form>

            {/* Filters */}
            <AnimatePresence>
              {showFilters && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden">
                  <div className="flex flex-wrap gap-2 mb-4">
                    <CountrySelect value={country} onChange={setCountry} />
                    <select value={language} onChange={e => setLanguage(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white/65 text-sm focus:outline-none focus:border-purple-500/40 appearance-none">
                      <option value="">All Languages</option>
                      {LANGUAGE_OPTIONS.map(l => (
                        <option key={l.code} value={l.code}>{l.name}</option>
                      ))}
                    </select>
                    {hasFilters && (
                      <button onClick={clearFilters}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/12 border border-red-500/20 text-red-300 text-sm hover:bg-red-500/20 transition-colors">
                        <X className="w-3.5 h-3.5" /> Clear all
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Category tabs */}
            <div className="flex gap-2 overflow-x-auto pb-4 scrollbar-none">
              {TABS.map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)}
                  className={cn(
                    "flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap transition-all flex-shrink-0",
                    activeTab === tab
                      ? tab === "live"
                        ? "bg-red-600 text-white shadow-lg shadow-red-500/20"
                        : "bg-purple-600 text-white shadow-lg shadow-purple-500/20"
                      : "bg-white/5 text-white/45 hover:text-white/70 hover:bg-white/8"
                  )}>
                  {tab === "live" && activeTab === "live" && (
                    <span className="w-2 h-2 rounded-full bg-red-300 animate-pulse flex-shrink-0" />
                  )}
                  {TYPE_ICONS[tab]} {TYPE_LABELS[tab]}
                </button>
              ))}
            </div>
          </div>

          {/* ── Content grid ─────────────────────────────────────────────────── */}
          <div className="px-4">

            {/* Initial loading skeletons */}
            {isLoading && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-8 gap-3">
                {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
              </div>
            )}

            {/* Empty state */}
            {!isLoading && allItems.length === 0 && (
              <div className="flex flex-col items-center justify-center py-28 gap-4 text-center">
                <div className="w-20 h-20 rounded-2xl bg-white/5 flex items-center justify-center">
                  {activeTab === "live"
                    ? <Radio className="w-9 h-9 text-red-400/30" />
                    : <Film className="w-9 h-9 text-white/15" />}
                </div>
                <div>
                  <p className="text-lg font-semibold text-white/30">
                    {activeTab === "live" ? "No live matches right now" : "No content found"}
                  </p>
                  <p className="text-sm text-white/20 mt-1 max-w-xs">
                    {hasFilters
                      ? "Try adjusting your filters."
                      : activeTab === "live"
                      ? "The Live Bot will add matches automatically every 30 minutes."
                      : "Content bots are populating this section automatically."}
                  </p>
                </div>
              </div>
            )}

            {/* Populated grid — infinite */}
            {allItems.length > 0 && (
              <>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-white/25 text-sm">
                    {total.toLocaleString()} {total === 1 ? "result" : "results"}
                    {country  && <span> · {flagEmoji(country)}</span>}
                    {language && <span> · {getLangName(language)}</span>}
                  </p>
                  {activeTab === "live" && (
                    <span className="flex items-center gap-1.5 text-red-400 text-xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                      Auto-refreshes every 60s
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
                  {allItems.map((item, i) => (
                    <motion.div key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                      transition={{ delay: Math.min(i * 0.02, 0.3) }}>
                      <MediaCard item={item} onClick={() => {
                        const ytId = youtubeId(item.videoUrl);
                        if (ytId) navigate(`/watch?v=${ytId}`);
                        else      setSelected(item);
                      }} />
                    </motion.div>
                  ))}
                </div>

                {/* Infinite scroll sentinel */}
                <div ref={sentinelRef} className="h-4 mt-4" />

                {/* Loading more indicator */}
                {isFetchingNextPage && (
                  <div className="flex items-center justify-center gap-2 py-8 text-white/30">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-sm">Loading more…</span>
                  </div>
                )}

                {/* End of feed */}
                {!hasNextPage && allItems.length > 0 && (
                  <div className="flex flex-col items-center justify-center py-12 gap-2 text-center">
                    <div className="w-px h-8 bg-white/10 mb-2" />
                    <p className="text-white/20 text-sm">
                      {allItems.length.toLocaleString()} titles loaded
                    </p>
                    <p className="text-white/10 text-xs">You've reached the end · New content added daily</p>
                  </div>
                )}
              </>
            )}
          </div>

          <AnimatePresence>
            {selected && <VideoModal item={selected} onClose={() => setSelected(null)} />}
          </AnimatePresence>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
