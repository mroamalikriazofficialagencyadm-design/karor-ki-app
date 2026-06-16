/**
 * Education & Books Page
 *
 * Sources:
 *   • Project Gutenberg (via Gutendex API) — 70,000+ public-domain e-books,
 *     readable directly in-app via iframe. Pre-1928, copyright-free.
 *   • Open Library — metadata, covers, Internet Archive reading links.
 *   • Google Books — modern book metadata and previews.
 *
 * Policy compliance:
 *   • No copyrighted PDFs hosted or served by this app.
 *   • "Read Free" only available for genuine public-domain books (pre-1928).
 *   • Modern books show "Order Book" affiliate link (Amazon) only.
 *   • All API calls use official public APIs — zero scraping.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  BookOpen, Search, Star, Globe2,
  ShieldCheck, X, BookMarked, ChevronRight, Loader2,
  GraduationCap, Sparkles, Download, Eye, ShoppingCart,
  AlertCircle, ArrowLeft,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useWebView } from "@/context/WebViewContext";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Book {
  id:             string;
  title:          string;
  authors:        string[];
  coverUrl:       string | null;
  publishYear:    number | null;
  isbn:           string | null;
  description:    string;
  subjects:       string[];
  language:       string;
  source:         "openlibrary" | "gutenberg" | "google";
  gutenbergId?:   number;
  readUrl?:       string;
  previewUrl?:    string;
  affiliateUrl:   string;
  isPublicDomain: boolean;
  category:       string;
  downloadCount?: number;
}

interface BooksCategory {
  id:    string;
  label: string;
  emoji: string;
}

interface BooksResponse {
  books: Book[];
  total: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
function api(path: string) { return `${BASE}/api${path}`; }

const SOURCE_LABEL: Record<string, { label: string; color: string }> = {
  gutenberg:   { label: "Gutenberg",   color: "text-emerald-400" },
  openlibrary: { label: "Open Library", color: "text-blue-400"   },
  google:      { label: "Google Books", color: "text-purple-400"  },
};

const CATEGORY_GRADIENTS: Record<string, [string, string]> = {
  academic:  ["#0d1a2e", "#122040"],
  novels:    ["#1a0d1f", "#2a1030"],
  tech:      ["#001a10", "#002a1a"],
  science:   ["#001a2a", "#00253d"],
  general:   ["#1a1500", "#2a2000"],
  children:  ["#1a0d00", "#2a1800"],
  islamic:   ["#0a1a10", "#102a18"],
};

// ── In-App E-Reader Modal ──────────────────────────────────────────────────────

interface ReaderProps { book: Book; onClose: () => void }

function EReader({ book, onClose }: ReaderProps) {
  const { openWebView }                         = useWebView();
  const [loading, setLoading]                   = useState(true);
  const [error,   setError]                     = useState(false);
  const [readUrl, setReadUrl]                   = useState<string | null>(null);
  const iframeRef                               = useRef<HTMLIFrameElement>(null);
  const gradient = CATEGORY_GRADIENTS[book.category] ?? ["#1a1a2e", "#0d0d1f"];

  useEffect(() => {
    if (book.gutenbergId) {
      fetch(api(`/books/read/${book.gutenbergId}`))
        .then(r => r.json() as Promise<{ readUrl: string }>)
        .then(d => { setReadUrl(d.readUrl); })
        .catch(() => setError(true));
    } else if (book.readUrl) {
      setReadUrl(book.readUrl);
    } else {
      setError(true);
    }
  }, [book]);

  const openAffiliate = () => openWebView({
    url:        book.affiliateUrl,
    title:      book.title,
    type:       "shopping",
    sessionKey: `book-buy-${book.id}`,
    meta: {
      emoji:      "📖",
      gradient,
      subtitle:   book.authors.slice(0, 2).join(", "),
      commission: "Affiliate",
      platform:   "amazon",
    },
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      /* z-[45]: above page content (z-10), below BottomNav (z-50) so nav stays reachable.
         pb-14: leaves the 56px BottomNav strip uncovered — user can switch tabs anytime. */
      className="fixed inset-0 z-[45] flex flex-col bg-black pb-14"
    >
      {/* Reader toolbar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 bg-[#0f0f1a] flex-shrink-0">
        <button onClick={onClose} className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/10 transition-all">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-sm truncate">{book.title}</p>
          <p className="text-white/40 text-xs">{book.authors[0]} · Public Domain · Free to Read</p>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/20 text-emerald-400 text-[10px] font-semibold">
          <ShieldCheck className="w-3 h-3" /> Public Domain
        </div>
        <button
          onClick={openAffiliate}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-black"
          style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
          <ShoppingCart className="w-3.5 h-3.5" /> Buy Physical
        </button>
        <button onClick={onClose} className="p-2 text-white/30 hover:text-white/70">
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Reader content */}
      <div className="flex-1 relative overflow-hidden bg-white">
        {(loading || !readUrl) && !error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f0f1a] z-10 gap-3">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
            <p className="text-white/50 text-sm">Loading e-book…</p>
            <p className="text-white/20 text-xs">Source: Project Gutenberg</p>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f0f1a] z-10 gap-4">
            <AlertCircle className="w-10 h-10 text-red-400" />
            <p className="text-white/60 text-sm">Could not load the in-app reader</p>
            <div className="flex gap-3">
              {book.readUrl && (
                <button
                  onClick={() => openWebView({ url: book.readUrl!, title: book.title, type: "reader", sessionKey: `book-${book.id}` })}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-white/15 text-white/60 hover:text-white text-sm">
                  <BookOpen className="w-3.5 h-3.5" /> Open Reader
                </button>
              )}
              <button
                onClick={openAffiliate}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-black text-sm font-bold"
                style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
                <ShoppingCart className="w-3.5 h-3.5" /> Order Physical Copy
              </button>
            </div>
          </div>
        )}
        {readUrl && !error && (
          <iframe
            ref={iframeRef}
            src={readUrl}
            className="w-full h-full border-none"
            title={book.title}
            onLoad={() => setLoading(false)}
            onError={() => { setLoading(false); setError(true); }}
            sandbox="allow-same-origin allow-scripts allow-popups"
          />
        )}
      </div>
    </motion.div>
  );
}

