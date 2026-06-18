/**
 * Centralized Supabase HTTP client for the API server.
 *
 * Uses native Node 24 fetch — no supabase-js dependency needed.
 * Exposes:
 *   - bulkUpsert()    — chunked batch insert (500 rows/chunk)
 *   - browseMovies()  — server-side paginated browse with count
 */

const SUPABASE_URL         = process.env["VITE_SUPABASE_URL"]      ?? "";
const SUPABASE_ANON_KEY    = process.env["VITE_SUPABASE_ANON_KEY"] ?? "";
const SUPABASE_SERVICE_KEY = process.env["SUPABASE_SERVICE_KEY"]   ?? "";
const WRITE_KEY            = SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY;

export function isSupabaseEnabled(): boolean {
  return SUPABASE_URL.startsWith("https://") && SUPABASE_ANON_KEY.length > 10;
}

function restBase(): string {
  return `${SUPABASE_URL}/rest/v1`;
}

function readHeaders(): Record<string, string> {
  return {
    "apikey":        SUPABASE_ANON_KEY,
    "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
    "Content-Type":  "application/json",
  };
}

function writeHeaders(extras: Record<string, string> = {}): Record<string, string> {
  return {
    "apikey":        WRITE_KEY,
    "Authorization": `Bearer ${WRITE_KEY}`,
    "Content-Type":  "application/json",
    "Prefer":        "resolution=ignore-duplicates,return=minimal",
    ...extras,
  };
}

// ── Bulk upsert ───────────────────────────────────────────────────────────────

/**
 * Bulk-upsert rows into a Supabase table in chunks of `chunkSize`.
 * Uses "resolution=ignore-duplicates" → ON CONFLICT DO NOTHING on video_id.
 * Chunks run sequentially to respect Supabase connection limits.
 *
 * @returns attempted  number of rows sent
 * @returns chunks     number of successful chunk POSTs
 */
export async function bulkUpsert(
  table: string,
  rows: Record<string, unknown>[],
  chunkSize = 500,
): Promise<{ attempted: number; chunks: number }> {
  if (!isSupabaseEnabled() || !WRITE_KEY || rows.length === 0) {
    return { attempted: 0, chunks: 0 };
  }

  let successfulChunks = 0;

  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    try {
      const res = await fetch(`${restBase()}/${table}`, {
        method:  "POST",
        headers: writeHeaders(),
        body:    JSON.stringify(chunk),
        signal:  AbortSignal.timeout(30_000),
      });
      if (res.ok || res.status === 409) successfulChunks++;
    } catch {
      // Swallow per-chunk network errors — caller logs
    }
  }

  return { attempted: rows.length, chunks: successfulChunks };
}

// ── Server-side paginated browse ──────────────────────────────────────────────

export interface BrowseOptions {
  page:      number;          // 1-based
  limit:     number;
  category?: string;          // YouTube category ID string, or "all"
  region?:   string;          // ISO 3166-1 alpha-2, or "all"
  sort?:     "view_count" | "published_at";
}

export interface BrowseResult<T = Record<string, unknown>> {
  items:       T[];
  total:       number;
  page:        number;
  totalPages:  number;
  hasNextPage: boolean;
}

/**
 * Server-side paginated browse of the Supabase `movies` table.
 * Uses `Prefer: count=exact` to return total in content-range header —
 * one round-trip gives both items and total.
 */
export async function browseMovies(opts: BrowseOptions): Promise<BrowseResult> {
  if (!isSupabaseEnabled()) {
    return { items: [], total: 0, page: 1, totalPages: 0, hasNextPage: false };
  }

  const { page, limit, category, region, sort = "view_count" } = opts;
  const offset = (page - 1) * limit;

  const params = new URLSearchParams({
    select: "id,video_id,title,thumbnail_url,channel_title,category,region,view_count,published_at,description",
    order:  `${sort}.desc`,
    limit:  String(limit),
    offset: String(offset),
  });

  if (category && category !== "all") params.set("category", `eq.${category}`);
  if (region   && region   !== "all") params.set("region",   `eq.${region}`);

  try {
    const res = await fetch(`${restBase()}/movies?${params}`, {
      headers: { ...readHeaders(), "Prefer": "count=exact" },
      signal:  AbortSignal.timeout(8_000),
    });

    if (!res.ok) return { items: [], total: 0, page, totalPages: 0, hasNextPage: false };

    // Supabase returns: Content-Range: 0-19/154823
    const contentRange = res.headers.get("content-range") ?? "";
    const total = parseInt(contentRange.split("/")[1] ?? "0", 10) || 0;

    const items = await res.json() as Record<string, unknown>[];
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;

    return {
      items,
      total,
      page,
      totalPages,
      hasNextPage: page < totalPages,
    };
  } catch {
    return { items: [], total: 0, page, totalPages: 0, hasNextPage: false };
  }
}
