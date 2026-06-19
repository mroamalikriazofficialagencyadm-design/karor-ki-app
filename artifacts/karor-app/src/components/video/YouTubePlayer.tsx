/**
 * YouTubePlayer — 100% in-app retention player with permanent HD Quality Engine.
 *
 * Quality Enforcement System (runs entirely in the background):
 *  1. Loads user's saved quality preference from localStorage on mount.
 *  2. On player ready: sets quality + calls setPlaybackQualityRange to anchor ABR.
 *  3. onPlaybackQualityChange: if quality drops below HD floor, re-asserts within 800 ms.
 *  4. Periodic monitor (every 30 s): polls getPlaybackQuality() and re-asserts if degraded.
 *  5. On every PLAYING state: verifies quality and re-asserts if needed.
 *  6. User quality selections are saved to localStorage for the next channel open.
 *
 * z-layer architecture:
 *  z-0  → YouTube iFrame (YT.Player API, controls=0)
 *  z-10 → Click-guard (transparent div — blocks "Watch on YouTube" end-card clicks)
 *  z-20 → PlayerOverlay (custom controls: Play/Pause, seek, quality, share, etc.)
 *
 * YouTube embed params:
 *  controls=0          hide native YouTube controls
 *  rel=0               no related videos from other channels
 *  modestbranding=1    minimal YouTube wordmark
 *  showinfo=0          no video title bar
 *  iv_load_policy=3    hide annotations
 *  disablekb=1         disable YouTube keyboard shortcuts
 *  fs=0                disable YouTube's own fullscreen button
 *  playsinline=1       inline play on iOS (no system player)
 *  origin=<host>       locked to our domain
 *  vq=hd1080           hint to YouTube to prefer 1080p from the first request
 */
import {
  useEffect, useRef, useState, useCallback, useId,
} from "react";
import { PlayerOverlay, type YTPlayerFull } from "./PlayerOverlay";
import {
  detectBandwidth, type StreamQuality, type BandwidthResult,
  saveQualityPref, loadQualityPref, pickBestQuality, HD_FLOOR_LEVELS, AUTO_HD_FLOOR,
} from "@/lib/bandwidth";
import { cn } from "@/lib/utils";

// ── YouTube IFrame API singleton loader ───────────────────────────────────────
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
  const s = document.createElement("script");
  s.src = "https://www.youtube.com/iframe_api";
  s.async = true;
  document.head.appendChild(s);
}

declare global {
  interface Window {
    YT: {
      Player: new (el: HTMLElement | string, opts: object) => YTPlayerFull;
      PlayerState: Record<string, number>;
    };
  }
}

// ── Quality enforcement helpers ───────────────────────────────────────────────

/**
 * Apply quality to the YT player.
 * Calls both setPlaybackQuality (legacy) and setPlaybackQualityRange (ABR anchor).
 * setPlaybackQualityRange(min, max) keeps YouTube's ABR within the specified window —
 * the player won't drop below `min` even on network fluctuations.
 */
function enforceQuality(player: YTPlayerFull, target: string): void {
  try { player.setPlaybackQuality(target); } catch { /* ok */ }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const p = player as any;
    if (typeof p.setPlaybackQualityRange === "function") {
      p.setPlaybackQualityRange(target, "highres");
    }
  } catch { /* ok */ }
}

function ytQualityLabel(q: string): string {
  const m: Record<string, string> = {
    highres: "8K", hd2160: "4K", hd1440: "2K",
    hd1080: "1080p", hd720: "720p", large: "480p",
    medium: "360p", small: "240p", tiny: "144p",
  };
  return m[q] ?? q;
}

// ── Component ─────────────────────────────────────────────────────────────────

interface YouTubePlayerProps {
  videoId: string;
  adDone?: boolean;
  className?: string;
  onEnded?: () => void;
  videoTitle?: string;
  thumbnailUrl?: string;
}

const QUALITY_MONITOR_MS = 30_000; // re-check every 30 s while playing

