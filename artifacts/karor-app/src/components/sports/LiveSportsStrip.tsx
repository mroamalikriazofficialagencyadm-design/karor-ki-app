/**
 * LiveSportsStrip — Home Feed Live Sports Intelligence Injector
 *
 * Polls /api/sports/live every 30 seconds and renders a horizontal strip of
 * live + pre-match cards at the top of the home feed.
 *
 * Multi-Source Failover Player:
 *   When a card is tapped, SportsPlayer opens and loads the channel's active
 *   YouTube feed. On playback error it automatically advances to the next
 *   backup feed (up to 3-5 feeds per channel) without user intervention.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Trophy, X, ChevronRight, Users, Wifi, AlertCircle, Loader2, RefreshCw } from "lucide-react";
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
    youtubeVideoId: string;
    label:          string;
    source:         string;
    isActive:       boolean;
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
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(false);
  const [switching, setSwitching] = useState(false);
  const iframeRef                 = useRef<HTMLIFrameElement>(null);
  const failoverTimer             = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fetch channel detail (feeds array)
  useEffect(() => {
    fetch(buildApiUrl(`/sports/channels/${channelId}`))
      .then((r) => r.json())
      .then((d: ChannelDetail) => {
        setChannel(d);
        setFeedIdx(d.activeFeedIndex);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  }, [channelId]);

  // Auto-failover: if the iframe fires an error event we advance the feed index
  const advanceFeed = useCallback(() => {
    if (!channel) return;
    const next = feedIdx + 1;
    if (next < channel.feeds.length) {
      setSwitching(true);
      setTimeout(() => {
        setFeedIdx(next);
        setSwitching(false);
        setError(false);
      }, 800);
    } else {
      setError(true);
    }
  }, [channel, feedIdx]);

  // Clear any pending failover timer on unmount
  useEffect(() => () => {
    if (failoverTimer.current) clearTimeout(failoverTimer.current);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  const activeFeed = channel?.feeds[feedIdx];
  const ytSrc = activeFeed
    ? `https://www.youtube.com/embed/${activeFeed.youtubeVideoId}?autoplay=1&controls=1&rel=0&modestbranding=1`
    : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-sm p-3 sm:p-6"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.92, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.92, y: 16 }}
        transition={{ type: "spring", damping: 22, stiffness: 280 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl overflow-hidden border border-white/10 bg-[#0a0a0a] shadow-2xl"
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
          <button
            onClick={onClose}
            className="ml-1 text-white/30 hover:text-white transition-colors"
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

        {/* Player */}
        <div className="relative aspect-video bg-black">
          {(loading || switching) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-10">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
              <p className="text-white/50 text-sm">
                {switching ? "Switching to backup feed…" : "Loading stream…"}
              </p>
            </div>
          )}
          {error && !switching && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 z-10">
              <AlertCircle className="w-10 h-10 text-white/30" />
              <p className="text-white/50 text-sm">All feeds exhausted</p>
              <button
                onClick={() => { setFeedIdx(0); setError(false); }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary/20 border border-primary/30 text-primary text-sm hover:bg-primary/30 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />Retry Primary
              </button>
            </div>
          )}
          {ytSrc && !error && (
            <iframe
              ref={iframeRef}
              key={ytSrc}
              src={ytSrc}
              className={cn("w-full h-full", (loading || switching) && "opacity-0")}
              allow="autoplay; encrypted-media; fullscreen"
              allowFullScreen
              onLoad={() => setLoading(false)}
              onError={advanceFeed}
            />
          )}
          {/* Transparent overlay to prevent click-through to YouTube */}
          <div className="absolute inset-0 pointer-events-none" />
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
                  onClick={() => { setFeedIdx(i); setError(false); }}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border",
                    i === feedIdx
                      ? "border-primary/50 bg-primary/15 text-primary"
                      : "border-white/10 bg-white/4 text-white/40 hover:text-white hover:bg-white/8",
                  )}
                >
                  {i === feedIdx && <Wifi className="w-3 h-3 animate-pulse" />}
                  {f.label}
                </button>
              ))}
              <button
                onClick={advanceFeed}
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
      setMatches(data.matches ?? []);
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
