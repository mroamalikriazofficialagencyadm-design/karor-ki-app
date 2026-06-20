/**
 * PlayerOverlay — premium in-app playback controls rendered OVER the YouTube iFrame.
 *
 * Layout (3 zones, all auto-hide after 3 s of inactivity while playing):
 *
 *  ┌─────────────────────────────────────────────────────────┐
 *  │  [top-right]  CC · Share · Save · Fullscreen            │  ← z-20
 *  │                                                         │
 *  │              ⏮10  [Play/Pause flash]  10⏭              │  ← center
 *  │                                                         │
 *  │  ▶  0:08 / 42:21  ━━━━━━━━━━━━━━━━━━━━━  Auto·720p    │  ← bottom bar
 *  └─────────────────────────────────────────────────────────┘
 *
 * Seek bar: pointer-events drag (mouse + touch via Pointer Events API).
 * Fullscreen: Fullscreen API with webkit prefix fallback.
 * Share: Web Share API → clipboard copy fallback.
 * Favorites: localStorage list (max 200 entries).
 * CC toggle: YouTube loadModule('captions') / unloadModule('captions').
 */
import {
  useState, useEffect, useRef, useCallback,
  type RefObject, type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Play, Pause, RotateCcw,
  SkipBack, SkipForward,
  Maximize2, Minimize2,
  Share2,
  Bookmark, BookmarkCheck,
  Captions, CaptionsOff,
  Check,
  Volume2, VolumeX,
} from "lucide-react";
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
  loadModule(mod: string): void;
  unloadModule(mod: string): void;
  setOption(mod: string, opt: string, val: unknown): void;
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

// ── Favorites (localStorage) ──────────────────────────────────────────────────
const FAVORITES_KEY = "karor_favorites";
interface FavoriteEntry {
  videoId: string;
  title: string;
  pageUrl: string;
  thumbnailUrl: string;
  savedAt: number;
}

function readFavorites(): FavoriteEntry[] {
  try { return JSON.parse(localStorage.getItem(FAVORITES_KEY) ?? "[]") as FavoriteEntry[]; }
  catch { return []; }
}

function isFavorited(videoId: string): boolean {
  return readFavorites().some(f => f.videoId === videoId);
}

function toggleFavorite(entry: Omit<FavoriteEntry, "savedAt">): boolean {
  const favs = readFavorites();
  const idx  = favs.findIndex(f => f.videoId === entry.videoId);
  if (idx >= 0) {
    favs.splice(idx, 1);
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(favs));
    return false; // removed
  }
  favs.unshift({ ...entry, savedAt: Date.now() });
  localStorage.setItem(FAVORITES_KEY, JSON.stringify(favs.slice(0, 200)));
  return true; // added
}

