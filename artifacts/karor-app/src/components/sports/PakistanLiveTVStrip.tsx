/**
 * PakistanLiveTVStrip — Home Feed Pakistan Live TV section
 *
 * Fetches all Pakistani channels from /api/sports/channels?country=PK and
 * renders a horizontally scrollable strip of channel cards on the home page.
 *
 * Architecture (Zero-Load):
 *   - No streams are hosted. All feeds are:
 *     a) Official Pakistani broadcaster HLS URLs (PTV, ARY, Geo CDNs)
 *     b) Alkass/KSA/Bahrain HLS as always-on backup feeds
 *   - Player uses HLS.js for HLS streams → YouTube iframe fallback
 *   - Link patrol bot auto-swaps to next feed within seconds if primary drops
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { useVideoWatchdog } from "@/hooks/useVideoWatchdog";
import { motion, AnimatePresence } from "framer-motion";
import { Tv2, X, ChevronRight, Signal, Loader2, AlertCircle, RefreshCw } from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────

interface PKChannel {
  id:              string;
  name:            string;
  sport:           string;
  country:         string;
  flag:            string;
  description:     string;
  isLive:          boolean;
  viewers:         number;
  tags:            string[];
  healthStatus:    string;
  activeFeedId:    string;
  activeFeedLabel: string;
  feedCount:       number;
  logoUrl?:        string;
}

interface ChannelDetail {
  id:              string;
  name:            string;
  activeFeedId:    string;
  activeFeedIndex: number;
  activeFeedLabel: string;
  feeds: {
    streamUrl?:      string;
    youtubeVideoId?: string;
    label:           string;
    source:          string;
    isActive:        boolean;
  }[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");

function buildUrl(path: string) { return `${BASE}${path}`; }

function formatViewers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${Math.floor(n / 1_000)}K`;
  return String(n);
}

const SPORT_COLOR: Record<string, string> = {
  cricket:     "from-emerald-600/30 to-emerald-800/20 border-emerald-500/25",
  news:        "from-blue-600/30 to-blue-800/20 border-blue-500/25",
  general:     "from-purple-600/30 to-purple-800/20 border-purple-500/25",
  entertainment: "from-fuchsia-600/30 to-fuchsia-800/20 border-fuchsia-500/25",
};
const SPORT_EMOJI: Record<string, string> = {
  cricket: "🏏", news: "📰", general: "📺", entertainment: "🎭", football: "⚽",
};

// ── Player (HLS.js → YouTube fallback) ────────────────────────────────────────

function PKPlayer({ channel, onClose }: { channel: ChannelDetail; onClose: () => void }) {
  const videoRef    = useRef<HTMLVideoElement>(null);
  const [feedIdx, setFeedIdx]     = useState(0);
  const [loading, setLoading]     = useState(true);
  const [errored, setErrored]     = useState(false);

  const feeds = channel.feeds;
  const feed  = feeds[feedIdx];

  const nextFeed = useCallback(() => {
    if (feedIdx + 1 < feeds.length) {
      setFeedIdx((i) => i + 1);
      setErrored(false);
      setLoading(true);
    } else {
      setErrored(true);
      setLoading(false);
    }
  }, [feedIdx, feeds.length]);

  // Stall watchdog — if HLS currentTime stops advancing for 5s while playing,
  // silently switch to the next feed without showing any error to the user.
  useVideoWatchdog(videoRef, {
    onStall:  nextFeed,
    enabled:  !errored && !loading && !!feed?.streamUrl,
  });

  // HLS.js for HLS feeds
  useEffect(() => {
    if (!feed?.streamUrl) { setLoading(false); return; }
    const vid = videoRef.current;
    if (!vid) return;

    let destroyed = false;
    // Store HLS instance outside the promise so the cleanup can destroy it
    let hlsRef: { destroy(): void } | null = null;
    setLoading(true);
    setErrored(false);

    void import("hls.js").then(({ default: Hls }) => {
      if (destroyed) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ enableWorker: false, lowLatencyMode: true });
        hlsRef = hls;
        hls.loadSource(feed.streamUrl!);
        hls.attachMedia(vid);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (destroyed) return;
          setLoading(false);
          vid.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) nextFeed();
        });
      } else if (vid.canPlayType("application/vnd.apple.mpegurl")) {
        vid.src = feed.streamUrl!;
        vid.addEventListener("loadedmetadata", () => { setLoading(false); vid.play().catch(() => {}); });
        vid.addEventListener("error", nextFeed);
      } else {
        nextFeed();
      }
    });

    return () => {
      destroyed = true;
      hlsRef?.destroy();
    };
  }, [feed?.streamUrl, nextFeed]);

  // Timeout: if HLS stalls for 10s try next feed
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(nextFeed, 10_000);
    return () => clearTimeout(t);
  }, [feedIdx, loading, nextFeed]);

  const ytId = feed?.youtubeVideoId;
  const embedUrl = ytId
    ? `https://www.youtube.com/embed/${ytId}?autoplay=1&controls=1&rel=0&modestbranding=1`
    : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ scale: 0.95, y: 16 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 16 }}
        className="relative w-full max-w-3xl bg-zinc-900 rounded-2xl overflow-hidden border border-white/10 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/8 bg-black/40">
          <span className="text-xl">🇵🇰</span>
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm leading-tight truncate">{channel.name}</p>
            <p className="text-white/35 text-[10px] truncate">{feed?.source ?? feed?.label}</p>
          </div>
          {feeds.length > 1 && (
            <button
              onClick={nextFeed}
              disabled={feedIdx + 1 >= feeds.length}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/6 border border-white/10 text-white/50 hover:text-white text-[10px] font-medium transition-all disabled:opacity-30"
            >
              <RefreshCw className="w-3 h-3" />
              Next feed ({feedIdx + 1}/{feeds.length})
            </button>
          )}
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-white/40 hover:text-white transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Player */}
        <div className="relative bg-black" style={{ aspectRatio: "16/9" }}>
          {errored ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/30">
              <AlertCircle className="w-10 h-10 opacity-40" />
              <p className="text-sm font-semibold">All feeds offline</p>
              <p className="text-xs">This channel may not be broadcasting right now</p>
            </div>
          ) : feed?.streamUrl ? (
            <>
              {loading && (
                <div className="absolute inset-0 flex items-center justify-center z-10 bg-black">
                  <Loader2 className="w-8 h-8 text-white/40 animate-spin" />
                </div>
              )}
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                playsInline
                muted={false}
              />
            </>
          ) : embedUrl ? (
            <iframe
              src={embedUrl}
              className="w-full h-full"
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-white/30 animate-spin" />
            </div>
          )}
        </div>

        {/* Feed selector */}
        {feeds.length > 1 && (
          <div className="flex gap-1.5 px-4 py-2.5 overflow-x-auto scrollbar-none border-t border-white/6 bg-black/30">
            {feeds.map((f, i) => (
              <button
                key={i}
                onClick={() => { setFeedIdx(i); setErrored(false); setLoading(true); }}
                className={cn(
                  "flex-shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-all",
                  i === feedIdx
                    ? "bg-primary/20 border-primary/40 text-primary"
                    : "bg-white/4 border-white/8 text-white/40 hover:text-white hover:bg-white/8",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

// ── Channel card ──────────────────────────────────────────────────────────────

function PKChannelCard({ channel, onClick }: { channel: PKChannel; onClick: () => void }) {
  const gradClass = SPORT_COLOR[channel.sport] ?? "from-zinc-700/30 to-zinc-900/20 border-white/10";
  const emoji     = SPORT_EMOJI[channel.sport] ?? "📺";

  return (
    <motion.button
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className={cn(
        "flex-shrink-0 w-40 rounded-2xl border bg-gradient-to-br p-3 text-left transition-all cursor-pointer",
        gradClass,
      )}
    >
      {/* Logo / flag + name */}
      <div className="flex items-center gap-1.5 mb-2">
        {channel.logoUrl ? (
          <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/8 flex items-center justify-center overflow-hidden flex-shrink-0">
            <img
              src={channel.logoUrl}
              alt={channel.name}
              className="w-6 h-6 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                const p = e.currentTarget.parentElement;
                if (p) p.innerHTML = `<span class="text-sm leading-none">🇵🇰</span>`;
              }}
            />
          </div>
        ) : (
          <span className="text-lg leading-none">🇵🇰</span>
        )}
        <span className="text-white font-bold text-xs leading-tight line-clamp-2">{channel.name}</span>
      </div>

      {/* Category badge */}
      <div className="flex items-center gap-1 mb-2">
        <span className="text-[10px]">{emoji}</span>
        <span className="text-white/40 text-[9px] capitalize">{channel.sport}</span>
        {channel.isLive && (
          <span className="ml-auto flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/30 text-red-400 text-[8px] font-bold">
            <span className="w-1 h-1 rounded-full bg-red-500 animate-pulse" />
            LIVE
          </span>
        )}
      </div>

      {/* Viewer count */}
      <div className="flex items-center justify-between">
        <span className="text-white/25 text-[9px]">
          <Signal className="w-2.5 h-2.5 inline mr-0.5" />
          {formatViewers(channel.viewers)}
        </span>
        <span className="text-[9px] text-white/25">{channel.feedCount} feeds</span>
      </div>

      {/* Play indicator */}
      <div className="mt-2 flex items-center gap-1 text-[9px] text-primary/70 font-semibold">
        Watch Live <ChevronRight className="w-2.5 h-2.5" />
      </div>
    </motion.button>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

export function PakistanLiveTVStrip() {
  const [channels, setChannels] = useState<PKChannel[]>([]);
  const [loaded, setLoaded]     = useState(false);
  const [playing, setPlaying]   = useState<ChannelDetail | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const fetchChannels = useCallback(async () => {
    try {
      const res  = await fetch(buildUrl("/api/sports/channels?country=PK"));
      if (!res.ok) return;
      const data = await res.json() as { items: PKChannel[] };
      setChannels(data.items ?? []);
    } catch {
      // Non-fatal — strip stays hidden
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    fetchChannels();
  }, [fetchChannels]);

  const handlePlay = useCallback(async (ch: PKChannel) => {
    setLoadingId(ch.id);
    try {
      const res  = await fetch(buildUrl(`/api/sports/channels/${ch.id}`));
      if (!res.ok) throw new Error(`${res.status}`);
      const data = await res.json() as ChannelDetail;
      setPlaying(data);
    } catch {
      // Fallback: construct a minimal detail from the card data
      setPlaying({
        id: ch.id,
        name: ch.name,
        activeFeedId: ch.activeFeedId,
        activeFeedIndex: 0,
        activeFeedLabel: ch.activeFeedLabel,
        feeds: [{
          youtubeVideoId: ch.activeFeedId,
          label: ch.activeFeedLabel,
          source: ch.name,
          isActive: true,
        }],
      });
    } finally {
      setLoadingId(null);
    }
  }, []);

  if (!loaded || channels.length === 0) return null;

  // Sort: sports first, then news, then general
  const ORDER: Record<string, number> = { cricket: 0, football: 1, news: 2, general: 3 };
  const sorted = [...channels].sort((a, b) =>
    (ORDER[a.sport] ?? 9) - (ORDER[b.sport] ?? 9)
  );

  return (
    <>
      <div className="mb-5">
        {/* Header */}
        <div className="flex items-center gap-2 mb-3">
          <Tv2 className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white tracking-wide uppercase">🇵🇰 Pakistan Live TV</h3>
          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-[10px] font-bold ml-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {channels.filter((c) => c.isLive).length} ON AIR
          </div>
          <Link
            href="/sports?tab=pakistan"
            className="ml-auto flex items-center gap-1 text-white/25 hover:text-white/60 text-[10px] font-medium transition-colors"
          >
            See all {channels.length} channels <ChevronRight className="w-3 h-3" />
          </Link>
        </div>

        {/* Horizontal scroll strip */}
        <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
          {sorted.map((ch) => (
            <div key={ch.id} className="relative flex-shrink-0">
              <PKChannelCard
                channel={ch}
                onClick={() => handlePlay(ch)}
              />
              {loadingId === ch.id && (
                <div className="absolute inset-0 rounded-2xl bg-black/60 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-white/60 animate-spin" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Player modal */}
      <AnimatePresence>
        {playing && (
          <PKPlayer
            key={playing.id}
            channel={playing}
            onClose={() => setPlaying(null)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
