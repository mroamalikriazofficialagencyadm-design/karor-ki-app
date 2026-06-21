/**
 * Server Billing Dashboard — /admin/billing
 *
 * Tracks all infrastructure service costs, VIP subscription revenue,
 * per-server billing, and resource usage in a single admin-protected view.
 * Auto-refreshes every 60 seconds. Zero impact on free-user architecture.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Eye, EyeOff, RefreshCw, Loader2, ArrowLeft,
  DollarSign, Server, Database, Cpu, Youtube, Shield,
  CreditCard, TrendingUp, TrendingDown, AlertTriangle, CheckCircle2,
  XCircle, ExternalLink, Zap, Activity, BarChart2, Clock,
  CircleDollarSign, Smartphone,
} from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

const BASE   = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api    = (p: string) => `${BASE}/api${p}`;
const SS_KEY = "karor_admin_secret";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Service {
  id: string;
  name: string;
  provider: string;
  plan: string;
  costUsd: number;
  status: "free" | "paid" | "warning" | "critical";
  usagePercent: number | null;
  usageLabel: string;
  link: string;
  notes: string;
  payCta: string;
}

interface Revenue {
  thisMonth: number;
  allTime: number;
  transactionCount: number;
  processingFeesEstimate: number;
  netThisMonth: number;
}

interface ServerStat {
  id: number;
  name: string;
  provider: string;
  type: string;
  role: string;
  is_active: boolean;
  health_status: string;
  total_requests: string;
  revenue_usd: string;
  response_time_ms: number | null;
  capacity: number;
  last_check_at: string | null;
}

interface BillingSummary {
  month: string;
  services: Service[];
  revenue: Revenue;
  serverStats: ServerStat[];
  resources: {
    database: { sizeMB: number; percentUsed: number };
    memory:   { usedMB: number; percentUsed: number };
    youtube:  { estimatedUsedToday: number; percentUsed: number; runsToday: number; itemsAddedToday: number };
  };
  totalCostThisMonth: number;
  checkedAt: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function adminFetch(path: string, secret: string, opts: RequestInit = {}) {
  return fetch(api(path), {
    ...opts,
    headers: { "Content-Type": "application/json", "X-Admin-Secret": secret, ...(opts.headers ?? {}) },
  });
}

function usd(n: number) {
  return n === 0 ? "$0.00" : `$${n.toFixed(2)}`;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

// ── Auth Gate ─────────────────────────────────────────────────────────────────

function AuthGate({ onAuth }: { onAuth: (s: string) => void }) {
  const [secret,  setSecret]  = useState("");
  const [show,    setShow]    = useState(false);
  const [error,   setError]   = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!secret.trim()) return;
    setLoading(true); setError("");
    try {
      const res = await adminFetch("/admin/billing/summary", secret.trim());
      if (res.ok) { sessionStorage.setItem(SS_KEY, secret.trim()); onAuth(secret.trim()); }
      else         setError("Invalid admin secret.");
    } catch { setError("Could not connect."); }
    finally  { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="w-full max-w-sm">
        <div className="flex justify-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center">
            <DollarSign className="w-7 h-7 text-emerald-400" />
          </div>
        </div>
        <h1 className="text-xl font-bold text-white text-center mb-1">Server Billing</h1>
        <p className="text-white/40 text-sm text-center mb-6">Admin access required</p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type={show ? "text" : "password"} value={secret}
              onChange={e => setSecret(e.target.value)} placeholder="Admin Secret"
              className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-10 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
            />
            <button type="button" onClick={() => setShow(v => !v)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/30">
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button type="submit" disabled={loading || !secret.trim()}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <DollarSign className="w-4 h-4" />}
            {loading ? "Verifying…" : "Open Billing Dashboard"}
          </button>
        </form>
        <div className="mt-4 text-center">
          <Link href="/admin">
            <span className="text-white/30 hover:text-white/60 text-xs flex items-center justify-center gap-1">
              <ArrowLeft className="w-3 h-3" /> Back to Admin Hub
            </span>
          </Link>
        </div>
      </motion.div>
    </div>
  );
}

// ── Status config ──────────────────────────────────────────────────────────────

const STATUS = {
  free:     { label: "Free Tier",  cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/25", dot: "bg-emerald-400" },
  paid:     { label: "Paid",       cls: "bg-blue-500/15    text-blue-300    border-blue-500/25",    dot: "bg-blue-400"    },
  warning:  { label: "Warning",    cls: "bg-amber-500/15   text-amber-400   border-amber-500/25",   dot: "bg-amber-400"   },
  critical: { label: "Critical",   cls: "bg-red-500/15     text-red-400     border-red-500/25",     dot: "bg-red-500"     },
} as const;

const SERVICE_ICONS: Record<string, React.ReactNode> = {
  replit:   <Server   className="w-5 h-5 text-violet-400" />,
  supabase: <Database className="w-5 h-5 text-emerald-400" />,
  youtube:  <Youtube  className="w-5 h-5 text-red-400" />,
  lemonsqueezy: <CreditCard className="w-5 h-5 text-yellow-400" />,
  admob:    <Smartphone className="w-5 h-5 text-amber-400" />,
  firebase: <Shield   className="w-5 h-5 text-orange-400" />,
};

// ── Usage Bar ─────────────────────────────────────────────────────────────────

function UsageBar({ value, warn = 70, danger = 90 }: { value: number; warn?: number; danger?: number }) {
  const color = value >= danger ? "bg-red-500" : value >= warn ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="mt-2">
      <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${Math.min(100, value)}%` }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className={cn("h-full rounded-full", color)}
        />
      </div>
    </div>
  );
}

// ── Service Card ──────────────────────────────────────────────────────────────

function ServiceCard({ svc }: { svc: Service }) {
  const st = STATUS[svc.status];
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "rounded-2xl border p-4 flex flex-col gap-3 transition-all",
        svc.status === "critical" ? "border-red-500/30 bg-red-500/[0.04]"
        : svc.status === "warning" ? "border-amber-500/20 bg-amber-500/[0.03]"
        : "border-white/[0.07] bg-white/[0.02]",
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center flex-shrink-0">
            {SERVICE_ICONS[svc.id] ?? <Server className="w-5 h-5 text-white/40" />}
          </div>
          <div>
            <p className="text-white font-semibold text-sm leading-tight">{svc.name}</p>
            <p className="text-white/35 text-xs">{svc.provider}</p>
          </div>
        </div>
        <span className={cn("flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0", st.cls)}>
          <span className={cn("w-1.5 h-1.5 rounded-full", st.dot)} />
          {st.label}
        </span>
      </div>

      {/* Plan + cost */}
      <div className="flex items-center justify-between">
        <span className="text-white/40 text-xs">{svc.plan}</span>
        <span className={cn("text-lg font-bold font-mono", svc.costUsd > 0 ? "text-white" : "text-emerald-400")}>
          {usd(svc.costUsd)}<span className="text-white/30 text-[10px] font-normal">/mo</span>
        </span>
      </div>

      {/* Usage */}
      <div>
        <p className="text-white/40 text-xs">{svc.usageLabel}</p>
        {svc.usagePercent !== null && <UsageBar value={svc.usagePercent} />}
      </div>

      {/* Notes */}
      <p className="text-white/30 text-[11px] leading-relaxed">{svc.notes}</p>

      {/* CTA */}
      <a
        href={svc.link}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "mt-auto flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition-all",
          svc.status === "critical"
            ? "bg-red-500/20 border-red-500/30 text-red-300 hover:bg-red-500/30"
            : svc.status === "warning"
            ? "bg-amber-500/20 border-amber-500/30 text-amber-300 hover:bg-amber-500/30"
            : svc.costUsd > 0
            ? "bg-blue-500/15 border-blue-500/25 text-blue-300 hover:bg-blue-500/25"
            : "bg-white/5 border-white/10 text-white/50 hover:text-white hover:border-white/20",
        )}
      >
        {svc.payCta}
        <ExternalLink className="w-3 h-3" />
      </a>
    </motion.div>
  );
}

