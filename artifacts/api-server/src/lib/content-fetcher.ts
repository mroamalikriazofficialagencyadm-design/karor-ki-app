/**
 * Content Fetcher — Auto-sources legal, copyright-free content
 *
 * Sources:
 *   1. iptv-org (https://github.com/iptv-org/iptv)
 *      Free-to-air public broadcaster channels. Curated community repo.
 *      Master index: ~12,000+ channels across all categories and 250 countries.
 *      Category allowlist: all categories except adult/xxx.
 *      Keyword blocklist applied to every channel before it enters the DB.
 *
 *   2. iptv-org country feeds (https://iptv-org.github.io/iptv/countries/{code}.m3u)
 *      Fetched for all 250 countries to enrich channels with tvg-country /
 *      tvg-language metadata. Merged over master index (country feed wins on conflict).
 *
 *   3. Internet Archive (https://archive.org)
 *      100% legal. Public-domain films (copyright expired pre-1928 + CC-licensed).
 *      Used for the Movies section.
 *
 * AdMob / Play Store safety:
 *   - Keyword blocklist applied to channel name + category + description
 *   - Category denylist — adult/xxx channels are always rejected
 *   - All fetched URLs are optimistically active; validator disables dead ones
 */

import { logger } from "./logger.js";

// ── Safety configuration ──────────────────────────────────────────────────────

/** Categories that are never allowed regardless of source. */
const BLOCKED_CATEGORIES = new Set([
  "xxx", "adult", "erotic", "18+", "porn",
]);

/**
 * Country codes (ISO 3166-1 alpha-2, uppercase) whose channels are never
 * imported regardless of source feed.
 */
const BLOCKED_COUNTRIES = new Set(["IL"]);

/** Any channel whose name/category/description contains these is rejected. */
const BLOCKED_KEYWORDS = [
  "adult", "xxx", "erotic", "sex", "porn", "nude", "18+", "nsfw",
  "casino", "gambling", "bet", "poker", "slot", "lottery",
  "vodka", "beer", "alcohol", "drug",
  "hate", "terror", "weapon",
  "pirat", "hack", "crack",
];

/** Normalise a group-title to our internal category string. */
const CATEGORY_MAP: Record<string, string> = {
  news:          "news",
  kids:          "kids",
  children:      "kids",
  documentary:   "documentary",
  education:     "education",
  religious:     "religious",
  religion:      "religious",
  weather:       "weather",
  science:       "science",
  nature:        "nature",
  family:        "family",
  animation:     "animation",
  cartoon:       "animation",
  cooking:       "cooking",
  food:          "cooking",
  health:        "health",
  travel:        "travel",
  general:       "general",
  business:      "business",
  finance:       "business",
  entertainment: "entertainment",
  culture:       "culture",
  lifestyle:     "lifestyle",
  music:         "music",
  sport:         "sports",
  sports:        "sports",
  movies:        "movies",
  cinema:        "movies",
  film:          "movies",
  auto:          "auto",
  tech:          "tech",
  technology:    "tech",
  comedy:        "comedy",
  classic:       "classic",
  military:      "military",
  outdoor:       "outdoor",
  game:          "gaming",
  gaming:        "gaming",
};

function resolveCategory(groupTitle: string): string {
  const lower = (groupTitle || "general").toLowerCase().trim();
  for (const [key, val] of Object.entries(CATEGORY_MAP)) {
    if (lower.includes(key)) return val;
  }
  return "general";
}

function isSafe(name: string, category: string, description = "", country = ""): boolean {
  if (BLOCKED_CATEGORIES.has(category.toLowerCase())) return false;
  if (country && BLOCKED_COUNTRIES.has(country.toUpperCase())) return false;
  const hay = `${name} ${category} ${description}`.toLowerCase();
  return !BLOCKED_KEYWORDS.some((kw) => hay.includes(kw));
}

// ── M3U parser ────────────────────────────────────────────────────────────────

interface ParsedChannel {
  name:     string;
  logo:     string;
  group:    string;
  tvgId:    string;
  language: string;
  country:  string;
  url:      string;
}

function parseM3u(content: string): ParsedChannel[] {
  const lines   = content.split("\n");
  const results: ParsedChannel[] = [];
  let   pending: Partial<ParsedChannel> | null = null;

  for (const raw of lines) {
    const line = raw.trim();

    if (line.startsWith("#EXTINF:")) {
      const name     = line.match(/,(.+)$/)                 ?.[1]?.trim() ?? "Unknown";
      const logo     = line.match(/tvg-logo="([^"]+)"/)     ?.[1] ?? "";
      const group    = line.match(/group-title="([^"]+)"/)  ?.[1] ?? "general";
      const tvgId    = line.match(/tvg-id="([^"]*)"/)       ?.[1] ?? "";
      const language = line.match(/tvg-language="([^"]*)"/) ?.[1] ?? "";
      const country  = line.match(/tvg-country="([^"]*)"/)  ?.[1] ?? "";
      pending = { name, logo, group, tvgId, language, country };

    } else if ((line.startsWith("http://") || line.startsWith("https://")) && pending) {
      results.push({ ...pending, url: line } as ParsedChannel);
      pending = null;
    }
  }

  return results;
}

