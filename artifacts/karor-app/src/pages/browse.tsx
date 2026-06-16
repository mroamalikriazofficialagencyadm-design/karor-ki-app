import { useParams } from "wouter";
import { 
  useGetVideoFeed, 
  useDetectRegion,
  getGetVideoFeedQueryKey,
  getDetectRegionQueryKey,
  useGetCategories,
  getGetCategoriesQueryKey
} from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { VideoGrid } from "@/components/video/VideoGrid";

export default function Browse() {
  const params = useParams();
  const categoryId = params.categoryId!;

  const { data: region } = useDetectRegion({
    query: {
      queryKey: getDetectRegionQueryKey(),
      staleTime: Infinity,
    }
  });

  const regionCode = region?.countryCode || 'US';

  const { data: categories } = useGetCategories(
    { regionCode },
    {
      query: {
        enabled: !!regionCode,
        queryKey: getGetCategoriesQueryKey({ regionCode })
      }
    }
  );

  const { data: feed, isLoading } = useGetVideoFeed(
    { regionCode, categoryId },
    {
      query: {
        enabled: !!regionCode && !!categoryId,
        queryKey: getGetVideoFeedQueryKey({ regionCode, categoryId })
      }
    }
  );

  const categoryName = categories?.find(c => c.id === categoryId)?.title || "Category";

  return (
    <Shell>
      <div className="container mx-auto px-4 py-8 border-b border-white/5 bg-black/20 mb-8">
        <h1 className="text-3xl font-bold text-white mb-2 flex items-center gap-3">
          <div className="w-2 h-8 bg-primary rounded-sm shadow-[0_0_15px_rgba(255,193,7,0.5)]" />
          {categoryName}
        </h1>
        <p className="text-muted-foreground text-sm ml-5">
          Curated content specifically for your region
        </p>
      </div>
      
      <div className="container mx-auto px-4 pb-24">
        <VideoGrid videos={feed?.items || []} isLoading={isLoading} />
      </div>
    </Shell>
  );
}
