/**
 * Watch page — AdMob-compliant ad integration:
 *
 *  1. Pre-roll  : AdMobCountdown shown before the video starts (existing behaviour).
 *  2. Frequency : Every 15 minutes of playback → Pre-warning (3 s, no touch) → Interstitial.
 *  3. Banner    : Static banner placed BELOW the description, zero overlap with controls.
 *  4. Switch    : Handled globally in AdMobContext / VideoCard (not on this page).
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useParams } from "wouter";
import {
  useGetVideoById,
  useGetRelatedVideos,
  useDetectRegion,
  getGetVideoByIdQueryKey,
  getGetRelatedVideosQueryKey,
  getDetectRegionQueryKey,
} from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { AdMobCountdown } from "@/components/video/AdMobCountdown";
import { AdPreWarning } from "@/components/ads/AdPreWarning";
import { AdInterstitial } from "@/components/ads/AdInterstitial";
import { AdBanner } from "@/components/ads/AdBanner";
import { adMobManager, pickAdCreative, type AdCreative, FREQUENCY_CAP_MS } from "@/lib/admob";
import { formatDistanceToNow } from "date-fns";
import { formatViewCount, parseDuration } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Globe, Eye, ThumbsUp, Clock } from "lucide-react";
import { useAdMob } from "@/contexts/AdMobContext";

type FrequencyPhase = "idle" | "warning" | "ad";

export default function Watch() {
  const params = useParams();
  const videoId = params.videoId!;
  const { interceptNavigation } = useAdMob();

  // ── Pre-roll state ─────────────────────────────────────────────────────────
  const [preRollDone, setPreRollDone] = useState(false);

  // ── Frequency-cap state ────────────────────────────────────────────────────
  const [freqPhase, setFreqPhase] = useState<FrequencyPhase>("idle");
  const [freqCreative, setFreqCreative] = useState<AdCreative | null>(null);
  const freqCheckRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── API queries ────────────────────────────────────────────────────────────
  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });
  const regionCode = region?.countryCode ?? "US";

  const { data: video, isLoading: isVideoLoading } = useGetVideoById(videoId, {
    query: { enabled: !!videoId, queryKey: getGetVideoByIdQueryKey(videoId) },
  });

  const { data: related, isLoading: isRelatedLoading } = useGetRelatedVideos(
    { videoId, regionCode, maxResults: 15 },
    {
      query: {
        enabled: !!videoId && !!regionCode,
        queryKey: getGetRelatedVideosQueryKey({ videoId, regionCode, maxResults: 15 }),
      },
    }
  );

  // ── Start / stop playback tracking once pre-roll is done ──────────────────
  useEffect(() => {
    if (!preRollDone) return;

    adMobManager.startPlayback();

    // Poll every 10 s to detect when the frequency cap fires
    freqCheckRef.current = setInterval(() => {
      if (adMobManager.shouldShowFrequencyAd() && freqPhase === "idle") {
        adMobManager.pausePlayback(); // pause the tracking clock
        setFreqCreative(pickAdCreative());
        setFreqPhase("warning");
      }
    }, 10_000);

    return () => {
      adMobManager.pausePlayback();
      if (freqCheckRef.current) clearInterval(freqCheckRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preRollDone]);

  // Pause tracking whenever a frequency ad is showing
  useEffect(() => {
    if (freqPhase !== "idle") adMobManager.pausePlayback();
  }, [freqPhase]);

  const handleFreqWarningDone = useCallback(() => setFreqPhase("ad"), []);

  const handleFreqAdDone = useCallback(() => {
    adMobManager.recordFrequencyAd(); // resets and restarts the timer
    setFreqPhase("idle");
    // Restart the polling interval
    if (freqCheckRef.current) clearInterval(freqCheckRef.current);
    freqCheckRef.current = setInterval(() => {
      if (adMobManager.shouldShowFrequencyAd()) {
        adMobManager.pausePlayback();
        setFreqCreative(pickAdCreative());
        setFreqPhase("warning");
        if (freqCheckRef.current) clearInterval(freqCheckRef.current);
      }
    }, 10_000);
  }, []);

  // Reset AdMob state whenever the videoId changes (new video = fresh session)
  useEffect(() => {
    adMobManager.reset();
    setPreRollDone(false);
    setFreqPhase("idle");
    setFreqCreative(null);
    return () => {
      adMobManager.pausePlayback();
      if (freqCheckRef.current) clearInterval(freqCheckRef.current);
    };
  }, [videoId]);

  return (
    <Shell>
      {/* ── Frequency-cap pre-warning overlay (full-screen, pointer-events: none) */}
      {freqPhase === "warning" && (
        <AdPreWarning onComplete={handleFreqWarningDone} />
      )}

      {/* ── Frequency-cap interstitial */}
      {freqPhase === "ad" && freqCreative && (
        <AdInterstitial
          creative={freqCreative}
          trigger="frequency-cap"
          onComplete={handleFreqAdDone}
        />
      )}

      <div className="container mx-auto px-4 py-6 max-w-7xl">
        <div className="flex flex-col lg:flex-row gap-8">

          {/* ── Main column ──────────────────────────────────────────────── */}
          <div className="flex-1 w-full min-w-0">

            {/* Player container */}
            <div
              className="w-full rounded-2xl overflow-hidden bg-black shadow-[0_0_50px_rgba(0,0,0,0.8)] border border-white/5 relative"
              data-testid="player-container"
            >
              <div style={{ position: "relative", paddingBottom: "56.25%", height: 0, overflow: "hidden" }}>
                <iframe
                  src={`https://www.youtube.com/embed/${videoId}?autoplay=1&controls=0&rel=0&modestbranding=1&showinfo=0&iv_load_policy=3&fs=1`}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", border: 0 }}
                  allow="autoplay; encrypted-media; fullscreen"
                  allowFullScreen
                  data-testid="iframe-player"
                />
                {/* Click-guard overlay — always present, prevents click-through to YouTube */}
                <div
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", zIndex: 10, background: "transparent" }}
                  data-testid="overlay-clickguard"
                />
                {/* Pre-roll — covers the player until dismissed */}
                {!preRollDone && (
                  <AdMobCountdown
                    onComplete={() => setPreRollDone(true)}
                    skipAfter={5}
                  />
                )}
              </div>
            </div>

            {/* Video metadata */}
            <div className="mt-6">
              {isVideoLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-8 w-3/4 bg-white/5" />
                  <Skeleton className="h-4 w-1/4 bg-white/5" />
                  <Skeleton className="h-24 w-full bg-white/5" />
                </div>
              ) : video ? (
                <>
                  <h1
                    className="text-2xl sm:text-3xl font-bold text-white mb-3 leading-tight"
                    data-testid="text-video-title"
                  >
                    {video.title}
                  </h1>

                  {/* Stats row */}
                  <div className="flex flex-wrap items-center gap-3 pb-5 border-b border-white/10 mb-5">
                    <span className="font-semibold text-white/90 px-3 py-1 bg-white/5 rounded-full border border-white/5 text-sm">
                      {video.channelTitle}
                    </span>
                    {video.viewCount && (
                      <span className="flex items-center gap-1.5 text-xs text-white/50">
                        <Eye className="w-3.5 h-3.5" />
                        {formatViewCount(video.viewCount)} views
                      </span>
                    )}
                    {video.likeCount && (
                      <span className="flex items-center gap-1.5 text-xs text-white/50">
                        <ThumbsUp className="w-3.5 h-3.5" />
                        {formatViewCount(video.likeCount)}
                      </span>
                    )}
                    {video.duration && video.duration !== "P0D" && (
                      <span className="flex items-center gap-1.5 text-xs text-white/50">
                        <Clock className="w-3.5 h-3.5" />
                        {parseDuration(video.duration)}
                      </span>
                    )}
                    <span className="text-xs text-white/40 ml-auto">
                      {formatDistanceToNow(new Date(video.publishedAt), { addSuffix: true })}
                    </span>
                    {region && (
                      <span
                        className="flex items-center gap-1.5 text-xs font-medium text-white/50 border border-white/10 px-2 py-0.5 rounded bg-white/5"
                        data-testid="text-region-badge"
                      >
                        <Globe className="w-3 h-3" />
                        {region.countryCode} · {region.language?.toUpperCase()}
                      </span>
                    )}
                  </div>

                  {/* Description */}
                  <div className="bg-white/5 rounded-xl p-4 sm:p-6 border border-white/5">
                    <p className="whitespace-pre-wrap text-sm text-white/80 leading-relaxed">
                      {video.description || "No description provided."}
                    </p>
                  </div>

                  {/*
                   * ── BANNER AD ──────────────────────────────────────────────
                   * Placed BELOW the description, far from all player controls.
                   * Policy: not near play/pause, close, or navigation buttons.
                   */}
                  <AdBanner />

                  {/* Frequency-cap debug indicator (dev only) */}
                  {import.meta.env.DEV && (
                    <div className="mt-4 px-3 py-2 rounded bg-white/5 border border-white/5 text-[11px] text-white/30 font-mono">
                      AdMob · Frequency cap: {Math.round(adMobManager.getPlaybackMs() / 1000)}s /{" "}
                      {Math.round(FREQUENCY_CAP_MS / 1000)}s &nbsp;·&nbsp;
                      Pre-roll: {preRollDone ? "done" : "pending"} &nbsp;·&nbsp;
                      Freq phase: {freqPhase}
                    </div>
                  )}
                </>
              ) : (
                <div className="py-10 text-center text-white/40">
                  Video metadata unavailable.
                </div>
              )}
            </div>
          </div>

          {/* ── Sidebar ──────────────────────────────────────────────────── */}
          <div className="w-full lg:w-[380px] flex-shrink-0">
            <div className="flex items-center gap-2 mb-5">
              <div className="w-1.5 h-5 bg-primary rounded-sm" />
              <h3 className="text-lg font-bold text-white">Up Next</h3>
            </div>

            <div className="flex flex-col gap-4">
              {isRelatedLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className="w-[140px] aspect-video rounded-lg bg-white/5 shrink-0" />
                    <div className="flex-1 space-y-2 py-1">
                      <Skeleton className="h-4 w-full bg-white/5" />
                      <Skeleton className="h-3 w-2/3 bg-white/5" />
                    </div>
                  </div>
                ))
              ) : (
                related?.items?.map((item) => (
                  <a
                    key={item.id}
                    href={`/watch/${item.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      interceptNavigation(`/watch/${item.id}`);
                    }}
                    className="group flex gap-3 p-2 -mx-2 rounded-xl hover:bg-white/5 transition-colors cursor-pointer"
                    data-testid={`card-related-${item.id}`}
                  >
                    <div className="w-[140px] aspect-video rounded-lg overflow-hidden shrink-0 relative border border-white/5 group-hover:border-primary/30 transition-colors">
                      <img
                        src={item.thumbnails.medium?.url || item.thumbnails.default.url}
                        alt={item.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors" />
                      {item.duration && item.duration !== "P0D" && (
                        <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-medium text-white">
                          {parseDuration(item.duration)}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 py-0.5">
                      <h4 className="text-sm font-semibold text-white/90 line-clamp-2 group-hover:text-primary transition-colors leading-tight mb-1">
                        {item.title}
                      </h4>
                      <p className="text-xs text-muted-foreground line-clamp-1 mb-1">
                        {item.channelTitle}
                      </p>
                      {item.viewCount && (
                        <div className="text-[11px] text-white/40">
                          {formatViewCount(item.viewCount)} views
                        </div>
                      )}
                    </div>
                  </a>
                ))
              )}

              {!isRelatedLoading && !related?.items?.length && (
                <div className="py-8 text-center text-white/30 text-sm">
                  No related videos found.
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </Shell>
  );
}
