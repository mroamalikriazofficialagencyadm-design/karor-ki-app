/**
 * Self-Healing AI Dashboard
 *
 * Real-time view of all background bots that keep the app healthy:
 *  • Logo Bot     — proxies channel logos, retries on failure, reports persistent misses
 *  • Stream Bot   — checks video/stream URLs, marks dead ones inactive
 *  • App Monitor  — pings API routes every 2 min, alerts on degraded/down
 *  • Content Robot— fetches fresh IPTV channels/movies every 6 hours
 *
 * Data sources:
 *  GET /api/health/self-healing  — video + app health
 *  GET /api/content/robot/status — content robot
 *  GET /api/logo/stats           — logo proxy cache
 */
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bot, Shield, Tv2, Zap, RefreshCw, CheckCircle2,
  AlertTriangle, XCircle, Clock, Activity, Image,
  Server, Radio, Database, ChevronDown, ChevronUp,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ── Types ──────────────────────────────────────────────────────────────────────

interface SelfHealingData {
  status:  "healthy" | "degraded" | "critical";
  selfHealing: { started: boolean; lastVideoCheckAt: string | null; lastAppCheckAt: string | null };
  videos:  { total: number; active: number; inactive: number; replaced: number };
  appRoutes: Array<{ name: string; status: string; latencyMs: number | null; httpCode: number | null }>;
  recentEvents: Array<{ type: string; label: string; at: string }>;
  time: string;
}

interface RobotStatus {
  stats: { channels: { active: number; total: number }; movies: { active: number; total: number } };
  robot: { channelRefreshAt: string | null; movieRefreshAt: string | null; cycleCount: number; validator: { running: boolean; lastRunAt: string | null } };
}

interface LogoStats { cached: number; total: number; maxSize: number; ttlHours: number }

// ── Helpers ────────────────────────────────────────────────────────────────────

function buildApiUrl(path: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  return `${base}/api${path}`;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "never";
  const secs = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 5)    return "just now";
  if (secs < 60)   return `${secs}s ago`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

// ── Status pill ────────────────────────────────────────────────────────────────

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { cls: string; icon: React.ReactNode; label: string }> = {
    healthy:  { cls: "bg-green-500/15 text-green-400 border-green-500/25",  icon: <CheckCircle2  className="w-3 h-3" />, label: "Healthy"  },
    degraded: { cls: "bg-yellow-500/15 text-yellow-400 border-yellow-500/25", icon: <AlertTriangle className="w-3 h-3" />, label: "Degraded" },
    down:     { cls: "bg-red-500/15 text-red-400 border-red-500/25",        icon: <XCircle       className="w-3 h-3" />, label: "Down"     },
    critical: { cls: "bg-red-500/15 text-red-400 border-red-500/25",        icon: <XCircle       className="w-3 h-3" />, label: "Critical" },
  };
  const s = map[status] ?? map["degraded"];
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wide", s.cls)}>
      {s.icon}{s.label}
    </span>
  );
}

// ── Bot Card ───────────────────────────────────────────────────────────────────

interface BotCardProps {
  icon:    React.ReactNode;
  name:    string;
  status:  "healthy" | "degraded" | "down" | "idle";
  stats:   Array<{ label: string; value: string | number }>;
  lastRun: string | null;
  running?: boolean;
  color:   string;
  children?: React.ReactNode;
}

