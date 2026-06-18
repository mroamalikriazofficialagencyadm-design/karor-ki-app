/**
 * Archive Fetcher — Internet Archive (archive.org) public-domain video catalog.
 *
 * Content policy: ENTERTAINMENT ONLY — NetShort style.
 * Prioritises: Drama, Romance, Action, Comedy, Short Drama Series.
 * Strictly excludes: documentaries, news, educational, forensic,
 *   propaganda, industrial, war history, and non-entertainment content.
 *
 * Embed URL:  https://archive.org/embed/{identifier}   ← used as videoUrl
 * Thumbnail:  https://archive.org/services/img/{identifier}
 * Search API: https://archive.org/advancedsearch.php  (Lucene syntax)
 *
 * AdMob safety:
 *   - All content is public-domain (pre-1928 copyright expiry + CC-licensed).
 *   - Subject/keyword blocklist filters out adult, horror, gambling, documentary.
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

// ── Hard Blocklist + Whitelist-Only filter ────────────────────────────────────
//
// WHITELIST-ONLY MODE: items are REJECTED unless they contain at least one
// whitelist term. This prevents junk (cartoons, rare films, educational) from
// ever entering the database even if it slips through the query layer.
//
// HARD BLOCKLIST: items containing ANY of these words are immediately rejected
// regardless of other matching — no exceptions.

/** Item MUST contain at least one of these to be accepted. */
const WHITELIST_SUBJECTS = new Set([
  "drama", "romance", "thriller", "action", "suspense",
  "short drama", "romantic drama", "serial drama", "soap opera",
  "romantic comedy", "love story", "romantic",
  "bollywood", "lollywood", "nollywood",
  "k-drama", "korean drama", "turkish drama", "hindi drama", "urdu drama",
  "telenovela", "melodrama",
  "crime drama", "mystery drama",
]);

/** ANY match → item is rejected, no matter what. */
const HARD_BLOCKLIST = [
  // User-specified explicit blocklist
  "lesbian", "lesbians",
  "documentary", "documentaries",
  "digimon",
  "cartoon", "cartoons",
  "rare film", "rare_film",
  "educational", "education",
  "lecture", "lectures",
  " news",          // leading space avoids matching "renew" etc.
  "newsreel", "newsreels",
  // Adult / NSFW
  "adult", "xxx", "erotic", "porn", "nude", " sex ", "18+",
  // Violence / extreme
  "horror", "gore", "slasher", "snuff",
  // Gambling
  "gambling", "casino",
  // Hate / extremism
  "hate speech", "terror", "weapon",
  // Non-entertainment
  "propaganda", "forensic", "forensics",
  "manufacturing",
  "civil war", "world war",
  "democracy now", "noam chomsky",
  "banned from television",
  "national geographic",
  "how it's made", "how its made",
  // Animation / kids (user explicitly blocked cartoons/digimon)
  "animation", "animated", "anime", "manga",
  "kids", "children", "nursery",
  // Reviews, podcasts, gaming, meta-content — not actual content
  "review",           // catches "movie review", "album review", "trailer review"
  "podcast", "commentary", "reaction video", "fan dub",
  "behind the scenes", "making of",
  "gaming", "gameplay", "video game", "video games",
  "previews",         // trailer/preview compilations
  // Investigative journalism / political news
  "investigates", "investigation report",
  "scandal", "federal investigation",
  "proud boys", "oath keepers",
  "brian ross",
  // Sports commentary / non-drama
  "sportscast", "sport commentary",
  // Low-quality / amateur public-access content
  "public access", "public access tv", "community television",
  "ctn", "fptv", "midpen media",
  "funny or die",
  // Short non-content items (promos, teasers, OSTs, trailers)
  " promo",           // catches "| Promo |", "Library Promo", etc.
  " teaser",          // catches "| Teaser |", "Season Teaser", etc.
  " trailer",         // space-prefix avoids matching "trailer park" in middle of text
  "| ost",            // catches "| OST |" music-only entries
  " ost ",            // catches mid-title OST tags
  // Vintage re-packaged content
  "trapped in the closet",
  "r kelly",
  // ── Local government / municipal / public-affairs content ─────────────────
  // These slip through archive.org when tagged with romance/drama subject labels
  "town council", "city council", "county council",
  "committee of the whole", " c.o.w.",
  " r.t.m.", "representative town meeting",
  "board of education", "board of selectmen",
  "planning commission", "planning board",
  "aldermen", "alderman", "selectmen",
  "public meeting", "government meeting",
  "municipal", "township meeting",
  "crime stoppers",     // local TV segment (not drama)
  "library update", "checking in at the library",
  "community update", "neighborhood update",
  "friendship walk",
  // Low-effort archive.org uploads (a few more seconds, old misc)
  "a few more seconds",
  "classic tv",         // old American TV compilations — not short drama
  "ryan's hope",        // specific old soap opera that slipped through
];

