/**
 * EpisodeQueue — Binge-watch episode browser.
 *
 * Strict Series-Lock: fetches episodes using the current videoId which the
 * server resolves to the exact seriesId. No fuzzy title matching.
 * If the video is standalone (no series), the panel hides automatically.
 *
 * Features:
 *   - Episode strip: tap any card to jump straight to that episode
 *   - Season picker: dropdown when multiple seasons exist
 *   - "Next" badge on the auto-queued episode
 *   - Skeleton loading state
 *   - Graceful hide when video is standalone or has only 1 episode indexed
 */

import { useState, useMemo, useRef, useEffect } from "react";
import { useGetSeriesEpisodes, getGetSeriesEpisodesQueryKey } from "@workspace/api-client-react";
import { useAdMob } from "@/contexts/AdMobContext";
import { PlayCircle, ChevronDown, ListVideo } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";

interface Props {
  /** YouTube video ID of the currently playing episode */
  currentVideoId: string;
  /** ID of the episode queued for auto-play (from strict series order) */
  nextEpisodeId?: string | null;
}

export function EpisodeQueue({ currentVideoId, nextEpisodeId }: Props) {
  const { interceptNavigation } = useAdMob();
  const [selectedSeason, setSelectedSeason]     = useState<number | null>(null);
  const [showSeasonPicker, setShowSeasonPicker] = useState(false);
  const activeRef = useRef<HTMLButtonElement>(null);

  // ── Strict series lookup: server resolves videoId → exact seriesId ──────────
  const { data, isLoading } = useGetSeriesEpisodes(
    { videoId: currentVideoId, maxResults: 120 },
    {
      query: {
        queryKey:  getGetSeriesEpisodesQueryKey({ videoId: currentVideoId, maxResults: 120 }),
        enabled:   !!currentVideoId,
        staleTime: 5 * 60 * 1000,
      },
    },
  );

  const allEpisodes = data?.episodes ?? [];

  // Collect unique seasons
  const seasons = useMemo(() => {
    const s = new Set<number>();
    for (const ep of allEpisodes) {
      if (ep.seasonNumber != null) s.add(ep.seasonNumber);
    }
    return Array.from(s).sort((a, b) => a - b);
  }, [allEpisodes]);

  // Active season defaults to whatever season the current episode belongs to
  const currentEpSeason = useMemo(() => {
    const ep = allEpisodes.find(e => e.videoId === currentVideoId);
    return ep?.seasonNumber ?? null;
  }, [allEpisodes, currentVideoId]);

  const activeSeason = selectedSeason ?? currentEpSeason ?? seasons[0] ?? null;

  // Filter episodes by active season (if seasons exist)
  const displayEpisodes = useMemo(() => {
    if (!seasons.length || activeSeason === null) return allEpisodes;
    return allEpisodes.filter(ep =>
      ep.seasonNumber === activeSeason || ep.seasonNumber == null,
    );
  }, [allEpisodes, seasons, activeSeason]);

  // Scroll active episode into view on mount / data change
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [data, currentVideoId]);

  // Hide when standalone (no series) or only 1 episode indexed so far
  if (!isLoading && allEpisodes.length < 2) return null;

  const handleEpisodeClick = (videoId: string) => {
    if (videoId === currentVideoId) return;
    interceptNavigation(`/watch/${videoId}`);
  };

  return (
    <div className="mt-6 rounded-2xl border border-white/8 bg-white/3 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/8">
        <div className="flex items-center gap-2">
          <ListVideo className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-white">
            {data?.seriesName ? data.seriesName : "Episode Queue"}
          </span>
          {!isLoading && (
            <span className="text-xs text-white/40 ml-1">
              ({displayEpisodes.length} episode{displayEpisodes.length !== 1 ? "s" : ""})
            </span>
          )}
        </div>

        {/* Season picker — only shown when multiple seasons exist */}
        {seasons.length > 1 && (
          <div className="relative">
            <button
              onClick={() => setShowSeasonPicker(v => !v)}
              className="flex items-center gap-1.5 text-xs font-semibold text-white/60 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1.5 rounded-lg transition-colors"
            >
              Season {activeSeason ?? 1}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showSeasonPicker ? "rotate-180" : ""}`} />
            </button>

            <AnimatePresence>
              {showSeasonPicker && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="absolute right-0 top-full mt-1 z-50 bg-[#1a1a1a] border border-white/15 rounded-xl shadow-2xl overflow-hidden min-w-[110px]"
                >
                  {seasons.map(s => (
                    <button
                      key={s}
                      onClick={() => { setSelectedSeason(s); setShowSeasonPicker(false); }}
                      className={[
                        "w-full text-left px-4 py-2 text-sm transition-colors",
                        activeSeason === s
                          ? "bg-primary/20 text-primary font-semibold"
                          : "text-white/70 hover:bg-white/8 hover:text-white",
                      ].join(" ")}
                    >
                      Season {s}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Episode strip — horizontal scroll */}
      <div className="overflow-x-auto scrollbar-hide px-4 py-3">
        <div className="flex gap-3" style={{ width: "max-content" }}>
          {isLoading ? (
            Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="shrink-0 w-[140px]">
                <Skeleton className="w-full aspect-video rounded-lg bg-white/5 mb-2" />
                <Skeleton className="h-3 w-3/4 bg-white/5 mb-1" />
                <Skeleton className="h-3 w-1/2 bg-white/5" />
              </div>
            ))
          ) : (
            displayEpisodes.map((ep) => {
              const isActive = ep.videoId === currentVideoId;
              const isNext   = ep.videoId === nextEpisodeId;

              return (
                <button
                  key={ep.videoId}
                  ref={isActive ? activeRef : undefined}
                  onClick={() => handleEpisodeClick(ep.videoId)}
                  className={[
                    "group shrink-0 w-[140px] text-left rounded-xl overflow-hidden border transition-all",
                    isActive
                      ? "border-primary/50 ring-2 ring-primary/20 cursor-default"
                      : isNext
                      ? "border-primary/25 hover:border-primary/50 cursor-pointer"
                      : "border-white/8 hover:border-white/20 cursor-pointer",
                  ].join(" ")}
                >
                  {/* Thumbnail */}
                  <div className="relative aspect-video bg-black overflow-hidden">
                    {ep.thumbnailUrl ? (
                      <img
                        src={ep.thumbnailUrl}
                        alt={ep.title}
                        className={[
                          "w-full h-full object-cover transition-transform duration-500",
                          isActive ? "opacity-80" : "group-hover:scale-105",
                        ].join(" ")}
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full bg-white/5 flex items-center justify-center">
                        <PlayCircle className="w-8 h-8 text-white/20" />
                      </div>
                    )}

                    {/* Active overlay */}
                    {isActive && (
                      <div className="absolute inset-0 bg-primary/20 flex items-center justify-center">
                        <div className="w-3 h-3 rounded-full bg-primary animate-pulse" />
                      </div>
                    )}

                    {/* Auto-play badge */}
                    {isNext && !isActive && (
                      <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-primary/90 text-white text-[9px] font-bold uppercase tracking-wide">
                        Next
                      </div>
                    )}

                    {/* Episode number pill */}
                    {ep.episodeNumber != null && (
                      <div className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-white text-[10px] font-medium">
                        EP {ep.episodeNumber}
                      </div>
                    )}
                  </div>

                  {/* Title */}
                  <div className={[
                    "px-2 py-1.5",
                    isActive ? "bg-primary/8" : "bg-transparent",
                  ].join(" ")}>
                    <p className={[
                      "text-[11px] leading-tight line-clamp-2",
                      isActive ? "text-primary font-semibold" : "text-white/70 group-hover:text-white",
                    ].join(" ")}>
                      {ep.title}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Jump-to-episode number grid */}
      {!isLoading && displayEpisodes.some(ep => ep.episodeNumber != null) && (
        <div className="border-t border-white/8 px-4 py-3">
          <p className="text-[10px] text-white/30 uppercase tracking-wider font-semibold mb-2">Jump to Episode</p>
          <div className="flex flex-wrap gap-2">
            {displayEpisodes
              .filter(ep => ep.episodeNumber != null)
              .slice(0, 40)
              .map(ep => {
                const isActive = ep.videoId === currentVideoId;
                return (
                  <button
                    key={ep.videoId}
                    onClick={() => handleEpisodeClick(ep.videoId)}
                    className={[
                      "w-9 h-9 rounded-lg text-xs font-bold transition-all",
                      isActive
                        ? "bg-primary text-white cursor-default"
                        : "bg-white/5 hover:bg-primary/20 text-white/50 hover:text-primary border border-white/10 hover:border-primary/40",
                    ].join(" ")}
                    title={ep.title}
                  >
                    {ep.episodeNumber}
                  </button>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );
}
