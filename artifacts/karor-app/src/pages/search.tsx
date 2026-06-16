import { useSearch } from "wouter";
import { 
  useSearchVideos,
  useDetectRegion,
  getSearchVideosQueryKey,
  getDetectRegionQueryKey
} from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { VideoGrid } from "@/components/video/VideoGrid";

export default function Search() {
  const searchString = useSearch();
  const searchParams = new URLSearchParams(searchString);
  const q = searchParams.get("q") || "";

  const { data: region } = useDetectRegion({
    query: {
      queryKey: getDetectRegionQueryKey(),
      staleTime: Infinity,
    }
  });

  const regionCode = region?.countryCode || 'US';

  const { data: searchResults, isLoading } = useSearchVideos(
    { q, regionCode, feedType: 'any' },
    {
      query: {
        enabled: !!q && !!regionCode,
        queryKey: getSearchVideosQueryKey({ q, regionCode, feedType: 'any' })
      }
    }
  );

  return (
    <Shell>
      <div className="container mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-white mb-2 flex items-center gap-2">
          <div className="w-2 h-6 bg-primary rounded-sm" />
          Search Results
        </h1>
        <p className="text-muted-foreground mb-8 text-sm">
          Showing cinematic results for <span className="text-white font-medium">"{q}"</span>
        </p>

        {!q ? (
          <div className="py-20 text-center text-muted-foreground">
            Enter a search term to find movies, shows, and more.
          </div>
        ) : (
          <VideoGrid videos={searchResults?.items || []} isLoading={isLoading} />
        )}
      </div>
    </Shell>
  );
}
