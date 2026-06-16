/**
 * PatrolStatus — shows the 24/7 Link Patrol Robot Network status at the
 * bottom of the Sports page. Displays health summary + recent swap log.
 */
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, Shield, ChevronDown, ChevronUp, RefreshCw, AlertTriangle, CheckCircle, Zap } from "lucide-react";

interface PatrolReport {
  stats: {
    total: number; healthy: number; degraded: number; dead: number;
    swapsTotal: number; uptime: string; running: boolean;
    lastCycleAt: string | null;
  };
  log: {
    timestamp: string; channelId: string; type: string; message: string;
  }[];
}

interface Props {
  report: PatrolReport | null;
  onForcePatrol: () => void;
}

const TYPE_STYLES: Record<string, { color: string; icon: typeof Bot }> = {
  healthy:   { color: "text-green-400",  icon: CheckCircle },
  degraded:  { color: "text-yellow-400", icon: AlertTriangle },
  dead:      { color: "text-red-400",    icon: AlertTriangle },
  swapped:   { color: "text-blue-400",   icon: Zap },
  exhausted: { color: "text-red-500",    icon: AlertTriangle },
};

export function PatrolStatus({ report, onForcePatrol }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [forcing,  setForcing]  = useState(false);

  const stats = report?.stats;

  const handleForce = async () => {
    setForcing(true);
    try {
      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      await fetch(`${base}/api/sports/patrol/force`, { method: "POST" });
      onForcePatrol();
    } finally {
      setForcing(false);
    }
  };

  return (
    <section className="rounded-2xl border border-white/8 bg-zinc-950/60 overflow-hidden">
      {/* Header bar */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-white/3 transition-colors"
      >
        <div className="flex items-center gap-3">
          <Bot className="w-5 h-5 text-yellow-400" />
          <div className="text-left">
            <p className="text-sm font-bold text-white">
              Link Patrol Robot Network
              {stats?.running && (
                <span className="ml-2 text-[10px] font-normal px-2 py-0.5 rounded-full bg-green-500/15 text-green-400 border border-green-500/20">
                  ● RUNNING
                </span>
              )}
            </p>
            <p className="text-xs text-white/30">
              {stats
                ? `${stats.uptime} · ${stats.swapsTotal} auto-swaps · 60s patrol cycle`
                : "Loading patrol status…"
              }
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Health mini-bars */}
          {stats && (
            <div className="hidden sm:flex items-center gap-2 text-xs">
              <span className="text-green-400 font-bold">{stats.healthy}✓</span>
              {stats.degraded > 0 && <span className="text-yellow-400">{stats.degraded}~</span>}
              {stats.dead     > 0 && <span className="text-red-400">{stats.dead}✗</span>}
            </div>
          )}
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-white/30" />
          ) : (
            <ChevronDown className="w-4 h-4 text-white/30" />
          )}
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 space-y-4 border-t border-white/8">
              {/* Stats grid */}
              {stats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
                  {[
                    { label: "Total Channels", value: stats.total,       color: "text-white"       },
                    { label: "Healthy",         value: stats.healthy,     color: "text-green-400"   },
                    { label: "Degraded",        value: stats.degraded,    color: "text-yellow-400"  },
                    { label: "Auto-Swaps",      value: stats.swapsTotal,  color: "text-blue-400"    },
                  ].map(({ label, value, color }) => (
                    <div key={label} className="rounded-xl bg-white/5 border border-white/8 p-3 text-center">
                      <div className={`text-2xl font-black ${color}`}>{value}</div>
                      <div className="text-[10px] text-white/30 mt-0.5">{label}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Force patrol button */}
              <button
                onClick={handleForce}
                disabled={forcing}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-yellow-500/30 text-yellow-400 bg-yellow-500/8 hover:bg-yellow-500/15 transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${forcing ? "animate-spin" : ""}`} />
                {forcing ? "Patrolling…" : "Force Patrol Now"}
              </button>

              {/* Patrol log */}
              {report && report.log.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-white/40 mb-2">Recent Patrol Events</p>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1 custom-scroll">
                    {report.log.map((entry, i) => {
                      const cfg = TYPE_STYLES[entry.type] ?? TYPE_STYLES["healthy"]!;
                      const Icon = cfg.icon;
                      return (
                        <div key={i} className="flex items-start gap-2 text-[10px] font-mono">
                          <Icon className={`w-3 h-3 mt-0.5 flex-shrink-0 ${cfg.color}`} />
                          <span className="text-white/20">{entry.timestamp.slice(11, 19)}</span>
                          <span className={`${cfg.color} font-semibold`}>[{entry.type.toUpperCase()}]</span>
                          <span className="text-white/40 leading-relaxed">{entry.message}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Legal footer */}
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/3 border border-white/5 text-[10px] text-white/25">
                <Shield className="w-3.5 h-3.5 text-green-400/60 flex-shrink-0" />
                All feeds are official public-broadcaster or sports-governing-body streams.
                Zero piracy · Zero copyright infringement · AdMob policy compliant.
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
