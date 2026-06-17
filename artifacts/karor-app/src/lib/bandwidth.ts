/**
 * Bandwidth detection + Adaptive Bitrate (ABR) quality mapping.
 *
 * Priority order:
 *  1. navigator.connection (Network Information API — Chrome/Android)
 *  2. Timed fetch of a small probe asset (universal fallback)
 *  3. Screen resolution hint (large screen → prefer higher quality)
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
  { value: "auto",    label: "Auto",  description: "Adaptive (recommended)" },
  { value: "highres", label: "8K",    description: "7680×4320 · Ultra HD" },
  { value: "hd2160",  label: "4K",    description: "3840×2160 · 4K UHD" },
  { value: "hd1440",  label: "2K",    description: "2560×1440 · QHD" },
  { value: "hd1080",  label: "1080p", description: "1920×1080 · Full HD" },
  { value: "hd720",   label: "720p",  description: "1280×720 · HD" },
  { value: "large",   label: "480p",  description: "854×480 · SD" },
  { value: "medium",  label: "360p",  description: "640×360 · Low" },
];

type EffectiveType = "slow-2g" | "2g" | "3g" | "4g";

function qualityFromEffectiveType(et: EffectiveType, screenW: number): StreamQuality {
  if (et === "slow-2g" || et === "2g") return "medium";
  if (et === "3g") return screenW >= 1920 ? "hd720" : "large";
  // 4g
  if (screenW >= 3840) return "hd2160";
  if (screenW >= 1920) return "hd1080";
  return "hd720";
}

function qualityFromDownlinkMbps(mbps: number, screenW: number): StreamQuality {
  // HD-first: anything >= 2.5 Mbps gets at least 720p; >= 5 Mbps gets 1080p
  if (mbps < 0.5)  return "medium";
  if (mbps < 1.5)  return "large";
  if (mbps < 2.5)  return "hd720";
  if (mbps < 5)    return "hd720";
  if (mbps < 15)   return "hd1080";        // 1080p default for decent connections
  if (mbps < 40)   return screenW >= 3840 ? "hd2160" : "hd1080";
  if (mbps < 80)   return screenW >= 3840 ? "hd2160" : "hd1440";
  return screenW >= 7680 ? "highres" : "hd2160";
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
    return 5; // assume reasonable speed on error
  }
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
      return { mbps: downlink, effectiveType: et ?? null, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find(o => o.value === q)?.label ?? "720p" };
    }
    if (et) {
      const q = qualityFromEffectiveType(et, screenW);
      return { mbps: null, effectiveType: et, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find(o => o.value === q)?.label ?? "720p" };
    }
  }

  // 2 — Timed fetch probe
  const mbps = await measureDownlinkMbps();
  const q = qualityFromDownlinkMbps(mbps, screenW);
  return { mbps, effectiveType: null, recommendedQuality: q, autoLabel: QUALITY_OPTIONS.find(o => o.value === q)?.label ?? "720p" };
}

/** Returns a CSS class set for the player container tuned to the current screen. */
export function getPlayerContainerClass(): string {
  const w = window.screen.width;
  if (w >= 3840) return "tv-4k";      // 4K+ display
  if (w >= 1920) return "tv-fhd";     // 1080p large screen / Smart TV
  if (w >= 1280) return "desktop-hd"; // standard desktop
  return "mobile";                     // tablet / phone
}
