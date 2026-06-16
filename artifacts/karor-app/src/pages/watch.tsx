import { useState } from "react";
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
import { VideoGrid } from "@/components/video/VideoGrid";
import { AdMobCountdown } from "@/components/video/AdMobCountdown";
import { formatDistanceToNow } from "date-fns";
import { formatViewCount } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Globe, Eye, ThumbsUp, Clock } from "lucide-react";
import { parseDuration } from "@/lib/format";

export default function Watch() {
  const params = useParams();
  const videoId = params.videoId!;
  const [adDone, setAdDone] = useState(false);

  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });
  const regionCode = region?.countryCode || "US";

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

  return (
    <Shell>
      <div className="container mx-auto px-4 py-6 max-w-7xl">
        <div className="flex flex-col lg:flex-row gap-8">

          {/* ── Main content ──────────────────────────────────────── */}
          <div className="flex-1 w-full min-w-0">

            {/* Player + AdMob overlay */}
            <div
              className="w-full rounded-2xl overflow-hidden bg-black shadow-[0_0_50px_rgba(0,0,0,0.8)] border border-white/5 relative"
              data-testid="player-container"
            >
              <div style={{ position: "relative", paddingBottom: "56.25%", height: 0, overflow: "hidden" }}>
                {/* YouTube iFrame — hidden behind ad until ad completes */}
                <iframe
                  src={`https://www.youtube.com/embed/${videoId}?autoplay=1&controls=0&rel=0&modestbranding=1&showinfo=0&iv_load_policy=3&fs=1`}
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", border: 0 }}
                  allow="autoplay; encrypted-media; fullscreen"
                  allowFullScreen
                  data-testid="iframe-player"
                />
                {/* Transparent overlay — always present, prevents click-through to YouTube */}
                <div
                  style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", zIndex: 10, background: "transparent" }}
                  data-testid="overlay-clickguard"
                />
                {/* AdMob pre-roll — covers everything until countdown completes */}
                {!adDone && (
                  <AdMobCountdown
                    onComplete={() => setAdDone(true)}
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
                  <h1 className="text-2xl sm:text-3xl font-bold text-white mb-3 leading-tight" data-testid="text-video-title">
                    {video.title}
                  </h1>

                  {/* Stats row */}
                  <div className="flex flex-wrap items-center gap-3 pb-5 border-b border-white/10 mb-5">
                    <span
                      className="font-semibold text-white/90 px-3 py-1 bg-white/5 rounded-full border border-white/5 text-sm"
                      data-testid="text-channel-title"
                    >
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

                  <div className="bg-white/5 rounded-xl p-4 sm:p-6 border border-white/5">
                    <p className="whitespace-pre-wrap text-sm text-white/80 leading-relaxed">
                      {video.description || "No description provided."}
                    </p>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-white/40">
                  Video metadata unavailable.
                </div>
              )}
            </div>
          </div>

          {/* ── Sidebar ───────────────────────────────────────────── */}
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
                    className="group flex gap-3 p-2 -mx-2 rounded-xl hover:bg-white/5 transition-colors"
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

              {!isRelatedLoading && (!related?.items || related.items.length === 0) && (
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