// ── Book Detail Modal ─────────────────────────────────────────────────────────

function BookModal({ book, onClose, onRead }: { book: Book; onClose: () => void; onRead: () => void }) {
  const { openWebView }        = useWebView();
  const [imgErr, setImgErr]    = useState(false);
  const srcInfo                = SOURCE_LABEL[book.source] ?? { label: book.source, color: "text-white/50" };
  const gradient               = CATEGORY_GRADIENTS[book.category] ?? ["#1a1a2e", "#0d0d1f"];

  const openAffiliate = () => openWebView({
    url:        book.affiliateUrl,
    title:      book.title,
    type:       "shopping",
    sessionKey: `book-buy-${book.id}`,
    meta: {
      emoji:      "📖",
      gradient,
      subtitle:   book.authors.slice(0, 2).join(", "),
      commission: "Affiliate",
      platform:   "amazon",
    },
  });

  const openPreview = () => openWebView({
    url:        book.previewUrl!,
    title:      `Preview: ${book.title}`,
    type:       "browser",
    sessionKey: `book-preview-${book.id}`,
  });

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl overflow-hidden border border-white/10"
        style={{ background: "linear-gradient(160deg, #0f0f1a, #13131f)" }}
      >
        {/* Cover strip */}
        <div className="relative h-32 sm:h-40 overflow-hidden"
          style={{ background: `linear-gradient(135deg, ${CATEGORY_GRADIENTS[book.category]?.[0] ?? "#1a1a2e"}, ${CATEGORY_GRADIENTS[book.category]?.[1] ?? "#0d0d1f"})` }}>
          {book.coverUrl && !imgErr ? (
            <img src={book.coverUrl} alt={book.title} className="absolute inset-0 w-full h-full object-cover opacity-20"
              onError={() => setImgErr(true)} />
          ) : null}
          <div className="absolute inset-0 flex items-center gap-4 px-5">
            {/* Book cover thumbnail */}
            <div className="w-20 h-28 sm:w-24 sm:h-32 rounded-lg overflow-hidden shadow-2xl border border-white/15 flex-shrink-0 bg-white/10">
              {book.coverUrl && !imgErr
                ? <img src={book.coverUrl} alt={book.title} className="w-full h-full object-cover" onError={() => setImgErr(true)} />
                : <div className="w-full h-full flex items-center justify-center text-3xl">📚</div>
              }
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white font-bold text-lg leading-snug line-clamp-3">{book.title}</p>
              <p className="text-white/60 text-sm mt-1">{book.authors.slice(0, 2).join(", ")}</p>
              {book.publishYear && <p className="text-white/35 text-xs mt-0.5">{book.publishYear}</p>}
            </div>
          </div>
          <button onClick={onClose} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/40 flex items-center justify-center text-white/50 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Details */}
        <div className="p-5 space-y-4">
          {/* Badges */}
          <div className="flex flex-wrap gap-2">
            {book.isPublicDomain && (
              <span className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/20 text-emerald-400 font-medium">
                <ShieldCheck className="w-3 h-3" /> Public Domain · Free
              </span>
            )}
            <span className={cn("text-xs px-2.5 py-1 rounded-full bg-white/6 border border-white/10 font-medium", srcInfo.color)}>
              {srcInfo.label}
            </span>
            {book.downloadCount && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-white/5 border border-white/8 text-white/40 flex items-center gap-1">
                <Download className="w-2.5 h-2.5" />{book.downloadCount.toLocaleString()} downloads
              </span>
            )}
          </div>

          {/* Description */}
          {book.description && (
            <p className="text-white/60 text-sm leading-relaxed line-clamp-4">{book.description}</p>
          )}

          {/* Subjects */}
          {book.subjects.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {book.subjects.slice(0, 6).map(s => (
                <span key={s} className="text-[10px] text-white/35 bg-white/5 px-2 py-0.5 rounded-full">{s}</span>
              ))}
            </div>
          )}

          {/* CTA Buttons */}
          <div className="flex gap-3 pt-1">
            {book.isPublicDomain && (book.gutenbergId || book.readUrl) ? (
              <button
                onClick={onRead}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-bold text-white border border-white/15 hover:bg-white/8 transition-all"
              >
                <BookOpen className="w-4 h-4 text-emerald-400" />
                Read Free In-App
              </button>
            ) : (
              book.previewUrl && (
                <button
                  onClick={openPreview}
                  className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-bold text-white/70 border border-white/12 hover:bg-white/6 transition-all">
                  <Eye className="w-4 h-4" /> Preview
                </button>
              )
            )}
            <button
              onClick={openAffiliate}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-2xl text-sm font-bold text-black"
              style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}
            >
              <ShoppingCart className="w-4 h-4" />
              Order Book / Buy Online
            </button>
          </div>

          <p className="text-white/20 text-[10px] text-center">
            "Order Book" is an affiliate link. We earn a commission at no extra cost to you.
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Book Card ─────────────────────────────────────────────────────────────────

