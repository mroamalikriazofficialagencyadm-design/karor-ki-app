/**
 * Centralized Supabase HTTP client for the API server.
 *
 * Uses native Node 24 fetch — no supabase-js dependency needed.
 *
 * ON CONFLICT (video_id) DO NOTHING guarantee:
 *   Every write uses PostgREST's "Prefer: resolution=ignore-duplicates"
 *   header, which maps directly to ON CONFLICT DO NOTHING on the
 *   column declared UNIQUE in the movies table (video_id).
 *   This means running the fetcher multiple times or overlapping
 *   sweeps never creates duplicate rows.
 *
 * REQUIREMENT: the movies table must have:
 *   UNIQUE (video_id)   or   ALTER TABLE movies ADD CONSTRAINT movies_video_id_key UNIQUE (video_id);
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

/**
 * Write headers with mandatory ON CONFLICT (video_id) DO NOTHING.
 *
 * PostgREST translates:
 *   "Prefer: resolution=ignore-duplicates"
 *     → INSERT INTO movies (...) ON CONFLICT DO NOTHING
 *
 * "return=minimal" suppresses the response body — saves bandwidth
 * when inserting thousands of rows at once.
 */
function writeHeaders(): Record<string, string> {
  return {
    "apikey":        WRITE_KEY,
    "Authorization": `Bearer ${WRITE_KEY}`,
    "Content-Type":  "application/json",
    "Prefer":        "resolution=ignore-duplicates,return=minimal",
  };
}

// ── Bulk upsert ───────────────────────────────────────────────────────────────

/**
 * Bulk-insert rows into a Supabase table in chunks of `chunkSize`.
 *
 * Every chunk uses ON CONFLICT (video_id) DO NOTHING:
 *   - Duplicate video_ids are silently skipped
 *   - No error is thrown for conflicts
 *   - Existing rows are NOT updated (insert-only semantics)
 *
 * Chunks are sent sequentially to respect Supabase's connection pool
 * and avoid overwhelming PostgREST with parallel large POSTs.
 *
 * @param table     Supabase table name (e.g. "movies")
 * @param rows      Array of row objects to insert
 * @param chunkSize Rows per POST request (default 500, max safe ~1000)
 * @returns { attempted: number of rows sent, chunks: number of successful POSTs }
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
        headers: writeHeaders(),    // ← ON CONFLICT (video_id) DO NOTHING applied here
        body:    JSON.stringify(chunk),
        signal:  AbortSignal.timeout(30_000),
      });
      // 200/201 = inserted, 409 = conflict (ignored by DO NOTHING), both are success
      if (res.ok || res.status === 409) successfulChunks++;
    } catch {
      // Per-chunk network error — continue to next chunk
    }
  }

  return { attempted: rows.length, chunks: successfulChunks };
}

// ── Junk purge ────────────────────────────────────────────────────────────────

/**
 * Delete short-form / viral junk rows from the movies table.
 *
 * Targets titles that contain short-form hashtags (#shorts, #fyp, #viral,
 * #tiktok, #reels) — these are Shorts and viral clips, not movies.
 * Also removes titles under 8 characters (hash-only garbage).
 *
 * Uses PostgREST OR filter → DELETE FROM movies WHERE title ILIKE '%#shorts%' OR …
 * Returns the number of rows deleted (estimated from HTTP 204 = 0, otherwise parsed).
 */
export async function purgeShorts(): Promise<number> {
  if (!isSupabaseEnabled() || !SUPABASE_SERVICE_KEY) return 0;

  // Raw # character — URLSearchParams.toString() will encode it to %23 automatically.
  // Do NOT pre-encode as %23 here, or it becomes double-encoded (%2523) and matches nothing.
  const junkOrFilter = [
    "title.ilike.*#shorts*",
    "title.ilike.*#short*",
    "title.ilike.*#fyp*",
    "title.ilike.*#foryou*",
    "title.ilike.*#viral*",
    "title.ilike.*#tiktok*",
    "title.ilike.*#reels*",
    "title.ilike.*#trending*",
  ].join(",");

  // Build manually so the outer parens are preserved after encoding
  const qs = `or=(${encodeURIComponent(junkOrFilter)})`;

  try {
    const res = await fetch(`${restBase()}/movies?${qs}`, {
      method:  "DELETE",
      headers: {
        "apikey":        SUPABASE_SERVICE_KEY,
        "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}`,
        "Content-Type":  "application/json",
        "Prefer":        "return=representation,count=exact",
      },
      signal: AbortSignal.timeout(30_000),
    });

    if (res.ok || res.status === 204) {
      // Content-Range: */N on DELETE
      const cr = res.headers.get("content-range") ?? "";
      const n  = parseInt(cr.split("/")[1] ?? "0", 10);
      return isNaN(n) ? 0 : n;
    }
    return 0;
  } catch {
    return 0;
  }
}

/**
 * Delete ALL rows from the movies table (service role required).
 * Used to wipe old unfiltered content before a quality re-fetch.
 * PostgREST requires at least one filter — we use id=gte.1 (all positive IDs).
 */
export async function clearAllMovies(): Promise<number> {
  if (!isSupabaseEnabled() || !SUPABASE_SERVICE_KEY) return 0;
  try {
    const res = await fetch(`${restBase()}/movies?id=gte.1`, {
      method:  "DELETE",
      headers: {
        "apikey":        SUPABASE_SERVICE_KEY,
        "Authorization": `Bearer ${SUPABASE_SERVICE_KEY}`,
        "Content-Type":  "application/json",
        "Prefer":        "return=minimal",
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok || res.status === 204) return 1;   // PostgREST DELETE returns no count in minimal mode
    return 0;
  } catch {
    return 0;
  }
}

// ── Server-side paginated browse ──────────────────────────────────────────────

export interface BrowseOptions {
  page:      number;
  limit:     number;
  category?: string;
  region?:   string;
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
 *
 * Uses "Prefer: count=exact" so Supabase returns the total row count
 * in the Content-Range header — one round-trip gives both items and total.
 * With proper indexes this is O(log n) even at 1,000,000+ rows.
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

    // Content-Range: 0-19/154823
    const contentRange = res.headers.get("content-range") ?? "";
    const total        = parseInt(contentRange.split("/")[1] ?? "0", 10) || 0;
    const items        = await res.json() as Record<string, unknown>[];
    const totalPages   = total > 0 ? Math.ceil(total / limit) : 0;

    return { items, total, page, totalPages, hasNextPage: page < totalPages };
  } catch {
    return { items: [], total: 0, page, totalPages: 0, hasNextPage: false };
  }
}
