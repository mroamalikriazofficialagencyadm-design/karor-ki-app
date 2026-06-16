/**
 * PatrolRobot — live status widget for the AI moderation patrol bot.
 * Polls /api/ugc/moderation/status every 15 seconds.
 */
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Shield, Zap, Eye, AlertTriangle, CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface PatrolStatus {
  patrol: {
    running:       boolean;
    totalRuns:     number;
    lastRunAt:     string | null;
    totalPurged:   number;
    nextRunIn:     string;
  };
  bannedUsers:   number;
  systemStatus:  string;
  layers: Array<{
    name:        string;
    status:      string;
    description: string;
  }>;
}

interface PatrolRobotProps {
  className?: string;
  compact?: boolean;
}

export function PatrolRobot({ className, compact = false }: PatrolRobotProps) {
  const [status, setStatus] = useState<PatrolStatus | null>(null);
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch("/api/ugc/moderation/status");
        if (res.ok) {
          const data = await res.json();
          setStatus(data);
          setPulse(true);
          setTimeout(() => setPulse(false), 800);
        }
      } catch { /* offline */ }
    };
    fetchStatus();
    const interval = setInterval(fetchStatus, 15_000);
    return () => clearInterval(interval);
  }, []);

  if (compact) {
    return (
      <div className={cn("flex items-center gap-2 px-3 py-1.5 rounded-full border", className,
        status?.patrol.running
          ? "bg-emerald-950/50 border-emerald-500/30"
          : "bg-zinc-900 border-white/10"
      )}>
        <div className={cn("w-2 h-2 rounded-full",
          status?.patrol.running ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"
        )} />
        <Shield className="w-3.5 h-3.5 text-emerald-400" />
        <span className="text-xs font-semibold text-emerald-300">AI Guard Active</span>
      </div>
    );
  }

  return (
    <div className={cn("rounded-2xl border bg-zinc-900/80 backdrop-blur-sm overflow-hidden", className,
      status?.patrol.running ? "border-emerald-500/20" : "border-white/10"
    )}>
      {/* Header */}
      <div className="flex items-center gap-3 p-4 border-b border-white/5">
        <motion.div
          animate={pulse ? { scale: [1, 1.3, 1] } : {}}
          className="w-10 h-10 rounded-xl bg-emerald-950/60 border border-emerald-500/30 flex items-center justify-center"
        >
          <Shield className="w-5 h-5 text-emerald-400" />
        </motion.div>
        <div>
          <h3 className="font-bold text-sm text-white">AI Moderation Robot</h3>
          <p className="text-xs text-white/40">24/7 Automated Safety Patrol</p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <div className={cn("w-2 h-2 rounded-full",
            status?.patrol.running ? "bg-emerald-400 animate-pulse" : "bg-zinc-600"
          )} />
          <span className={cn("text-xs font-semibold",
            status?.patrol.running ? "text-emerald-400" : "text-zinc-500"
          )}>
            {status ? (status.patrol.running ? "ACTIVE" : "IDLE") : "CONNECTING"}
          </span>
        </div>
      </div>

      {/* Stats */}
      {status && (
        <div className="grid grid-cols-3 divide-x divide-white/5 border-b border-white/5">
          {[
            { label: "Patrol Runs",   value: status.patrol.totalRuns,   icon: Eye },
            { label: "Content Purged", value: status.patrol.totalPurged, icon: AlertTriangle },
            { label: "Banned Users",  value: status.bannedUsers,         icon: Shield },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex flex-col items-center p-3 gap-1">
              <Icon className="w-3.5 h-3.5 text-white/30" />
              <span className="text-lg font-bold text-white">{value}</span>
              <span className="text-[10px] text-white/30 text-center leading-tight">{label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Moderation layers */}
      {status?.layers && (
        <div className="p-3 space-y-1.5">
          <p className="text-[10px] font-semibold text-white/30 uppercase tracking-wider px-1 mb-2">
            Security Layers
          </p>
          {status.layers.map((layer) => (
            <div key={layer.name} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-white/3 border border-white/5">
              <div className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0",
                layer.status === "active" ? "bg-emerald-400 animate-pulse" : "bg-zinc-600"
              )} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white/80 truncate">{layer.name}</p>
                <p className="text-[10px] text-white/30 truncate">{layer.description}</p>
              </div>
              <div className={cn("flex items-center gap-1 flex-shrink-0",
                layer.status === "active" ? "text-emerald-400" : "text-zinc-500"
              )}>
                {layer.status === "active"
                  ? <CheckCircle className="w-3.5 h-3.5" />
                  : <Zap className="w-3.5 h-3.5" />}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Last patrol info */}
      {status?.patrol.lastRunAt && (
        <div className="px-4 pb-3 text-[10px] text-white/20 text-center">
          Last scan: {new Date(status.patrol.lastRunAt).toLocaleTimeString()}
          {" · "}Next: {status.patrol.nextRunIn}
        </div>
      )}
    </div>
  );
}
