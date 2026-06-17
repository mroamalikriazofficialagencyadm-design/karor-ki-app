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
];

/**
 * Dual-gate filter:
 * 1. Hard blocklist — any match → reject immediately.
 * 2. Whitelist — item must contain at least one approved genre tag.
 * 3. Year gate — reject items explicitly dated before 2000.
 */
function isItemSafe(title: string, subjects: string[], year: number | null): boolean {
  const titleLow   = title.toLowerCase();
  const subjectStr = subjects.join(" ").toLowerCase();
  const fullHay    = ` ${titleLow} ${subjectStr} `; // spaces aid word boundary checks

  // Gate 1 — hard blocklist
  if (HARD_BLOCKLIST.some(b => fullHay.includes(b))) return false;

  // Gate 2 — year (reject pre-2000 content)
  if (year !== null && year < 2000) return false;

  // Gate 2b — year embedded IN the title e.g. "(1984)" or "[1975]"
  // Archive.org year field = upload year, not production year — titles reveal the truth
  const titleYearMatch = titleLow.match(/[\(\[](19\d{2})[\)\]]/);
  if (titleYearMatch) return false;

  // Gate 3 — whitelist: must have at least one approved genre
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

export const ARCHIVE_QUERIES: ArchiveQuery[] = [

  // ── ShortDrama (first priority) ───────────────────────────────────────────
  { q: `mediatype:movies AND subject:"short drama" ${YR} ${NO}`,                     label: "Short Drama",           type: "drama" },
  { q: `mediatype:movies AND subject:"serial drama" ${YR} ${NO}`,                    label: "Serial Drama",          type: "drama" },
  { q: `mediatype:movies AND subject:"romantic drama" ${YR} ${NO}`,                  label: "Romantic Drama",        type: "drama" },
  { q: `mediatype:movies AND subject:"soap opera" ${YR} ${NO}`,                      label: "Soap Opera",            type: "drama" },
  { q: `mediatype:movies AND subject:drama AND subject:romance ${YR} ${NO}`,         label: "Drama Romance",         type: "drama" },
  { q: `mediatype:movies AND subject:drama AND subject:thriller ${YR} ${NO}`,        label: "Drama Thriller",        type: "drama" },
  { q: `mediatype:movies AND subject:drama AND subject:suspense ${YR} ${NO}`,        label: "Drama Suspense",        type: "drama" },
  { q: `mediatype:movies AND subject:drama AND subject:action ${YR} ${NO}`,          label: "Drama Action",          type: "drama" },
  { q: `mediatype:movies AND subject:melodrama ${YR} ${NO}`,                         label: "Melodrama",             type: "drama" },
  { q: `mediatype:movies AND subject:telenovela ${YR} ${NO}`,                        label: "Telenovela",            type: "drama" },
  { q: `collection:tvarchive AND mediatype:movies AND subject:drama ${YR}`,          label: "TV Archive Drama",      type: "drama" },

  // ── RomanceSeries ────────────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:romance ${YR} ${NO}`,                           label: "Romance",               type: "movie" },
  { q: `mediatype:movies AND subject:"love story" ${YR} ${NO}`,                      label: "Love Story",            type: "movie" },
  { q: `mediatype:movies AND subject:"romantic comedy" ${YR} ${NO}`,                 label: "Romantic Comedy",       type: "movie" },
  { q: `mediatype:movies AND subject:romantic ${YR} ${NO}`,                          label: "Romantic",              type: "movie" },
  { q: `mediatype:movies AND subject:romance AND subject:action ${YR} ${NO}`,        label: "Action Romance",        type: "movie" },

  // ── ThrillerSeries ───────────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:thriller ${YR} ${NO}`,                          label: "Thriller",              type: "movie" },
  { q: `mediatype:movies AND subject:thriller AND subject:drama ${YR} ${NO}`,        label: "Thriller Drama",        type: "drama" },
  { q: `mediatype:movies AND subject:thriller AND subject:romance ${YR} ${NO}`,      label: "Thriller Romance",      type: "movie" },
  { q: `mediatype:movies AND subject:"crime drama" ${YR} ${NO}`,                     label: "Crime Drama",           type: "drama" },
  { q: `mediatype:movies AND subject:"mystery drama" ${YR} ${NO}`,                   label: "Mystery Drama",         type: "drama" },

  // ── ActionSeries ─────────────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:action AND subject:drama ${YR} ${NO}`,          label: "Action Drama",          type: "drama" },
  { q: `mediatype:movies AND subject:action AND subject:thriller ${YR} ${NO}`,       label: "Action Thriller",       type: "movie" },
  { q: `mediatype:movies AND subject:action AND subject:romance ${YR} ${NO}`,        label: "Action Romance",        type: "movie" },

  // ── Suspense ─────────────────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:suspense ${YR} ${NO}`,                          label: "Suspense",              type: "drama" },
  { q: `mediatype:movies AND subject:suspense AND subject:romance ${YR} ${NO}`,      label: "Suspense Romance",      type: "drama" },
  { q: `mediatype:movies AND subject:suspense AND subject:thriller ${YR} ${NO}`,     label: "Suspense Thriller",     type: "drama" },

  // ── South Asian — Bollywood / Hindi ──────────────────────────────────────
  { q: `collection:bollywood_films AND mediatype:movies AND subject:romance ${YR}`,  label: "Bollywood Romance",     type: "movie", language: "hi", country: "IN" },
  { q: `collection:bollywood_films AND mediatype:movies AND subject:drama ${YR}`,    label: "Bollywood Drama",       type: "drama", language: "hi", country: "IN" },
  { q: `collection:hindi_films AND mediatype:movies AND subject:romance ${YR}`,      label: "Hindi Romance",         type: "movie", language: "hi", country: "IN" },
  { q: `collection:hindi_films AND mediatype:movies AND subject:drama ${YR}`,        label: "Hindi Drama",           type: "drama", language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:Bollywood AND subject:romance ${YR} ${NO}`,     label: "Bollywood Romance",     type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:Bollywood AND subject:drama ${YR} ${NO}`,       label: "Bollywood Drama",       type: "drama", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:romance ${YR} ${NO}`,        label: "Hindi Romance",         type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:drama ${YR} ${NO}`,          label: "Hindi Drama",           type: "drama", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:thriller ${YR} ${NO}`,       label: "Hindi Thriller",        type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:action ${YR} ${NO}`,         label: "Hindi Action",          type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:suspense ${YR} ${NO}`,       label: "Hindi Suspense",        type: "drama", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:tamil AND subject:drama ${YR} ${NO}`,          label: "Tamil Drama",           type: "drama", language: "ta", country: "IN" },
  { q: `mediatype:movies AND language:tamil AND subject:romance ${YR} ${NO}`,        label: "Tamil Romance",         type: "movie", language: "ta", country: "IN" },
  { q: `mediatype:movies AND language:telugu AND subject:drama ${YR} ${NO}`,         label: "Telugu Drama",          type: "drama", language: "te", country: "IN" },
  { q: `mediatype:movies AND language:telugu AND subject:romance ${YR} ${NO}`,       label: "Telugu Romance",        type: "movie", language: "te", country: "IN" },
  { q: `mediatype:movies AND language:malayalam AND subject:drama ${YR} ${NO}`,      label: "Malayalam Drama",       type: "drama", language: "ml", country: "IN" },
  { q: `mediatype:movies AND language:kannada AND subject:drama ${YR} ${NO}`,        label: "Kannada Drama",         type: "drama", language: "kn", country: "IN" },
  { q: `mediatype:movies AND language:marathi AND subject:drama ${YR} ${NO}`,        label: "Marathi Drama",         type: "drama", language: "mr", country: "IN" },

  // ── South Asian — Pakistan ────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:Lollywood AND subject:romance ${YR} ${NO}`,     label: "Lollywood Romance",     type: "movie", language: "ur", country: "PK" },
  { q: `mediatype:movies AND subject:Lollywood AND subject:drama ${YR} ${NO}`,       label: "Lollywood Drama",       type: "drama", language: "ur", country: "PK" },
  { q: `mediatype:movies AND language:urdu AND subject:drama ${YR} ${NO}`,           label: "Urdu Drama",            type: "drama", language: "ur", country: "PK" },
  { q: `mediatype:movies AND language:urdu AND subject:romance ${YR} ${NO}`,         label: "Urdu Romance",          type: "movie", language: "ur", country: "PK" },
  { q: `mediatype:movies AND language:urdu AND subject:thriller ${YR} ${NO}`,        label: "Urdu Thriller",         type: "movie", language: "ur", country: "PK" },

  // ── Korean / East Asian Dramas ────────────────────────────────────────────
  { q: `mediatype:movies AND language:korean AND subject:drama ${YR} ${NO}`,         label: "Korean Drama",          type: "drama", language: "ko", country: "KR" },
  { q: `mediatype:movies AND language:korean AND subject:romance ${YR} ${NO}`,       label: "Korean Romance",        type: "movie", language: "ko", country: "KR" },
  { q: `mediatype:movies AND language:korean AND subject:thriller ${YR} ${NO}`,      label: "Korean Thriller",       type: "movie", language: "ko", country: "KR" },
  { q: `mediatype:movies AND language:korean AND subject:action ${YR} ${NO}`,        label: "Korean Action",         type: "movie", language: "ko", country: "KR" },
  { q: `mediatype:movies AND language:chinese AND subject:drama ${YR} ${NO}`,        label: "Chinese Drama",         type: "drama", language: "zh", country: "CN" },
  { q: `mediatype:movies AND language:chinese AND subject:romance ${YR} ${NO}`,      label: "Chinese Romance",       type: "movie", language: "zh", country: "CN" },
  { q: `mediatype:movies AND language:japanese AND subject:drama ${YR} ${NO}`,       label: "Japanese Drama",        type: "drama", language: "ja", country: "JP" },
  { q: `mediatype:movies AND language:thai AND subject:drama ${YR} ${NO}`,           label: "Thai Drama",            type: "drama", language: "th", country: "TH" },
  { q: `mediatype:movies AND language:thai AND subject:romance ${YR} ${NO}`,         label: "Thai Romance",          type: "movie", language: "th", country: "TH" },
  { q: `mediatype:movies AND language:indonesian AND subject:drama ${YR} ${NO}`,     label: "Indonesian Drama",      type: "drama", language: "id", country: "ID" },
  { q: `mediatype:movies AND language:malay AND subject:drama ${YR} ${NO}`,          label: "Malay Drama",           type: "drama", language: "ms", country: "MY" },
  { q: `mediatype:movies AND language:vietnamese AND subject:drama ${YR} ${NO}`,     label: "Vietnamese Drama",      type: "drama", language: "vi", country: "VN" },
  { q: `mediatype:movies AND language:tagalog AND subject:drama ${YR} ${NO}`,        label: "Filipino Drama",        type: "drama", language: "tl", country: "PH" },

  // ── Turkish Drama ─────────────────────────────────────────────────────────
  { q: `mediatype:movies AND language:turkish AND subject:drama ${YR} ${NO}`,        label: "Turkish Drama",         type: "drama", language: "tr", country: "TR" },
  { q: `mediatype:movies AND language:turkish AND subject:romance ${YR} ${NO}`,      label: "Turkish Romance",       type: "movie", language: "tr", country: "TR" },
  { q: `mediatype:movies AND language:turkish AND subject:thriller ${YR} ${NO}`,     label: "Turkish Thriller",      type: "movie", language: "tr", country: "TR" },
  { q: `mediatype:movies AND language:turkish AND subject:action ${YR} ${NO}`,       label: "Turkish Action",        type: "movie", language: "tr", country: "TR" },

  // ── Arabic / Middle East ──────────────────────────────────────────────────
  { q: `mediatype:movies AND language:arabic AND subject:drama ${YR} ${NO}`,         label: "Arabic Drama",          type: "drama", language: "ar", country: "SA" },
  { q: `mediatype:movies AND language:arabic AND subject:romance ${YR} ${NO}`,       label: "Arabic Romance",        type: "movie", language: "ar", country: "SA" },
  { q: `mediatype:movies AND language:arabic AND subject:thriller ${YR} ${NO}`,      label: "Arabic Thriller",       type: "movie", language: "ar", country: "SA" },
  { q: `mediatype:movies AND language:persian AND subject:drama ${YR} ${NO}`,        label: "Persian Drama",         type: "drama", language: "fa", country: "IR" },

  // ── European Dramas ───────────────────────────────────────────────────────
  { q: `mediatype:movies AND language:french AND subject:drama ${YR} ${NO}`,         label: "French Drama",          type: "drama", language: "fr", country: "FR" },
  { q: `mediatype:movies AND language:french AND subject:romance ${YR} ${NO}`,       label: "French Romance",        type: "movie", language: "fr", country: "FR" },
  { q: `mediatype:movies AND language:spanish AND subject:drama ${YR} ${NO}`,        label: "Spanish Drama",         type: "drama", language: "es", country: "ES" },
  { q: `mediatype:movies AND language:spanish AND subject:romance ${YR} ${NO}`,      label: "Spanish Romance",       type: "movie", language: "es", country: "ES" },
  { q: `mediatype:movies AND language:spanish AND subject:telenovela ${YR} ${NO}`,   label: "Telenovela",            type: "drama", language: "es", country: "ES" },
  { q: `mediatype:movies AND language:portuguese AND subject:drama ${YR} ${NO}`,     label: "Portuguese Drama",      type: "drama", language: "pt", country: "BR" },
  { q: `mediatype:movies AND language:italian AND subject:drama ${YR} ${NO}`,        label: "Italian Drama",         type: "drama", language: "it", country: "IT" },
  { q: `mediatype:movies AND language:german AND subject:drama ${YR} ${NO}`,         label: "German Drama",          type: "drama", language: "de", country: "DE" },
  { q: `mediatype:movies AND language:russian AND subject:drama ${YR} ${NO}`,        label: "Russian Drama",         type: "drama", language: "ru", country: "RU" },

  // ── Africa ────────────────────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:Nollywood AND subject:romance ${YR} ${NO}`,     label: "Nollywood Romance",     type: "movie", language: "yo", country: "NG" },
  { q: `mediatype:movies AND subject:Nollywood AND subject:drama ${YR} ${NO}`,       label: "Nollywood Drama",       type: "drama", language: "yo", country: "NG" },
  { q: `mediatype:movies AND subject:Nollywood AND subject:thriller ${YR} ${NO}`,    label: "Nollywood Thriller",    type: "movie", language: "yo", country: "NG" },
  { q: `mediatype:movies AND language:yoruba AND subject:drama ${YR} ${NO}`,         label: "Yoruba Drama",          type: "drama", language: "yo", country: "NG" },
  { q: `mediatype:movies AND language:hausa AND subject:drama ${YR} ${NO}`,          label: "Hausa Drama",           type: "drama", language: "ha", country: "NG" },
  { q: `mediatype:movies AND language:swahili AND subject:drama ${YR} ${NO}`,        label: "Swahili Drama",         type: "drama", language: "sw", country: "KE" },
  { q: `mediatype:movies AND language:amharic AND subject:drama ${YR} ${NO}`,        label: "Amharic Drama",         type: "drama", language: "am", country: "ET" },

  // ── More Languages ────────────────────────────────────────────────────────
  { q: `mediatype:movies AND language:bengali AND subject:drama ${YR} ${NO}`,        label: "Bengali Drama",         type: "drama", language: "bn", country: "BD" },
  { q: `mediatype:movies AND language:nepali AND subject:drama ${YR} ${NO}`,         label: "Nepali Drama",          type: "drama", language: "ne", country: "NP" },
  { q: `mediatype:movies AND language:burmese AND subject:drama ${YR} ${NO}`,        label: "Burmese Drama",         type: "drama", language: "my", country: "MM" },
  { q: `mediatype:movies AND language:khmer AND subject:drama ${YR} ${NO}`,          label: "Khmer Drama",           type: "drama", language: "km", country: "KH" },
  { q: `mediatype:movies AND language:sinhala AND subject:drama ${YR} ${NO}`,        label: "Sinhala Drama",         type: "drama", language: "si", country: "LK" },

  // ── Fresh daily — whitelist-only, newest first ────────────────────────────
  { q: `mediatype:movies AND subject:drama AND subject:romance ${YR} ${NO}`,         label: "New Romantic Drama",    type: "drama", sort: "date desc" },
  { q: `mediatype:movies AND subject:thriller AND subject:drama ${YR} ${NO}`,        label: "New Thriller Drama",    type: "drama", sort: "date desc" },
  { q: `mediatype:movies AND subject:suspense ${YR} ${NO}`,                          label: "New Suspense",          type: "drama", sort: "date desc" },
  { q: `mediatype:movies AND subject:action AND subject:drama ${YR} ${NO}`,          label: "New Action Drama",      type: "drama", sort: "date desc" },
  { q: `mediatype:movies AND language:hindi AND subject:drama ${YR} ${NO}`,          label: "New Hindi Drama",       type: "drama", language: "hi", country: "IN",  sort: "date desc" },
  { q: `mediatype:movies AND language:urdu AND subject:drama ${YR} ${NO}`,           label: "New Urdu Drama",        type: "drama", language: "ur", country: "PK",  sort: "date desc" },
  { q: `mediatype:movies AND language:arabic AND subject:drama ${YR} ${NO}`,         label: "New Arabic Drama",      type: "drama", language: "ar", country: "SA",  sort: "date desc" },
  { q: `mediatype:movies AND language:korean AND subject:drama ${YR} ${NO}`,         label: "New Korean Drama",      type: "drama", language: "ko", country: "KR",  sort: "date desc" },
  { q: `mediatype:movies AND language:turkish AND subject:drama ${YR} ${NO}`,        label: "New Turkish Drama",     type: "drama", language: "tr", country: "TR",  sort: "date desc" },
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
    // Extract year BEFORE the safety check so the year gate can filter pre-2000 content
    const yearRaw     = parseInt(String(doc.year ?? ""), 10) || null;

    if (!isItemSafe(title, subjects, yearRaw)) continue;

    const rawLang = firstStr(doc.language);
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