export function YouTubePlayer({ videoId, adDone = true, className, onEnded, videoTitle, thumbnailUrl }: YouTubePlayerProps) {
  const uid         = useId().replace(/:/g, "");
  const containerId = `yt-player-${uid}`;
  const playerRef   = useRef<YTPlayerFull | null>(null);
  const wrapperRef  = useRef<HTMLDivElement>(null);

  // ── Quality state — initialised from localStorage ─────────────────────────
  const [quality,            setQuality]            = useState<StreamQuality>(() => loadQualityPref());
  const [bandwidth,          setBandwidth]          = useState<BandwidthResult | null>(null);
  const [isDetecting,        setIsDetecting]        = useState(false);
  const [apiReady,           setApiReady]           = useState(false);
  const [playerReady,        setPlayerReady]        = useState(false);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [hasStartedPlaying,  setHasStartedPlaying]  = useState(false);

  // Refs used inside event callbacks (avoid stale closure over state)
  const targetQualityRef  = useRef<string>(AUTO_HD_FLOOR);
  const monitorIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reAssertTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Load YouTube IFrame API ───────────────────────────────────────────────
  useEffect(() => { loadYouTubeApi(() => setApiReady(true)); }, []);

  // ── Detect bandwidth ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!adDone) return;
    setIsDetecting(true);
    detectBandwidth().then((r) => {
      setBandwidth(r);
      // In "auto" mode: use the bandwidth recommendation (always hd1080+).
      // In manual mode: keep the user's explicit choice.
      if (quality === "auto") {
        const autoTarget = r.recommendedQuality === "auto" ? AUTO_HD_FLOOR : r.recommendedQuality;
        targetQualityRef.current = autoTarget;
      }
      setIsDetecting(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adDone, videoId]);

  // Reset "has started" whenever the video changes
  useEffect(() => { setHasStartedPlaying(false); }, [videoId]);

  // ── Quality monitor: poll + re-assert every QUALITY_MONITOR_MS ───────────
  function startMonitor(player: YTPlayerFull) {
    stopMonitor();
    monitorIntervalRef.current = setInterval(() => {
      try {
        const current = player.getPlaybackQuality();
        if (!HD_FLOOR_LEVELS.has(current)) {
          enforceQuality(player, targetQualityRef.current);
        }
      } catch { /* ok */ }
    }, QUALITY_MONITOR_MS);
  }

  function stopMonitor() {
    if (monitorIntervalRef.current) {
      clearInterval(monitorIntervalRef.current);
      monitorIntervalRef.current = null;
    }
    if (reAssertTimerRef.current) {
      clearTimeout(reAssertTimerRef.current);
      reAssertTimerRef.current = null;
    }
  }

  // ── Create / destroy YT.Player ────────────────────────────────────────────
  useEffect(() => {
    if (!apiReady || !adDone) return;

    setPlayerReady(false);
    setHasStartedPlaying(false);
    stopMonitor();
    let player: YTPlayerFull | null = null;

    const init = () => {
      player = new window.YT.Player(containerId, {
        videoId,
        playerVars: {
          autoplay:       1,
          controls:       0,
          rel:            0,
          modestbranding: 1,
          showinfo:       0,
          iv_load_policy: 3,
          disablekb:      1,
          fs:             0,
          playsinline:    1,
          origin:         window.location.origin,
          // Request highest quality from the very first segment request
          vq:             "hd1080",
        },
        events: {
          onReady: (e: { target: YTPlayerFull }) => {
            playerRef.current = e.target;
            setPlayerReady(true);

            // Get available quality levels — pick the highest
            try {
              const avail = e.target.getAvailableQualityLevels() ?? [];
              if (avail.length) {
                setAvailableQualities(avail);
                // In auto mode, pick the best the stream offers (≥ hd1080)
                if (quality === "auto") {
                  targetQualityRef.current = pickBestQuality(avail);
                }
              }
            } catch { /* ok */ }

            // Apply quality immediately on ready
            enforceQuality(e.target, targetQualityRef.current);

            // Start the 30-second background monitor
            startMonitor(e.target);
          },

          onStateChange: (e: { data: number }) => {
            const YT_PLAYING = 1;
            const YT_BUFFERING = 3;
            if (e.data === YT_PLAYING) {
              setHasStartedPlaying(true);
              // Re-verify quality every time playback resumes
              const p = playerRef.current;
              if (p) {
                try {
                  const current = p.getPlaybackQuality();
                  if (!HD_FLOOR_LEVELS.has(current)) {
                    enforceQuality(p, targetQualityRef.current);
                  }
                } catch { /* ok */ }
              }
            }
            if (e.data === YT_BUFFERING) {
              // Buffering restart is a good moment to assert quality
              const p = playerRef.current;
              if (p) enforceQuality(p, targetQualityRef.current);
            }
          },

          onPlaybackQualityChange: (e: { data: string }) => {
            // Update the "Auto HD · 1080p" label in the overlay
            setBandwidth((prev) =>
              prev ? { ...prev, autoLabel: ytQualityLabel(e.data) } : prev
            );

            // If quality dropped below the HD floor, schedule a re-assertion
            if (!HD_FLOOR_LEVELS.has(e.data)) {
              if (reAssertTimerRef.current) clearTimeout(reAssertTimerRef.current);
              reAssertTimerRef.current = setTimeout(() => {
                const p = playerRef.current;
                if (p) enforceQuality(p, targetQualityRef.current);
              }, 800);
            }
          },

          onError: () => { /* surface nothing — YT's own UI handles unavailable videos */ },
        },
      });
      playerRef.current = player;
    };

    const t = setTimeout(init, 80);
    return () => {
      clearTimeout(t);
      stopMonitor();
      setPlayerReady(false);
      try { player?.destroy(); } catch { /* ok */ }
      playerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady, adDone, videoId]);

  // ── User picks a quality manually ─────────────────────────────────────────
  const handleQualityChange = useCallback((q: StreamQuality) => {
    setQuality(q);
    saveQualityPref(q); // persist for next channel open

    // Resolve the actual YT quality string to enforce
    const resolved = q === "auto" ? (targetQualityRef.current || AUTO_HD_FLOOR) : q;
    targetQualityRef.current = resolved;

    const p = playerRef.current;
    if (!p) return;
    enforceQuality(p, resolved);
    // Restart monitor with the new target
    startMonitor(p);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Responsive device class ───────────────────────────────────────────────
  const screenW = typeof window !== "undefined" ? window.screen.width : 1280;
  const isTV = screenW >= 1920;

  // Build the "Auto HD · 1080p" label shown in the overlay quality button
  const autoLabel = bandwidth?.autoLabel ?? "1080p";
  const bwLabel = bandwidth?.mbps != null
    ? `${bandwidth.mbps.toFixed(1)} Mbps · ${isTV ? "TV" : screenW >= 1280 ? "Desktop" : "Mobile"}`
    : undefined;

  return (
    <div
      ref={wrapperRef}
      className={cn("relative w-full bg-black select-none", isTV && "shadow-[0_0_80px_rgba(0,0,0,0.9)]", className)}
      data-testid="youtube-player-wrapper"
    >
      {/* 16:9 aspect ratio box */}
      <div style={{ position: "relative", paddingBottom: "56.25%", height: 0 }}>

        {adDone ? (
          <div
            id={containerId}
            style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}
            data-testid="yt-player-mount"
          />
        ) : (
          <div
            style={{ position: "absolute", inset: 0 }}
            className="bg-zinc-950 flex items-center justify-center"
          >
            <div className="w-12 h-12 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
          </div>
        )}

        {/* ─── z-10: Click-guard ────────────────────────────────────────────
            Starts transparent so the first mobile tap reaches the iframe
            (required for autoplay policy). Re-enabled once PLAYING fires. */}
        <div
          style={{
            position: "absolute", inset: 0, zIndex: 10, background: "transparent",
            cursor: "default",
            pointerEvents: hasStartedPlaying ? "auto" : "none",
          }}
          data-testid="overlay-clickguard"
        />

        {/* ─── z-20: Custom overlay controls ───────────────────────────── */}
        {adDone && (
          <PlayerOverlay
            playerRef={playerRef}
            isPlayerReady={playerReady}
            quality={quality}
            autoLabel={autoLabel}
            isDetecting={isDetecting}
            onQualityChange={handleQualityChange}
            bandwidthLabel={bwLabel}
            onEnded={onEnded}
            hideReplay={!!onEnded}
            availableQualities={availableQualities}
            tapThroughMode={!hasStartedPlaying}
            wrapperRef={wrapperRef}
            videoId={videoId}
            videoTitle={videoTitle}
            thumbnailUrl={thumbnailUrl}
          />
        )}
      </div>
    </div>
  );
}
