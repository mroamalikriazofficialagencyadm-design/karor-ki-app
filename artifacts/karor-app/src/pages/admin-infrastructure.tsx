/**
 * Admin Infrastructure — /admin/infrastructure
 *
 * Multi-server configuration, real-time health monitoring, and auto-failover management.
 */
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Server, RefreshCw, ArrowLeft, Loader2, AlertTriangle,
  Plus, Trash2, Edit3, Check, X, Zap, Shield, Activity,
  Eye, EyeOff, Globe, WifiOff, Wifi, Clock, ChevronDown,
  ToggleLeft, ToggleRight, CheckCircle2,
} from "lucide-react";
import { Link } from "wouter";
import { cn } from "@/lib/utils";

const BASE   = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api    = (p: string) => `${BASE}/api${p}`;
const SS_KEY = "karor_admin_secret";

// ── Types ─────────────────────────────────────────────────────────────────────

interface ServerConfig {
  id:                   number;
  name:                 string;
  url:                  string;
  role:                 string;
  is_active:            boolean;
  health_status:        string;
  response_time_ms:     number | null;
  consecutive_failures: number;
  last_check_at:        string | null;
  notes:                string | null;
  created_at:           string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function adminFetch(path: string, secret: string, opts: RequestInit = {}) {
  return fetch(api(path), {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Secret": secret,
      ...(opts.headers ?? {}),
    },
  });
}

function timeAgo(iso: string | null): string {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  const m    = Math.floor(diff / 60000);
  if (m < 1)  return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ── Status config ─────────────────────────────────────────────────────────────

const STATUS_CONFIG = {
  online:   { label: "Online",   color: "text-emerald-400", bg: "bg-emerald-500/15 border-emerald-500/30", dot: "bg-emerald-400", pulse: true },
  degraded: { label: "Degraded", color: "text-yellow-400",  bg: "bg-yellow-500/15  border-yellow-500/30",  dot: "bg-yellow-400",  pulse: true },
  offline:  { label: "Offline",  color: "text-red-400",     bg: "bg-red-500/15     border-red-500/30",     dot: "bg-red-500",     pulse: false },
  unknown:  { label: "Unknown",  color: "text-white/40",    bg: "bg-white/5        border-white/10",       dot: "bg-white/30",    pulse: false },
} as const;

const ROLE_CONFIG = {
  primary: { label: "Primary",  color: "text-blue-300",   bg: "bg-blue-500/15  border-blue-500/25"  },
  backup:  { label: "Backup",   color: "text-purple-300", bg: "bg-purple-500/15 border-purple-500/25" },
  monitor: { label: "Monitor",  color: "text-white/50",   bg: "bg-white/8       border-white/15"     },
} as const;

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
      const res = await fetch(api("/admin/infrastructure/servers"), {
        headers: { "X-Admin-Secret": secret.trim() },
      });
      if (res.ok) { sessionStorage.setItem(SS_KEY, secret.trim()); onAuth(secret.trim()); }
      else         setError("Invalid admin secret.");
    } catch { setError("Could not connect."); }
    finally  { setLoading(false); }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="w-full max-w-sm">
        <div className="flex justify-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center">
            <Server className="w-7 h-7 text-cyan-400" />
          </div>
        </div>
        <h1 className="text-xl font-bold text-white text-center mb-1">Infrastructure</h1>
        <p className="text-white/40 text-sm text-center mb-6">Enter admin secret to continue</p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type={show ? "text" : "password"} value={secret}
              onChange={e => setSecret(e.target.value)} placeholder="Admin Secret"
              className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-10 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-cyan-500/50"
            />
            <button type="button" onClick={() => setShow(v => !v)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/30">
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <button type="submit" disabled={loading || !secret.trim()}
            className="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white font-semibold text-sm flex items-center justify-center gap-2">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Server className="w-4 h-4" />}
            {loading ? "Verifying…" : "Access Infrastructure"}
          </button>
        </form>
        <div className="mt-4 text-center">
          <Link href="/admin"><span className="text-white/30 hover:text-white/60 text-xs flex items-center justify-center gap-1"><ArrowLeft className="w-3 h-3" /> Back to Admin Hub</span></Link>
        </div>
      </motion.div>
    </div>
  );
}

// ── Status Dot ─────────────────────────────────────────────────────────────────

