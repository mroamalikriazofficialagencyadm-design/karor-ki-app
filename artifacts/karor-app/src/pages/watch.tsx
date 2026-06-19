/**
 * Watch page — full AdMob policy-compliant ad system + binge-watch auto-play.
 *
 * Ad lifecycle per video:
 *   1. Pre-roll countdown (5 s, skippable)  — skipped when ?autoplay=1 (after auto-episode)
 *   2. Frequency-cap interstitial (every 15 min of watch time)
 *   3. Between-episode interstitial (at natural ENDED break, before auto-play countdown)
 *
 * Auto-play flow:
 *   video ENDED  →  detect next episode  →  episode-end interstitial (5 s)
 *     →  NextEpisodeOverlay countdown (5 s, cancellable)
 *     →  navigate to /watch/<id>?autoplay=1 (skips pre-roll on next video)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useLocation } from "wouter";
import {
  useGetVideoById,
  useGetRelatedVideos,
  useGetSeriesEpisodes,
  useDetectRegion,
  getGetVideoByIdQueryKey,
  getGetRelatedVideosQueryKey,
  getGetSeriesEpisodesQueryKey,
  getDetectRegionQueryKey,
} from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { NextEpisodeOverlay, type NextVideoInfo } from "@/components/video/NextEpisodeOverlay";
import { EpisodeQueue } from "@/components/video/EpisodeQueue";
import { AdMobCountdown } from "@/components/video/AdMobCountdown";
import { AdPreWarning } from "@/components/ads/AdPreWarning";
import { AdInterstitial } from "@/components/ads/AdInterstitial";
import { AdBanner } from "@/components/ads/AdBanner";
import {
  adMobManager,
  pickAdCreative,
  type AdCreative,
  FREQUENCY_CAP_MS,
} from "@/lib/admob";
import { detectEpisode } from "@/lib/episode-detect";
import { formatDistanceToNow } from "date-fns";
import { formatViewCount, parseDuration } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Globe, Eye, ThumbsUp, Clock, PlayCircle, Flag } from "lucide-react";
import { useAdMob } from "@/contexts/AdMobContext";
import { ReportVideoModal } from "@/components/video/ReportVideoModal";

type FrequencyPhase = "idle" | "warning" | "ad";
type AutoPlayPhase  = "idle" | "inter-ad" | "countdown";

export default function Watch() {
  const params  = useParams();
  const videoId = params.videoId!;
  const [, navigate] = useLocation();
  const { interceptNavigation } = useAdMob();

  // ── Report modal state ────────────────────────────────────────────────────
  const [reportOpen, setReportOpen] = useState(false);

  // ── Pre-roll + frequency-cap state ───────────────────────────────────────
  const [preRollDone,  setPreRollDone]  = useState(false);
  const [freqPhase,    setFreqPhase]    = useState<FrequencyPhase>("idle");
  const [freqCreative, setFreqCreative] = useState<AdCreative | null>(null);
  const freqTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Auto-play state ───────────────────────────────────────────────────────
  const [autoPlayPhase,    setAutoPlayPhase]    = useState<AutoPlayPhase>("idle");
  const [nextEpisode,      setNextEpisode]      = useState<NextVideoInfo | null>(null);
  const [autoPlayCreative, setAutoPlayCreative] = useState<AdCreative | null>(null);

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

  // ── Strict series episodes — series-locked queue (no fuzzy title match) ────
  const { data: seriesData } = useGetSeriesEpisodes(
    { videoId, maxResults: 120 },
    {
      query: {
        enabled:   !!videoId,
        queryKey:  getGetSeriesEpisodesQueryKey({ videoId, maxResults: 120 }),
        staleTime: 5 * 60 * 1000,
      },
    },
  );

  // Next episode in strict series order (EP N+1 of the SAME series)
  const seriesNextEpisode: NextVideoInfo | null = (() => {
    const eps = seriesData?.episodes ?? [];
    if (eps.length < 2) return null;
    const currentIdx = eps.findIndex(e => e.videoId === videoId);
    if (currentIdx === -1 || currentIdx >= eps.length - 1) return null;
    const next = eps[currentIdx + 1]!;
    return {
      id:           next.videoId,
      title:        next.title,
      channelTitle: seriesData?.seriesName ?? "",
      thumbnailUrl: next.thumbnailUrl ?? "",
    };
  })();

  // ── Frequency-cap timer — starts after pre-roll ─────────────────────────
  useEffect(() => {
    if (!preRollDone) return;
    adMobManager.startPlayback();

    freqTimerRef.current = setInterval(() => {
      if (adMobManager.shouldShowFrequencyAd() && freqPhase === "idle") {
        adMobManager.pausePlayback();
        setFreqCreative(pickAdCreative());
        setFreqPhase("warning");
        if (freqTimerRef.current) clearInterval(freqTimerRef.current);
      }
    }, 10_000);

    return () => {
      adMobManager.pausePlayback();
      if (freqTimerRef.current) clearInterval(freqTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preRollDone]);

  useEffect(() => {
    if (freqPhase !== "idle") adMobManager.pausePlayback();
  }, [freqPhase]);

  const handleFreqWarningDone = useCallback(() => setFreqPhase("ad"), []);

  const handleFreqAdDone = useCallback(() => {
    adMobManager.recordFrequencyAd();
    setFreqPhase("idle");
    if (freqTimerRef.current) clearInterval(freqTimerRef.current);
    freqTimerRef.current = setInterval(() => {
      if (adMobManager.shouldShowFrequencyAd()) {
        adMobManager.pausePlayback();
        setFreqCreative(pickAdCreative());
        setFreqPhase("warning");
        if (freqTimerRef.current) clearInterval(freqTimerRef.current);
      }
    }, 10_000);
  }, []);

  // ── Reset on video change ───────────────────────────────────────────────
  // Check for ?autoplay=1 — set by auto-play navigation to skip pre-roll
  // since we already showed a between-episode interstitial.
  useEffect(() => {
    const skipPreRoll = new URLSearchParams(window.location.search).get("autoplay") === "1";
    adMobManager.reset();
    setPreRollDone(skipPreRoll);
    setFreqPhase("idle");
    setFreqCreative(null);
    setAutoPlayPhase("idle");
    setNextEpisode(null);
    setAutoPlayCreative(null);
    return () => {
      adMobManager.pausePlayback();
      if (freqTimerRef.current) clearInterval(freqTimerRef.current);
    };
  }, [videoId]);

  // ── Auto-play: video ended handler ─────────────────────────────────────
  // Priority: (1) strict series next episode → (2) first related video
  const handleVideoEnded = useCallback(() => {
    // Prefer series-order next episode (same series, EP N+1)
    const next: NextVideoInfo | null = seriesNextEpisode ?? (() => {
      const first = related?.items?.[0];
      if (!first) return null;
      return {
        id:           first.id,
        title:        first.title,
        channelTitle: first.channelTitle,
        thumbnailUrl: first.thumbnails.medium?.url ?? first.thumbnails.default?.url ?? "",
      };
    })();

    if (!next) return;

    setNextEpisode(next);
    setAutoPlayCreative(pickAdCreative());
    adMobManager.pausePlayback();
    setAutoPlayPhase("inter-ad");
  }, [seriesNextEpisode, related]);

  // Called after the between-episode interstitial completes
  const handleBetweenEpisodeAdDone = useCallback(() => {
    setAutoPlayPhase("countdown");
  }, []);

  // Called when user confirms auto-play (countdown reaches 0 or clicks next)
  const handleAutoPlayConfirm = useCallback(() => {
    if (!nextEpisode) return;
    const id = nextEpisode.id;
    setAutoPlayPhase("idle");
    setNextEpisode(null);
    setAutoPlayCreative(null);
    navigate(`/watch/${id}?autoplay=1`);
  }, [nextEpisode, navigate]);

  // Called when user cancels auto-play
  const handleAutoPlayCancel = useCallback(() => {
    setAutoPlayPhase("idle");
    setNextEpisode(null);
    setAutoPlayCreative(null);
    adMobManager.startPlayback();
  }, []);

  // ── Next episode ID for sidebar "Next" badge ───────────────────────────
  // Use strict series order; fall back to first related video
  const nextEpisodeId = nextEpisode?.id ?? seriesNextEpisode?.id ?? related?.items?.[0]?.id ?? null;

  return (
    <Shell>
      {/* ── Frequency-cap overlays ─────────────────────────────────────── */}
      {freqPhase === "warning" && <AdPreWarning onComplete={handleFreqWarningDone} />}
      {freqPhase === "ad" && freqCreative && (
        <AdInterstitial creative={freqCreative} trigger="frequency-cap" onComplete={handleFreqAdDone} />
      )}

      {/* ── Between-episode interstitial (at natural video-end break) ─── */}
      {autoPlayPhase === "inter-ad" && autoPlayCreative && (
        <AdInterstitial
          creative={autoPlayCreative}
          trigger="episode-end"
          onComplete={handleBetweenEpisodeAdDone}
        />
      )}

      <div className="container mx-auto px-4 py-6 max-w-7xl">
        <div className="flex flex-col lg:flex-row gap-8">

          {/* ── Main column ──────────────────────────────────────────────── */}
          <div className="flex-1 w-full min-w-0">

            {/* ── Player (pre-roll covers it until adDone) ──────────────── */}
            <div className="w-full rounded-2xl overflow-hidden border border-white/5 relative">
              {/* Pre-roll */}
              {!preRollDone && (
                <div className="absolute inset-0 z-30">
                  <AdMobCountdown onComplete={() => setPreRollDone(true)} skipAfter={5} />
                </div>
              )}

              {/* YouTube iframe — native player */}
              <iframe
                key={videoId}
                src={`https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1${preRollDone ? "&autoplay=1" : ""}`}
                title={video?.title ?? ""}
                className="w-full aspect-video block"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />

              {/* Next episode countdown overlay — shown after between-episode ad */}
              {autoPlayPhase === "countdown" && nextEpisode && (
                <NextEpisodeOverlay
                  nextVideo={nextEpisode}
                  countdownSec={5}
                  onConfirm={handleAutoPlayConfirm}
                  onCancel={handleAutoPlayCancel}
                />
              )}
            </div>

            {/* ── Video metadata ─────────────────────────────────────────── */}
            <div className="mt-6">
              {isVideoLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-8 w-3/4 bg-white/5" />
                  <Skeleton className="h-4 w-1/4 bg-white/5" />
                  <Skeleton className="h-24 w-full bg-white/5" />
                </div>
              ) : video ? (
                <>
                  {/* Episode badge */}
                  {(() => {
                    const ep = detectEpisode(video.title);
                    return ep ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 mb-3 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-semibold">
                        <PlayCircle className="w-3 h-3" />
                        {ep.seasonNum
                          ? `Season ${ep.seasonNum} · Episode ${ep.episodeNum}`
                          : `Episode ${ep.episodeNum}`}
                      </div>
                    ) : null;
                  })()}

                  <h1 className="text-2xl sm:text-3xl font-bold text-white mb-3 leading-tight" data-testid="text-video-title">
                    {video.title}
                  </h1>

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
                      <span className="flex items-center gap-1.5 text-xs font-medium text-white/50 border border-white/10 px-2 py-0.5 rounded bg-white/5" data-testid="text-region-badge">
                        <Globe className="w-3 h-3" />
                        {region.countryCode} · {region.language?.toUpperCase()}
                      </span>
                    )}

                    {/* Report / DMCA button */}
                    <button
                      onClick={() => setReportOpen(true)}
                      className="flex items-center gap-1.5 text-xs text-white/35 hover:text-red-400 border border-white/8 hover:border-red-500/40 px-2.5 py-1 rounded-lg bg-white/3 hover:bg-red-500/8 transition-all ml-auto"
                      title="Report this video"
                    >
                      <Flag className="w-3 h-3" />
                      Report
                    </button>
                  </div>

                  <div className="bg-white/5 rounded-xl p-4 sm:p-6 border border-white/5">
                    <p className="whitespace-pre-wrap text-sm text-white/80 leading-relaxed">
                      {video.description || "No description provided."}
                    </p>
                  </div>

                  {/* ── Episode Queue / Binge-Watch panel ─────────────────── */}
                  <EpisodeQueue
                    currentVideoId={videoId}
                    nextEpisodeId={nextEpisodeId}
                  />

                  {/* Banner ad — below description, never overlapping controls */}
                  <AdBanner />

                  {/* Dev: ad/auto-play debug indicator */}
                  {import.meta.env.DEV && (
                    <div className="mt-3 px-3 py-2 rounded bg-white/5 border border-white/5 text-[11px] text-white/30 font-mono space-y-0.5">
                      <div>AdMob · Playback: {Math.round(adMobManager.getPlaybackMs() / 1000)}s / {Math.round(FREQUENCY_CAP_MS / 1000)}s · freqPhase: {freqPhase}</div>
                      <div>AutoPlay · phase: {autoPlayPhase} · next: {nextEpisode?.id ?? "—"}</div>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-10 text-center text-white/40">Video metadata unavailable.</div>
              )}
            </div>
          </div>

          {/* ── Sidebar — Up Next ─────────────────────────────────────────── */}
          <div className="w-full lg:w-[380px] flex-shrink-0">
            <div className="flex items-center gap-2 mb-5">
              <div className="w-1.5 h-5 bg-primary rounded-sm" />
              <h3 className="text-lg font-bold text-white">Up Next</h3>
            </div>

            {/* When this video belongs to a series: show sibling episodes (excluding current).
                Otherwise: fall back to related-videos recommendations. */}
            {(() => {
              const seriesEps = (seriesData?.episodes ?? []).filter(e => e.videoId !== videoId);
              const useSeriesSidebar = seriesEps.length > 0;

              if (useSeriesSidebar) {
                return (
                  <div className="flex flex-col gap-4">
                    {seriesEps.slice(0, 20).map(ep => {
                      const isNext = ep.videoId === nextEpisodeId;
                      return (
                        <a
                          key={ep.videoId}
                          href={`/watch/${ep.videoId}`}
                          onClick={(e) => {
                            e.preventDefault();
                            interceptNavigation(`/watch/${ep.videoId}`);
                          }}
                          className={[
                            "group flex gap-3 p-2 -mx-2 rounded-xl transition-colors cursor-pointer",
                            isNext
                              ? "bg-primary/5 border border-primary/15 hover:bg-primary/10"
                              : "hover:bg-white/5",
                          ].join(" ")}
                        >
                          <div className="w-[140px] aspect-video rounded-lg overflow-hidden shrink-0 relative border border-white/5 group-hover:border-primary/30 transition-colors">
                            {ep.thumbnailUrl ? (
                              <img
                                src={ep.thumbnailUrl}
                                alt={ep.title}
                                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-full h-full bg-white/5 flex items-center justify-center">
                                <PlayCircle className="w-7 h-7 text-white/20" />
                              </div>
                            )}
                            {ep.episodeNumber != null && (
                              <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-medium text-white">
                                EP {ep.episodeNumber}
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0 py-0.5">
                            {isNext && (
                              <div className="inline-flex items-center gap-1 px-1.5 py-0.5 mb-1 rounded bg-primary/20 border border-primary/30 text-primary text-[10px] font-bold">
                                <PlayCircle className="w-2.5 h-2.5" />
                                Auto-Play Next
                              </div>
                            )}
                            <h4 className="text-sm font-semibold text-white/90 line-clamp-2 group-hover:text-primary transition-colors leading-tight">
                              {ep.title}
                            </h4>
                            {seriesData?.seriesName && (
                              <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{seriesData.seriesName}</p>
                            )}
                          </div>
                        </a>
                      );
                    })}
                  </div>
                );
              }

              // Fallback: related videos
              return (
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
                    related?.items?.map((item) => {
                      const isNext = item.id === nextEpisodeId;
                      const epInfo = detectEpisode(item.title);
                      return (
                        <a
                          key={item.id}
                          href={`/watch/${item.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            interceptNavigation(`/watch/${item.id}`);
                          }}
                          className={[
                            "group flex gap-3 p-2 -mx-2 rounded-xl transition-colors cursor-pointer",
                            isNext
                              ? "bg-primary/5 border border-primary/15 hover:bg-primary/10"
                              : "hover:bg-white/5",
                          ].join(" ")}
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
                            {isNext && (
                              <div className="inline-flex items-center gap-1 px-1.5 py-0.5 mb-1 rounded bg-primary/20 border border-primary/30 text-primary text-[10px] font-bold">
                                <PlayCircle className="w-2.5 h-2.5" />
                                Auto-Play Next
                              </div>
                            )}
                            {!isNext && epInfo && (
                              <div className="inline-flex items-center gap-1 px-1.5 py-0.5 mb-1 rounded bg-white/5 border border-white/10 text-white/40 text-[10px] font-semibold">
                                EP {epInfo.episodeNum}
                              </div>
                            )}
                            <h4 className="text-sm font-semibold text-white/90 line-clamp-2 group-hover:text-primary transition-colors leading-tight mb-1">
                              {item.title}
                            </h4>
                            <p className="text-xs text-muted-foreground line-clamp-1 mb-1">{item.channelTitle}</p>
                            {item.viewCount && (
                              <div className="text-[11px] text-white/40">{formatViewCount(item.viewCount)} views</div>
                            )}
                          </div>
                        </a>
                      );
                    })
                  )}
                  {!isRelatedLoading && !related?.items?.length && (
                    <div className="py-8 text-center text-white/30 text-sm">No related videos found.</div>
                  )}
                </div>
              );
            })()}
          </div>

        </div>
      </div>
      {/* DMCA / Report modal */}
      {reportOpen && (
        <ReportVideoModal
          videoTitle={video?.title}
          videoUrl={`https://www.youtube.com/watch?v=${videoId}`}
          onClose={() => setReportOpen(false)}
        />
      )}
    </Shell>
  );
}
