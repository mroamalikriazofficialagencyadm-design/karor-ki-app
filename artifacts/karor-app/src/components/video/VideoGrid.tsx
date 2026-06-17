/**
 * VideoGrid — windowed video grid with IntersectionObserver-based lazy loading.
 * Renders only the visible slice of videos; loads more as the user scrolls.
 * Prevents creating thousands of DOM nodes for large feeds.
 */
import { VideoCard } from "./VideoCard";
import { Skeleton } from "@/components/ui/skeleton";
import { VirtualList } from "@/lib/virtual-list";
import type { VideoItem } from "@workspace/api-client-react";

interface VideoGridProps {
  videos:         VideoItem[];
  isLoading?:     boolean;
  skeletonCount?: number;
  pageSize?:      number;
}

const GRID_CLASS =
  "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-6";

export function VideoGrid({
  videos,
  isLoading,
  skeletonCount = 12,
  pageSize      = 20,
}: VideoGridProps) {
  if (isLoading) {
    return (
      <div className={GRID_CLASS}>
        {Array.from({ length: skeletonCount }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3">
            <Skeleton className="w-full aspect-video rounded-xl bg-white/5" />
            <div className="space-y-2 px-1">
              <Skeleton className="h-4 w-[90%] bg-white/5" />
              <Skeleton className="h-4 w-[60%] bg-white/5" />
              <Skeleton className="h-3 w-[40%] bg-white/5 mt-2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const emptyNode = (
    <div className="flex flex-col items-center justify-center py-20 text-center px-4">
      <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mb-6">
        <svg className="w-10 h-10 text-white/20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
            d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
        </svg>
      </div>
      <h3 className="text-xl font-bold text-white mb-2">No videos found</h3>
      <p className="text-muted-foreground max-w-md">
        We couldn't find any content matching your criteria. Try adjusting your search or filters.
      </p>
    </div>
  );

  return (
    <VirtualList
      items={videos}
      pageSize={pageSize}
      containerClass={GRID_CLASS}
      emptyNode={emptyNode}
      renderItem={(video) => (
        <VideoCard key={video.id} video={video} />
      )}
    />
  );
}
