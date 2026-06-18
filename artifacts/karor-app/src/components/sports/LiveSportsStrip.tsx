/**
 * LiveSportsStrip — Home Feed Live Sports Intelligence Injector
 *
 * Polls /api/sports/live every 30 seconds and renders a horizontal strip of
 * live + pre-match cards at the top of the home feed.
 *
 * Multi-Source Failover Player:
 *   Primary feeds use HLS streams (same engine as Free TV) via <video> + HLS.js.
 *   These are 24/7 IPTV sports channels — always playing, no API key needed.
 *   Tertiary YouTube feeds kick in if all HLS feeds fail.
 *   On any error the player auto-advances to the next feed without user action.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Trophy, X, ChevronRight, Users, Wifi, AlertCircle, Loader2, RefreshCw, Maximize2, Minimize2, Download } from "lucide-react";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface LiveMatch {
  id:          string;
  sport:       string;
  title:       string;
  homeTeam:    string;
  awayTeam:    string;
  homeFlag:    string;
  awayFlag:    string;
  competition: string;
  scheduledAt: string;
  status:      "live" | "pre_match" | "upcoming" | "finished";
  scoreHome:   number | null;
  scoreAway:   number | null;
  matchMinute: number | null;
  viewers:     number;
  channelId:   string | null;
  legalSource: string;
}

interface ChannelDetail {
  id:              string;
  name:            string;
  activeFeedId:    string;
  activeFeedIndex: number;
  activeFeedLabel: string;
  feeds: {
    streamUrl?:      string;   // HLS/MPEG-TS — primary, plays via <video> + HLS.js
    youtubeVideoId?: string;   // YouTube channel or video ID — tertiary fallback
    label:           string;
    source:          string;
    isActive:        boolean;
  }[];
  healthStatus: string;
  swapCount:    number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildApiUrl(path: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  return `${base}/api${path}`;
}

function formatViewers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${Math.floor(n / 1_000)}K`;
  return String(n);
}

const SPORT_EMOJI: Record<string, string> = {
  cricket:    "🏏",
  football:   "⚽",
  basketball: "🏀",
  tennis:     "🎾",
  boxing:     "🥊",
  athletics:  "🏃",
  kabaddi:    "🤸",
  mixed:      "🏆",
};

// ── Sports Player Modal ───────────────────────────────────────────────────────

function SportsPlayer({
  channelId,
  match,
  onClose,
}: {
  channelId: string;
  match:     LiveMatch;
  onClose:   () => void;
}) {
  const [channel, setChannel]     = useState<ChannelDetail | null>(null);
  const [feedIdx, setFeedIdx]     = useState(0);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState(false);
  const [switching, setSwitching]   = useState(false);
  const [offlineReason, setOfflineReason] = useState<string>("All feeds exhausted");
  const [isFullscreen, setIsFullscreen]   = useState(false);
  const iframeRef   = useRef<HTMLIFrameElement>(null);
  const videoRef    = useRef<HTMLVideoElement>(null);
  const playerRef   = useRef<HTMLDivElement>(null);   // root div for native fullscreen
  // hlsRef holds the active HLS.js instance so we can destroy it on cleanup
  const hlsRef      = useRef<{ destroy(): void } | null>(null);
  // Use refs so postMessage / HLS callbacks always read fresh values
  const feedIdxRef  = useRef(0);
  const channelRef  = useRef<ChannelDetail | null>(null);
  const timeoutRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playingRef  = useRef(false);

  const clearAutoTimeout = useCallback(() => {
    if (timeoutRef.current) { clearTimeout(timeoutRef.current); timeoutRef.current = null; }
  }, []);

  // Arm a fresh N-second watchdog for the current feed.
  // Uses timeoutRef directly so advanceFeed can call it without a circular dep.
  const armWatchdog = useCallback((ms: number, reason: string, advance: () => void) => {
    clearAutoTimeout();
    timeoutRef.current = setTimeout(() => {
      if (!playingRef.current) advance();
    }, ms);
    void reason; // captured by advance closure
  }, [clearAutoTimeout]);

  // Advance to next feed (ref-safe — no stale closure).
  // Re-arms a watchdog for the new feed automatically.
  const advanceFeed = useCallback((reason = "Feed unavailable") => {
    clearAutoTimeout();
    const ch   = channelRef.current;
    const next = feedIdxRef.current + 1;
    if (ch && next < ch.feeds.length) {
      setSwitching(true);
      setTimeout(() => {
        feedIdxRef.current = next;
        setFeedIdx(next);
        setSwitching(false);
        setError(false);
        playingRef.current = false;
        // ↓ Re-arm watchdog for backup feed — catches channels stuck on "unavailable"
        timeoutRef.current = setTimeout(() => {
          if (!playingRef.current) advanceFeed("Backup feed also unavailable");
        }, 10_000);
      }, 600);
    } else {
      setOfflineReason(reason);
      setError(true);
    }
  }, [clearAutoTimeout]);

  // Arm the initial 10 s watchdog (used on first channel load and manual selection)
  const armTimeout = useCallback(() => {
    armWatchdog(10_000, "Stream not responding", () =>
      advanceFeed("Channel not currently streaming live"),
    );
  }, [armWatchdog, advanceFeed]);

  // Fetch channel detail (feeds array)
  useEffect(() => {
    fetch(buildApiUrl(`/sports/channels/${channelId}`))
      .then((r) => r.json())
      .then((d: ChannelDetail) => {
        channelRef.current  = d;
        feedIdxRef.current  = d.activeFeedIndex;
        setChannel(d);
        setFeedIdx(d.activeFeedIndex);
        setLoading(false);
        armTimeout();
      })
      .catch(() => {
        setOfflineReason("Could not reach stream server");
        setError(true);
        setLoading(false);
      });
    return clearAutoTimeout;
  }, [channelId, armTimeout, clearAutoTimeout]);

  // YouTube IFrame API postMessage error detection.
  //
  // YouTube sends these events from https://www.youtube.com when enablejsapi=1:
  //   onError         — explicit player error (codes 2/5/100/101/150)
  //   onStateChange   — player state changed:
  //     -1 = unstarted (player init OR live_stream channel offline — give 5 s)
  //      0 = ended
  //      1 = playing  ✅ disarm all timers
  //      2 = paused
  //      3 = buffering (trying to load — extend timer to 8 s)
  //      5 = video cued
  //
  // live_stream?channel=UC… when channel is OFFLINE never fires onError.
  // Instead it fires onStateChange: -1 and stays there, or shows YouTube's
  // native "This video is unavailable" UI without any further events.
  // We detect this via the -1 watchdog.
  useEffect(() => {
    function onMsg(e: MessageEvent) {
      if (e.origin !== "https://www.youtube.com") return;
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;

        // ── Explicit errors → immediate advance ──────────────────────────────
        if (data?.event === "onError") {
          const code: number = data.info ?? 0;
          const reason =
            code === 100 ? "Video not found (removed or private)" :
            code === 101 || code === 150 ? "Video restricted — broadcaster blocked embedding" :
            code === 2   ? "Invalid stream ID" :
            "Stream player error";
          advanceFeed(reason);
          return;
        }

        // ── State changes ────────────────────────────────────────────────────
        if (data?.event === "onStateChange") {
          const state: number = data.info;

          if (state === 1) {
            // ✅ Playing — channel is live, stream is healthy
            playingRef.current = true;
            clearAutoTimeout();

          } else if (state === 3) {
            // Buffering — channel IS streaming but still loading.
            // Extend timeout to 8 s; if it doesn't reach state 1 → advance.
            clearAutoTimeout();
            timeoutRef.current = setTimeout(() => {
              if (!playingRef.current)
                advanceFeed("Stream buffering timeout — checking backup");
            }, 8_000);

          } else if (state === -1) {
            // Unstarted — happens on player init AND when live_stream channel is offline.
            // Normal flow: -1 → 3 (buffering) → 1 (playing).
            // Offline flow: -1 → stays -1 forever (YouTube shows "unavailable" UI).
            // Give 5 s from this event; if we don't hit state 3 or 1, advance.
            // We only set the timer if a longer one isn't already running
            // (the initial 10 s armTimeout may already be active).
            if (!timeoutRef.current) {
              timeoutRef.current = setTimeout(() => {
                if (!playingRef.current)
                  advanceFeed("Channel is not currently streaming live");
              }, 5_000);
            }

          } else if (state === 0) {
            // Ended — live stream stopped mid-watch
            advanceFeed("Live stream ended — checking backup");
          }
        }
      } catch { /* ignore non-JSON messages */ }
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [advanceFeed, clearAutoTimeout]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
        if (isFullscreen) { setIsFullscreen(false); return; }
        onClose();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose, isFullscreen]);

  // ── Fullscreen: native video FS on mobile, CSS fallback for iframes ───────────
  useEffect(() => {
    // Sync state when native fullscreen exits (e.g. user presses device Back)
    const onFsChange = () => { if (!document.fullscreenElement) setIsFullscreen(false); };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    // Exit whichever mode is active
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
    if (isFullscreen) { setIsFullscreen(false); return; }

    // Native video fullscreen — works best on Android / iOS
    const vid = videoRef.current;
    if (vid) {
      const iosVid = vid as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
      if (vid.requestFullscreen) {
        vid.requestFullscreen({ navigationUI: "hide" }).catch(() => setIsFullscreen(true));
        return;
      }
      if (iosVid.webkitEnterFullscreen) { iosVid.webkitEnterFullscreen(); return; }
    }

    // Fallback: CSS fullscreen (covers YouTube iframe case)
    setIsFullscreen(true);
  }, [isFullscreen]);

  // ── Download / open stream in external player ─────────────────────────────────
  const activeStreamUrl = channel?.feeds[feedIdx]?.streamUrl;
  const activeYtId      = channel?.feeds[feedIdx]?.youtubeVideoId;
  const handleDownload  = useCallback(() => {
    if (activeStreamUrl) {
      // m3u8 → opens in VLC / browser media player; also lets the OS save the file
      const a = document.createElement("a");
      a.href = activeStreamUrl;
      a.download = `${match.title.replace(/[^a-z0-9]/gi, "_")}.m3u8`;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else if (activeYtId) {
      window.open(`https://www.youtube.com/watch?v=${activeYtId}`, "_blank", "noopener,noreferrer");
    }
  }, [activeStreamUrl, activeYtId, match.title]);

  // ── HLS player — fires when the active feed has an HLS stream URL ────────────
  // Same engine as Free TV (hls.js already installed). Works 24/7 — no API key.
  const activeFeedStreamUrl = channel?.feeds[feedIdx]?.streamUrl;
  useEffect(() => {
    const streamUrl = activeFeedStreamUrl;
    if (!streamUrl) return;

    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    setLoading(true);

    function markPlaying() {
      if (cancelled) return;
      playingRef.current = true;
      clearAutoTimeout();
      setLoading(false);
    }

    const isHls = streamUrl.includes(".m3u8") || streamUrl.includes(".m3u");

    if (isHls && !video.canPlayType("application/vnd.apple.mpegurl")) {
      import("hls.js").then((mod) => {
        if (cancelled) return;
        const Hls = mod.default;
        if (Hls.isSupported()) {
          const hls = new Hls({ maxBufferLength: 30, enableWorker: false });
          hlsRef.current = hls;
          hls.loadSource(streamUrl);
          hls.attachMedia(video);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!cancelled) { video.play().catch(() => {}); markPlaying(); }
          });
          hls.on(Hls.Events.ERROR, (_: unknown, data: { fatal?: boolean }) => {
            if (data.fatal && !cancelled) advanceFeed("IPTV stream error — trying next feed");
          });
        } else {
          // Safari native HLS
          video.src = streamUrl;
          video.play().then(markPlaying).catch(() => advanceFeed("Native HLS failed"));
        }
      });
    } else {
      video.src = streamUrl;
      video.load();
      video.play().then(markPlaying).catch(() => advanceFeed("Stream play failed"));
    }

    return () => {
      cancelled = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
      if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
    };
  }, [activeFeedStreamUrl, advanceFeed, clearAutoTimeout]);

  const activeFeed = channel?.feeds[feedIdx];
  const hasHls     = Boolean(activeFeed?.streamUrl);

  // YouTube embed — only when the feed has no HLS stream URL
  const origin = encodeURIComponent(typeof window !== "undefined" ? window.location.origin : "");
  const ytId   = hasHls ? "" : (activeFeed?.youtubeVideoId ?? "");
  const isChannelEmbed = ytId.startsWith("UC") && ytId.length >= 20;
  const embedBase = isChannelEmbed
    ? `https://www.youtube.com/embed/live_stream?channel=${ytId}`
    : `https://www.youtube.com/embed/${ytId}`;
  const ytSrc = ytId
    ? `${embedBase}&autoplay=1&controls=1&rel=0&modestbranding=1&enablejsapi=1&origin=${origin}`
    : null;

  // YouTube search fallback URL for when all feeds are offline
  const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(match.title + " live stream")}`;
  const ytChannelSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(match.competition + " live " + new Date().getFullYear())}`;

  const manualSelectFeed = useCallback((i: number) => {
    clearAutoTimeout();
    feedIdxRef.current = i;
    setFeedIdx(i);
    setError(false);
    playingRef.current = false;
    armTimeout();
  }, [clearAutoTimeout, armTimeout]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={cn(
        "fixed inset-0 z-50 bg-black/95 backdrop-blur-sm flex",
        isFullscreen ? "items-stretch p-0" : "items-center justify-center p-3 sm:p-6"
      )}
      onClick={isFullscreen ? () => setIsFullscreen(false) : onClose}
    >
      <motion.div
        ref={playerRef}
        initial={{ scale: 0.92, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.92, y: 16 }}
        transition={{ type: "spring", damping: 22, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "w-full overflow-hidden border border-white/10 bg-[#0a0a0a] shadow-2xl",
          isFullscreen
            ? "h-full max-w-none rounded-none border-0 flex flex-col"
            : "max-w-3xl rounded-2xl"
        )}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/8 bg-white/4">
          <span className="text-xl">{SPORT_EMOJI[match.sport] ?? "🏆"}</span>
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-sm truncate">{match.title}</p>
            <p className="text-white/40 text-xs truncate">{match.competition}</p>
          </div>
          {/* LIVE badge */}
          {match.status === "live" && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
              LIVE
              {match.matchMinute != null && (
                <span className="text-red-300 font-normal">{match.matchMinute}′</span>
              )}
            </div>
          )}
          {match.status === "pre_match" && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-yellow-500/15 border border-yellow-500/30 text-yellow-400 text-xs font-bold tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
              STARTING SOON
            </div>
          )}
          {/* Download / open in external player */}
          <button
            onClick={handleDownload}
            title={activeStreamUrl ? "Download stream / Open in VLC" : "Open on YouTube"}
            className="text-white/40 hover:text-white transition-colors p-1"
          >
            <Download className="w-4 h-4" />
          </button>
          {/* Fullscreen toggle */}
          <button
            onClick={toggleFullscreen}
            title={isFullscreen || !!document.fullscreenElement ? "Exit fullscreen" : "Fullscreen"}
            className="text-white/40 hover:text-white transition-colors p-1"
          >
            {isFullscreen || !!document.fullscreenElement
              ? <Minimize2 className="w-4 h-4" />
              : <Maximize2 className="w-4 h-4" />
            }
          </button>
          <button
            onClick={onClose}
            className="text-white/30 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Score bar (for live matches) */}
        {match.status === "live" && match.scoreHome != null && (
          <div className="flex items-center justify-center gap-6 px-4 py-3 bg-white/3 border-b border-white/8">
            <div className="flex items-center gap-2">
              <span className="text-2xl">{match.homeFlag}</span>
              <div className="text-center">
                <p className="text-white font-bold text-sm">{match.homeTeam}</p>
                <p className="text-primary font-black text-2xl leading-tight">{match.scoreHome}</p>
              </div>
            </div>
            <div className="text-white/30 font-bold text-lg">vs</div>
            <div className="flex items-center gap-2">
              <div className="text-center">
                <p className="text-white font-bold text-sm">{match.awayTeam}</p>
                <p className="text-primary font-black text-2xl leading-tight">{match.scoreAway}</p>
              </div>
              <span className="text-2xl">{match.awayFlag}</span>
            </div>
          </div>
        )}

        {/* Player — fills remaining height when fullscreen */}
        <div className={cn("relative bg-black", isFullscreen ? "flex-1 min-h-0" : "aspect-video")}>
          {(loading || switching) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10 bg-black">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
              <p className="text-white/50 text-sm">
                {switching ? "Switching to backup feed…" : "Loading stream…"}
              </p>
            </div>
          )}

          {/* ── Stream Offline fallback ─────────────────────────────────────── */}
          {error && !switching && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 z-10 bg-zinc-950 px-6">
              {/* Icon + status */}
              <div className="flex flex-col items-center gap-2 text-center">
                <div className="w-14 h-14 rounded-full bg-white/6 border border-white/10 flex items-center justify-center">
                  <AlertCircle className="w-7 h-7 text-white/30" />
                </div>
                <p className="text-white font-bold text-base">Stream Offline</p>
                <p className="text-white/35 text-xs max-w-[260px] leading-relaxed">{offlineReason}</p>
              </div>

              {/* Match context — still visible even when stream is offline */}
              <div className="flex items-center gap-3 px-4 py-2 rounded-xl bg-white/4 border border-white/8 text-sm">
                <span className="text-lg">{match.homeFlag}</span>
                <span className="text-white/60 text-xs">{match.homeTeam}</span>
                <span className="text-white/20 text-xs">vs</span>
                <span className="text-white/60 text-xs">{match.awayTeam}</span>
                <span className="text-lg">{match.awayFlag}</span>
              </div>

              {/* Action buttons */}
              <div className="flex flex-col gap-2 w-full max-w-[280px]">
                <button
                  onClick={() => {
                    feedIdxRef.current = 0;
                    setFeedIdx(0);
                    setError(false);
                    playingRef.current = false;
                    armTimeout();
                  }}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary/20 border border-primary/30 text-primary text-sm font-semibold hover:bg-primary/30 transition-colors"
                >
                  <RefreshCw className="w-4 h-4" />
                  Retry All Feeds
                </button>
                <a
                  href={ytSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600/15 border border-red-500/25 text-red-400 text-sm font-semibold hover:bg-red-600/25 transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                  </svg>
                  Search on YouTube
                </a>
                <a
                  href={ytChannelSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/8 text-white/40 text-xs hover:text-white hover:bg-white/10 transition-colors"
                >
                  Search "{match.competition}" streams
                </a>
              </div>

              <p className="text-white/20 text-[10px] text-center max-w-[260px]">
                Broadcaster streams during official match hours only.
                Our bots auto-detect when it goes live.
              </p>
            </div>
          )}

          {/* ── HLS Video Player (IPTV streams — always live, 24/7) ─────────── */}
          {hasHls && !error && (
            <video
              ref={videoRef}
              className={cn("w-full h-full object-contain bg-black", (loading || switching) && "opacity-0")}
              autoPlay
              playsInline
              muted={false}
              onCanPlay={() => { setLoading(false); }}
              onError={() => advanceFeed("Video stream error")}
            />
          )}

          {/* ── YouTube iFrame Player (tertiary fallback) ─────────────────── */}
          {!hasHls && ytSrc && !error && (
            <iframe
              ref={iframeRef}
              key={ytSrc}
              src={ytSrc}
              className={cn("w-full h-full", (loading || switching) && "opacity-0")}
              allow="autoplay; encrypted-media; fullscreen"
              allowFullScreen
              onLoad={() => setLoading(false)}
              onError={() => advanceFeed("Iframe network error")}
            />
          )}
          {/* Transparent overlay — prevents accidental click-through */}
          {!error && <div className="absolute inset-0 pointer-events-none" />}
        </div>

        {/* Feed selector */}
        {channel && channel.feeds.length > 1 && (
          <div className="px-4 py-3 border-t border-white/8 bg-white/3">
            <p className="text-white/30 text-[10px] uppercase tracking-wider mb-2">
              Multi-Source Failover — {channel.feeds.length} feeds
            </p>
            <div className="flex gap-2 flex-wrap">
              {channel.feeds.map((f, i) => (
                <button
                  key={i}
                  onClick={() => manualSelectFeed(i)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border",
                    i === feedIdx
                      ? "border-primary/50 bg-primary/15 text-primary"
                      : "border-white/10 bg-white/4 text-white/40 hover:text-white hover:bg-white/8",
                  )}
                >
                  {i === feedIdx && !error && <Wifi className="w-3 h-3 animate-pulse" />}
                  {f.label}
                </button>
              ))}
              <button
                onClick={() => advanceFeed()}
                className="ml-auto flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs border border-white/8 text-white/30 hover:text-white hover:bg-white/8 transition-all"
              >
                <ChevronRight className="w-3 h-3" />Next Feed
              </button>
            </div>
            <p className="text-white/20 text-[10px] mt-2 truncate">{activeFeed?.source}</p>
          </div>
        )}

        {/* Legal footer */}
        <div className="px-4 py-2 border-t border-white/6 bg-white/2">
          <p className="text-white/20 text-[10px] truncate">
            ✅ AdMob safe · {match.legalSource}
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Match Card ────────────────────────────────────────────────────────────────

