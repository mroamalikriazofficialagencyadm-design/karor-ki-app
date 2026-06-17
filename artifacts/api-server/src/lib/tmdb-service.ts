/**
 * TMDB Service — The Movie Database API v3 client.
 *
 * Uses TMDB_API_KEY (v3 read-access token or Bearer token).
 * All requests include safeSearch guarding — adult content excluded by default.
 *
 * Endpoints used:
 *   /discover/movie — discover movies by language/genre/popularity
 *   /discover/tv    — discover TV dramas by language/genre/popularity
 *   /movie/{id}/videos — get official YouTube trailers
 *   /tv/{id}/videos    — get official YouTube trailers for TV
 *
 * Copyright compliance:
 *   - Only metadata is fetched from TMDB (legal, free API)
 *   - Video URLs are official YouTube trailers published by studios
 *   - We are an aggregator/index (like JustWatch / IMDb) — not hosting content
 */
import { logger } from "./logger.js";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMG  = "https://image.tmdb.org/t/p/w500";

/** Map TMDB genre IDs → human-readable names */
const GENRE_MAP: Record<number, string> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy",
  80: "Crime", 99: "Documentary", 18: "Drama", 10751: "Family",
  14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music",
  9648: "Mystery", 10749: "Romance", 878: "Sci-Fi", 10770: "TV Movie",
  53: "Thriller", 10752: "War", 37: "Western",
  // TV-only genres
  10759: "Action & Adventure", 10762: "Kids", 10763: "News",
  10764: "Reality", 10765: "Sci-Fi & Fantasy", 10766: "Soap",
  10767: "Talk", 10768: "War & Politics",
};

export interface TmdbMovie {
  tmdbId:      number;
  title:       string;
  overview:    string;
  year:        number | null;
  language:    string;
  country:     string;
  genres:      string;         // comma-separated
  rating:      string;         // e.g. "7.4"
  posterPath:  string | null;
  thumbnailUrl:string | null;
  type:        "movie" | "drama";
}

export interface TmdbVideo {
  youtubeId: string;
  name:      string;
}

function getApiKey(): string | null {
  return process.env["TMDB_API_KEY"] ?? null;
}

function buildHeaders(): Record<string, string> {
  const key = getApiKey();
  if (!key) return {};
  // Support both Bearer tokens (start with "ey") and plain v3 API keys
  if (key.startsWith("ey")) {
    return { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  }
  return { "Content-Type": "application/json" };
}

function buildUrl(path: string, params: Record<string, string | number>): string {
  const key = getApiKey();
  const url  = new URL(`${TMDB_BASE}${path}`);
  // Always include adult=false for policy compliance
  url.searchParams.set("include_adult", "false");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }
  if (key && !key.startsWith("ey")) {
    url.searchParams.set("api_key", key);
  }
  return url.toString();
}

async function tmdbFetch<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { headers: buildHeaders(), signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      if (res.status === 401) logger.warn("TMDB: invalid API key");
      if (res.status === 429) logger.warn("TMDB: rate limited — will retry next cycle");
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    logger.warn({ err }, "TMDB fetch error");
    return null;
  }
}

/** Language code → best country code mapping */
const LANG_COUNTRY: Record<string, string> = {
  hi: "IN", ar: "SA", ur: "PK", tr: "TR", ko: "KR", zh: "CN",
  es: "ES", fr: "FR", pt: "BR", de: "DE", ja: "JP", id: "ID",
  tl: "PH", bn: "BD", it: "IT", ru: "RU", nl: "NL", pl: "PL",
  en: "US", fa: "IR", vi: "VN", th: "TH",
};

function mapCountry(lang: string): string {
  return LANG_COUNTRY[lang] ?? "US";
}