function BotCard({ icon, name, status, stats, lastRun, running, color, children }: BotCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "rounded-2xl border p-4 bg-zinc-900/80 transition-all",
        status === "healthy"  ? "border-green-500/20"  :
        status === "degraded" ? "border-yellow-500/20" :
        status === "down"     ? "border-red-500/20"    :
                                "border-white/8",
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2.5">
          <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center text-black", color)}>
            {icon}
          </div>
          <div>
            <p className="text-white font-semibold text-sm">{name}</p>
            {lastRun && (
              <p className="text-white/35 text-[10px] flex items-center gap-1 mt-0.5">
                <Clock className="w-2.5 h-2.5" /> Last run {timeAgo(lastRun)}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {running && (
            <span className="flex items-center gap-1 text-[10px] text-yellow-400 font-medium">
              <RefreshCw className="w-2.5 h-2.5 animate-spin" /> Running
            </span>
          )}
          <StatusPill status={status} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-3">
        {stats.map((s) => (
          <div key={s.label} className="bg-white/4 rounded-xl px-3 py-2">
            <p className="text-white/40 text-[10px] mb-0.5">{s.label}</p>
            <p className="text-white font-bold text-sm">{s.value}</p>
          </div>
        ))}
      </div>

      {children}
    </motion.div>
  );
}

// ── Event feed ─────────────────────────────────────────────────────────────────

const EVENT_ICON: Record<string, { icon: React.ReactNode; cls: string }> = {
  video_checked:      { icon: <CheckCircle2 className="w-3 h-3" />, cls: "text-green-400"  },
  marked_inactive:    { icon: <AlertTriangle className="w-3 h-3" />, cls: "text-yellow-400" },
  replacement_found:  { icon: <Zap          className="w-3 h-3" />, cls: "text-blue-400"   },
  app_check:          { icon: <Activity     className="w-3 h-3" />, cls: "text-purple-400" },
  logo_fixed:         { icon: <Image        className="w-3 h-3" />, cls: "text-cyan-400"   },
  logo_failed:        { icon: <XCircle      className="w-3 h-3" />, cls: "text-red-400"    },
};

function EventRow({ event }: { event: { type: string; label: string; at: string } }) {
  const meta = EVENT_ICON[event.type] ?? { icon: <Bot className="w-3 h-3" />, cls: "text-white/50" };
  return (
    <div className="flex items-start gap-2.5 py-2 border-b border-white/5 last:border-0">
      <span className={cn("mt-0.5 flex-shrink-0", meta.cls)}>{meta.icon}</span>
      <p className="text-white/70 text-[11px] leading-snug flex-1 min-w-0 break-words">{event.label}</p>
      <span className="text-white/25 text-[10px] flex-shrink-0 whitespace-nowrap">{timeAgo(event.at)}</span>
    </div>
  );
}

// ── Route health table ─────────────────────────────────────────────────────────

function RouteTable({ routes }: { routes: SelfHealingData["appRoutes"] }) {
  return (
    <div className="rounded-xl border border-white/8 overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-white/4">
          <tr>
            <th className="text-left px-3 py-2 text-white/40 font-medium">Route</th>
            <th className="text-left px-3 py-2 text-white/40 font-medium">Status</th>
            <th className="text-right px-3 py-2 text-white/40 font-medium">Latency</th>
          </tr>
        </thead>
        <tbody>
          {routes.map((r) => (
            <tr key={r.name} className="border-t border-white/5">
              <td className="px-3 py-2 text-white/60 font-mono">{r.name}</td>
              <td className="px-3 py-2"><StatusPill status={r.status} /></td>
              <td className={cn(
                "px-3 py-2 text-right font-mono",
                r.latencyMs == null ? "text-white/25" :
                r.latencyMs > 3000  ? "text-red-400"  :
                r.latencyMs > 1000  ? "text-yellow-400" : "text-green-400",
              )}>
                {r.latencyMs != null ? `${r.latencyMs}ms` : "—"}
              </td>
            </tr>
          ))}
          {routes.length === 0 && (
            <tr><td colSpan={3} className="px-3 py-4 text-center text-white/25">No routes checked yet</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function SelfHealingPage() {
  const [health,  setHealth]  = useState<SelfHealingData | null>(null);
  const [robot,   setRobot]   = useState<RobotStatus | null>(null);
  const [logos,   setLogos]   = useState<LogoStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastFetch, setLastFetch] = useState<Date | null>(null);
  const [showEvents, setShowEvents] = useState(true);

  const fetchAll = useCallback(async () => {
    try {
      const [h, r, l] = await Promise.all([
        fetch(buildApiUrl("/health/self-healing")).then((r) => r.ok ? r.json() as Promise<SelfHealingData> : null).catch(() => null),
        fetch(buildApiUrl("/content/robot/status")).then((r) => r.ok ? r.json() as Promise<RobotStatus>    : null).catch(() => null),
        fetch(buildApiUrl("/logo/stats")).then((r) => r.ok ? r.json() as Promise<LogoStats>                : null).catch(() => null),
      ]);
      if (h) setHealth(h);
      if (r) setRobot(r);
      if (l) setLogos(l);
      setLastFetch(new Date());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const t = setInterval(fetchAll, 15_000);
    return () => clearInterval(t);
  }, [fetchAll]);

  const overallStatus  = health?.status ?? "degraded";
  const allRoutesOk    = health?.appRoutes.every((r) => r.status === "healthy") ?? false;

  return (
    <div className="min-h-screen pt-4 pb-24 px-4 md:px-6 max-w-screen-xl mx-auto">

      {/* ── Page header ──────────────────────────────────────────────────────── */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            <Bot className="w-5 h-5 text-black" />
          </div>
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-white">Self-Healing AI</h1>
            <p className="text-white/40 text-sm">24/7 automated bots — detect, repair, report</p>
          </div>
          <div className="flex items-center gap-3">
            {lastFetch && (
              <span className="text-white/25 text-xs hidden sm:block">
                Updated {timeAgo(lastFetch.toISOString())}
              </span>
            )}
            <button
              onClick={fetchAll}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white text-xs transition-all"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
              Refresh
            </button>
          </div>
        </div>

        {/* Overall status banner */}
        <div className={cn(
          "flex items-center gap-3 px-4 py-3 rounded-2xl border",
          overallStatus === "healthy"  ? "bg-green-500/8 border-green-500/25"  :
          overallStatus === "critical" ? "bg-red-500/8 border-red-500/25"      :
                                         "bg-yellow-500/8 border-yellow-500/25",
        )}>
          {overallStatus === "healthy" ? (
            <CheckCircle2 className="w-5 h-5 text-green-400 flex-shrink-0" />
          ) : overallStatus === "critical" ? (
            <XCircle      className="w-5 h-5 text-red-400 flex-shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-yellow-400 flex-shrink-0" />
          )}
          <div>
            <p className={cn(
              "font-semibold text-sm",
              overallStatus === "healthy" ? "text-green-400" :
              overallStatus === "critical" ? "text-red-400" : "text-yellow-400",
            )}>
              System {overallStatus === "healthy" ? "Fully Operational" : overallStatus === "critical" ? "Critical Issues Detected" : "Degraded Performance"}
            </p>
            <p className="text-white/40 text-xs">
              {health?.selfHealing.started
                ? `All bots running · Last app check ${timeAgo(health.selfHealing.lastAppCheckAt)}`
                : "Bots starting up…"}
            </p>
          </div>
          <div className={cn(
            "ml-auto w-2.5 h-2.5 rounded-full flex-shrink-0",
            overallStatus === "healthy"  ? "bg-green-400 animate-pulse"  :
            overallStatus === "critical" ? "bg-red-400"                  : "bg-yellow-400 animate-pulse",
          )} />
        </div>
      </div>

      {/* ── Bot grid ─────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">

        {/* Logo Bot */}
        <BotCard
          icon={<Image className="w-4 h-4" />}
          name="Logo Bot"
          status="healthy"
          color="bg-cyan-400"
          lastRun={null}
          stats={[
            { label: "Cached logos", value: logos?.cached ?? "—" },
            { label: "Cache TTL",    value: logos ? `${logos.ttlHours}h` : "24h" },
          ]}
        >
          <p className="text-white/35 text-[10px]">
            Proxies all logos server-side · 3-source fallback chain (DB → Clearbit → initial)
          </p>
        </BotCard>

        {/* Stream Bot */}
        <BotCard
          icon={<Activity className="w-4 h-4" />}
          name="Stream Bot"
          status={health?.selfHealing.started ? "healthy" : "idle"}
          color="bg-blue-400"
          lastRun={health?.selfHealing.lastVideoCheckAt ?? null}
          stats={[
            { label: "Active",   value: health?.videos.active   ?? "—" },
            { label: "Replaced", value: health?.videos.replaced ?? "—" },
            { label: "Inactive", value: health?.videos.inactive ?? "—" },
            { label: "Total",    value: health?.videos.total    ?? "—" },
          ]}
        >
          <p className="text-white/35 text-[10px]">Checks 5 video IDs every 10 min via oEmbed · Auto-replaces dead links</p>
        </BotCard>

        {/* App Monitor */}
        <BotCard
          icon={<Server className="w-4 h-4" />}
          name="App Monitor"
          status={allRoutesOk ? "healthy" : (health ? "degraded" : "idle")}
          color="bg-purple-400"
          lastRun={health?.selfHealing.lastAppCheckAt ?? null}
          stats={[
            { label: "Routes OK",  value: health?.appRoutes.filter((r) => r.status === "healthy").length  ?? "—" },
            { label: "Degraded",   value: health?.appRoutes.filter((r) => r.status === "degraded").length ?? 0   },
          ]}
        >
          <p className="text-white/35 text-[10px]">Pings all API routes every 2 min · Logs latency and HTTP codes</p>
        </BotCard>

        {/* Content Robot */}
        <BotCard
          icon={<Radio className="w-4 h-4" />}
          name="Content Robot"
          status={robot ? "healthy" : "idle"}
          color="bg-amber-400"
          lastRun={robot?.robot.channelRefreshAt ?? null}
          running={robot?.robot.validator.running}
          stats={[
            { label: "Channels live", value: robot ? `${robot.stats.channels.active}/${robot.stats.channels.total}` : "—" },
            { label: "Refresh cycles", value: robot?.robot.cycleCount ?? "—" },
          ]}
        >
          <p className="text-white/35 text-[10px]">Fetches fresh IPTV channels every 6 h · Validates streams every 30 min</p>
        </BotCard>
      </div>

      {/* ── How self-healing works ────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">

        {/* Repair flow diagram */}
        <div className="p-5 rounded-2xl border border-white/8 bg-white/3">
          <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
            <Zap className="w-4 h-4 text-primary" /> Auto-Repair Flow
          </h3>
          <div className="space-y-3">
            {[
              { step: "1", icon: "🔍", title: "Detect",  desc: "Bots constantly scan logos, streams, and API routes for failures",           color: "bg-blue-500" },
              { step: "2", icon: "🔄", title: "Retry",   desc: "Up to 3 automatic retries with different CDN sources (Imgur → Clearbit → fallback)", color: "bg-yellow-500" },
              { step: "3", icon: "⚡", title: "Replace", desc: "Dead streams are auto-replaced from the content pool within the next refresh cycle", color: "bg-orange-500" },
              { step: "4", icon: "📋", title: "Log",     desc: "Persistent failures (> 3 attempts) appear here so you can review",          color: "bg-red-500" },
            ].map((s) => (
              <div key={s.step} className="flex gap-3">
                <div className={cn("w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold text-black", s.color)}>
                  {s.step}
                </div>
                <div>
                  <p className="text-white/80 font-medium text-sm flex items-center gap-1.5">
                    <span>{s.icon}</span>{s.title}
                  </p>
                  <p className="text-white/40 text-xs leading-relaxed">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Route health */}
        <div className="p-5 rounded-2xl border border-white/8 bg-white/3">
          <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
            <Server className="w-4 h-4 text-primary" /> API Route Health
          </h3>
          {loading ? (
            <div className="py-8 flex items-center justify-center">
              <RefreshCw className="w-5 h-5 text-white/30 animate-spin" />
            </div>
          ) : (
            <RouteTable routes={health?.appRoutes ?? []} />
          )}
          <p className="text-white/25 text-[10px] mt-2">Auto-checked every 2 minutes</p>
        </div>
      </div>

      {/* ── Database stats ────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: "Active Channels",  value: robot?.stats.channels.active ?? "—",  icon: <Tv2      className="w-4 h-4" />, color: "text-green-400"  },
          { label: "Total Channels",   value: robot?.stats.channels.total  ?? "—",  icon: <Database className="w-4 h-4" />, color: "text-blue-400"   },
          { label: "Active Videos",    value: health?.videos.active        ?? "—",  icon: <Activity className="w-4 h-4" />, color: "text-purple-400" },
          { label: "Logo Cache Size",  value: logos?.cached != null ? `${logos.cached} imgs` : "—", icon: <Image className="w-4 h-4" />, color: "text-cyan-400" },
        ].map((s) => (
          <div key={s.label} className="p-4 rounded-2xl border border-white/8 bg-white/3 flex flex-col gap-2">
            <span className={cn("flex-shrink-0", s.color)}>{s.icon}</span>
            <p className="text-white font-bold text-xl">{s.value}</p>
            <p className="text-white/40 text-[11px]">{s.label}</p>
          </div>
        ))}
      </div>

      {/* ── Recent event log ─────────────────────────────────────────────────── */}
      <div className="rounded-2xl border border-white/8 bg-white/3 overflow-hidden">
        <button
          onClick={() => setShowEvents((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-4 hover:bg-white/3 transition-colors"
        >
          <h3 className="text-white font-semibold flex items-center gap-2">
            <Bot className="w-4 h-4 text-primary" />
            Bot Activity Log
            {health?.recentEvents.length ? (
              <span className="text-[10px] font-normal text-white/40">
                ({health.recentEvents.length} events)
              </span>
            ) : null}
          </h3>
          {showEvents ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
        </button>

        <AnimatePresence>
          {showEvents && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="px-5 pb-4 max-h-80 overflow-y-auto">
                {loading ? (
                  <div className="py-8 flex items-center justify-center">
                    <RefreshCw className="w-5 h-5 text-white/30 animate-spin" />
                  </div>
                ) : health?.recentEvents.length ? (
                  health.recentEvents.map((e, i) => (
                    <EventRow key={i} event={e} />
                  ))
                ) : (
                  <div className="py-8 text-center text-white/30 text-sm">
                    <Bot className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    No events yet — bots are warming up (30 s after server start)
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── How the logo bot works ────────────────────────────────────────────── */}
      <div className="mt-6 p-5 rounded-2xl border border-white/8 bg-white/3">
        <h3 className="text-white font-semibold mb-3 flex items-center gap-2">
          <Image className="w-4 h-4 text-cyan-400" /> How the Logo Bot Heals Missing Logos
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { step: "1", title: "DB Logo via Proxy",  desc: "Every channel logo URL from the database is fetched server-side through /api/logo/proxy. This bypasses mobile hotlink-blocking (Imgur, Clearbit) by sending requests with our server's identity, not the user's browser Referer.", icon: "🔗" },
            { step: "2", title: "Clearbit Fallback",  desc: "If the DB logo fails (404, timeout, or corrupted), the bot guesses the channel's domain (e.g. geo.tv, arynews.tv) and fetches a high-resolution logo from Clearbit CDN — also through the server proxy.", icon: "🎯" },
            { step: "3", title: "Branded Placeholder", desc: "If both sources fail after retrying, a branded colored-initial tile is shown — consistent, professional, and never a black void. The failure is tracked and will auto-resolve on the next content refresh cycle.", icon: "🛡️" },
          ].map((s) => (
            <div key={s.step} className="flex gap-3">
              <div className="w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold text-black"
                style={{ background: "linear-gradient(135deg, #06B6D4, #0E7490)" }}>
                {s.step}
              </div>
              <div>
                <p className="text-white/80 font-medium text-sm flex items-center gap-1.5">
                  <span>{s.icon}</span>{s.title}
                </p>
                <p className="text-white/40 text-xs leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Shield badges ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2 mt-6">
        {[
          { icon: Shield,   text: "Self-Healing Active",     color: "text-green-400"  },
          { icon: Bot,      text: "4 Bots Running 24/7",     color: "text-blue-400"   },
          { icon: Zap,      text: "Auto-Repair on Failure",  color: "text-yellow-400" },
          { icon: Database, text: "Persistent Error Logging", color: "text-purple-400" },
        ].map((b) => (
          <div key={b.text} className={cn("flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-white/5 border border-white/8", b.color)}>
            <b.icon className="w-3 h-3" />{b.text}
          </div>
        ))}
      </div>
    </div>
  );
}