// ── P&L Panel ─────────────────────────────────────────────────────────────────

function PLPanel({ revenue, totalCost }: { revenue: Revenue; totalCost: number }) {
  const net = revenue.netThisMonth - totalCost;
  const isProfit = net >= 0;
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 space-y-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-white/50 uppercase tracking-widest">
        <BarChart2 className="w-4 h-4" /> Monthly P&L
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Gross Revenue", value: usd(revenue.thisMonth), icon: <TrendingUp className="w-4 h-4 text-emerald-400" />, cls: "text-emerald-400" },
          { label: "Processing Fees", value: usd(revenue.processingFeesEstimate), icon: <CreditCard className="w-4 h-4 text-yellow-400" />, cls: "text-yellow-300" },
          { label: "Infra Costs",   value: usd(totalCost),  icon: <Server className="w-4 h-4 text-violet-400" />, cls: "text-violet-300" },
          { label: "Net Profit",    value: usd(Math.abs(net)), icon: isProfit ? <TrendingUp className="w-4 h-4 text-emerald-400" /> : <TrendingDown className="w-4 h-4 text-red-400" />, cls: isProfit ? "text-emerald-400" : "text-red-400" },
        ].map(({ label, value, icon, cls }) => (
          <div key={label} className="bg-white/[0.03] rounded-xl border border-white/[0.06] p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-white/40 text-[10px]">{icon}{label}</div>
            <p className={cn("text-xl font-bold font-mono", cls)}>{value}</p>
          </div>
        ))}
      </div>

      {/* Transactions */}
      <div className="flex items-center gap-3 p-3 rounded-xl bg-white/[0.025] border border-white/[0.06]">
        <CircleDollarSign className="w-4 h-4 text-white/30 flex-shrink-0" />
        <div className="text-xs text-white/50">
          <span className="text-white font-medium">{revenue.transactionCount}</span> VIP subscription transaction{revenue.transactionCount !== 1 ? "s" : ""} this month ·
          all-time revenue: <span className="text-white font-medium">{usd(revenue.allTime)}</span>
        </div>
      </div>

      {net < 0 && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-300">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          Infrastructure costs exceed net revenue this month. Consider growing VIP subscriber base or reducing paid services.
        </div>
      )}
    </div>
  );
}

