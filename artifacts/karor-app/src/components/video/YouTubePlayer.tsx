/**
 * YouTubePlayer — 100% in-app retention player with Speed-Adaptive Quality Engine.
 *
 * ═══════════════════════════════════════════════════════════════════
 *  SPEED-ADAPTIVE QUALITY ENGINE (runs 100% in the background)
 * ═══════════════════════════════════════════════════════════════════
 *
 *  Layer 1 — Startup
 *    Quality loaded from localStorage on mount — no "detecting" lag for
 *    returning users. Default is "auto HD" (hd1080 floor).
 *
 *  Layer 2 — Player ready
 *    Reads getAvailableQualityLevels() and picks the highest the stream offers.
 *    Calls setPlaybackQuality() + setPlaybackQualityRange(target, 'highres')
 *    to anchor YouTube's own ABR inside our ceiling.
 *    Hint `vq=hd1080` in playerVars requests HD from the very first segment.
 *
 *  Layer 3 — Real-time connection-change listener (instant, synchronous)
 *    navigator.connection fires 'change' when the user moves from Wi-Fi to
 *    cellular or vice-versa. We read the new speed synchronously (no fetch)
 *    and immediately re-apply the correct quality.
 *
 *  Layer 4 — Periodic speed probe (every 15 s, async)
 *    Uses navigator.connection.downlink (instant) if available; falls back to
 *    a timed 12 KB fetch probe. On every probe:
 *      • Recomputes target quality from the new speed
 *      • If different from current target → enforces new quality immediately
 *      • If same target but current playback quality fell below HD floor → re-asserts
 *
 *  Layer 5 — Quality-drop reaction (onPlaybackQualityChange)
 *    If YouTube's ABR drops quality below the HD floor (hd1080), a re-assertion
 *    fires after 800 ms.
 *
 *  Layer 6 — State-change verification (PLAYING + BUFFERING events)
 *    Every time the player resumes or enters buffering, quality is verified
 *    and re-asserted if needed.
 *
 *  Layer 7 — Persistence
 *    All user quality selections are saved to localStorage for the next session.
 *
 * ═══════════════════════════════════════════════════════════════════
 *  z-layer architecture
 * ═══════════════════════════════════════════════════════════════════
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
 *  vq=hd1080           request HD from the first segment
 */
import {
  useEffect, useRef, useState, useCallback, useId,
} from "react";
import { useAudio } from "@/contexts/AudioContext";
import { PlayerOverlay, type YTPlayerFull } from "./PlayerOverlay";
import {
  detectBandwidth, detectBandwidthFast, detectQualitySync,
  type StreamQuality, type BandwidthResult,
  saveQualityPref, loadQualityPref,
  HD_FLOOR_LEVELS, AUTO_HD_FLOOR, QUALITY_RANK,
} from "@/lib/bandwidth";
import { cn } from "@/lib/utils";

// ── YouTube IFrame API singleton loader ───────────────────────────────────────
let ytApiReady = false;
let ytApiLoading = false;
const ytReadyCallbacks: Array<() => void> = [];

