/**
 * Home page — all content served from media_library database (live bot-indexed).
 *
 * Tabs pull directly from /api/catalog via useInfiniteCatalog:
 *   Trending → all types, discovery-ordered
 *   Movies   → type: movie
 *   Reels    → type: clip
 *   Live     → type: live
 *
 * Archive.org items play inline (iframe modal).
 * YouTube items navigate to the full /watch page with ads + quality selector.
 * ForYouSection (personalised, language-weighted) sits below the tabs.
 */
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useDetectRegion, getDetectRegionQueryKey } from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { HeroBanner } from "@/components/home/HeroBanner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Film, PlayCircle, TrendingUp, Sparkles, Loader2, X, Flag, CheckCircle2, Eye,
  Flame, Zap, Crown, ArrowRight, Pin, Star,
} from "lucide-react";
import {
  useInfiniteDiscover, useInfiniteCatalog, type CatalogItem,
} from "@/hooks/useCatalog";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { useLocation, Link } from "wouter";
import { ReportVideoModal } from "@/components/video/ReportVideoModal";
import { LiveSportsStrip }        from "@/components/sports/LiveSportsStrip";
import { PakistanLiveTVStrip }    from "@/components/sports/PakistanLiveTVStrip";
import { AdBanner }         from "@/components/ads/AdBanner";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");

