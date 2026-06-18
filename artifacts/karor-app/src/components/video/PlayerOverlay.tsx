/**
 * PlayerOverlay — custom in-app playback controls rendered OVER the YouTube iFrame.
 *
 * Architecture:
 *  - Container: pointer-events:none  →  clicks pass down to click-guard (blocks YouTube UI)
 *  - Each control element: pointer-events:auto  →  only our buttons receive events
 *  - Click-guard (z-10) blocks all native YouTube click-throughs
 *  - Overlay controls (z-20) sit above click-guard; only our elements are interactive
 *
 * Controls:
 *  ■ Center zone:       tap-to-play/pause flash indicator
 *  ■ Buffer spinner:    shown while YouTube state = BUFFERING
 *  ■ Bottom bar:        Play/Pause | Progress (with buffered fill) | Time | Quality selector
 *  ■ Auto-hide:         controls disappear after 3 s of inactivity, reappear on move/tap
 */
import {
  useState, useEffect, useRef, useCallback,
  type RefObject, type MouseEvent, type TouchEvent,
} from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { QualitySelector } from "./QualitySelector";
import { type StreamQuality } from "@/lib/bandwidth";
import { cn } from "@/lib/utils";

// ── Extended YT player interface ─────────────────────────────────────────────
export interface YTPlayerFull {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getPlayerState(): number;
  getCurrentTime(): number;
  getDuration(): number;
  getVideoLoadedFraction(): number;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  setVolume(v: number): void;
  getVolume(): number;
  setPlaybackQuality(q: string): void;
  getPlaybackQuality(): string;
  getAvailableQualityLevels(): string[];
  destroy(): void;
}

// YT PlayerState constants
const YT_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

