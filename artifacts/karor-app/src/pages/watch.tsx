import { useParams } from "wouter";
import { 
  useGetVideoById, 
  useGetRelatedVideos, 
  useDetectRegion,
  getGetVideoByIdQueryKey,
  getGetRelatedVideosQueryKey,
  getDetectRegionQueryKey
} from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { VideoGrid } from "@/components/video/VideoGrid";
import { formatDistanceToNow } from "date-fns";
import { formatViewCount } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Globe } from "lucide-react";

export default function Watch() {
  const params = useParams();
  const videoId = params.videoId!;

  const { data: region } = useDetectRegion({
    query: {
      queryKey: getDetectRegionQueryKey(),
      staleTime: Infinity,
    }
  });

  const regionCode = region?.countryCode || 'US';

  const { data: video, isLoading: isVideoLoading } = useGetVideoById(
    videoId,
    {
      query: {
        enabled: !!videoId,
        queryKey: getGetVideoByIdQueryKey(videoId)
      }
    }
  );

  const { data: related, isLoading: isRelatedLoading } = useGetRelatedVideos(
    { videoId, regionCode, maxResults: 15 },
    {
      query: {
        enabled: !!videoId && !!regionCode,
        queryKey: getGetRelatedVideosQueryKey({ videoId, regionCode, maxResults: 15 })
      }
    }
  );

  return (
    <Shell>
      <div className="container mx-auto px-4 py-6 max-w-7xl">
        <div className="flex flex-col lg:flex-row gap-8">
          
          {/* Main Content Area */}
          <div className="flex-1 w-full min-w-0">
            {/* Player Container */}
            <div className="w-full rounded-2xl overflow-hidden bg-black shadow-[0_0_50px_rgba(0,0,0,0.8)] border border-white/5 relative z-10">
              <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden' }}>
                <iframe
                  src={`https://www.youtube.com/embed/${videoId}?autoplay=1&controls=0&rel=0&modestbranding=1&showinfo=0&iv_load_policy=3&fs=1`}
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }}
                  allow="autoplay; encrypted-media; fullscreen"
                  allowFullScreen
                />
                {/* Transparent overlay to prevent click-through to YouTube UI */}
                <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', zIndex: 10, background: 'transparent' }} />
              </div>
            </div>

            {/* Video Details */}
            <div className="mt-6">
              {isVideoLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-8 w-3/4 bg-white/5" />
                  <Skeleton className="h-4 w-1/4 bg-white/5" />
                  <Skeleton className="h-24 w-full bg-white/5" />
                </div>
              ) : video ? (
                <>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2 leading-tight">
                    {video.title}
                  </h1>
                  
                  <div className="flex items-center gap-4 text-sm text-muted-foreground pb-6 border-b border-white/10 mb-6">
                    <span className="font-semibold text-white/90 px-3 py-1 bg-white/5 rounded-full border border-white/5">
                      {video.channelTitle}
                    </span>
                    {video.viewCount && <span>{formatViewCount(video.viewCount)} views</span>}
                    <span>{formatDistanceToNow(new Date(video.publishedAt), { addSuffix: true })}</span>
                    
                    {region && (
                      <span className="ml-auto flex items-center gap-1.5 text-xs font-medium text-white/50 border border-white/10 px-2 py-0.5 rounded bg-white/5">
                        <Globe className="w-3 h-3" />
                        {region.countryCode}
                      </span>
                    )}
                  </div>

                  <div className="bg-white/5 rounded-xl p-4 sm:p-6 border border-white/5">
                    <p className="whitespace-pre-wrap text-sm text-white/80 leading-relaxed font-mono">
                      {video.description || "No description provided."}
                    </p>
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {/* Sidebar Area */}
          <div className="w-full lg:w-[400px] flex-shrink-0">
            <div className="flex items-center gap-2 mb-6">
              <div className="w-1.5 h-5 bg-primary rounded-sm" />
              <h3 className="text-lg font-bold text-white">Up Next</h3>
            </div>
            
            <div className="flex flex-col gap-4">
              {isRelatedLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex gap-3">
                    <Skeleton className="w-[160px] aspect-video rounded-lg bg-white/5 shrink-0" />
                    <div className="flex-1 space-y-2 py-1">
                      <Skeleton className="h-4 w-full bg-white/5" />
                      <Skeleton className="h-3 w-2/3 bg-white/5" />
                    </div>
                  </div>
                ))
              ) : (
                related?.items?.map(item => (
                  <a key={item.id} href={`/watch/${item.id}`} className="group flex gap-3 p-2 -mx-2 rounded-xl hover:bg-white/5 transition-colors">
                    <div className="w-[160px] aspect-video rounded-lg overflow-hidden shrink-0 relative border border-white/5 group-hover:border-primary/30 transition-colors">
                      <img 
                        src={item.thumbnails.medium?.url || item.thumbnails.default.url} 
                        alt={item.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors" />
                    </div>
                    <div className="flex-1 min-w-0 py-0.5">
                      <h4 className="text-sm font-semibold text-white/90 line-clamp-2 group-hover:text-primary transition-colors leading-tight mb-1">
                        {item.title}
                      </h4>
                      <p className="text-xs text-muted-foreground line-clamp-1 mb-1">
                        {item.channelTitle}
                      </p>
                      <div className="flex items-center gap-1 text-[11px] text-white/40">
                        {item.viewCount && <span>{formatViewCount(item.viewCount)} views</span>}
                      </div>
                    </div>
                  </a>
                ))
              )}
            </div>
          </div>

        </div>
      </div>
    </Shell>
  );
}
