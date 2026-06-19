/**
 * Movies Page — YouTube videos fetched into Supabase, served with infinite scroll.
 *
 * Data pipeline:
 *   scripts/fetch-youtube.py  →  Supabase `movies` table  →  this page
 *
 * Pagination: cursor-based via Supabase .range(). 20 cards per fetch.
 * Scroll: VirtualGrid (IntersectionObserver sentinel, 200 px pre-load margin).
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Film, Play, Search, Loader2, AlertCircle, X, RefreshCw, Eye } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { VirtualGrid } from "@/lib/virtual-list";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

// ── Types ─────────────────────────────────────────────────────────────────────

interface YtVideo {
  id:            number;
  video_id:      string;
  title:         string;
  description:   string | null;
  thumbnail_url: string | null;
  channel_title: string | null;
  category:      string | null;
  region:        string | null;
  view_count:    number;
  published_at:  string | null;
}

// ── Category tabs ─────────────────────────────────────────────────────────────

const CATEGORIES = [
  { id: "all", label: "All",           emoji: "🎬" },
  { id: "10",  label: "Music",         emoji: "🎵" },
  { id: "17",  label: "Sports",        emoji: "⚽" },
  { id: "24",  label: "Entertainment", emoji: "🎭" },
  { id: "25",  label: "News",          emoji: "📰" },
  { id: "22",  label: "Vlogs",         emoji: "📱" },
  { id: "23",  label: "Comedy",        emoji: "😂" },
  { id: "1",   label: "Film",          emoji: "🎥" },
  { id: "28",  label: "Tech",          emoji: "💻" },
  { id: "27",  label: "Education",     emoji: "📚" },
  { id: "20",  label: "Gaming",        emoji: "🎮" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}K`;
  return n > 0 ? String(n) : "";
}

// ── VideoCard ─────────────────────────────────────────────────────────────────

function VideoCard({ video, onClick }: { video: YtVideo; onClick: () => void }) {
  const [imgErr, setImgErr] = useState(false);

  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="group relative rounded-xl overflow-hidden border border-white/8 bg-white/4 hover:border-primary/30 text-left transition-all w-full"
    >
      {/* Thumbnail */}
      <div className="aspect-video relative overflow-hidden bg-white/5">
        {video.thumbnail_url && !imgErr ? (
          <img
            src={video.thumbnail_url}
            alt={video.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            onError={() => setImgErr(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-3xl">🎬</div>
        )}

        {/* Play overlay */}
        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shadow-xl"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}
          >
            <Play className="w-5 h-5 text-black fill-black ml-0.5" />
          </div>
        </div>

        {/* Views badge */}
        {video.view_count > 0 && (
          <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/80 text-white/60 text-[9px]">
            <Eye className="w-2.5 h-2.5" />
            {fmtViews(video.view_count)}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-2.5">
        <p className="text-white/90 text-xs font-medium leading-tight line-clamp-2 min-h-[2.4rem]">
          {video.title}
        </p>
        {video.channel_title && (
          <p className="text-white/35 text-[10px] mt-1 truncate">{video.channel_title}</p>
        )}
      </div>
    </motion.button>
  );
}

// ── VideoPlayer modal ─────────────────────────────────────────────────────────

function VideoPlayer({ video, onClose }: { video: YtVideo; onClose: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.92, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.92, opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl overflow-hidden border border-white/10 bg-[#0a0a0a]"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/8 bg-white/4">
          <span className="text-base">🎬</span>
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-sm truncate">{video.title}</p>
            <p className="text-white/35 text-xs truncate">{video.channel_title}</p>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-white/30 hover:text-white transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* YouTube embed — autoplay, no related, no branding */}
        <div className="aspect-video bg-black relative overflow-hidden">
          <iframe
            title={video.title}
            src={`https://www.youtube.com/embed/${video.video_id}?autoplay=1&controls=0&modestbranding=1&rel=0&showinfo=0&iv_load_policy=3&fs=0&playsinline=1`}
            className="w-full h-full"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
          />
          {/* Anti-branding masks — physically cover YouTube logo + control bar */}
          <div aria-hidden="true" style={{ position:"absolute", bottom:0, left:0, right:0, height:"14%", background:"linear-gradient(to top,#000 55%,rgba(0,0,0,0) 100%)", pointerEvents:"none", zIndex:2 }} />
          <div aria-hidden="true" style={{ position:"absolute", bottom:0, right:0, width:"30%", height:"18%", background:"#000", pointerEvents:"none", zIndex:2 }} />
          <div aria-hidden="true" style={{ position:"absolute", bottom:0, left:0, width:"35%", height:"14%", background:"#000", pointerEvents:"none", zIndex:2 }} />
          <div aria-hidden="true" style={{ position:"absolute", top:0, left:0, right:0, height:"16%", background:"linear-gradient(to bottom,rgba(0,0,0,0.96) 45%,rgba(0,0,0,0) 100%)", pointerEvents:"none", zIndex:2 }} />
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Setup prompt ──────────────────────────────────────────────────────────────

function SetupGuide({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-5 py-20 text-center max-w-sm mx-auto">
      <AlertCircle className="w-10 h-10 text-white/20" />
      <div>
        <p className="text-white/60 font-medium mb-1">No videos yet</p>
        <p className="text-white/35 text-sm">
          Run the Python fetcher to populate this page with YouTube content.
        </p>
      </div>
      <div className="text-left w-full space-y-2 bg-white/4 border border-white/8 rounded-xl p-4 text-xs text-white/40 font-mono">
        <p className="text-white/60 not-italic font-sans text-xs font-semibold mb-2">Setup steps:</p>
        <p>1. Run SQL in <span className="text-primary/70">scripts/supabase-movies-setup.sql</span></p>
        <p>2. Add <span className="text-primary/70">YOUTUBE_API_KEY</span> to Replit Secrets</p>
        <p>3. Add <span className="text-primary/70">SUPABASE_SERVICE_KEY</span> to Replit Secrets</p>
        <p>4. Run <span className="text-primary/70">python scripts/fetch-youtube.py</span></p>
      </div>
      <button
        onClick={onRetry}
        className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/6 border border-white/10 text-white/50 text-sm hover:text-white hover:border-white/30 transition-all"
      >
        <RefreshCw className="w-4 h-4" /> Retry
      </button>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function MoviesPage() {
  const [videos,      setVideos]      = useState<YtVideo[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore,     setHasMore]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);
  const [search,      setSearch]      = useState("");
  const [category,    setCategory]    = useState("all");
  const [playing,     setPlaying]     = useState<YtVideo | null>(null);
  const offsetRef = useRef(0);
  const fetchingRef = useRef(false);

  const fetchVideos = useCallback(async (reset = false) => {
    if (fetchingRef.current && !reset) return;
    if (!supabase) {
      setError("Supabase not configured — add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to Replit Secrets");
      setLoading(false);
      return;
    }

    fetchingRef.current = true;
    const offset = reset ? 0 : offsetRef.current;

    if (reset) {
      setLoading(true);
      setVideos([]);
      offsetRef.current = 0;
      setHasMore(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }

    try {
      let q = supabase
        .from("movies")
        .select("id,video_id,title,thumbnail_url,channel_title,category,region,view_count,published_at,description")
        .order("view_count", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (category !== "all") q = q.eq("category", category);
      if (search.trim())      q = q.ilike("title", `%${search.trim()}%`);

      const { data, error: sbErr } = await q;
      if (sbErr) throw sbErr;

      const items = (data ?? []) as YtVideo[];
      setVideos((prev) => (reset ? items : [...prev, ...items]));
      offsetRef.current = offset + items.length;
      setHasMore(items.length === PAGE_SIZE);
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("relation") || msg.includes("does not exist")) {
        setError("movies_table_missing");
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
      fetchingRef.current = false;
    }
  }, [category, search]);

  // Re-fetch when category changes
  useEffect(() => { fetchVideos(true); }, [category]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => fetchVideos(true), 400);
    return () => clearTimeout(t);
  }, [search]);  // eslint-disable-line react-hooks/exhaustive-deps

  const onEndReached = useCallback(() => {
    if (!loadingMore && hasMore && !fetchingRef.current) fetchVideos(false);
  }, [loadingMore, hasMore, fetchVideos]);

  const isEmpty  = !loading && !error && videos.length === 0;
  const showGrid = !loading && !error && videos.length > 0;

  return (
    <div className="min-h-screen pt-4 pb-24 px-4 md:px-6 max-w-screen-xl mx-auto">

      {/* ── Header ── */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}
          >
            <Film className="w-5 h-5 text-black" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Movies & Videos</h1>
            <p className="text-white/35 text-sm">
              YouTube trending · {isSupabaseConfigured ? "Supabase powered" : "Supabase not configured"} · Infinite scroll
            </p>
          </div>
        </div>
      </div>

      {/* ── Category tabs ── */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4 scrollbar-none">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setCategory(c.id)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all border shrink-0",
              category === c.id
                ? "bg-primary text-black border-primary"
                : "bg-white/5 text-white/55 border-white/10 hover:border-white/25"
            )}
          >
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      {/* ── Search ── */}
      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 pointer-events-none" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search videos…"
          className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/50 transition-colors"
        />
      </div>

      {/* ── States ── */}
      {loading && (
        <div className="flex items-center justify-center py-24">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      )}

      {!loading && error && (
        <SetupGuide onRetry={() => fetchVideos(true)} />
      )}

      {isEmpty && !error && (
        <div className="flex flex-col items-center gap-3 py-20">
          <Film className="w-12 h-12 text-white/15" />
          <p className="text-white/35 text-sm">
            {search ? `No videos matching "${search}"` : "No videos yet — run the Python fetcher first"}
          </p>
        </div>
      )}

      {/* ── Video grid with infinite scroll ── */}
      {showGrid && (
        <>
          <p className="text-white/25 text-xs mb-4">
            {videos.length.toLocaleString()} videos loaded
          </p>

          <VirtualGrid
            items={videos}
            pageSize={PAGE_SIZE}
            gridClass="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3"
            renderItem={(v) => (
              <VideoCard key={v.id} video={v} onClick={() => setPlaying(v)} />
            )}
            onEndReached={onEndReached}
          />

          {loadingMore && (
            <div className="flex justify-center py-6">
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
            </div>
          )}

          {!hasMore && (
            <p className="text-center text-white/20 text-xs py-6">
              All {videos.length.toLocaleString()} videos loaded ✓
            </p>
          )}
        </>
      )}

      {/* ── Player modal ── */}
      <AnimatePresence>
        {playing && (
          <VideoPlayer video={playing} onClose={() => setPlaying(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}
