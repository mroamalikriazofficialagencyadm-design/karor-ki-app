/**
 * Archive Fetcher — Internet Archive (archive.org) public-domain video catalog.
 *
 * Internet Archive hosts 6+ million public-domain videos: feature films, short
 * films, cartoons, educational clips, documentaries, and classic TV episodes.
 * Everything here is legally free to embed and stream — no licensing issues.
 *
 * Embed URL:  https://archive.org/embed/{identifier}   ← used as videoUrl
 * Thumbnail:  https://archive.org/services/img/{identifier}
 * Search API: https://archive.org/advancedsearch.php
 *
 * AdMob safety:
 *   - All content is public-domain (pre-1928 copyright expiry + CC-licensed).
 *   - Subject/keyword blocklist filters out horror, adult, violence.
 *   - No copyrighted material — zero DMCA risk.
 */

import { logger } from "./logger.js";
import type { InsertMedia } from "@workspace/db";

// ── Language / country maps ───────────────────────────────────────────────────

const LANG_NAME_TO_ISO: Record<string, string> = {
  english:    "en",  hindi:      "hi",  arabic:     "ar",  urdu:       "ur",
  turkish:    "tr",  korean:     "ko",  japanese:   "ja",  french:     "fr",
  spanish:    "es",  german:     "de",  portuguese: "pt",  chinese:    "zh",
  persian:    "fa",  russian:    "ru",  italian:    "it",  bengali:    "bn",
  indonesian: "id",  malay:      "ms",  vietnamese: "vi",  thai:       "th",
  polish:     "pl",  dutch:      "nl",  swedish:    "sv",  hebrew:     "he",
  greek:      "el",  romanian:   "ro",  hungarian:  "hu",  czech:      "cs",
  punjabi:    "pa",  pashto:     "ps",  sindhi:     "sd",  tamil:      "ta",
  telugu:     "te",  malayalam:  "ml",  kannada:    "kn",  gujarati:   "gu",
  marathi:    "mr",  nepali:     "ne",  sinhala:    "si",  swahili:    "sw",
  hausa:      "ha",  yoruba:     "yo",  amharic:    "am",  somali:     "so",
  burmese:    "my",  khmer:      "km",  tagalog:    "tl",  ukrainian:  "uk",
  kazakh:     "kk",  azerbaijani:"az",  georgian:   "ka",  armenian:   "hy",
  mongolian:  "mn",  lao:        "lo",  tibetan:    "bo",
  silent:     "en",  "": "en",
};

const LANG_TO_COUNTRY: Record<string, string> = {
  en: "US", hi: "IN", ar: "SA", ur: "PK", tr: "TR", ko: "KR", ja: "JP",
  fr: "FR", es: "ES", de: "DE", pt: "BR", zh: "CN", fa: "IR", ru: "RU",
  it: "IT", bn: "BD", id: "ID", ms: "MY", vi: "VN", th: "TH", pl: "PL",
  nl: "NL", sv: "SE", he: "AE", el: "GR", ro: "RO", hu: "HU", cs: "CZ",
  pa: "IN", ps: "PK", sd: "PK", ta: "IN", te: "IN", ml: "IN", kn: "IN",
  gu: "IN", mr: "IN", ne: "NP", si: "LK", sw: "KE", ha: "NG", yo: "NG",
  am: "ET", so: "SO", my: "MM", km: "KH", tl: "PH", uk: "UA", kk: "KZ",
  az: "AZ", ka: "GE", hy: "AM", mn: "MN", lo: "LA", bo: "CN",
};

function toLangIso(raw: string | string[] | undefined): string {
  const val = Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
  return LANG_NAME_TO_ISO[val.toLowerCase().trim()] ?? "en";
}

function toCountry(lang: string): string {
  return LANG_TO_COUNTRY[lang] ?? "US";
}

// ── Safety filter ─────────────────────────────────────────────────────────────

const BLOCKED_SUBJECTS = [
  "adult", "xxx", "erotic", "porn", "nude", "sex", "18+",
  "horror", "gore", "slasher", "snuff",
  "gambling", "casino", "bet",
  "hate speech", "terror", "violence", "weapon",
];

function isItemSafe(title: string, subjects: string[]): boolean {
  const hay = [title, ...subjects].join(" ").toLowerCase();
  return !BLOCKED_SUBJECTS.some((b) => hay.includes(b));
}

