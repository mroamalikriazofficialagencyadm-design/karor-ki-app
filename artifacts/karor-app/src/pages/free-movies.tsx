/**
 * Free Movies Page — Public Domain Films from Internet Archive
 *
 * 100% legal public-domain movies (pre-1928 copyright expiry + CC-licensed).
 * Auto-fetched and validated by the Content Management Robot.
 */
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Film, Play, Calendar, Globe2, ShieldCheck,
  Search, Loader2, AlertCircle, ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWebView } from "@/context/WebViewContext";

interface Movie {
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
  movies:  Movie[];
  total:   number;
  source:  string;
  policy:  string;
}

function buildApiUrl(path: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  return `${base}/api${path}`;
}

const CATEGORY_META: Record<string, { emoji: string; label: string }> = {
  documentary:  { emoji: "🎬", label: "Documentary" },
  animation:    { emoji: "🎨", label: "Animation"   },
  education:    { emoji: "📚", label: "Education"   },
  news:         { emoji: "📰", label: "Newsreel"    },
  nature:       { emoji: "🌿", label: "Nature"      },
};

function catMeta(cat: string) {
  return CATEGORY_META[cat] ?? { emoji: "🎬", label: cat };
}

// ── Movie Card ────────────────────────────────────────────────────────────────

function MovieCard({ movie, onClick }: { movie: Movie; onClick: () => void }) {
  const [imgError, setImgError] = useState(false);
  const meta = catMeta(movie.category);

  return (
    <motion.button
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="group relative rounded-2xl overflow-hidden border border-white/8 bg-white/4 hover:border-primary/30 text-left transition-all"
    >
      {/* Thumbnail */}
      <div className="aspect-video relative overflow-hidden bg-white/5">
        {movie.thumbnailUrl && !imgError ? (
          <img
            src={movie.thumbnailUrl}
            alt={movie.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <span className="text-4xl">{meta.emoji}</span>
          </div>
        )}

        {/* Play overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-12 h-12 rounded-full flex items-center justify-center shadow-xl"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            <Play className="w-6 h-6 text-black fill-black ml-0.5" />
          </div>
        </div>

        {/* Year badge */}
        {movie.year && (
          <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/70 text-white/70 text-[10px]">
            <Calendar className="w-2.5 h-2.5" />
            {movie.year}
          </div>
        )}

        {/* Public domain badge */}
        <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-green-500/20 border border-green-500/30 text-green-400 text-[10px] font-medium">
          Public Domain
        </div>
      </div>

      {/* Info */}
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

// ── Movie Player Modal ────────────────────────────────────────────────────────

function MoviePlayer({ movie, onClose }: { movie: Movie; onClose: () => void }) {
  const { openWebView } = useWebView();
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.9 }}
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
              onClick={e => { e.stopPropagation(); openWebView({ url: movie.pageUrl!, title: movie.title, type: "browser" }); }}
              className="p-1.5 text-white/30 hover:text-white/70 transition-colors"
              title="View on Archive.org">
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
          <button onClick={onClose} className="text-white/40 hover:text-white text-xl leading-none ml-1">✕</button>
        </div>

        <div className="aspect-video bg-black">
          <video
            className="w-full h-full"
            controls
            autoPlay
            playsInline
            src={movie.streamUrl}
          />
        </div>

        <div className="px-4 py-2.5 border-t border-white/8 bg-white/3 flex items-center gap-2 text-xs text-green-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>100% copyright-free · Public domain · Safe for AdMob monetisation</span>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function FreeMoviesPage() {
  const [movies, setMovies]       = useState<Movie[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(false);
  const [search, setSearch]       = useState("");
  const [playing, setPlaying]     = useState<Movie | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetch(buildApiUrl("/content/movies?limit=100"));
        if (!res.ok) throw new Error("Failed");
        const data = await res.json() as MovieResponse;
        setMovies(data.movies);
      } catch {
        setError(true);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = movies.filter((m) =>
    !search || m.title.toLowerCase().includes(search.toLowerCase()) ||
    m.description?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen pt-4 pb-24 px-4 md:px-6 max-w-screen-xl mx-auto">

      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            <Film className="w-5 h-5 text-black" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Free Classic Movies</h1>
            <p className="text-white/40 text-sm">Public domain films from Internet Archive · Auto-curated</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-3">
          {[
            { icon: ShieldCheck, text: "100% Legal", color: "text-green-400" },
            { icon: Globe2,      text: "No Copyright", color: "text-blue-400" },
            { icon: Film,        text: "Internet Archive", color: "text-purple-400" },
          ].map((b) => (
            <div key={b.text} className={cn("flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-white/5 border border-white/8", b.color)}>
              <b.icon className="w-3 h-3" />{b.text}
            </div>
          ))}
        </div>
      </div>

      {/* Search */}
      <div className="relative mb-6">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search movies…"
          className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/50 transition-colors"
        />
      </div>

      {/* Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 py-20 text-white/40">
          <AlertCircle className="w-10 h-10" />
          <p>Failed to load movies — robot may be refreshing</p>
        </div>
      ) : (
        <div>
          <p className="text-white/30 text-xs mb-4">{filtered.length} public domain films</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {filtered.map((m) => (
              <MovieCard key={m.id} movie={m} onClick={() => setPlaying(m)} />
            ))}
          </div>
          {filtered.length === 0 && (
            <div className="flex flex-col items-center py-20 text-white/40">
              <Film className="w-10 h-10 mb-3" />
              <p>{search ? `No movies matching "${search}"` : "No movies yet — robot is fetching"}</p>
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {playing && <MoviePlayer movie={playing} onClose={() => setPlaying(null)} />}
      </AnimatePresence>
    </div>
  );
}
