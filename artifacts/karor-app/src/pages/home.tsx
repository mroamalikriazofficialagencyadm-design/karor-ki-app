import { useState } from "react";
import { 
  useDetectRegion, 
  useGetVideoFeed, 
  useGetTrendingVideos,
  getDetectRegionQueryKey,
  getGetVideoFeedQueryKey,
  getGetTrendingVideosQueryKey,
  useHealthCheck,
  getHealthCheckQueryKey
} from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { VideoCard } from "@/components/video/VideoCard";
import { VideoGrid } from "@/components/video/VideoGrid";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Film, PlayCircle, Radio, TrendingUp, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Home() {
  const [activeTab, setActiveTab] = useState("trending");

  const { data: region } = useDetectRegion({
    query: {
      queryKey: getDetectRegionQueryKey(),
      staleTime: Infinity,
    }
  });

  const { data: health } = useHealthCheck({
    query: { queryKey: getHealthCheckQueryKey() }
  });

  const regionCode = region?.countryCode || 'US';

  const { data: trendingFeed, isLoading: isLoadingTrending, error: trendingError } = useGetTrendingVideos(
    { regionCode, maxResults: 15 },
    { 
      query: { 
        enabled: !!regionCode,
        queryKey: getGetTrendingVideosQueryKey({ regionCode, maxResults: 15 })
      } 
    }
  );

  const { data: moviesFeed, isLoading: isLoadingMovies } = useGetVideoFeed(
    { regionCode, feedType: 'movies' },
    { 
      query: { 
        enabled: !!regionCode && activeTab === 'movies',
        queryKey: getGetVideoFeedQueryKey({ regionCode, feedType: 'movies' })
      } 
    }
  );

  const { data: reelsFeed, isLoading: isLoadingReels } = useGetVideoFeed(
    { regionCode, feedType: 'reels' },
    { 
      query: { 
        enabled: !!regionCode && activeTab === 'reels',
        queryKey: getGetVideoFeedQueryKey({ regionCode, feedType: 'reels' })
      } 
    }
  );

  const { data: liveFeed, isLoading: isLoadingLive } = useGetVideoFeed(
    { regionCode, feedType: 'live' },
    { 
      query: { 
        enabled: !!regionCode && activeTab === 'live',
        queryKey: getGetVideoFeedQueryKey({ regionCode, feedType: 'live' })
      } 
    }
  );

  const featuredVideo = trendingFeed?.items?.[0];
  const gridVideos = trendingFeed?.items?.slice(1) || [];

  return (
    <Shell>
      {/* Hero Section */}
      <section className="relative w-full pt-6 pb-12 px-4 sm:px-6 lg:px-8 max-w-[2000px] mx-auto">
        {featuredVideo ? (
          <VideoCard video={featuredVideo} featured />
        ) : isLoadingTrending ? (
          <div className="w-full aspect-[21/9] rounded-2xl bg-white/5 animate-pulse border border-white/10" />
        ) : trendingError ? (
          <div className="w-full aspect-[21/9] rounded-2xl bg-destructive/10 border border-destructive/20 flex flex-col items-center justify-center text-center p-8">
            <AlertTriangle className="w-12 h-12 text-destructive mb-4" />
            <h2 className="text-xl font-bold text-white mb-2">Service Unavailable</h2>
            <p className="text-white/60">We're having trouble loading the cinematic experience right now.</p>
            {health?.status && <p className="text-xs text-white/40 mt-4 font-mono">System Status: {health.status}</p>}
          </div>
        ) : null}
      </section>

      {/* Tabs & Content */}
      <section className="container mx-auto px-4 pb-24">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <div className="flex items-center justify-between mb-8 flex-wrap gap-4">
            <h2 className="text-2xl font-bold text-white flex items-center gap-2">
              <div className="w-2 h-6 bg-primary rounded-sm" />
              Discover {region?.countryName ? `in ${region.countryName}` : ''}
            </h2>
            
            <TabsList className="bg-black/50 border border-white/10 p-1">
              <TabsTrigger value="trending" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <TrendingUp className="w-4 h-4 mr-2" /> Trending
              </TabsTrigger>
              <TabsTrigger value="movies" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <Film className="w-4 h-4 mr-2" /> Movies
              </TabsTrigger>
              <TabsTrigger value="reels" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <PlayCircle className="w-4 h-4 mr-2" /> Reels
              </TabsTrigger>
              <TabsTrigger value="live" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground rounded-md px-6 py-2 transition-all">
                <Radio className="w-4 h-4 mr-2" /> Live
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="trending" className="mt-0 outline-none">
            <VideoGrid videos={gridVideos} isLoading={isLoadingTrending} />
          </TabsContent>

          <TabsContent value="movies" className="mt-0 outline-none">
            <VideoGrid videos={moviesFeed?.items || []} isLoading={isLoadingMovies} />
          </TabsContent>

          <TabsContent value="reels" className="mt-0 outline-none">
            <VideoGrid videos={reelsFeed?.items || []} isLoading={isLoadingReels} />
          </TabsContent>

          <TabsContent value="live" className="mt-0 outline-none">
            <VideoGrid videos={liveFeed?.items || []} isLoading={isLoadingLive} />
          </TabsContent>
        </Tabs>
      </section>
    </Shell>
  );
}