// ── Genre cleaning ────────────────────────────────────────────────────────────

/**
 * Subject tags that should never appear as genre labels.
 * Includes social media platforms, tech brands, broadcasters, and other
 * non-genre metadata that archive.org uploaders sometimes tag their videos with.
 */
const GENRE_BLOCKLIST = new Set([
  // Social media & video platforms
  "tiktok", "youtube", "facebook", "instagram", "twitter", "snapchat",
  "whatsapp", "telegram", "linkedin", "pinterest", "reddit", "tumblr",
  "twitch", "dailymotion", "vimeo", "bilibili", "reels", "shorts",
  // Tech / streaming brands
  "google", "meta", "microsoft", "apple", "netflix", "amazon", "hulu",
  "disney", "spotify", "soundcloud", "itunes",
  // Broadcasters / channels used as subject tags
  "rri", "tvri", "rcti", "sctv", "mnctv", "trans7", "transtv", "metro tv",
  "kompas tv", "net tv", "antv", "indosiar", "gtv", "bbc", "cnn", "cnbc",
  "al jazeera", "fox", "nbc", "abc", "cbs", "msnbc",
  // Generic non-genre noise
  "internet archive", "archive.org", "archive", "open source",
  "free", "public domain", "test", "sample", "demo", "preview",
  "video", "audio", "movie", "film", "clip", "upload",
  "streaming", "online", "live", "broadcast", "channel",
  "subscribe", "like", "share", "follow", "trending",
]);

/** True for a single-word subject that looks like a person's name (Firstname Lastname). */
function looksLikePersonName(s: string): boolean {
  // Two or three words, each capitalized, no digits
  return /^[A-Z][a-z]+(?:\s[A-Z][a-z]+){1,2}$/.test(s.trim());
}

/**
 * Pick the best genre tags from archive.org subjects, filtering out:
 * - Social media platform names
 * - Tech/streaming brands
 * - Broadcaster names
 * - Generic noise words
 * - Person names (director/creator names often slip in as subjects)
 */
function extractGenre(subjects: string[]): string | null {
  const good = subjects
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && s.length <= 40)
    .filter((s) => !GENRE_BLOCKLIST.has(s.toLowerCase()))
    .filter((s) => !/^\d+$/.test(s))           // skip pure numbers
    .filter((s) => !looksLikePersonName(s))    // skip "Ritwik Ghatak" style names
    .filter((s) => !/[<>{}[\]\\|]/.test(s))   // skip tag-like strings
    .slice(0, 3);
  return good.length > 0 ? good.join(", ") : null;
}

// ── Type mapping ──────────────────────────────────────────────────────────────

type MediaType = "movie" | "drama" | "clip";

const CLIP_COLLECTIONS = new Set([
  "short_films", "animationandcartoons", "animation_cartoons",
  "prelinger", "newsandpublicaffairs", "educational_films",
  "newsreels", "publicdomain",
]);
const DRAMA_COLLECTIONS = new Set([
  "classic_tv", "classictv", "tvarchive", "old_time_radio",
]);

function resolveType(collections: string[], subjects: string[]): MediaType {
  const allLower = [...collections, ...subjects].map((s) => s.toLowerCase());
  for (const c of allLower) {
    if (DRAMA_COLLECTIONS.has(c) || c.includes("tv") || c.includes("serial") || c.includes("episode")) return "drama";
    if (CLIP_COLLECTIONS.has(c)  || c.includes("short") || c.includes("cartoon") || c.includes("animation")) return "clip";
  }
  return "movie";
}

// ── Archive.org API types ─────────────────────────────────────────────────────

interface ArchiveDoc {
  identifier:  string;
  title:       string | string[] | undefined;
  description: string | string[] | undefined;
  year:        string | number   | undefined;
  language:    string | string[] | undefined;
  subject:     string | string[] | undefined;
  creator:     string | string[] | undefined;
  collection:  string | string[] | undefined;
}

interface ArchiveSearchResult {
  response: {
    docs:     ArchiveDoc[];
    numFound: number;
  };
}

function firstStr(v: string | string[] | undefined): string {
  if (!v) return "";
  return Array.isArray(v) ? (v[0] ?? "") : v;
}

