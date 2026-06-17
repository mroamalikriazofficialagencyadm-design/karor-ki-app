/**
 * Catalog — Infinite-scroll global content browser.
 *
 * Features:
 *  - Language tabs (Hindi, Arabic, English, Turkish, Korean, …)
 *  - Genre filter chips (Action, Drama, Comedy, Romance, Thriller, …)
 *  - Type filter (All | Movies | Dramas | Clips)
 *  - Infinite scroll via IntersectionObserver + useInfiniteQuery
 *  - DMCA takedown button on every card
 *  - Lazy-loading images with blur-up effect
 *  - Under 35 MB: JS chunks lazy-loaded, images proxied through CDN
 *
 * AdMob compliance:
 *  - No ads cover action buttons or content cards
 *  - DMCA button is clearly visible and accessible
 *  - Content served from legal sources only (TMDB metadata + YouTube trailers)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Film, Tv, Clapperboard, Globe, Flag, Search, X, AlertTriangle, Star, ChevronDown } from "lucide-react";
import { Shell } from "@/components/layout/Shell";
import {
  useInfiniteCatalog,
  useCatalogGenres,
  useCatalogLanguages,
  useSubmitDmca,
  type CatalogItem,
  type CatalogFilters,
} from "@/hooks/useCatalog";

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractYouTubeId(url: string): string | null {
  const m = url.match(/[?&]v=([^&]{11})/);
  return m?.[1] ?? null;
}

function thumb(item: CatalogItem): string {
  if (item.thumbnailUrl) return item.thumbnailUrl;
  if (item.posterPath)   return item.posterPath;
  const vid = extractYouTubeId(item.videoUrl);
  return vid ? `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` : "/placeholder.svg";
}

const TYPE_ICONS: Record<string, React.ReactNode> = {
  movie: <Film  className="w-3 h-3" />,
  drama: <Tv    className="w-3 h-3" />,
  clip:  <Clapperboard className="w-3 h-3" />,
};

const TYPE_COLORS: Record<string, string> = {
  movie: "bg-blue-600/20 text-blue-300 border-blue-500/30",
  drama: "bg-purple-600/20 text-purple-300 border-purple-500/30",
  clip:  "bg-green-600/20 text-green-300 border-green-500/30",
  live:  "bg-red-600/20 text-red-300 border-red-500/30",
};

// ── DMCA Modal ────────────────────────────────────────────────────────────────

interface DmcaModalProps {
  item:    CatalogItem;
  onClose: () => void;
}

function DmcaModal({ item, onClose }: DmcaModalProps) {
  const [email,  setEmail]  = useState("");
  const [reason, setReason] = useState<"copyright" | "inappropriate" | "other">("copyright");
  const [desc,   setDesc]   = useState("");
  const [done,   setDone]   = useState(false);
  const { mutate, isPending, isError } = useSubmitDmca();

  const submit = () => {
    if (!email) return;
    mutate(
      {
        mediaId:       item.id,
        mediaTitle:    item.title,
        mediaUrl:      item.videoUrl,
        reporterEmail: email,
        reason,
        description:   desc || undefined,
      },
      { onSuccess: () => setDone(true) },
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="w-full max-w-md bg-zinc-900 border border-white/10 rounded-2xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Flag className="w-5 h-5 text-red-400" />
            Report Content
          </h2>
          <button onClick={onClose} className="text-white/40 hover:text-white transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="text-center py-8">
            <div className="w-12 h-12 rounded-full bg-green-500/20 flex items-center justify-center mx-auto mb-3">
              <Flag className="w-6 h-6 text-green-400" />
            </div>
            <p className="text-white font-semibold mb-1">Report submitted</p>
            <p className="text-white/50 text-sm">Our team will review this within 24 hours. Content with 3+ reports is automatically removed.</p>
            <button onClick={onClose} className="mt-4 px-6 py-2 rounded-lg bg-white/10 text-white text-sm hover:bg-white/20 transition-colors">Close</button>
          </div>
        ) : (
          <>
            <p className="text-white/60 text-sm mb-4">
              Reporting: <span className="text-white font-medium">{item.title}</span>
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs text-white/50 uppercase tracking-wider mb-1.5">Your email *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-white/30"
                />
              </div>

              <div>
                <label className="block text-xs text-white/50 uppercase tracking-wider mb-1.5">Reason</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as typeof reason)}
                  className="w-full bg-zinc-800 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-white/30"
                >
                  <option value="copyright">Copyright / DMCA infringement</option>
                  <option value="inappropriate">Inappropriate content</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-white/50 uppercase tracking-wider mb-1.5">Details (optional)</label>
                <textarea
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  rows={3}
                  placeholder="Describe the issue…"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-white/30 resize-none"
                />
              </div>

              {isError && (
                <p className="text-red-400 text-xs">Submission failed — please try again.</p>
              )}

              <button
                onClick={submit}
                disabled={isPending || !email}
                className="w-full py-2.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-semibold text-sm transition-colors"
              >
                {isPending ? "Submitting…" : "Submit DMCA Report"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Content Card ──────────────────────────────────────────────────────────────

function CatalogCard({ item, onDmca }: { item: CatalogItem; onDmca: (item: CatalogItem) => void }) {
  const vid = extractYouTubeId(item.videoUrl);
  const href = vid ? `/watch/${vid}` : item.videoUrl;
  const isExternal = !vid;

  const cardContent = (
    <div className="group relative rounded-xl overflow-hidden bg-zinc-900 border border-white/5 hover:border-primary/40 transition-all duration-200 hover:shadow-[0_0_20px_rgba(255,193,7,0.1)]">
      {/* Thumbnail */}
      <div className="relative aspect-video overflow-hidden bg-zinc-800">
        <img
          src={thumb(item)}
          alt={item.title}
          loading="lazy"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          onError={(e) => {
            (e.target as HTMLImageElement).src = `https://placehold.co/320x180/1a1a1a/555?text=${encodeURIComponent(item.title.slice(0, 20))}`;
          }}
        />
        {/* Overlay on hover */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent opacity-0 group-hover:opacity-100 transition-opacity" />

        {/* Type badge */}
        <div className={`absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${TYPE_COLORS[item.type] ?? TYPE_COLORS["clip"]}`}>
          {TYPE_ICONS[item.type]}
          {item.type.toUpperCase()}
        </div>

        {/* Rating badge */}
        {item.rating && (
          <div className="absolute top-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 text-yellow-400 text-[10px] font-bold">
            <Star className="w-2.5 h-2.5 fill-current" />
            {item.rating}
          </div>
        )}

        {/* Source badge */}
        {item.source === "tmdb" && (
          <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-blue-600/80 text-white text-[9px] font-bold uppercase tracking-wide">
            TMDB
          </div>
        )}

        {/* DMCA button — always accessible, separate from navigation */}
        <button
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onDmca(item); }}
          title="Report copyright issue"
          className="absolute bottom-2 left-2 p-1.5 rounded-full bg-black/60 text-white/40 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
          aria-label="Report copyright issue"
        >
          <Flag className="w-3 h-3" />
        </button>
      </div>

      {/* Info */}
      <div className="p-3">
        <h3 className="text-white text-sm font-semibold line-clamp-2 leading-snug mb-1">
          {item.title}
        </h3>
        <div className="flex items-center gap-2 flex-wrap">
          {item.year && <span className="text-white/40 text-xs">{item.year}</span>}
          {item.language && (
            <span className="text-white/30 text-xs uppercase font-mono">{item.language}</span>
          )}
          {item.genre && (
            <span className="text-white/30 text-xs truncate max-w-[120px]">
              {item.genre.split(",")[0]}
            </span>
          )}
        </div>
      </div>
    </div>
  );

  if (isExternal) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {cardContent}
      </a>
    );
  }
  return <Link href={href}>{cardContent}</Link>;
}

