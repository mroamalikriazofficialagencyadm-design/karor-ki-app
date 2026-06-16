/**
 * Service Worker Registration
 *
 * Registers sw.js from the app's base path so it controls all
 * static assets (JS chunks, CSS, images) within the scope.
 *
 * SW update flow:
 *   1. On every app load, check for an updated SW version.
 *   2. If a new SW is waiting, prompt the user to refresh (non-intrusive).
 *   3. The new SW takes over on next reload — zero forced refreshes.
 *
 * Note: The SW cannot cache /api/* because those requests are out of
 * the SW scope (/karor-app/ scope vs /api/ path). API responses are
 * cached by:
 *   - Browser HTTP cache (via Cache-Control headers from our middleware)
 *   - TanStack Query in-memory cache (gcTime: 10 min)
 */

export async function registerServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) {
    logger("SW not supported in this browser");
    return;
  }

  // Only register in production — Vite HMR conflicts with SW in dev
  if (import.meta.env.DEV) {
    logger("SW skipped in dev mode (Vite HMR active)");
    return;
  }

  try {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    const registration = await navigator.serviceWorker.register(swUrl, {
      // Scope to the app's base path — controls all chunks within /karor-app/
      scope: import.meta.env.BASE_URL,
      // updateViaCache: 'none' — always check server for SW updates
      updateViaCache: "none",
    });

    logger(`SW registered — scope: ${registration.scope}`);

    // Listen for updates (new SW version deployed)
    registration.addEventListener("updatefound", () => {
      const newWorker = registration.installing;
      if (!newWorker) return;

      newWorker.addEventListener("statechange", () => {
        if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
          // New SW is ready — fire a custom event for the UI to show a "reload" toast
          window.dispatchEvent(new CustomEvent("sw-update-ready"));
          logger("SW update ready — new version available");
        }
      });
    });

    // If the SW was already installed, check for updates every 60 minutes
    if (registration.active) {
      setInterval(() => {
        registration.update().catch(() => {
          // Ignore update check failures (network issues)
        });
      }, 60 * 60_000);
    }
  } catch (err) {
    // SW registration failure is non-fatal — app still works without it
    logger(`SW registration failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Tell the waiting SW to skip waiting and take control immediately.
 * Call this when the user clicks "Reload" on an update toast.
 */
export function activatePendingSW(): void {
  navigator.serviceWorker.getRegistration().then((reg) => {
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: "SKIP_WAITING" });
      window.location.reload();
    }
  });
}

function logger(msg: string): void {
  if (import.meta.env.DEV) console.info("[SW]", msg);
}
