/**
 * YouTubePlayer — enhanced YouTube iFrame player with:
 *  - YouTube IFrame Player API integration for quality control
 *  - Adaptive Bitrate (ABR): auto-detects bandwidth on mount
 *  - Manual quality selector (settings gear)
 *  - Smart TV / 4K / mobile responsive scaling
 *  - Transparent click-guard overlay (policy: no click-through to YouTube UI)
 */
import { useEffect, useRef, useState, useCallback, useId } from "react";
import { QualitySelector } from "./QualitySelector";
import { detectBandwidth, type StreamQuality, type BandwidthResult } from "@/lib/bandwidth";
import { cn } from "@/lib/utils";

// ── YouTube IFrame API loader (singleton) ─────────────────────────────────
let ytApiReady = false;
let ytApiLoading = false;
const ytReadyCallbacks: Array<() => void> = [];

function loadYouTubeApi(onReady: () => void) {
  if (ytApiReady) { onReady(); return; }
  ytReadyCallbacks.push(onReady);
  if (ytApiLoading) return;
  ytApiLoading = true;

  const prev = (window as any).onYouTubeIframeAPIReady;
  (window as any).onYouTubeIframeAPIReady = () => {
    ytApiReady = true;
    ytApiLoading = false;
    ytReadyCallbacks.forEach((cb) => cb());
    ytReadyCallbacks.length = 0;
    if (prev) prev();
  };

  const script = document.createElement("script");
  script.src = "https://www.youtube.com/iframe_api";
  script.async = true;
  document.head.appendChild(script);
}

// ── Types ─────────────────────────────────────────────────────────────────
interface YTPlayer {
  setPlaybackQuality(quality: string): void;
  getPlaybackQuality(): string;
  getAvailableQualityLevels(): string[];
  destroy(): void;
}

declare global {
  interface Window {
    YT: {
      Player: new (el: HTMLElement | string, opts: object) => YTPlayer;
      PlayerState: Record<string, number>;
    };
  }
}

interface YouTubePlayerProps {
  videoId: string;
  /** Whether the pre-roll ad has finished (delay iFrame load until ad is done) */
  adDone?: boolean;
  className?: string;
}

export function YouTubePlayer({ videoId, adDone = true, className }: YouTubePlayerProps) {
  const uid = useId().replace(/:/g, "");
  const containerId = `yt-player-${uid}`;
  const playerRef = useRef<YTPlayer | null>(null);
  const [quality, setQuality] = useState<StreamQuality>("auto");
  const [bandwidth, setBandwidth] = useState<BandwidthResult | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [apiReady, setApiReady] = useState(false);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);

  // ── Load YouTube IFrame API ─────────────────────────────────────────────
  useEffect(() => {
    loadYouTubeApi(() => setApiReady(true));
  }, []);

  // ── Detect bandwidth on mount ───────────────────────────────────────────
  useEffect(() => {
    if (!adDone) return;
    setIsDetecting(true);
    detectBandwidth().then((result) => {
      setBandwidth(result);
      setQuality("auto"); // let YouTube decide; we store the hint
      setIsDetecting(false);
    });
  }, [adDone, videoId]);

  // ── Create / recreate YT.Player when API is ready and adDone ───────────
  useEffect(() => {
    if (!apiReady || !adDone) return;

    let player: YTPlayer | null = null;

    const initPlayer = () => {
      player = new window.YT.Player(containerId, {
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          showinfo: 0,
          iv_load_policy: 3,
          fs: 1,
          playsinline: 1,
        },
        events: {
          onReady: (e: { target: YTPlayer }) => {
            playerRef.current = e.target;
            const levels = e.target.getAvailableQualityLevels();
            setAvailableQualities(levels);
          },
          onPlaybackQualityChange: (e: { data: string }) => {
            // Reflect actual quality YouTube chose
            if (quality === "auto") {
              setBandwidth((prev) => prev ? { ...prev, autoLabel: labelForYtQuality(e.data) } : prev);
            }
          },
        },
      });
      playerRef.current = player;
    };

    // Small delay so the DOM element is mounted
    const t = setTimeout(initPlayer, 100);

    return () => {
      clearTimeout(t);
      try { player?.destroy(); } catch (_) { /* ignore */ }
      playerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady, adDone, videoId]);

  // ── Apply quality when user picks one ──────────────────────────────────
  const handleQualityChange = useCallback((q: StreamQuality) => {
    setQuality(q);
    if (!playerRef.current) return;
    if (q === "auto") {
      // Reset to auto — YouTube will choose
      playerRef.current.setPlaybackQuality("default");
    } else {
      playerRef.current.setPlaybackQuality(q);
    }
  }, []);

  // ── Screen class for responsive scaling ────────────────────────────────
  const screenW = typeof window !== "undefined" ? window.screen.width : 1280;
  const isTV = screenW >= 1920;

  return (
    <div
      className={cn(
        "relative w-full bg-black",
        isTV && "shadow-[0_0_80px_rgba(0,0,0,0.9)]",
        className
      )}
      data-testid="youtube-player-wrapper"
    >
      {/* 16:9 aspect ratio container */}
      <div style={{ position: "relative", paddingBottom: "56.25%", height: 0 }}>
        {adDone ? (
          /* YT.Player mounts here — we provide a div, not an iframe, so the API controls it */
          <div
            id={containerId}
            style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}
            data-testid="yt-player-mount"
          />
        ) : (
          /* Placeholder while ad is running */
          <div
            style={{ position: "absolute", inset: 0 }}
            className="bg-zinc-950 flex items-center justify-center"
          >
            <div className="w-12 h-12 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
          </div>
        )}

        {/* Click-guard: transparent div over the player prevents all click-throughs */}
        <div
          style={{ position: "absolute", inset: 0, zIndex: 10, background: "transparent" }}
          data-testid="overlay-clickguard"
        />

        {/* Quality selector — rendered OUTSIDE the iframe, bottom-right of the player area */}
        {adDone && (
          <div
            style={{ position: "absolute", bottom: 12, right: 12, zIndex: 20 }}
            data-testid="quality-selector-anchor"
          >
            <QualitySelector
              currentQuality={quality}
              autoLabel={bandwidth?.autoLabel ?? "HD"}
              onQualityChange={handleQualityChange}
              isDetecting={isDetecting}
            />
          </div>
        )}

        {/* Device + bandwidth info badge (bottom-left, dev/info) */}
        {adDone && bandwidth && (
          <div
            style={{ position: "absolute", bottom: 12, left: 12, zIndex: 20 }}
            className="px-2 py-1 rounded bg-black/60 border border-white/10 text-[10px] font-mono text-white/30 pointer-events-none"
            data-testid="bandwidth-badge"
          >
            {bandwidth.mbps != null ? `${bandwidth.mbps.toFixed(1)} Mbps` : bandwidth.effectiveType ?? "—"}
            {isTV ? " · TV" : screenW >= 1280 ? " · Desktop" : " · Mobile"}
          </div>
        )}
      </div>
    </div>
  );
}

function labelForYtQuality(q: string): string {
  const map: Record<string, string> = {
    highres: "8K", hd2160: "4K", hd1440: "2K",
    hd1080: "1080p", hd720: "720p", large: "480p",
    medium: "360p", small: "240p", tiny: "144p",
  };
  return map[q] ?? q;
}
