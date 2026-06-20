/**
 * LIVE SPORTS — Dedicated folder for the Multi-Bot Sports Intelligence Engine
 *
 * Features:
 *  • 4-bot scanner status strip (CricketCrawler / FootballCrawler / TennisBallBot / GlobalCrawler)
 *  • LIVE NOW — pinned matches with pulsing LIVE badge (auto-injected when a match starts)
 *  • STARTING SOON — pre-match window ≤ 15 min before kickoff
 *  • UPCOMING SCHEDULE — all future matches across 195 countries
 *  • Sport category tabs: All | Cricket | Football | Tennis | Basketball | Boxing | Athletics | Kabaddi
 *  • Official channel grid with self-healing health indicators
 *  • Auto-refresh every 30 s (synced to scanner bot cycle)
 *  • Auto-cleanup: finished matches disappear automatically (dynamic status engine)
 *  • Patrol robot status strip at bottom
 */
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Shell } from "@/components/layout/Shell";
import { MatchCard } from "@/components/sports/MatchCard";
import { SportsChannelCard } from "@/components/sports/SportsChannelCard";
import { PatrolStatus } from "@/components/sports/PatrolStatus";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  Activity, Radio, Trophy, Shield, Zap, Bot, Clock,
  TrendingUp, CheckCircle2, AlertTriangle, RefreshCw,
} from "lucide-react";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SportsChannel {
  id: string; name: string; sport: string; country: string; flag: string;
  description: string; isLive: boolean; viewers: number; tags: string[];
  legalNote: string; healthStatus: string; activeFeedId: string;
  activeFeedLabel: string; swapCount: number; lastChecked: string | null;
  feedCount: number; logoUrl?: string;
}

export interface MatchEntry {
  id: string; sport: string; title: string; homeTeam: string; awayTeam: string;
  homeFlag: string; awayFlag: string; competition: string; scheduledAt: string;
  status: "live" | "pre_match" | "upcoming" | "finished" | "postponed";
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

interface ScannerBotInfo {
  name:          string;
  sports:        string[];
  scanCycles:    number;
  injectCount:   number;
  cleanupCount:  number;
  preMatchCount: number;
  lastScanAt:    string | null;
  running:       boolean;
}

interface ScannerStatus {
  running:          boolean;
  botCount:         number;
  scanIntervalS:    number;
  totalScanCycles:  number;
  totalInjects:     number;
  totalCleanups:    number;
  totalPreMatch:    number;
  liveMatchesNow:   number;
  preMatchNow:      number;
  bots:             ScannerBotInfo[];
}

// ── Category tab config ───────────────────────────────────────────────────────

const TABS = [
  { id: "all",        label: "All Sports",    emoji: "🏆" },
  { id: "pakistan",   label: "🇵🇰 Pakistan", emoji: ""   },
  { id: "cricket",    label: "Cricket",       emoji: "🏏" },
  { id: "football",   label: "Football",      emoji: "⚽" },
  { id: "tennis",     label: "Tennis",        emoji: "🎾" },
  { id: "basketball", label: "Basketball",    emoji: "🏀" },
  { id: "boxing",     label: "Boxing",        emoji: "🥊" },
  { id: "athletics",  label: "Athletics",     emoji: "🏃" },
  { id: "kabaddi",    label: "Kabaddi",       emoji: "🤼" },
] as const;

type TabId = typeof TABS[number]["id"];

// ── Fetch helper ──────────────────────────────────────────────────────────────

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json() as Promise<T>;
}

// ── Scanner status strip ──────────────────────────────────────────────────────