function BookCard({ book, onClick }: { book: Book; onClick: () => void }) {
  const [imgErr, setImgErr] = useState(false);
  const gradient = CATEGORY_GRADIENTS[book.category] ?? ["#1a1a2e", "#0d0d1f"];

  return (
    <motion.div
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className="group cursor-pointer flex flex-col rounded-2xl border border-white/8 overflow-hidden hover:border-primary/30 transition-all bg-white/2"
    >
      {/* Cover */}
      <div className="aspect-[3/4] relative overflow-hidden flex-shrink-0"
        style={{ background: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` }}>
        {book.coverUrl && !imgErr ? (
          <img src={book.coverUrl} alt={book.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            onError={() => setImgErr(true)} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-4xl">📚</div>
        )}

        {/* Public domain badge */}
        {book.isPublicDomain && (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-[9px] font-bold">
            FREE
          </div>
        )}

        {/* Source badge */}
        <div className={cn("absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-[9px] font-medium",
          SOURCE_LABEL[book.source]?.color ?? "text-white/40")}>
          {SOURCE_LABEL[book.source]?.label}
        </div>

        {/* Hover overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity gap-2">
          {book.isPublicDomain
            ? <div className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-emerald-500/80 text-white text-xs font-bold">
                <BookOpen className="w-3.5 h-3.5" /> Read Free
              </div>
            : <div className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-primary/90 text-black text-xs font-bold">
                <ShoppingCart className="w-3.5 h-3.5" /> Order Book
              </div>
          }
        </div>
      </div>

      {/* Info */}
      <div className="p-2.5 flex flex-col gap-1 flex-1">
        <p className="text-white/90 text-xs font-semibold leading-snug line-clamp-2">{book.title}</p>
        <p className="text-white/40 text-[10px] line-clamp-1">{book.authors[0]}</p>
        {book.publishYear && (
          <p className="text-white/25 text-[10px]">{book.publishYear}</p>
        )}
        {book.downloadCount && (
          <p className="text-white/20 text-[10px] flex items-center gap-0.5 mt-auto">
            <Download className="w-2.5 h-2.5" />{book.downloadCount.toLocaleString()}
          </p>
        )}
      </div>
    </motion.div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function EducationPage() {
  const [books, setBooks]           = useState<Book[]>([]);
  const [categories, setCategories] = useState<BooksCategory[]>([]);
  const [activeCategory, setCategory] = useState("all");
  const [query, setQuery]           = useState("");
  const [loading, setLoading]       = useState(true);
  const [selectedBook, setSelected] = useState<Book | null>(null);
  const [readingBook, setReading]   = useState<Book | null>(null);
  const searchTimer                 = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadBooks = useCallback(async (q: string, cat: string) => {
    setLoading(true);
    try {
      const url = api(`/books/search?q=${encodeURIComponent(q)}&category=${cat}&limit=40`);
      const res = await fetch(url);
      const data = await res.json() as BooksResponse;
      setBooks(data.books ?? []);
    } catch { setBooks([]); }
    setLoading(false);
  }, []);

  // Initial load
  useEffect(() => {
    // Load categories
    fetch(api("/books/categories"))
      .then(r => r.json() as Promise<{ categories: BooksCategory[] }>)
      .then(d => setCategories([{ id: "all", label: "All Books", emoji: "📚" }, ...(d.categories ?? [])]))
      .catch(() => {});

    loadBooks("", "all");
  }, [loadBooks]);

  // Debounced search
  const handleSearch = (val: string) => {
    setQuery(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      loadBooks(val, activeCategory);
    }, 500);
  };

  const handleCategory = (cat: string) => {
    setCategory(cat);
    loadBooks(query, cat);
  };

  // Stats
  const freeBooks    = books.filter(b => b.isPublicDomain).length;
  const modernBooks  = books.length - freeBooks;

  return (
    <div className="min-h-screen pb-28 px-4 md:px-6 max-w-screen-xl mx-auto">

      {/* ── Hero ───────────────────────────────────────────────────────────── */}
      <div className="relative mt-4 mb-7 rounded-3xl overflow-hidden border border-white/8 p-6 md:p-8"
        style={{ background: "linear-gradient(135deg, #050d1a 0%, #0d0820 50%, #071014 100%)" }}>
        <div className="absolute top-0 right-0 w-64 h-64 rounded-full blur-3xl opacity-15"
          style={{ background: "radial-gradient(circle, #3b82f6, transparent)" }} />
        <div className="absolute bottom-0 left-0 w-48 h-48 rounded-full blur-3xl opacity-10"
          style={{ background: "radial-gradient(circle, #10b981, transparent)" }} />

        <div className="relative flex flex-col md:flex-row md:items-center gap-5">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-blue-500/20 border border-blue-500/30">
                <GraduationCap className="w-4 h-4 text-blue-400" />
              </div>
              <span className="text-xs text-blue-400 font-bold tracking-widest uppercase">Education & Books</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-black text-white mb-2 leading-tight">
              Free E-Books &<br className="hidden md:block" />
              <span className="text-transparent bg-clip-text"
                style={{ backgroundImage: "linear-gradient(135deg, #60a5fa, #34d399)" }}>
                {" "}Global Library
              </span>
            </h1>
            <p className="text-white/50 text-sm max-w-md leading-relaxed">
              70,000+ public-domain classics free to read in-app. Search any topic, order physical copies with one tap.
            </p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 md:min-w-[280px]">
            {[
              { value: "70,000+", label: "Free Books",      icon: BookOpen   },
              { value: freeBooks.toString(), label: "In Library",  icon: BookMarked },
              { value: modernBooks.toString(), label: "Buy Options", icon: ShoppingCart },
            ].map(({ value, label, icon: Icon }) => (
              <div key={label} className="flex flex-col items-center gap-1 p-3 rounded-2xl bg-white/5 border border-white/8">
                <Icon className="w-4 h-4 text-blue-400" />
                <p className="text-white font-bold text-base leading-none">{value}</p>
                <p className="text-white/40 text-[10px] text-center">{label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Trust badges */}
        <div className="relative flex flex-wrap gap-2 mt-5">
          {[
            { icon: ShieldCheck, text: "100% Legal — Official APIs Only",   color: "text-emerald-400" },
            { icon: Globe2,      text: "Open Library + Gutenberg + Google", color: "text-blue-400"    },
            { icon: BookOpen,    text: "In-App E-Reader (Public Domain)",   color: "text-purple-400"  },
            { icon: Sparkles,    text: "Affiliate Buy Links (10% Commish)",  color: "text-yellow-400"  },
          ].map((b) => (
            <div key={b.text} className={cn("flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-white/6 border border-white/8", b.color)}>
              <b.icon className="w-3 h-3" />{b.text}
            </div>
          ))}
        </div>
      </div>

      {/* ── Search bar ─────────────────────────────────────────────────────── */}
      <div className="relative mb-5">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-white/30" />
        <input
          value={query}
          onChange={e => handleSearch(e.target.value)}
          placeholder="Search books, topics, authors… (e.g. 'Python', 'Shakespeare', 'Algebra')"
          className="w-full pl-12 pr-4 py-3.5 rounded-2xl bg-white/5 border border-white/12 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-blue-500/50 transition-colors"
        />
        {loading && (
          <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 animate-spin" />
        )}
      </div>

      {/* ── Legal notice ───────────────────────────────────────────────────── */}
      <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-blue-500/8 border border-blue-500/20 mb-5 text-xs text-blue-300/80">
        <ShieldCheck className="w-4 h-4 flex-shrink-0 mt-0.5 text-blue-400" />
        <p>
          <strong className="text-blue-300">Legal Notice:</strong> All e-books readable in-app are sourced from Project Gutenberg and are in the public domain (copyright expired). Modern books are linked to official retailers via affiliate links — no copyrighted content is hosted by this app.
        </p>
      </div>

      {/* ── Category tabs ──────────────────────────────────────────────────── */}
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
                  ? "text-black border-blue-500/30"
                  : "border-white/10 text-white/50 bg-white/4 hover:text-white hover:bg-white/8",
              )}
              style={active ? { background: "linear-gradient(135deg, #3b82f6, #60a5fa)" } : {}}
            >
              <span>{cat.emoji}</span> {cat.label}
            </button>
          );
        })}
      </div>

      {/* ── Book Grid ──────────────────────────────────────────────────────── */}
      {loading ? (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8 gap-3">
          {Array.from({ length: 16 }).map((_, i) => (
            <div key={i} className="rounded-2xl overflow-hidden border border-white/6 animate-pulse">
              <div className="aspect-[3/4] bg-white/5" />
              <div className="p-2.5 space-y-1.5">
                <div className="h-3 bg-white/5 rounded w-full" />
                <div className="h-2.5 bg-white/4 rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : books.length === 0 ? (
        <div className="flex flex-col items-center py-20 text-white/40">
          <BookOpen className="w-12 h-12 mb-3" />
          <p className="text-base">{query ? `No books found for "${query}"` : "Loading library…"}</p>
          <p className="text-xs mt-1 text-white/25">Try a different search term or category</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-4">
            <p className="text-white/30 text-xs">
              {books.length} books · <span className="text-emerald-400">{freeBooks} free to read</span>
              {modernBooks > 0 && <span className="text-white/20"> · {modernBooks} buy online</span>}
            </p>
            <p className="text-white/20 text-xs">Powered by Gutenberg · Open Library · Google Books</p>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8 gap-3">
            {books.map((book) => (
              <BookCard key={book.id} book={book} onClick={() => setSelected(book)} />
            ))}
          </div>
        </>
      )}

      {/* ── How it works ───────────────────────────────────────────────────── */}
      <div className="mt-10 rounded-2xl border border-white/8 p-5 bg-white/3">
        <h3 className="text-white font-bold mb-4 flex items-center gap-2">
          <BookMarked className="w-4 h-4 text-blue-400" /> How the E-Book Library Works
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-5">
          {[
            { icon: "📖", title: "Search Any Topic",   desc: "Search millions of books across Open Library, Project Gutenberg, and Google Books simultaneously." },
            { icon: "✅", title: "Free Public Domain", desc: "Books published before 1928 are in the public domain. Read them completely free, directly in-app." },
            { icon: "📦", title: "Order Physical Copy", desc: "Every book has an 'Order Book' affiliate link to Amazon. Buy the real paperback/hardcover with one tap." },
            { icon: "💰", title: "Earn Commission",    desc: "When users buy books via your affiliate link, you earn up to 10% commission through Amazon Associates." },
          ].map(s => (
            <div key={s.title} className="flex gap-3">
              <div className="w-8 h-8 rounded-xl flex-shrink-0 flex items-center justify-center text-lg bg-blue-500/15 border border-blue-500/20">
                {s.icon}
              </div>
              <div>
                <p className="text-white font-semibold text-sm mb-1">{s.title}</p>
                <p className="text-white/40 text-xs leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Book Detail Modal ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {selectedBook && (
          <BookModal
            book={selectedBook}
            onClose={() => setSelected(null)}
            onRead={() => { setReading(selectedBook); setSelected(null); }}
          />
        )}
      </AnimatePresence>

      {/* ── In-App E-Reader ──────────────────────────────────────────────── */}
      <AnimatePresence>
        {readingBook && (
          <EReader
            book={readingBook}
            onClose={() => setReading(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
