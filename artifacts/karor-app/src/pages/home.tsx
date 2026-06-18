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
  Film, PlayCircle, TrendingUp, Sparkles, Loader2, X, Flag, CheckCircle2,
} from "lucide-react";
import {
  useInfiniteDiscover, useInfiniteCatalog, type CatalogItem,
} from "@/hooks/useCatalog";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";
import { ReportVideoModal } from "@/components/video/ReportVideoModal";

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

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3, transition: { duration: 0.15 } }}
      className="group cursor-pointer rounded-2xl overflow-hidden bg-white/[0.03] border border-white/8 hover:border-white/18 transition-all duration-200"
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
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

        {/* Type badge */}
        <div className="absolute top-2 left-2">
          <span className={cn(
            "text-[10px] px-1.5 py-0.5 rounded-full font-semibold",
            TYPE_BADGE[item.type] ?? "bg-white/10 text-white/60",
          )}>
            {item.type.toUpperCase()}
          </span>
        </div>

        {/* LIVE pulse */}
        {item.type === "live" && (
          <div className="absolute top-2 right-2 flex items-center gap-1 bg-red-600/90 px-1.5 py-0.5 rounded text-[9px] font-bold text-white">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </div>
        )}

        {/* Complete Series badge — only on binge-ready dramas */}
        {item.seriesStatus === "complete" && item.type !== "live" && (
          <div className="absolute top-2 right-2 flex items-center gap-1 bg-emerald-600/90 backdrop-blur-sm px-1.5 py-0.5 rounded-full text-[9px] font-bold text-white shadow-[0_0_8px_rgba(16,185,129,0.4)]">
            <CheckCircle2 className="w-2.5 h-2.5" />
            COMPLETE SERIES
          </div>
        )}

        {/* Rating */}
        {item.rating && (
          <div className="absolute bottom-2 left-2 text-[10px] text-yellow-300 bg-black/75 px-1.5 py-0.5 rounded-md">
            ★ {item.rating}
          </div>
        )}

        {/* Play hover */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
            <PlayCircle className="w-7 h-7 text-white fill-white" />
          </div>
        </div>
      </div>

      <div className="p-3">
        <p className="text-white text-sm font-semibold leading-snug line-clamp-2">{item.title}</p>
        <div className="flex items-center gap-1.5 mt-1 text-[11px] text-white/35">
          {item.year     && <span>{item.year}</span>}
          {item.genre    && <span>· {item.genre.split(",")[0]}</span>}
          {item.language && <span>· {item.language.toUpperCase()}</span>}
          <button
            className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-1 rounded hover:bg-red-500/15 text-white/25 hover:text-red-400"
            title="Report Copyright"
            onClick={(e) => {
              e.stopPropagation();
              setReportOpen(true);
            }}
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

// ── Tab content section (infinite scroll from DB) ─────────────────────────────
const GRID_CLASS =
  "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4";

function CatalogTabSection({
  type,
  isActive,
  onPlay,
}: {
  type?:     string;
  isActive:  boolean;
  onPlay:    (item: CatalogItem) => void;
}) {
  const sentinelRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteCatalog({ type, limit: 24 });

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

      {/* ── Tabs (DB-backed) ──────────────────────────────────────────────── */}
      <section className="container mx-auto px-4 pb-24">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <div className="flex items-center justify-between mb-8 flex-wrap gap-4">
            <h2 className="text-2xl font-bold text-white flex items-center gap-2">
              <div className="w-2 h-6 bg-primary rounded-sm" />
              Discover {region?.countryName ? `in ${region.countryName}` : "Worldwide"}
            </h2>

            <TabsList className="bg-black/50 border border-white/10 p-1">
              <TabsTrigger
                value="trending"
                className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-4 sm:px-6 py-2 transition-all"
              >
                <TrendingUp className="w-4 h-4 mr-1.5" /> Drama
              </TabsTrigger>
              <TabsTrigger
                value="movies"
                className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-4 sm:px-6 py-2 transition-all"
              >
                <Film className="w-4 h-4 mr-1.5" /> Movies
              </TabsTrigger>
              <TabsTrigger
                value="reels"
                className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-4 sm:px-6 py-2 transition-all"
              >
                <PlayCircle className="w-4 h-4 mr-1.5" /> Reels
              </TabsTrigger>
            </TabsList>
          </div>

          {/* Drama — NetShort-style drama/romance/thriller series */}
          <TabsContent value="trending" className="mt-0 outline-none">
            <CatalogTabSection
              type="drama"
              isActive={activeTab === "trending"}
              onPlay={handlePlay}
            />
          </TabsContent>

          {/* Movies */}
          <TabsContent value="movies" className="mt-0 outline-none">
            <CatalogTabSection
              type="movie"
              isActive={activeTab === "movies"}
              onPlay={handlePlay}
            />
          </TabsContent>

          {/* Reels / Clips */}
          <TabsContent value="reels" className="mt-0 outline-none">
            <CatalogTabSection
              type="clip"
              isActive={activeTab === "reels"}
              onPlay={handlePlay}
            />
          </TabsContent>

        </Tabs>
      </section>

      {/* ── For You (personalised, language-weighted) ─────────────────────── */}
      <ForYouSection language={region?.language} onPlay={handlePlay} />

      {/* ── Inline video modal ────────────────────────────────────────────── */}
      {modalItem && <VideoModal item={modalItem} onClose={handleModalClose} />}
    </Shell>
  );
}
