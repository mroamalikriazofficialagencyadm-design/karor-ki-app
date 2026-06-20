/**
 * useCatalog — TanStack Query hooks for the /api/catalog endpoints.
 *
 * useInfiniteCatalog — infinite scroll browse (movies, dramas, clips)
 * useCatalogGenres   — genre list for filter chips
 * useCatalogLanguages — language list for filter tabs
 * useSubmitDmca      — DMCA takedown submission mutation
 */
import {
  useInfiniteQuery,
  useQuery,
  useMutation,
  type InfiniteData,
} from "@tanstack/react-query";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CatalogItem {
  id:           number;
  title:        string;
  type:         "movie" | "drama" | "clip" | "live";
  videoUrl:     string;
  thumbnailUrl: string | null;
  posterPath:   string | null;
  description:  string | null;
  year:         number | null;
  language:     string;
  country:      string;
  genre:        string | null;
  rating:       string | null;
  tmdbId:       number | null;
  source:       string | null;
  durationSecs: number | null;
  seriesStatus: "standalone" | "pending" | "complete" | null;
}

export interface CatalogPage {
  items:      CatalogItem[];
  total:      number;
  offset:     number;
  limit:      number;
  hasMore:    boolean;
  nextOffset: number | null;
}

export interface CatalogFilters {
  type?:     string;
  language?: string;
  country?:  string;
  genre?:    string;
  q?:        string;
  source?:   string;
  sort?:     "new" | "random";
  limit?:    number;
}

export interface DmcaPayload {
  mediaId?:       number;
  mediaTitle?:    string;
  mediaUrl?:      string;
  reporterEmail:  string;
  reason:         "copyright" | "inappropriate" | "other";
  description?:   string;
}

// ── Fetch helpers ─────────────────────────────────────────────────────────────

async function fetchCatalog(filters: CatalogFilters, offset: number): Promise<CatalogPage> {
  const params = new URLSearchParams();
  if (filters.type)     params.set("type",     filters.type);
  if (filters.language) params.set("language", filters.language);
  if (filters.country)  params.set("country",  filters.country);
  if (filters.genre)    params.set("genre",    filters.genre);
  if (filters.q)        params.set("q",        filters.q);
  if (filters.source)   params.set("source",   filters.source);
  if (filters.sort)     params.set("sort",     filters.sort);
  params.set("limit",  String(filters.limit ?? 24));
  params.set("offset", String(offset));

  const res = await fetch(`${BASE}/api/catalog?${params.toString()}`);
  if (!res.ok) throw new Error("Failed to fetch catalog");
  return res.json() as Promise<CatalogPage>;
}

// ── Hooks ─────────────────────────────────────────────────────────────────────

/** Infinite-scroll catalog hook. `data.pages` accumulates as user scrolls. */
export function useInfiniteCatalog(filters: CatalogFilters) {
  return useInfiniteQuery<
    CatalogPage,
    Error,
    InfiniteData<CatalogPage>,
    [string, CatalogFilters],
    number
  >({
    queryKey:          ["catalog", filters],
    queryFn:           ({ pageParam }) => fetchCatalog(filters, pageParam),
    initialPageParam:  0,
    getNextPageParam:  (lastPage) => lastPage.nextOffset ?? undefined,
    staleTime:         5 * 60 * 1000,
  });
}

/** Genre list with item counts — used for filter chips. */
export function useCatalogGenres() {
  return useQuery<{ genres: Array<{ genre: string; count: number }> }>({
    queryKey: ["catalog-genres"],
    queryFn: async () => {
      const res = await fetch(`${BASE}/api/catalog/genres`);
      if (!res.ok) throw new Error("Failed to fetch genres");
      return res.json();
    },
    staleTime: 30 * 60 * 1000,
  });
}

/** Language list with item counts — used for language tabs. */
export function useCatalogLanguages() {
  return useQuery<{ languages: Array<{ language: string; name: string; count: number }> }>({
    queryKey: ["catalog-languages"],
    queryFn: async () => {
      const res = await fetch(`${BASE}/api/catalog/languages`);
      if (!res.ok) throw new Error("Failed to fetch languages");
      return res.json();
    },
    staleTime: 30 * 60 * 1000,
  });
}

export interface DiscoverFilters {
  language?: string;
  type?:     string;
  limit?:    number;
  seed?:     number;
}

async function fetchDiscover(filters: DiscoverFilters, offset: number): Promise<CatalogPage> {
  const params = new URLSearchParams();
  if (filters.language) params.set("language", filters.language);
  if (filters.type)     params.set("type",     filters.type);
  if (filters.seed !== undefined) params.set("seed", String(filters.seed));
  params.set("limit",  String(filters.limit ?? 24));
  params.set("offset", String(offset));

  const res = await fetch(`${BASE}/api/catalog/discover?${params.toString()}`);
  if (!res.ok) throw new Error("Failed to fetch discover feed");
  return res.json() as Promise<CatalogPage>;
}

/**
 * Infinite-scroll "For You" discover feed.
 * Uses the content-discovery algorithm (language-weighted, rating-boosted).
 * Pass a stable `seed` (generated once per session) for consistent ordering.
 */
export function useInfiniteDiscover(filters: DiscoverFilters) {
  return useInfiniteQuery<
    CatalogPage,
    Error,
    InfiniteData<CatalogPage>,
    [string, DiscoverFilters],
    number
  >({
    queryKey:          ["catalog-discover", filters],
    queryFn:           ({ pageParam }) => fetchDiscover(filters, pageParam),
    initialPageParam:  0,
    getNextPageParam:  (lastPage) => lastPage.nextOffset ?? undefined,
    staleTime:         3 * 60 * 1000,
  });
}

/** DMCA takedown submission mutation. */
export function useSubmitDmca() {
  return useMutation<{ ok: boolean; id: number }, Error, DmcaPayload>({
    mutationFn: async (payload) => {
      const res = await fetch(`${BASE}/api/catalog/dmca`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("DMCA submission failed");
      return res.json();
    },
  });
}
