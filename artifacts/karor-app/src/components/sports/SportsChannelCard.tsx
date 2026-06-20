/**
 * SportsChannelCard — shows a single zero-copyright sports channel.
 * Displays health status from the link patrol bot (green/yellow/red indicator).
 * Links to the sports watch page which embeds the active YouTube feed.
 */
import { motion } from "framer-motion";
import { Link } from "wouter";
import { Play, AlertTriangle, CheckCircle, Clock, RefreshCw } from "lucide-react";
import type { SportsChannel } from "@/pages/sports";

interface Props {
  channel: SportsChannel;
}

function formatViewers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${Math.round(n / 1_000)}K`;
  return `${n}`;
}

const HEALTH_CONFIG = {
  healthy:   { icon: CheckCircle,   color: "text-green-400",  bg: "bg-green-500/10 border-green-500/20",  label: "Live" },
  degraded:  { icon: Clock,         color: "text-yellow-400", bg: "bg-yellow-500/10 border-yellow-500/20", label: "Slow" },
  dead:      { icon: AlertTriangle, color: "text-red-400",    bg: "bg-red-500/10 border-red-500/20",      label: "Down" },
  unchecked: { icon: RefreshCw,     color: "text-white/30",   bg: "bg-white/5 border-white/10",           label: "Checking…" },
} as const;

const SPORT_EMOJI: Record<string, string> = {
  cricket: "🏏", football: "⚽", boxing: "🥊",
  athletics: "🏃", kabaddi: "🤼", tennis: "🎾",
  basketball: "🏀", mixed: "🏆",
  general: "📺", news: "📰", entertainment: "🎭",
};

export function SportsChannelCard({ channel }: Props) {
  const health = HEALTH_CONFIG[channel.healthStatus as keyof typeof HEALTH_CONFIG]
    ?? HEALTH_CONFIG["unchecked"];
  const HealthIcon = health.icon;
  const emoji = SPORT_EMOJI[channel.sport] ?? "🏆";
  const isDead = channel.healthStatus === "dead";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: isDead ? 0.45 : 1, scale: 1 }}
      transition={{ duration: 0.3 }}
      className={`relative rounded-2xl border bg-zinc-900/80 overflow-hidden transition-all ${isDead ? "grayscale" : ""}`}
    >
      {/* Top section */}
      <div className="p-4 flex flex-col gap-3">
        {/* Name + flag + logo */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {channel.logoUrl ? (
              <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/10 flex items-center justify-center overflow-hidden flex-shrink-0">
                <img
                  src={channel.logoUrl}
                  alt={channel.name}
                  className="w-7 h-7 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    const p = e.currentTarget.parentElement;
                    if (p) p.innerHTML = `<span class="text-base leading-none">${channel.flag}</span>`;
                  }}
                />
              </div>
            ) : (
              <span className="text-lg leading-none flex-shrink-0">{channel.flag}</span>
            )}
            <div className="min-w-0">
              <span className="text-white font-bold text-sm leading-tight line-clamp-1 block">{channel.name}</span>
              <span className="text-xs text-white/30">{emoji} {channel.sport}</span>
            </div>
          </div>

          {/* Health badge */}
          <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${health.bg} ${health.color} flex-shrink-0`}>
            <HealthIcon className="w-2.5 h-2.5" />
            {health.label}
          </div>
        </div>

        {/* Description */}
        <p className="text-white/40 text-[11px] leading-relaxed line-clamp-2">
          {channel.description}
        </p>

        {/* Stats row */}
        <div className="flex items-center gap-3 text-[10px] text-white/25">
          {channel.isLive && channel.viewers > 0 && (
            <span>👁 {formatViewers(channel.viewers)} watching</span>
          )}
          <span>{channel.feedCount} feeds</span>
          {channel.swapCount > 0 && (
            <span className="text-yellow-400/60">⚡ {channel.swapCount} auto-swap{channel.swapCount !== 1 ? "s" : ""}</span>
          )}
        </div>

        {/* Active feed indicator */}
        <div className="flex items-center gap-1.5 text-[10px] text-white/20">
          <span className={`w-1.5 h-1.5 rounded-full ${channel.healthStatus === "healthy" ? "bg-green-500 animate-pulse" : "bg-white/20"}`} />
          {channel.activeFeedLabel} feed active
        </div>
      </div>

      {/* Watch button */}
      <Link href={`/sports/watch/${channel.id}`}>
        <button
          disabled={isDead}
          className="w-full flex items-center justify-center gap-2 py-3 text-sm font-bold transition-all border-t border-white/8"
          style={{
            background: isDead
              ? "rgba(255,255,255,0.03)"
              : "linear-gradient(90deg, rgba(212,175,55,0.15), rgba(255,215,0,0.08))",
            color: isDead ? "rgba(255,255,255,0.2)" : "#D4AF37",
          }}
        >
          <Play className="w-3.5 h-3.5" fill="currentColor" />
          {isDead ? "Feed Down" : channel.isLive ? "Watch Live" : "Watch Now"}
        </button>
      </Link>
    </motion.div>
  );
}
