/**
 * Admin Bot Control Panel — /admin/bots
 *
 * Password-protected (same ADMIN_SECRET as admin-content).
 * Shows live bot status, per-section toggles, run logs, and manual trigger buttons.
 */
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Bot, Play, RefreshCw, Power, AlertCircle, CheckCircle2,
  Loader2, Film, Tv, PlaySquare, Radio, Clock, Activity,
  ChevronDown, ChevronUp, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

const BASE   = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api    = (p: string) => `${BASE}/api${p}`;
const SS_KEY = "karor_admin_secret";

// ── Types ─────────────────────────────────────────────────────────────────────
interface BotStatus {
  section:       string;
  intervalLabel: string;
  isRunning:     boolean;
  lastRunAt:     string | null;
  nextRunAt:     string | null;
  enabled:       boolean;
  totalAdded:    number;
}
interface LogEntry {
  id: number; section: string; country: string;
  itemsAdded: number; status: string; message: string | null; ranAt: string;
}
interface StatusResponse { bots: BotStatus[]; }
interface LogsResponse   { logs: LogEntry[]; }

// ── Helpers ───────────────────────────────────────────────────────────────────
const ICONS: Record<string, React.ReactNode> = {
  movie: <Film className="w-5 h-5" />,
  drama: <Tv   className="w-5 h-5" />,
  clip:  <PlaySquare className="w-5 h-5" />,
  live:  <Radio className="w-5 h-5" />,
};
const SECTION_COLORS: Record<string, string> = {
  movie: "text-blue-400    bg-blue-500/15    border-blue-500/20",
  drama: "text-purple-400  bg-purple-500/15  border-purple-500/20",
  clip:  "text-emerald-400 bg-emerald-500/15 border-emerald-500/20",
  live:  "text-red-400     bg-red-500/15     border-red-500/20",
};
const SECTION_LABELS: Record<string, string> = {
  movie:"Movie Bot", drama:"Drama Bot", clip:"Clip Bot", live:"Live Match Bot",
};