function ScannerStrip({ scanner }: { scanner: ScannerStatus | null }) {
  if (!scanner) return null;

  const BOT_EMOJI: Record<string, string> = {
    CricketCrawler:  "🏏",
    FootballCrawler: "⚽",
    TennisBallBot:   "🎾",
    GlobalCrawler:   "🌍",
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-2xl border border-emerald-500/20 bg-emerald-500/6 p-4"
    >
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <Bot className="w-5 h-5 text-emerald-400" />
        <div>
          <p className="text-white font-bold text-sm">Multi-Bot Sports Engine</p>
          <p className="text-white/35 text-xs">
            {scanner.botCount} crawler bots · {scanner.scanIntervalS}s scan cycle · 24/7
          </p>
        </div>
        <div className={cn(
          "ml-auto flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border",
          scanner.running
            ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
            : "border-red-500/30 bg-red-500/15 text-red-400",
        )}>
          <span className={cn("w-1.5 h-1.5 rounded-full", scanner.running ? "bg-emerald-400 animate-pulse" : "bg-red-400")} />
          {scanner.running ? "ACTIVE" : "STOPPED"}
        </div>
      </div>

      {/* Bot grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {scanner.bots.map((bot) => (
          <div
            key={bot.name}
            className="rounded-xl border border-white/8 bg-white/4 p-3"
          >
            <div className="flex items-center gap-1.5 mb-2">
              <span className="text-base">{BOT_EMOJI[bot.name] ?? "🤖"}</span>
              <p className="text-white/80 text-xs font-bold truncate">{bot.name}</p>
              {bot.running && (
                <span className="ml-auto w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
              )}
            </div>
            <div className="grid grid-cols-3 gap-1 text-center">
              <div>
                <p className="text-emerald-400 font-black text-sm">{bot.injectCount}</p>
                <p className="text-white/25 text-[9px]">inject</p>
              </div>
              <div>
                <p className="text-red-400 font-black text-sm">{bot.cleanupCount}</p>
                <p className="text-white/25 text-[9px]">clean</p>
              </div>
              <div>
                <p className="text-yellow-400 font-black text-sm">{bot.scanCycles}</p>
                <p className="text-white/25 text-[9px]">scans</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Aggregate stats */}
      <div className="flex items-center gap-6 text-xs text-white/40 border-t border-white/6 pt-3">
        <span className="flex items-center gap-1">
          <TrendingUp className="w-3 h-3 text-emerald-400" />
          {scanner.totalScanCycles.toLocaleString()} total scans
        </span>
        <span className="flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          {scanner.totalInjects} injections
        </span>
        <span className="flex items-center gap-1">
          <AlertTriangle className="w-3 h-3 text-red-400" />
          {scanner.totalCleanups} cleanups
        </span>
        <span className="flex items-center gap-1">
          <Clock className="w-3 h-3 text-yellow-400" />
          {scanner.totalPreMatch} pre-match alerts
        </span>
      </div>
    </motion.div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function Sports() {
  const [tab, setTab]             = useState<TabId>("all");
  const [channels, setChannels]   = useState<SportsChannel[]>([]);
  const [schedule, setSchedule]   = useState<MatchEntry[]>([]);
  const [patrol, setPatrol]       = useState<PatrolReport | null>(null);
  const [scanner, setScanner]     = useState<ScannerStatus | null>(null);
  const [loadingCh, setLoadingCh] = useState(true);
  const [loadingSc, setLoadingSc] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const loadAll = useCallback((sport: TabId) => {
    // "pakistan" tab → filter by country, not by sport category
    const chQs = sport === "all"
      ? ""
      : sport === "pakistan"
        ? "?country=PK"
        : `?sport=${sport}`;
    const scQs = sport === "all" || sport === "pakistan" ? "" : `?sport=${sport}`;

    setLoadingCh(true);
    fetchJson<{ items: SportsChannel[] }>(`/api/sports/channels${chQs}`)
      .then((d) => setChannels(d.items))
      .catch(console.error)
      .finally(() => setLoadingCh(false));

    setLoadingSc(true);
    fetchJson<{ matches: MatchEntry[] }>(`/api/sports/schedule${scQs}`)
      .then((d) => setSchedule(d.matches))
      .catch(console.error)
      .finally(() => setLoadingSc(false));

    fetchJson<PatrolReport>("/api/sports/patrol/report")
      .then(setPatrol)
      .catch(console.error);

    fetchJson<ScannerStatus>("/api/sports/scanner/status")
      .then(setScanner)
      .catch(console.error);

    setLastRefresh(new Date());
  }, []);

  useEffect(() => {
    loadAll(tab);
    // Auto-refresh every 30 s (synced to scanner bot cycle)
    const id = setInterval(() => loadAll(tab), 30_000);
    return () => clearInterval(id);
  }, [tab, loadAll]);

  // Partition by status — finished matches are excluded automatically
  const liveMatches  = schedule.filter((m) => m.status === "live");
  const preMatches   = schedule.filter((m) => m.status === "pre_match");
  const upcoming     = schedule.filter((m) => m.status === "upcoming");

  const totalActive = liveMatches.length + preMatches.length;

  return (
    <Shell>
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

        {/* ── Page header ───────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <Trophy className="w-7 h-7 text-yellow-400" />
              <h1 className="text-3xl font-black text-white">LIVE SPORTS</h1>
              {totalActive > 0 && (
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  {liveMatches.length} LIVE
                  {preMatches.length > 0 && (
                    <span className="text-yellow-400 ml-1">+{preMatches.length} soon</span>
                  )}
                </span>
              )}
            </div>
            <p className="text-white/40 text-sm">
              4-bot engine · 195 countries · 8 sports · auto-inject &amp; auto-cleanup
            </p>
          </div>

          <div className="flex items-center gap-3">
            {/* Compliance badge */}
            <div className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-green-500/25 bg-green-500/8 text-green-400 text-xs font-semibold">
              <Shield className="w-3.5 h-3.5" />
              Zero-Copyright · AdMob Safe
            </div>
            {/* Refresh */}
            <button
              onClick={() => loadAll(tab)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 bg-white/5 text-white/40 hover:text-white hover:bg-white/10 text-xs transition-all"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {lastRefresh.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </button>
          </div>
        </div>

        {/* ── Multi-Bot Scanner Status ──────────────────────────────────────── */}
        <ScannerStrip scanner={scanner} />

        {/* ── Sport category tabs ───────────────────────────────────────────── */}
        <div className="flex items-center gap-2 flex-wrap">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition-all",
                tab === t.id
                  ? "bg-yellow-500/20 border border-yellow-500/40 text-yellow-300 shadow-[0_0_12px_rgba(234,179,8,0.2)]"
                  : "bg-white/5 border border-white/8 text-white/50 hover:text-white hover:bg-white/10",
              )}
            >
              {t.emoji} {t.label}
            </button>
          ))}
        </div>

        {/* ── LIVE NOW ─────────────────────────────────────────────────────── */}
        <AnimatePresence>
          {liveMatches.length > 0 && (
            <motion.section
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <div className="flex items-center gap-2 mb-4">
                <Radio className="w-5 h-5 text-red-400" />
                <h2 className="text-xl font-bold text-white">Live Now</h2>
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-xs font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  ON AIR · {liveMatches.length} MATCH{liveMatches.length !== 1 ? "ES" : ""}
                </span>
                <span className="ml-auto text-white/20 text-xs">Auto-removed when finished</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {liveMatches.map((match) => (
                  <MatchCard key={match.id} match={match} isLive />
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* ── STARTING SOON (pre_match ≤ 15 min) ───────────────────────────── */}
        <AnimatePresence>
          {preMatches.length > 0 && (
            <motion.section
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
            >
              <div className="flex items-center gap-2 mb-4">
                <Clock className="w-5 h-5 text-yellow-400" />
                <h2 className="text-xl font-bold text-white">Starting Soon</h2>
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-yellow-500/15 border border-yellow-500/25 text-yellow-400 text-xs font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
                  ≤ 15 MIN
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {preMatches.map((match) => (
                  <MatchCard key={match.id} match={match} isLive={false} />
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Empty state for live section */}
        {!loadingSc && liveMatches.length === 0 && preMatches.length === 0 && (
          <div className="rounded-2xl border border-white/8 bg-white/3 p-8 text-center">
            <Radio className="w-10 h-10 text-white/15 mx-auto mb-3" />
            <p className="text-white/40 font-semibold text-sm">No live matches right now</p>
            <p className="text-white/20 text-xs mt-1">
              Bots are scanning 24/7 — upcoming matches shown below
            </p>
          </div>
        )}

        {/* ── Official channels grid ────────────────────────────────────────── */}
        <section>
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-5 h-5 text-yellow-400" />
            <h2 className="text-xl font-bold text-white">Official Channels</h2>
            <span className="text-white/30 text-xs ml-auto">
              {channels.length} channels · self-healing feeds
            </span>
          </div>

          {loadingCh ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-36 rounded-2xl bg-white/5" />
              ))}
            </div>
          ) : channels.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-white/30">
              <Trophy className="w-10 h-10 mb-3 opacity-30" />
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
              <span className="text-white/30 text-xs ml-auto">{upcoming.length} scheduled</span>
            </div>
            {loadingSc ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-20 rounded-2xl bg-white/5" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {upcoming.map((match) => (
                  <MatchCard key={match.id} match={match} isLive={false} />
                ))}
              </div>
            )}
          </section>
        )}

        {/* ── Patrol robot status ───────────────────────────────────────────── */}
        <PatrolStatus report={patrol} onForcePatrol={() => loadAll(tab)} />

      </div>
    </Shell>
  );
}
