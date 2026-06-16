/**
 * MatchCard — displays a live or upcoming sports match.
 * Live matches show the animated score + minute counter.
 * Upcoming matches show a countdown and scheduled time.
 */
import { motion } from "framer-motion";
import { Link } from "wouter";
import { Radio, Clock, MapPin, Users } from "lucide-react";
import type { MatchEntry } from "@/pages/sports";

interface MatchCardProps {
  match:  MatchEntry;
  isLive: boolean;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatViewers(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(0)}K`;
  return `${n}`;
}

const SPORT_COLORS: Record<string, string> = {
  cricket:   "from-green-900/60  to-green-950/80  border-green-500/20",
  football:  "from-blue-900/60   to-blue-950/80   border-blue-500/20",
  boxing:    "from-red-900/60    to-red-950/80    border-red-500/20",
  athletics: "from-orange-900/60 to-orange-950/80 border-orange-500/20",
  kabaddi:   "from-purple-900/60 to-purple-950/80 border-purple-500/20",
  tennis:    "from-yellow-900/60 to-yellow-950/80 border-yellow-500/20",
  mixed:     "from-zinc-900/60   to-zinc-950/80   border-zinc-500/20",
};

const SPORT_EMOJI: Record<string, string> = {
  cricket: "🏏", football: "⚽", boxing: "🥊",
  athletics: "🏃", kabaddi: "🤼", tennis: "🎾",
};

export function MatchCard({ match, isLive }: MatchCardProps) {
  const colorClass = SPORT_COLORS[match.sport] ?? SPORT_COLORS["mixed"]!;
  const emoji      = SPORT_EMOJI[match.sport] ?? "🏆";

  const content = (
    <motion.div
      className={cn(
        "relative rounded-2xl border bg-gradient-to-br p-4 flex flex-col gap-3 h-full",
        colorClass,
        isLive ? "shadow-[0_0_30px_rgba(239,68,68,0.18)]" : "",
      )}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
    >
      {/* Top row: sport + live badge */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-white/40 flex items-center gap-1">
          {emoji} {match.competition}
        </span>
        {isLive ? (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600/90 text-white text-[10px] font-black shadow">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            LIVE {match.matchMinute != null ? `${match.matchMinute}'` : ""}
          </span>
        ) : (
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-white/50 text-[10px] font-semibold">
            <Clock className="w-2.5 h-2.5" />
            {formatDate(match.scheduledAt)} {formatTime(match.scheduledAt)}
          </span>
        )}
      </div>

      {/* Teams */}
      <div className="flex items-center gap-3">
        {/* Home */}
        <div className="flex-1 flex flex-col items-center gap-1">
          <span className="text-2xl leading-none">{match.homeFlag}</span>
          <span className="text-white text-xs font-bold text-center leading-tight">{match.homeTeam}</span>
          {isLive && match.scoreHome != null && (
            <span className="text-2xl font-black text-white">{match.scoreHome}</span>
          )}
        </div>

        {/* VS divider */}
        <div className="flex flex-col items-center gap-0.5">
          <span className="text-white/30 text-xs font-bold">VS</span>
          {isLive && (
            <span className="text-[9px] text-white/20 font-mono">
              {match.sport === "cricket" ? "runs" : ""}
            </span>
          )}
        </div>

        {/* Away */}
        <div className="flex-1 flex flex-col items-center gap-1">
          <span className="text-2xl leading-none">{match.awayFlag}</span>
          <span className="text-white text-xs font-bold text-center leading-tight">{match.awayTeam}</span>
          {isLive && match.scoreAway != null && (
            <span className="text-2xl font-black text-white">{match.scoreAway}</span>
          )}
        </div>
      </div>

      {/* Venue + viewers */}
      <div className="flex items-center justify-between text-[10px] text-white/30">
        <span className="flex items-center gap-1 truncate">
          <MapPin className="w-2.5 h-2.5 flex-shrink-0" />
          <span className="truncate">{match.venue}</span>
        </span>
        {isLive && match.viewers > 0 && (
          <span className="flex items-center gap-1 flex-shrink-0">
            <Users className="w-2.5 h-2.5" />
            {formatViewers(match.viewers)}
          </span>
        )}
      </div>

      {/* Legal source */}
      <div className="text-[9px] text-white/20 leading-tight border-t border-white/5 pt-2">
        📜 {match.legalSource}
      </div>

      {/* Watch link — only if channel available */}
      {match.channelId && (
        <Link href={`/sports/watch/${match.channelId}`}>
          <button
            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-bold transition-all"
            style={{
              background: isLive
                ? "linear-gradient(90deg, #e53e3e, #c53030)"
                : "rgba(255,255,255,0.08)",
              color: "white",
            }}
          >
            <Radio className="w-3 h-3" />
            {isLive ? "Watch Live" : "Set Reminder"}
          </button>
        </Link>
      )}
    </motion.div>
  );

  return content;
}

// Local cn helper
function cn(...classes: (string | false | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