// ── Shared fetch helper ───────────────────────────────────────────────────────

async function fetchM3u(url: string, timeoutMs = 30_000): Promise<ParsedChannel[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const text = await res.text();
    return parseM3u(text);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// ── Exported channel shape ────────────────────────────────────────────────────

export interface FetchedChannel {
  externalId:   string;
  name:         string;
  logo:         string;
  category:     string;
  country:      string;
  language:     string;
  streamUrl:    string;
  sourceRepo:   string;
}

function parsedToFetched(
  ch: ParsedChannel,
  fallbackCountry = "",
): FetchedChannel | null {
  if (!ch.url) return null;
  const category = resolveCategory(ch.group);
  const country  = ch.country || fallbackCountry;
  if (!isSafe(ch.name, category, "", country)) return null;

  const externalId = ch.tvgId?.trim()
    || `${ch.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${(ch.country || fallbackCountry || "xx").toLowerCase()}`;

  return {
    externalId,
    name:       ch.name,
    logo:       ch.logo,
    category,
    country:    ch.country || fallbackCountry,
    language:   ch.language,
    streamUrl:  ch.url,
    sourceRepo: "iptv-org",
  };
}

// ── Master index fetch ────────────────────────────────────────────────────────

const IPTV_MASTER_INDEX = "https://iptv-org.github.io/iptv/index.m3u";

/**
 * Fetch the iptv-org master playlist — contains all ~12,000+ channels.
 * No per-category cap; all safe channels are returned.
 */
export async function fetchMasterIndex(): Promise<FetchedChannel[]> {
  logger.info("ContentFetcher: fetching iptv-org master index");

  const parsed = await fetchM3u(IPTV_MASTER_INDEX, 60_000);
  const results: FetchedChannel[] = [];

  for (const ch of parsed) {
    const fc = parsedToFetched(ch);
    if (fc) results.push(fc);
  }

  logger.info({ total: parsed.length, safe: results.length }, "ContentFetcher: master index done");
  return results;
}

// ── Country feeds ─────────────────────────────────────────────────────────────

const IPTV_COUNTRIES_API  = "https://iptv-org.github.io/api/countries.json";
const IPTV_COUNTRY_BASE   = "https://iptv-org.github.io/iptv/countries";

interface IptvCountry { code: string; name: string; }

/** Fetch the list of all country codes from the iptv-org API. */
async function fetchCountryCodes(): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(IPTV_COUNTRIES_API, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json() as IptvCountry[];
    return data.map((c) => c.code.toLowerCase());
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Fetch one country's M3U and return safe channels tagged with that country. */
async function fetchOneCountry(code: string): Promise<FetchedChannel[]> {
  const parsed = await fetchM3u(`${IPTV_COUNTRY_BASE}/${code}.m3u`, 20_000);
  const upper  = code.toUpperCase();
  const results: FetchedChannel[] = [];

  for (const ch of parsed) {
    const fc = parsedToFetched(ch, upper);
    if (fc) {
      // Ensure country is set (country M3Us are authoritative)
      fc.country = fc.country || upper;
      results.push(fc);
    }
  }

  return results;
}

/**
 * Fetch all country-specific M3U playlists from iptv-org (250 countries).
 * Country feeds include tvg-country + tvg-language tags, making them the
 * best source for per-country channel metadata.
 * Fetched in batches of 25 to avoid overwhelming the CDN.
 */
export async function fetchAllCountryFeeds(): Promise<FetchedChannel[]> {
  logger.info("ContentFetcher: fetching country list from iptv-org API");
  const codes = await fetchCountryCodes();
  logger.info({ count: codes.length }, "ContentFetcher: fetching country feeds");

  const all: FetchedChannel[] = [];
  const BATCH = 25;

  for (let i = 0; i < codes.length; i += BATCH) {
    const slice = codes.slice(i, i + BATCH);
    const results = await Promise.allSettled(slice.map((c) => fetchOneCountry(c)));
    for (const r of results) {
      if (r.status === "fulfilled") all.push(...r.value);
    }
    // Small pause between batches to be polite to the CDN
    if (i + BATCH < codes.length) await new Promise((r) => setTimeout(r, 300));
  }

  // Deduplicate within country feeds by externalId
  const seen = new Set<string>();
  const deduped = all.filter((c) => {
    if (seen.has(c.externalId)) return false;
    seen.add(c.externalId);
    return true;
  });

  logger.info({ total: all.length, deduped: deduped.length }, "ContentFetcher: country feeds done");
  return deduped;
}

/**
 * Fetch ALL channels: master index + all country feeds merged.
 * Country feeds win on conflict (they carry richer country/language metadata).
 * Returns deduplicated list — target: 13,000+ channels.
 */
export async function fetchAllChannels(): Promise<FetchedChannel[]> {
  logger.info("ContentFetcher: starting full channel fetch (master + all countries)");

  const [masterChannels, countryChannels] = await Promise.all([
    fetchMasterIndex(),
    fetchAllCountryFeeds(),
  ]);

  // Merge: master index first, then country feeds overwrite (country data wins)
  const seen = new Map<string, FetchedChannel>();
  for (const ch of masterChannels)  seen.set(ch.externalId, ch);
  for (const ch of countryChannels) seen.set(ch.externalId, ch); // overwrites → better metadata

  const all = [...seen.values()];
  logger.info({ total: all.length }, "ContentFetcher: full channel fetch complete");
  return all;
}

// ── Legacy exports (kept for backward compat) ─────────────────────────────────

/** @deprecated Use fetchAllChannels() instead */
export async function fetchAllIptvChannels(): Promise<FetchedChannel[]> {
  return fetchMasterIndex();
}

/** @deprecated Use fetchAllChannels() instead */
export async function fetchCountryChannels(): Promise<FetchedChannel[]> {
  return fetchAllCountryFeeds();
}

// ── Internet Archive public domain movies ─────────────────────────────────────

export interface FetchedMovie {
  archiveId:    string;
  title:        string;
  description:  string;
  year:         number | null;
  thumbnailUrl: string;
  streamUrl:    string;
  pageUrl:      string;
  category:     string;
  language:     string;
}

interface ArchiveDoc {
  identifier:  string;
  title:       string | string[];
  description: string | string[];
  year:        string | number;
  subject:     string | string[];
  language:    string | string[];
}

interface ArchiveSearchResponse {
  response: {
    docs:     ArchiveDoc[];
    numFound: number;
  };
}

function firstStr(val: string | string[] | undefined): string {
  if (!val) return "";
  return Array.isArray(val) ? val[0] ?? "" : val;
}

const ARCHIVE_QUERIES = [
  "mediatype:movies+AND+subject:public+domain+AND+format:512Kb+MPEG4",
  "mediatype:movies+AND+licenseurl:(creativecommons)+AND+format:512Kb+MPEG4",
];

export async function fetchArchiveMovies(limit = 100): Promise<FetchedMovie[]> {
  logger.info("ContentFetcher: starting archive.org fetch");

  const all: FetchedMovie[] = [];

  for (const query of ARCHIVE_QUERIES) {
    const url =
      `https://archive.org/advancedsearch.php?` +
      `q=${query}` +
      `&fl=identifier,title,description,year,subject,language` +
      `&output=json&rows=${Math.ceil(limit / ARCHIVE_QUERIES.length)}&sort=downloads+desc`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);

    try {
      const res  = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;

      const data = await res.json() as ArchiveSearchResponse;
      const docs = data?.response?.docs ?? [];

      for (const doc of docs) {
        const id    = doc.identifier;
        const title = firstStr(doc.title) || id;
        const desc  = firstStr(doc.description);
        const year  = parseInt(String(doc.year), 10) || null;
        const lang  = firstStr(doc.language) || "en";

        if (!isSafe(title, "", desc)) continue;

        const subjects = (Array.isArray(doc.subject) ? doc.subject : [doc.subject ?? ""]).join(" ").toLowerCase();
        let category = "documentary";
        if (subjects.includes("comedy") || subjects.includes("cartoon")) category = "animation";
        else if (subjects.includes("horror"))  continue;
        else if (subjects.includes("news"))    category = "news";
        else if (subjects.includes("educa"))   category = "education";
        else if (subjects.includes("travel") || subjects.includes("nature")) category = "nature";

        all.push({
          archiveId:    id,
          title,
          description:  desc.slice(0, 500),
          year,
          thumbnailUrl: `https://archive.org/services/img/${id}`,
          streamUrl:    `https://archive.org/download/${id}/${id}_512kb.mp4`,
          pageUrl:      `https://archive.org/details/${id}`,
          category,
          language:     lang.slice(0, 10),
        });
      }
    } catch {
      // Non-fatal
    } finally {
      clearTimeout(timer);
    }
  }

  logger.info({ count: all.length }, "ContentFetcher: archive.org fetch complete");
  return all.slice(0, limit);
}