function MatchCard({
  match,
  onClick,
}: {
  match:   LiveMatch;
  onClick: () => void;
}) {
  const isLive    = match.status === "live";
  const isPreMatch = match.status === "pre_match";
  const emoji     = SPORT_EMOJI[match.sport] ?? "🏆";

  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className={cn(
        "flex-shrink-0 w-64 sm:w-72 rounded-2xl border p-3.5 text-left transition-all",
        isLive
          ? "border-red-500/30 bg-red-500/8 hover:bg-red-500/12"
          : isPreMatch
            ? "border-yellow-500/30 bg-yellow-500/8 hover:bg-yellow-500/12"
            : "border-white/10 bg-white/4 hover:bg-white/8",
      )}
    >
      {/* Header row */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-1.5">
          <span className="text-lg">{emoji}</span>
          <span className="text-white/40 text-xs truncate max-w-[110px]">{match.competition}</span>
        </div>
        {isLive ? (
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/30 text-red-400 text-[10px] font-bold tracking-wide">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
            LIVE
            {match.matchMinute != null && <span className="ml-0.5 font-normal">{match.matchMinute}′</span>}
          </div>
        ) : isPreMatch ? (
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-yellow-500/20 border border-yellow-500/30 text-yellow-400 text-[10px] font-bold tracking-wide">
            <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
            SOON
          </div>
        ) : null}
      </div>

      {/* Teams */}
      <div className="flex items-center gap-2 mb-2">
        <span className="text-2xl">{match.homeFlag}</span>
        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-sm truncate">{match.homeTeam}</p>
          {isLive && match.scoreHome != null && (
            <p className="text-primary font-black text-lg leading-tight">{match.scoreHome}</p>
          )}
        </div>
        <span className="text-white/30 text-xs font-bold">vs</span>
        <div className="flex-1 min-w-0 text-right">
          <p className="text-white font-semibold text-sm truncate">{match.awayTeam}</p>
          {isLive && match.scoreAway != null && (
            <p className="text-primary font-black text-lg leading-tight">{match.scoreAway}</p>
          )}
        </div>
        <span className="text-2xl">{match.awayFlag}</span>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between">
        {isLive && match.viewers > 0 ? (
          <span className="flex items-center gap-1 text-[10px] text-white/30">
            <Users className="w-3 h-3" />
            {formatViewers(match.viewers)} watching
          </span>
        ) : (
          <span className="text-[10px] text-white/25">{match.sport}</span>
        )}
        <span className="text-[10px] text-primary/60 font-medium">Watch →</span>
      </div>
    </motion.button>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export function LiveSportsStrip() {
  const [matches, setMatches]   = useState<LiveMatch[]>([]);
  const [playing, setPlaying]   = useState<LiveMatch | null>(null);
  const [loaded, setLoaded]     = useState(false);

  const fetchMatches = useCallback(async () => {
    try {
      const res = await fetch(buildApiUrl("/sports/live"));
      if (!res.ok) return;
      const data = await res.json() as { matches: LiveMatch[]; total: number };
      // Deduplicate by match ID — safety net against any duplicate entries
      const seen = new Map<string, LiveMatch>();
      for (const m of (data.matches ?? [])) seen.set(m.id, m);
      setMatches([...seen.values()]);
    } catch {
      // Non-fatal — strip simply stays hidden
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    fetchMatches();
    const t = setInterval(fetchMatches, 15_000); // refresh every 15 s (aggressive mode)
    return () => clearInterval(t);
  }, [fetchMatches]);

  // Hide if no live or pre-match content
  if (!loaded || matches.length === 0) return null;

  return (
    <>
      <div className="mb-5">
        {/* Section header */}
        <div className="flex items-center gap-2 mb-3">
          <Trophy className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-bold text-white tracking-wide uppercase">Live Sports</h3>
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/25 text-red-400 text-[10px] font-bold ml-1">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
            {matches.filter((m) => m.status === "live").length} LIVE NOW
          </div>
          <span className="ml-auto text-white/20 text-[10px]">
            {matches.length} match{matches.length !== 1 ? "es" : ""}
          </span>
        </div>

        {/* Horizontal scroll */}
        <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
          {matches.map((match) => (
            <MatchCard
              key={match.id}
              match={match}
              onClick={() => setPlaying(match)}
            />
          ))}
        </div>
      </div>

      {/* Player modal */}
      <AnimatePresence>
        {playing && playing.channelId && (
          <SportsPlayer
            key={playing.id}
            channelId={playing.channelId}
            match={playing}
            onClose={() => setPlaying(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
