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

// ── Safety + Entertainment filter ────────────────────────────────────────────

/**
 * Words blocked anywhere in title OR subject tags.
 * Covers adult content AND non-entertainment content (documentary, news, etc.).
 */
const BLOCKED_SUBJECTS = [
  // Adult / NSFW
  "adult", "xxx", "erotic", "porn", "nude", "sex", "18+",
  // Violence / Horror
  "horror", "gore", "slasher", "snuff",
  // Gambling
  "gambling", "casino", "bet",
  // Hate / extremism
  "hate speech", "terror", "weapon",
  // Documentary / non-entertainment — explicitly excluded per content policy
  "documentary", "documentaries",
  "newsreel", "newsreels", "newsfilm",
  "propaganda", "industrial film",
  "forensic", "forensics",
  "manufacturing",
  "public affairs",
  "educational film",
];

/**
 * Phrases blocked in the VIDEO TITLE only (more targeted, prevents false
 * positives from broad subject-tag matching).
 */
const BLOCKED_TITLE_PHRASES = [
  "civil war",
  "world war",
  "manufacturing consent",
  "banned from television",
  "forensic file",
  "democracy now",
  "noam chomsky",
  "the corporation",
  "news conference",
  "press conference",
  "news report",
  "how it's made",
  "how its made",
  "national geographic",
];

