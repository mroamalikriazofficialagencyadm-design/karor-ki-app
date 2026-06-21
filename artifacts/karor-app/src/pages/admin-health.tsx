/**
 * Server Health Dashboard — /admin/health
 *
 * Real-time monitoring of CPU, RAM, DB pool, cache hit rate,
 * request coalescer, self-healing bot, and video health.
 * Auto-refreshes every 5 seconds. Protected by admin secret.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import {
  Activity, Cpu, Database, HardDrive, Zap, RefreshCw,
  Lock, CheckCircle2, AlertTriangle, XCircle, Clock,
  BarChart2, Server, Shield, DollarSign, TrendingUp, Film, Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

const BASE   = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api    = (p: string) => `${BASE}/api${p}`;
const SS_KEY = "karor_admin_secret";

// ── Types ─────────────────────────────────────────────────────────────────────
interface HealthStatus {
  status: "healthy" | "degraded" | "error";
  version: string;
  nodeVersion: string;
  uptime: { seconds: number; human: string };
  database: {
    status: string; latencyMs: number | null;
    poolTotal: number; poolIdle: number; poolWaiting: number; poolMax: number;
  };
  cache: { size: number; hits: number; misses: number; stale: number; hitRate: string };
  coalescer: { inFlight: number; totalCoalesces: number; totalSaved: number; savedPercent: string };
  memory: {
    rss: string; rssRaw: number;
    heapUsed: string; heapUsedRaw: number;
    heapTotal: string; heapTotalRaw: number;
    external: string; heapPercent: number;
  };
  cpu: { percent: number; cores: number };
  time: string;
}

interface ResourceLimits {
  database:  { sizeMB: number; freeLimitMB: number; percentUsed: number; rows: { mediaLibrary: number; profiles: number; botRunLog: number } };
  memory:    { usedMB: number; freeLimitMB: number; percentUsed: number };
  youtube:   { dailyLimitUnits: number; estimatedUsedToday: number; percentUsed: number; runsToday: number; itemsAddedToday: number };
  content:   { total: number; drama: number; movie: number; clip: number };
  alerts:    Array<{ level: "info" | "warning" | "critical"; resource: string; message: string; estimatedCost: string }>;
  overallLevel: "green" | "yellow" | "red";
  estimatedMonthlyCost: string;
  checkedAt: string;
}

interface SelfHealingStatus {
  status: "healthy" | "degraded" | "critical";
  selfHealing: { started: boolean; lastVideoCheckAt: string | null; lastAppCheckAt: string | null };
  videos: { total: number; active: number; inactive: number; replaced: number };
  appRoutes: Array<{ name: string; status: string; latencyMs: number | null; httpCode: number | null }>;
  recentEvents: Array<{ type: string; label: string; at: string }>;
}

// ── Gauge bar ─────────────────────────────────────────────────────────────────
function GaugeBar({ value, max = 100, label, unit = "%", warn = 70, danger = 90 }:
  { value: number; max?: number; label: string; unit?: string; warn?: number; danger?: number }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  const color = pct >= danger ? "bg-red-500" : pct >= warn ? "bg-yellow-500" : "bg-green-500";
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-white/50">
        <span>{label}</span>
        <span className="text-white/80 font-mono">{value}{unit}{max !== 100 ? ` / ${max}${unit}` : ""}</span>
      </div>
      <div className="h-2 bg-white/10 rounded-full overflow-hidden">
        <div className={cn("h-full rounded-full transition-all duration-700", color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ icon, label, value, sub, accent = false }:
  { icon: React.ReactNode; label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={cn(
      "rounded-xl border p-4 space-y-2",
      accent
        ? "border-primary/30 bg-primary/[0.06]"
        : "border-white/8 bg-white/[0.03]"
    )}>
      <div className="flex items-center gap-2 text-white/40 text-xs">{icon}{label}</div>
      <p className="text-2xl font-bold text-white font-mono">{value}</p>
      {sub && <p className="text-xs text-white/40">{sub}</p>}
    </div>
  );
}

// ── Status badge ──────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { icon: React.ReactNode; cls: string; label: string }> = {
    healthy:  { icon: <CheckCircle2 className="w-3.5 h-3.5" />, cls: "text-green-400 bg-green-500/10 border-green-500/20",  label: "Healthy" },
    ok:       { icon: <CheckCircle2 className="w-3.5 h-3.5" />, cls: "text-green-400 bg-green-500/10 border-green-500/20",  label: "OK" },
    degraded: { icon: <AlertTriangle className="w-3.5 h-3.5" />, cls: "text-yellow-400 bg-yellow-500/10 border-yellow-500/20", label: "Degraded" },
    critical: { icon: <XCircle className="w-3.5 h-3.5" />,       cls: "text-red-400 bg-red-500/10 border-red-500/20",        label: "Critical" },
    error:    { icon: <XCircle className="w-3.5 h-3.5" />,       cls: "text-red-400 bg-red-500/10 border-red-500/20",        label: "Error" },
    up:       { icon: <CheckCircle2 className="w-3.5 h-3.5" />, cls: "text-green-400 bg-green-500/10 border-green-500/20",  label: "Up" },
    down:     { icon: <XCircle className="w-3.5 h-3.5" />,       cls: "text-red-400 bg-red-500/10 border-red-500/20",        label: "Down" },
  };
  const s = map[status] ?? { icon: <AlertTriangle className="w-3.5 h-3.5" />, cls: "text-white/40 bg-white/5 border-white/10", label: status };
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border", s.cls)}>
      {s.icon}{s.label}
    </span>
  );
}

// ── Section wrapper ───────────────────────────────────────────────────────────
function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold text-white/60 uppercase tracking-wider">
        {icon}{title}
      </div>
      {children}
    </section>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function AdminHealth() {
  const [secret, setSecret]   = useState(() => sessionStorage.getItem(SS_KEY) ?? "");
  const [input,  setInput]    = useState("");
  const [authed, setAuthed]   = useState(false);
  const [health, setHealth]   = useState<HealthStatus | null>(null);
  const [healer, setHealer]   = useState<SelfHealingStatus | null>(null);
  const [limits, setLimits]   = useState<ResourceLimits | null>(null);
  const [error,  setError]    = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastAt,  setLastAt]  = useState<Date | null>(null);
  const [tick,    setTick]    = useState(0);   // countdown to next refresh
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchAll = useCallback(async (sec: string) => {
    setLoading(true);
    setError(null);
    try {
      const headers = { "x-admin-secret": sec };
      const [h, sh, rl] = await Promise.all([
        fetch(api("/health/status"),          { headers }).then(r => r.json()),
        fetch(api("/health/self-healing"),    { headers }).then(r => r.json()),
        fetch(api("/admin/resource-limits"),  { headers }).then(r => r.json()).catch(() => null),
      ]);
      setHealth(h);
      setHealer(sh);
      if (rl && !rl.error) setLimits(rl as ResourceLimits);
      setLastAt(new Date());
      setTick(5);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fetch failed");
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-refresh every 5 s once authed
  useEffect(() => {
    if (!authed) return;
    fetchAll(secret);
    timerRef.current = setInterval(() => {
      fetchAll(secret);
    }, 5_000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [authed, fetchAll, secret]);

  // Countdown tick every second
  useEffect(() => {
    if (!authed) return;
    const t = setInterval(() => setTick(p => Math.max(0, p - 1)), 1_000);
    return () => clearInterval(t);
  }, [authed]);

  function login() {
    if (!input.trim()) return;
    sessionStorage.setItem(SS_KEY, input.trim());
    setSecret(input.trim());
    setAuthed(true);
  }

  // ── Auth gate ───────────────────────────────────────────────────────────────
  if (!authed) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center">
              <Server className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Server Health Monitor</h1>
              <p className="text-xs text-white/40">Admin access required</p>
            </div>
          </div>
          <div className="space-y-3">
            <input
              type="password"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50"
              placeholder="Admin secret"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && login()}
              autoFocus
            />
            <button
              onClick={login}
              className="w-full bg-primary hover:bg-primary/90 text-white font-semibold py-3 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" /> Unlock Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Loading ──────────────────────────────────────────────────────────────────
  if (!health && loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="flex items-center gap-3 text-white/40">
          <RefreshCw className="w-5 h-5 animate-spin" />
          <span className="text-sm">Fetching health data…</span>
        </div>
      </div>
    );
  }

  if (error && !health) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4">
        <div className="text-center space-y-3">
          <XCircle className="w-10 h-10 text-red-400 mx-auto" />
          <p className="text-white font-semibold">Could not reach health endpoint</p>
          <p className="text-white/40 text-sm">{error}</p>
          <button onClick={() => fetchAll(secret)} className="text-primary underline text-sm">Retry</button>
        </div>
      </div>
    );
  }

  const h = health!;
  const sh = healer;

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <div className="sticky top-0 z-30 bg-[#0a0a0a]/95 backdrop-blur border-b border-white/8 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Server className="w-5 h-5 text-primary" />
          <span className="font-bold text-sm">Server Health Dashboard</span>
          <StatusBadge status={h.status} />
        </div>
        <div className="flex items-center gap-3 text-xs text-white/40">
          {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />}
          <span>Next in <span className="text-white/70 font-mono">{tick}s</span></span>
          <button
            onClick={() => fetchAll(secret)}
            className="text-primary hover:text-primary/80 transition-colors flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-8 space-y-10">

        {/* ── At-a-glance stat row ─────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            icon={<Clock className="w-3.5 h-3.5" />}
            label="Uptime"
            value={h.uptime.human}
            sub={`${h.uptime.seconds.toLocaleString()}s`}
          />
          <StatCard
            icon={<Cpu className="w-3.5 h-3.5" />}
            label="CPU"
            value={`${h.cpu.percent}%`}
            sub={`${h.cpu.cores} vCPU`}
            accent={h.cpu.percent > 80}
          />
          <StatCard
            icon={<HardDrive className="w-3.5 h-3.5" />}
            label="Heap Used"
            value={h.memory.heapUsed}
            sub={`of ${h.memory.heapTotal} total`}
            accent={h.memory.heapPercent > 85}
          />
          <StatCard
            icon={<Database className="w-3.5 h-3.5" />}
            label="DB Latency"
            value={h.database.latencyMs != null ? `${h.database.latencyMs}ms` : "—"}
            sub={`Pool: ${h.database.poolTotal}/${h.database.poolMax}`}
            accent={h.database.status !== "ok"}
          />
        </div>

        {/* ── CPU & Memory ─────────────────────────────────────────────────── */}
        <Section title="CPU & Memory" icon={<Cpu className="w-4 h-4" />}>
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-5 space-y-4">
            <GaugeBar value={h.cpu.percent} label="CPU usage" unit="%" warn={60} danger={85} />
            <GaugeBar value={h.memory.heapUsedRaw} max={h.memory.heapTotalRaw} label="Heap" unit=" MB" warn={70} danger={90} />
            <GaugeBar value={h.memory.rssRaw} max={512} label="RSS (process total)" unit=" MB" warn={60} danger={85} />
            <div className="pt-2 grid grid-cols-3 gap-4 text-xs border-t border-white/8">
              <div>
                <p className="text-white/40">RSS</p>
                <p className="text-white font-mono">{h.memory.rss}</p>
              </div>
              <div>
                <p className="text-white/40">External</p>
                <p className="text-white font-mono">{h.memory.external}</p>
              </div>
              <div>
                <p className="text-white/40">Node.js</p>
                <p className="text-white font-mono">{h.nodeVersion}</p>
              </div>
            </div>
          </div>
        </Section>

        {/* ── Database ─────────────────────────────────────────────────────── */}
        <Section title="Database" icon={<Database className="w-4 h-4" />}>
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-white/60">PostgreSQL status</span>
              <StatusBadge status={h.database.status} />
            </div>
            <GaugeBar
              value={h.database.poolTotal}
              max={h.database.poolMax}
              label="Connections in use"
              unit=""
              warn={14}
              danger={18}
            />
            <div className="grid grid-cols-3 gap-4 text-xs border-t border-white/8 pt-3">
              <div>
                <p className="text-white/40">Latency</p>
                <p className="text-white font-mono">{h.database.latencyMs != null ? `${h.database.latencyMs}ms` : "—"}</p>
              </div>
              <div>
                <p className="text-white/40">Idle</p>
                <p className="text-white font-mono">{h.database.poolIdle}</p>
              </div>
              <div>
                <p className="text-white/40">Waiting</p>
                <p className={cn("font-mono", h.database.poolWaiting > 0 ? "text-yellow-400" : "text-white")}>
                  {h.database.poolWaiting}
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-white/[0.02] border border-white/5 p-3 text-xs text-white/40 leading-relaxed">
              <strong className="text-white/60">Load shedding:</strong> pool max=20 connections.
              At pool exhaustion, pg queues requests for up to 5 s then returns 503.
              {h.database.poolWaiting > 0 && (
                <span className="text-yellow-400 font-semibold"> ⚠ {h.database.poolWaiting} request(s) waiting for a connection right now.</span>
              )}
            </div>
          </div>
        </Section>

        {/* ── In-Memory Cache ───────────────────────────────────────────────── */}
        <Section title="In-Memory Cache (SWR)" icon={<Zap className="w-4 h-4" />}>
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-white/40">Hit rate</p>
                <p className={cn("text-2xl font-bold font-mono",
                  parseFloat(h.cache.hitRate) >= 80 ? "text-green-400" :
                  parseFloat(h.cache.hitRate) >= 50 ? "text-yellow-400" : "text-red-400"
                )}>{h.cache.hitRate}</p>
              </div>
              <div>
                <p className="text-white/40">Entries</p>
                <p className="text-2xl font-bold font-mono text-white">{h.cache.size.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-white/40">Hits</p>
                <p className="text-2xl font-bold font-mono text-green-400">{h.cache.hits.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-white/40">Misses</p>
                <p className="text-2xl font-bold font-mono text-white/60">{h.cache.misses.toLocaleString()}</p>
              </div>
            </div>
            <GaugeBar value={h.cache.size} max={2000} label="Cache entries (LRU cap 2,000)" unit="" warn={60} danger={90} />
            <div className="rounded-lg bg-white/[0.02] border border-white/5 p-3 text-xs text-white/40 leading-relaxed">
              <strong className="text-white/60">Stale-while-revalidate:</strong> expired entries serve stale data (2× TTL window)
              while a background refresh runs — users never wait for cold cache misses.
              Stale serves this session: <span className="text-white/70 font-mono">{h.cache.stale}</span>.
            </div>
          </div>
        </Section>

        {/* ── Request Coalescer ─────────────────────────────────────────────── */}
        <Section title="Request Coalescer" icon={<BarChart2 className="w-4 h-4" />}>
          <div className="rounded-xl border border-white/8 bg-white/[0.03] p-5">
            <div className="grid grid-cols-3 gap-4 text-xs">
              <div>
                <p className="text-white/40">In-flight now</p>
                <p className="text-2xl font-bold font-mono text-white">{h.coalescer.inFlight}</p>
              </div>
              <div>
                <p className="text-white/40">Total coalesced</p>
                <p className="text-2xl font-bold font-mono text-primary">{h.coalescer.totalCoalesces.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-white/40">Upstream calls saved</p>
                <p className="text-2xl font-bold font-mono text-green-400">{h.coalescer.savedPercent}</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-white/40 leading-relaxed">
              When many users request the same cache-miss key simultaneously, the coalescer
              makes a single upstream call and fans the result out to all waiters — preventing
              thundering-herd spikes on YouTube/DB under traffic bursts.
            </p>
          </div>
        </Section>

        {/* ── Self-Healing / Video Health ───────────────────────────────────── */}
        {sh && (
          <Section title="Self-Healing Monitor" icon={<Shield className="w-4 h-4" />}>
            <div className="rounded-xl border border-white/8 bg-white/[0.03] p-5 space-y-5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-white/60">Overall status</span>
                <StatusBadge status={sh.status} />
              </div>

              {/* Video health */}
              <div className="space-y-2">
                <p className="text-xs text-white/40">Video health ({sh.videos.total} total)</p>
                <GaugeBar
                  value={sh.videos.active}
                  max={sh.videos.total || 1}
                  label="Active videos"
                  unit=""
                  warn={70}
                  danger={50}
                />
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="text-center p-2 rounded-lg bg-green-500/10">
                    <p className="text-green-400 font-bold text-lg font-mono">{sh.videos.active}</p>
                    <p className="text-white/40">Active</p>
                  </div>
                  <div className="text-center p-2 rounded-lg bg-red-500/10">
                    <p className="text-red-400 font-bold text-lg font-mono">{sh.videos.inactive}</p>
                    <p className="text-white/40">Inactive</p>
                  </div>
                  <div className="text-center p-2 rounded-lg bg-primary/10">
                    <p className="text-primary font-bold text-lg font-mono">{sh.videos.replaced}</p>
                    <p className="text-white/40">Replaced</p>
                  </div>
                </div>
              </div>

              {/* App routes */}
              <div className="space-y-2">
                <p className="text-xs text-white/40 mb-2">App route health</p>
                {sh.appRoutes.map((r) => (
                  <div key={r.name} className="flex items-center justify-between py-1.5 border-b border-white/5 last:border-0">
                    <span className="text-xs text-white/70">{r.name}</span>
                    <div className="flex items-center gap-3">
                      {r.latencyMs != null && (
                        <span className="text-xs font-mono text-white/40">{r.latencyMs}ms</span>
                      )}
                      <StatusBadge status={r.status} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent events */}
              {sh.recentEvents.length > 0 && (
                <div>
                  <p className="text-xs text-white/40 mb-2">Recent events</p>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {sh.recentEvents.slice(0, 10).map((e, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs">
                        <span className={cn("mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0",
                          e.type === "replaced" ? "bg-primary" :
                          e.type === "deactivated" ? "bg-red-400" : "bg-green-400"
                        )} />
                        <span className="text-white/60 flex-1">{e.label}</span>
                        <span className="text-white/30 flex-shrink-0">{new Date(e.at).toLocaleTimeString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Section>
        )}

        {/* ── Cost & Capacity Monitor ───────────────────────────────────────── */}
        <Section title="Cost & Capacity Monitor" icon={<DollarSign className="w-4 h-4" />}>
          {limits ? (
            <div className="space-y-4">

              {/* Overall status banner */}
              <div className={cn(
                "rounded-xl border px-5 py-4 flex items-start gap-3",
                limits.overallLevel === "red"    ? "border-red-500/30 bg-red-500/[0.06]"
                : limits.overallLevel === "yellow" ? "border-yellow-500/30 bg-yellow-500/[0.06]"
                : "border-green-500/30 bg-green-500/[0.06]"
              )}>
                {limits.overallLevel === "red"    ? <XCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
                : limits.overallLevel === "yellow" ? <AlertTriangle className="w-5 h-5 text-yellow-400 flex-shrink-0 mt-0.5" />
                : <CheckCircle2 className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" />}
                <div>
                  <p className={cn("font-semibold text-sm",
                    limits.overallLevel === "red" ? "text-red-300" : limits.overallLevel === "yellow" ? "text-yellow-300" : "text-green-300"
                  )}>
                    {limits.overallLevel === "red" ? "Action Required" : limits.overallLevel === "yellow" ? "Plan Ahead" : "All Free — $0/month"}
                  </p>
                  <p className="text-white/50 text-xs mt-0.5">{limits.estimatedMonthlyCost}</p>
                </div>
              </div>

              {/* Resource gauges */}
              <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4 space-y-4">
                <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">Free-Tier Usage</p>

                <GaugeBar
                  value={limits.database.sizeMB}
                  max={limits.database.freeLimitMB}
                  label={`Database (${limits.database.sizeMB} MB / ${limits.database.freeLimitMB} MB free)`}
                  unit=" MB"
                  warn={70} danger={90}
                />
                <GaugeBar
                  value={limits.memory.usedMB}
                  max={limits.memory.freeLimitMB}
                  label={`Server RAM (${limits.memory.usedMB} MB / ${limits.memory.freeLimitMB} MB free)`}
                  unit=" MB"
                  warn={70} danger={90}
                />
                <GaugeBar
                  value={limits.youtube.estimatedUsedToday}
                  max={limits.youtube.dailyLimitUnits}
                  label={`YouTube API quota today (~${limits.youtube.estimatedUsedToday.toLocaleString()} / ${limits.youtube.dailyLimitUnits.toLocaleString()} units)`}
                  unit=" units"
                  warn={70} danger={90}
                />
              </div>

              {/* Content & users snapshot */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { icon: <Film className="w-3.5 h-3.5" />,     label: "Videos",  value: limits.content.total.toLocaleString() },
                  { icon: <TrendingUp className="w-3.5 h-3.5" />, label: "Dramas", value: limits.content.drama.toLocaleString() },
                  { icon: <HardDrive className="w-3.5 h-3.5" />,  label: "Movies", value: limits.content.movie.toLocaleString() },
                  { icon: <Users className="w-3.5 h-3.5" />,    label: "Users",   value: limits.database.rows.profiles.toLocaleString() },
                ].map(({ icon, label, value }) => (
                  <div key={label} className="rounded-xl border border-white/8 bg-white/[0.02] p-3 text-center space-y-1">
                    <div className="flex justify-center text-white/30">{icon}</div>
                    <p className="text-white font-bold font-mono text-lg">{value}</p>
                    <p className="text-white/40 text-xs">{label}</p>
                  </div>
                ))}
              </div>

              {/* Active alerts */}
              {limits.alerts.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">Active Cost Alerts</p>
                  {limits.alerts.map((a, i) => (
                    <div key={i} className={cn(
                      "rounded-xl border p-3.5 flex items-start gap-3 text-sm",
                      a.level === "critical" ? "border-red-500/25 bg-red-500/[0.05]"
                      : "border-yellow-500/25 bg-yellow-500/[0.05]"
                    )}>
                      {a.level === "critical"
                        ? <XCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                        : <AlertTriangle className="w-4 h-4 text-yellow-400 flex-shrink-0 mt-0.5" />}
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-white/80 text-xs">{a.resource}</p>
                        <p className="text-white/50 text-xs mt-0.5 leading-relaxed">{a.message}</p>
                      </div>
                      <div className="flex-shrink-0 text-right">
                        <p className="text-xs text-white/30">Upgrade cost</p>
                        <p className={cn("text-xs font-mono font-semibold",
                          a.level === "critical" ? "text-red-400" : "text-yellow-400"
                        )}>{a.estimatedCost}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-green-400/70 bg-green-500/[0.04] border border-green-500/15 rounded-xl px-4 py-3">
                  <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  <span>All resources within free-tier limits. No cost action needed.</span>
                </div>
              )}

              {/* Cost roadmap */}
              <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4 space-y-3">
                <p className="text-xs font-semibold text-white/40 uppercase tracking-wider">Cost Roadmap — Pay Only When You Earn</p>
                <div className="space-y-2.5 text-xs">
                  {[
                    { phase: "0–500 users",    cost: "$0/mo",    note: "Fully free. Current infrastructure handles this comfortably." },
                    { phase: "500–5k users",   cost: "$0–7/mo",  note: "May need Render Starter ($7/mo) if memory spikes." },
                    { phase: "5k–50k users",   cost: "$25–50/mo", note: "Supabase Pro ($25/mo) + Render Starter ($7/mo). Covered by ~50 VIP subscriptions." },
                    { phase: "50k–1M users",   cost: "$50–200/mo", note: "CDN (Cloudflare free) + read replicas. Revenue easily covers this at scale." },
                  ].map(({ phase, cost, note }) => (
                    <div key={phase} className="flex items-start gap-3">
                      <div className="w-24 flex-shrink-0">
                        <span className="text-white/60 font-semibold">{phase}</span>
                      </div>
                      <div className="w-20 flex-shrink-0">
                        <span className="text-primary font-mono font-semibold">{cost}</span>
                      </div>
                      <p className="text-white/35 flex-1 leading-relaxed">{note}</p>
                    </div>
                  ))}
                </div>
              </div>

              <p className="text-white/20 text-xs text-right">
                Checked: {new Date(limits.checkedAt).toLocaleTimeString()} · Auto-refreshes every 5s
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/8 bg-white/[0.02] p-6 text-center text-white/30 text-sm">
              Loading cost data…
            </div>
          )}
        </Section>

        {/* ── Capacity Assessment ───────────────────────────────────────────── */}
        <Section title="Capacity Assessment" icon={<Activity className="w-4 h-4" />}>
          <div className="rounded-xl border border-yellow-500/20 bg-yellow-500/[0.04] p-5 space-y-4 text-sm text-white/60 leading-relaxed">
            <p className="text-white font-semibold">Honest limits at current free-tier infrastructure:</p>
            <div className="space-y-3">
              <Row label="Cache-hit requests (no DB/API)" value="~500–800 concurrent" good />
              <Row label="DB-miss requests (pool bottleneck)" value="~50–100 concurrent" />
              <Row label="YouTube API quota" value="10,000 units/day (free tier)" />
              <Row label="DB connection pool" value="20 connections max" good />
              <Row label="Rate limit per IP" value="300 req/min (global), 30/min search" good />
              <Row label="Background bots" value="6 bots consume ~20–30 MB RAM each" />
            </div>
            <div className="border-t border-white/8 pt-3 space-y-2 text-xs">
              <p className="font-semibold text-white/80">To scale to 10k–1M users:</p>
              <ul className="space-y-1 list-disc pl-4">
                <li>Add a Redis cache layer (share cache across multiple server instances)</li>
                <li>Move to a managed PostgreSQL with read replicas (e.g. Supabase free tier)</li>
                <li>Add a CDN (Cloudflare free) to absorb 90%+ of read traffic at edge</li>
                <li>Deploy 2–3 server replicas behind a load balancer</li>
                <li>Register multiple YouTube API projects to multiply quota 10×</li>
              </ul>
            </div>
          </div>
        </Section>

        <p className="text-center text-white/20 text-xs pb-6">
          Last updated: {lastAt ? lastAt.toLocaleTimeString() : "—"} · Auto-refreshes every 5 s
        </p>
      </div>
    </div>
  );
}

function Row({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-white/50 text-xs">{label}</span>
      <span className={cn("text-xs font-mono font-semibold flex-shrink-0",
        good ? "text-green-400" : "text-yellow-400"
      )}>{value}</span>
    </div>
  );
}
