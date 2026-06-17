import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { 
  useDetectRegion, 
  useGetVideoFeed, 
  useGetTrendingVideos,
  getDetectRegionQueryKey,
  getGetVideoFeedQueryKey,
  getGetTrendingVideosQueryKey,
  useHealthCheck,
  getHealthCheckQueryKey
} from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { VideoGrid } from "@/components/video/VideoGrid";
import { HeroBanner } from "@/components/home/HeroBanner";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Film, PlayCircle, Radio, TrendingUp, Sparkles, Loader2 } from "lucide-react";
import { useInfiniteDiscover, type CatalogItem } from "@/hooks/useCatalog";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";

// ── Helpers ───────────────────────────────────────────────────────────────────
function youtubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m?.[1] ?? null;
}
function ytThumb(id: string) { return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`; }

// ── Stable per-session seed (randomised once on mount, consistent across scroll) ──
function useSessionSeed() {
  return useMemo(() => Math.round(Math.random() * 1e6) / 1e6, []);
}

// ── Discovery card ────────────────────────────────────────────────────────────
function DiscoverCard({ item }: { item: CatalogItem }) {
  const [, navigate] = useLocation();
  const ytId  = youtubeId(item.videoUrl);
  const thumb = item.thumbnailUrl ?? (ytId ? ytThumb(ytId) : null)
    ?? (item.posterPath ? `https://image.tmdb.org/t/p/w500${item.posterPath}` : null);
  const TYPE_BADGE: Record<string, string> = {
    movie: "bg-blue-500/20 text-blue-300",
    drama: "bg-purple-500/20 text-purple-300",
    clip:  "bg-emerald-500/20 text-emerald-300",
    live:  "bg-red-500/20 text-red-300",
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -3, transition: { duration: 0.15 } }}
      className="group cursor-pointer rounded-2xl overflow-hidden bg-white/[0.03] border border-white/8 hover:border-white/18 transition-all duration-200"
      onClick={() => { if (ytId) navigate(`/watch?v=${ytId}`); }}
    >
      <div className="relative w-full bg-white/5" style={{ paddingTop: "56.25%" }}>
        {thumb ? (
          <img src={thumb} alt={item.title} loading="lazy"
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Film className="w-8 h-8 text-white/10" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <div className="absolute top-2 left-2">
          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-semibold",
            TYPE_BADGE[item.type] ?? "bg-white/10 text-white/60")}>
            {item.type.toUpperCase()}
          </span>
        </div>
        {item.rating && (
          <div className="absolute bottom-2 left-2 text-[10px] text-yellow-300 bg-black/75 px-1.5 py-0.5 rounded-md">
            ★ {item.rating}
          </div>
        )}
      </div>
      <div className="p-3">
        <p className="text-white text-sm font-semibold leading-snug line-clamp-2">{item.title}</p>
        <div className="flex items-center gap-1.5 mt-1 text-[11px] text-white/35">
          {item.year && <span>{item.year}</span>}
          {item.genre && <span>· {item.genre.split(",")[0]}</span>}
        </div>
      </div>
    </motion.div>
  );
}

// ── For-You infinite scroll section ──────────────────────────────────────────
function ForYouSection({ language }: { language?: string }) {
  const seed      = useSessionSeed();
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4">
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4">
          {allItems.map(item => <DiscoverCard key={item.id} item={item} />)}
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
          <p className="text-white/20 text-xs">{allItems.length} titles · New content added daily</p>
        </div>
      )}
    </section>
  );
}

export default function Home() {
  const [activeTab, setActiveTab] = useState("trending");

  const { data: region } = useDetectRegion({
    query: {
      queryKey: getDetectRegionQueryKey(),
      staleTime: Infinity,
    }
  });

  const { data: health } = useHealthCheck({
    query: { queryKey: getHealthCheckQueryKey() }
  });

  const regionCode = region?.countryCode || 'US';

  const { data: trendingFeed, isLoading: isLoadingTrending, error: trendingError } = useGetTrendingVideos(
    { regionCode, maxResults: 15 },
    { 
      query: { 
        enabled: !!regionCode,
        queryKey: getGetTrendingVideosQueryKey({ regionCode, maxResults: 15 })
      } 
    }
  );

  const { data: moviesFeed, isLoading: isLoadingMovies } = useGetVideoFeed(
    { regionCode, feedType: 'movies' },
    { 
      query: { 
        enabled: !!regionCode && activeTab === 'movies',
        queryKey: getGetVideoFeedQueryKey({ regionCode, feedType: 'movies' })
      } 
    }
  );

  const { data: reelsFeed, isLoading: isLoadingReels } = useGetVideoFeed(
    { regionCode, feedType: 'reels' },
    { 
      query: { 
        enabled: !!regionCode && activeTab === 'reels',
        queryKey: getGetVideoFeedQueryKey({ regionCode, feedType: 'reels' })
      } 
    }
  );

  const { data: liveFeed, isLoading: isLoadingLive } = useGetVideoFeed(
    { regionCode, feedType: 'live' },
    { 
      query: { 
        enabled: !!regionCode && activeTab === 'live',
        queryKey: getGetVideoFeedQueryKey({ regionCode, feedType: 'live' })
      } 
    }
  );

  const gridVideos = trendingFeed?.items || [];

  return (
    <Shell>
      {/* ── Hero / Featured Banner ───────────────────────────────────────────── */}
      <section className="w-full pt-6 pb-10 px-4 sm:px-6 lg:px-8 max-w-[1400px] mx-auto">
        <HeroBanner
          creatorName="Karor Ki App"
          creatorLabel="Official Creator · Trending Now"
          ctaHref="/reels"
        />
      </section>

      {/* Tabs & Content */}
      <section className="container mx-auto px-4 pb-24">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <div className="flex items-center justify-between mb-8 flex-wrap gap-4">
            <h2 className="text-2xl font-bold text-white flex items-center gap-2">
              <div className="w-2 h-6 bg-primary rounded-sm" />
              Discover {region?.countryName ? `in ${region.countryName}` : ''}
            </h2>
            
            <TabsList className="bg-black/50 border border-white/10 p-1">
              <TabsTrigger value="trending" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <TrendingUp className="w-4 h-4 mr-2" /> Trending
              </TabsTrigger>
              <TabsTrigger value="movies" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <Film className="w-4 h-4 mr-2" /> Movies
              </TabsTrigger>
              <TabsTrigger value="reels" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <PlayCircle className="w-4 h-4 mr-2" /> Reels
              </TabsTrigger>
              <TabsTrigger value="live" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <Radio className="w-4 h-4 mr-2" /> Live
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="trending" className="mt-0 outline-none">
            <VideoGrid videos={gridVideos} isLoading={isLoadingTrending} />
          </TabsContent>

          <TabsContent value="movies" className="mt-0 outline-none">
            <VideoGrid videos={moviesFeed?.items || []} isLoading={isLoadingMovies} />
          </TabsContent>

          <TabsContent value="reels" className="mt-0 outline-none">
            <VideoGrid videos={reelsFeed?.items || []} isLoading={isLoadingReels} />
          </TabsContent>

          <TabsContent value="live" className="mt-0 outline-none">
            <VideoGrid videos={liveFeed?.items || []} isLoading={isLoadingLive} />
          </TabsContent>
        </Tabs>
      </section>

      {/* ── For You — Infinite personalised discovery feed ───────────────────── */}
      <ForYouSection language={region?.language} />
    </Shell>
  );
}
