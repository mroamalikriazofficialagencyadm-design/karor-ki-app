/**
 * YouTubePlayer — 100% in-app retention player.
 *
 * Key architecture:
 *  z-0  → YouTube iFrame (created by YT.Player API, `controls=0`)
 *  z-10 → Click-guard (transparent, pointer-events:auto) — absorbs ALL clicks,
 *          no click can reach YouTube's "Watch on YouTube" / end-card links
 *  z-20 → PlayerOverlay (custom Play/Pause, Progress, Buffer spinner, Quality selector)
 *          container pointer-events:none, individual controls pointer-events:auto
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
 */
import {
  useEffect, useRef, useState, useCallback, useId,
} from "react";
import { PlayerOverlay, type YTPlayerFull } from "./PlayerOverlay";
import { detectBandwidth, type StreamQuality, type BandwidthResult } from "@/lib/bandwidth";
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

interface YouTubePlayerProps {
  videoId: string;
  adDone?: boolean;
  className?: string;
  /** Called once when the video reaches the ENDED state */
  onEnded?: () => void;
  /** Human-readable title — forwarded to PlayerOverlay for share & favourites */
  videoTitle?: string;
  /** Thumbnail URL — stored in favourites for offline reference */
  thumbnailUrl?: string;
}

export function YouTubePlayer({ videoId, adDone = true, className, onEnded, videoTitle, thumbnailUrl }: YouTubePlayerProps) {
  const uid         = useId().replace(/:/g, "");
  const containerId = `yt-player-${uid}`;
  const playerRef   = useRef<YTPlayerFull | null>(null);
  const wrapperRef  = useRef<HTMLDivElement>(null);

  const [quality,             setQuality]             = useState<StreamQuality>("auto");
  const [bandwidth,           setBandwidth]           = useState<BandwidthResult | null>(null);
  const [isDetecting,         setIsDetecting]         = useState(false);
  const [apiReady,            setApiReady]            = useState(false);
  const [playerReady,         setPlayerReady]         = useState(false);
  const [availableQualities,  setAvailableQualities]  = useState<string[]>([]);
  // Track whether the video has ever played — used to manage click-guard on mobile.
  // Mobile browsers block playVideo() on first play unless the touch hits the iframe
  // directly; we pass through until the first PLAYING state, then re-enable the guard.
  const [hasStartedPlaying,   setHasStartedPlaying]   = useState(false);

  // ── Load YouTube IFrame API ───────────────────────────────────────────────
  useEffect(() => { loadYouTubeApi(() => setApiReady(true)); }, []);

  // ── Detect bandwidth ──────────────────────────────────────────────────────
  useEffect(() => {
    if (!adDone) return;
    setIsDetecting(true);
    detectBandwidth().then((r) => {
      setBandwidth(r);
      setQuality("auto");
      setIsDetecting(false);
    });
  }, [adDone, videoId]);

  // Reset "has started" whenever the video changes
  useEffect(() => { setHasStartedPlaying(false); }, [videoId]);

  // ── Create / destroy YT.Player ────────────────────────────────────────────
  useEffect(() => {
    if (!apiReady || !adDone) return;

    setPlayerReady(false);
    setHasStartedPlaying(false);
    let player: YTPlayerFull | null = null;

    const init = () => {
      player = new window.YT.Player(containerId, {
        videoId,
        playerVars: {
          autoplay:       1,
          controls:       0,   // hide ALL native YouTube UI
          rel:            0,   // no recommendations to other channels
          modestbranding: 1,   // no YouTube logo
          showinfo:       0,   // no title bar
          iv_load_policy: 3,   // no annotations
          disablekb:      1,   // our keyboard handling only
          fs:             0,   // no YouTube fullscreen button
          playsinline:    1,   // inline on iOS
          origin:         window.location.origin,
        },
        events: {
          onReady: (e: { target: YTPlayerFull }) => {
            playerRef.current = e.target;
            setPlayerReady(true);
            // Read available quality levels and expose to the quality picker
            try {
              const avail = e.target.getAvailableQualityLevels();
              if (avail?.length) setAvailableQualities(avail);
            } catch { /* ok */ }
            // HD-first: always try 1080p, fall back to ABR recommendation
            const preferred = bandwidth?.recommendedQuality ?? "hd1080";
            try { e.target.setPlaybackQuality(preferred === "auto" ? "hd1080" : preferred); } catch { /* ok */ }
          },
          onStateChange: (e: { data: number }) => {
            // Once the player reaches PLAYING for the first time the click-guard
            // can be re-enabled to block YouTube's own "Watch on YouTube" links.
            if (e.data === 1 /* PLAYING */) setHasStartedPlaying(true);
          },
          onPlaybackQualityChange: (e: { data: string }) => {
            if (quality === "auto") {
              setBandwidth((prev) => prev ? { ...prev, autoLabel: ytQualityLabel(e.data) } : prev);
            }
          },
          onError: () => { /* surface nothing — video unavailable handled by YT's own UI */ },
        },
      });
      playerRef.current = player;
    };

    const t = setTimeout(init, 80);
    return () => {
      clearTimeout(t);
      setPlayerReady(false);
      try { player?.destroy(); } catch { /* ok */ }
      playerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady, adDone, videoId]);

  // ── Apply quality when user picks one ────────────────────────────────────
  const handleQualityChange = useCallback((q: StreamQuality) => {
    setQuality(q);
    const p = playerRef.current;
    if (!p) return;
    try {
      p.setPlaybackQuality(q === "auto" ? "default" : q);
    } catch { /* ok */ }
  }, []);

  // ── Responsive device class ───────────────────────────────────────────────
  const screenW = typeof window !== "undefined" ? window.screen.width : 1280;
  const isTV = screenW >= 1920;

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
          /* YT.Player API mounts an iframe inside this div */
          <div
            id={containerId}
            style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}
            data-testid="yt-player-mount"
          />
        ) : (
          /* Placeholder while pre-roll ad plays */
          <div
            style={{ position: "absolute", inset: 0 }}
            className="bg-zinc-950 flex items-center justify-center"
          >
            <div className="w-12 h-12 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
          </div>
        )}

        {/* ─── z-10: Click-guard ───────────────────────────────────────────
            When hasStartedPlaying=false the guard is transparent to pointer
            events so the first tap reaches the YouTube iframe directly —
            required by mobile browser autoplay policy (browsers block
            playVideo() postMessage calls until the user has touched the iframe).
            Once PLAYING fires, we re-enable the guard to block "Watch on YouTube"
            end-card links and channel-header clicks. */}
        <div
          style={{
            position: "absolute", inset: 0, zIndex: 10, background: "transparent",
            cursor: "default",
            pointerEvents: hasStartedPlaying ? "auto" : "none",
          }}
          data-testid="overlay-clickguard"
        />

        {/* ─── z-20: Custom overlay controls ──────────────────────────── */}
        {adDone && (
          <PlayerOverlay
            playerRef={playerRef}
            isPlayerReady={playerReady}
            quality={quality}
            autoLabel={bandwidth?.autoLabel ?? "1080P"}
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

function ytQualityLabel(q: string): string {
  const m: Record<string, string> = {
    highres: "8K", hd2160: "4K", hd1440: "2K",
    hd1080: "1080p", hd720: "720p", large: "480p",
    medium: "360p", small: "240p", tiny: "144p",
  };
  return m[q] ?? q;
}