function StatusDot({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.unknown;
  return (
    <span className="relative inline-flex">
      <span className={cn("w-2.5 h-2.5 rounded-full", cfg.dot)} />
      {cfg.pulse && (
        <span className={cn("absolute inset-0 rounded-full animate-ping opacity-60", cfg.dot)} />
      )}
    </span>
  );
}

// ── Add / Edit Server Form ─────────────────────────────────────────────────────

function ServerForm({
  initial, onSave, onCancel,
}: {
  initial?: Partial<ServerConfig>;
  onSave: (data: { name: string; url: string; role: string; notes: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [name,    setName]    = useState(initial?.name    ?? "");
  const [url,     setUrl]     = useState(initial?.url     ?? "");
  const [role,    setRole]    = useState(initial?.role    ?? "backup");
  const [notes,   setNotes]   = useState(initial?.notes   ?? "");
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !url.trim()) { setError("Name and URL are required"); return; }
    setSaving(true); setError("");
    try { await onSave({ name: name.trim(), url: url.trim(), role, notes: notes.trim() }); }
    catch (err) { setError(err instanceof Error ? err.message : "Failed to save"); }
    finally { setSaving(false); }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 p-4 rounded-2xl border border-cyan-500/20 bg-cyan-500/5">
      <p className="text-xs font-bold text-white/60 uppercase tracking-widest">
        {initial?.id ? "Edit Server" : "Add New Server"}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-[10px] text-white/30 font-medium block mb-1">Name *</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Primary API Server"
            className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 placeholder:text-white/20 focus:outline-none focus:border-cyan-500/40" />
        </div>
        <div>
          <label className="text-[10px] text-white/30 font-medium block mb-1">Role</label>
          <select value={role} onChange={e => setRole(e.target.value)}
            className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 focus:outline-none focus:border-cyan-500/40">
            <option value="primary">Primary</option>
            <option value="backup">Backup</option>
            <option value="monitor">Monitor</option>
          </select>
        </div>
      </div>

      <div>
        <label className="text-[10px] text-white/30 font-medium block mb-1">URL / Endpoint *</label>
        <input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://your-server.com/api/healthz or /api/healthz"
          className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 placeholder:text-white/20 focus:outline-none focus:border-cyan-500/40" />
      </div>

      <div>
        <label className="text-[10px] text-white/30 font-medium block mb-1">Notes (optional)</label>
        <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. US East region, Hetzner VPS…"
          className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 placeholder:text-white/20 focus:outline-none focus:border-cyan-500/40" />
      </div>

      {error && <p className="text-red-400 text-[11px] flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> {error}</p>}

      <div className="flex gap-2">
        <button type="submit" disabled={saving}
          className="flex-1 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/25 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-40 transition-all">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {saving ? "Saving…" : "Save Server"}
        </button>
        <button type="button" onClick={onCancel}
          className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/8 border border-white/10 text-white/40 text-xs transition-all">
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── Server Card ───────────────────────────────────────────────────────────────

function ServerCard({
  server, secret, onRefresh,
}: {
  server:    ServerConfig;
  secret:    string;
  onRefresh: () => void;
}) {
  const [expanded, setExpanded]   = useState(false);
  const [editing,  setEditing]    = useState(false);
  const [probing,  setProbing]    = useState(false);
  const [probeRes, setProbeRes]   = useState<{ status: string; responseTimeMs: number; error?: string } | null>(null);
  const [deleting, setDeleting]       = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [activating, setActivating]   = useState(false);

  const sCfg   = STATUS_CONFIG[server.health_status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.unknown;
  const roleCfg = ROLE_CONFIG[server.role as keyof typeof ROLE_CONFIG] ?? ROLE_CONFIG.monitor;

  async function probe() {
    setProbing(true); setProbeRes(null);
    try {
      const res = await adminFetch(`/admin/infrastructure/servers/${server.id}/probe`, secret);
      const d = await res.json() as { status: string; responseTimeMs: number; error?: string };
      setProbeRes(d);
      onRefresh();
    } finally { setProbing(false); }
  }

  async function activate() {
    setActivating(true);
    try {
      await adminFetch(`/admin/infrastructure/servers/${server.id}/activate`, secret, { method: "POST" });
      onRefresh();
    } finally { setActivating(false); }
  }

  async function deleteServer() {
    setDeleting(true);
    try {
      await adminFetch(`/admin/infrastructure/servers/${server.id}`, secret, { method: "DELETE" });
      onRefresh();
    } finally { setDeleting(false); setConfirmDelete(false); }
  }

  async function saveEdit(data: { name: string; url: string; role: string; notes: string }) {
    const res = await adminFetch(`/admin/infrastructure/servers/${server.id}`, secret, {
      method: "PUT",
      body:   JSON.stringify(data),
    });
    if (!res.ok) {
      const d = await res.json() as { error?: string };
      throw new Error(d.error ?? "Failed to update");
    }
    setEditing(false);
    onRefresh();
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "rounded-2xl border overflow-hidden transition-all",
        server.is_active ? "border-cyan-500/30 bg-gradient-to-br from-cyan-500/8 to-blue-700/5" : "border-white/10 bg-white/3",
      )}
    >
      {/* Card header */}
      <div className="flex items-center gap-3 px-4 py-3">
        {/* Status dot */}
        <div className="flex-shrink-0 pt-0.5">
          <StatusDot status={server.health_status} />
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-white/90 truncate">{server.name}</p>
            <span className={cn("text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wide", roleCfg.bg, roleCfg.color)}>
              {roleCfg.label}
            </span>
            {server.is_active && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded border bg-cyan-500/20 border-cyan-500/30 text-cyan-300 uppercase tracking-wide">
                Active
              </span>
            )}
          </div>
          <p className="text-[10px] text-white/30 font-mono truncate mt-0.5">{server.url || "— no URL configured —"}</p>
        </div>

        {/* Status badge */}
        <div className={cn("flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[10px] font-bold flex-shrink-0", sCfg.bg, sCfg.color)}>
          {server.health_status === "online"   && <Wifi     className="w-3 h-3" />}
          {server.health_status === "degraded" && <Activity className="w-3 h-3" />}
          {server.health_status === "offline"  && <WifiOff  className="w-3 h-3" />}
          {server.health_status === "unknown"  && <Globe    className="w-3 h-3" />}
          {sCfg.label}
        </div>

        {/* Expand toggle */}
        <button onClick={() => setExpanded(v => !v)} className="flex-shrink-0 text-white/25 hover:text-white/60 transition-colors">
          <ChevronDown className={cn("w-4 h-4 transition-transform", expanded && "rotate-180")} />
        </button>
      </div>

      {/* Expanded details */}
      <AnimatePresence>
        {expanded && !editing && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 pt-1 border-t border-white/8 space-y-3">
              {/* Metrics row */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  {
                    label: "Response Time",
                    value: server.response_time_ms != null ? `${server.response_time_ms} ms` : "—",
                    color: server.response_time_ms != null
                      ? server.response_time_ms < 500 ? "text-emerald-400"
                        : server.response_time_ms < 2000 ? "text-yellow-400" : "text-red-400"
                      : "text-white/30",
                  },
                  {
                    label: "Failures",
                    value: server.consecutive_failures === 0 ? "✓ None" : `${server.consecutive_failures}x`,
                    color: server.consecutive_failures === 0 ? "text-emerald-400"
                      : server.consecutive_failures < 3 ? "text-yellow-400" : "text-red-400",
                  },
                  {
                    label: "Last Check",
                    value: timeAgo(server.last_check_at),
                    color: "text-white/50",
                  },
                ].map(m => (
                  <div key={m.label} className="rounded-xl bg-white/4 border border-white/6 px-3 py-2 text-center">
                    <p className={cn("text-sm font-bold font-mono", m.color)}>{m.value}</p>
                    <p className="text-[9px] text-white/25 mt-0.5">{m.label}</p>
                  </div>
                ))}
              </div>

              {server.notes && (
                <p className="text-[11px] text-white/35 bg-white/3 border border-white/8 rounded-xl px-3 py-2">
                  {server.notes}
                </p>
              )}

              {/* Probe result */}
              {probeRes && (
                <div className={cn(
                  "flex items-center gap-2 text-xs px-3 py-2 rounded-xl border",
                  probeRes.status === "online"   ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                  : probeRes.status === "degraded" ? "bg-yellow-500/10 border-yellow-500/20 text-yellow-300"
                  : "bg-red-500/10 border-red-500/20 text-red-300",
                )}>
                  <StatusDot status={probeRes.status} />
                  <span className="font-semibold capitalize">{probeRes.status}</span>
                  <span className="text-white/40">· {probeRes.responseTimeMs} ms</span>
                  {probeRes.error && <span className="text-white/30 truncate">· {probeRes.error}</span>}
                </div>
              )}

              {/* Action buttons */}
              <div className="flex flex-wrap gap-2">
                <button onClick={probe} disabled={probing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/25 text-cyan-300 text-xs font-medium disabled:opacity-40 transition-all">
                  {probing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
                  Test Now
                </button>

                {!server.is_active && (
                  <button onClick={activate} disabled={activating}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/25 text-blue-300 text-xs font-medium disabled:opacity-40 transition-all">
                    {activating ? <Loader2 className="w-3 h-3 animate-spin" /> : <ToggleRight className="w-3.5 h-3.5" />}
                    Set Active
                  </button>
                )}

                {server.is_active && (
                  <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/20 text-cyan-400/70 text-xs">
                    <ToggleRight className="w-3.5 h-3.5" /> Currently Active
                  </span>
                )}

                <button onClick={() => setEditing(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 border border-white/10 text-white/40 hover:text-white text-xs font-medium transition-all">
                  <Edit3 className="w-3 h-3" /> Edit
                </button>

                {confirmDelete ? (
                  <div className="flex items-center gap-2 ml-auto">
                    <span className="text-[11px] text-red-300">Remove &quot;{server.name}&quot;?</span>
                    <button onClick={deleteServer} disabled={deleting}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/20 border border-red-500/30 text-red-300 text-xs font-semibold transition-all disabled:opacity-40">
                      {deleting ? <Loader2 className="w-3 h-3 animate-spin" /> : "Yes, remove"}
                    </button>
                    <button onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white/40 text-xs transition-all">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button onClick={() => setConfirmDelete(true)} disabled={deleting || server.is_active}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/8 hover:bg-red-500/15 border border-red-500/15 text-red-400 text-xs font-medium disabled:opacity-30 transition-all ml-auto"
                    title={server.is_active ? "Cannot delete the active server" : "Delete server"}>
                    <Trash2 className="w-3 h-3" /> Remove
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* Edit form */}
        {expanded && editing && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            <div className="px-4 pb-4 pt-2 border-t border-white/8">
              <ServerForm
                initial={server}
                onSave={saveEdit}
                onCancel={() => setEditing(false)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Overall health summary bar ─────────────────────────────────────────────────

function HealthSummary({ servers }: { servers: ServerConfig[] }) {
  const online   = servers.filter(s => s.health_status === "online").length;
  const degraded = servers.filter(s => s.health_status === "degraded").length;
  const offline  = servers.filter(s => s.health_status === "offline").length;
  const total    = servers.length;

  const overallStatus =
    offline  === total   ? "offline"
    : online === total   ? "online"
    : degraded > 0 || offline > 0 ? "degraded"
    : "unknown";

  const cfg = STATUS_CONFIG[overallStatus];

  return (
    <div className={cn(
      "rounded-2xl border p-4 flex items-center gap-4",
      overallStatus === "online"   ? "bg-emerald-500/8 border-emerald-500/20"
      : overallStatus === "degraded" ? "bg-yellow-500/8 border-yellow-500/20"
      : overallStatus === "offline"  ? "bg-red-500/8 border-red-500/20"
      : "bg-white/3 border-white/8",
    )}>
      <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",
        overallStatus === "online"   ? "bg-emerald-500/15"
        : overallStatus === "degraded" ? "bg-yellow-500/15"
        : overallStatus === "offline"  ? "bg-red-500/15"
        : "bg-white/8",
      )}>
        {overallStatus === "online"   && <Shield    className="w-5 h-5 text-emerald-400" />}
        {overallStatus === "degraded" && <Activity  className="w-5 h-5 text-yellow-400" />}
        {overallStatus === "offline"  && <WifiOff   className="w-5 h-5 text-red-400" />}
        {overallStatus === "unknown"  && <Globe     className="w-5 h-5 text-white/40" />}
      </div>

      <div className="flex-1">
        <div className="flex items-center gap-2">
          <StatusDot status={overallStatus} />
          <p className={cn("text-sm font-bold", cfg.color)}>
            Infrastructure {cfg.label}
          </p>
        </div>
        <p className="text-[11px] text-white/35 mt-0.5">
          {online} online · {degraded} degraded · {offline} offline · {total} total
        </p>
      </div>

      <div className="flex gap-2 text-center flex-shrink-0">
        {[
          { count: online,   label: "Online",   color: "text-emerald-400" },
          { count: degraded, label: "Degraded", color: "text-yellow-400"  },
          { count: offline,  label: "Offline",  color: "text-red-400"     },
        ].map(s => (
          <div key={s.label} className="w-12">
            <p className={cn("text-lg font-bold", s.color)}>{s.count}</p>
            <p className="text-[9px] text-white/25">{s.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Auto-Failover info panel ───────────────────────────────────────────────────

function FailoverInfo({ servers }: { servers: ServerConfig[] }) {
  const primary = servers.find(s => s.role === "primary");
  const backup  = servers.find(s => s.role === "backup");
  const active  = servers.find(s => s.is_active);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/3 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Zap className="w-4 h-4 text-yellow-400" />
        <p className="text-xs font-bold text-white/70">Auto-Failover Configuration</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          {
            label: "Primary Server",
            value: primary?.name ?? "Not configured",
            status: primary?.health_status ?? "unknown",
            icon: <Shield className="w-3.5 h-3.5" />,
          },
          {
            label: "Backup Server",
            value: backup?.name ?? "Not configured",
            status: backup?.health_status ?? "unknown",
            icon: <Server className="w-3.5 h-3.5" />,
          },
          {
            label: "Currently Active",
            value: active?.name ?? "None",
            status: active?.health_status ?? "unknown",
            icon: <ToggleRight className="w-3.5 h-3.5" />,
          },
        ].map(item => {
          const cfg = STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.unknown;
          return (
            <div key={item.label} className="rounded-xl bg-white/4 border border-white/8 px-3 py-2.5">
              <div className="flex items-center gap-1.5 mb-1.5 text-white/30">
                {item.icon}
                <span className="text-[9px] font-bold uppercase tracking-wider">{item.label}</span>
              </div>
              <p className="text-xs font-semibold text-white/80 truncate">{item.value}</p>
              <div className="flex items-center gap-1.5 mt-1">
                <StatusDot status={item.status} />
                <span className={cn("text-[10px]", cfg.color)}>{cfg.label}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-start gap-2 text-[10px] text-white/30 bg-white/3 rounded-xl px-3 py-2.5 border border-white/6">
        <Clock className="w-3 h-3 flex-shrink-0 mt-0.5 text-cyan-400/60" />
        <span>
          Health checks run every <strong className="text-white/50">60 seconds</strong>.
          Auto-failover triggers after <strong className="text-white/50">3 consecutive failures</strong> on the primary server.
          You'll receive an admin notification when failover occurs.
        </span>
      </div>
    </div>
  );
}

// ── Main dashboard ─────────────────────────────────────────────────────────────

function InfrastructureDashboard({ secret }: { secret: string }) {
  const [servers,  setServers]  = useState<ServerConfig[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState("");
  const [checking, setChecking] = useState(false);
  const [addOpen,  setAddOpen]  = useState(false);
  const [addSaved, setAddSaved] = useState(false);

  const loadServers = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const res = await adminFetch("/admin/infrastructure/servers", secret);
      if (!res.ok) { setError("Failed to load servers"); return; }
      const d = await res.json() as { servers: ServerConfig[] };
      setServers(d.servers);
    } catch { setError("Network error"); }
    finally   { setLoading(false); }
  }, [secret]);

  useEffect(() => { void loadServers(); }, [loadServers]);

  // Auto-refresh health every 30s
  useEffect(() => {
    const t = setInterval(() => { void loadServers(); }, 30_000);
    return () => clearInterval(t);
  }, [loadServers]);

  async function runHealthCheck() {
    setChecking(true);
    try {
      const res = await adminFetch("/admin/infrastructure/health-check", secret, { method: "POST" });
      if (res.ok) {
        const d = await res.json() as { servers: ServerConfig[] };
        setServers(d.servers);
      }
    } finally { setChecking(false); }
  }

  async function addServer(data: { name: string; url: string; role: string; notes: string }) {
    const res = await adminFetch("/admin/infrastructure/servers", secret, {
      method: "POST",
      body:   JSON.stringify(data),
    });
    if (!res.ok) {
      const d = await res.json() as { error?: string };
      throw new Error(d.error ?? "Failed to add");
    }
    setAddOpen(false);
    setAddSaved(true);
    setTimeout(() => setAddSaved(false), 2000);
    await loadServers();
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-40 border-b border-white/8 bg-background/95 backdrop-blur-xl">
        <div className="container mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/admin">
            <button className="text-white/40 hover:text-white/70 transition-colors">
              <ArrowLeft className="w-4 h-4" />
            </button>
          </Link>
          <Server className="w-5 h-5 text-cyan-400" />
          <span className="font-bold text-white">Server & Infrastructure</span>
          {servers.length > 0 && (
            <span className="text-white/30 text-sm">({servers.length} servers)</span>
          )}

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={runHealthCheck}
              disabled={checking}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/25 text-cyan-300 text-xs font-medium disabled:opacity-40 transition-all"
            >
              {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
              {checking ? "Checking…" : "Check All Now"}
            </button>
            <button
              onClick={loadServers}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 text-xs transition-all"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            </button>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-6 max-w-3xl space-y-6">

        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-4 flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <p className="text-sm text-red-300">{error}</p>
          </div>
        )}

        {loading && servers.length === 0 ? (
          <div className="space-y-3">
            {[1, 2].map(i => <div key={i} className="h-20 rounded-2xl border border-white/8 bg-white/3 animate-pulse" />)}
          </div>
        ) : (
          <>
            {/* Health summary */}
            {servers.length > 0 && <HealthSummary servers={servers} />}

            {/* Auto-failover info */}
            {servers.length > 0 && <FailoverInfo servers={servers} />}

            {/* Server list */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <p className="text-[10px] text-white/30 font-bold tracking-widest uppercase">🖥️ Configured Servers</p>
                <button
                  onClick={() => setAddOpen(v => !v)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all",
                    addSaved
                      ? "bg-emerald-500/15 border-emerald-500/25 text-emerald-300"
                      : addOpen
                        ? "bg-white/8 border-white/15 text-white/60"
                        : "bg-white/5 border-white/10 text-white/40 hover:text-white hover:bg-white/8",
                  )}
                >
                  {addSaved ? <CheckCircle2 className="w-3.5 h-3.5" />
                    : addOpen ? <X className="w-3.5 h-3.5" />
                    : <Plus className="w-3.5 h-3.5" />
                  }
                  {addSaved ? "Added!" : addOpen ? "Cancel" : "Add Server"}
                </button>
              </div>

              <AnimatePresence>
                {addOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden mb-4"
                  >
                    <ServerForm onSave={addServer} onCancel={() => setAddOpen(false)} />
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="space-y-3">
                {servers.length === 0 ? (
                  <div className="text-center py-12 text-white/25">
                    <Server className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No servers configured yet</p>
                    <p className="text-xs mt-1">Click "Add Server" to get started</p>
                  </div>
                ) : (
                  servers.map(s => (
                    <ServerCard key={s.id} server={s} secret={secret} onRefresh={loadServers} />
                  ))
                )}
              </div>
            </div>

            {/* Legend */}
            <div className="rounded-2xl border border-white/8 bg-white/2 p-4">
              <p className="text-[10px] font-bold text-white/25 uppercase tracking-widest mb-3">Response Time Legend</p>
              <div className="grid grid-cols-3 gap-3 text-xs text-center">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2">
                  <p className="text-emerald-400 font-bold">≤ 500 ms</p>
                  <p className="text-white/30 text-[10px] mt-0.5">Fast · Online</p>
                </div>
                <div className="rounded-xl bg-yellow-500/10 border border-yellow-500/20 px-3 py-2">
                  <p className="text-yellow-400 font-bold">500–2000 ms</p>
                  <p className="text-white/30 text-[10px] mt-0.5">Slow · Degraded</p>
                </div>
                <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-3 py-2">
                  <p className="text-red-400 font-bold">&gt; 2000 ms</p>
                  <p className="text-white/30 text-[10px] mt-0.5">Timeout · Offline</p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function AdminInfrastructurePage() {
  const [secret, setSecret] = useState<string>(() =>
    sessionStorage.getItem(SS_KEY) ?? ""
  );
  if (!secret) return <AuthGate onAuth={setSecret} />;
  return <InfrastructureDashboard secret={secret} />;
}
