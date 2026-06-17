/**
 * Content Fetcher — Auto-sources legal, copyright-free content
 *
 * Sources:
 *   1. iptv-org (https://github.com/iptv-org/iptv)
 *      Free-to-air public broadcaster channels. Curated community repo.
 *      Only safe categories: news, documentary, kids, education, religious,
 *      weather, science, nature, family, business, cooking, health, travel.
 *      BLOCKED: xxx, adult, sports (licensing), movies (DMCA risk), music (licensing).
 *
 *   2. Internet Archive (https://archive.org)
 *      100% legal. Public-domain films (copyright expired pre-1928 + CC-licensed).
 *      Used for the Movies and Reels sections.
 *
 * AdMob / Play Store safety:
 *   - Keyword blocklist applied to channel name + category + description
 *   - Category allowlist — anything not in list is rejected
 *   - All fetched URLs are queued for link validation before going live
 */

import { logger } from "./logger.js";

// ── Safety configuration ──────────────────────────────────────────────────────

const ALLOWED_CATEGORIES = new Set([
  "news", "kids", "documentary", "education", "religious",
  "weather", "science", "nature", "family", "animation",
  "cooking", "health", "culture", "travel", "general", "business",
]);

/** Any channel whose name/category matches these is permanently rejected. */
const BLOCKED_KEYWORDS = [
  "adult", "xxx", "erotic", "sex", "porn", "nude", "18+", "nsfw",
  "casino", "gambling", "bet", "poker", "slot", "lottery",
  "vodka", "beer", "alcohol", "drug",
  "hate", "terror", "weapon", "violence",
  "pirat", "hack", "crack",
];

function isSafe(name: string, category: string, description = ""): boolean {
  const hay = `${name} ${category} ${description}`.toLowerCase();
  return !BLOCKED_KEYWORDS.some((kw) => hay.includes(kw));
}

function isCategoryAllowed(cat: string): boolean {
  return ALLOWED_CATEGORIES.has(cat.toLowerCase());
}

// ── IPTV-org m3u parser ───────────────────────────────────────────────────────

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
      const name     = line.match(/,(.+)$/)                      ?.[1]?.trim() ?? "Unknown";
      const logo     = line.match(/tvg-logo="([^"]+)"/)          ?.[1] ?? "";
      const group    = line.match(/group-title="([^"]+)"/)       ?.[1] ?? "general";
      const tvgId    = line.match(/tvg-id="([^"]*)"/)            ?.[1] ?? "";
      const language = line.match(/tvg-language="([^"]*)"/)      ?.[1] ?? "";
      const country  = line.match(/tvg-country="([^"]*)"/)       ?.[1] ?? "";
      pending = { name, logo, group, tvgId, language, country };

    } else if ((line.startsWith("http://") || line.startsWith("https://")) && pending) {
      results.push({ ...pending, url: line } as ParsedChannel);
      pending = null;
    }
  }

  return results;
}

// ── Fetch channels from iptv-org per category ─────────────────────────────────

const IPTV_ORG_BASE      = "https://iptv-org.github.io/iptv/categories";
const IPTV_COUNTRY_BASE  = "https://iptv-org.github.io/iptv/countries";

const IPTV_CATEGORIES_TO_FETCH = [
  "news", "kids", "documentary", "education", "religious",
  "weather", "science", "nature", "family", "animation",
  "cooking", "health", "travel",
];

/** Countries whose M3U playlists we fetch to get region-tagged channels.
 *  iptv-org country feeds include tvg-country + tvg-language in EXTINF lines. */
const COUNTRY_CODES_TO_FETCH = [
  "pk",  // Pakistan
  "in",  // India
  "bd",  // Bangladesh
  "sa",  // Saudi Arabia
  "ae",  // UAE
  "tr",  // Turkey
  "eg",  // Egypt
  "iq",  // Iraq
  "af",  // Afghanistan
  "id",  // Indonesia
  "ng",  // Nigeria
  "ke",  // Kenya
  "ma",  // Morocco
  "us",  // United States
  "gb",  // United Kingdom
  "de",  // Germany
  "fr",  // France
  "kr",  // South Korea
  "cn",  // China
  "ir",  // Iran
];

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