// ── Server Billing Table ──────────────────────────────────────────────────────

function ServerBillingTable({ servers, secret, onRefresh }: { servers: ServerStat[]; secret: string; onRefresh: () => void }) {
  const [probing, setProbing] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const flash = (ok: boolean, text: string) => { setMsg({ ok, text }); setTimeout(() => setMsg(null), 4000); };

  async function probe(id: number, name: string) {
    setProbing(id);
    try {
      const r = await adminFetch(`/admin/infrastructure/servers/${id}/probe`, secret);
      const d = await r.json() as { status?: string; responseTimeMs?: number; error?: string };
      if (r.ok) flash(true, `${name}: ${d.status ?? "ok"} — ${d.responseTimeMs ?? "?"} ms`);
      else       flash(false, d.error ?? "Probe failed");
      onRefresh();
    } catch { flash(false, "Probe failed"); }
    finally { setProbing(null); }
  }

  const healthColor = (h: string) =>
    h === "online" ? "text-emerald-400" : h === "degraded" ? "text-amber-400" : h === "offline" ? "text-red-400" : "text-white/30";

  return (
    <div className="space-y-3">
      {msg && (
        <div className={cn("flex items-center gap-2 p-3 rounded-xl text-sm border", msg.ok ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" : "bg-red-500/10 border-red-500/20 text-red-400")}>
          {msg.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />} {msg.text}
        </div>
      )}

      {servers.length === 0 ? (
        <div className="text-center py-10 text-white/25">
          <Server className="w-8 h-8 mx-auto mb-2 opacity-30" />
          <p className="text-sm">No servers registered.</p>
          <p className="text-xs mt-1">Add servers in Infrastructure → <a href="/admin/infrastructure" className="text-white/40 underline">Server Config</a></p>
        </div>
      ) : (
        <div className="space-y-2">
          {servers.map(s => (
            <div key={s.id} className={cn(
              "grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 p-4 rounded-2xl border transition-all",
              s.role === "primary" ? "border-amber-500/25 bg-amber-500/[0.03]" : "border-white/[0.07] bg-white/[0.02]",
            )}>
              <div className="space-y-2">
                {/* Name + badges */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("w-2 h-2 rounded-full flex-shrink-0", healthColor(s.health_status).replace("text-", "bg-"))} />
                  <span className="text-white font-semibold text-sm">{s.name}</span>
                  {s.role === "primary" && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 text-[10px] font-bold">PRIMARY</span>
                  )}
                  <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-semibold",
                    s.type === "paid" ? "bg-blue-500/15 text-blue-300" : "bg-emerald-500/15 text-emerald-400")}>
                    {s.type === "paid" ? "Paid" : "Free"}
                  </span>
                  {s.provider && <span className="text-white/30 text-xs">{s.provider}</span>}
                </div>

                {/* Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <p className="text-white/30 text-[10px] mb-0.5">Health</p>
                    <p className={cn("text-xs font-semibold capitalize", healthColor(s.health_status))}>{s.health_status || "unknown"}</p>
                  </div>
                  <div>
                    <p className="text-white/30 text-[10px] mb-0.5">Requests</p>
                    <p className="text-white text-xs font-mono">{Number(s.total_requests).toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-white/30 text-[10px] mb-0.5">Revenue Attr.</p>
                    <p className="text-emerald-400 text-xs font-mono">{usd(parseFloat(s.revenue_usd ?? "0"))}</p>
                  </div>
                  <div>
                    <p className="text-white/30 text-[10px] mb-0.5">Latency</p>
                    <p className="text-white text-xs font-mono">{s.response_time_ms != null ? `${s.response_time_ms} ms` : "—"}</p>
                  </div>
                </div>

                {s.last_check_at && (
                  <p className="text-white/20 text-[10px] flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Last checked {timeAgo(s.last_check_at)}
                  </p>
                )}
              </div>

              {/* Actions */}
              <div className="flex sm:flex-col gap-2 items-start sm:items-end justify-end">
                <button
                  onClick={() => void probe(s.id, s.name)}
                  disabled={probing === s.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-cyan-500/15 text-cyan-400 hover:bg-cyan-500/25 border border-cyan-500/20 transition-colors disabled:opacity-50"
                >
                  {probing === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
                  Probe
                </button>
                <a
                  href="/admin/infrastructure"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-white/40 hover:text-white border border-white/[0.08] hover:border-white/20 transition-colors"
                >
                  <Zap className="w-3.5 h-3.5" /> Manage
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Resource Alerts ───────────────────────────────────────────────────────────

function ResourceAlertsPanel({ resources }: { resources: BillingSummary["resources"] }) {
  const alerts: { level: "info" | "warning" | "critical"; resource: string; message: string; action: string }[] = [];

  if (resources.database.percentUsed >= 90)
    alerts.push({ level: "critical", resource: "Supabase DB", message: `${resources.database.sizeMB} MB used — ${resources.database.percentUsed}% of 500 MB free limit.`, action: "Upgrade to $25/mo Pro plan" });
  else if (resources.database.percentUsed >= 70)
    alerts.push({ level: "warning", resource: "Supabase DB", message: `${resources.database.sizeMB} MB used — ${resources.database.percentUsed}% of 500 MB. Plan ahead.`, action: "Monitor usage" });

  if (resources.memory.percentUsed >= 90)
    alerts.push({ level: "critical", resource: "Replit RAM", message: `${resources.memory.usedMB} MB RSS — ${resources.memory.percentUsed}% of 512 MB. Risk of OOM crash.`, action: "Upgrade Replit plan" });
  else if (resources.memory.percentUsed >= 70)
    alerts.push({ level: "warning", resource: "Replit RAM", message: `${resources.memory.usedMB} MB RSS — ${resources.memory.percentUsed}% of 512 MB.`, action: "Monitor closely" });

  if (resources.youtube.percentUsed >= 90)
    alerts.push({ level: "critical", resource: "YouTube Quota", message: `~${resources.youtube.estimatedUsedToday.toLocaleString()} of 10,000 units used today.`, action: "Register 2nd API project" });
  else if (resources.youtube.percentUsed >= 70)
    alerts.push({ level: "warning", resource: "YouTube Quota", message: `~${resources.youtube.estimatedUsedToday.toLocaleString()} of 10,000 units today.`, action: "Monitor bot frequency" });

  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-2.5 p-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] text-emerald-400 text-sm">
        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
        All services within free tier limits. No action required.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {alerts.map((a, i) => (
        <div key={i} className={cn("flex items-start gap-3 p-3.5 rounded-xl border text-xs",
          a.level === "critical" ? "bg-red-500/10 border-red-500/25 text-red-300"
          : "bg-amber-500/10 border-amber-500/25 text-amber-300")}>
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <span className="font-bold">{a.resource}: </span>{a.message}
            <span className="ml-1 text-white/50">→ {a.action}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Section Heading ───────────────────────────────────────────────────────────

function SectionHead({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 text-xs font-semibold text-white/50 uppercase tracking-widest">
      {icon}{title}
    </div>
  );
}

// ── Main Dashboard ─────────────────────────────────────────────────────────────

function BillingDashboard({ secret }: { secret: string }) {
  const [data,    setData]    = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [tick,    setTick]    = useState(60);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await adminFetch("/admin/billing/summary", secret);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json() as BillingSummary;
      setData(d);
      setTick(60);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fetch failed");
    } finally {
      setLoading(false);
    }
  }, [secret]);

  useEffect(() => {
    void fetchData();
    timerRef.current = setInterval(() => void fetchData(), 60_000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [fetchData]);

  // Countdown
  useEffect(() => {
    const t = setInterval(() => setTick(p => Math.max(0, p - 1)), 1_000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0a] pb-20">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-[#0a0a0a]/95 backdrop-blur border-b border-white/[0.06] px-4 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/admin">
              <span className="text-white/30 hover:text-white transition-colors">
                <ArrowLeft className="w-4 h-4" />
              </span>
            </Link>
            <div className="flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <h1 className="text-sm font-bold text-white">Server Billing Dashboard</h1>
              {data && <span className="text-white/30 text-xs hidden sm:block">— {data.month}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-white/25 text-xs hidden sm:block">
              {loading ? "Refreshing…" : `Refreshes in ${tick}s`}
            </span>
            <button onClick={() => void fetchData()} disabled={loading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-white/50 hover:text-white border border-white/[0.08] hover:border-white/20 transition-colors disabled:opacity-40">
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} /> Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-8">
        {error && (
          <div className="flex items-center gap-2 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
            <XCircle className="w-4 h-4 flex-shrink-0" /> {error}
          </div>
        )}

        {loading && !data && (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
          </div>
        )}

        {data && (
          <AnimatePresence>
            {/* Zero-Cost Badge */}
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2.5 p-3.5 rounded-xl border border-cyan-500/20 bg-cyan-500/[0.04]">
              <Shield className="w-4 h-4 text-cyan-400 flex-shrink-0" />
              <p className="text-cyan-300 text-xs">
                <strong>Zero Server Cost for Free Users</strong> — Free content (YouTube, gaming, JSON) is 100% client-side. Admin billing below tracks only your own infrastructure expenses.
              </p>
            </motion.div>

            {/* P&L Summary */}
            <section className="space-y-3">
              <SectionHead icon={<BarChart2 className="w-4 h-4" />} title="Monthly P&L Summary" />
              <PLPanel revenue={data.revenue} totalCost={data.totalCostThisMonth} />
            </section>

            {/* Service Cards */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <SectionHead icon={<Server className="w-4 h-4" />} title="Infrastructure Services" />
                <div className="flex items-center gap-1.5 text-xs text-white/30">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> Free
                  <span className="w-2 h-2 rounded-full bg-blue-400 ml-2" /> Paid
                  <span className="w-2 h-2 rounded-full bg-amber-400 ml-2" /> Warning
                  <span className="w-2 h-2 rounded-full bg-red-500 ml-2" /> Critical
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {data.services.map((svc, i) => (
                  <motion.div key={svc.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                    <ServiceCard svc={svc} />
                  </motion.div>
                ))}
              </div>
            </section>

            {/* Resource Alerts */}
            <section className="space-y-3">
              <SectionHead icon={<AlertTriangle className="w-4 h-4" />} title="Resource Alerts" />
              <ResourceAlertsPanel resources={data.resources} />
            </section>

            {/* Server Billing Table */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <SectionHead icon={<Activity className="w-4 h-4" />} title="Server Diagnostics & Billing" />
                <a href="/admin/infrastructure" className="text-white/30 hover:text-white text-xs flex items-center gap-1 transition-colors">
                  Full Config <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <ServerBillingTable
                servers={data.serverStats}
                secret={secret}
                onRefresh={() => void fetchData()}
              />
            </section>

            {/* Usage Detail Cards */}
            <section className="space-y-3">
              <SectionHead icon={<Cpu className="w-4 h-4" />} title="Live Resource Usage" />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    label: "Supabase DB",
                    value: `${data.resources.database.sizeMB} MB`,
                    sub: `${data.resources.database.percentUsed}% of 500 MB free tier`,
                    pct: data.resources.database.percentUsed,
                    icon: <Database className="w-4 h-4 text-emerald-400" />,
                    link: "https://supabase.com/dashboard",
                  },
                  {
                    label: "Server RAM",
                    value: `${data.resources.memory.usedMB} MB`,
                    sub: `${data.resources.memory.percentUsed}% of 512 MB Replit limit`,
                    pct: data.resources.memory.percentUsed,
                    icon: <Cpu className="w-4 h-4 text-violet-400" />,
                    link: "https://replit.com/pricing",
                  },
                  {
                    label: "YouTube API",
                    value: `${data.resources.youtube.estimatedUsedToday.toLocaleString()} units`,
                    sub: `${data.resources.youtube.percentUsed}% of 10,000/day quota`,
                    pct: data.resources.youtube.percentUsed,
                    icon: <Youtube className="w-4 h-4 text-red-400" />,
                    link: "https://console.cloud.google.com/apis/api/youtube.googleapis.com/quotas",
                  },
                ].map(({ label, value, sub, pct, icon, link }) => (
                  <a key={label} href={link} target="_blank" rel="noopener noreferrer"
                    className="group rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 space-y-3 hover:border-white/15 transition-all">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-white/40 text-xs">{icon}{label}</div>
                      <ExternalLink className="w-3 h-3 text-white/20 group-hover:text-white/40 transition-colors" />
                    </div>
                    <p className="text-2xl font-bold font-mono text-white">{value}</p>
                    <div>
                      <p className="text-white/30 text-xs mb-1.5">{sub}</p>
                      <UsageBar value={pct} />
                    </div>
                  </a>
                ))}
              </div>
            </section>

            {/* Footer */}
            <p className="text-center text-white/20 text-xs pt-4">
              Last updated {data ? timeAgo(data.checkedAt) : "—"} · Admin-only · Free users unaffected
            </p>
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}

// ── Page Export ───────────────────────────────────────────────────────────────

export default function AdminBilling() {
  const [secret, setSecret] = useState(() => sessionStorage.getItem(SS_KEY) ?? "");
  const [authed, setAuthed] = useState(false);

  function handleAuth(s: string) {
    setSecret(s);
    setAuthed(true);
  }

  if (!authed && !secret) return <AuthGate onAuth={handleAuth} />;

  return authed || secret
    ? <BillingDashboard secret={secret || ""} />
    : <AuthGate onAuth={handleAuth} />;
}
