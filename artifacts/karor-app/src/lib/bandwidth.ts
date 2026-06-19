/**
 * Bandwidth detection + Adaptive Bitrate (ABR) quality mapping.
 *
 * Quality preference is persisted in localStorage (key: karor_quality_pref)
 * so every new channel opens at the user's last chosen — or best available — quality.
 *
 * Priority order for detection:
 *  1. navigator.connection (Network Information API — Chrome/Android)
 *  2. Timed fetch of a small probe asset (universal fallback)
 *  3. Screen resolution hint (large screen → prefer higher quality)
 *
 * HD ladder is deliberately aggressive: we prefer the highest quality the
 * network can sustain rather than the most conservative safe default.
 */

export type StreamQuality =
  | "highres"   // 8K
  | "hd2160"    // 4K
  | "hd1440"    // 2K
  | "hd1080"    // 1080p
  | "hd720"     // 720p
  | "large"     // 480p
  | "medium"    // 360p
  | "auto";

export interface QualityOption {
  value: StreamQuality;
  label: string;
  description: string;
}

export const QUALITY_OPTIONS: QualityOption[] = [
  { value: "auto",    label: "Auto HD",  description: "Always-HD adaptive (recommended)" },
  { value: "highres", label: "8K",    description: "7680×4320 · Ultra HD" },
  { value: "hd2160",  label: "4K",    description: "3840×2160 · 4K UHD" },
  { value: "hd1440",  label: "2K",    description: "2560×1440 · QHD" },
  { value: "hd1080",  label: "1080p", description: "1920×1080 · Full HD" },
  { value: "hd720",   label: "720p",  description: "1280×720 · HD" },
  { value: "large",   label: "480p",  description: "854×480 · SD" },
  { value: "medium",  label: "360p",  description: "640×360 · Low" },
];

// ── Persistence ───────────────────────────────────────────────────────────────

const QUALITY_PREF_KEY = "karor_quality_pref";

/** The minimum acceptable quality in "auto HD" mode (always Full HD or better). */
export const AUTO_HD_FLOOR: StreamQuality = "hd1080";

/** Persist the chosen quality across sessions. */
export function saveQualityPref(q: StreamQuality): void {
  try { localStorage.setItem(QUALITY_PREF_KEY, q); } catch { /* ok */ }
}

/**
 * Load the persisted quality preference.
 * Defaults to "auto" (which maps to hd1080+ floor in the player).
 */
export function loadQualityPref(): StreamQuality {
  try {
    const saved = localStorage.getItem(QUALITY_PREF_KEY);
    if (saved && QUALITY_OPTIONS.some((o) => o.value === saved)) return saved as StreamQuality;
  } catch { /* ok */ }
  return "auto";
}

// ── Quality ladders ───────────────────────────────────────────────────────────

type EffectiveType = "slow-2g" | "2g" | "3g" | "4g";

function qualityFromEffectiveType(et: EffectiveType, screenW: number): StreamQuality {
  if (et === "slow-2g" || et === "2g") return "medium";
  if (et === "3g") return "hd720";   // upgraded: 3G → 720p (was 480p)
  // 4g — always Full HD or better
  if (screenW >= 3840) return "hd2160";
  return "hd1080";
}

/**
 * Maximum-clarity ladder — delivers the highest quality the network can sustain.
 * Screen size is intentionally NOT used as a cap: a 1080p screen benefits from
 * supersampled 4K, and the user explicitly wants maximum possible clarity.
 *
 * Speed thresholds:
 *  < 0.5 Mbps  → 360p  (very constrained)
 *  < 1.5 Mbps  → 480p  (barely playable)
 *  < 2.5 Mbps  → 720p  (mobile minimum)
 *  < 8 Mbps    → 1080p (stable HD)
 *  < 25 Mbps   → 1080p (solid connection)
 *  < 50 Mbps   → 2K    (fast — deliver 1440p if stream offers it)
 *  < 80 Mbps   → 4K    (very fast)
 *  >= 80 Mbps  → 8K    (ultra-fast — e.g. fiber or 5G)
 */
function qualityFromDownlinkMbps(mbps: number, _screenW: number): StreamQuality {
  if (mbps < 0.5)  return "medium";
  if (mbps < 1.5)  return "large";
  if (mbps < 2.5)  return "hd720";
  if (mbps < 25)   return "hd1080";
  if (mbps < 50)   return "hd1440";
  if (mbps < 80)   return "hd2160";
  return "highres";
}

