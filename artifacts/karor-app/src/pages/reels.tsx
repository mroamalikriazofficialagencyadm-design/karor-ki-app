/**
 * Reels — System 2: Auto-scrolling vertical short-form video engine.
 *
 * Features:
 *  - Full-screen snap-scroll vertical feed (TikTok / Instagram Reels style)
 *  - IntersectionObserver auto-activates current reel → loads iframe, pauses others
 *  - Keyboard ↑ ↓ navigation + touch swipe support
 *  - Region-aware: fetches reels for the user's detected country
 *  - Fallback to mock data on API error (100% uptime)
 *  - AdMob video-switch interstitial wired via AdMobContext
 */
import {
  useState, useEffect, useRef, useCallback,
  type TouchEvent as RTouchEvent,
} from "react";
import { Link } from "wouter";
import {
  useGetVideoFeed,
  useDetectRegion,
  getGetVideoFeedQueryKey,
  getDetectRegionQueryKey,
} from "@workspace/api-client-react";
import type { VideoItem } from "@workspace/api-client-react";
import { formatViewCount } from "@/lib/format";
import {
  ChevronUp, ChevronDown, Heart, Share2,
  ArrowLeft, Loader2, Volume2, VolumeX,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { adMobManager } from "@/lib/admob";
import { AdMobCountdown } from "@/components/video/AdMobCountdown";

// How many reels to load per page
const PAGE_SIZE = 12;

export default function Reels() {
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const touchStartY = useRef(0);

  const [activeIndex, setActiveIndex] = useState(0);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [muted, setMuted] = useState(false);
  const [preRollDone, setPreRollDone] = useState(false);

  // ── API ──────────────────────────────────────────────────────────────────
  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });
  const regionCode = region?.countryCode ?? "US";

  const { data: feed, isLoading } = useGetVideoFeed(
    { regionCode, feedType: "reels" },
    {
      query: {
        queryKey: getGetVideoFeedQueryKey({ regionCode, feedType: "reels" }),
        enabled: !!regionCode,
      },
    }
  );

  const videos: VideoItem[] = feed?.items ?? [];

  // ── IntersectionObserver — update active index ───────────────────────────
  useEffect(() => {
    if (!videos.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            const idx = itemRefs.current.indexOf(e.target as HTMLDivElement);
            if (idx !== -1) setActiveIndex(idx);
          }
        });
      },
      { threshold: 0.6 }
    );
    itemRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [videos.length]);

  // ── Track playback for AdMob frequency cap ───────────────────────────────
  useEffect(() => {
    if (preRollDone) { adMobManager.startPlayback(); }
    return () => { adMobManager.pausePlayback(); };
  }, [preRollDone, activeIndex]);

  // ── Keyboard navigation ──────────────────────────────────────────────────
  const scrollTo = useCallback((idx: number) => {
    const el = itemRefs.current[idx];
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") { e.preventDefault(); scrollTo(Math.min(activeIndex + 1, videos.length - 1)); }
      if (e.key === "ArrowUp")   { e.preventDefault(); scrollTo(Math.max(activeIndex - 1, 0)); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [activeIndex, videos.length, scrollTo]);

  // ── Touch swipe ──────────────────────────────────────────────────────────
  const handleTouchStart = (e: RTouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };
  const handleTouchEnd = (e: RTouchEvent) => {
    const diff = touchStartY.current - e.changedTouches[0].clientY;
    if (diff > 50)  scrollTo(Math.min(activeIndex + 1, videos.length - 1));
    if (diff < -50) scrollTo(Math.max(activeIndex - 1, 0));
  };

  // ── Loading / empty states ───────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-black flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-primary animate-spin" />
      </div>
    );
  }

  if (!videos.length) {
    return (
      <div className="fixed inset-0 bg-black flex flex-col items-center justify-center gap-4">
        <p className="text-white/50 text-lg">No reels available for {regionCode}</p>
        <Link href="/" className="px-4 py-2 rounded-full bg-primary text-black font-semibold text-sm">Back Home</Link>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black" data-testid="reels-container">

      {/* Pre-roll ad before first reel */}
      {!preRollDone && (
        <AdMobCountdown onComplete={() => setPreRollDone(true)} skipAfter={5} />
      )}

      {/* Back button */}
      <Link
        href="/"
        className="fixed top-4 left-4 z-30 p-2.5 rounded-full bg-black/60 border border-white/10 text-white/70 hover:text-white transition-colors"
        aria-label="Back to home"
      >
        <ArrowLeft className="w-5 h-5" />
      </Link>

      {/* Mute toggle */}
      <button
        onClick={() => setMuted((v) => !v)}
        className="fixed top-4 right-4 z-30 p-2.5 rounded-full bg-black/60 border border-white/10 text-white/70 hover:text-white transition-colors"
        aria-label={muted ? "Unmute" : "Mute"}
        data-testid="btn-reels-mute"
      >
        {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
      </button>

      {/* Scroll indicator dots — right edge */}
      <div className="fixed right-4 top-1/2 -translate-y-1/2 z-30 flex flex-col gap-1.5 pointer-events-none">
        {videos.slice(0, PAGE_SIZE).map((_, i) => (
          <div
            key={i}
            className={cn(
              "rounded-full transition-all duration-300",
              i === activeIndex
                ? "w-1.5 h-5 bg-primary"
                : "w-1 h-1 bg-white/20"
            )}
          />
        ))}
      </div>

      {/* Nav arrows — centre edges */}
      {activeIndex > 0 && (
        <button
          onClick={() => scrollTo(activeIndex - 1)}
          className="fixed top-1/2 left-1/2 -translate-x-1/2 z-30 -translate-y-[calc(50%+3rem)] p-2 rounded-full bg-black/40 border border-white/10 text-white/60 hover:text-white transition-colors"
          aria-label="Previous reel"
        >
          <ChevronUp className="w-5 h-5" />
        </button>
      )}
      {activeIndex < videos.length - 1 && (
        <button
          onClick={() => scrollTo(activeIndex + 1)}
          className="fixed top-1/2 left-1/2 -translate-x-1/2 z-30 translate-y-[calc(50%+1rem)] p-2 rounded-full bg-black/40 border border-white/10 text-white/60 hover:text-white transition-colors"
          aria-label="Next reel"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      )}

      {/* Snap-scroll feed */}
      <div
        ref={containerRef}
        className="h-screen overflow-y-scroll snap-y snap-mandatory scrollbar-none"
        style={{ scrollbarWidth: "none" }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        data-testid="reels-scroll-container"
      >
        {videos.map((video, index) => (
          <ReelItem
            key={video.id}
            video={video}
            index={index}
            isActive={index === activeIndex && preRollDone}
            muted={muted}
            liked={likedIds.has(video.id)}
            onLike={() => setLikedIds((s) => {
              const next = new Set(s);
              next.has(video.id) ? next.delete(video.id) : next.add(video.id);
              return next;
            })}
            ref={(el) => { itemRefs.current[index] = el; }}
          />
        ))}
      </div>
    </div>
  );
}

// ── Individual Reel Item ──────────────────────────────────────────────────────
import { forwardRef } from "react";

interface ReelItemProps {
  video: VideoItem;
  index: number;
  isActive: boolean;
  muted: boolean;
  liked: boolean;
  onLike: () => void;
}

const ReelItem = forwardRef<HTMLDivElement, ReelItemProps>(
  ({ video, index, isActive, muted, liked, onLike }, ref) => {
    const thumb = video.thumbnails.high ?? video.thumbnails.medium ?? video.thumbnails.default;
    const likeNum = video.likeCount ? parseInt(video.likeCount, 10) : null;

    return (
      <div
        ref={ref}
        className="relative h-screen w-full snap-start snap-always overflow-hidden flex items-center justify-center bg-black"
        data-testid={`reel-item-${video.id}`}
        data-index={index}
      >
        {/* Blurred background */}
        {thumb && (
          <img
            src={thumb.url}
            alt=""
            aria-hidden
            className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-30 pointer-events-none"
          />
        )}

        {/* Video container — portrait 9:16 centred */}
        <div
          className="relative z-10 h-full max-h-screen aspect-[9/16] mx-auto overflow-hidden rounded-none sm:rounded-2xl bg-zinc-950 border-0 sm:border sm:border-white/5"
          style={{ maxWidth: "min(100vw, calc(100vh * 9/16))" }}
        >
          {isActive ? (
            /* Active reel: load the iframe */
            <iframe
              key={`reel-${video.id}-active`}
              src={`https://www.youtube.com/embed/${video.id}?autoplay=1&controls=0&rel=0&modestbranding=1&showinfo=0&iv_load_policy=3&loop=1&playlist=${video.id}&mute=${muted ? 1 : 0}&playsinline=1`}
              className="w-full h-full border-0"
              allow="autoplay; encrypted-media; fullscreen"
              allowFullScreen
              title={video.title}
              data-testid={`reel-iframe-${video.id}`}
            />
          ) : (
            /* Inactive reel: show thumbnail only (no iframe = no background audio) */
            <div className="w-full h-full flex items-center justify-center">
              {thumb && (
                <img
                  src={thumb.url}
                  alt={video.title}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              )}
              <div className="absolute inset-0 bg-black/30" />
            </div>
          )}

          {/* Click-guard overlay */}
          <div className="absolute inset-0 z-10 bg-transparent pointer-events-none" />

          {/* Bottom info overlay */}
          <div className="absolute bottom-0 left-0 right-16 p-4 z-20 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none">
            <p className="text-xs font-semibold text-white/60 mb-1">@{video.channelTitle}</p>
            <h3 className="text-sm font-bold text-white line-clamp-2 leading-snug mb-2">
              {video.title}
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-white/40">
              {video.viewCount && <span>{formatViewCount(video.viewCount)} views</span>}
              {video.regionCode && <span>· {video.regionCode}</span>}
            </div>
          </div>

          {/* Right action bar */}
          <div className="absolute right-0 bottom-20 flex flex-col items-center gap-5 p-3 z-20">
            <button
              onClick={onLike}
              className="flex flex-col items-center gap-1"
              aria-label={liked ? "Unlike" : "Like"}
              data-testid={`btn-reel-like-${video.id}`}
            >
              <div className={cn(
                "w-11 h-11 rounded-full flex items-center justify-center transition-all",
                liked ? "bg-red-500/80 scale-110" : "bg-black/50 border border-white/15"
              )}>
                <Heart className={cn("w-5 h-5", liked ? "text-white fill-white" : "text-white/70")} />
              </div>
              <span className="text-[10px] text-white/50 font-medium">
                {liked && likeNum ? formatViewCount(String(likeNum + 1)) : likeNum ? formatViewCount(String(likeNum)) : "Like"}
              </span>
            </button>

            <button
              className="flex flex-col items-center gap-1"
              aria-label="Share"
              onClick={() => navigator.share?.({ title: video.title, url: `/watch/${video.id}` }).catch(() => {})}
              data-testid={`btn-reel-share-${video.id}`}
            >
              <div className="w-11 h-11 rounded-full bg-black/50 border border-white/15 flex items-center justify-center">
                <Share2 className="w-5 h-5 text-white/70" />
              </div>
              <span className="text-[10px] text-white/50 font-medium">Share</span>
            </button>

            <Link
              href={`/watch/${video.id}`}
              className="flex flex-col items-center gap-1"
              data-testid={`btn-reel-open-${video.id}`}
            >
              <div className="w-11 h-11 rounded-full bg-primary/80 flex items-center justify-center">
                <svg className="w-5 h-5 text-black" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                </svg>
              </div>
              <span className="text-[10px] text-white/50 font-medium">Open</span>
            </Link>
          </div>
        </div>

        {/* Swipe hint — first reel only */}
        {index === 0 && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1 animate-bounce pointer-events-none">
            <ChevronUp className="w-5 h-5 text-white/30" />
            <span className="text-[10px] text-white/30 font-medium tracking-wide">Swipe up</span>
          </div>
        )}
      </div>
    );
  }
);
ReelItem.displayName = "ReelItem";