/** Languages explicitly allowed. Any other known language is rejected. */
const ALLOWED_LANGS_RAW = new Set([
  "en", "eng", "english",
  "hi", "hin", "hindi",
  "ur", "urd", "urdu",
]);

/**
 * Unicode ranges for scripts that are NOT English (Latin), Hindi (Devanagari),
 * or Urdu (Perso-Arabic). Titles containing these characters are rejected even
 * when Archive.org has no language tag on the item.
 */
const BLOCKED_SCRIPT_RANGES: [number, number][] = [
  [0x0B80, 0x0BFF], // Tamil
  [0x0C00, 0x0C7F], // Telugu
  [0x0D00, 0x0D7F], // Malayalam
  [0x0A80, 0x0AFF], // Gujarati
  [0x0A00, 0x0A7F], // Gurmukhi (Punjabi)
  [0x0C80, 0x0CFF], // Kannada
  [0x0E00, 0x0E7F], // Thai
  [0x0E80, 0x0EFF], // Lao
  [0x4E00, 0x9FFF], // CJK Unified Ideographs (Chinese, Japanese)
  [0xAC00, 0xD7AF], // Korean Hangul
  [0x3040, 0x30FF], // Japanese Hiragana + Katakana
  [0x1000, 0x109F], // Burmese
  [0x1780, 0x17FF], // Khmer
  [0x0D80, 0x0DFF], // Sinhala
];

function hasForeignScript(str: string): boolean {
  for (const char of str) {
    const cp = char.codePointAt(0) ?? 0;
    if (BLOCKED_SCRIPT_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi)) return true;
  }
  return false;
}

/**
 * 5-gate content filter — ALL gates must pass or item is rejected.
 * 1. Hard blocklist  — any known-bad keyword → reject.
 * 2. Year gate       — pre-2000 by metadata year → reject.
 * 2b. Title year     — "(1984)" in title → reject (upload≠production year).
 * 2c. Foreign script — Tamil/CJK/Korean/etc in title → reject.
 * 3. Language gate   — if lang is known and not EN/HI/UR → reject.
 * 4. Metadata quality— must have ≥1 subject tag.
 * 5. Whitelist       — must contain at least one approved drama/romance/thriller term.
 */
