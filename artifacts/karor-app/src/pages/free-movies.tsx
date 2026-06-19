/**
 * Free Movies Page
 *
 * Two tabs:
 *  1. "YouTube"       — infinite scroll from Supabase `movies` table
 *                       (populated by scripts/fetch-youtube.py)
 *  2. "Classic Films" — public-domain videos from Internet Archive
 *                       (populated by the Content Management Robot)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Film, Play, Calendar, Globe2, ShieldCheck,
  Search, Loader2, AlertCircle, ExternalLink, Eye, X,
  Youtube, RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWebView } from "@/context/WebViewContext";
import { supabase } from "@/lib/supabase";
import { VirtualGrid } from "@/lib/virtual-list";

// ── Shared ────────────────────────────────────────────────────────────────────

function buildApiUrl(path: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  return `${base}/api${path}`;
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 1 — YouTube (Supabase)
// ══════════════════════════════════════════════════════════════════════════════

const YT_PAGE = 20;

const YT_CATS = [
  { id: "all", label: "All",           emoji: "🎬" },
  { id: "10",  label: "Music",         emoji: "🎵" },
  { id: "17",  label: "Sports",        emoji: "⚽" },
  { id: "24",  label: "Entertainment", emoji: "🎭" },
  { id: "25",  label: "News",          emoji: "📰" },
  { id: "23",  label: "Comedy",        emoji: "😂" },
  { id: "1",   label: "Film",          emoji: "🎥" },
  { id: "28",  label: "Tech",          emoji: "💻" },
  { id: "20",  label: "Gaming",        emoji: "🎮" },
  { id: "27",  label: "Education",     emoji: "📚" },
];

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
  /** true = just fetched from YouTube this request, being saved to DB now */
  _fresh?:       boolean;
}

type SearchSource = "supabase" | "youtube" | "supabase+youtube" | "none" | null;

function fmtViews(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}K`;
  return n > 0 ? String(n) : "";
}

function YtCard({ video, onClick }: { video: YtVideo; onClick: () => void }) {
  const [err, setErr] = useState(false);
  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="group relative rounded-xl overflow-hidden border border-white/8 bg-white/4 hover:border-primary/30 text-left transition-all w-full"
    >
      <div className="aspect-video relative overflow-hidden bg-white/5">
        {video.thumbnail_url && !err ? (
          <img
            src={video.thumbnail_url}
            alt={video.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            onError={() => setErr(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-3xl">🎬</div>
        )}
        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <div className="w-10 h-10 rounded-full flex items-center justify-center shadow-xl"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            <Play className="w-5 h-5 text-black fill-black ml-0.5" />
          </div>
        </div>
        {video.view_count > 0 && (
          <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/80 text-white/60 text-[9px]">
            <Eye className="w-2.5 h-2.5" />{fmtViews(video.view_count)}
          </div>
        )}
        {video._fresh && (
          <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-green-500/90 text-[8px] font-bold text-black leading-none">
            SAVED
          </div>
        )}
      </div>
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

function YtPlayer({ video, onClose }: { video: YtVideo; onClose: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.92 }} animate={{ scale: 1 }} exit={{ scale: 0.92 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl overflow-hidden border border-white/10 bg-[#0a0a0a]"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/8 bg-white/4">
          <Youtube className="w-4 h-4 text-red-500" />
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-sm truncate">{video.title}</p>
            <p className="text-white/35 text-xs truncate">{video.channel_title}</p>
          </div>
          <button onClick={onClose} className="text-white/30 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="aspect-video bg-black relative overflow-hidden">
          <iframe
            title={video.title}
            src={`https://www.youtube.com/embed/${video.video_id}?autoplay=1&controls=0&modestbranding=1&rel=0&showinfo=0&iv_load_policy=3&fs=0&playsinline=1`}
            className="w-full h-full"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
          />
          {/* Anti-branding masks */}
          <div aria-hidden="true" style={{ position:"absolute", bottom:0, left:0, right:0, height:"14%", background:"linear-gradient(to top,#000 55%,rgba(0,0,0,0) 100%)", pointerEvents:"none", zIndex:2 }} />
          <div aria-hidden="true" style={{ position:"absolute", bottom:0, right:0, width:"30%", height:"18%", background:"#000", pointerEvents:"none", zIndex:2 }} />
          <div aria-hidden="true" style={{ position:"absolute", bottom:0, left:0, width:"35%", height:"14%", background:"#000", pointerEvents:"none", zIndex:2 }} />
          <div aria-hidden="true" style={{ position:"absolute", top:0, left:0, right:0, height:"16%", background:"linear-gradient(to bottom,rgba(0,0,0,0.96) 45%,rgba(0,0,0,0) 100%)", pointerEvents:"none", zIndex:2 }} />
        </div>
      </motion.div>
    </motion.div>
  );
}

