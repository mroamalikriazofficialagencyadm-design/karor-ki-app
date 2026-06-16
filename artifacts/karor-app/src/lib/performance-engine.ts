/**
 * Performance Engine — Memory management, LRU cache, and frame scheduler.
 *
 * Three subsystems:
 *  1. LRUCache<K,V>       — Evicts least-recently-used entries when capacity is reached.
 *  2. MemoryManager       — Monitors device memory via performance.memory and shrinks
 *                           the LRU cache under pressure. Prevents OOM on low-end devices.
 *  3. FrameScheduler      — Queues non-urgent work via requestIdleCallback so heavy
 *                           operations never block the 60FPS render loop.
 *  4. MediaCacheManager   — Blob URL registry. Auto-revokes URLs for off-screen media
 *                           to prevent RAM leaks during long streaming sessions.
 *  5. APICache            — Thin wrapper over fetch with in-memory LRU + TTL.
 *
 * Designed for zero-dependency operation — no external packages needed.
 */

// ── 1. LRU Cache ─────────────────────────────────────────────────────────────
export class LRUCache<K, V> {
  private readonly capacity: number;
  private readonly map      = new Map<K, { value: V; expiry: number | null }>();

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  get(key: K): V | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expiry !== null && Date.now() > entry.expiry) {
      this.map.delete(key);
      return undefined;
    }
    // Refresh position (LRU: delete + re-insert)
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V, ttlMs?: number): void {
    if (this.map.has(key)) this.map.delete(key);
    // Evict oldest entry if at capacity
    if (this.map.size >= this.capacity) {
      const firstKey = this.map.keys().next().value;
      if (firstKey !== undefined) this.map.delete(firstKey);
    }
    this.map.set(key, { value, expiry: ttlMs ? Date.now() + ttlMs : null });
  }

  delete(key: K): void { this.map.delete(key); }

  has(key: K): boolean { return this.map.has(key) && this.get(key) !== undefined; }

  clear(): void { this.map.clear(); }

  get size(): number { return this.map.size; }

  /** Evict the oldest N entries */
  evict(n: number): void {
    let count = 0;
    for (const key of this.map.keys()) {
      if (count >= n) break;
      this.map.delete(key);
      count++;
    }
  }
}

// ── 2. Memory Manager ─────────────────────────────────────────────────────────
interface MemoryInfo {
  usedJSHeapSize:  number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

export class MemoryManager {
  private readonly caches:     LRUCache<unknown, unknown>[];
  private readonly intervalMs: number;
  private timerId:             ReturnType<typeof setInterval> | null = null;

  /** highWaterMark: fraction of heap limit at which eviction begins (0-1) */
  constructor(
    caches:          LRUCache<unknown, unknown>[],
    intervalMs       = 30_000,
    readonly highWaterMark = 0.75,
  ) {
    this.caches     = caches;
    this.intervalMs = intervalMs;
  }

  start(): void {
    if (this.timerId) return;
    this.timerId = setInterval(() => this.check(), this.intervalMs);
    // Also run immediately
    this.check();
  }

  stop(): void {
    if (this.timerId) clearInterval(this.timerId);
    this.timerId = null;
  }

  private check(): void {
    const mem = (performance as unknown as { memory?: MemoryInfo }).memory;
    if (!mem) return; // Not available in all browsers

    const usage = mem.usedJSHeapSize / mem.jsHeapSizeLimit;
    if (usage > this.highWaterMark) {
      const pressure = Math.min(1, (usage - this.highWaterMark) / (1 - this.highWaterMark));
      for (const cache of this.caches) {
        const evictCount = Math.ceil(cache.size * pressure * 0.5);
        if (evictCount > 0) cache.evict(evictCount);
      }
      if (process.env.NODE_ENV !== "production") {
        console.info(
          `[MemoryManager] Pressure: ${(usage * 100).toFixed(1)}% — evicted from ${this.caches.length} caches`,
        );
      }
    }
  }

  /** Force a one-off GC hint (browser may ignore) */
  static gcHint(): void {
    const w = window as unknown as { gc?: () => void };
    if (typeof w.gc === "function") {
      try { w.gc(); } catch { /* ignore */ }
    }
  }
}

// ── 3. Frame Scheduler ────────────────────────────────────────────────────────
type Task = () => void;

class FrameScheduler {
  private readonly queue: Task[] = [];
  private running = false;

  schedule(task: Task): void {
    this.queue.push(task);
    if (!this.running) this.flush();
  }

  private flush(): void {
    this.running = true;
    const run = typeof requestIdleCallback !== "undefined"
      ? (cb: () => void) => requestIdleCallback(cb, { timeout: 200 })
      : (cb: () => void) => setTimeout(cb, 0);

    run(() => {
      const task = this.queue.shift();
      if (task) {
        try { task(); } catch { /* non-fatal */ }
      }
      if (this.queue.length > 0) {
        this.flush();
      } else {
        this.running = false;
      }
    });
  }
}

// ── 4. Media Cache Manager ────────────────────────────────────────────────────
class MediaCacheManagerImpl {
  private readonly registry = new Map<string, string>(); // url → blobUrl
  private readonly maxSize  = 50;

  /** Register a blob URL and get back a managed key */
  register(key: string, blobUrl: string): void {
    if (this.registry.size >= this.maxSize) {
      // Evict oldest
      const oldest = this.registry.keys().next().value;
      if (oldest) {
        URL.revokeObjectURL(this.registry.get(oldest)!);
        this.registry.delete(oldest);
      }
    }
    this.registry.set(key, blobUrl);
  }

  revoke(key: string): void {
    const blobUrl = this.registry.get(key);
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      this.registry.delete(key);
    }
  }

  revokeAll(): void {
    for (const blobUrl of this.registry.values()) {
      URL.revokeObjectURL(blobUrl);
    }
    this.registry.clear();
  }
}

// ── 5. API Cache ──────────────────────────────────────────────────────────────
const API_CACHE_TTL = 5 * 60_000;  // 5 min
const API_CACHE_CAP = 200;

export const apiCache = new LRUCache<string, unknown>(API_CACHE_CAP);

export async function cachedFetch<T>(url: string, ttlMs = API_CACHE_TTL): Promise<T> {
  const cached = apiCache.get(url);
  if (cached !== undefined) return cached as T;

  const res  = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json() as T;

  apiCache.set(url, data, ttlMs);
  return data;
}

// ── Singleton exports ─────────────────────────────────────────────────────────
export const frameScheduler   = new FrameScheduler();
export const MediaCacheManager = new MediaCacheManagerImpl();

/** Call once on app startup */
export function initPerformanceEngine(): () => void {
  const mgr = new MemoryManager(
    [apiCache as LRUCache<unknown, unknown>],
    30_000,   // check every 30 seconds
    0.75,     // begin eviction at 75% heap usage
  );
  mgr.start();

  // Revoke all media blobs on page unload
  const onUnload = () => {
    MediaCacheManager.revokeAll();
    mgr.stop();
  };
  window.addEventListener("pagehide", onUnload);
  window.addEventListener("beforeunload", onUnload);

  // Hint GC when tab is hidden (user switches away)
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      MemoryManager.gcHint();
      // Trim API cache aggressively when hidden
      if (apiCache.size > 50) apiCache.evict(apiCache.size - 50);
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  return () => {
    mgr.stop();
    window.removeEventListener("pagehide", onUnload);
    window.removeEventListener("beforeunload", onUnload);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
