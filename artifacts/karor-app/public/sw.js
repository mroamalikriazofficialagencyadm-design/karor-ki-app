/**
 * Karor Ki App — Service Worker
 * Zero-Cost Infinity-Scale Static Asset Cache
 *
 * Strategy per resource type:
 *
 *   STATIC ASSETS (JS chunks, CSS, fonts, images with hash in filename)
 *     → Cache-First + long-lived
 *     → Once in cache, served instantly (0ms) without touching the network
 *     → Hashed filenames mean stale-safety: a new chunk = new hash = new key
 *
 *   NAVIGATION (HTML shell)
 *     → Network-First with SW cache fallback
 *     → Ensures the user always gets the freshest app shell
 *     → Falls back to cached shell if offline
 *
 *   EVERYTHING ELSE
 *     → Network-First (no SW caching — let HTTP cache + TanStack Query handle it)
 *
 * Why does this make us "serverless at scale"?
 *   After the first visit, ALL JavaScript, CSS, fonts, and images load from
 *   the device's local cache — the server receives ZERO bandwidth for these.
 *   For 1,000,000 users with cached assets:
 *     Origin server traffic = 1,000,000 × 0 bytes = 0 bytes
 *
 * API responses (/api/*) are NOT cached here because the SW scope
 * (/karor-app/) doesn't cover /api/. Instead, those are handled by:
 *   1. Server-side Cache-Control headers (browser HTTP cache)
 *   2. TanStack Query (in-memory, gcTime: 10 min)
 *   3. Client-side request coalescer (network-engine.ts)
 */

const CACHE_VERSION = "v3";
const STATIC_CACHE  = `karor-static-${CACHE_VERSION}`;
const PAGE_CACHE    = `karor-pages-${CACHE_VERSION}`;
const ALL_CACHES    = [STATIC_CACHE, PAGE_CACHE];

// Patterns that identify a static, immutable asset (has content hash in filename)
const IMMUTABLE_PATTERNS = [
  /\/assets\/js\/.+\.[a-f0-9]{8,}\.js$/,
  /\/assets\/css\/.+\.[a-f0-9]{8,}\.css$/,
  /\/assets\/[^/]+\/.+\.[a-f0-9]{8,}\.(png|jpg|jpeg|svg|webp|woff2?)$/,
];

function isImmutableAsset(url) {
  const path = new URL(url).pathname;
  return IMMUTABLE_PATTERNS.some((re) => re.test(path));
}

function isNavigation(request) {
  return request.mode === "navigate";
}

// ── Install — pre-cache the app shell ────────────────────────────────────────
self.addEventListener("install", (event) => {
  // Skip waiting immediately — take control as fast as possible
  self.skipWaiting();

  event.waitUntil(
    caches.open(PAGE_CACHE).then((cache) =>
      // Pre-cache the HTML shell (scope root = index.html)
      cache.add(self.registration.scope).catch(() => {
        // Non-fatal — shell will be cached on first navigation
      }),
    ),
  );
});

// ── Activate — clean up old caches ───────────────────────────────────────────
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !ALL_CACHES.includes(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()), // take control of uncontrolled pages
  );
});

// ── Fetch — route every request through the right strategy ───────────────────
self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Ignore non-GET requests and chrome-extension URLs
  if (request.method !== "GET") return;
  if (!request.url.startsWith("http")) return;

  // ── Strategy 1: Cache-First for immutable static assets ─────────────────
  if (isImmutableAsset(request.url)) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  // ── Strategy 2: Network-First with cache fallback for navigation ─────────
  if (isNavigation(request)) {
    event.respondWith(networkFirstWithFallback(request, PAGE_CACHE));
    return;
  }

  // ── Strategy 3: Network-only for everything else ─────────────────────────
  // (API calls, YouTube iframes — handled by HTTP cache + TanStack Query)
});

// ── Cache-First ───────────────────────────────────────────────────────────────
async function cacheFirst(request, cacheName) {
  const cache    = await caches.open(cacheName);
  const cached   = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      // Clone before consuming: one for the cache, one for the caller
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    // Network failed and no cache → browser default error page
    return new Response("Network error", { status: 503 });
  }
}

// ── Network-First with cache fallback ─────────────────────────────────────────
async function networkFirstWithFallback(request, cacheName) {
  const cache = await caches.open(cacheName);

  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(8_000) });
    if (response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    // Final fallback: try the scope root (index.html) for SPA routing
    const shell = await cache.match(self.registration.scope);
    return shell ?? new Response("Offline", { status: 503 });
  }
}

// ── Message: SKIP_WAITING — called by sw-registration.ts ─────────────────────
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
