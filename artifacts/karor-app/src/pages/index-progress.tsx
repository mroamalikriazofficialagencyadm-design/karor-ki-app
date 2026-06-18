/**
 * Index Progress — Real-time mass-indexing dashboard.
 * Polls /api/bots/index-progress every 5 seconds and shows:
 *  - Animated progress bar toward 100,000 target
 *  - Breakdown by source (pool, archive, yt-scraper, tmdb)
 *  - Breakdown by content type (drama, movie, clip, live)
 *  - Indexing rate and projected time to completion
 */
import { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Database, Zap, Clock, TrendingUp, Film, Tv, PlaySquare, Radio, Archive, Youtube, Globe } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { DesktopSidebar } from "@/components/layout/DesktopSidebar";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";
const TARGET = 100_000;

interface ProgressData {
  total:          number;
  target:         number;
  percentage:     number;
  remaining:      number;
  recentHourRate: number;
  projectedHours: number | null;
  bySource:       Record<string, number>;
  byType:         Record<string, number>;
}

const SOURCE_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  pool:          { label: "Curated Pool",     icon: <Database className="w-4 h-4" />, color: "text-yellow-400" },
  archive:       { label: "Archive.org",      icon: <Archive  className="w-4 h-4" />, color: "text-blue-400" },
  "yt-scraper":  { label: "YT Scraper",       icon: <Youtube  className="w-4 h-4" />, color: "text-red-400" },
  tmdb:          { label: "TMDB Trailers",    icon: <Globe    className="w-4 h-4" />, color: "text-purple-400" },
};

const TYPE_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  drama:  { label: "Dramas",      icon: <Tv          className="w-4 h-4" />, color: "text-purple-400" },
  movie:  { label: "Movies",      icon: <Film        className="w-4 h-4" />, color: "text-blue-400" },
  clip:   { label: "Short Clips", icon: <PlaySquare  className="w-4 h-4" />, color: "text-emerald-400" },
  live:   { label: "Live",        icon: <Radio       className="w-4 h-4" />, color: "text-red-400" },
};

function fmtNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000)     return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function fmtHours(h: number | null): string {
  if (h === null || h <= 0) return "—";
  if (h < 1) return "< 1 hour";
  if (h < 24) return `~${h} hours`;
  const days = Math.ceil(h / 24);
  return `~${days} days`;
}

function StatCard({
  icon, label, value, sub, color,
}: { icon: React.ReactNode; label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col gap-1">
      <div className={`flex items-center gap-2 text-sm ${color}`}>
        {icon}
        <span>{label}</span>
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
      {sub && <div className="text-xs text-white/40">{sub}</div>}
    </div>
  );
}

