/**
 * Sports — Zero-Copyright Live Sports Streaming Engine
 *
 * Features:
 *  • Live matches pinned to top with pulsing LIVE badge
 *  • Category tabs: All | Cricket | Football | Boxing | Athletics | Kabaddi
 *  • Self-healing channel grid (health status shown per card)
 *  • Auto-refreshes every 60 s to sync with patrol bot feed swaps
 *  • Upcoming match schedule with countdown timers
 *  • Patrol robot status strip at bottom
 */
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Shell } from "@/components/layout/Shell";
import { MatchCard } from "@/components/sports/MatchCard";
import { SportsChannelCard } from "@/components/sports/SportsChannelCard";
import { PatrolStatus } from "@/components/sports/PatrolStatus";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Activity, Radio, Trophy, Shield, Zap } from "lucide-react";

// ── Types mirroring the API ────────────────────────────────────────────────────
export interface SportsChannel {
  id: string; name: string; sport: string; country: string; flag: string;
  description: string; isLive: boolean; viewers: number; tags: string[];
  legalNote: string; healthStatus: string; activeFeedId: string;
  activeFeedLabel: string; swapCount: number; lastChecked: string | null;
  feedCount: number;
}

export interface MatchEntry {
  id: string; sport: string; title: string; homeTeam: string; awayTeam: string;
  homeFlag: string; awayFlag: string; competition: string; scheduledAt: string;
  status: "live" | "upcoming" | "finished" | "postponed";
  venue: string; channelId: string | null;
  scoreHome: number | null; scoreAway: number | null; matchMinute: number | null;
  viewers: number; legalSource: string;
}

interface PatrolReport {
  stats: {
    total: number; healthy: number; degraded: number; dead: number;
    swapsTotal: number; uptime: string; running: boolean;
    lastCycleAt: string | null;
  };
  log: { timestamp: string; channelId: string; type: string; message: string }[];
}

// ── Category config ───────────────────────────────────────────────────────────
const TABS = [
  { id: "all",       label: "All Sports",  emoji: "🏆" },
  { id: "cricket",   label: "Cricket",     emoji: "🏏" },
  { id: "football",  label: "Football",    emoji: "⚽" },
  { id: "boxing",    label: "Boxing",      emoji: "🥊" },
  { id: "athletics", label: "Athletics",   emoji: "🏃" },
  { id: "kabaddi",   label: "Kabaddi",     emoji: "🤼" },
] as const;

type TabId = typeof TABS[number]["id"];

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

export default function Sports() {
  const [tab, setTab]             = useState<TabId>("all");
  const [channels, setChannels]   = useState<SportsChannel[]>([]);
  const [schedule, setSchedule]   = useState<MatchEntry[]>([]);
  const [patrol, setPatrol]       = useState<PatrolReport | null>(null);
  const [loadingCh, setLoadingCh] = useState(true);
  const [loadingSc, setLoadingSc] = useState(true);

  // Fetch channels
  const loadChannels = (sport?: string) => {
    setLoadingCh(true);
    const qs = sport && sport !== "all" ? `?sport=${sport}` : "";
    fetchJson<{ items: SportsChannel[] }>(`/api/sports/channels${qs}`)
      .then((d) => setChannels(d.items))
      .catch(console.error)
      .finally(() => setLoadingCh(false));
  };

  // Fetch schedule
  const loadSchedule = (sport?: string) => {
    setLoadingSc(true);
    const qs = sport && sport !== "all" ? `?sport=${sport}` : "";
    fetchJson<{ matches: MatchEntry[] }>(`/api/sports/schedule${qs}`)
      .then((d) => setSchedule(d.matches))
      .catch(console.error)
      .finally(() => setLoadingSc(false));
  };

  // Fetch patrol report
  const loadPatrol = () => {
    fetchJson<PatrolReport>("/api/sports/patrol/report")
      .then(setPatrol)
      .catch(console.error);
  };

  useEffect(() => {
    loadChannels(tab);
    loadSchedule(tab);
    loadPatrol();
    // Auto-refresh every 60 s to sync with patrol bot swaps
    const id = setInterval(() => {
      loadChannels(tab);
      loadSchedule(tab);
      loadPatrol();
    }, 60_000);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const liveMatches = schedule.filter((m) => m.status === "live");
  const upcoming    = schedule.filter((m) => m.status === "upcoming");

  return (
    <Shell>
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">

        {/* ── Page header ───────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <Trophy className="w-7 h-7 text-yellow-400" />
              <h1 className="text-3xl font-black text-white">Live Sports</h1>
              {liveMatches.length > 0 && (
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  {liveMatches.length} LIVE
                </span>
              )}
            </div>
            <p className="text-white/40 text-sm">
              100% zero-copyright · Official public broadcaster streams · AdMob compliant · 195 nations
            </p>
          </div>

          {/* Compliance badge */}
          <div className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-green-500/25 bg-green-500/8 text-green-400 text-xs font-semibold">
            <Shield className="w-3.5 h-3.5" />
            Anti-Violation · Google Play Safe
          </div>
        </div>

        {/* ── Sport category tabs ───────────────────────────────────────────── */}
        <div className="flex items-center gap-2 flex-wrap">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all",
                tab === t.id
                  ? "bg-yellow-500/20 border border-yellow-500/40 text-yellow-300"
                  : "bg-white/5 border border-white/8 text-white/50 hover:text-white hover:bg-white/10"
              )}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>

        {/* ── LIVE NOW — pinned matches ─────────────────────────────────────── */}
        {liveMatches.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-4">
              <Radio className="w-5 h-5 text-red-400" />
              <h2 className="text-xl font-bold text-white">Live Now</h2>
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-xs font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                ON AIR
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {liveMatches.map((match) => (
                <MatchCard key={match.id} match={match} isLive />
              ))}
            </div>
          </section>
        )}

        {/* ── Channels grid ─────────────────────────────────────────────────── */}
        <section>
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-5 h-5 text-yellow-400" />
            <h2 className="text-xl font-bold text-white">Official Channels</h2>
            <span className="text-white/30 text-xs ml-auto">
              Self-healing · auto-swaps dead feeds
            </span>
          </div>

          {loadingCh ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-36 rounded-2xl bg-white/5" />
              ))}
            </div>
          ) : channels.length === 0 ? (
            <div className="flex flex-col items-center py-20 text-white/30">
              <Trophy className="w-12 h-12 mb-3 opacity-30" />
              <p>No channels found for this sport</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {channels.map((ch) => (
                <SportsChannelCard key={ch.id} channel={ch} />
              ))}
            </div>
          )}
        </section>

        {/* ── Upcoming schedule ─────────────────────────────────────────────── */}
        {upcoming.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-4">
              <Zap className="w-5 h-5 text-yellow-400" />
              <h2 className="text-xl font-bold text-white">Upcoming Matches</h2>
            </div>
            {loadingSc ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 rounded-2xl bg-white/5" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {upcoming.map((match) => (
                  <MatchCard key={match.id} match={match} isLive={false} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* ── Patrol robot status ───────────────────────────────────────────── */}
        <PatrolStatus report={patrol} onForcePatrol={loadPatrol} />
      </div>
    </Shell>
  );
}
