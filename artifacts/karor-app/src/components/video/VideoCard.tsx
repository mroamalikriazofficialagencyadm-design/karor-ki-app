import { useState } from "react";
import type { VideoItem } from "@workspace/api-client-react";
import { formatDistanceToNow } from "date-fns";
import { Play, Flag } from "lucide-react";
import { formatViewCount, parseDuration } from "@/lib/format";
import { getCountryFlag } from "@/lib/country-flags";
import { useAdMob } from "@/contexts/AdMobContext";
import { ReportVideoModal } from "./ReportVideoModal";

interface VideoCardProps {
  video: VideoItem;
  featured?: boolean;
}

export function VideoCard({ video, featured = false }: VideoCardProps) {
  const { interceptNavigation } = useAdMob();
  const [reportOpen, setReportOpen] = useState(false);

  const thumbnail = featured
    ? (video.thumbnails.high || video.thumbnails.medium || video.thumbnails.default)
    : (video.thumbnails.medium || video.thumbnails.high || video.thumbnails.default);

  const href = `/watch/${video.id}`;

  function handleClick(e: React.MouseEvent) {
    e.preventDefault();
    interceptNavigation(href);
  }

  const flag = getCountryFlag(video.regionCode);

  return (
    <a
      href={href}
      onClick={handleClick}
      className={`block group relative cursor-pointer ${featured ? "w-full" : "w-full flex flex-col gap-3"}`}
      data-testid={`card-video-${video.id}`}
    >
      {/* ── Thumbnail ──────────────────────────────────────────────────────── */}
      <div
        className={`relative overflow-hidden rounded-xl bg-card border border-white/5 transition-all duration-300 group-hover:border-primary/50 group-hover:shadow-[0_8px_30px_rgba(0,0,0,0.5)] group-hover:shadow-primary/20 ${
          featured ? "aspect-[21/9]" : "aspect-video"
        }`}
      >
        {thumbnail && (
          <img
            src={thumbnail.url}
            alt={video.title}
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            loading="lazy"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-60 group-hover:opacity-80 transition-opacity" />

        {/* Play button on hover */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 scale-90 group-hover:scale-100">
          <div className="w-16 h-16 rounded-full bg-primary/90 flex items-center justify-center text-primary-foreground shadow-[0_0_30px_rgba(255,193,7,0.6)] backdrop-blur-sm">
            <Play className="w-8 h-8 ml-1" fill="currentColor" />
          </div>
        </div>

        {/* Duration badge */}
        {video.duration && video.duration !== "P0D" && (
          <div className="absolute bottom-2 right-2 px-2 py-1 rounded bg-black/80 backdrop-blur-md text-xs font-medium text-white border border-white/10">
            {parseDuration(video.duration)}
          </div>
        )}

        {/* LIVE badge */}
        {video.liveStatus === "live" && (
          <div className="absolute top-2 left-2 px-2 py-1 rounded bg-red-600/90 backdrop-blur-md text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5 shadow-[0_0_10px_rgba(220,38,38,0.5)]">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            LIVE
          </div>
        )}

        {/* Country flag — top-right corner of thumbnail */}
        {video.regionCode && (
          <div
            className="absolute top-2 right-2 text-lg leading-none drop-shadow-md"
            title={video.regionCode}
          >
            {flag}
          </div>
        )}
      </div>

      {/* ── Metadata ──────────────────────────────────────────────────────── */}
      <div
        className={`flex flex-col ${
          featured
            ? "absolute bottom-0 left-0 right-0 p-8 bg-gradient-to-t from-black via-black/80 to-transparent"
            : "px-1"
        }`}
      >
        <h3
          className={`font-semibold line-clamp-2 text-foreground group-hover:text-primary transition-colors ${
            featured ? "text-3xl mb-2" : "text-sm"
          }`}
        >
          {video.title}
        </h3>

        <div
          className={`flex items-center text-muted-foreground ${
            featured ? "text-sm gap-4" : "text-xs gap-2 flex-wrap"
          }`}
        >
          {/* Flag + channel name */}
          <span className="flex items-center gap-1.5 font-medium text-white/80 hover:text-white transition-colors">
            <span className="text-sm leading-none">{flag}</span>
            <span>{video.channelTitle}</span>
          </span>
          <span className="w-1 h-1 rounded-full bg-white/30" />
          {video.viewCount && (
            <>
              <span>{formatViewCount(video.viewCount)} views</span>
              <span className="w-1 h-1 rounded-full bg-white/30" />
            </>
          )}
          <span>{formatDistanceToNow(new Date(video.publishedAt), { addSuffix: true })}</span>

          {/* Report button — appears on hover */}
          <button
            className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-1 rounded-md hover:bg-red-500/15 text-white/30 hover:text-red-400"
            title="Report this video"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setReportOpen(true);
            }}
          >
            <Flag className="w-3 h-3" />
          </button>
        </div>

        {featured && video.description && (
          <p className="mt-4 text-white/70 line-clamp-2 max-w-3xl text-sm leading-relaxed">
            {video.description}
          </p>
        )}
      </div>

      {/* DMCA / Report modal */}
      {reportOpen && (
        <ReportVideoModal
          videoTitle={video.title}
          videoUrl={`https://www.youtube.com/watch?v=${video.id}`}
          onClose={() => setReportOpen(false)}
        />
      )}
    </a>
  );
}