function formatTime(s: number): string {
  if (!s || !isFinite(s)) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

interface PlayerOverlayProps {
  playerRef: RefObject<YTPlayerFull | null>;
  isPlayerReady: boolean;
  quality: StreamQuality;
  autoLabel: string;
  isDetecting: boolean;
  onQualityChange: (q: StreamQuality) => void;
  /** Shown in the bottom-left bandwidth badge */
  bandwidthLabel?: string;
  /** Called once when the player reaches the ENDED state */
  onEnded?: () => void;
  /**
   * When true the built-in "Replay" button is suppressed — the parent will
   * render its own NextEpisodeOverlay / auto-play UI instead.
   */
  hideReplay?: boolean;
  /** Live list from player.getAvailableQualityLevels() */
  availableQualities?: string[];
  /**
   * When true, the tap zone and overlay are fully transparent to pointer events
   * so the first touch reaches the YouTube iframe directly — required on mobile
   * to satisfy the browser's autoplay policy (postMessage playVideo() is blocked
   * until the iframe has received a real user gesture).
   */
  tapThroughMode?: boolean;
}

export function PlayerOverlay({
  playerRef,
  isPlayerReady,
  quality,
  autoLabel,
  isDetecting,
  onQualityChange,
  bandwidthLabel,
  onEnded,
  hideReplay = false,
  availableQualities = [],
  tapThroughMode = false,
}: PlayerOverlayProps) {
  const [playerState, setPlayerState] = useState(YT_STATE.UNSTARTED);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [showControls, setShowControls] = useState(true);
  const [flashIcon, setFlashIcon] = useState<"play" | "pause" | null>(null);

  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // ── Poll progress while playing ───────────────────────────────────────────
  useEffect(() => {
    if (!isPlayerReady) return;
    pollRef.current = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const state = p.getPlayerState();
        setPlayerState(state);
        if (state === YT_STATE.PLAYING || state === YT_STATE.PAUSED) {
          setCurrentTime(p.getCurrentTime() || 0);
          const dur = p.getDuration() || 0;
          setDuration(dur);
          setBuffered(dur > 0 ? p.getVideoLoadedFraction() || 0 : 0);
        }
      } catch { /* player not ready yet */ }
    }, 500);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [isPlayerReady, playerRef]);

  // ── Fire onEnded once when video reaches ENDED state ─────────────────────
  const endedFiredRef = useRef(false);
  useEffect(() => {
    if (playerState === YT_STATE.ENDED && !endedFiredRef.current && onEnded) {
      endedFiredRef.current = true;
      onEnded();
    }
    if (playerState !== YT_STATE.ENDED) {
      endedFiredRef.current = false; // reset for replay / next video
    }
  }, [playerState, onEnded]);

  // ── Controls auto-hide ────────────────────────────────────────────────────
  const showAndResetHide = useCallback(() => {
    setShowControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (playerState === YT_STATE.PLAYING) {
      hideTimer.current = setTimeout(() => setShowControls(false), 3000);
    }
  }, [playerState]);

  useEffect(() => {
    if (playerState !== YT_STATE.PLAYING) {
      setShowControls(true);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    } else {
      hideTimer.current = setTimeout(() => setShowControls(false), 3000);
    }
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, [playerState]);

  // ── Toggle play/pause ─────────────────────────────────────────────────────
  const togglePlayPause = useCallback((e: MouseEvent | TouchEvent) => {
    e.stopPropagation();
    const p = playerRef.current;
    if (!p) return;
    try {
      const state = p.getPlayerState();
      if (state === YT_STATE.PLAYING) {
        p.pauseVideo();
        setFlashIcon("pause");
      } else {
        p.playVideo();
        setFlashIcon("play");
      }
      setTimeout(() => setFlashIcon(null), 700);
    } catch { /* ignore */ }
    showAndResetHide();
  }, [playerRef, showAndResetHide]);

  // ── Seek on progress bar click ────────────────────────────────────────────
  const handleSeek = useCallback((e: MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const p = playerRef.current;
    if (!p || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    try { p.seekTo(ratio * duration, true); } catch { /* ignore */ }
  }, [playerRef, duration]);

  const isPlaying = playerState === YT_STATE.PLAYING;
  const isBuffering = playerState === YT_STATE.BUFFERING;
  const isEnded = playerState === YT_STATE.ENDED;
  const progress = duration > 0 ? currentTime / duration : 0;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 z-20"
      style={{ pointerEvents: "none" }}
      onMouseMove={() => { showAndResetHide(); }}
      data-testid="player-overlay"
    >
      {/* ── Tap-to-play zone (center, full area) ──────────────────────────── */}
      {/* tapThroughMode=true: pointer-events none so the touch reaches the    */}
      {/* YouTube iframe directly (required for mobile first-play autoplay).   */}
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{ pointerEvents: tapThroughMode ? "none" : "auto" }}
        onClick={tapThroughMode ? undefined : togglePlayPause}
        data-testid="overlay-tap-zone"
      >
        {/* Flash icon on play/pause */}
        {flashIcon && (
          <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center animate-ping-once">
            {flashIcon === "play"
              ? <Play className="w-7 h-7 text-white fill-white ml-1" />
              : <Pause className="w-7 h-7 text-white fill-white" />}
          </div>
        )}

        {/* Replay button when ended */}
        {isEnded && !flashIcon && !hideReplay && (
          <div className="w-16 h-16 rounded-full bg-black/70 border border-white/20 backdrop-blur-sm flex items-center justify-center cursor-pointer hover:scale-110 transition-transform">
            <RotateCcw className="w-7 h-7 text-white" />
          </div>
        )}

        {/* Paused indicator (subtle) */}
        {playerState === YT_STATE.PAUSED && !flashIcon && (
          <div className="w-16 h-16 rounded-full bg-black/50 border border-white/10 backdrop-blur-sm flex items-center justify-center">
            <Play className="w-7 h-7 text-white fill-white ml-1" />
          </div>
        )}
      </div>

      {/* ── Buffer spinner ─────────────────────────────────────────────────── */}
      {isBuffering && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-14 h-14 rounded-full border-4 border-white/10 border-t-primary animate-spin" />
        </div>
      )}

      {/* ── "Tap to play" hint shown before first interaction on mobile ──── */}
      {tapThroughMode && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="flex flex-col items-center gap-2">
            <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-sm border border-white/20 flex items-center justify-center">
              <Play className="w-7 h-7 text-white fill-white ml-1" />
            </div>
            <span className="text-white/70 text-xs font-medium bg-black/40 px-2 py-0.5 rounded">Tap to play</span>
          </div>
        </div>
      )}

      {/* ── Bottom gradient + control bar ─────────────────────────────────── */}
      <div
        className={cn(
          "absolute bottom-0 left-0 right-0 transition-opacity duration-300",
          showControls ? "opacity-100" : "opacity-0"
        )}
        style={{ pointerEvents: tapThroughMode ? "none" : (showControls ? "auto" : "none") }}
      >
        {/* Gradient for readability */}
        <div className="h-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent pointer-events-none" />

        {/* Control bar */}
        <div
          className="bg-black/80 backdrop-blur-sm px-4 py-2.5 flex items-center gap-3"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Play / Pause toggle */}
          <button
            className="flex-shrink-0 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-colors"
            onClick={togglePlayPause}
            aria-label={isPlaying ? "Pause" : "Play"}
            data-testid="btn-overlay-playpause"
          >
            {isPlaying
              ? <Pause className="w-4 h-4 text-white fill-white" />
              : <Play  className="w-4 h-4 text-white fill-white ml-0.5" />}
          </button>

          {/* Time display */}
          <span className="text-xs font-mono text-white/60 flex-shrink-0 min-w-[80px]">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          {/* Progress bar */}
          <div
            className="flex-1 relative h-1.5 bg-white/20 rounded-full cursor-pointer group/progress"
            onClick={handleSeek}
            data-testid="progress-bar"
          >
            {/* Buffered fill */}
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-white/30"
              style={{ width: `${buffered * 100}%` }}
            />
            {/* Played fill */}
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-primary transition-all duration-500"
              style={{ width: `${progress * 100}%` }}
            />
            {/* Scrubber thumb */}
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-primary shadow-md opacity-0 group-hover/progress:opacity-100 transition-opacity"
              style={{ left: `${progress * 100}%` }}
            />
          </div>

          {/* Bandwidth badge */}
          {bandwidthLabel && (
            <span className="hidden sm:block text-[10px] font-mono text-white/25 flex-shrink-0">
              {bandwidthLabel}
            </span>
          )}

          {/* Quality selector */}
          <div className="flex-shrink-0">
            <QualitySelector
              currentQuality={quality}
              autoLabel={autoLabel}
              onQualityChange={onQualityChange}
              isDetecting={isDetecting}
              availableQualities={availableQualities}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