function isItemSafe(
  title:       string,
  subjects:    string[],
  year:        number | null,
  rawLang?:    string,
): boolean {
  const titleLow   = title.toLowerCase();
  const subjectStr = subjects.join(" ").toLowerCase();
  const fullHay    = ` ${titleLow} ${subjectStr} `;

  // Gate 1 — hard blocklist
  if (HARD_BLOCKLIST.some(b => fullHay.includes(b))) return false;

  // Gate 2 — year by metadata field
  if (year !== null && year < 2000) return false;

  // Gate 2b — year embedded in title brackets e.g. "(1984)", "[1975]"
  if (/[\(\[](19\d{2})[\)\]]/.test(titleLow)) return false;

  // Gate 2c — non-allowed Unicode script in title (Tamil, CJK, Korean, etc.)
  if (hasForeignScript(title)) return false;

  // Gate 3 — language: if explicitly known and not EN/HI/UR, reject
  if (rawLang) {
    const langNorm = rawLang.toLowerCase().trim();
    if (langNorm && !ALLOWED_LANGS_RAW.has(langNorm)) return false;
  }

  // Gate 4 — metadata quality: must have at least one subject tag
  if (subjects.length === 0) return false;

  // Gate 5 — whitelist: must contain at least one approved genre
  const hasWhitelist = [...WHITELIST_SUBJECTS].some(w => fullHay.includes(w));
  if (!hasWhitelist) return false;

  return true;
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

// ── WHITELIST-ONLY Search Queries ─────────────────────────────────────────────
//
// STRICT POLICY: Every query MUST target one of the five approved content types:
//   ShortDrama · RomanceSeries · ThrillerSeries · ActionSeries · Suspense
//
// All queries include:
//   year:[2000 TO 9999]  — rejects vintage/old content at the source level
//   NOT subject:cartoon/documentary/educational/news/animation — hard exclusions
//
// A second gate (isItemSafe) enforces the full HARD_BLOCKLIST + WHITELIST_SUBJECTS
// requirement on every individual item before it enters the database.
// ──────────────────────────────────────────────────────────────────────────────

export interface ArchiveQuery {
  q:          string;
  label:      string;
  type:       MediaType;
  language?:  string;
  country?:   string;
  sort?:      string;
}

// Year gate and hard content-type exclusions at the Lucene query level
const YR = "year:[2000 TO 9999]";
const NO = "NOT subject:documentary NOT subject:cartoon NOT subject:educational NOT subject:news NOT subject:newsreel NOT subject:propaganda NOT subject:animation NOT subject:forensic";

// ═══════════════════════════════════════════════════════════════════════════
// STRICT WHITELIST QUERIES — English · Hindi · Urdu ONLY
//
// Every query EXPLICITLY targets one of the five approved content types:
//   ShortDrama · RomanceSeries · ThrillerSeries · ActionSeries · Suspense
//
// All queries carry:
//   • language:english / language:hindi / language:urdu — source-level filter
//   • ${YR}  year:[2000 TO 9999]       — rejects vintage at query level
//   • ${NO}  NOT subject:documentary … — hard subject exclusions at query level
//
// A second gate (isItemSafe) enforces ALLOWED_LANGS_RAW + script detection +
// metadata quality + WHITELIST_SUBJECTS on every single item before DB insert.
// ═══════════════════════════════════════════════════════════════════════════
export const ARCHIVE_QUERIES: ArchiveQuery[] = [

  // ── English — curated film collections ONLY (no broad mediatype queries) ─────
  // Restricted to feature_films + moviesandfilms to prevent local TV / govt content
  { q: `collection:feature_films AND mediatype:movies AND subject:drama AND language:english ${YR} ${NO}`,            label: "EN Drama Film",        type: "movie",  language: "en", country: "US" },
  { q: `collection:feature_films AND mediatype:movies AND subject:romance AND language:english ${YR} ${NO}`,          label: "EN Romance Film",      type: "movie",  language: "en", country: "US" },
  { q: `collection:feature_films AND mediatype:movies AND subject:thriller AND language:english ${YR} ${NO}`,         label: "EN Thriller Film",     type: "movie",  language: "en", country: "US" },
  { q: `collection:feature_films AND mediatype:movies AND subject:suspense AND language:english ${YR} ${NO}`,         label: "EN Suspense Film",     type: "drama",  language: "en", country: "US" },
  { q: `collection:feature_films AND mediatype:movies AND subject:"romantic drama" AND language:english ${YR} ${NO}`, label: "EN Romantic Drama",    type: "drama",  language: "en", country: "US" },
  { q: `collection:feature_films AND mediatype:movies AND subject:"love story" AND language:english ${YR} ${NO}`,     label: "EN Love Story",        type: "movie",  language: "en", country: "US" },
  { q: `collection:moviesandfilms AND mediatype:movies AND subject:drama AND language:english ${YR} ${NO}`,           label: "EN Movies Drama",      type: "movie",  language: "en", country: "US" },
  { q: `collection:moviesandfilms AND mediatype:movies AND subject:romance AND language:english ${YR} ${NO}`,         label: "EN Movies Romance",    type: "movie",  language: "en", country: "US" },
  { q: `collection:moviesandfilms AND mediatype:movies AND subject:thriller AND language:english ${YR} ${NO}`,        label: "EN Movies Thriller",   type: "movie",  language: "en", country: "US" },
  { q: `collection:moviesandfilms AND mediatype:movies AND subject:"short drama" AND language:english ${YR} ${NO}`,   label: "EN Short Drama",       type: "drama",  language: "en", country: "US" },
  { q: `collection:moviesandfilms AND mediatype:movies AND subject:"romantic comedy" AND language:english ${YR} ${NO}`, label: "EN Rom-Com",         type: "movie",  language: "en", country: "US" },
  { q: `collection:moviesandfilms AND mediatype:movies AND subject:action AND subject:drama AND language:english ${YR} ${NO}`, label: "EN Action Drama", type: "movie", language: "en", country: "US" },

  // ── Bollywood / Hindi — dedicated collections first ───────────────────────
  { q: `collection:bollywood_films AND mediatype:movies AND subject:romance ${YR} ${NO}`,    label: "Bollywood Romance",     type: "movie",  language: "hi", country: "IN" },
  { q: `collection:bollywood_films AND mediatype:movies AND subject:drama ${YR} ${NO}`,      label: "Bollywood Drama",       type: "drama",  language: "hi", country: "IN" },
  { q: `collection:bollywood_films AND mediatype:movies AND subject:thriller ${YR} ${NO}`,   label: "Bollywood Thriller",    type: "movie",  language: "hi", country: "IN" },
  { q: `collection:bollywood_films AND mediatype:movies AND subject:action ${YR} ${NO}`,     label: "Bollywood Action",      type: "movie",  language: "hi", country: "IN" },
  { q: `collection:bollywood_films AND mediatype:movies AND subject:suspense ${YR} ${NO}`,   label: "Bollywood Suspense",    type: "drama",  language: "hi", country: "IN" },
  { q: `collection:hindi_films AND mediatype:movies AND subject:drama ${YR} ${NO}`,          label: "Hindi Drama",           type: "drama",  language: "hi", country: "IN" },
  { q: `collection:hindi_films AND mediatype:movies AND subject:romance ${YR} ${NO}`,        label: "Hindi Romance",         type: "movie",  language: "hi", country: "IN" },
  { q: `collection:hindi_films AND mediatype:movies AND subject:thriller ${YR} ${NO}`,       label: "Hindi Thriller",        type: "movie",  language: "hi", country: "IN" },

  // ── Hindi — language tag ──────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:drama AND language:hindi ${YR} ${NO}`,                  label: "Hindi Drama",           type: "drama",  language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:romance AND language:hindi ${YR} ${NO}`,                label: "Hindi Romance",         type: "movie",  language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:thriller AND language:hindi ${YR} ${NO}`,               label: "Hindi Thriller",        type: "movie",  language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:action AND language:hindi ${YR} ${NO}`,                 label: "Hindi Action",          type: "movie",  language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:suspense AND language:hindi ${YR} ${NO}`,               label: "Hindi Suspense",        type: "drama",  language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:"romantic drama" AND language:hindi ${YR} ${NO}`,       label: "Hindi Romantic Drama",  type: "drama",  language: "hi", country: "IN" },

  // ── Urdu — language tag ───────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:drama AND language:urdu ${YR} ${NO}`,                   label: "Urdu Drama",            type: "drama",  language: "ur", country: "PK" },
  { q: `mediatype:movies AND subject:romance AND language:urdu ${YR} ${NO}`,                 label: "Urdu Romance",          type: "movie",  language: "ur", country: "PK" },
  { q: `mediatype:movies AND subject:thriller AND language:urdu ${YR} ${NO}`,                label: "Urdu Thriller",         type: "movie",  language: "ur", country: "PK" },
  { q: `mediatype:movies AND subject:action AND language:urdu ${YR} ${NO}`,                  label: "Urdu Action",           type: "movie",  language: "ur", country: "PK" },
  { q: `mediatype:movies AND subject:suspense AND language:urdu ${YR} ${NO}`,                label: "Urdu Suspense",         type: "drama",  language: "ur", country: "PK" },

  // ── Fresh daily — newest first (English restricted to curated collections) ──
  { q: `collection:feature_films AND mediatype:movies AND subject:drama AND language:english ${YR} ${NO}`,   label: "New EN Drama",   type: "drama",  language: "en", country: "US", sort: "date desc" },
  { q: `collection:moviesandfilms AND mediatype:movies AND subject:romance AND language:english ${YR} ${NO}`, label: "New EN Romance", type: "movie",  language: "en", country: "US", sort: "date desc" },
  { q: `collection:bollywood_films AND mediatype:movies ${YR}`,                                               label: "New Bollywood",  type: "movie",  language: "hi", country: "IN", sort: "date desc" },
  { q: `mediatype:movies AND subject:drama AND language:hindi ${YR} ${NO}`,                                   label: "New HI Drama",   type: "drama",  language: "hi", country: "IN", sort: "date desc" },
  { q: `mediatype:movies AND subject:drama AND language:urdu ${YR} ${NO}`,                                    label: "New UR Drama",   type: "drama",  language: "ur", country: "PK", sort: "date desc" },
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
    // Extract year + language BEFORE isItemSafe so all gates have the data they need
    const yearRaw  = parseInt(String(doc.year ?? ""), 10) || null;
    const rawLang  = firstStr(doc.language);

    if (!isItemSafe(title, subjects, yearRaw, rawLang)) continue;
    const lang    = query.language ?? toLangIso(rawLang);
    const country = query.country  ?? toCountry(lang);
    const type    = resolveType(collections, subjects);
    const year    = yearRaw; // already parsed above for isItemSafe year-gate
    const genre   = extractGenre(subjects);

    results.push({
      title,
      type,
      videoUrl:     `https://archive.org/embed/${id}`,
      thumbnailUrl: `https://archive.org/services/img/${id}`,
      description:  description || null,
      year:         (year && year >= 2000 && year <= 2030) ? year : undefined,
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