// Source badge label + colour for the info strip
const SOURCE_META: Record<string, { label: string; color: string }> = {
  supabase:           { label: "⚡ From database",          color: "text-blue-400"  },
  youtube:            { label: "🎬 Fetched from YouTube",   color: "text-red-400"   },
  "supabase+youtube": { label: "🔀 DB + YouTube",           color: "text-yellow-400"},
  none:               { label: "No results",                color: "text-white/30"  },
};

function YouTubeTab() {
  const [videos,      setVideos]      = useState<YtVideo[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore,     setHasMore]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);
  const [search,      setSearch]      = useState("");
  const [category,    setCategory]    = useState("all");
  const [playing,     setPlaying]     = useState<YtVideo | null>(null);
  const [source,      setSource]      = useState<SearchSource>(null);
  const [savedCount,  setSavedCount]  = useState(0);
  const offsetRef   = useRef(0);
  const fetchingRef = useRef(false);

  // ── Browse mode: server-side paginated API (fast for 100k+ rows) ─────────────
  const fetchBrowse = useCallback(async (reset = false) => {
    if (fetchingRef.current && !reset) return;
    fetchingRef.current = true;
    const nextPage = reset ? 1 : (offsetRef.current + 1);
    if (reset) { setLoading(true); setVideos([]); offsetRef.current = 0; setHasMore(true); setError(null); setSource(null); }
    else        { setLoadingMore(true); }
    try {
      const params = new URLSearchParams({ page: String(nextPage), limit: String(YT_PAGE) });
      if (category !== "all") params.set("category", category);
      const res = await fetch(buildApiUrl(`/movies?${params}`));
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const data = await res.json() as {
        items: YtVideo[];
        total: number;
        page: number;
        totalPages: number;
        hasNextPage: boolean;
      };
      const items = data.items ?? [];
      setVideos((prev) => reset ? items : [...prev, ...items]);
      offsetRef.current = data.page;
      setHasMore(data.hasNextPage);
      setSource("supabase");
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
    } finally { setLoading(false); setLoadingMore(false); fetchingRef.current = false; }
  }, [category]);

  // ── Search mode: API endpoint with Supabase-first + YouTube fallback ─────────
  const fetchSearch = useCallback(async (q: string) => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setLoading(true); setVideos([]); offsetRef.current = 0;
    setHasMore(false); setError(null); setSource(null); setSavedCount(0);
    try {
      const params = new URLSearchParams({ q, limit: "30" });
      const res = await fetch(buildApiUrl(`/movies/search?${params}`));
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      const data = await res.json() as {
        items: YtVideo[];
        source: SearchSource;
        total: number;
        savedToDb: number;
      };
      setVideos(data.items ?? []);
      setSource(data.source);
      setSavedCount(data.savedToDb ?? 0);
      // Search results are a fixed batch — no infinite scroll needed
      setHasMore(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally { setLoading(false); fetchingRef.current = false; }
  }, []);

  // Category change → always browse mode
  useEffect(() => { fetchBrowse(true); }, [category]); // eslint-disable-line

  // Search input → debounced; empty → back to browse, non-empty → search mode
  useEffect(() => {
    const t = setTimeout(() => {
      if (search.trim()) fetchSearch(search.trim());
      else               fetchBrowse(true);
    }, 450);
    return () => clearTimeout(t);
  }, [search]); // eslint-disable-line

  const onEndReached = useCallback(() => {
    // Only infinite-scroll in browse mode (no active search)
    if (!search.trim() && !loadingMore && hasMore && !fetchingRef.current) fetchBrowse(false);
  }, [search, loadingMore, hasMore, fetchBrowse]);

  const isSearchMode = search.trim().length > 0;

  return (
    <div>
      {/* Category pills — hidden during active search */}
      {!isSearchMode && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-4 scrollbar-none">
          {YT_CATS.map((c) => (
            <button key={c.id} onClick={() => setCategory(c.id)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all border shrink-0",
                category === c.id
                  ? "bg-primary text-black border-primary"
                  : "bg-white/5 text-white/55 border-white/10 hover:border-white/25"
              )}>
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
      )}

      {/* Search bar */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 pointer-events-none" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search any movie, drama, or video…"
          className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/50 transition-colors"
        />
        {isSearchMode && (
          <button
            onClick={() => setSearch("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/70 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Source indicator strip — shown after a search */}
      {isSearchMode && !loading && source && source !== null && (
        <div className="flex items-center gap-3 mb-4 px-1">
          <span className={cn("text-xs", SOURCE_META[source]?.color ?? "text-white/30")}>
            {SOURCE_META[source]?.label}
          </span>
          {savedCount > 0 && (
            <span className="text-xs text-green-400/80 flex items-center gap-1">
              · <span className="inline-block w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
              {savedCount} new {savedCount === 1 ? "video" : "videos"} saved to database
            </span>
          )}
        </div>
      )}

      {/* ── States ── */}
      {loading && (
        <div className="flex flex-col items-center gap-3 py-20">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
          {isSearchMode && (
            <p className="text-white/30 text-xs">
              Checking database · fetching from YouTube if needed…
            </p>
          )}
        </div>
      )}

      {!loading && error && (
        <div className="flex flex-col items-center gap-4 py-14 text-center max-w-sm mx-auto">
          <AlertCircle className="w-9 h-9 text-white/20" />
          <div>
            <p className="text-white/55 font-medium mb-1">No videos yet</p>
            <p className="text-white/35 text-sm">Run the Python fetcher to populate this page.</p>
          </div>
          <div className="text-left w-full bg-white/4 border border-white/8 rounded-xl p-3.5 text-xs font-mono text-white/40 space-y-1.5">
            <p className="not-italic font-sans font-semibold text-white/55 text-xs mb-2">Quick start:</p>
            <p>1. Run SQL: <span className="text-primary/70">scripts/supabase-movies-setup.sql</span></p>
            <p>2. Add <span className="text-primary/70">SUPABASE_SERVICE_KEY</span> to Secrets</p>
            <p>3. <span className="text-green-400/70">python scripts/fetch-youtube.py --mock 10000</span></p>
            <p className="text-white/25"># instant 10k test videos, no API key needed</p>
          </div>
          <button onClick={() => search.trim() ? fetchSearch(search.trim()) : fetchBrowse(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/6 border border-white/10 text-white/50 text-sm hover:text-white hover:border-white/25 transition-all">
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {!loading && !error && videos.length === 0 && (
        <div className="flex flex-col items-center gap-6 py-20 px-6 text-center">
          <div className="w-20 h-20 rounded-2xl bg-white/5 border border-white/8 flex items-center justify-center">
            <Film className="w-9 h-9 text-primary/50" />
          </div>
          {search ? (
            <>
              <p className="text-white/60 text-base font-medium">No results for "{search}"</p>
              <p className="text-white/30 text-sm">Try searching "Full Movie", "Hindi Dubbed", or a Pakistani drama name</p>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <p className="text-white/70 text-base font-semibold">Movies loading soon</p>
                <p className="text-white/35 text-sm leading-relaxed max-w-xs">
                  The daily content sweep fetches full-length movies, Pakistani dramas, and Hindi-dubbed films every night at 02:00 UTC.
                </p>
              </div>
              <div className="bg-white/4 border border-white/8 rounded-xl px-5 py-4 text-left space-y-2 w-full max-w-sm">
                <p className="text-white/50 text-xs font-semibold uppercase tracking-wider">What's coming</p>
                <ul className="space-y-1.5 text-white/40 text-xs">
                  <li>🎬 Bollywood &amp; South Indian full movies</li>
                  <li>🎭 Pakistani dramas — ARY, HUM, Geo full episodes</li>
                  <li>🎥 Hollywood Hindi dubbed feature films</li>
                  <li>📽️ Lollywood — Maula Jatt, London Nahi Jaunga &amp; more</li>
                </ul>
              </div>
              <p className="text-white/20 text-xs">All videos ≥ 60 minutes · Shorts &amp; clips filtered out</p>
            </>
          )}
        </div>
      )}

      {!loading && !error && videos.length > 0 && (
        <>
          {!isSearchMode && (
            <p className="text-white/22 text-xs mb-4">{videos.length.toLocaleString()} videos loaded</p>
          )}
          <VirtualGrid
            items={videos}
            pageSize={YT_PAGE}
            gridClass="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3"
            renderItem={(v) => <YtCard key={v.video_id} video={v} onClick={() => setPlaying(v)} />}
            onEndReached={onEndReached}
          />
          {loadingMore && (
            <div className="flex justify-center py-5">
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
            </div>
          )}
          {!isSearchMode && !hasMore && videos.length > 0 && (
            <p className="text-center text-white/20 text-xs py-5">
              All {videos.length.toLocaleString()} videos loaded ✓
            </p>
          )}
        </>
      )}

      <AnimatePresence>
        {playing && <YtPlayer video={playing} onClose={() => setPlaying(null)} />}
      </AnimatePresence>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TAB 2 — Classic Films (Internet Archive)
// ══════════════════════════════════════════════════════════════════════════════

interface ArchiveMovie {
  id:           number;
  archiveId:    string;
  title:        string;
  description:  string;
  year:         number | null;
  thumbnailUrl: string | null;
  streamUrl:    string;
  pageUrl:      string | null;
  category:     string;
  language:     string | null;
}

interface MovieResponse {
  movies: ArchiveMovie[];
  total:  number;
  source: string;
  policy: string;
}

const CATEGORY_META: Record<string, { emoji: string; label: string }> = {
  documentary: { emoji: "🎬", label: "Documentary" },
  animation:   { emoji: "🎨", label: "Animation"   },
  education:   { emoji: "📚", label: "Education"   },
  news:        { emoji: "📰", label: "Newsreel"    },
  nature:      { emoji: "🌿", label: "Nature"      },
};
function catMeta(cat: string) {
  return CATEGORY_META[cat] ?? { emoji: "🎬", label: cat };
}

function ArchiveCard({ movie, onClick }: { movie: ArchiveMovie; onClick: () => void }) {
  const [imgError, setImgError] = useState(false);
  const meta = catMeta(movie.category);
  return (
    <motion.button
      whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="group relative rounded-2xl overflow-hidden border border-white/8 bg-white/4 hover:border-primary/30 text-left transition-all"
    >
      <div className="aspect-video relative overflow-hidden bg-white/5">
        {movie.thumbnailUrl && !imgError ? (
          <img src={movie.thumbnailUrl} alt={movie.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <span className="text-4xl">{meta.emoji}</span>
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-12 h-12 rounded-full flex items-center justify-center shadow-xl"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            <Play className="w-6 h-6 text-black fill-black ml-0.5" />
          </div>
        </div>
        {movie.year && (
          <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/70 text-white/70 text-[10px]">
            <Calendar className="w-2.5 h-2.5" />{movie.year}
          </div>
        )}
        <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-green-500/20 border border-green-500/30 text-green-400 text-[10px] font-medium">
          Public Domain
        </div>
      </div>
      <div className="p-3">
        <p className="text-white/90 font-medium text-sm leading-tight line-clamp-2 mb-1">{movie.title}</p>
        {movie.description && (
          <p className="text-white/35 text-xs line-clamp-2 leading-relaxed">{movie.description}</p>
        )}
        <div className="flex items-center gap-2 mt-2">
          <span className="text-[10px] text-white/30 bg-white/6 px-2 py-0.5 rounded-full">{meta.emoji} {meta.label}</span>
          {movie.language && <span className="text-[10px] text-white/20">{movie.language.toUpperCase()}</span>}
        </div>
      </div>
    </motion.button>
  );
}

function ArchivePlayer({ movie, onClose }: { movie: ArchiveMovie; onClose: () => void }) {
  const { openWebView } = useWebView();
  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl overflow-hidden border border-white/10 bg-black"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 bg-white/5">
          <Film className="w-5 h-5 text-primary" />
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-sm truncate">{movie.title}</p>
            <p className="text-white/40 text-xs">{movie.year} · {catMeta(movie.category).label} · Internet Archive</p>
          </div>
          {movie.pageUrl && (
            <button
              onClick={(e) => { e.stopPropagation(); openWebView({ url: movie.pageUrl!, title: movie.title, type: "browser" }); }}
              className="p-1.5 text-white/30 hover:text-white/70 transition-colors" title="View on Archive.org">
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={onClose} className="text-white/40 hover:text-white text-xl leading-none ml-1">✕</button>
        </div>
        <div className="aspect-video bg-black">
          <video className="w-full h-full" controls autoPlay playsInline src={movie.streamUrl} />
        </div>
        <div className="px-4 py-2.5 border-t border-white/8 bg-white/3 flex items-center gap-2 text-xs text-green-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>100% copyright-free · Public domain · Safe for AdMob monetisation</span>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ClassicFilmsTab() {
  const [movies,  setMovies]  = useState<ArchiveMovie[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(false);
  const [search,  setSearch]  = useState("");
  const [playing, setPlaying] = useState<ArchiveMovie | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res  = await fetch(buildApiUrl("/content/movies?limit=100"));
        if (!res.ok) throw new Error("Failed");
        const data = await res.json() as MovieResponse;
        setMovies(data.movies);
      } catch { setError(true); }
      finally  { setLoading(false); }
    })();
  }, []);

  const filtered = movies.filter((m) =>
    !search ||
    m.title.toLowerCase().includes(search.toLowerCase()) ||
    m.description?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      {/* Badges */}
      <div className="flex flex-wrap gap-2 mb-4">
        {[
          { icon: ShieldCheck, text: "100% Legal",       color: "text-green-400" },
          { icon: Globe2,      text: "No Copyright",     color: "text-blue-400"  },
          { icon: Film,        text: "Internet Archive", color: "text-purple-400"},
        ].map((b) => (
          <div key={b.text} className={cn("flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-white/5 border border-white/8", b.color)}>
            <b.icon className="w-3 h-3" />{b.text}
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative mb-5">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
        <input value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder="Search classic movies…"
          className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/50 transition-colors"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 py-20 text-white/40">
          <AlertCircle className="w-10 h-10" />
          <p>Failed to load movies — robot may be refreshing</p>
        </div>
      ) : (
        <>
          <p className="text-white/30 text-xs mb-4">{filtered.length} public domain films</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {filtered.map((m) => (
              <ArchiveCard key={m.id} movie={m} onClick={() => setPlaying(m)} />
            ))}
          </div>
          {filtered.length === 0 && (
            <div className="flex flex-col items-center py-20 text-white/40">
              <Film className="w-10 h-10 mb-3" />
              <p>{search ? `No movies matching "${search}"` : "No movies yet — robot is fetching"}</p>
            </div>
          )}
        </>
      )}

      <AnimatePresence>
        {playing && <ArchivePlayer movie={playing} onClose={() => setPlaying(null)} />}
      </AnimatePresence>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// Root page — tab switcher
// ══════════════════════════════════════════════════════════════════════════════

type Tab = "youtube" | "classic";

export default function FreeMoviesPage() {
  const [tab, setTab] = useState<Tab>("youtube");

  return (
    <div className="min-h-screen pt-4 pb-24 px-4 md:px-6 max-w-screen-xl mx-auto">

      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
          <Film className="w-5 h-5 text-black" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-white">Free Movies</h1>
          <p className="text-white/35 text-sm">YouTube trending + public-domain classics</p>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1.5 p-1 rounded-xl bg-white/5 border border-white/8 w-fit mb-6">
        {([
          { id: "youtube", label: "🎬 YouTube",       desc: "Supabase · Infinite scroll" },
          { id: "classic", label: "📽 Classic Films",  desc: "Internet Archive"           },
        ] as const).map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-medium transition-all",
              tab === id
                ? "bg-primary text-black shadow-sm"
                : "text-white/50 hover:text-white/80"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === "youtube" && <YouTubeTab />}
      {tab === "classic" && <ClassicFilmsTab />}
    </div>
  );
}