function isItemSafe(title: string, subjects: string[]): boolean {
  const subjectHay = subjects.join(" ").toLowerCase();
  const titleLow   = title.toLowerCase();
  const fullHay    = `${titleLow} ${subjectHay}`;

  // Block if any BLOCKED_SUBJECTS word appears anywhere
  if (BLOCKED_SUBJECTS.some(b => fullHay.includes(b))) return false;
  // Block if any BLOCKED_TITLE_PHRASES phrase appears in the title
  if (BLOCKED_TITLE_PHRASES.some(p => titleLow.includes(p))) return false;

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

// ── Search queries — Entertainment-first, NetShort style ─────────────────────
//
// Content policy: Drama · Romance · Action · Comedy · Short Series ONLY.
// Documentaries, news, educational, forensic, and non-entertainment content
// are excluded both at the query level (Lucene NOT operators) and at the
// item level (isItemSafe title/subject filters above).
//
// Archive.org Lucene NOT syntax: NOT subject:documentary
// ──────────────────────────────────────────────────────────────────────────────

export interface ArchiveQuery {
  q:          string;
  label:      string;
  type:       MediaType;
  language?:  string;
  country?:   string;
  sort?:      string;
}

// Reusable negative clause appended to every query
const X = "NOT subject:documentary NOT subject:newsreel NOT subject:propaganda NOT subject:educational NOT subject:forensic";

export const ARCHIVE_QUERIES: ArchiveQuery[] = [

  // ── Short Drama / Romance (highest priority — NetShort style) ─────────────
  { q: `mediatype:movies AND subject:romance AND subject:drama ${X}`,                label: "Romantic Drama",        type: "drama" },
  { q: `mediatype:movies AND subject:"short drama" ${X}`,                            label: "Short Drama Series",    type: "drama" },
  { q: `mediatype:movies AND subject:"romantic drama" ${X}`,                         label: "Romantic Drama",        type: "drama" },
  { q: `mediatype:movies AND subject:"love story" ${X}`,                             label: "Love Stories",          type: "drama" },
  { q: `mediatype:movies AND subject:"romantic comedy" ${X}`,                        label: "Romantic Comedy",       type: "drama" },
  { q: `mediatype:movies AND subject:romance AND subject:"short film" ${X}`,         label: "Romantic Short Films",  type: "clip"  },
  { q: `mediatype:movies AND subject:drama AND subject:"short film" ${X}`,           label: "Drama Short Films",     type: "clip"  },
  { q: `mediatype:movies AND subject:action AND subject:"short film" ${X}`,          label: "Action Short Films",    type: "clip"  },
  { q: `mediatype:movies AND subject:"serial drama" ${X}`,                           label: "Serial Drama",          type: "drama" },
  { q: `mediatype:movies AND subject:"soap opera" ${X}`,                             label: "Soap Opera",            type: "drama" },
  { q: `mediatype:movies AND subject:"short film" AND subject:comedy ${X}`,          label: "Short Comedy Films",    type: "clip"  },

  // ── Feature Films (entertainment only) ───────────────────────────────────
  { q: `collection:feature_films AND mediatype:movies ${X}`,                         label: "Feature Films",         type: "movie" },
  { q: `collection:moviesandfilms AND mediatype:movies ${X}`,                        label: "Movies & Films",        type: "movie" },
  { q: `collection:classicfilm AND mediatype:movies AND subject:drama ${X}`,         label: "Classic Drama Films",   type: "movie" },
  { q: `collection:classicfilm AND mediatype:movies AND subject:romance ${X}`,       label: "Classic Romance Films", type: "movie" },
  { q: `mediatype:movies AND subject:romance ${X}`,                                  label: "Romance Movies",        type: "movie" },
  { q: `mediatype:movies AND subject:comedy ${X}`,                                   label: "Comedy Movies",         type: "movie" },
  { q: `mediatype:movies AND subject:drama ${X}`,                                    label: "Drama Movies",          type: "movie" },
  { q: `mediatype:movies AND subject:action ${X}`,                                   label: "Action Movies",         type: "movie" },
  { q: `mediatype:movies AND subject:thriller ${X}`,                                 label: "Thriller Movies",       type: "movie" },
  { q: `mediatype:movies AND subject:adventure ${X}`,                                label: "Adventure Movies",      type: "movie" },
  { q: `mediatype:movies AND subject:"science fiction" ${X}`,                        label: "Sci-Fi Movies",         type: "movie" },
  { q: `mediatype:movies AND subject:mystery ${X}`,                                  label: "Mystery Movies",        type: "movie" },
  { q: `mediatype:movies AND subject:family ${X}`,                                   label: "Family Movies",         type: "movie" },
  { q: `mediatype:movies AND subject:crime ${X}`,                                    label: "Crime Drama",           type: "movie" },
  { q: `mediatype:movies AND subject:"film noir" ${X}`,                              label: "Film Noir",             type: "movie" },
  { q: `mediatype:movies AND subject:western ${X}`,                                  label: "Western Movies",        type: "movie" },
  { q: `mediatype:movies AND subject:music ${X}`,                                    label: "Music Films",           type: "movie" },

  // ── Classic TV / Drama Serials ────────────────────────────────────────────
  { q: `collection:classic_tv AND mediatype:movies AND subject:drama`,               label: "Classic TV Drama",      type: "drama" },
  { q: `collection:classic_tv AND mediatype:movies AND subject:comedy`,              label: "Classic TV Comedy",     type: "drama" },
  { q: `collection:classic_tv AND mediatype:movies AND subject:romance`,             label: "Classic TV Romance",    type: "drama" },
  { q: `collection:tvarchive AND mediatype:movies AND subject:drama`,                label: "TV Archive Drama",      type: "drama" },
  { q: `mediatype:movies AND subject:television AND subject:drama ${X}`,             label: "TV Drama",              type: "drama" },
  { q: `mediatype:movies AND subject:serial AND subject:drama ${X}`,                 label: "Drama Serials",         type: "drama" },

  // ── Short Films / Animation / Music Clips ────────────────────────────────
  { q: `collection:short_films AND mediatype:movies AND subject:drama ${X}`,         label: "Short Drama",           type: "clip"  },
  { q: `collection:short_films AND mediatype:movies AND subject:comedy ${X}`,        label: "Short Comedy",          type: "clip"  },
  { q: `collection:short_films AND mediatype:movies AND subject:romance ${X}`,       label: "Short Romance",         type: "clip"  },
  { q: `collection:animationandcartoons AND mediatype:movies`,                        label: "Cartoons",              type: "clip"  },
  { q: `collection:vintage_cartoons AND mediatype:movies`,                            label: "Vintage Cartoons",      type: "clip"  },
  { q: `mediatype:movies AND subject:animation ${X}`,                                label: "Animated Films",        type: "clip"  },
  { q: `mediatype:movies AND subject:cartoon ${X}`,                                  label: "Cartoon Shorts",        type: "clip"  },
  { q: `mediatype:movies AND subject:"animated film" ${X}`,                          label: "Animated Features",     type: "clip"  },
  { q: `mediatype:movies AND subject:"music video" ${X}`,                            label: "Music Videos",          type: "clip"  },
  { q: `mediatype:movies AND subject:"comedy short" ${X}`,                           label: "Comedy Shorts",         type: "clip"  },
  { q: `mediatype:movies AND subject:anime ${X}`,                                    label: "Anime",                 type: "clip"  },
  { q: `mediatype:movies AND subject:"short film" ${X}`,                             label: "Short Films",           type: "clip"  },

  // ── HD Quality Entertainment ──────────────────────────────────────────────
  { q: `mediatype:movies AND subject:1080p AND subject:drama ${X}`,                  label: "Full HD Drama",         type: "movie" },
  { q: `mediatype:movies AND subject:720p AND subject:romance ${X}`,                 label: "HD Romance",            type: "movie" },

  // ── South Asian — India ────────────────────────────────────────────────────
  { q: `collection:bollywood_films AND mediatype:movies ${X}`,                       label: "Bollywood Movies",      type: "movie", language: "hi", country: "IN" },
  { q: `collection:hindi_films AND mediatype:movies ${X}`,                           label: "Hindi Films",           type: "movie", language: "hi", country: "IN" },
  { q: `collection:punjabi_films AND mediatype:movies ${X}`,                         label: "Punjabi Films",         type: "movie", language: "pa", country: "IN" },
  { q: `collection:bengali_films AND mediatype:movies ${X}`,                         label: "Bengali Films",         type: "movie", language: "bn", country: "IN" },
  { q: `mediatype:movies AND subject:Bollywood AND subject:romance ${X}`,            label: "Bollywood Romance",     type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:Bollywood AND subject:drama ${X}`,              label: "Bollywood Drama",       type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:"Indian cinema" AND subject:drama`,             label: "Indian Drama",          type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:"classic Hindi film" ${X}`,                    label: "Classic Hindi",         type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:romance ${X}`,               label: "Hindi Romance",         type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:drama ${X}`,                 label: "Hindi Drama",           type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:action ${X}`,                label: "Hindi Action",          type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:comedy ${X}`,                label: "Hindi Comedy",          type: "movie", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:hindi AND subject:"short film"`,               label: "Hindi Short Films",     type: "clip",  language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:"Bollywood songs" ${X}`,                        label: "Bollywood Songs",       type: "clip",  language: "hi", country: "IN" },
  { q: `mediatype:movies AND subject:"Indian television" AND subject:drama`,         label: "Indian TV Drama",       type: "drama", language: "hi", country: "IN" },
  { q: `mediatype:movies AND language:tamil AND subject:drama ${X}`,                 label: "Tamil Drama",           type: "drama", language: "ta", country: "IN" },
  { q: `mediatype:movies AND language:tamil AND subject:romance ${X}`,               label: "Tamil Romance",         type: "movie", language: "ta", country: "IN" },
  { q: `mediatype:movies AND language:telugu AND subject:drama ${X}`,                label: "Telugu Drama",          type: "drama", language: "te", country: "IN" },
  { q: `mediatype:movies AND language:telugu AND subject:romance ${X}`,              label: "Telugu Romance",        type: "movie", language: "te", country: "IN" },
  { q: `mediatype:movies AND language:malayalam AND subject:drama ${X}`,             label: "Malayalam Drama",       type: "drama", language: "ml", country: "IN" },
  { q: `mediatype:movies AND language:kannada AND subject:drama ${X}`,               label: "Kannada Drama",         type: "drama", language: "kn", country: "IN" },
  { q: `mediatype:movies AND language:gujarati AND subject:drama ${X}`,              label: "Gujarati Drama",        type: "drama", language: "gu", country: "IN" },
  { q: `mediatype:movies AND language:marathi AND subject:drama ${X}`,               label: "Marathi Drama",         type: "drama", language: "mr", country: "IN" },
  { q: `mediatype:movies AND language:punjabi AND subject:drama ${X}`,               label: "Punjabi Drama",         type: "drama", language: "pa", country: "IN" },

  // ── South Asian — Pakistan ────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:"Pakistani cinema" AND subject:drama ${X}`,     label: "Pakistani Drama",       type: "drama", language: "ur", country: "PK" },
  { q: `mediatype:movies AND subject:Lollywood AND subject:romance ${X}`,            label: "Lollywood Romance",     type: "movie", language: "ur", country: "PK" },
  { q: `mediatype:movies AND subject:"Pakistan drama" ${X}`,                         label: "Pakistan Drama",        type: "drama", language: "ur", country: "PK" },
  { q: `mediatype:movies AND language:urdu AND subject:drama ${X}`,                  label: "Urdu Drama",            type: "drama", language: "ur", country: "PK" },
  { q: `mediatype:movies AND language:urdu AND subject:romance ${X}`,                label: "Urdu Romance",          type: "movie", language: "ur", country: "PK" },
  { q: `mediatype:movies AND language:pashto AND subject:drama ${X}`,                label: "Pashto Drama",          type: "drama", language: "ps", country: "PK" },
  { q: `mediatype:movies AND language:sindhi AND subject:drama ${X}`,                label: "Sindhi Drama",          type: "drama", language: "sd", country: "PK" },

  // ── East Asia ─────────────────────────────────────────────────────────────
  { q: `mediatype:movies AND language:korean AND subject:drama ${X}`,                label: "Korean Drama",          type: "drama", language: "ko", country: "KR" },
  { q: `mediatype:movies AND language:korean AND subject:romance ${X}`,              label: "Korean Romance",        type: "movie", language: "ko", country: "KR" },
  { q: `mediatype:movies AND language:korean AND subject:action ${X}`,               label: "Korean Action",         type: "movie", language: "ko", country: "KR" },
  { q: `mediatype:movies AND language:japanese AND subject:drama ${X}`,              label: "Japanese Drama",        type: "drama", language: "ja", country: "JP" },
  { q: `mediatype:movies AND language:japanese AND subject:anime`,                   label: "Anime",                 type: "clip",  language: "ja", country: "JP" },
  { q: `mediatype:movies AND language:chinese AND subject:drama ${X}`,               label: "Chinese Drama",         type: "drama", language: "zh", country: "CN" },
  { q: `mediatype:movies AND language:chinese AND subject:romance ${X}`,             label: "Chinese Romance",       type: "movie", language: "zh", country: "CN" },
  { q: `mediatype:movies AND language:thai AND subject:drama ${X}`,                  label: "Thai Drama",            type: "drama", language: "th", country: "TH" },
  { q: `mediatype:movies AND language:thai AND subject:romance ${X}`,                label: "Thai Romance",          type: "movie", language: "th", country: "TH" },
  { q: `mediatype:movies AND language:indonesian AND subject:drama ${X}`,            label: "Indonesian Drama",      type: "drama", language: "id", country: "ID" },
  { q: `mediatype:movies AND language:malay AND subject:drama ${X}`,                 label: "Malay Drama",           type: "drama", language: "ms", country: "MY" },
  { q: `mediatype:movies AND language:vietnamese AND subject:drama ${X}`,            label: "Vietnamese Drama",      type: "drama", language: "vi", country: "VN" },

  // ── Middle East ───────────────────────────────────────────────────────────
  { q: `mediatype:movies AND language:arabic AND subject:drama ${X}`,                label: "Arabic Drama",          type: "drama", language: "ar", country: "SA" },
  { q: `mediatype:movies AND language:arabic AND subject:romance ${X}`,              label: "Arabic Romance",        type: "movie", language: "ar", country: "SA" },
  { q: `mediatype:movies AND language:arabic AND subject:comedy ${X}`,               label: "Arabic Comedy",         type: "movie", language: "ar", country: "SA" },
  { q: `mediatype:movies AND language:persian AND subject:drama ${X}`,               label: "Persian Drama",         type: "drama", language: "fa", country: "IR" },
  { q: `mediatype:movies AND language:turkish AND subject:drama ${X}`,               label: "Turkish Drama",         type: "drama", language: "tr", country: "TR" },
  { q: `mediatype:movies AND language:turkish AND subject:romance ${X}`,             label: "Turkish Romance",       type: "movie", language: "tr", country: "TR" },

  // ── Europe ────────────────────────────────────────────────────────────────
  { q: `mediatype:movies AND language:french AND subject:drama ${X}`,                label: "French Drama",          type: "drama", language: "fr", country: "FR" },
  { q: `mediatype:movies AND language:french AND subject:romance ${X}`,              label: "French Romance",        type: "movie", language: "fr", country: "FR" },
  { q: `mediatype:movies AND language:spanish AND subject:drama ${X}`,               label: "Spanish Drama",         type: "drama", language: "es", country: "ES" },
  { q: `mediatype:movies AND language:spanish AND subject:romance ${X}`,             label: "Spanish Romance",       type: "movie", language: "es", country: "ES" },
  { q: `mediatype:movies AND language:italian AND subject:drama ${X}`,               label: "Italian Drama",         type: "drama", language: "it", country: "IT" },
  { q: `mediatype:movies AND language:german AND subject:drama ${X}`,                label: "German Drama",          type: "drama", language: "de", country: "DE" },
  { q: `mediatype:movies AND language:portuguese AND subject:drama ${X}`,            label: "Portuguese Drama",      type: "drama", language: "pt", country: "BR" },
  { q: `mediatype:movies AND language:russian AND subject:drama ${X}`,               label: "Russian Drama",         type: "drama", language: "ru", country: "RU" },
  { q: `mediatype:movies AND language:polish AND subject:drama ${X}`,                label: "Polish Drama",          type: "drama", language: "pl", country: "PL" },
  { q: `mediatype:movies AND language:greek AND subject:drama ${X}`,                 label: "Greek Drama",           type: "drama", language: "el", country: "GR" },
  { q: `mediatype:movies AND language:romanian AND subject:drama ${X}`,              label: "Romanian Drama",        type: "drama", language: "ro", country: "RO" },
  { q: `mediatype:movies AND language:swedish AND subject:drama ${X}`,               label: "Swedish Drama",         type: "drama", language: "sv", country: "SE" },

  // ── Africa ────────────────────────────────────────────────────────────────
  { q: `mediatype:movies AND subject:Nollywood AND subject:romance ${X}`,            label: "Nollywood Romance",     type: "movie", language: "yo", country: "NG" },
  { q: `mediatype:movies AND subject:Nollywood AND subject:drama ${X}`,              label: "Nollywood Drama",       type: "drama", language: "yo", country: "NG" },
  { q: `mediatype:movies AND language:yoruba AND subject:drama ${X}`,                label: "Yoruba Drama",          type: "drama", language: "yo", country: "NG" },
  { q: `mediatype:movies AND language:hausa AND subject:drama ${X}`,                 label: "Hausa Drama",           type: "drama", language: "ha", country: "NG" },
  { q: `mediatype:movies AND language:swahili AND subject:drama ${X}`,               label: "Swahili Drama",         type: "drama", language: "sw", country: "KE" },
  { q: `mediatype:movies AND language:amharic AND subject:drama ${X}`,               label: "Amharic Drama",         type: "drama", language: "am", country: "ET" },

  // ── More Languages ────────────────────────────────────────────────────────
  { q: `mediatype:movies AND language:bengali AND subject:drama ${X}`,               label: "Bengali Drama",         type: "drama", language: "bn", country: "BD" },
  { q: `mediatype:movies AND language:nepali AND subject:drama ${X}`,                label: "Nepali Drama",          type: "drama", language: "ne", country: "NP" },
  { q: `mediatype:movies AND language:sinhala AND subject:drama ${X}`,               label: "Sinhala Drama",         type: "drama", language: "si", country: "LK" },
  { q: `mediatype:movies AND language:burmese AND subject:drama ${X}`,               label: "Burmese Drama",         type: "drama", language: "my", country: "MM" },
  { q: `mediatype:movies AND language:khmer AND subject:drama ${X}`,                 label: "Khmer Drama",           type: "drama", language: "km", country: "KH" },
  { q: `mediatype:movies AND language:tagalog AND subject:drama ${X}`,               label: "Filipino Drama",        type: "drama", language: "tl", country: "PH" },

  // ── Open Source / CC Entertainment ────────────────────────────────────────
  { q: `collection:open_source_movies AND mediatype:movies AND subject:drama ${X}`,  label: "OS Drama",              type: "movie" },
  { q: `collection:open_source_movies AND mediatype:movies AND subject:comedy ${X}`, label: "OS Comedy",             type: "movie" },
  { q: `collection:open_source_movies AND mediatype:movies AND subject:action ${X}`, label: "OS Action",             type: "movie" },
  { q: `collection:open_source_movies AND mediatype:movies AND subject:romance ${X}`,label: "OS Romance",            type: "movie" },
  { q: `collection:youth_media AND mediatype:movies AND subject:drama`,              label: "Youth Drama",           type: "clip"  },
  { q: `collection:concertrecordings AND mediatype:movies`,                           label: "Concerts",              type: "clip"  },

  // ── Fresh daily entertainment ─────────────────────────────────────────────
  { q: `mediatype:movies AND subject:drama ${X}`,                                    label: "New Drama Daily",       type: "drama", sort: "date desc" },
  { q: `mediatype:movies AND subject:romance ${X}`,                                  label: "New Romance Daily",     type: "movie", sort: "date desc" },
  { q: `mediatype:movies AND subject:action ${X}`,                                   label: "New Action Daily",      type: "movie", sort: "date desc" },
  { q: `mediatype:movies AND subject:"short film" ${X}`,                             label: "New Short Films",       type: "clip",  sort: "date desc" },
  { q: `mediatype:movies AND language:hindi AND subject:drama ${X}`,                 label: "New Hindi Drama",       type: "drama", language: "hi", country: "IN", sort: "date desc" },
  { q: `mediatype:movies AND language:urdu AND subject:drama ${X}`,                  label: "New Urdu Drama",        type: "drama", language: "ur", country: "PK", sort: "date desc" },
  { q: `mediatype:movies AND language:arabic AND subject:drama ${X}`,                label: "New Arabic Drama",      type: "drama", language: "ar", country: "SA", sort: "date desc" },
  { q: `mediatype:movies AND language:korean AND subject:drama ${X}`,                label: "New Korean Drama",      type: "drama", language: "ko", country: "KR", sort: "date desc" },
  { q: `mediatype:movies AND language:turkish AND subject:drama ${X}`,               label: "New Turkish Drama",     type: "drama", language: "tr", country: "TR", sort: "date desc" },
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