function timeAgo(iso: string | null): string {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  const m    = Math.floor(diff / 60000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
function timeUntil(iso: string | null): string {
  if (!iso) return "—";
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return "soon";
  const m = Math.floor(diff / 60000);
  if (m < 60)  return `in ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24)  return `in ${h}h`;
  return `in ${Math.floor(h / 24)}d`;
}

const STATUS_CHIP: Record<string, string> = {
  ok:      "text-emerald-300 bg-emerald-500/12 border border-emerald-500/20",
  error:   "text-red-300     bg-red-500/12     border border-red-500/20",
  skipped: "text-yellow-300  bg-yellow-500/12  border border-yellow-500/20",
};

// ── Bot card ──────────────────────────────────────────────────────────────────
function BotCard({
  bot, triggering, onToggle, onTrigger,
}: {
  bot:        BotStatus;
  triggering: boolean;
  onToggle:   (section: string, enabled: boolean) => void;
  onTrigger:  (section: string) => void;
}) {
  const color = SECTION_COLORS[bot.section] ?? "text-white bg-white/5 border-white/10";

  return (
    <motion.div layout className={cn(
      "rounded-2xl border p-4 transition-all",
      bot.enabled
        ? "bg-white/[0.03] border-white/10"
        : "bg-white/[0.01] border-white/5 opacity-60"
    )}>
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <div className={cn("w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0", color)}>
          {ICONS[bot.section]}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-sm">{SECTION_LABELS[bot.section]}</p>
          <p className="text-white/35 text-xs">{bot.intervalLabel}</p>
        </div>
        {bot.isRunning && (
          <div className="flex items-center gap-1.5 text-emerald-300 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Running
          </div>
        )}
        {/* Toggle */}
        <button
          onClick={() => onToggle(bot.section, !bot.enabled)}
          className={cn(
            "relative w-11 h-6 rounded-full transition-all flex-shrink-0",
            bot.enabled ? "bg-purple-600" : "bg-white/10"
          )}
        >
          <span className={cn(
            "absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all",
            bot.enabled ? "left-6" : "left-1"
          )} />
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        <div className="text-center p-2 rounded-xl bg-white/[0.03]">
          <p className="text-white font-bold text-lg">{bot.totalAdded}</p>
          <p className="text-white/30 text-[10px]">Added</p>
        </div>
        <div className="text-center p-2 rounded-xl bg-white/[0.03]">
          <p className="text-white/60 font-semibold text-sm">{timeAgo(bot.lastRunAt)}</p>
          <p className="text-white/30 text-[10px]">Last Run</p>
        </div>
        <div className="text-center p-2 rounded-xl bg-white/[0.03]">
          <p className="text-white/60 font-semibold text-sm">{timeUntil(bot.nextRunAt)}</p>
          <p className="text-white/30 text-[10px]">Next Run</p>
        </div>
      </div>

      {/* Run Now */}
      <button
        onClick={() => onTrigger(bot.section)}
        disabled={triggering || bot.isRunning || !bot.enabled}
        className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white/60 text-sm font-semibold hover:bg-white/10 disabled:opacity-30 transition-all"
      >
        {triggering
          ? <Loader2 className="w-4 h-4 animate-spin" />
          : <Zap className="w-4 h-4" />}
        Run Now
      </button>
    </motion.div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function AdminBotsPage() {
  const [secret,     setSecret]     = useState(() => sessionStorage.getItem(SS_KEY) ?? "");
  const [secretIn,   setSecretIn]   = useState("");
  const [authErr,    setAuthErr]    = useState("");
  const [status,     setStatus]     = useState<BotStatus[]>([]);
  const [logs,       setLogs]       = useState<LogEntry[]>([]);
  const [loading,    setLoading]    = useState(false);
  const [triggering, setTriggering] = useState<Record<string, boolean>>({});
  const [toggling,   setToggling]   = useState<Record<string, boolean>>({});
  const [showLogs,   setShowLogs]   = useState(false);
  const [trigAll,    setTrigAll]    = useState(false);

  const hdrs = useCallback(() => ({
    "X-Admin-Secret": secret, "Content-Type": "application/json",
  }), [secret]);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(api("/bots/status"), { headers: hdrs() });
      if (res.status === 401 || res.status === 503) {
        setSecret(""); sessionStorage.removeItem(SS_KEY); return;
      }
      const d = await res.json() as StatusResponse;
      setStatus(d.bots ?? []);
    } catch { /* ignore */ }
  }, [hdrs]);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch(api("/bots/logs?limit=30"), { headers: hdrs() });
      const d   = await res.json() as LogsResponse;
      setLogs(d.logs ?? []);
    } catch { /* ignore */ }
  }, [hdrs]);

  const refresh = useCallback(async () => {
    setLoading(true);
    await Promise.allSettled([fetchStatus(), fetchLogs()]);
    setLoading(false);
  }, [fetchStatus, fetchLogs]);

  useEffect(() => {
    if (!secret) return;
    void refresh();
    const iv = setInterval(() => void fetchStatus(), 30_000);
    return () => clearInterval(iv);
  }, [secret, refresh, fetchStatus]);

  const handleToggle = async (section: string, enabled: boolean) => {
    setToggling(t => ({ ...t, [section]: true }));
    try {
      await fetch(api("/bots/toggle"), {
        method: "PUT", headers: hdrs(),
        body: JSON.stringify({ section, country: "ALL", enabled }),
      });
      await fetchStatus();
    } finally { setToggling(t => ({ ...t, [section]: false })); }
  };

  const handleTrigger = async (section: string) => {
    setTriggering(t => ({ ...t, [section]: true }));
    try {
      await fetch(api(`/bots/trigger/${section}`), { method: "POST", headers: hdrs() });
      setTimeout(() => void refresh(), 2000);
    } finally { setTriggering(t => ({ ...t, [section]: false })); }
  };

  const handleTriggerAll = async () => {
    setTrigAll(true);
    try {
      await fetch(api("/bots/trigger/all"), { method: "POST", headers: hdrs() });
      setTimeout(() => void refresh(), 3000);
    } finally { setTimeout(() => setTrigAll(false), 3000); }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault(); setAuthErr("");
    const res = await fetch(api("/bots/status"), { headers: { "X-Admin-Secret": secretIn } });
    if (res.status === 401 || res.status === 503) {
      const d = await res.json() as { error?: string };
      setAuthErr(d.error ?? "Unauthorized."); return;
    }
    sessionStorage.setItem(SS_KEY, secretIn);
    setSecret(secretIn); setSecretIn("");
  };

  // ── Auth gate ───────────────────────────────────────────────────────────────
  if (!secret) {
    return (
      <div className="min-h-screen bg-[#07070f] flex items-center justify-center p-4">
        <motion.div initial={{ opacity:0, y:20 }} animate={{ opacity:1, y:0 }}
          className="w-full max-w-sm bg-white/[0.03] border border-white/10 rounded-2xl p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/20 flex items-center justify-center">
              <Lock className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <h1 className="text-white font-bold text-lg">Bot Control</h1>
              <p className="text-white/30 text-sm">Admin Access Required</p>
            </div>
          </div>
          <form onSubmit={handleLogin} className="space-y-3">
            <input type="password" value={secretIn} onChange={e => setSecretIn(e.target.value)}
              placeholder="Enter admin secret…" autoFocus
              className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder:text-white/25 focus:outline-none focus:border-purple-500/40"/>
            {authErr && (
              <p className="text-red-300 text-sm flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4"/>{authErr}
              </p>
            )}
            <button type="submit"
              className="w-full py-3 rounded-xl bg-purple-600 text-white font-bold text-sm hover:bg-purple-500 transition-colors">
              Sign In
            </button>
          </form>
          <p className="text-white/20 text-xs mt-4 text-center">
            Set <code className="text-white/30">ADMIN_SECRET</code> in Replit Secrets.
          </p>
        </motion.div>
      </div>
    );
  }

  const allEnabled = status.length > 0 && status.every(b => b.enabled);

  return (
    <div className="min-h-screen bg-[#07070f] px-4 pt-6 pb-16 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600/20 border border-purple-500/20 flex items-center justify-center">
            <Bot className="w-5 h-5 text-purple-400" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-white">Content Bots</h1>
            <p className="text-white/30 text-sm mt-0.5">Automated global media ingestion</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void refresh()}
            className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-white/10 transition-colors">
            <RefreshCw className={cn("w-4 h-4 text-white/50", loading && "animate-spin")} />
          </button>
          <button onClick={handleTriggerAll} disabled={trigAll}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 text-white text-sm font-bold hover:bg-purple-500 disabled:opacity-50 transition-colors">
            {trigAll ? <Loader2 className="w-4 h-4 animate-spin"/> : <Play className="w-4 h-4"/>}
            Run All
          </button>
          <button onClick={() => { setSecret(""); sessionStorage.removeItem(SS_KEY); }}
            className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center hover:bg-red-500/15 hover:border-red-500/20 transition-all">
            <Lock className="w-4 h-4 text-white/30" />
          </button>
        </div>
      </div>

      {/* Master toggle */}
      <div className="flex items-center justify-between p-4 rounded-2xl bg-white/[0.03] border border-white/8 mb-6">
        <div className="flex items-center gap-3">
          <Power className={cn("w-5 h-5", allEnabled ? "text-emerald-400" : "text-white/30")} />
          <div>
            <p className="text-white font-semibold text-sm">All Bots</p>
            <p className="text-white/30 text-xs">
              {allEnabled ? "All bots are active and running on schedule" : "Some bots are paused"}
            </p>
          </div>
        </div>
        <button
          onClick={() => status.forEach(b => { void handleToggle(b.section, !allEnabled); })}
          className={cn("relative w-12 h-6 rounded-full transition-all", allEnabled ? "bg-emerald-600" : "bg-white/10")}
        >
          <span className={cn("absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-all",
            allEnabled ? "left-7" : "left-1")} />
        </button>
      </div>

      {/* Bot cards */}
      {status.length === 0 ? (
        <div className="grid grid-cols-2 gap-3 mb-6">
          {[1,2,3,4].map(i => (
            <div key={i} className="h-52 rounded-2xl bg-white/[0.03] border border-white/8 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          {status.map(bot => (
            <BotCard
              key={bot.section} bot={bot}
              triggering={!!(triggering[bot.section] || toggling[bot.section])}
              onToggle={handleToggle}
              onTrigger={handleTrigger}
            />
          ))}
        </div>
      )}

      {/* Activity log */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/8 overflow-hidden">
        <button
          onClick={() => { setShowLogs(v => !v); if (!showLogs) void fetchLogs(); }}
          className="w-full flex items-center justify-between px-4 py-3 hover:bg-white/3 transition-colors"
        >
          <div className="flex items-center gap-2 text-white/60">
            <Activity className="w-4 h-4" />
            <span className="text-sm font-semibold">Activity Log</span>
            <span className="text-[11px] text-white/25 ml-1">last 30 runs</span>
          </div>
          {showLogs
            ? <ChevronUp className="w-4 h-4 text-white/30"/>
            : <ChevronDown className="w-4 h-4 text-white/30"/>}
        </button>

        <AnimatePresence>
          {showLogs && (
            <motion.div initial={{ height:0 }} animate={{ height:"auto" }} exit={{ height:0 }}
              className="overflow-hidden border-t border-white/8">
              {logs.length === 0 ? (
                <p className="text-white/25 text-sm text-center py-8">
                  No logs yet — run a bot to see activity.
                </p>
              ) : (
                <div className="divide-y divide-white/5">
                  {logs.map(log => (
                    <div key={log.id}
                      className="flex items-center gap-3 px-4 py-2.5 hover:bg-white/2 transition-colors">
                      <div className={cn("flex-shrink-0", SECTION_COLORS[log.section]?.split(" ")[0] ?? "text-white/40")}>
                        {ICONS[log.section] ?? <Bot className="w-4 h-4"/>}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-white/70 text-sm font-medium capitalize">{log.section}</span>
                          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-semibold",
                            STATUS_CHIP[log.status] ?? "text-white/30 bg-white/5")}>
                            {log.status}
                          </span>
                          {log.itemsAdded > 0 && (
                            <span className="text-emerald-400 text-[11px]">+{log.itemsAdded} added</span>
                          )}
                        </div>
                        {log.message && (
                          <p className="text-white/25 text-[11px] truncate mt-0.5">{log.message}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-white/20 text-[11px] flex-shrink-0">
                        <Clock className="w-3 h-3"/>
                        {timeAgo(log.ranAt)}
                      </div>
                      {log.status === "ok"
                        ? <CheckCircle2 className="w-4 h-4 text-emerald-400/60 flex-shrink-0"/>
                        : log.status === "error"
                        ? <AlertCircle  className="w-4 h-4 text-red-400/60 flex-shrink-0"/>
                        : null}
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