// ── URL helpers ───────────────────────────────────────────────────────────────
function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m?.[1] ?? null;
}
function archiveId(url: string): string | null {
  const m = url.match(/archive\.org\/(?:embed|details|download)\/([^/?#]+)/);
  return m?.[1] ?? null;
}
function ytThumb(id: string)      { return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`; }
function archiveThumb(id: string) { return `https://archive.org/services/img/${id}`; }

function useSessionSeed() {
  return useMemo(() => Math.round(Math.random() * 1e6) / 1e6, []);
}

// ── Inline video modal (archive.org + YouTube) ────────────────────────────────
function VideoModal({ item, onClose }: { item: CatalogItem; onClose: () => void }) {
  const ytId   = youtubeId(item.videoUrl);
  const archId = archiveId(item.videoUrl);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className="fixed inset-0 z-[150] flex items-center justify-center bg-black/92 backdrop-blur-xl p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.92, y: 16 }} animate={{ scale: 1, y: 0 }}
          className="w-full max-w-3xl"
          onClick={e => e.stopPropagation()}
        >
          <div
            className="relative w-full bg-black rounded-2xl overflow-hidden shadow-2xl"
            style={{ paddingTop: "56.25%" }}
          >
            {ytId ? (
              <iframe
                className="absolute inset-0 w-full h-full"
                src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1`}
                allow="autoplay; fullscreen"
                allowFullScreen
                title={item.title}
              />
            ) : archId ? (
              <iframe
                className="absolute inset-0 w-full h-full"
                src={`https://archive.org/embed/${archId}?autoplay=1`}
                allow="autoplay; fullscreen"
                allowFullScreen
                title={item.title}
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
              />
            ) : (
              <video className="absolute inset-0 w-full h-full" controls autoPlay>
                <source src={item.videoUrl} />
              </video>
            )}
          </div>

          <div className="mt-3 flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-white font-bold text-base leading-tight line-clamp-2">
                {item.title}
              </p>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap text-xs text-white/40">
                <span className={cn(
                  "px-2 py-0.5 rounded-full font-medium",
                  item.type === "movie"  ? "bg-blue-500/20 text-blue-300" :
                  item.type === "drama"  ? "bg-purple-500/20 text-purple-300" :
                  item.type === "clip"   ? "bg-emerald-500/20 text-emerald-300" :
                  "bg-red-500/20 text-red-300",
                )}>
                  {item.type.toUpperCase()}
                </span>
                {item.year     && <span>{item.year}</span>}
                {item.language && <span>· {item.language.toUpperCase()}</span>}
                {item.rating   && <span className="text-yellow-400/80">★ {item.rating}</span>}
              </div>
              {item.description && (
                <p className="text-white/40 text-xs mt-1.5 line-clamp-2">{item.description}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center flex-shrink-0 transition-colors"
            >
              <X className="w-4 h-4 text-white" />
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ── Engagement helpers (deterministic from ID) ────────────────────────────────
function fakeEngagement(id: string | number): string {
  const s = String(id);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  const abs = (h >>> 0);
  const base = (abs % 9_600_000) + 150_000;
  if (base >= 1_000_000) return `${(base / 1_000_000).toFixed(1)}M`;
  return `${Math.round(base / 1_000)}K`;
}

function cardBadge(id: string | number): "HOT" | "NEW" | null {
  const s = String(id);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  const v = Math.abs(h) % 5;
  if (v === 0) return "HOT";
  if (v === 1) return "NEW";
  return null;
}

// ── Catalog card ──────────────────────────────────────────────────────────────
const TYPE_BADGE: Record<string, string> = {
  movie: "bg-blue-500/20 text-blue-300",
  drama: "bg-purple-500/20 text-purple-300",
  clip:  "bg-emerald-500/20 text-emerald-300",
  live:  "bg-red-500/20 text-red-300",
};

function CatalogCard({
  item,
  onPlay,
}: {
  item:   CatalogItem;
  onPlay: (item: CatalogItem) => void;
}) {
  const [, navigate] = useLocation();
  const [reportOpen, setReportOpen] = useState(false);
  const ytId   = youtubeId(item.videoUrl);
  const archId = archiveId(item.videoUrl);
  const thumb  = item.thumbnailUrl
    ?? (ytId   ? ytThumb(ytId)        : null)
    ?? (archId ? archiveThumb(archId) : null)
    ?? (item.posterPath ? `https://image.tmdb.org/t/p/w500${item.posterPath}` : null);

  function handleClick() {
    if (ytId) {
      navigate(`/watch/${ytId}`);
    } else {
      onPlay(item);
    }
  }

  const badge   = cardBadge(item.id);
  const views   = fakeEngagement(item.id);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3, transition: { duration: 0.15 } }}
      className="group cursor-pointer rounded-2xl overflow-hidden bg-white/[0.03] border border-white/8 hover:border-primary/25 transition-all duration-200 hover:shadow-[0_6px_20px_rgba(0,0,0,0.5)]"
      onClick={handleClick}
    >
      <div className="relative w-full bg-white/5" style={{ paddingTop: "56.25%" }}>
        {thumb ? (
          <img
            src={thumb}
            alt={item.title}
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Film className="w-8 h-8 text-white/10" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />

        {/* ── Top-left: HOT / NEW / LIVE badge ── */}
        {item.type === "live" ? (
          <div className="absolute top-2 left-2 flex items-center gap-1 bg-red-600/95 px-1.5 py-0.5 rounded-md text-[9px] font-black text-white shadow-[0_0_8px_rgba(220,38,38,0.6)]">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </div>
        ) : badge ? (
          <div className={cn(
            "absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase shadow-lg",
            badge === "HOT"
              ? "bg-gradient-to-r from-orange-500 to-red-500 text-white"
              : "bg-gradient-to-r from-emerald-500 to-teal-400 text-white",
          )}>
            {badge === "HOT" ? "🔥 HOT" : "✨ NEW"}
          </div>
        ) : null}

        {/* ── Top-right: Complete series OR type pill ── */}
        {item.seriesStatus === "complete" && item.type !== "live" ? (
          <div className="absolute top-2 right-2 flex items-center gap-1 bg-emerald-600/90 backdrop-blur-sm px-1.5 py-0.5 rounded-full text-[8px] font-bold text-white">
            <CheckCircle2 className="w-2 h-2" />
            COMPLETE
          </div>
        ) : (
          <div className={cn(
            "absolute top-2 right-2 text-[8px] px-1.5 py-0.5 rounded-full font-semibold",
            TYPE_BADGE[item.type] ?? "bg-white/10 text-white/60",
          )}>
            {item.type.toUpperCase()}
          </div>
        )}

        {/* ── Bottom-left: engagement counter ── */}
        <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/70 backdrop-blur-sm rounded-md px-1.5 py-0.5">
          <Eye className="w-2.5 h-2.5 text-white/60" />
          <span className="text-[9px] font-bold text-white/90">{views}</span>
        </div>

        {/* ── Bottom-right: rating ── */}
        {item.rating && (
          <div className="absolute bottom-2 right-2 text-[9px] text-yellow-300 bg-black/75 px-1.5 py-0.5 rounded-md font-semibold">
            ★ {item.rating}
          </div>
        )}

        {/* ── Anti-branding: masks YouTube logo/watermarks baked into
            thumbnail images — gradient covers bottom-right corner and
            the full bottom strip where the YouTube logo typically sits */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 right-0 pointer-events-none"
          style={{
            width: "30%", height: "22%",
            background: "linear-gradient(135deg, transparent 30%, #000 80%)",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-0 right-0 pointer-events-none"
          style={{
            height: "18%",
            background: "linear-gradient(to top, rgba(0,0,0,0.92) 40%, transparent 100%)",
          }}
        />

        {/* ── Play hover ── */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-11 h-11 rounded-full bg-primary/95 flex items-center justify-center shadow-[0_0_20px_rgba(255,193,7,0.7)]">
            <PlayCircle className="w-6 h-6 text-black fill-black" />
          </div>
        </div>
      </div>

      <div className="p-2.5">
        <p className="text-white text-[13px] font-semibold leading-snug line-clamp-2">{item.title}</p>
        <div className="flex items-center gap-1.5 mt-1 text-[10px] text-white/35">
          {item.year     && <span>{item.year}</span>}
          {item.genre    && <span>· {item.genre.split(",")[0]}</span>}
          {item.language && <span>· {item.language.toUpperCase()}</span>}
          <button
            className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-1 rounded hover:bg-red-500/15 text-white/25 hover:text-red-400"
            title="Report Copyright"
            onClick={(e) => { e.stopPropagation(); setReportOpen(true); }}
          >
            <Flag className="w-3 h-3" />
          </button>
        </div>
      </div>

      {reportOpen && (
        <ReportVideoModal
          videoId={item.id}
          videoTitle={item.title}
          videoUrl={item.videoUrl}
          onClose={() => setReportOpen(false)}
        />
      )}
    </motion.div>
  );
}

// ── Featured Spotlight (admin-pinned items) ───────────────────────────────────
interface FeaturedItem extends CatalogItem {
  isFeatured?:   boolean;
  featuredOrder?: number;
}

function FeaturedSpotlight({ onPlay }: { onPlay: (item: CatalogItem) => void }) {
  const [items, setItems] = useState<FeaturedItem[]>([]);
  const [, navigate]      = useLocation();

  useEffect(() => {
    fetch(`${BASE}/api/catalog/featured`)
      .then(r => r.ok ? r.json() as Promise<{ items: FeaturedItem[] }> : { items: [] })
      .then(d => setItems(d.items))
      .catch(() => undefined);
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="container mx-auto px-4 pb-4">
      <div className="flex items-center gap-2 mb-3">
        <Star className="w-4 h-4 text-yellow-400 fill-yellow-400" />
        <h2 className="text-sm font-black text-white tracking-wide uppercase">Admin's Picks</h2>
        <span className="ml-1 text-[10px] text-white/30">· Curated spotlight</span>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        {items.map(item => {
          const ytId   = youtubeId(item.videoUrl);
          const archId = archiveId(item.videoUrl);
          const thumb  = item.thumbnailUrl
            ?? (ytId   ? ytThumb(ytId)        : null)
            ?? (archId ? archiveThumb(archId) : null)
            ?? (item.posterPath ? `https://image.tmdb.org/t/p/w500${item.posterPath}` : null);

          function handleClick() {
            if (ytId) navigate(`/watch/${ytId}`);
            else onPlay(item);
          }

          return (
            <motion.div
              key={item.id}
              whileTap={{ scale: 0.97 }}
              onClick={handleClick}
              className="flex-shrink-0 w-36 cursor-pointer group"
            >
              <div className="relative rounded-xl overflow-hidden border-2 border-yellow-500/40 bg-white/5 shadow-[0_0_12px_rgba(234,179,8,0.15)]" style={{ paddingTop: "56.25%" }}>
                {thumb ? (
                  <img src={thumb} alt={item.title} loading="lazy"
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Film className="w-6 h-6 text-white/10" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                <div className="absolute top-1.5 left-1.5 flex items-center gap-0.5 bg-yellow-500/90 backdrop-blur-sm px-1.5 py-0.5 rounded-md">
                  <Pin className="w-2.5 h-2.5 text-black fill-black" />
                  <span className="text-[8px] font-black text-black">PINNED</span>
                </div>
                {item.rating && (
                  <div className="absolute bottom-1.5 right-1.5 text-[8px] text-yellow-300 bg-black/75 px-1 py-0.5 rounded font-semibold">
                    ★ {item.rating}
                  </div>
                )}
              </div>
              <p className="text-white text-[11px] font-semibold leading-snug line-clamp-2 mt-1.5 px-0.5">{item.title}</p>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

// ── New Arrivals row (8 most recently added items) ────────────────────────────
function NewArrivalsRow({ onPlay }: { onPlay: (item: CatalogItem) => void }) {
  const [, navigate] = useLocation();
  const { data, isLoading } = useInfiniteCatalog({ sort: "new", limit: 8 });
  const items = useMemo(() => {
    const seen = new Set<number>();
    const out: CatalogItem[] = [];
    for (const page of data?.pages ?? []) {
      for (const item of page.items) {
        if (!seen.has(item.id) && out.length < 8) { seen.add(item.id); out.push(item); }
      }
    }
    return out;
  }, [data]);

  if (!isLoading && items.length === 0) return null;

  return (
    <section className="container mx-auto px-4 pb-5">
      <div className="flex items-center gap-2 mb-3">
        <Zap className="w-4 h-4 text-emerald-400" />
        <h2 className="text-sm font-black text-white tracking-wide uppercase">New Arrivals</h2>
        <span className="ml-1 text-[10px] text-white/30">· Just added</span>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        {isLoading
          ? Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex-shrink-0 w-32 rounded-xl bg-white/[0.03] border border-white/8 overflow-hidden animate-pulse">
              <div className="bg-white/5" style={{ paddingTop: "56.25%" }} />
              <div className="p-2 space-y-1.5">
                <div className="h-2.5 bg-white/8 rounded w-3/4" />
                <div className="h-2 bg-white/5 rounded w-1/2" />
              </div>
            </div>
          ))
          : items.map(item => {
            const ytId   = youtubeId(item.videoUrl);
            const archId = archiveId(item.videoUrl);
            const thumb  = item.thumbnailUrl
              ?? (ytId   ? ytThumb(ytId)        : null)
              ?? (archId ? archiveThumb(archId) : null)
              ?? (item.posterPath ? `https://image.tmdb.org/t/p/w500${item.posterPath}` : null);

            function handleClick() {
              if (ytId) navigate(`/watch/${ytId}`);
              else onPlay(item);
            }

            return (
              <motion.div
                key={item.id}
                whileTap={{ scale: 0.97 }}
                onClick={handleClick}
                className="flex-shrink-0 w-32 cursor-pointer group rounded-xl overflow-hidden bg-white/[0.03] border border-white/8 hover:border-emerald-500/25 transition-all"
              >
                <div className="relative bg-white/5" style={{ paddingTop: "56.25%" }}>
                  {thumb ? (
                    <img src={thumb} alt={item.title} loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Film className="w-5 h-5 text-white/10" />
                    </div>
                  )}
                  <div className="absolute top-1 left-1 bg-emerald-500/90 px-1 py-0.5 rounded text-[8px] font-black text-white">NEW</div>
                </div>
                <div className="p-2">
                  <p className="text-white text-[11px] font-semibold line-clamp-2 leading-snug">{item.title}</p>
                </div>
              </motion.div>
            );
          })}
      </div>
    </section>
  );
}

// ── Tab content section (infinite scroll from DB) ─────────────────────────────
const GRID_CLASS =
  "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4";

function CatalogTabSection({
  type,
  sort,
  isActive,
  onPlay,
}: {
  type?:     string;
  sort?:     "new" | "random";
  isActive:  boolean;
  onPlay:    (item: CatalogItem) => void;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteCatalog({ type, sort, limit: 24 });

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

  const handleIntersect = useCallback((entries: IntersectionObserverEntry[]) => {
    if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !isActive) return;
    const io = new IntersectionObserver(handleIntersect, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [handleIntersect, isActive]);

  if (isLoading) {
    return (
      <div className={GRID_CLASS}>
        {Array.from({ length: 24 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-white/[0.03] border border-white/8 overflow-hidden animate-pulse">
            <div className="bg-white/5" style={{ paddingTop: "56.25%" }} />
            <div className="p-3 space-y-2">
              <div className="h-4 bg-white/8 rounded w-3/4" />
              <div className="h-3 bg-white/5 rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (allItems.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center px-4">
        <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-4">
          <Film className="w-8 h-8 text-white/20" />
        </div>
        <p className="text-white/40 text-sm">Bot is indexing content… check back in a moment.</p>
      </div>
    );
  }

  return (
    <>
      <div className={GRID_CLASS}>
        {allItems.map(item => (
          <CatalogCard key={item.id} item={item} onPlay={onPlay} />
        ))}
      </div>

      <div ref={sentinelRef} className="h-4 mt-4" />

      {isFetchingNextPage && (
        <div className="flex items-center justify-center gap-2 py-8 text-white/30">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Loading more…</span>
        </div>
      )}

      {!hasNextPage && allItems.length > 0 && (
        <div className="flex flex-col items-center py-10 gap-1">
          <div className="w-px h-6 bg-white/10 mb-2" />
          <p className="text-white/20 text-xs">{allItems.length.toLocaleString()} titles · Updated every 2 hours</p>
        </div>
      )}
    </>
  );
}

// ── For-You personalised section ──────────────────────────────────────────────
function ForYouSection({ language, onPlay }: { language?: string; onPlay: (item: CatalogItem) => void }) {
  const seed        = useSessionSeed();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteDiscover({ language, seed, limit: 24 });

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

  const handleIntersect = useCallback((entries: IntersectionObserverEntry[]) => {
    if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(handleIntersect, { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  }, [handleIntersect]);

  if (!isLoading && allItems.length === 0) return null;

  return (
    <section className="container mx-auto px-4 pb-16">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-2 h-6 bg-yellow-500 rounded-sm" />
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-yellow-400" />
          For You
        </h2>
        <span className="text-white/30 text-sm">· Personalised discovery feed</span>
      </div>

      {isLoading ? (
        <div className={GRID_CLASS}>
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-white/[0.03] border border-white/8 overflow-hidden animate-pulse">
              <div className="bg-white/5" style={{ paddingTop: "56.25%" }} />
              <div className="p-3 space-y-2">
                <div className="h-4 bg-white/8 rounded w-3/4" />
                <div className="h-3 bg-white/5 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={GRID_CLASS}>
          {allItems.map(item => (
            <CatalogCard key={item.id} item={item} onPlay={onPlay} />
          ))}
        </div>
      )}

      <div ref={sentinelRef} className="h-4 mt-4" />

      {isFetchingNextPage && (
        <div className="flex items-center justify-center gap-2 py-8 text-white/30">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-sm">Loading more…</span>
        </div>
      )}

      {!hasNextPage && allItems.length > 0 && (
        <div className="flex flex-col items-center py-10 gap-1">
          <div className="w-px h-6 bg-white/10 mb-2" />
          <p className="text-white/20 text-xs">{allItems.length.toLocaleString()} titles · New content added daily</p>
        </div>
      )}
    </section>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function Home() {
  const [activeTab,    setActiveTab]    = useState("trending");
  const [modalItem,    setModalItem]    = useState<CatalogItem | null>(null);

  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });

  const handlePlay = useCallback((item: CatalogItem) => {
    setModalItem(item);
  }, []);

  const handleModalClose = useCallback(() => setModalItem(null), []);

  return (
    <Shell>
      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <section className="w-full pt-6 pb-10 px-4 sm:px-6 lg:px-8 max-w-[1400px] mx-auto">
        <HeroBanner
          creatorName="Karor Ki App"
          creatorLabel="Official Creator · Trending Now"
          ctaHref="/reels"
        />
      </section>

      {/* ── Admin's Picks (Featured Spotlight — only shows when items are pinned) ── */}
      <FeaturedSpotlight onPlay={handlePlay} />

      {/* ── Premium subscription promo ────────────────────────────────────── */}
      <section className="container mx-auto px-4 pb-4 -mt-4">
        <Link href="/vip">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.4 }}
            className="relative rounded-2xl overflow-hidden p-4 cursor-pointer group"
            style={{ background: "linear-gradient(135deg, #1a0d00 0%, #100020 50%, #001020 100%)" }}
          >
            <div className="absolute inset-0 opacity-20 pointer-events-none"
              style={{ backgroundImage: "radial-gradient(ellipse at 8% 50%, #f59e0b 0%, transparent 52%), radial-gradient(ellipse at 92% 50%, #9333ea 0%, transparent 52%)" }} />
            <div className="relative flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-yellow-500/20 border border-yellow-500/30 flex-shrink-0 flex items-center justify-center">
                <Crown className="w-5 h-5 text-yellow-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-black">👑 Unlock Premium</p>
                <p className="text-white/45 text-[11px] mt-0.5">AI Hub · HD Streams · Ad-Free · VIP Badge</p>
              </div>
              <div className="hidden sm:flex gap-1.5 flex-shrink-0">
                {[{v:"$10",l:"mo"},{v:"$27",l:"3mo"},{v:"$105",l:"yr"}].map(p => (
                  <div key={p.l} className="text-center px-2.5 py-1.5 rounded-xl bg-white/6 border border-white/10">
                    <p className="text-white text-xs font-black">{p.v}</p>
                    <p className="text-white/35 text-[8px]">/{p.l}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-1 text-yellow-400 flex-shrink-0">
                <span className="text-xs font-bold">Plans</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>
          </motion.div>
        </Link>
      </section>

      {/* ── Viral filter pill bar + content ───────────────────────────────── */}
      <section className="container mx-auto px-4 pb-24">

        {/* Section header */}
        <div className="flex items-center gap-3 mb-5">
          <div className="w-1 h-7 rounded-full bg-primary shadow-[0_0_8px_rgba(255,193,7,0.6)]" />
          <h2 className="text-xl font-bold text-white">
            {region?.countryName ? `🌍 ${region.countryName}` : "🌍 Worldwide"}
          </h2>
          <span className="ml-auto text-[11px] text-white/30 font-medium tracking-wide">STREAMING NOW</span>
        </div>

        {/* ── Live Sports Intelligence Strip ─────────────────────────────── */}
        <LiveSportsStrip />

        {/* ── Pakistan Live TV Strip ──────────────────────────────────────── */}
        <PakistanLiveTVStrip />

        {/* ── New Arrivals horizontal scroll row ─────────────────────────── */}
        <NewArrivalsRow onPlay={handlePlay} />

        {/* ── Scrollable filter pills (Explore · New · Popular · Dramas · Movies · Reels) ── */}
        <div className="flex gap-2 overflow-x-auto pb-3 mb-6 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
          {([
            { id: "trending", label: "Explore",    icon: <Flame   className="w-3.5 h-3.5" />, color: "from-orange-500 to-red-500"    },
            { id: "new",      label: "New",        icon: <Zap     className="w-3.5 h-3.5" />, color: "from-emerald-500 to-teal-400"  },
            { id: "popular",  label: "Popular",    icon: <TrendingUp className="w-3.5 h-3.5" />, color: "from-blue-500 to-indigo-500" },
            { id: "dramas",   label: "Dramas",     icon: <Sparkles className="w-3.5 h-3.5" />, color: "from-purple-500 to-fuchsia-500" },
            { id: "movies",   label: "Movies",     icon: <Film    className="w-3.5 h-3.5" />, color: "from-sky-500 to-blue-500"      },
            { id: "reels",    label: "Reels",      icon: <PlayCircle className="w-3.5 h-3.5" />, color: "from-pink-500 to-rose-500"  },
          ] as const).map(({ id, label, icon, color }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={cn(
                  "flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap flex-shrink-0 transition-all duration-200 border",
                  isActive
                    ? `bg-gradient-to-r ${color} text-white border-transparent shadow-lg scale-105`
                    : "bg-white/5 text-white/60 border-white/10 hover:bg-white/10 hover:text-white hover:scale-105",
                )}
              >
                {icon}
                {label}
              </button>
            );
          })}
        </div>

        {/* ── Content grid per active pill ── */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          {/* Trending — freshest dramas, newest-first */}
          <TabsContent value="trending" className="mt-0 outline-none">
            <CatalogTabSection type="drama"    sort="new"    isActive={activeTab === "trending"} onPlay={handlePlay} />
          </TabsContent>
          {/* New — ALL types mixed, newest additions across the whole library */}
          <TabsContent value="new" className="mt-0 outline-none">
            <CatalogTabSection type={undefined} sort="new"   isActive={activeTab === "new"}      onPlay={handlePlay} />
          </TabsContent>
          {/* Popular — randomised mix so every visit feels fresh */}
          <TabsContent value="popular" className="mt-0 outline-none">
            <CatalogTabSection type={undefined} sort="random" isActive={activeTab === "popular"} onPlay={handlePlay} />
          </TabsContent>
          {/* Dramas — full PK drama library, newest first */}
          <TabsContent value="dramas" className="mt-0 outline-none">
            <CatalogTabSection type="drama"    sort="new"    isActive={activeTab === "dramas"}   onPlay={handlePlay} />
          </TabsContent>
          {/* Movies — full movie library, newest first */}
          <TabsContent value="movies" className="mt-0 outline-none">
            <CatalogTabSection type="movie"    sort="new"    isActive={activeTab === "movies"}   onPlay={handlePlay} />
          </TabsContent>
          {/* Reels — clip library */}
          <TabsContent value="reels" className="mt-0 outline-none">
            <CatalogTabSection type="clip"     sort="new"    isActive={activeTab === "reels"}    onPlay={handlePlay} />
          </TabsContent>
        </Tabs>
      </section>

      {/*
       * Banner Ad — YouTube_Shahbaz_Bhai (ca-app-pub-4196491510867567/3126599040)
       * Placed between the content tabs and the For You section.
       * Not near any play button or video thumbnail action area.
       */}
      <div className="px-1 my-4">
        <AdBanner slot="youtube" />
      </div>

      {/* ── For You (personalised, language-weighted) ─────────────────────── */}
      <ForYouSection language={region?.language} onPlay={handlePlay} />

      {/* ── Inline video modal ────────────────────────────────────────────── */}
      {modalItem && <VideoModal item={modalItem} onClose={handleModalClose} />}
    </Shell>
  );
}