function loadYouTubeApi(onReady: () => void) {
  if (ytApiReady) { onReady(); return; }
  // Fast path: index.html pre-loads the script; if YT.Player is already
  // available we don't need to wait for the callback at all.
  if (typeof window !== "undefined" && (window as any).YT?.Player) {
    ytApiReady = true;
    onReady();
    return;
  }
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
  // Only append a second script tag if index.html hasn't already started loading it
  if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  }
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
 * Calls both setPlaybackQuality (point target) and setPlaybackQualityRange
 * (ABR anchor — keeps YouTube's own ABR within [target, highres] range).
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

/**
 * Given the available quality levels from the stream AND the maximum quality
 * the network can sustain, return the highest quality we should request.
 *
 * Example: available=["hd1080","hd720"], maxQuality="hd2160"
 *   → "hd1080" (stream only goes up to 1080p)
 *
 * Example: available=["hd2160","hd1080","hd720"], maxQuality="hd1080"
 *   → "hd1080" (network cap: don't request 4K on a 10 Mbps line)
 */
function pickBestAmong(available: string[], maxQuality: string): string {
  const maxIdx = QUALITY_RANK.indexOf(maxQuality);
  if (maxIdx === -1) return maxQuality; // unknown quality string — use as-is
  // Walk from best to worst; pick first available quality at or below the cap
  for (const q of QUALITY_RANK) {
    const qIdx = QUALITY_RANK.indexOf(q);
    if (available.includes(q) && qIdx >= maxIdx) return q;
  }
  // Nothing found at or below cap — return the cap quality itself
  return maxQuality;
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

/** How often to probe network speed while a video is playing. */
const SPEED_PROBE_MS = 15_000;

export function YouTubePlayer({ videoId, adDone = true, className, onEnded, videoTitle, thumbnailUrl }: YouTubePlayerProps) {
  const uid         = useId().replace(/:/g, "");
  const containerId = `yt-player-${uid}`;
  const playerRef   = useRef<YTPlayerFull | null>(null);
  const wrapperRef  = useRef<HTMLDivElement>(null);

  // ── Quality state ─────────────────────────────────────────────────────────
  const [quality,            setQuality]            = useState<StreamQuality>(() => loadQualityPref());
  const [bandwidth,          setBandwidth]          = useState<BandwidthResult | null>(null);
  const [isDetecting,        setIsDetecting]        = useState(false);
  const [apiReady,           setApiReady]           = useState(false);
  const [playerReady,        setPlayerReady]        = useState(false);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [hasStartedPlaying,  setHasStartedPlaying]  = useState(false);
  // 101 / 150 = embedding disabled by content owner; 100 = video removed/private
  const [embedError,         setEmbedError]         = useState<string | null>(null);

  // Refs used inside closures (avoid stale capture over state)
  const targetQualityRef      = useRef<string>(AUTO_HD_FLOOR);
  const qualityModeRef        = useRef<"auto" | "manual">(quality === "auto" ? "auto" : "manual");
  const availableQualitiesRef = useRef<string[]>([]);
  const speedProbeRef         = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reAssertTimerRef      = useRef<ReturnType<typeof setTimeout> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const connChangeHandlerRef  = useRef<(() => void) | null>(null);
  // Set to true when user taps the poster before onReady fires — causes
  // playVideo() to be called immediately inside onReady.
  const pendingPlayRef        = useRef(false);
  // Clears if PLAYING fires within 10 s of onReady — otherwise shows error UI
  const playTimeoutRef        = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Master volume sync ────────────────────────────────────────────────────
  // Sync global AudioContext volume → YT player volume whenever it changes.
  // Boosted: 100% slider → 150 YT volume units (max 100, so effectively full).
  // This does NOT touch mute state — the overlay controls mute independently.
  const { effectiveVolume } = useAudio();
  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;
    try {
      const ytVol = Math.min(100, Math.round(effectiveVolume * 150));
      p.setVolume(ytVol);
    } catch { /* ok — player not ready yet */ }
  }, [effectiveVolume]);

  // ── Helpers: resolve the best quality for current conditions ──────────────

  /**
   * Given a bandwidth recommendation, compute the actual quality target.
   * In auto mode: pick the best available from the stream ≤ the BW ceiling.
   * In manual mode: always use the user's chosen quality.
   */
  const resolveAutoTarget = useCallback((recommended: StreamQuality): string => {
    const floor = recommended === "auto" ? AUTO_HD_FLOOR : recommended;
    const avail = availableQualitiesRef.current;
    if (avail.length === 0) return floor;
    return pickBestAmong(avail, floor);
  }, []);

  // ── Speed-adaptive monitor: connection listener + periodic probe ──────────

  /**
   * Schedule the next async speed probe (recursive setTimeout — safer than
   * setInterval for async work that should not overlap itself).
   */
  const scheduleSpeedProbe = useCallback((player: YTPlayerFull) => {
    if (speedProbeRef.current) clearTimeout(speedProbeRef.current);
    speedProbeRef.current = setTimeout(async () => {
      // Guard: if player was destroyed, stop the probe chain
      if (playerRef.current !== player) return;
      try {
        if (qualityModeRef.current === "auto") {
          const result = await detectBandwidthFast();
          const newTarget = resolveAutoTarget(result.recommendedQuality);

          // Update the live speed display in the overlay
          setBandwidth(result);

          if (newTarget !== targetQualityRef.current) {
            // Speed changed → upgrade or downgrade quality immediately
            targetQualityRef.current = newTarget;
            enforceQuality(player, newTarget);
          } else {
            // Same target — just verify current playback hasn't drifted below it
            try {
              const current = player.getPlaybackQuality();
              if (!HD_FLOOR_LEVELS.has(current)) {
                enforceQuality(player, newTarget);
              }
            } catch { /* ok */ }
          }
        } else {
          // Manual mode: only re-assert if quality drifted below the locked target
          try {
            const current = player.getPlaybackQuality();
            if (!HD_FLOOR_LEVELS.has(current) && targetQualityRef.current) {
              enforceQuality(player, targetQualityRef.current);
            }
          } catch { /* ok */ }
        }
      } catch { /* ok */ }

      // Schedule the next probe only if this player is still active
      if (playerRef.current === player) {
        scheduleSpeedProbe(player);
      }
    }, SPEED_PROBE_MS);
  }, [resolveAutoTarget]);

  /**
   * Start both the real-time connection-change listener AND the periodic probe.
   * Call after the YT player is ready.
   */
  const startSpeedAdaptive = useCallback((player: YTPlayerFull) => {
    // ── Connection-change listener (fires instantly, synchronous) ──
    const conn =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator as any).connection ??
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator as any).mozConnection ??
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator as any).webkitConnection;

    if (conn && !connChangeHandlerRef.current) {
      const handleConnChange = () => {
        if (qualityModeRef.current !== "auto") return;
        const q = detectQualitySync();
        if (!q) return;
        const newTarget = resolveAutoTarget(q);
        if (newTarget !== targetQualityRef.current) {
          targetQualityRef.current = newTarget;
          enforceQuality(player, newTarget);
          // Patch the live label without waiting for the next full probe
          setBandwidth((prev) =>
            prev
              ? { ...prev, autoLabel: ytQualityLabel(newTarget), recommendedQuality: q }
              : prev
          );
        }
      };
      conn.addEventListener("change", handleConnChange);
      connChangeHandlerRef.current = handleConnChange;
    }

    // ── Periodic speed probe ──
    scheduleSpeedProbe(player);
  }, [resolveAutoTarget, scheduleSpeedProbe]);

  /** Tear down all monitoring for the current player instance. */
  const stopSpeedAdaptive = useCallback(() => {
    // Connection listener
    const conn =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator as any).connection ??
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator as any).mozConnection ??
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (navigator as any).webkitConnection;
    if (conn && connChangeHandlerRef.current) {
      conn.removeEventListener("change", connChangeHandlerRef.current);
      connChangeHandlerRef.current = null;
    }
    // Periodic probe
    if (speedProbeRef.current) { clearTimeout(speedProbeRef.current); speedProbeRef.current = null; }
    // Re-assert timer
    if (reAssertTimerRef.current) { clearTimeout(reAssertTimerRef.current); reAssertTimerRef.current = null; }
  }, []);

  // ── Load YouTube IFrame API ───────────────────────────────────────────────
  useEffect(() => { loadYouTubeApi(() => setApiReady(true)); }, []);

  // ── Initial bandwidth detection ───────────────────────────────────────────
  useEffect(() => {
    if (!adDone) return;
    setIsDetecting(true);
    detectBandwidth().then((r) => {
      setBandwidth(r);
      if (qualityModeRef.current === "auto") {
        const autoTarget = resolveAutoTarget(r.recommendedQuality);
        targetQualityRef.current = autoTarget;
      }
      setIsDetecting(false);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adDone, videoId]);

  // Reset per-video state whenever the video changes
  useEffect(() => {
    setHasStartedPlaying(false);
    setEmbedError(null);
    pendingPlayRef.current = false;
    if (playTimeoutRef.current) { clearTimeout(playTimeoutRef.current); playTimeoutRef.current = null; }
  }, [videoId]);

  // ── Create / destroy YT.Player ────────────────────────────────────────────
  useEffect(() => {
    if (!apiReady || !adDone) return;

    setPlayerReady(false);
    setHasStartedPlaying(false);
    stopSpeedAdaptive();
    let player: YTPlayerFull | null = null;

    const init = () => {
      player = new window.YT.Player(containerId, {
        videoId,
        playerVars: {
          autoplay:       1,
          // mute=1 satisfies every mobile browser's autoplay policy at the
          // iframe-creation level — before any JS runs. Without this, Chrome
          // on Android and iOS Safari block playback entirely in non-gesture
          // contexts (e.g. when the player is created inside a popup that the
          // user opened). The user unmutes via the 🔇 button in our controls.
          mute:           1,
          controls:       0,
          rel:            0,
          modestbranding: 1,
          showinfo:       0,
          iv_load_policy: 3,
          disablekb:      1,
          fs:             0,
          playsinline:    1,
          origin:         window.location.origin,
          // Request HD from the very first segment served by YouTube
          vq:             "hd1080",
        },
        events: {
          onReady: (e: { target: YTPlayerFull }) => {
            playerRef.current = e.target;
            setPlayerReady(true);
            pendingPlayRef.current = false;

            // ── Muted autoplay ────────────────────────────────────────────
            // Mobile browsers (iOS Safari, Android Chrome) block playVideo()
            // when called from async callbacks — the user-gesture trust chain
            // has expired by the time onReady fires. Muted autoplay is
            // universally allowed with no gesture. We start muted so the video
            // begins immediately; the user unmutes with the volume button.
            try { e.target.mute(); }      catch { /* ok */ }
            try { e.target.playVideo(); } catch { /* ok */ }

            // Discover what quality levels the stream offers
            try {
              const avail = e.target.getAvailableQualityLevels() ?? [];
              if (avail.length) {
                availableQualitiesRef.current = avail;
                setAvailableQualities(avail);
                // In auto mode: pick the best the stream AND network can support
                if (qualityModeRef.current === "auto") {
                  targetQualityRef.current = resolveAutoTarget(
                    (bandwidth?.recommendedQuality as StreamQuality | undefined) ?? AUTO_HD_FLOOR
                  );
                }
              }
            } catch { /* ok */ }

            // Apply quality immediately
            enforceQuality(e.target, targetQualityRef.current);

            // Start real-time monitoring
            startSpeedAdaptive(e.target);

            // ── Playback timeout ─────────────────────────────────────────
            // If PLAYING doesn't fire within 10 s, the video is probably
            // geo-blocked, embedding-disabled (err 101/150), or removed.
            // Show a clear error rather than an endlessly stuck poster.
            if (playTimeoutRef.current) clearTimeout(playTimeoutRef.current);
            playTimeoutRef.current = setTimeout(() => {
              setEmbedError("This video can't be played here. The channel may have disabled embedding for this title.");
            }, 10_000);
          },

          onError: (e: { data: number }) => {
            if (playTimeoutRef.current) { clearTimeout(playTimeoutRef.current); playTimeoutRef.current = null; }
            const msgs: Record<number, string> = {
              100: "Video not found — it may have been removed or made private.",
              101: "Embedding disabled — the channel has blocked this video from playing outside YouTube.",
              150: "Embedding disabled — the channel has blocked this video from playing outside YouTube.",
            };
            setEmbedError(msgs[e.data] ?? `Playback error (code ${e.data}).`);
          },

          onStateChange: (e: { data: number }) => {
            const PLAYING  = 1;
            const BUFFERING = 3;
            if (e.data === PLAYING) {
              // Clear the timeout — video is playing fine
              if (playTimeoutRef.current) { clearTimeout(playTimeoutRef.current); playTimeoutRef.current = null; }
              setHasStartedPlaying(true);
              // Verify quality on every resume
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
            if (e.data === BUFFERING) {
              // Buffering is the ideal moment to assert quality (new segment incoming)
              const p = playerRef.current;
              if (p) enforceQuality(p, targetQualityRef.current);
            }
          },

          onPlaybackQualityChange: (e: { data: string }) => {
            // Keep the live quality label in the overlay up-to-date
            setBandwidth((prev) =>
              prev ? { ...prev, autoLabel: ytQualityLabel(e.data) } : prev
            );
            // React to drops: re-assert after a short delay (gives YouTube ABR a moment)
            if (!HD_FLOOR_LEVELS.has(e.data)) {
              if (reAssertTimerRef.current) clearTimeout(reAssertTimerRef.current);
              reAssertTimerRef.current = setTimeout(() => {
                const p = playerRef.current;
                if (p) enforceQuality(p, targetQualityRef.current);
              }, 800);
            }
          },

        },
      });
      playerRef.current = player;
    };

    const t = setTimeout(init, 80);
    return () => {
      clearTimeout(t);
      stopSpeedAdaptive();
      setPlayerReady(false);
      try { player?.destroy(); } catch { /* ok */ }
      playerRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiReady, adDone, videoId]);

  // ── User picks a quality manually ─────────────────────────────────────────
  const handleQualityChange = useCallback((q: StreamQuality) => {
    setQuality(q);
    saveQualityPref(q);

    if (q === "auto") {
      qualityModeRef.current = "auto";
      // Re-enter auto: pick best quality for current conditions immediately
      const syncQ = detectQualitySync();
      const recommended = (syncQ ?? bandwidth?.recommendedQuality ?? AUTO_HD_FLOOR) as StreamQuality;
      const resolved = resolveAutoTarget(recommended);
      targetQualityRef.current = resolved;
      const p = playerRef.current;
      if (p) {
        enforceQuality(p, resolved);
        startSpeedAdaptive(p); // restart monitoring with updated target
      }
    } else {
      qualityModeRef.current = "manual";
      targetQualityRef.current = q;
      const p = playerRef.current;
      if (p) enforceQuality(p, q);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bandwidth, resolveAutoTarget, startSpeedAdaptive]);

  // ── Derived display values ────────────────────────────────────────────────
  const screenW = typeof window !== "undefined" ? window.screen.width : 1280;
  const isTV = screenW >= 1920;

  // Live quality label shown in the overlay quality button, e.g. "Auto · 1080p"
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

        {/* ─── z-5: YouTube anti-branding masks ────────────────────────────
            Cross-origin iframes block CSS injection, so we layer opaque
            divs above the iframe (z-5) but below our controls (z-20) to
            physically occlude every YouTube branding zone:
              • Bottom edge  — YouTube control bar + progress line + logo
              • Bottom-right — YouTube logo watermark (solid black anchor)
              • Top edge     — channel title, CC/settings icons (when paused)
            All are pointer-events:none so they never block our overlay. */}
        {adDone && (
          <>
            {/* Bottom edge: masks bottom control bar and progress line */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute", bottom: 0, left: 0, right: 0,
                height: "14%",
                background: "linear-gradient(to top, #000 55%, rgba(0,0,0,0) 100%)",
                zIndex: 5, pointerEvents: "none",
              }}
            />
            {/* Bottom-right: solid anchor over the YouTube logo watermark */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute", bottom: 0, right: 0,
                width: "30%", height: "18%",
                background: "#000",
                zIndex: 5, pointerEvents: "none",
              }}
            />
            {/* Bottom-left: "More videos" strip that appears when paused */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute", bottom: 0, left: 0,
                width: "35%", height: "14%",
                background: "#000",
                zIndex: 5, pointerEvents: "none",
              }}
            />
            {/* Top edge: channel title, thumbnail, settings/CC icons */}
            <div
              aria-hidden="true"
              style={{
                position: "absolute", top: 0, left: 0, right: 0,
                height: "16%",
                background: "linear-gradient(to bottom, rgba(0,0,0,0.96) 45%, rgba(0,0,0,0) 100%)",
                zIndex: 5, pointerEvents: "none",
              }}
            />
          </>
        )}

        {/* ─── z-10: Click-guard ────────────────────────────────────────────
            Always active — prevents any click from reaching YouTube's
            "Watch on YouTube" link, red play button, or end-cards inside
            the cross-origin iframe. First-play is handled by PlayerOverlay
            calling player.playVideo() from within the user-gesture handler,
            which satisfies browser autoplay policy without passing the tap
            through to YouTube. */}
        <div
          style={{
            position: "absolute", inset: 0, zIndex: 10, background: "transparent",
            cursor: "default",
            pointerEvents: "auto",
          }}
          data-testid="overlay-clickguard"
        />

        {/* ─── z-30: Custom pre-play poster ─────────────────────────────────
            Completely covers the iframe (and YouTube's red play button)
            until the video actually starts playing. The iframe's unstarted
            state (YouTube thumbnail + red play button) is cross-origin and
            cannot be hidden via CSS — so we physically occlude it with our
            own poster. When PLAYING fires, hasStartedPlaying becomes true
            and the poster fades out. */}
        {adDone && (
          <div
            onClick={() => {
              const p = playerRef.current;
              if (p) {
                // Video may already be playing muted — unmute + ensure playing
                try { p.unMute(); }      catch { /* ok */ }
                try { p.playVideo(); }   catch { /* ok */ }
              }
              // If player not ready yet, onReady will start muted autoplay automatically
            }}
            style={{
              position: "absolute", inset: 0, zIndex: 30,
              cursor: playerReady ? "pointer" : "default",
              background: thumbnailUrl
                ? `linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.65) 100%), url(${thumbnailUrl}) center/cover no-repeat`
                : "#000",
              display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "center",
              transition: "opacity 0.3s ease",
              opacity: hasStartedPlaying ? 0 : 1,
              pointerEvents: hasStartedPlaying ? "none" : "auto",
            }}
            aria-label={playerReady ? "Play video" : "Loading player"}
            data-testid="custom-poster"
          >
            {embedError ? (
              /* ── Error: embedding disabled / video removed ────────── */
              <>
                <div style={{
                  width: 56, height: 56, borderRadius: "50%",
                  background: "rgba(180,0,0,0.25)",
                  border: "2px solid rgba(255,80,80,0.4)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="rgba(255,100,100,0.9)" strokeWidth="2" strokeLinecap="round">
                    <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                </div>
                <p style={{
                  marginTop: 12, maxWidth: 260, textAlign: "center",
                  color: "rgba(255,180,180,0.85)",
                  fontSize: 12, fontWeight: 400, lineHeight: 1.5,
                }}>
                  {embedError}
                </p>
              </>
            ) : playerReady ? (
              /* ── Ready: custom play button ─────────────────────────── */
              <>
                <div style={{
                  width: 72, height: 72, borderRadius: "50%",
                  background: "rgba(0,0,0,0.75)",
                  border: "2px solid rgba(255,255,255,0.3)",
                  backdropFilter: "blur(8px)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  boxShadow: "0 4px 32px rgba(0,0,0,0.6)",
                }}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="white" style={{ marginLeft: 4 }}>
                    <polygon points="5,3 19,12 5,21" />
                  </svg>
                </div>
                <p style={{ marginTop: 12, color: "rgba(255,255,255,0.5)", fontSize: 12 }}>Tap to play</p>
              </>
            ) : (
              /* ── Loading: spinner while YouTube API / player init ─── */
              <>
                <div style={{
                  width: 52, height: 52, borderRadius: "50%",
                  border: "3px solid rgba(255,255,255,0.12)",
                  borderTopColor: "rgba(255,255,255,0.75)",
                  animation: "spin 0.9s linear infinite",
                }} />
                <p style={{ marginTop: 12, color: "rgba(255,255,255,0.4)", fontSize: 12 }}>Loading…</p>
              </>
            )}

            {/* Video title at bottom */}
            {videoTitle && (
              <p style={{
                position: "absolute", bottom: 0, left: 0, right: 0,
                padding: "24px 14px 12px",
                background: "linear-gradient(to top, rgba(0,0,0,0.85) 60%, transparent 100%)",
                color: "rgba(255,255,255,0.92)",
                fontSize: 13, fontWeight: 500, lineHeight: 1.35,
                display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                overflow: "hidden",
                margin: 0,
              }}>
                {videoTitle}
              </p>
            )}
          </div>
        )}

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