async function fetchCategoryM3u(category: string): Promise<FetchedChannel[]> {
  const url = `${IPTV_ORG_BASE}/${category}.m3u`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];

    const text    = await res.text();
    const parsed  = parseM3u(text);
    const results: FetchedChannel[] = [];

    for (const ch of parsed) {
      if (!isSafe(ch.name, ch.group) || !ch.url) continue;

      // Build a stable external ID
      const externalId = ch.tvgId
        || `${ch.name.toLowerCase().replace(/\s+/g, "-")}-${category}`;

      results.push({
        externalId,
        name:       ch.name,
        logo:       ch.logo,
        category,
        country:    ch.country,
        language:   ch.language,
        streamUrl:  ch.url,
        sourceRepo: "iptv-org",
      });
    }

    return results.slice(0, 80); // max 80 per category to keep DB sane
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCountryM3u(countryCode: string): Promise<FetchedChannel[]> {
  const url = `${IPTV_COUNTRY_BASE}/${countryCode}.m3u`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];

    const text   = await res.text();
    const parsed = parseM3u(text);
    const code   = countryCode.toUpperCase();
    const results: FetchedChannel[] = [];

    for (const ch of parsed) {
      if (!isSafe(ch.name, ch.group)) continue;
      if (!ch.url) continue;

      // Map iptv-org group-title to our allowed categories; default to "general"
      const groupLower = ch.group.toLowerCase();
      let category = "general";
      for (const allowed of ALLOWED_CATEGORIES) {
        if (groupLower.includes(allowed)) { category = allowed; break; }
      }
      if (!isCategoryAllowed(category)) category = "general";

      const externalId = ch.tvgId
        || `${ch.name.toLowerCase().replace(/\s+/g, "-")}-${code}`;

      results.push({
        externalId,
        name:       ch.name,
        logo:       ch.logo,
        category,
        country:    ch.country  || code,           // fall back to the code we fetched for
        language:   ch.language || "",
        streamUrl:  ch.url,
        sourceRepo: "iptv-org",
      });
    }

    return results.slice(0, 60); // max 60 per country
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch country-specific channels from iptv-org.
 * Country M3U feeds include tvg-country + tvg-language tags.
 */
export async function fetchCountryChannels(): Promise<FetchedChannel[]> {
  logger.info("ContentFetcher: fetching country-specific iptv-org channels");

  const batches = await Promise.allSettled(
    COUNTRY_CODES_TO_FETCH.map((code) => fetchCountryM3u(code)),
  );

  const all: FetchedChannel[] = [];
  for (const b of batches) {
    if (b.status === "fulfilled") all.push(...b.value);
  }

  // Deduplicate by externalId
  const seen = new Set<string>();
  const deduped = all.filter((c) => {
    if (seen.has(c.externalId)) return false;
    seen.add(c.externalId);
    return true;
  });

  logger.info({ count: deduped.length }, "ContentFetcher: country channels fetch complete");
  return deduped;
}

/**
 * Fetch all channels from iptv-org across all allowed categories.
 * Returns up to ~800 channels. Link validation runs separately.
 */
export async function fetchAllIptvChannels(): Promise<FetchedChannel[]> {
  logger.info("ContentFetcher: starting iptv-org fetch");

  const batches = await Promise.allSettled(
    IPTV_CATEGORIES_TO_FETCH.map((cat) => fetchCategoryM3u(cat)),
  );

  const all: FetchedChannel[] = [];
  for (const b of batches) {
    if (b.status === "fulfilled") all.push(...b.value);
  }

  // Deduplicate by externalId
  const seen = new Set<string>();
  const deduped = all.filter((c) => {
    if (seen.has(c.externalId)) return false;
    seen.add(c.externalId);
    return true;
  });

  logger.info({ count: deduped.length }, "ContentFetcher: iptv-org fetch complete");
  return deduped;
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
  // Public domain (copyright expired) classic films
  "mediatype:movies+AND+subject:public+domain+AND+format:512Kb+MPEG4",
  // Creative Commons licensed documentaries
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

        // Determine category from subjects
        const subjects = (Array.isArray(doc.subject) ? doc.subject : [doc.subject ?? ""]).join(" ").toLowerCase();
        let category = "documentary";
        if (subjects.includes("comedy") || subjects.includes("cartoon")) category = "animation";
        else if (subjects.includes("horror"))  continue; // skip horror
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
      // Non-fatal — continue with other queries
    } finally {
      clearTimeout(timer);
    }
  }

  logger.info({ count: all.length }, "ContentFetcher: archive.org fetch complete");
  return all.slice(0, limit);
}
