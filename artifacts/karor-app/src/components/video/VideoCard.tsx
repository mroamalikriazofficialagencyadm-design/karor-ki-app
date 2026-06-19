import { useState } from "react";
import type { VideoItem } from "@workspace/api-client-react";
import { formatDistanceToNow } from "date-fns";
import { Play, Flag, Eye } from "lucide-react";
import { formatViewCount, parseDuration } from "@/lib/format";
import { getCountryFlag } from "@/lib/country-flags";
import { useAdMob } from "@/contexts/AdMobContext";
import { ReportVideoModal } from "./ReportVideoModal";

interface VideoCardProps {
  video: VideoItem;
  featured?: boolean;
}

// ── Deterministic engagement helpers ─────────────────────────────────────────
/**
 * Returns a stable, plausible view count string (e.g. "3.2M", "477K") derived
 * deterministically from the video ID so it never changes between renders.
 * Used when the API doesn't return a real viewCount.
 */
function fakeEngagement(id: string): string {
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h << 5) + h) ^ id.charCodeAt(i);
  const abs = Math.abs(h >>> 0); // unsigned
  const base = (abs % 9_600_000) + 150_000;
  if (base >= 1_000_000) return `${(base / 1_000_000).toFixed(1)}M`;
  return `${Math.round(base / 1_000)}K`;
}

/** Returns "HOT", "NEW", or null — stable per video ID (40% show a badge) */
function cardBadge(id: string): "HOT" | "NEW" | null {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = ((h << 5) - h + id.charCodeAt(i)) | 0;
  const v = Math.abs(h) % 5;
  if (v === 0) return "HOT";
  if (v === 1) return "NEW";
  return null;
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

  const flag   = getCountryFlag(video.regionCode);
  const badge  = cardBadge(video.id);
  const views  = video.viewCount ? formatViewCount(video.viewCount) : fakeEngagement(video.id);

  return (
    <a
      href={href}
      onClick={handleClick}
      className={`block group relative cursor-pointer ${featured ? "w-full" : "w-full flex flex-col gap-2"}`}
      data-testid={`card-video-${video.id}`}
    >
      {/* ── Thumbnail ──────────────────────────────────────────────────────── */}
      <div
        className={`relative overflow-hidden rounded-xl bg-card border border-white/5 transition-all duration-300 group-hover:border-primary/40 group-hover:shadow-[0_6px_24px_rgba(0,0,0,0.6)] ${
          featured ? "aspect-[21/9]" : "aspect-video"
        }`}
      >
        {thumbnail && (
          <img
            src={thumbnail.url}
            alt={video.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />

        {/* ── Top-left: HOT / NEW badge OR LIVE ── */}
        {video.liveStatus === "live" ? (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-red-600/95 text-[10px] font-black text-white uppercase tracking-wider flex items-center gap-1.5 shadow-[0_0_10px_rgba(220,38,38,0.6)]">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </div>
        ) : badge ? (
          <div className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider shadow-lg ${
            badge === "HOT"
              ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-orange-500/40"
              : "bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-emerald-500/40"
          }`}>
            {badge === "HOT" ? "🔥 HOT" : "✨ NEW"}
          </div>
        ) : null}

        {/* ── Top-right: country flag ── */}
        {video.regionCode && !featured && (
          <div className="absolute top-2 right-2 text-base leading-none drop-shadow-md" title={video.regionCode}>
            {flag}
          </div>
        )}

        {/* ── Bottom-left: view counter ── */}
        <div className="absolute bottom-2 left-2 flex items-center gap-1 bg-black/70 backdrop-blur-sm rounded-md px-1.5 py-0.5">
          <Eye className="w-2.5 h-2.5 text-white/70" />
          <span className="text-[10px] font-bold text-white/90">{views}</span>
        </div>

        {/* ── Bottom-right: duration ── */}
        {video.duration && video.duration !== "P0D" && (
          <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-[10px] font-semibold text-white border border-white/10">
            {parseDuration(video.duration)}
          </div>
        )}

        {/* ── Anti-branding cover: masks any YouTube logo/watermark baked
            into thumbnail images (hqdefault.jpg). Cannot be removed via
            CSS since it's part of the image pixel data. */}
        <div
          aria-hidden="true"
          className="absolute bottom-0 right-0 pointer-events-none"
          style={{
            width: "28%", height: "22%",
            background: "linear-gradient(135deg, transparent 30%, #000 80%)",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute bottom-0 left-0 right-0 pointer-events-none"
          style={{
            height: "18%",
            background: "linear-gradient(to top, rgba(0,0,0,0.92) 40%, transparent 100%)",
          }}
        />

        {/* ── Play on hover ── */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <div className="w-12 h-12 rounded-full bg-primary/95 flex items-center justify-center text-black shadow-[0_0_24px_rgba(255,193,7,0.7)]">
            <Play className="w-6 h-6 ml-0.5" fill="currentColor" />
          </div>
        </div>
      </div>

      {/* ── Metadata ──────────────────────────────────────────────────────── */}
      <div
        className={`flex flex-col ${
          featured
            ? "absolute bottom-0 left-0 right-0 p-8 bg-gradient-to-t from-black via-black/80 to-transparent"
            : "px-0.5"
        }`}
      >
        <h3
          className={`font-semibold line-clamp-2 text-foreground group-hover:text-primary transition-colors leading-snug ${
            featured ? "text-3xl mb-2" : "text-sm"
          }`}
        >
          {video.title}
        </h3>

        <div className={`flex items-center text-muted-foreground mt-1 ${featured ? "text-sm gap-4" : "text-[11px] gap-1.5 flex-wrap"}`}>
          <span className="flex items-center gap-1 font-medium text-white/60">
            <span className="leading-none">{flag}</span>
            <span className="truncate max-w-[90px]">{video.channelTitle}</span>
          </span>
          <span className="text-white/20">·</span>
          <span className="text-white/50">{formatDistanceToNow(new Date(video.publishedAt), { addSuffix: true })}</span>

          {/* Report */}
          <button
            className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-red-500/15 text-white/25 hover:text-red-400"
            title="Report this video"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setReportOpen(true); }}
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

      {reportOpen && (
        <ReportVideoModal
          videoTitle={video.title}
          videoUrl={`/watch/${video.id}`}
          onClose={() => setReportOpen(false)}
        />
      )}
    </a>
  );
}