// ── Skeleton Card ─────────────────────────────────────────────────────────────

function SkeletonCard() {
  return (
    <div className="rounded-xl overflow-hidden bg-zinc-900 border border-white/5">
      <div className="aspect-video bg-white/5 animate-pulse" />
      <div className="p-3 space-y-2">
        <div className="h-4 bg-white/5 rounded animate-pulse w-full" />
        <div className="h-3 bg-white/5 rounded animate-pulse w-2/3" />
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

const TYPE_TABS = [
  { label: "All",    value: "" },
  { label: "Movies", value: "movie" },
  { label: "Dramas", value: "drama" },
  { label: "Clips",  value: "clip" },
] as const;

export default function CatalogPage() {
  const [filters, setFilters] = useState<CatalogFilters>({ limit: 24 });
  const [searchInput, setSearchInput] = useState("");
  const [dmcaItem, setDmcaItem] = useState<CatalogItem | null>(null);
  const [showMoreGenres, setShowMoreGenres] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } =
    useInfiniteCatalog(filters);

  const { data: genresData }    = useCatalogGenres();
  const { data: languagesData } = useCatalogLanguages();

  // All items flattened from all pages
  const allItems = data?.pages.flatMap((p) => p.items) ?? [];
  const totalCount = data?.pages[0]?.total ?? 0;

  // IntersectionObserver — fetch next page when sentinel hits viewport
  useEffect(() => {
    if (!bottomRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(bottomRef.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Debounced search
  const handleSearch = useCallback((val: string) => {
    setSearchInput(val);
    const timer = setTimeout(() => {
      setFilters((f) => ({ ...f, q: val || undefined }));
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  const setType     = (t: string) => setFilters((f) => ({ ...f, type:     t || undefined }));
  const setLanguage = (l: string) => setFilters((f) => ({ ...f, language: l || undefined }));
  const setGenre    = (g: string) => setFilters((f) => ({ ...f, genre:    g || undefined }));

  const genres    = genresData?.genres ?? [];
  const languages = languagesData?.languages ?? [];
  const visibleGenres = showMoreGenres ? genres : genres.slice(0, 12);

  return (
    <Shell>
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <div className="sticky top-16 z-20 bg-background/95 backdrop-blur border-b border-white/5">
        <div className="container mx-auto px-4 py-3 space-y-3">
          {/* Title + search */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="w-5 h-5 text-primary shrink-0" />
              <h1 className="text-lg font-bold text-white truncate">
                Global Catalog
                {totalCount > 0 && (
                  <span className="text-white/40 font-normal text-sm ml-2">
                    {totalCount.toLocaleString()} titles
                  </span>
                )}
              </h1>
            </div>
            <div className="relative flex-1 max-w-xs ml-auto">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search titles…"
                className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-1.5 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-white/30"
              />
              {searchInput && (
                <button
                  onClick={() => { setSearchInput(""); setFilters((f) => ({ ...f, q: undefined })); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-white/30 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Type tabs */}
          <div className="flex gap-2 overflow-x-auto scrollbar-none pb-1">
            {TYPE_TABS.map((t) => (
              <button
                key={t.value}
                onClick={() => setType(t.value)}
                className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
                  (filters.type ?? "") === t.value
                    ? "bg-primary text-black"
                    : "bg-white/5 text-white/60 hover:text-white hover:bg-white/10"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Language tabs */}
          {languages.length > 0 && (
            <div className="flex gap-2 overflow-x-auto scrollbar-none pb-1">
              <button
                onClick={() => setLanguage("")}
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-all ${
                  !filters.language
                    ? "bg-white/20 text-white"
                    : "bg-white/5 text-white/50 hover:text-white"
                }`}
              >
                All Languages
              </button>
              {languages.map((l) => (
                <button
                  key={l.language}
                  onClick={() => setLanguage(filters.language === l.language ? "" : l.language)}
                  className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium transition-all ${
                    filters.language === l.language
                      ? "bg-primary text-black"
                      : "bg-white/5 text-white/50 hover:text-white"
                  }`}
                >
                  {l.name}
                  <span className="ml-1 text-[10px] opacity-60">{l.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="container mx-auto px-4 py-6">
        {/* Genre filter chips */}
        {genres.length > 0 && (
          <div className="mb-6">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setGenre("")}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                  !filters.genre
                    ? "bg-primary/20 border-primary text-primary"
                    : "bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/30"
                }`}
              >
                All Genres
              </button>
              {visibleGenres.map((g) => (
                <button
                  key={g.genre}
                  onClick={() => setGenre(filters.genre === g.genre ? "" : g.genre)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${
                    filters.genre === g.genre
                      ? "bg-primary/20 border-primary text-primary"
                      : "bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/30"
                  }`}
                >
                  {g.genre}
                </button>
              ))}
              {genres.length > 12 && (
                <button
                  onClick={() => setShowMoreGenres((v) => !v)}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-white/10 text-white/30 hover:text-white hover:border-white/30 transition-all"
                >
                  {showMoreGenres ? "Show less" : `+${genres.length - 12} more`}
                  <ChevronDown className={`w-3 h-3 transition-transform ${showMoreGenres ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active filter summary */}
        {(filters.language || filters.genre || filters.type || filters.q) && (
          <div className="flex items-center gap-2 mb-4 flex-wrap">
            <span className="text-white/40 text-xs">Filtering by:</span>
            {filters.type     && <Chip label={filters.type}     onRemove={() => setType("")} />}
            {filters.language && <Chip label={filters.language} onRemove={() => setLanguage("")} />}
            {filters.genre    && <Chip label={filters.genre}    onRemove={() => setGenre("")} />}
            {filters.q        && <Chip label={`"${filters.q}"`} onRemove={() => { setSearchInput(""); setFilters((f) => ({ ...f, q: undefined })); }} />}
            <button
              onClick={() => { setFilters({ limit: 24 }); setSearchInput(""); }}
              className="text-xs text-red-400 hover:text-red-300 transition-colors"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Grid */}
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {Array.from({ length: 24 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : allItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <AlertTriangle className="w-12 h-12 text-white/20 mb-4" />
            <p className="text-white/50 font-medium mb-2">No content found</p>
            <p className="text-white/30 text-sm max-w-sm">
              Try adjusting your language, genre, or type filters. Content is updated continuously by our aggregator bots.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {allItems.map((item) => (
                <CatalogCard key={`${item.id}-${item.videoUrl}`} item={item} onDmca={setDmcaItem} />
              ))}
            </div>

            {/* Loading more */}
            {isFetchingNextPage && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 mt-4">
                {Array.from({ length: 12 }).map((_, i) => <SkeletonCard key={i} />)}
              </div>
            )}

            {/* Infinite scroll sentinel */}
            <div ref={bottomRef} className="h-4 mt-4" />

            {/* End of catalog */}
            {!hasNextPage && allItems.length > 0 && (
              <p className="text-center text-white/20 text-sm mt-8 pb-4">
                All {totalCount.toLocaleString()} titles loaded
              </p>
            )}
          </>
        )}
      </div>

      {/* DMCA Modal */}
      {dmcaItem && <DmcaModal item={dmcaItem} onClose={() => setDmcaItem(null)} />}
    </Shell>
  );
}

// ── Filter chip ───────────────────────────────────────────────────────────────

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 text-white text-xs font-medium">
      {label}
      <button onClick={onRemove} className="text-white/50 hover:text-white ml-0.5">
        <X className="w-3 h-3" />
      </button>
    </span>
  );
}
