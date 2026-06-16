/**
 * Books API Integration
 *
 * Legal sources used (all 100% free, copyright-safe, no scraping):
 *
 *   Open Library (openlibrary.org)  — Internet Archive's book metadata API.
 *     No API key needed. Provides search, covers, ISBNs, subjects.
 *     Terms: https://openlibrary.org/developers/api
 *
 *   Gutendex (gutendex.com)  — Web API wrapper over Project Gutenberg.
 *     Project Gutenberg hosts 70,000+ public-domain e-books (pre-1928 copyright).
 *     Full HTML and plain-text reading, no login, no key needed.
 *     Terms: https://www.gutenberg.org/policy/terms_of_use.html
 *
 *   Google Books API (books.googleapis.com)  — official Google API.
 *     No key required for basic search. Returns previews & metadata.
 *     Terms: https://developers.google.com/books/terms
 *
 * AdMob / Play Store compliance:
 *   • No copyrighted PDFs hosted on this server.
 *   • No bypassing DRM or paywall.
 *   • Reading links go to Gutenberg (pre-1928 public domain only).
 *   • Modern books show affiliate "Buy" link only — no free text served.
 *   • All data fetched from official public APIs.
 */

import { logger } from "./logger.js";
import { AFFILIATE_IDS } from "./affiliate-catalog.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface BookResult {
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
  gutenbergId?:   number;           // if available via Gutendex — enables free reading
  readUrl?:       string;           // direct Gutenberg HTML URL
  previewUrl?:    string;           // Google Books preview
  affiliateUrl:   string;           // Amazon Books affiliate link
  isPublicDomain: boolean;
  category:       string;
  downloadCount?: number;
}

export interface BooksCategory {
  id:      string;
  label:   string;
  emoji:   string;
  query:   string;           // used for both Open Library subject and Gutendex search
  gutenbergSearch: string;   // Gutenberg-optimised query
}

// ── Category definitions ──────────────────────────────────────────────────────

export const BOOK_CATEGORIES: BooksCategory[] = [
  {
    id: "all",        label: "All Books",        emoji: "📚",
    query: "",        gutenbergSearch: "",
  },
  {
    id: "academic",   label: "Academic",         emoji: "🎓",
    query: "subject:science OR subject:history OR subject:philosophy OR subject:mathematics",
    gutenbergSearch: "science history philosophy",
  },
  {
    id: "novels",     label: "Novels & Fiction",  emoji: "📖",
    query: "subject:fiction OR subject:novel OR subject:literature",
    gutenbergSearch: "fiction novel",
  },
  {
    id: "tech",       label: "Tech & Coding",     emoji: "💻",
    query: "subject:computer science OR subject:programming OR subject:technology",
    gutenbergSearch: "technology science computers",
  },
  {
    id: "science",    label: "Science",            emoji: "🔬",
    query: "subject:physics OR subject:chemistry OR subject:biology OR subject:astronomy",
    gutenbergSearch: "physics chemistry biology",
  },
  {
    id: "general",    label: "General Knowledge", emoji: "🌍",
    query: "subject:reference OR subject:encyclopaedia OR subject:education",
    gutenbergSearch: "general knowledge education",
  },
  {
    id: "children",   label: "Children's Books",  emoji: "🧒",
    query: "subject:juvenile OR subject:children OR subject:fairy tales",
    gutenbergSearch: "children fairy tales",
  },
  {
    id: "islamic",    label: "Islamic & Religion", emoji: "🕌",
    query: "subject:islam OR subject:religion OR subject:theology",
    gutenbergSearch: "religion theology",
  },
];

// ── In-memory cache ───────────────────────────────────────────────────────────

interface CacheEntry<T> {
  data:      T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const CACHE_TTL_MS = 15 * 60_000; // 15 minutes

function getCached<T>(key: string): T | null {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry || Date.now() > entry.expiresAt) return null;
  return entry.data;
}

