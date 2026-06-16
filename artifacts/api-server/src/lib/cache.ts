interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class TTLCache {
  private store = new Map<string, CacheEntry<unknown>>();

  set<T>(key: string, value: T, ttlMs: number): void {
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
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
}

export const cache = new TTLCache();

export const TTL = {
  VIDEO_DETAIL: 30 * 60 * 1000,
  FEED: 5 * 60 * 1000,
  TRENDING: 5 * 60 * 1000,
  SEARCH: 3 * 60 * 1000,
  CATEGORIES: 60 * 60 * 1000,
  REGION: 60 * 60 * 1000,
} as const;
