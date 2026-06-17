/**
 * NextEpisodeOverlay — shown when a video ends and auto-play is armed.
 *
 * Renders as an absolute overlay within the player container (not full-screen),
 * matching YouTube's own "next episode" UX but fully in-app.
 *
 * Timeline:
 *   - Mounts immediately after the between-episode interstitial dismisses
 *   - Counts down from `countdownSec` (default 5) to 0
 *   - Calls `onConfirm()` when countdown reaches 0
 *   - Calls `onCancel()` if the user clicks "Cancel"
 *
 * AdMob / Play Store compliance:
 *   - No ad element is shown here — the interstitial played before this mounts
 *   - This overlay sits WITHIN the player area, never covering unrelated content
 *   - The cancel action is clearly reachable at all times
 */
import { useEffect, useRef, useState } from "react";
import { Play, X } from "lucide-react";
import { detectEpisode } from "@/lib/episode-detect";
import { cn } from "@/lib/utils";

const CIRCUMFERENCE = 2 * Math.PI * 22; // radius = 22

export interface NextVideoInfo {
  id:           string;
  title:        string;
  channelTitle: string;
  thumbnailUrl: string;
}

interface NextEpisodeOverlayProps {
  nextVideo:    NextVideoInfo;
  countdownSec?: number;
  onConfirm:   () => void;
  onCancel:    () => void;
}

export function NextEpisodeOverlay({
  nextVideo,
  countdownSec = 5,
  onConfirm,
  onCancel,
}: NextEpisodeOverlayProps) {
  const [timeLeft, setTimeLeft] = useState(countdownSec);
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  useEffect(() => {
    if (timeLeft <= 0) {
      onConfirmRef.current();
      return;
    }
    const t = setTimeout(() => setTimeLeft(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [timeLeft]);

  const episodeInfo = detectEpisode(nextVideo.title);
  const progress    = timeLeft / countdownSec;
  const dashOffset  = CIRCUMFERENCE * (1 - progress);

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-end justify-end p-3 sm:p-5"
      style={{ background: "linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.4) 55%, transparent 100%)" }}>

      {/* Cancel button — top-right, always visible */}
      <button
        onClick={onCancel}
        className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 border border-white/20 hover:bg-white/20 transition-colors text-white/80 text-xs font-medium backdrop-blur-sm"
        aria-label="Cancel auto-play"
      >
        <X className="w-3 h-3" />
        Cancel
      </button>

      {/* Next episode card — bottom right */}
      <div className="flex items-end gap-3 max-w-full sm:max-w-sm w-full sm:w-auto ml-auto">

        {/* Countdown ring + play button */}
        <div className="relative flex-shrink-0 w-14 h-14 sm:w-16 sm:h-16">
          {/* SVG ring */}
          <svg
            className="absolute inset-0 w-full h-full -rotate-90"
            viewBox="0 0 52 52"
          >
            {/* Track */}
            <circle
              cx="26" cy="26" r="22"
              fill="none"
              stroke="rgba(255,255,255,0.15)"
              strokeWidth="3"
            />
            {/* Progress arc */}
            <circle
              cx="26" cy="26" r="22"
              fill="none"
              stroke="hsl(var(--primary))"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              style={{ transition: "stroke-dashoffset 0.95s linear" }}
            />
          </svg>
          {/* Play icon + countdown number */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-white font-black text-lg leading-none">{timeLeft}</span>
          </div>
        </div>

        {/* Thumbnail + info */}
        <button
          onClick={onConfirm}
          className="group flex items-center gap-3 min-w-0 flex-1 text-left hover:opacity-90 transition-opacity"
          aria-label={`Play next: ${nextVideo.title}`}
        >
          {/* Thumbnail */}
          <div className={cn(
            "relative flex-shrink-0 rounded-lg overflow-hidden border border-white/20",
            "w-24 h-[54px] sm:w-32 sm:h-[72px]",
            "group-hover:border-primary/60 transition-colors",
          )}>
            <img
              src={nextVideo.thumbnailUrl}
              alt={nextVideo.title}
              className="w-full h-full object-cover"
            />
            {/* Play hover overlay */}
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <Play className="w-5 h-5 text-white fill-white" />
            </div>
          </div>

          {/* Text info */}
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold text-primary/80 uppercase tracking-wider mb-0.5">
              {episodeInfo
                ? `Up Next · ${episodeInfo.seasonNum ? `S${String(episodeInfo.seasonNum).padStart(2,"0")}` : ""}E${String(episodeInfo.episodeNum).padStart(2,"0")}`
                : "Up Next"}
            </p>
            <p className="text-white font-semibold text-xs sm:text-sm line-clamp-2 leading-snug">
              {nextVideo.title}
            </p>
            <p className="text-white/45 text-[10px] sm:text-xs truncate mt-0.5">
              {nextVideo.channelTitle}
            </p>
          </div>
        </button>
      </div>
    </div>
  );
}