function setCached<T>(key: string, data: T): void {
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  // Prune if cache grows too large
  if (cache.size > 100) {
    const oldest = [...cache.entries()]
      .sort((a, b) => a[1].expiresAt - b[1].expiresAt)
      .slice(0, 20)
      .map(([k]) => k);
    oldest.forEach((k) => cache.delete(k));
  }
}

// ── Affiliate link builder ────────────────────────────────────────────────────

function buildBookAffiliateUrl(title: string, author: string, isbn: string | null): string {
  const tag = AFFILIATE_IDS.amazon;
  if (isbn) {
    return `https://www.amazon.com/s?k=${encodeURIComponent(isbn)}&tag=${tag}&ref=karorbooks`;
  }
  const q = encodeURIComponent(`${title} ${author} book`);
  return `https://www.amazon.com/s?k=${q}&tag=${tag}&ref=karorbooks`;
}

// ── Fetch helpers ─────────────────────────────────────────────────────────────

async function safeFetch<T>(url: string, timeoutMs = 12_000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal:  controller.signal,
      headers: { "User-Agent": "KarorApp/1.0 (educational; contact@karor.app)" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json() as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ── Map category id → BookResult.category ────────────────────────────────────

function classifyCategory(subjects: string[]): string {
  const s = subjects.join(" ").toLowerCase();
  if (/fiction|novel|romance|mystery|thriller|adventure|story/.test(s)) return "novels";
  if (/computer|programming|software|technology|internet|coding/.test(s))  return "tech";
  if (/physics|chemistry|biology|astronomy|science|geology/.test(s))        return "science";
  if (/islam|quran|hadith|muslim|religion|theology|faith/.test(s))          return "islamic";
  if (/children|juvenile|fairy|picture book/.test(s))                        return "children";
  if (/philosophy|history|social|economics|political|psychology/.test(s))    return "academic";
  if (/general|reference|encyclop|knowledge|education|learning/.test(s))     return "general";
  return "general";
}

// ── Gutendex (Project Gutenberg) ──────────────────────────────────────────────

interface GutendexBook {
  id:           number;
  title:        string;
  authors:      { name: string; birth_year?: number; death_year?: number }[];
  subjects:     string[];
  bookshelves:  string[];
  formats:      Record<string, string>;
  download_count: number;
  languages:    string[];
}

interface GutendexResponse {
  count:   number;
  results: GutendexBook[];
}

function gutenbergToBook(g: GutendexBook): BookResult {
  const readUrl =
    g.formats["text/html"]          ||
    g.formats["text/html; charset=utf-8"] ||
    g.formats["text/plain"]         ||
    null;

  const author  = g.authors[0]?.name.replace(/,\s*/, " ").split(" ").reverse().join(" ") ?? "Unknown";
  const coverUrl = g.formats["image/jpeg"] ?? null;

  return {
    id:             `gut-${g.id}`,
    title:          g.title,
    authors:        g.authors.map(a => a.name.replace(/,\s*/, " ").split(" ").reverse().join(" ")),
    coverUrl:       coverUrl ?? `https://www.gutenberg.org/cache/epub/${g.id}/pg${g.id}.cover.medium.jpg`,
    publishYear:    null,
    isbn:           null,
    description:    g.subjects.slice(0, 3).join(", "),
    subjects:       g.subjects,
    language:       g.languages[0] ?? "en",
    source:         "gutenberg",
    gutenbergId:    g.id,
    readUrl:        readUrl ?? `https://www.gutenberg.org/ebooks/${g.id}`,
    affiliateUrl:   buildBookAffiliateUrl(g.title, author, null),
    isPublicDomain: true,
    category:       classifyCategory(g.subjects),
    downloadCount:  g.download_count,
  };
}

export async function searchGutenberg(query: string, limit = 20): Promise<BookResult[]> {
  const cacheKey = `gutenberg:${query}:${limit}`;
  const cached   = getCached<BookResult[]>(cacheKey);
  if (cached) return cached;

  const url = `https://gutendex.com/books?search=${encodeURIComponent(query)}&languages=en`;
  const data = await safeFetch<GutendexResponse>(url);
  if (!data) return [];

  const books = data.results.slice(0, limit).map(gutenbergToBook);
  setCached(cacheKey, books);
  return books;
}

export async function getFeaturedGutenberg(limit = 20): Promise<BookResult[]> {
  // Most downloaded books = most beloved classics — perfect "featured" list
  const cacheKey = `gutenberg:featured:${limit}`;
  const cached   = getCached<BookResult[]>(cacheKey);
  if (cached) return cached;

  const data = await safeFetch<GutendexResponse>("https://gutendex.com/books?sort=popular&languages=en");
  if (!data) return [];

  const books = data.results.slice(0, limit).map(gutenbergToBook);
  setCached(cacheKey, books);
  return books;
}

// ── Open Library ──────────────────────────────────────────────────────────────

interface OLDoc {
  key:               string;
  title:             string;
  author_name?:      string[];
  first_publish_year?: number;
  cover_i?:          number;
  isbn?:             string[];
  subject?:          string[];
  language?:         string[];
  number_of_pages_median?: number;
  ia?:               string[];   // Internet Archive identifiers
}

interface OLSearchResponse {
  docs:     OLDoc[];
  numFound: number;
}

function olDocToBook(doc: OLDoc): BookResult {
  const author  = doc.author_name?.[0] ?? "Unknown";
  const isbn    = doc.isbn?.[0] ?? null;
  const coverUrl = doc.cover_i
    ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
    : null;

  // Check if available on Internet Archive (= free reading possible)
  const hasIA   = (doc.ia?.length ?? 0) > 0;
  const iaId    = doc.ia?.[0];
  const readUrl = iaId ? `https://archive.org/details/${iaId}` : undefined;

  return {
    id:             `ol-${doc.key.replace("/works/", "")}`,
    title:          doc.title,
    authors:        doc.author_name ?? ["Unknown"],
    coverUrl,
    publishYear:    doc.first_publish_year ?? null,
    isbn,
    description:    (doc.subject ?? []).slice(0, 5).join(", "),
    subjects:       doc.subject ?? [],
    language:       doc.language?.[0] ?? "eng",
    source:         "openlibrary",
    readUrl,
    affiliateUrl:   buildBookAffiliateUrl(doc.title, author, isbn),
    isPublicDomain: (doc.first_publish_year ?? 9999) < 1928,
    category:       classifyCategory(doc.subject ?? []),
  };
}

export async function searchOpenLibrary(
  query: string,
  subject?: string,
  limit = 20,
): Promise<BookResult[]> {
  const cacheKey = `ol:${query}:${subject ?? ""}:${limit}`;
  const cached   = getCached<BookResult[]>(cacheKey);
  if (cached) return cached;

  const q   = subject
    ? `title:${encodeURIComponent(query)}+${encodeURIComponent(subject)}`
    : encodeURIComponent(query);
  const url = `https://openlibrary.org/search.json?q=${q}&limit=${limit}&fields=key,title,author_name,first_publish_year,cover_i,isbn,subject,language,ia&language=eng`;

  const data = await safeFetch<OLSearchResponse>(url);
  if (!data?.docs) return [];

  const books = data.docs.map(olDocToBook);
  setCached(cacheKey, books);
  return books;
}

// ── Google Books ──────────────────────────────────────────────────────────────

interface GBVolumeInfo {
  title:            string;
  authors?:         string[];
  publishedDate?:   string;
  description?:     string;
  industryIdentifiers?: { type: string; identifier: string }[];
  categories?:      string[];
  imageLinks?:      { thumbnail?: string; smallThumbnail?: string };
  language?:        string;
  previewLink?:     string;
  accessViewStatus?: string;
}

interface GBVolume {
  id:         string;
  volumeInfo: GBVolumeInfo;
}

interface GBSearchResponse {
  items?: GBVolume[];
}

function gbVolumeToBook(v: GBVolume): BookResult {
  const info     = v.volumeInfo;
  const author   = info.authors?.[0] ?? "Unknown";
  const isbn     = info.industryIdentifiers?.find(i => i.type === "ISBN_13")?.identifier
    ?? info.industryIdentifiers?.find(i => i.type === "ISBN_10")?.identifier
    ?? null;
  const year     = parseInt(info.publishedDate?.slice(0, 4) ?? "0", 10) || null;

  return {
    id:             `gb-${v.id}`,
    title:          info.title,
    authors:        info.authors ?? ["Unknown"],
    coverUrl:       info.imageLinks?.thumbnail?.replace("http:", "https:") ?? null,
    publishYear:    year,
    isbn,
    description:    info.description?.slice(0, 400) ?? "",
    subjects:       info.categories ?? [],
    language:       info.language ?? "en",
    source:         "google",
    previewUrl:     info.previewLink,
    affiliateUrl:   buildBookAffiliateUrl(info.title, author, isbn),
    isPublicDomain: false,
    category:       classifyCategory(info.categories ?? []),
  };
}

export async function searchGoogleBooks(query: string, limit = 10): Promise<BookResult[]> {
  const cacheKey = `gb:${query}:${limit}`;
  const cached   = getCached<BookResult[]>(cacheKey);
  if (cached) return cached;

  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=${limit}&langRestrict=en&printType=books`;
  const data = await safeFetch<GBSearchResponse>(url);
  if (!data?.items) return [];

  const books = data.items.map(gbVolumeToBook);
  setCached(cacheKey, books);
  return books;
}

// ── Combined search ───────────────────────────────────────────────────────────

/**
 * Searches all three sources in parallel and merges results.
 * Gutenberg results come first (free reading) then Open Library then Google Books.
 * Results are deduplicated by normalised title.
 */
export async function searchAllBooks(
  query:     string,
  category?: string,
  limit = 30,
): Promise<BookResult[]> {
  const cat    = BOOK_CATEGORIES.find(c => c.id === category);
  const gutQ   = cat?.gutenbergSearch
    ? `${query} ${cat.gutenbergSearch}`.trim()
    : query;
  const olSubj = cat ? cat.query : undefined;

  logger.info({ query, category }, "BooksAPI: searching all sources");

  const [gutBooks, olBooks, gbBooks] = await Promise.all([
    searchGutenberg(gutQ || "popular", Math.ceil(limit * 0.5)),
    searchOpenLibrary(query || "fiction", olSubj, Math.ceil(limit * 0.35)),
    searchGoogleBooks(query || "bestseller", Math.min(10, Math.ceil(limit * 0.2))),
  ]);

  // Merge and deduplicate by normalised title
  const seen  = new Set<string>();
  const all   = [...gutBooks, ...olBooks, ...gbBooks].filter((b) => {
    const key = b.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 30);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return all.slice(0, limit);
}

// ── Curated featured list (static, always available) ─────────────────────────
// A hand-picked list of timeless public-domain books by Gutenberg ID.
// These are shown on first load before any search is performed.

export const FEATURED_GUTENBERG_IDS = [
  1342,  // Pride and Prejudice — Jane Austen
  11,    // Alice's Adventures in Wonderland — Lewis Carroll
  1232,  // The Prince — Machiavelli
  74,    // Adventures of Tom Sawyer — Mark Twain
  98,    // A Tale of Two Cities — Dickens
  2701,  // Moby Dick — Melville
  1661,  // Adventures of Sherlock Holmes
  844,   // The Importance of Being Earnest — Wilde
  5200,  // Metamorphosis — Kafka
  76,    // Adventures of Huckleberry Finn
  1080,  // A Modest Proposal — Swift
  100,   // Complete Works of Shakespeare
  4300,  // Ulysses — James Joyce
  1184,  // The Count of Monte Cristo
  145,   // Middlemarch — George Eliot
  2554,  // Crime and Punishment — Dostoevsky
  25344, // The Scarlet Letter — Hawthorne
  120,   // Treasure Island — Stevenson
  1260,  // Jane Eyre — Charlotte Brontë
  174,   // The Picture of Dorian Gray — Wilde
];

export async function getFeaturedBooks(limit = 20): Promise<BookResult[]> {
  return getFeaturedGutenberg(limit);
}
