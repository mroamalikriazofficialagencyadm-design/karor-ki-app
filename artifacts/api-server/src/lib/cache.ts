/**
 * TTL Cache with stale-while-revalidate support + stats.
 *
 * SWR pattern: every entry has two timestamps:
 *   expiresAt  — return fresh value until here (no upstream call needed)
 *   staleUntil — return stale value until here (trigger background refresh)
 *
 * get()      → returns fresh value or null (caller must revalidate)
 * getStale() → returns any value if not fully expired (for SWR serve-then-refresh)
 *
 * Cache stats exported for the /api/healthz monitoring endpoint.
 */
interface CacheEntry<T> {
  value:      T;
  expiresAt:  number;
  staleUntil: number;   // serve stale until this time (default: expiresAt * 2)
  createdAt:  number;
  hits:       number;
}

let statHits   = 0;
let statMisses = 0;
let statStale  = 0;

/** Maximum number of cache entries before LRU eviction kicks in. */
const MAX_ENTRIES = 2_000;

class TTLCache {
  private store = new Map<string, CacheEntry<unknown>>();

  /**
   * Store a value with a TTL.
   * @param staleFactor  How much longer to serve stale (default 2×).
   *                     E.g. TTL=5min, staleFactor=2 → serve stale for 10min.
   *
   * LRU eviction: if the cache exceeds MAX_ENTRIES, the least-recently-created
   * entries (ordered by insertion) are evicted until we're under budget.
   */
  set<T>(key: string, value: T, ttlMs: number, staleFactor = 2): void {
    // LRU-lite: Map preserves insertion order; shift the oldest entries out.
    if (this.store.size >= MAX_ENTRIES && !this.store.has(key)) {
      const overflow  = this.store.size - MAX_ENTRIES + 1;
      const iterator  = this.store.keys();
      for (let i = 0; i < overflow; i++) {
        const oldest = iterator.next().value;
        if (oldest !== undefined) this.store.delete(oldest);
      }
    }

    this.store.set(key, {
      value,
      expiresAt:  Date.now() + ttlMs,
      staleUntil: Date.now() + ttlMs * staleFactor,
      createdAt:  Date.now(),
      hits:       0,
    });
  }

  /** Returns fresh value or null. Does NOT return stale values. */
  get<T>(key: string): T | null {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) { statMisses++; return null; }
    if (Date.now() > entry.expiresAt) {
      // Expired — clean up if also beyond stale window
      if (Date.now() > entry.staleUntil) this.store.delete(key);
      statMisses++;
      return null;
    }
    entry.hits++;
    statHits++;
    return entry.value;
  }

  /**
   * Returns a value even if fresh TTL has expired, as long as staleUntil
   * hasn't passed. Used by stale-while-revalidate patterns.
   */
  getStale<T>(key: string): { value: T; isStale: boolean } | null {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) { statMisses++; return null; }
    if (Date.now() > entry.staleUntil) {
      this.store.delete(key);
      statMisses++;
      return null;
    }
    const isStale = Date.now() > entry.expiresAt;
    if (isStale) statStale++; else statHits++;
    entry.hits++;
    return { value: entry.value, isStale };
  }

  has(key: string): boolean {
    return this.get(key) !== null;
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  size(): number {
    return this.store.size;
  }

  /** Evict all entries fully past their stale window. */
  evictExpired(): number {
    const now = Date.now();
    let evicted = 0;
    for (const [k, v] of this.store) {
      if (now > v.staleUntil) {
        this.store.delete(k);
        evicted++;
      }
    }
    return evicted;
  }

  stats() {
    return {
      size:      this.store.size,
      hits:      statHits,
      misses:    statMisses,
      stale:     statStale,
      hitRate:   statHits + statMisses > 0
        ? `${((statHits / (statHits + statMisses)) * 100).toFixed(1)}%`
        : "0%",
    };
  }
}

// Run eviction every 10 minutes to prevent unbounded memory growth
export const cache = new TTLCache();
setInterval(() => cache.evictExpired(), 10 * 60 * 1000);

export const TTL = {
  VIDEO_DETAIL: 120 * 60 * 1000,  // 2 hr  — was 30 min; detail rarely changes
  FEED:          15 * 60 * 1000,  // 15 min — was 5 min; cuts trending API calls 3×
  TRENDING:      15 * 60 * 1000,  // 15 min — was 5 min
  SEARCH:        30 * 60 * 1000,  // 30 min — repeated searches stay instant
  CATEGORIES:   360 * 60 * 1000,  // 6 hr   — was 1 hr; categories never change
  REGION:        60 * 60 * 1000,  // 1 hr   — unchanged
} as const;