/** Discover movies from TMDB by language + optional genre IDs. Returns up to `limit` items. */
export async function discoverMovies(
  language:   string,
  genreIds:   number[] = [],
  page:       number   = 1,
): Promise<TmdbMovie[]> {
  const params: Record<string, string | number> = {
    with_original_language: language,
    sort_by:                "popularity.desc",
    page,
    language:               `${language}-${mapCountry(language)}`,
  };
  if (genreIds.length > 0) params["with_genres"] = genreIds.join(",");

  const data = await tmdbFetch<{ results: TmdbRawMovie[] }>(
    buildUrl("/discover/movie", params),
  );
  if (!data?.results) return [];

  return data.results.map((m) => ({
    tmdbId:      m.id,
    title:       m.title || m.original_title,
    overview:    m.overview ?? "",
    year:        m.release_date ? parseInt(m.release_date.slice(0, 4), 10) : null,
    language,
    country:     mapCountry(language),
    genres:      (m.genre_ids ?? []).map((id) => GENRE_MAP[id] ?? "").filter(Boolean).join(","),
    rating:      m.vote_average ? String(Math.round(m.vote_average * 10) / 10) : "",
    posterPath:  m.poster_path ? `${TMDB_IMG}${m.poster_path}` : null,
    thumbnailUrl:m.backdrop_path ? `https://image.tmdb.org/t/p/w780${m.backdrop_path}` : null,
    type:        "movie" as const,
  }));
}

/** Discover TV dramas from TMDB by language. */
export async function discoverTV(
  language:   string,
  genreIds:   number[] = [],
  page:       number   = 1,
): Promise<TmdbMovie[]> {
  const params: Record<string, string | number> = {
    with_original_language: language,
    sort_by:                "popularity.desc",
    page,
    language:               `${language}-${mapCountry(language)}`,
  };
  if (genreIds.length > 0) params["with_genres"] = genreIds.join(",");

  const data = await tmdbFetch<{ results: TmdbRawTV[] }>(
    buildUrl("/discover/tv", params),
  );
  if (!data?.results) return [];

  return data.results.map((m) => ({
    tmdbId:      m.id,
    title:       m.name || m.original_name,
    overview:    m.overview ?? "",
    year:        m.first_air_date ? parseInt(m.first_air_date.slice(0, 4), 10) : null,
    language,
    country:     m.origin_country?.[0] ?? mapCountry(language),
    genres:      (m.genre_ids ?? []).map((id) => GENRE_MAP[id] ?? "").filter(Boolean).join(","),
    rating:      m.vote_average ? String(Math.round(m.vote_average * 10) / 10) : "",
    posterPath:  m.poster_path ? `${TMDB_IMG}${m.poster_path}` : null,
    thumbnailUrl:m.backdrop_path ? `https://image.tmdb.org/t/p/w780${m.backdrop_path}` : null,
    type:        "drama" as const,
  }));
}

/** Get the official YouTube trailer for a TMDB movie or TV show. */
export async function getTrailer(
  id:   number,
  type: "movie" | "tv",
): Promise<string | null> {
  const data = await tmdbFetch<{ results: TmdbVideoResult[] }>(
    buildUrl(`/${type}/${id}/videos`, { language: "en-US" }),
  );
  if (!data?.results) return null;

  // Prefer: Official Trailer > Trailer > Teaser
  const official = data.results.find(
    (v) => v.site === "YouTube" && v.type === "Trailer" && v.official,
  );
  const anyTrailer = data.results.find(
    (v) => v.site === "YouTube" && v.type === "Trailer",
  );
  const teaser = data.results.find(
    (v) => v.site === "YouTube" && v.type === "Teaser",
  );

  const pick = official ?? anyTrailer ?? teaser;
  return pick?.key ?? null;
}

/** Returns true if the TMDB API key is configured and reachable. */
export async function isTmdbAvailable(): Promise<boolean> {
  const key = getApiKey();
  if (!key) return false;
  const data = await tmdbFetch<{ status_message?: string }>(
    buildUrl("/configuration", {}),
  );
  return data !== null;
}

// ── Raw TMDB response types (minimal) ─────────────────────────────────────────

interface TmdbRawMovie {
  id:             number;
  title:          string;
  original_title: string;
  overview:       string;
  release_date:   string;
  genre_ids:      number[];
  vote_average:   number;
  poster_path:    string | null;
  backdrop_path:  string | null;
}

interface TmdbRawTV {
  id:             number;
  name:           string;
  original_name:  string;
  overview:       string;
  first_air_date: string;
  genre_ids:      number[];
  vote_average:   number;
  poster_path:    string | null;
  backdrop_path:  string | null;
  origin_country: string[];
}

interface TmdbVideoResult {
  site:     string;
  type:     string;
  key:      string;
  official: boolean;
}
