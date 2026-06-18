import { useState, useMemo } from "react";
import { useSearch } from "wouter";
import {
  useSearchVideos,
  useDetectRegion,
  getSearchVideosQueryKey,
  getDetectRegionQueryKey,
} from "@workspace/api-client-react";
import type { VideoItem } from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { VideoGrid } from "@/components/video/VideoGrid";
import { Search as SearchIcon, Film, Tv2, Radio, Layers } from "lucide-react";

// ── Category tabs ─────────────────────────────────────────────────────────────
type TabId = "all" | "drama" | "movies" | "reels" | "live";

type IconComponent = React.ComponentType<{ className?: string }>;

interface Tab {
  id: TabId;
  label: string;
  icon: IconComponent;
  feedTypes: string[];   // video.feedType values that belong to this tab
}

const TABS: Tab[] = [
  { id: "all",    label: "All",    icon: Layers,     feedTypes: [] },
  { id: "drama",  label: "Dramas", icon: Tv2,        feedTypes: ["drama"] },
  { id: "movies", label: "Movies", icon: Film,       feedTypes: ["movie", "movies"] },
  { id: "reels",  label: "Reels",  icon: SearchIcon, feedTypes: ["reels", "clip"] },
  { id: "live",   label: "Live",   icon: Radio,      feedTypes: ["live"] },
];

function filterByTab(items: VideoItem[], tab: TabId): VideoItem[] {
  if (tab === "all") return items;
  const t = TABS.find((t) => t.id === tab);
  if (!t || t.feedTypes.length === 0) return items;
  return items.filter((v) => v.feedType && t.feedTypes.includes(v.feedType));
}

export default function Search() {
  const searchString = useSearch();
  const searchParams = new URLSearchParams(searchString);
  const q = searchParams.get("q") || "";
  const [activeTab, setActiveTab] = useState<TabId>("all");

  const { data: region } = useDetectRegion({
    query: {
      queryKey: getDetectRegionQueryKey(),
      staleTime: Infinity,
    },
  });

  const regionCode = region?.countryCode || "US";

  const { data: searchResults, isLoading } = useSearchVideos(
    { q, regionCode, feedType: "any" },
    {
      query: {
        enabled: !!q && !!regionCode,
        staleTime: 30 * 60 * 1000,   // 30-min client-side cache
        queryKey: getSearchVideosQueryKey({ q, regionCode, feedType: "any" }),
      },
    }
  );

  const allItems = searchResults?.items ?? [];
  const filtered  = useMemo(() => filterByTab(allItems, activeTab), [allItems, activeTab]);

  // Tab counts (only show after load)
  const counts = useMemo(() => {
    if (!allItems.length) return {} as Record<TabId, number>;
    return TABS.reduce((acc, t) => {
      acc[t.id] = t.id === "all" ? allItems.length : filterByTab(allItems, t.id).length;
      return acc;
    }, {} as Record<TabId, number>);
  }, [allItems]);

  return (
    <Shell>
      <div className="container mx-auto px-4 py-8 max-w-screen-2xl">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-1">
            <div className="w-1 h-7 bg-primary rounded-full" />
            <h1 className="text-2xl font-bold text-white tracking-tight">
              {q ? "Search Results" : "Discover"}
            </h1>
          </div>
          {q && (
            <p className="text-muted-foreground text-sm ml-4">
              Showing cinematic results for{" "}
              <span className="text-white font-semibold">"{q}"</span>
              {!isLoading && allItems.length > 0 && (
                <span className="ml-2 text-primary font-medium">
                  — {allItems.length} {allItems.length === 1 ? "title" : "titles"} found
                </span>
              )}
            </p>
          )}
        </div>

        {/* ── Category tabs ───────────────────────────────────────────────── */}
        {q && (
          <div className="flex items-center gap-1 mb-8 overflow-x-auto pb-1 scrollbar-hide">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const count = counts[tab.id];
              const isActive = activeTab === tab.id;
              const hasContent = !allItems.length || (count ?? 0) > 0;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  disabled={!isLoading && !hasContent && tab.id !== "all"}
                  className={`
                    flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap
                    transition-all duration-200 border select-none shrink-0
                    ${isActive
                      ? "bg-primary text-black border-primary shadow-[0_0_16px_rgba(255,193,7,0.35)]"
                      : hasContent
                        ? "bg-white/5 text-white/70 border-white/10 hover:bg-white/10 hover:text-white hover:border-white/20"
                        : "bg-white/3 text-white/20 border-white/5 cursor-not-allowed"
                    }
                  `}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                  {!isLoading && count != null && count > 0 && (
                    <span
                      className={`
                        text-xs px-1.5 py-0.5 rounded-full font-bold min-w-[20px] text-center
                        ${isActive ? "bg-black/20 text-black" : "bg-white/10 text-white/60"}
                      `}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* ── Content ─────────────────────────────────────────────────────── */}
        {!q ? (
          <EmptyPrompt />
        ) : (
          <>
            {/* Tab has no results (but other tabs do) */}
            {!isLoading && allItems.length > 0 && filtered.length === 0 ? (
              <NoTabResults
                tab={activeTab}
                onReset={() => setActiveTab("all")}
              />
            ) : (
              <VideoGrid videos={filtered} isLoading={isLoading} />
            )}
          </>
        )}
      </div>
    </Shell>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function EmptyPrompt() {
  return (
    <div className="flex flex-col items-center justify-center py-32 text-center px-4">
      <div className="w-24 h-24 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center mb-6">
        <SearchIcon className="w-12 h-12 text-primary/60" />
      </div>
      <h2 className="text-2xl font-bold text-white mb-3">What are you looking for?</h2>
      <p className="text-muted-foreground max-w-sm text-sm leading-relaxed">
        Search for dramas, movies, reels, and live content from our global library.
        All results stream safely within the app.
      </p>
      <div className="mt-8 flex flex-wrap gap-2 justify-center">
        {["Sinf e Aahan", "Meray Qatil", "Pakistani Drama", "Urdu Movie", "ARY Digital"].map((s) => (
          <a
            key={s}
            href={`/search?q=${encodeURIComponent(s)}`}
            className="px-4 py-2 rounded-full bg-white/5 border border-white/10 text-white/60 hover:text-white hover:bg-white/10 hover:border-white/20 text-sm transition-all duration-200"
          >
            {s}
          </a>
        ))}
      </div>
    </div>
  );
}

function NoTabResults({ tab, onReset }: { tab: TabId; onReset: () => void }) {
  const label = TABS.find((t) => t.id === tab)?.label ?? tab;
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center px-4">
      <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mb-6">
        <Film className="w-10 h-10 text-white/20" />
      </div>
      <h3 className="text-xl font-bold text-white mb-2">No {label} found</h3>
      <p className="text-muted-foreground text-sm mb-6">
        This query didn't match any {label.toLowerCase()} in our library.
      </p>
      <button
        onClick={onReset}
        className="px-5 py-2 rounded-full bg-primary/10 border border-primary/30 text-primary text-sm font-medium hover:bg-primary/20 transition-colors"
      >
        Show all results
      </button>
    </div>
  );
}
