/**
 * App Watchdog — Singleton background health monitor.
 *
 * Starts automatically when this module is first imported.
 * Zero React dependencies — safe to import at the top of App.tsx.
 *
 * Responsibilities
 * ─────────────────
 * 1. Body overflow guard (every 5 s)
 *    If document.body.style.overflow is "hidden" but no element with
 *    `data-watchdog-game` is in the DOM, the scroll lock is orphaned (game
 *    crashed before its cleanup ran). Silently restores scroll.
 *
 * 2. Network quality monitor
 *    Reads navigator.connection + online/offline events; notifies subscribers
 *    when effective quality changes. Components can subscribe to adapt UX.
 *
 * 3. Tab visibility — pauses periodic probes when the tab is hidden,
 *    so battery / quota is not wasted while the user is elsewhere.
 *
 * Exports
 * ───────
 * getNetworkQuality()          — read current quality synchronously
 * subscribeNetworkQuality(fn)  — subscribe; returns unsubscribe function
 */

export type NetworkQuality = "excellent" | "good" | "poor" | "offline" | "unknown";

type QualityListener = (q: NetworkQuality) => void;

const _listeners = new Set<QualityListener>();
let   _quality: NetworkQuality = "unknown";
let   _paused  = false;

function readQuality(): NetworkQuality {
  if (typeof navigator === "undefined") return "unknown";
  if (!navigator.onLine) return "offline";

  const conn = (navigator as Navigator & {
    connection?: { effectiveType?: string; downlink?: number; rtt?: number };
  }).connection;
  if (!conn) return "unknown";

  const { effectiveType, rtt } = conn;
  if (effectiveType === "4g" && (rtt ?? 999) < 100) return "excellent";
  if (effectiveType === "4g" || effectiveType === "3g") return "good";
  if (effectiveType === "2g" || effectiveType === "slow-2g") return "poor";
  return "unknown";
}

function updateQuality(): void {
  const q = readQuality();
  if (q !== _quality) {
    _quality = q;
    _listeners.forEach((fn) => fn(q));
  }
}

function checkOverflow(): void {
  if (document.body.style.overflow !== "hidden") return;
  const hasActiveGame = !!document.querySelector("[data-watchdog-game]");
  if (!hasActiveGame) {
    document.body.style.overflow = "";
  }
}

export function getNetworkQuality(): NetworkQuality {
  return _quality;
}

export function subscribeNetworkQuality(fn: QualityListener): () => void {
  _listeners.add(fn);
  return () => _listeners.delete(fn);
}

if (typeof window !== "undefined") {
  _quality = readQuality();

  window.addEventListener("online",  updateQuality, { passive: true });
  window.addEventListener("offline", updateQuality, { passive: true });

  const conn = (navigator as Navigator & { connection?: EventTarget }).connection;
  conn?.addEventListener("change", updateQuality);

  document.addEventListener("visibilitychange", () => {
    _paused = document.visibilityState === "hidden";
  });

  setInterval(() => {
    if (_paused) return;
    updateQuality();
    checkOverflow();
  }, 5_000);
}