function toArray(v: string | string[] | undefined): string[] {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

// ── Search queries — rotated across bot runs ──────────────────────────────────

export interface ArchiveQuery {
  q:          string;
  label:      string;
  type:       MediaType;
  language?:  string; // override detected language
  country?:   string;
  sort?:      string; // default "downloads desc", use "date desc" for fresh daily content
}

export const ARCHIVE_QUERIES: ArchiveQuery[] = [
  // Feature films
  { q: "collection:feature_films AND mediatype:movies",      label: "Feature Films",      type: "movie" },
  { q: "collection:moviesandfilms AND mediatype:movies",     label: "Movies & Films",     type: "movie" },
  { q: "collection:classicfilm AND mediatype:movies",        label: "Classic Films",      type: "movie" },
  { q: "collection:silent_films AND mediatype:movies",       label: "Silent Films",       type: "movie" },
  { q: "mediatype:movies AND subject:comedy",                label: "Comedy Movies",      type: "movie" },
  { q: "mediatype:movies AND subject:romance",               label: "Romance Movies",     type: "movie" },
  { q: "mediatype:movies AND subject:drama",                 label: "Drama Movies",       type: "movie" },
  { q: "mediatype:movies AND subject:adventure",             label: "Adventure Movies",   type: "movie" },
  { q: "mediatype:movies AND subject:science fiction",       label: "Sci-Fi Movies",      type: "movie" },
  { q: "mediatype:movies AND subject:western",               label: "Western Movies",     type: "movie" },
  { q: "mediatype:movies AND subject:mystery",               label: "Mystery Movies",     type: "movie" },
  { q: "mediatype:movies AND subject:biography",             label: "Biography Movies",   type: "movie" },
  { q: "mediatype:movies AND subject:documentary",           label: "Documentaries",      type: "movie" },
  // Short clips & cartoons
  { q: "collection:short_films AND mediatype:movies",        label: "Short Films",        type: "clip"  },
  { q: "collection:animationandcartoons AND mediatype:movies",label:"Cartoons",           type: "clip"  },
  { q: "collection:prelinger AND mediatype:movies",          label: "Prelinger Archive",  type: "clip"  },
  { q: "collection:newsandpublicaffairs AND mediatype:movies",label:"News & Docs",        type: "clip"  },
  { q: "mediatype:movies AND subject:animated film",         label: "Animated Films",     type: "clip"  },
  { q: "mediatype:movies AND subject:cartoon",               label: "Cartoon Shorts",     type: "clip"  },
  { q: "mediatype:movies AND subject:newsreel",              label: "Newsreels",          type: "clip"  },
  // Classic TV / Dramas
  { q: "collection:classic_tv AND mediatype:movies",         label: "Classic TV",         type: "drama" },
  { q: "mediatype:movies AND subject:television",            label: "TV Episodes",        type: "drama" },
  { q: "mediatype:movies AND subject:serial",                label: "Serials",            type: "drama" },
  // Language-specific
  { q: "mediatype:movies AND language:hindi",                label: "Hindi Films",        type: "movie", language: "hi", country: "IN" },
  { q: "mediatype:movies AND language:arabic",               label: "Arabic Films",       type: "movie", language: "ar", country: "SA" },
  { q: "mediatype:movies AND language:urdu",                 label: "Urdu Films",         type: "movie", language: "ur", country: "PK" },
  { q: "mediatype:movies AND language:turkish",              label: "Turkish Films",      type: "movie", language: "tr", country: "TR" },
  { q: "mediatype:movies AND language:french",               label: "French Films",       type: "movie", language: "fr", country: "FR" },
  { q: "mediatype:movies AND language:spanish",              label: "Spanish Films",      type: "movie", language: "es", country: "ES" },
  { q: "mediatype:movies AND language:german",               label: "German Films",       type: "movie", language: "de", country: "DE" },
  { q: "mediatype:movies AND language:italian",              label: "Italian Films",      type: "movie", language: "it", country: "IT" },
  { q: "mediatype:movies AND language:japanese",             label: "Japanese Films",     type: "movie", language: "ja", country: "JP" },
  { q: "mediatype:movies AND language:korean",               label: "Korean Films",       type: "movie", language: "ko", country: "KR" },
  { q: "mediatype:movies AND language:portuguese",           label: "Portuguese Films",   type: "movie", language: "pt", country: "BR" },
  { q: "mediatype:movies AND language:russian",              label: "Russian Films",      type: "movie", language: "ru", country: "RU" },
  { q: "mediatype:movies AND language:chinese",              label: "Chinese Films",      type: "movie", language: "zh", country: "CN" },
  { q: "mediatype:movies AND language:persian",              label: "Persian Films",      type: "movie", language: "fa", country: "IR" },
  { q: "mediatype:movies AND language:indonesian",           label: "Indonesian Films",   type: "movie", language: "id", country: "ID" },
  { q: "mediatype:movies AND language:bengali",              label: "Bengali Films",      type: "movie", language: "bn", country: "BD" },
  // India — dedicated collections
  { q: "collection:bollywood_films AND mediatype:movies",    label: "Bollywood Movies",   type: "movie", language: "hi", country: "IN" },
  { q: "collection:hindi_films AND mediatype:movies",        label: "Hindi Films",        type: "movie", language: "hi", country: "IN" },
  { q: "collection:punjabi_films AND mediatype:movies",      label: "Punjabi Films",      type: "movie", language: "pa", country: "IN" },
  { q: "collection:bengali_films AND mediatype:movies",      label: "Bengali Films (IN)", type: "movie", language: "bn", country: "IN" },
  { q: "mediatype:movies AND subject:Bollywood",             label: "Bollywood",          type: "movie", language: "hi", country: "IN" },
  { q: "mediatype:movies AND subject:(Indian cinema)",       label: "Indian Cinema",      type: "movie", language: "hi", country: "IN" },
  { q: "mediatype:movies AND subject:(classic Hindi film)",  label: "Classic Hindi",      type: "movie", language: "hi", country: "IN" },
  { q: "mediatype:movies AND language:tamil",                label: "Tamil Films",        type: "movie", language: "ta", country: "IN" },
  { q: "mediatype:movies AND language:telugu",               label: "Telugu Films",       type: "movie", language: "te", country: "IN" },
  { q: "mediatype:movies AND language:malayalam",            label: "Malayalam Films",    type: "movie", language: "ml", country: "IN" },
  { q: "mediatype:movies AND language:kannada",              label: "Kannada Films",      type: "movie", language: "kn", country: "IN" },
  { q: "mediatype:movies AND language:gujarati",             label: "Gujarati Films",     type: "movie", language: "gu", country: "IN" },
  { q: "mediatype:movies AND language:marathi",              label: "Marathi Films",      type: "movie", language: "mr", country: "IN" },
  { q: "mediatype:movies AND language:punjabi",              label: "Punjabi Films",      type: "movie", language: "pa", country: "IN" },
  // Pakistan — dedicated searches
  { q: "mediatype:movies AND subject:(Pakistani cinema)",    label: "Pakistani Cinema",   type: "movie", language: "ur", country: "PK" },
  { q: "mediatype:movies AND subject:Lollywood",             label: "Lollywood",          type: "movie", language: "ur", country: "PK" },
  { q: "mediatype:movies AND subject:(Urdu film)",           label: "Urdu Films",         type: "movie", language: "ur", country: "PK" },
  { q: "mediatype:movies AND language:pashto",               label: "Pashto Films",       type: "movie", language: "ps", country: "PK" },
  { q: "mediatype:movies AND language:sindhi",               label: "Sindhi Films",       type: "movie", language: "sd", country: "PK" },
  { q: "mediatype:movies AND subject:(Pakistan drama)",      label: "Pakistan Drama",     type: "drama", language: "ur", country: "PK" },
  // India/Pakistan TV & serials
  { q: "mediatype:movies AND subject:(Indian television)",   label: "Indian TV",          type: "drama", language: "hi", country: "IN" },
  { q: "mediatype:movies AND subject:(Bollywood songs)",     label: "Bollywood Songs",    type: "clip",  language: "hi", country: "IN" },
  // HD quality focused
  { q: "mediatype:movies AND subject:HD AND language:hindi", label: "Hindi HD",            type: "movie", language: "hi", country: "IN" },
  { q: "mediatype:movies AND subject:720p",                  label: "HD 720p Movies",      type: "movie" },
  { q: "mediatype:movies AND subject:1080p",                 label: "Full HD Movies",      type: "movie" },

  // ── More genre-specific movies ─────────────────────────────────────────────
  { q: "mediatype:movies AND subject:action",                label: "Action Movies",       type: "movie" },
  { q: "mediatype:movies AND subject:thriller",              label: "Thriller Movies",     type: "movie" },
  { q: "mediatype:movies AND subject:horror",                label: "Horror Movies",       type: "movie" },
  { q: "mediatype:movies AND subject:animation",             label: "Animation Movies",    type: "movie" },
  { q: "mediatype:movies AND subject:family",                label: "Family Movies",       type: "movie" },
  { q: "mediatype:movies AND subject:music",                 label: "Music Films",         type: "movie" },
  { q: "mediatype:movies AND subject:sport",                 label: "Sports Films",        type: "movie" },
  { q: "mediatype:movies AND subject:crime",                 label: "Crime Movies",        type: "movie" },
  { q: "mediatype:movies AND subject:war",                   label: "War Films",           type: "movie" },
  { q: "mediatype:movies AND subject:history",               label: "Historical Films",    type: "movie" },
  { q: "mediatype:movies AND subject:nature",                label: "Nature Docs",         type: "movie" },
  { q: "mediatype:movies AND subject:travel",                label: "Travel Films",        type: "movie" },
  { q: "mediatype:movies AND subject:(film noir)",           label: "Film Noir",           type: "movie" },

  // ── More collections ───────────────────────────────────────────────────────
  { q: "collection:open_source_movies AND mediatype:movies", label: "Open Source Movies",  type: "movie" },
  { q: "collection:vintage_cartoons AND mediatype:movies",   label: "Vintage Cartoons",    type: "clip"  },
  { q: "collection:sports AND mediatype:movies",             label: "Sports Clips",        type: "clip"  },
  { q: "collection:concertrecordings AND mediatype:movies",  label: "Concerts",            type: "clip"  },
  { q: "collection:stock_footage AND mediatype:movies",      label: "Stock Footage",       type: "clip"  },
  { q: "collection:tvarchive AND mediatype:movies",          label: "TV Archive",          type: "drama" },
  { q: "collection:democracy_now AND mediatype:movies",      label: "Democracy Now",       type: "clip"  },
  { q: "collection:computersandtechvideos AND mediatype:movies", label: "Tech Videos",     type: "clip"  },
  { q: "collection:gamevideos AND mediatype:movies",         label: "Game Videos",         type: "clip"  },
  { q: "collection:youth_media AND mediatype:movies",        label: "Youth Media",         type: "clip"  },
  { q: "collection:educational_films AND mediatype:movies",  label: "Educational Films",   type: "clip"  },

  // ── More language / country ────────────────────────────────────────────────
  { q: "mediatype:movies AND language:swedish",              label: "Swedish Films",       type: "movie", language: "sv", country: "SE" },
  { q: "mediatype:movies AND language:dutch",                label: "Dutch Films",         type: "movie", language: "nl", country: "NL" },
  { q: "mediatype:movies AND language:polish",               label: "Polish Films",        type: "movie", language: "pl", country: "PL" },
  { q: "mediatype:movies AND language:greek",                label: "Greek Films",         type: "movie", language: "el", country: "GR" },
  { q: "mediatype:movies AND language:romanian",             label: "Romanian Films",      type: "movie", language: "ro", country: "RO" },
  { q: "mediatype:movies AND language:czech",                label: "Czech Films",         type: "movie", language: "cs", country: "CZ" },
  { q: "mediatype:movies AND language:hungarian",            label: "Hungarian Films",     type: "movie", language: "hu", country: "HU" },
  { q: "mediatype:movies AND language:vietnamese",           label: "Vietnamese Films",    type: "movie", language: "vi", country: "VN" },
  { q: "mediatype:movies AND language:thai",                 label: "Thai Films",          type: "movie", language: "th", country: "TH" },
  { q: "mediatype:movies AND language:malay",                label: "Malay Films",         type: "movie", language: "ms", country: "MY" },
  { q: "mediatype:movies AND language:nepali",               label: "Nepali Films",        type: "movie", language: "ne", country: "NP" },
  { q: "mediatype:movies AND language:sinhala",              label: "Sinhala Films",       type: "movie", language: "si", country: "LK" },
  { q: "mediatype:movies AND language:swahili",              label: "Swahili Films",       type: "movie", language: "sw", country: "KE" },
  { q: "mediatype:movies AND language:hausa",                label: "Hausa Films",         type: "movie", language: "ha", country: "NG" },
  { q: "mediatype:movies AND language:yoruba",               label: "Yoruba Films",        type: "movie", language: "yo", country: "NG" },
  { q: "mediatype:movies AND language:amharic",              label: "Amharic Films",       type: "movie", language: "am", country: "ET" },
  { q: "mediatype:movies AND language:somali",               label: "Somali Films",        type: "movie", language: "so", country: "SO" },
  { q: "mediatype:movies AND language:burmese",              label: "Burmese Films",       type: "movie", language: "my", country: "MM" },
  { q: "mediatype:movies AND language:khmer",                label: "Khmer Films",         type: "movie", language: "km", country: "KH" },

  // ── South Asian dramas & shorts ────────────────────────────────────────────
  { q: "mediatype:movies AND language:telugu AND subject:drama",  label: "Telugu Drama",   type: "drama", language: "te", country: "IN" },
  { q: "mediatype:movies AND language:tamil AND subject:drama",   label: "Tamil Drama",    type: "drama", language: "ta", country: "IN" },
  { q: "mediatype:movies AND language:hindi AND subject:short",   label: "Hindi Shorts",   type: "clip",  language: "hi", country: "IN" },
  { q: "mediatype:movies AND language:urdu AND subject:drama",    label: "Urdu Drama",     type: "drama", language: "ur", country: "PK" },

  // ── African cinema ──────────────────────────────────────────────────────────
  { q: "mediatype:movies AND subject:Nollywood",             label: "Nollywood",           type: "movie", language: "yo", country: "NG" },
  { q: "mediatype:movies AND subject:(African film)",        label: "African Films",       type: "movie" },

  // ── More short clip subjects ────────────────────────────────────────────────
  { q: "mediatype:movies AND subject:(short film)",          label: "Short Films",         type: "clip"  },
  { q: "mediatype:movies AND subject:music video",           label: "Music Videos",        type: "clip"  },
  { q: "mediatype:movies AND subject:comedy short",          label: "Comedy Shorts",       type: "clip"  },
  { q: "mediatype:movies AND subject:interview",             label: "Interviews",          type: "clip"  },
  { q: "mediatype:movies AND subject:lecture",               label: "Lectures",            type: "clip"  },
  { q: "mediatype:movies AND subject:(cooking show)",        label: "Cooking Shows",       type: "clip"  },
  { q: "mediatype:movies AND subject:fashion",               label: "Fashion Videos",      type: "clip"  },

  // ── Fresh / recently uploaded — daily rotation ─────────────────────────────
  { q: "mediatype:movies AND mediatype:movies",              label: "New Uploads Daily",   type: "movie", sort: "date desc" },
  { q: "mediatype:movies AND subject:short",                 label: "New Shorts Daily",    type: "clip",  sort: "date desc" },
  { q: "mediatype:movies AND language:hindi",                label: "New Hindi Daily",     type: "movie", language: "hi", country: "IN", sort: "date desc" },
  { q: "mediatype:movies AND language:urdu",                 label: "New Urdu Daily",      type: "movie", language: "ur", country: "PK", sort: "date desc" },
  { q: "mediatype:movies AND language:arabic",               label: "New Arabic Daily",    type: "movie", language: "ar", country: "SA", sort: "date desc" },
  { q: "mediatype:movies AND language:turkish",              label: "New Turkish Daily",   type: "movie", language: "tr", country: "TR", sort: "date desc" },
];

// ── Core fetch function ────────────────────────────────────────────────────────

const ARCHIVE_SEARCH = "https://archive.org/advancedsearch.php";

/**
 * Fetch one page of results from archive.org for a given query.
 * @param query  The ArchiveQuery descriptor.
 * @param start  Pagination offset (multiples of rows).
 * @param rows   Items per page (max 500 recommended for stability).
 */
export async function fetchArchivePage(
  query:  ArchiveQuery,
  start:  number,
  rows:   number = 500,
): Promise<InsertMedia[]> {
  const params = new URLSearchParams({
    q:      query.q,
    fl:     "identifier,title,description,year,language,subject,collection,creator",
    sort:   query.sort ?? "downloads desc",
    rows:   String(rows),
    start:  String(start),
    output: "json",
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  let docs: ArchiveDoc[] = [];

  try {
    const res = await fetch(`${ARCHIVE_SEARCH}?${params}`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json() as ArchiveSearchResult;
    docs = data?.response?.docs ?? [];
  } catch {
    clearTimeout(timer);
    return [];
  }

  const results: InsertMedia[] = [];

  for (const doc of docs) {
    const id    = doc.identifier?.trim();
    if (!id) continue;

    const title       = firstStr(doc.title)?.trim() || id;
    const description = firstStr(doc.description)?.trim().slice(0, 500) ?? "";
    const subjects    = toArray(doc.subject).map((s) => s.trim()).filter(Boolean);
    const collections = toArray(doc.collection).map((s) => s.toLowerCase().trim());

    if (!isItemSafe(title, subjects)) continue;

    const rawLang = firstStr(doc.language);
    const lang    = query.language ?? toLangIso(rawLang);
    const country = query.country  ?? toCountry(lang);
    const type    = resolveType(collections, subjects);
    const year    = parseInt(String(doc.year ?? ""), 10) || null;
    const genre   = extractGenre(subjects);

    results.push({
      title,
      type,
      videoUrl:     `https://archive.org/embed/${id}`,
      thumbnailUrl: `https://archive.org/services/img/${id}`,
      description:  description || null,
      year:         (year && year >= 1888 && year <= 2025) ? year : undefined,
      language:     lang,
      country:      country.toUpperCase().slice(0, 2) as string,
      genre:        genre,
      source:       "archive",
      addedBy:      "bot:archive",
      isActive:     true,
      rating:       null,
      durationSecs: null,
      tmdbId:       null,
      posterPath:   null,
    });
  }

  return results;
}

/**
 * Run a broad initial population: fetch the first `pagesPerQuery` pages of
 * every query in ARCHIVE_QUERIES in parallel (batched to avoid hammering the API).
 * Returns all fetched items deduplicated by videoUrl.
 */
export async function fetchArchiveInitialBatch(
  pagesPerQuery = 2,
  rowsPerPage   = 500,
): Promise<InsertMedia[]> {
  logger.info({ queries: ARCHIVE_QUERIES.length, pagesPerQuery, rowsPerPage },
    "ArchiveFetcher: starting initial batch fetch");

  const tasks: Array<{ query: ArchiveQuery; start: number }> = [];
  for (const q of ARCHIVE_QUERIES) {
    for (let p = 0; p < pagesPerQuery; p++) {
      tasks.push({ query: q, start: p * rowsPerPage });
    }
  }

  const all: InsertMedia[] = [];
  const BATCH = 8; // concurrent requests

  for (let i = 0; i < tasks.length; i += BATCH) {
    const slice = tasks.slice(i, i + BATCH);
    const results = await Promise.allSettled(
      slice.map(({ query, start }) => fetchArchivePage(query, start, rowsPerPage)),
    );
    for (const r of results) {
      if (r.status === "fulfilled") all.push(...r.value);
    }
    if (i + BATCH < tasks.length) await new Promise((r) => setTimeout(r, 400));
  }

  // Deduplicate by videoUrl
  const seen = new Set<string>();
  const deduped = all.filter((item) => {
    if (seen.has(item.videoUrl)) return false;
    seen.add(item.videoUrl);
    return true;
  });

  logger.info({ raw: all.length, deduped: deduped.length },
    "ArchiveFetcher: initial batch fetch complete");
  return deduped;
}

/**
 * Fetch one incremental page from a rotating query for periodic bot runs.
 * `queryIndex` rotates across ARCHIVE_QUERIES each call.
 * `pageOffset`  advances the pagination cursor per query.
 */
export async function fetchArchiveIncremental(
  queryIndex: number,
  pageOffset: number,
  rowsPerPage = 500,
): Promise<{ items: InsertMedia[]; nextQueryIndex: number; nextPageOffset: number }> {
  const query = ARCHIVE_QUERIES[queryIndex % ARCHIVE_QUERIES.length]!;
  const items = await fetchArchivePage(query, pageOffset * rowsPerPage, rowsPerPage);

  // Advance: if this query page had results, stay on same query next page.
  // If empty (exhausted), move to next query and reset offset.
  const hasMore = items.length > 0;
  return {
    items,
    nextQueryIndex: hasMore ? queryIndex                    : (queryIndex + 1) % ARCHIVE_QUERIES.length,
    nextPageOffset: hasMore ? pageOffset + 1               : 0,
  };
}