function BarRow({ label, icon, color, count, total }: {
  label: string; icon: React.ReactNode; color: string; count: number; total: number;
}) {
  const pct = total > 0 ? (count / total) * 100 : 0;
  return (
    <div className="flex items-center gap-3">
      <div className={`${color} shrink-0`}>{icon}</div>
      <div className="flex-1 min-w-0">
        <div className="flex justify-between text-sm mb-1">
          <span className="text-white/70 truncate">{label}</span>
          <span className="text-white font-mono ml-2">{fmtNum(count)}</span>
        </div>
        <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
          <motion.div
            className={`h-full rounded-full ${color.replace("text-", "bg-")}`}
            initial={{ width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        </div>
      </div>
    </div>
  );
}

export default function IndexProgress() {
  const [data, setData] = useState<ProgressData | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [pulseKey, setPulseKey] = useState(0);

  const fetchProgress = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/api/bots/index-progress`);
      if (!res.ok) return;
      const json: ProgressData = await res.json();
      setData(prev => {
        if (prev && json.total !== prev.total) setPulseKey(k => k + 1);
        return json;
      });
      setLastUpdated(new Date());
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    void fetchProgress();
    const id = setInterval(fetchProgress, 5_000);
    return () => clearInterval(id);
  }, [fetchProgress]);

  const pct  = data?.percentage ?? 0;
  const total = data?.total ?? 0;

  return (
    <div className="flex min-h-screen bg-[#0a0a0a] text-white">
      <DesktopSidebar />
      <div className="flex-1 flex flex-col md:ml-64">
        <Header />
        <main className="flex-1 px-4 py-6 max-w-4xl mx-auto w-full">

          {/* Title */}
          <div className="mb-8 flex items-center gap-3">
            <div className="p-2 bg-yellow-500/20 rounded-lg">
              <TrendingUp className="w-6 h-6 text-yellow-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Mass-Indexing Progress</h1>
              <p className="text-white/50 text-sm">
                Target: {fmtNum(TARGET)} items · Updates every 5 seconds
                {lastUpdated && <> · Last sync: {lastUpdated.toLocaleTimeString()}</>}
              </p>
            </div>
          </div>

          {/* Big progress bar */}
          <div className="bg-white/5 border border-white/10 rounded-2xl p-6 mb-6">
            <div className="flex justify-between items-end mb-3">
              <div>
                <AnimatePresence mode="wait">
                  <motion.span
                    key={pulseKey}
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-5xl font-black text-white tabular-nums"
                  >
                    {fmtNum(total)}
                  </motion.span>
                </AnimatePresence>
                <span className="text-white/40 text-lg ml-2">/ {fmtNum(TARGET)}</span>
              </div>
              <span className="text-3xl font-bold text-yellow-400">{pct.toFixed(1)}%</span>
            </div>

            {/* Progress track */}
            <div className="h-5 bg-white/10 rounded-full overflow-hidden relative">
              <motion.div
                className="h-full bg-gradient-to-r from-yellow-500 via-orange-500 to-red-500 rounded-full relative"
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 1.2, ease: "easeOut" }}
              >
                {/* Shimmer */}
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent animate-pulse" />
              </motion.div>
            </div>

            {/* Milestone markers */}
            <div className="flex justify-between text-xs text-white/30 mt-2">
              {[0, 25, 50, 75, 100].map(m => (
                <span key={m} className={pct >= m ? "text-yellow-400/60" : ""}>{m}%</span>
              ))}
            </div>
          </div>

          {/* Stat cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <StatCard
              icon={<Database className="w-4 h-4" />}
              label="Indexed"
              value={fmtNum(total)}
              sub={`${fmtNum(data?.remaining ?? TARGET)} to go`}
              color="text-yellow-400"
            />
            <StatCard
              icon={<Zap className="w-4 h-4" />}
              label="This Hour"
              value={`+${fmtNum(data?.recentHourRate ?? 0)}`}
              sub="items added"
              color="text-emerald-400"
            />
            <StatCard
              icon={<Clock className="w-4 h-4" />}
              label="ETA"
              value={fmtHours(data?.projectedHours ?? null)}
              sub="at current rate"
              color="text-blue-400"
            />
            <StatCard
              icon={<TrendingUp className="w-4 h-4" />}
              label="Progress"
              value={`${pct.toFixed(1)}%`}
              sub="of 100k target"
              color="text-purple-400"
            />
          </div>

          {/* Breakdown grids */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            {/* By Source */}
            <div className="bg-white/5 border border-white/10 rounded-xl p-4">
              <h2 className="text-sm font-semibold text-white/60 uppercase tracking-wider mb-4">By Source</h2>
              <div className="flex flex-col gap-4">
                {Object.entries(data?.bySource ?? {}).map(([src, count]) => {
                  const meta = SOURCE_META[src] ?? { label: src, icon: <Database className="w-4 h-4"/>, color: "text-white/50" };
                  return (
                    <BarRow
                      key={src}
                      label={meta.label}
                      icon={meta.icon}
                      color={meta.color}
                      count={count}
                      total={total}
                    />
                  );
                })}
                {!data && (
                  <div className="animate-pulse space-y-3">
                    {[1,2,3].map(i => <div key={i} className="h-8 bg-white/5 rounded-lg" />)}
                  </div>
                )}
              </div>
            </div>

            {/* By Type */}
            <div className="bg-white/5 border border-white/10 rounded-xl p-4">
              <h2 className="text-sm font-semibold text-white/60 uppercase tracking-wider mb-4">By Content Type</h2>
              <div className="flex flex-col gap-4">
                {Object.entries(data?.byType ?? {}).map(([type, count]) => {
                  const meta = TYPE_META[type] ?? { label: type, icon: <Film className="w-4 h-4"/>, color: "text-white/50" };
                  return (
                    <BarRow
                      key={type}
                      label={meta.label}
                      icon={meta.icon}
                      color={meta.color}
                      count={count}
                      total={total}
                    />
                  );
                })}
                {!data && (
                  <div className="animate-pulse space-y-3">
                    {[1,2,3,4].map(i => <div key={i} className="h-8 bg-white/5 rounded-lg" />)}
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* Active bots status */}
          <div className="mt-4 bg-white/5 border border-white/10 rounded-xl p-4">
            <h2 className="text-sm font-semibold text-white/60 uppercase tracking-wider mb-3">Active Indexers</h2>
            <div className="flex flex-wrap gap-2">
              {[
                { label: "ArchiveBot",   sub: "Every 2h · archive.org bulk",   color: "bg-blue-500/20 text-blue-300 border-blue-500/20" },
                { label: "YT Scraper",   sub: "Every 4h · Pakistani dramas",   color: "bg-red-500/20 text-red-300 border-red-500/20" },
                { label: "TMDB Bot",     sub: "Every 2h · needs TMDB key",     color: "bg-purple-500/20 text-purple-300 border-purple-500/20" },
                { label: "DramaBot",     sub: "Every 2h · curated pool",       color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/20" },
                { label: "MovieBot",     sub: "Every 2h · curated pool",       color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/20" },
              ].map(b => (
                <div key={b.label} className={`px-3 py-2 rounded-lg border text-xs ${b.color}`}>
                  <div className="font-semibold">{b.label}</div>
                  <div className="opacity-60">{b.sub}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-white/30">
              💡 To unlock TMDB Bot (adds 30,000+ movie trailers), provide the <code className="bg-white/10 px-1 rounded">TMDB_API_KEY</code> secret.
            </p>
          </div>

        </main>
        <BottomNav />
      </div>
    </div>
  );
}