/** Measures download speed via a small timed fetch (fallback). */
async function measureDownlinkMbps(): Promise<number> {
  const PROBE_URL = "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Camponotus_flavomarginatus_ant.jpg/320px-Camponotus_flavomarginatus_ant.jpg";
  const PROBE_BYTES = 12_000; // ~12 KB
  try {
    const t0 = performance.now();
    const res = await fetch(PROBE_URL + "?_=" + Date.now(), { cache: "no-store" });
    await res.arrayBuffer();
    const ms = performance.now() - t0;
    return (PROBE_BYTES * 8) / (ms / 1000) / 1_000_000;
  } catch {
    return 5; // assume reasonable speed on error → defaults to hd1080
  }
}

/**
 * Synchronous quality read directly from navigator.connection.
 * Returns null if the API is unavailable (iOS Safari, Firefox).
 * Used by the real-time connection-change listener — no async fetch needed.
 */
export function detectQualitySync(): StreamQuality | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const conn = (navigator as any).connection ?? (navigator as any).mozConnection ?? (navigator as any).webkitConnection;
  if (!conn) return null;
  const screenW = window.screen.width * (window.devicePixelRatio || 1);
  const downlink = conn.downlink as number | undefined;
  if (downlink && downlink > 0) return qualityFromDownlinkMbps(downlink, screenW);
  const et = conn.effectiveType as EffectiveType | undefined;
  if (et) return qualityFromEffectiveType(et, screenW);
  return null;
}

/**
 * Fast async quality probe — tries navigator.connection first (instant),
 * falls back to a timed fetch only if the API is absent.
 * Designed for periodic re-checks while a video is playing.
 */
export async function detectBandwidthFast(): Promise<BandwidthResult> {
  const screenW = window.screen.width * (window.devicePixelRatio || 1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const conn = (navigator as any).connection ?? (navigator as any).mozConnection ?? (navigator as any).webkitConnection;
  if (conn) {
    const et = conn.effectiveType as EffectiveType | undefined;
    const downlink = conn.downlink as number | undefined;
    if (downlink && downlink > 0) {
      const q = qualityFromDownlinkMbps(downlink, screenW);
      return { mbps: downlink, effectiveType: et ?? null, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? "1080p" };
    }
    if (et) {
      const q = qualityFromEffectiveType(et, screenW);
      return { mbps: null, effectiveType: et, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? "1080p" };
    }
  }
  // Fallback: timed fetch
  const mbps = await measureDownlinkMbps();
  const q = qualityFromDownlinkMbps(mbps, screenW);
  return { mbps, effectiveType: null, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? "1080p" };
}

export interface BandwidthResult {
  mbps: number | null;
  effectiveType: EffectiveType | null;
  recommendedQuality: StreamQuality;
  /** Human-readable label for the auto quality, e.g. "1080p" */
  autoLabel: string;
}

export async function detectBandwidth(): Promise<BandwidthResult> {
  const screenW = window.screen.width * (window.devicePixelRatio || 1);

  // 1 — Network Information API
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const conn = (navigator as any).connection ?? (navigator as any).mozConnection ?? (navigator as any).webkitConnection;
  if (conn) {
    const et = conn.effectiveType as EffectiveType | undefined;
    const downlink = conn.downlink as number | undefined; // Mbps
    if (downlink && downlink > 0) {
      const q = qualityFromDownlinkMbps(downlink, screenW);
      return { mbps: downlink, effectiveType: et ?? null, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? "1080p" };
    }
    if (et) {
      const q = qualityFromEffectiveType(et, screenW);
      return { mbps: null, effectiveType: et, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? "1080p" };
    }
  }

  // 2 — Timed fetch probe
  const mbps = await measureDownlinkMbps();
  const q = qualityFromDownlinkMbps(mbps, screenW);
  return { mbps, effectiveType: null, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? "1080p" };
}

/** Returns a CSS class set for the player container tuned to the current screen. */
export function getPlayerContainerClass(): string {
  const w = window.screen.width;
  if (w >= 3840) return "tv-4k";      // 4K+ display
  if (w >= 1920) return "tv-fhd";     // 1080p large screen / Smart TV
  if (w >= 1280) return "desktop-hd"; // standard desktop
  return "mobile";                     // tablet / phone
}

// ── Quality helpers ───────────────────────────────────────────────────────────

/** Ordered from best to worst for "highest available" lookup. */
export const QUALITY_RANK: string[] = [
  "highres", "hd2160", "hd1440", "hd1080", "hd720", "large", "medium", "small", "tiny",
];

/**
 * Pick the best quality from a list of available levels.
 * Always tries to reach at least hd1080.
 */
export function pickBestQuality(available: string[]): string {
  for (const q of QUALITY_RANK) {
    if (available.includes(q)) return q;
  }
  return "hd1080";
}

/** Quality levels considered "HD or better" — used for degradation detection. */
export const HD_FLOOR_LEVELS = new Set(["highres", "hd2160", "hd1440", "hd1080"]);