// ── Component props ───────────────────────────────────────────────────────────
interface PlayerOverlayProps {
  playerRef:          RefObject<YTPlayerFull | null>;
  isPlayerReady:      boolean;
  quality:            StreamQuality;
  autoLabel:          string;
  isDetecting:        boolean;
  onQualityChange:    (q: StreamQuality) => void;
  bandwidthLabel?:    string;
  onEnded?:           () => void;
  hideReplay?:        boolean;
  availableQualities?: string[];
  tapThroughMode?:    boolean;
  /** Ref to the outer wrapper div — used to request Fullscreen */
  wrapperRef?:        RefObject<HTMLDivElement | null>;
  /** Video ID — for favorites */
  videoId?:           string;
  /** Human-readable title — for share & favorites */
  videoTitle?:        string;
  /** Thumbnail URL — stored in favorites for offline reference */
  thumbnailUrl?:      string;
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
  wrapperRef,
  videoId,
  videoTitle,
  thumbnailUrl,
}: PlayerOverlayProps) {

  // ── Player state ─────────────────────────────────────────────────────────
  const [playerState, setPlayerState] = useState(YT_STATE.UNSTARTED);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration,    setDuration]    = useState(0);
  const [buffered,    setBuffered]    = useState(0);
  const [showControls, setShowControls] = useState(true);
  const [flashIcon,    setFlashIcon]   = useState<"play" | "pause" | null>(null);

  // ── Feature state ─────────────────────────────────────────────────────────
  const [isFullscreen,  setIsFullscreen]  = useState(false);
  const [isCCOn,        setIsCCOn]        = useState(false);
  const [savedFav,      setSavedFav]      = useState(() => videoId ? isFavorited(videoId) : false);
  const [shareCopied,   setShareCopied]   = useState(false);
  const [isMuted,       setIsMuted]       = useState(true); // starts muted (muted autoplay)

  // ── Seek drag state ──────────────────────────────────────────────────────
  const [dragProgress,  setDragProgress]  = useState<number | null>(null);
  const seekBarRef    = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  // ── Timers & refs ─────────────────────────────────────────────────────────
  const hideTimer   = useRef<ReturnType<typeof setTimeout>  | null>(null);
  const pollRef     = useRef<ReturnType<typeof setInterval> | null>(null);
  const endedFiredRef = useRef(false);

  // ── Poll progress + mute state ────────────────────────────────────────────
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
        // Track mute state so the volume button reflects reality
        setIsMuted(p.isMuted());
      } catch { /* player not ready */ }
    }, 500);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [isPlayerReady, playerRef]);

  // ── Sync favorite badge when videoId changes ──────────────────────────────
  useEffect(() => {
    setSavedFav(videoId ? isFavorited(videoId) : false);
  }, [videoId]);

  // ── onEnded callback ──────────────────────────────────────────────────────
  useEffect(() => {
    if (playerState === YT_STATE.ENDED && !endedFiredRef.current && onEnded) {
      endedFiredRef.current = true;
      onEnded();
    }
    if (playerState !== YT_STATE.ENDED) endedFiredRef.current = false;
  }, [playerState, onEnded]);

  // ── Fullscreen change listener ────────────────────────────────────────────
  useEffect(() => {
    const onFSChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange",       onFSChange);
    document.addEventListener("webkitfullscreenchange", onFSChange);
    return () => {
      document.removeEventListener("fullscreenchange",       onFSChange);
      document.removeEventListener("webkitfullscreenchange", onFSChange);
    };
  }, []);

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

  // ── Mute / Unmute toggle ─────────────────────────────────────────────────
  const handleMuteToggle = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const p = playerRef.current;
    if (!p) return;
    try {
      if (p.isMuted()) { p.unMute(); setIsMuted(false); }
      else             { p.mute();   setIsMuted(true);  }
    } catch { /* ignore */ }
    showAndResetHide();
  }, [playerRef, showAndResetHide]);

  // ── Play / Pause toggle ───────────────────────────────────────────────────
  const togglePlayPause = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    const p = playerRef.current;
    if (!p) return;
    try {
      if (p.getPlayerState() === YT_STATE.PLAYING) {
        p.pauseVideo(); setFlashIcon("pause");
      } else {
        p.playVideo();  setFlashIcon("play");
      }
      setTimeout(() => setFlashIcon(null), 700);
    } catch { /* ignore */ }
    showAndResetHide();
  }, [playerRef, showAndResetHide]);

  // ── ±10 s jump ────────────────────────────────────────────────────────────
  const jump = useCallback((deltaSec: number) => (e: React.MouseEvent) => {
    e.stopPropagation();
    const p = playerRef.current;
    if (!p) return;
    try {
      const t = Math.max(0, Math.min(duration, p.getCurrentTime() + deltaSec));
      p.seekTo(t, true);
      setCurrentTime(t);
    } catch { /* ignore */ }
    showAndResetHide();
  }, [playerRef, duration, showAndResetHide]);

  // ── Seek bar — Pointer Events (mouse + touch unified) ─────────────────────
  const computeRatioFromPointer = useCallback((clientX: number): number => {
    const rect = seekBarRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const handleSeekPointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!duration) return;
    isDraggingRef.current = true;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    const ratio = computeRatioFromPointer(e.clientX);
    setDragProgress(ratio);
    showAndResetHide();
  }, [duration, computeRatioFromPointer, showAndResetHide]);

  const handleSeekPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !duration) return;
    const ratio = computeRatioFromPointer(e.clientX);
    setDragProgress(ratio);
  }, [duration, computeRatioFromPointer]);

  const handleSeekPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    const ratio = computeRatioFromPointer(e.clientX);
    setDragProgress(null);
    const p = playerRef.current;
    if (!p || !duration) return;
    try { p.seekTo(ratio * duration, true); } catch { /* ignore */ }
  }, [playerRef, duration, computeRatioFromPointer]);

  // ── Fullscreen toggle ─────────────────────────────────────────────────────
  const toggleFullscreen = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const el = wrapperRef?.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      const req = (el as any).requestFullscreen ?? (el as any).webkitRequestFullscreen;
      req?.call(el).catch(() => {});
    } else {
      const exit = document.exitFullscreen ?? (document as any).webkitExitFullscreen;
      exit?.call(document).catch(() => {});
    }
  }, [wrapperRef]);

  // ── Share ─────────────────────────────────────────────────────────────────
  const handleShare = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    const url   = window.location.href;
    const title = videoTitle ?? "Watch on Karor Ki App";
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; }
      catch { /* user cancelled */ }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch { /* ignore */ }
  }, [videoTitle]);

  // ── Favorites ─────────────────────────────────────────────────────────────
  const handleFavorite = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (!videoId) return;
    const added = toggleFavorite({
      videoId,
      title:        videoTitle ?? "Untitled",
      pageUrl:      window.location.href,
      thumbnailUrl: thumbnailUrl ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    });
    setSavedFav(added);
  }, [videoId, videoTitle, thumbnailUrl]);

  // ── CC toggle ─────────────────────────────────────────────────────────────
  const handleCC = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const p = playerRef.current;
    if (!p) return;
    try {
      if (isCCOn) {
        p.unloadModule("captions");
        setIsCCOn(false);
      } else {
        p.loadModule("captions");
        p.setOption("captions", "track", { languageCode: "en" });
        setIsCCOn(true);
      }
    } catch { /* ignore */ }
  }, [playerRef, isCCOn]);

  // ── Derived display values ────────────────────────────────────────────────
  const isPlaying   = playerState === YT_STATE.PLAYING;
  const isBuffering = playerState === YT_STATE.BUFFERING;
  const isEnded     = playerState === YT_STATE.ENDED;
  const displayProgress = dragProgress ?? (duration > 0 ? currentTime / duration : 0);
  const noPointer   = tapThroughMode ? "none" : undefined;

  // ── Icon button helper ────────────────────────────────────────────────────
  const IconBtn = ({
    onClick,
    label,
    active,
    children,
    "data-testid": testId,
  }: {
    onClick: (e: React.MouseEvent) => void;
    label: string;
    active?: boolean;
    children: React.ReactNode;
    "data-testid"?: string;
  }) => (
    <button
      onClick={onClick}
      aria-label={label}
      data-testid={testId}
      className={cn(
        "w-9 h-9 rounded-full flex items-center justify-center transition-all",
        "bg-black/50 border border-white/10 backdrop-blur-sm",
        "hover:bg-white/20 hover:border-white/30 active:scale-90",
        active && "bg-primary/20 border-primary/40 text-primary",
      )}
      style={{ pointerEvents: "auto" }}
    >
      {children}
    </button>
  );

  return (
    <div
      className="absolute inset-0 z-20"
      style={{ pointerEvents: "none" }}
      onMouseMove={showAndResetHide}
      data-testid="player-overlay"
    >
      {/* ── Tap-to-play zone (full area) ──────────────────────────────────── */}
      {/* Always intercepts taps — never lets clicks reach YouTube's UI.
          In tapThroughMode (before first play) we call player.playVideo()
          directly from the user-gesture handler; browsers permit this because
          the call is synchronous within the click event, satisfying autoplay
          policy without exposing YouTube's own clickable elements. */}
      <div
        className="absolute inset-0"
        style={{ pointerEvents: noPointer ?? "auto" }}
        onClick={(e) => {
          if (tapThroughMode) {
            e.stopPropagation();
            const p = playerRef.current;
            if (p) { try { p.playVideo(); } catch { /* ignore */ } }
            showAndResetHide();
          } else {
            togglePlayPause(e);
          }
        }}
        data-testid="overlay-tap-zone"
      />

      {/* ── Buffer spinner ─────────────────────────────────────────────────── */}
      {isBuffering && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-14 h-14 rounded-full border-4 border-white/10 border-t-primary animate-spin" />
        </div>
      )}

      {/* ── Flash icon on play/pause ───────────────────────────────────────── */}
      {flashIcon && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center animate-ping-once">
            {flashIcon === "play"
              ? <Play  className="w-7 h-7 text-white fill-white ml-1" />
              : <Pause className="w-7 h-7 text-white fill-white" />}
          </div>
        </div>
      )}

      {/* ── Replay button when ended ───────────────────────────────────────── */}
      {isEnded && !flashIcon && !hideReplay && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          style={{ pointerEvents: "auto" }}
          onClick={togglePlayPause}
        >
          <div className="w-16 h-16 rounded-full bg-black/70 border border-white/20 backdrop-blur-sm flex items-center justify-center cursor-pointer hover:scale-110 transition-transform">
            <RotateCcw className="w-7 h-7 text-white" />
          </div>
        </div>
      )}

      {/* ── Paused indicator ──────────────────────────────────────────────── */}
      {playerState === YT_STATE.PAUSED && !flashIcon && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-16 h-16 rounded-full bg-black/50 border border-white/10 backdrop-blur-sm flex items-center justify-center">
            <Play className="w-7 h-7 text-white fill-white ml-1" />
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════
          TOP BAR — CC · Share · Save · Fullscreen (auto-hide)
          ════════════════════════════════════════════════════════════════════ */}
      {!tapThroughMode && (
        <div
          className={cn(
            "absolute top-0 left-0 right-0 transition-opacity duration-300",
            showControls ? "opacity-100" : "opacity-0 pointer-events-none",
          )}
          style={{ pointerEvents: showControls ? "auto" : "none" }}
        >
          {/* Top gradient */}
          <div className="h-14 bg-gradient-to-b from-black/70 to-transparent" />

          {/* Action buttons — top right */}
          <div
            className="absolute top-2 right-2 flex items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {/* CC toggle */}
            <IconBtn onClick={handleCC} label={isCCOn ? "Turn off subtitles" : "Turn on subtitles"} active={isCCOn} data-testid="btn-cc">
              {isCCOn
                ? <Captions    className="w-4 h-4 text-primary" />
                : <CaptionsOff className="w-4 h-4 text-white/80" />}
            </IconBtn>

            {/* Share */}
            <IconBtn onClick={handleShare} label="Share" active={shareCopied} data-testid="btn-share">
              {shareCopied
                ? <Check   className="w-4 h-4 text-green-400" />
                : <Share2  className="w-4 h-4 text-white/80" />}
            </IconBtn>

            {/* Save to Favourites */}
            <IconBtn onClick={handleFavorite} label={savedFav ? "Remove from favourites" : "Save to favourites"} active={savedFav} data-testid="btn-favorite">
              {savedFav
                ? <BookmarkCheck className="w-4 h-4 text-primary fill-primary/30" />
                : <Bookmark      className="w-4 h-4 text-white/80" />}
            </IconBtn>

            {/* Fullscreen */}
            <IconBtn onClick={toggleFullscreen} label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"} data-testid="btn-fullscreen">
              {isFullscreen
                ? <Minimize2 className="w-4 h-4 text-white/80" />
                : <Maximize2 className="w-4 h-4 text-white/80" />}
            </IconBtn>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════
          CENTER — ±10 s jump buttons (auto-hide, flanking the play area)
          ════════════════════════════════════════════════════════════════════ */}
      {!tapThroughMode && isPlayerReady && (
        <div
          className={cn(
            "absolute inset-0 flex items-center justify-between px-6 transition-opacity duration-300 pointer-events-none",
            showControls ? "opacity-100" : "opacity-0",
          )}
        >
          {/* -10 s */}
          <button
            onClick={jump(-10)}
            aria-label="Rewind 10 seconds"
            data-testid="btn-rewind"
            className={cn(
              "w-12 h-12 rounded-full flex flex-col items-center justify-center gap-0.5",
              "bg-black/50 border border-white/10 backdrop-blur-sm",
              "hover:bg-white/20 active:scale-90 transition-all",
            )}
            style={{ pointerEvents: showControls ? "auto" : "none" }}
          >
            <SkipBack className="w-5 h-5 text-white" />
            <span className="text-[9px] text-white/70 font-medium leading-none">10s</span>
          </button>

          {/* Spacer (play flash / paused icon lives here in absolute pos) */}
          <div className="flex-1" />

          {/* +10 s */}
          <button
            onClick={jump(10)}
            aria-label="Forward 10 seconds"
            data-testid="btn-forward"
            className={cn(
              "w-12 h-12 rounded-full flex flex-col items-center justify-center gap-0.5",
              "bg-black/50 border border-white/10 backdrop-blur-sm",
              "hover:bg-white/20 active:scale-90 transition-all",
            )}
            style={{ pointerEvents: showControls ? "auto" : "none" }}
          >
            <SkipForward className="w-5 h-5 text-white" />
            <span className="text-[9px] text-white/70 font-medium leading-none">10s</span>
          </button>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════
          BOTTOM BAR — Play · Time · Seek Bar · Quality (auto-hide)
          ════════════════════════════════════════════════════════════════════ */}
      <div
        className={cn(
          "absolute bottom-0 left-0 right-0 transition-opacity duration-300",
          showControls ? "opacity-100" : "opacity-0",
        )}
        style={{ pointerEvents: tapThroughMode ? "none" : (showControls ? "auto" : "none") }}
      >
        {/* Bottom gradient */}
        <div className="h-20 bg-gradient-to-t from-black/90 via-black/50 to-transparent pointer-events-none" />

        {/* Control bar */}
        <div
          className="bg-black/80 backdrop-blur-sm px-3 py-2.5 flex items-center gap-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Play / Pause */}
          <button
            className="flex-shrink-0 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-colors"
            onClick={togglePlayPause}
            aria-label={isPlaying ? "Pause" : "Play"}
            data-testid="btn-overlay-playpause"
            style={{ pointerEvents: "auto" }}
          >
            {isPlaying
              ? <Pause className="w-4 h-4 text-white fill-white" />
              : <Play  className="w-4 h-4 text-white fill-white ml-0.5" />}
          </button>

          {/* Mute / Unmute — prominent when muted (starts muted on mobile) */}
          <button
            className={cn(
              "flex-shrink-0 w-9 h-9 rounded-full border flex items-center justify-center transition-colors",
              isMuted
                ? "bg-primary/20 border-primary/40 hover:bg-primary/30"
                : "bg-white/10 border-white/10 hover:bg-white/20",
            )}
            onClick={handleMuteToggle}
            aria-label={isMuted ? "Unmute" : "Mute"}
            data-testid="btn-overlay-mute"
            style={{ pointerEvents: "auto" }}
          >
            {isMuted
              ? <VolumeX className="w-4 h-4 text-primary" />
              : <Volume2 className="w-4 h-4 text-white" />}
          </button>

          {/* Time */}
          <span className="text-xs font-mono text-white/60 flex-shrink-0 min-w-[76px]">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>

          {/* Seek bar — Pointer Events drag */}
          <div
            ref={seekBarRef}
            className="flex-1 relative h-5 flex items-center cursor-pointer group/progress touch-none"
            onPointerDown={handleSeekPointerDown}
            onPointerMove={handleSeekPointerMove}
            onPointerUp={handleSeekPointerUp}
            onPointerCancel={handleSeekPointerUp}
            data-testid="progress-bar"
            style={{ pointerEvents: "auto" }}
          >
            {/* Track */}
            <div className="absolute inset-x-0 h-1.5 rounded-full bg-white/20 top-1/2 -translate-y-1/2">
              {/* Buffered */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-white/30 transition-all duration-500"
                style={{ width: `${buffered * 100}%` }}
              />
              {/* Played */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-primary transition-all duration-150"
                style={{ width: `${displayProgress * 100}%` }}
              />
            </div>
            {/* Scrubber thumb — always visible while dragging, hover on desktop */}
            <div
              className={cn(
                "absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-primary shadow-lg transition-all",
                isDraggingRef.current
                  ? "opacity-100 scale-125"
                  : "opacity-0 group-hover/progress:opacity-100 group-hover/progress:scale-110",
              )}
              style={{ left: `${displayProgress * 100}%` }}
            />
          </div>

          {/* Bandwidth badge */}
          {bandwidthLabel && (
            <span className="hidden sm:block text-[10px] font-mono text-white/25 flex-shrink-0">
              {bandwidthLabel}
            </span>
          )}

          {/* Quality selector */}
          <div className="flex-shrink-0" style={{ pointerEvents: "auto" }}>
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

      {/* ── Share copied toast ─────────────────────────────────────────────── */}
      {shareCopied && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/80 border border-white/10 backdrop-blur-sm text-xs text-white/90">
            <Check className="w-3 h-3 text-green-400" />
            Link copied to clipboard
          </div>
        </div>
      )}

      {/* ── Favourites toast ───────────────────────────────────────────────── */}
      {savedFav && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/20 border border-primary/30 backdrop-blur-sm text-xs text-primary">
            <BookmarkCheck className="w-3 h-3" />
            Saved to Favourites
          </div>
        </div>
      )}
    </div>
  );
}
