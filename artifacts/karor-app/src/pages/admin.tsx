/**
 * Central Admin Dashboard — /admin
 *
 * One-stop hub for the entire platform. Security-gated with ADMIN_SECRET.
 * Features:
 *  - Live stats: users, revenue, bots, server
 *  - Quick-nav cards to all sub-panels
 *  - AI Command Terminal (natural language → action)
 *  - Recent activity feed
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Shield, LayoutDashboard, Users, Wallet, Bot, Server,
  FileText, Activity, Terminal, SendHorizonal, Loader2, RefreshCw,
  TrendingUp, Crown, ArrowRight, CheckCircle2, AlertTriangle,
  XCircle, Info, Zap, Database, BarChart3, ChevronRight,
  Eye, EyeOff, LogOut, CreditCard, ExternalLink, BadgeCheck, Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";

const BASE   = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api    = (p: string) => `${BASE}/api${p}`;
const SS_KEY = "karor_admin_secret";

// ── Types ──────────────────────────────────────────────────────────────────────

interface AdminStats {
  users:        { total: number; activeSubscriptions: number };
  wallet:       { totalEarnings: string; availableBalance: string; pendingWithdrawal: string; totalWithdrawn: string };
  bots:         { active: number };
  transactions: { last30Days: number };
  server:       { uptimeHuman: string; memHeapUsedMb: number; memRssMb: number; nodeVersion: string; cpuCores: number };
  recentActivity: Array<{ id: number; type: string; description: string; createdAt: string }>;
}

interface CommandResult {
  status:  "success" | "info" | "action" | "error";
  message: string;
  link?:   string;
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

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m    = Math.floor(diff / 60000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ── Auth gate ──────────────────────────────────────────────────────────────────

function AuthGate({ onAuth }: { onAuth: (secret: string) => void }) {
  const [secret, setSecret]   = useState("");
  const [show, setShow]       = useState(false);
  const [error, setError]     = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!secret.trim()) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(api("/admin/stats"), {
        headers: { "X-Admin-Secret": secret.trim() },
      });
      if (res.ok) {
        sessionStorage.setItem(SS_KEY, secret.trim());
        onAuth(secret.trim());
      } else {
        setError("Invalid admin secret. Access denied.");
      }
    } catch {
      setError("Could not connect to server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-sm"
      >
        {/* Lock icon */}
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-red-500/20 to-orange-500/20 border border-red-500/30 flex items-center justify-center">
            <Shield className="w-8 h-8 text-red-400" />
          </div>
        </div>

        <h1 className="text-2xl font-bold text-white text-center mb-1">Admin Access</h1>
        <p className="text-white/40 text-sm text-center mb-8">
          Enter your admin secret to continue
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
            <input
              type={show ? "text" : "password"}
              value={secret}
              onChange={e => setSecret(e.target.value)}
              placeholder="Admin Secret"
              className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-10 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-red-500/50 focus:ring-1 focus:ring-red-500/20"
              autoComplete="current-password"
              autoFocus
            />
            <button
              type="button"
              onClick={() => setShow(v => !v)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60"
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <p className="text-red-400 text-xs flex items-center gap-1.5">
              <XCircle className="w-3.5 h-3.5 flex-shrink-0" />{error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !secret.trim()}
            className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
            {loading ? "Verifying…" : "Access Dashboard"}
          </button>
        </form>

        <p className="text-white/20 text-[10px] text-center mt-6">
          🔒 Multi-layer secured • All actions are logged
        </p>
      </motion.div>
    </div>
  );
}

// ── Stat card ──────────────────────────────────────────────────────────────────

function StatCard({
  label, value, sub, icon: Icon, color, href,
}: {
  label: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string; href?: string;
}) {
  const inner = (
    <motion.div
      whileHover={{ scale: href ? 1.02 : 1 }}
      className={cn(
        "rounded-2xl border p-4 bg-gradient-to-br transition-all",
        color,
        href && "cursor-pointer hover:brightness-110"
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
          <Icon className="w-4.5 h-4.5 text-white/80" />
        </div>
        {href && <ChevronRight className="w-4 h-4 text-white/30" />}
      </div>
      <p className="text-2xl font-bold text-white leading-none mb-1">{value}</p>
      <p className="text-xs text-white/50 font-medium">{label}</p>
      {sub && <p className="text-[10px] text-white/30 mt-0.5">{sub}</p>}
    </motion.div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

// ── Section nav cards ──────────────────────────────────────────────────────────

const SECTIONS = [
  { href: "/admin/content", label: "Content",      sub: "Add/edit/delete media",     Icon: FileText,       accent: "#3b82f6", bg: "from-blue-500/15 to-blue-700/10",     border: "border-blue-500/25" },
  { href: "/admin/bots",    label: "Bot Control",  sub: "24/7 automation status",    Icon: Bot,            accent: "#10b981", bg: "from-emerald-500/15 to-green-700/10", border: "border-emerald-500/25" },
  { href: "/admin/health",  label: "Server Health",sub: "Real-time performance",     Icon: Activity,       accent: "#f59e0b", bg: "from-yellow-500/15 to-amber-700/10",  border: "border-yellow-500/25" },
  { href: "/admin/wallet",  label: "Wallet",       sub: "Earnings & withdrawals",    Icon: Wallet,         accent: "#8b5cf6", bg: "from-purple-500/15 to-violet-700/10", border: "border-purple-500/25" },
  { href: "/admin/users",   label: "Users",        sub: "Database & subscriptions",  Icon: Users,          accent: "#ec4899", bg: "from-pink-500/15 to-rose-700/10",     border: "border-pink-500/25" },
  { href: "/vip",           label: "VIP Plans",    sub: "Subscription packages",     Icon: Crown,          accent: "#f59e0b", bg: "from-amber-500/15 to-yellow-700/10",  border: "border-amber-500/25" },
] as const;

// ── Command Terminal ───────────────────────────────────────────────────────────

function CommandTerminal({ secret }: { secret: string }) {
  const [input, setInput]     = useState("");
  const [history, setHistory] = useState<Array<{ cmd: string; result: CommandResult; ts: Date }>>([]);
  const [loading, setLoading] = useState(false);
  const bottomRef             = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history]);

  async function sendCommand(e: React.FormEvent) {
    e.preventDefault();
    const cmd = input.trim();
    if (!cmd || loading) return;
    setInput("");
    setLoading(true);
    try {
      const res  = await adminFetch("/admin/command", secret, {
        method: "POST",
        body:   JSON.stringify({ command: cmd }),
      });
      const data: CommandResult = await res.json();
      setHistory(h => [...h, { cmd, result: data, ts: new Date() }]);
    } catch {
      setHistory(h => [...h, { cmd, result: { status: "error", message: "Network error — could not reach server." }, ts: new Date() }]);
    } finally {
      setLoading(false);
    }
  }

  const statusIcon = (s: CommandResult["status"]) => {
    if (s === "success") return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />;
    if (s === "action")  return <Zap          className="w-3.5 h-3.5 text-yellow-400  flex-shrink-0 mt-0.5" />;
    if (s === "error")   return <XCircle      className="w-3.5 h-3.5 text-red-400     flex-shrink-0 mt-0.5" />;
    return                      <Info         className="w-3.5 h-3.5 text-blue-400    flex-shrink-0 mt-0.5" />;
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-black/30 overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/8 bg-white/3">
        <Terminal className="w-4 h-4 text-emerald-400" />
        <span className="text-sm font-semibold text-white/80">AI Command Terminal</span>
        <span className="ml-auto text-[10px] text-white/25">Type a command and press Enter</span>
      </div>

      {/* History */}
      <div className="h-64 overflow-y-auto p-4 space-y-4 font-mono text-xs">
        {history.length === 0 && (
          <p className="text-white/20 text-center py-8">
            Type <span className="text-emerald-400">help</span> to see available commands
          </p>
        )}
        {history.map((h, i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex items-center gap-2 text-white/40">
              <span className="text-emerald-500">▶</span>
              <span className="text-white/70">{h.cmd}</span>
              <span className="ml-auto text-[9px]">{h.ts.toLocaleTimeString()}</span>
            </div>
            <div className="flex items-start gap-2 pl-4">
              {statusIcon(h.result.status)}
              <div className="flex-1">
                <pre className="text-white/60 whitespace-pre-wrap leading-relaxed text-[11px]">
                  {h.result.message}
                </pre>
                {h.result.link && (
                  <Link href={h.result.link}>
                    <span className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 mt-1 text-[10px] underline">
                      → Open {h.result.link} <ArrowRight className="w-2.5 h-2.5" />
                    </span>
                  </Link>
                )}
              </div>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={sendCommand} className="flex items-center gap-3 px-4 py-3 border-t border-white/8">
        <span className="text-emerald-500 font-mono text-sm flex-shrink-0">$</span>
        <input
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder='e.g. "show stats" or "bot status"'
          className="flex-1 bg-transparent text-sm text-white placeholder:text-white/20 focus:outline-none font-mono"
          disabled={loading}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="flex-shrink-0 w-8 h-8 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 flex items-center justify-center transition-all"
        >
          {loading
            ? <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
            : <SendHorizonal className="w-3.5 h-3.5 text-white" />
          }
        </button>
      </form>
    </div>
  );
}

// ── Stripe Transactions Panel ──────────────────────────────────────────────────

interface StripeTransaction {
  sessionId:     string;
  paymentIntent: string | null;
  status:        string;
  paymentStatus: string;
  amountUsd:     string | null;
  currency:      string;
  customerEmail: string | null;
  planId:        string | null;
  userId:        string | null;
  createdAt:     string;
  syncedToDb:    boolean;
}

interface DbTransaction {
  id:          number;
  amountUsd:   string;
  description: string;
  reference:   string | null;
  createdAt:   string;
}

function StripeTransactionsPanel({ secret }: { secret: string }) {
  const [open, setOpen]       = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [stripeTxns, setStripeTxns] = useState<StripeTransaction[]>([]);
  const [dbTxns, setDbTxns]   = useState<DbTransaction[]>([]);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await adminFetch("/admin/stripe-transactions", secret);
      if (!res.ok) {
        const d = await res.json() as { error?: string };
        setError(d.error ?? "Failed to load");
        return;
      }
      const d = await res.json() as {
        stripeTransactions: StripeTransaction[];
        dbTransactions:     DbTransaction[];
      };
      setStripeTxns(d.stripeTransactions ?? []);
      setDbTxns(d.dbTransactions ?? []);
    } catch {
      setError("Network error — could not reach server.");
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    if (!open && stripeTxns.length === 0) load();
    setOpen(v => !v);
  }

  const STATUS_BADGE: Record<string, string> = {
    complete:  "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    open:      "bg-yellow-500/15  text-yellow-300  border-yellow-500/25",
    expired:   "bg-white/8        text-white/40    border-white/10",
  };

  const PAYMENT_BADGE: Record<string, string> = {
    paid:       "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    unpaid:     "bg-red-500/15     text-red-300     border-red-500/25",
    no_payment_required: "bg-white/8 text-white/30 border-white/10",
  };

  return (
    <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/8 to-green-700/5 overflow-hidden">
      {/* Header / toggle */}
      <button
        onClick={handleToggle}
        className="w-full flex items-center gap-3 px-5 py-4 hover:bg-white/3 transition-colors"
      >
        <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center flex-shrink-0">
          <CreditCard className="w-4 h-4 text-emerald-400" />
        </div>
        <div className="text-left flex-1">
          <p className="text-sm font-semibold text-white/90">Check Recent Transactions</p>
          <p className="text-[10px] text-white/35">Live data from Stripe + DB sync status</p>
        </div>
        <div className="flex items-center gap-2">
          {stripeTxns.length > 0 && (
            <span className="text-[10px] text-emerald-400 font-semibold">
              {stripeTxns.length} sessions
            </span>
          )}
          <ChevronRight className={cn("w-4 h-4 text-white/30 transition-transform", open && "rotate-90")} />
        </div>
      </button>

      {/* Expanded panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 space-y-4 border-t border-white/8">
              {/* Refresh button */}
              <div className="flex items-center justify-between pt-4">
                <span className="text-[10px] text-white/30 font-bold tracking-widest uppercase">
                  Stripe Checkout Sessions (last 20)
                </span>
                <button
                  onClick={load}
                  disabled={loading}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/8 text-white/50 hover:text-white text-xs transition-all disabled:opacity-40"
                >
                  <RefreshCw className={cn("w-3 h-3", loading && "animate-spin")} />
                  Refresh
                </button>
              </div>

              {error && (
                <div className="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" /> {error}
                </div>
              )}

              {loading && stripeTxns.length === 0 && (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-white/30" />
                </div>
              )}

              {/* Stripe sessions table */}
              {stripeTxns.length > 0 && (
                <div className="rounded-xl border border-white/8 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-white/8 bg-white/3">
                          <th className="text-left px-3 py-2 text-white/30 font-semibold">Session</th>
                          <th className="text-left px-3 py-2 text-white/30 font-semibold">Status</th>
                          <th className="text-left px-3 py-2 text-white/30 font-semibold">Amount</th>
                          <th className="text-left px-3 py-2 text-white/30 font-semibold">Plan</th>
                          <th className="text-left px-3 py-2 text-white/30 font-semibold">DB Sync</th>
                          <th className="text-left px-3 py-2 text-white/30 font-semibold">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {stripeTxns.map(t => (
                          <tr key={t.sessionId} className="hover:bg-white/2 transition-colors">
                            <td className="px-3 py-2.5">
                              <p className="font-mono text-white/50 text-[10px] truncate max-w-[120px]">
                                {t.sessionId.slice(0, 20)}…
                              </p>
                              {t.customerEmail && (
                                <p className="text-white/30 text-[9px] truncate">{t.customerEmail}</p>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              <span className={cn(
                                "inline-flex items-center px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wide",
                                STATUS_BADGE[t.status] ?? "bg-white/5 text-white/40 border-white/10"
                              )}>
                                {t.status}
                              </span>
                              <span className={cn(
                                "inline-flex items-center px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wide mt-0.5 ml-0.5",
                                PAYMENT_BADGE[t.paymentStatus] ?? "bg-white/5 text-white/40 border-white/10"
                              )}>
                                {t.paymentStatus}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="text-white/70 font-semibold">
                                {t.amountUsd ? `$${t.amountUsd}` : "—"}
                                <span className="text-white/25 font-normal text-[9px] ml-1">{t.currency}</span>
                              </p>
                            </td>
                            <td className="px-3 py-2.5">
                              <p className="text-white/50">{t.planId ?? "—"}</p>
                              {t.userId && (
                                <p className="text-white/25 text-[9px] font-mono">{t.userId.slice(0, 8)}…</p>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {t.syncedToDb ? (
                                <span className="flex items-center gap-1 text-emerald-400 text-[10px]">
                                  <BadgeCheck className="w-3 h-3" /> Synced
                                </span>
                              ) : t.paymentStatus === "paid" ? (
                                <span className="flex items-center gap-1 text-red-400 text-[10px]">
                                  <AlertTriangle className="w-3 h-3" /> Not in DB
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-white/25 text-[10px]">
                                  <Clock className="w-3 h-3" /> Pending
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-white/30 text-[10px]">
                              {timeAgo(t.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {stripeTxns.length === 0 && !loading && !error && (
                <p className="text-center text-white/25 text-xs py-4">
                  No Stripe sessions found. Click Refresh to load.
                </p>
              )}

              {/* DB subscription transactions */}
              {dbTxns.length > 0 && (
                <div>
                  <p className="text-[10px] text-white/30 font-bold tracking-widest uppercase mb-2">
                    DB Subscription Transactions (last 5)
                  </p>
                  <div className="rounded-xl border border-white/8 divide-y divide-white/5">
                    {dbTxns.map(t => (
                      <div key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs text-white/60 truncate">{t.description}</p>
                          {t.reference && (
                            <p className="text-[9px] text-white/25 font-mono truncate">{t.reference}</p>
                          )}
                        </div>
                        <div className="flex-shrink-0 text-right">
                          <p className="text-xs text-emerald-400 font-semibold">${t.amountUsd}</p>
                          <p className="text-[9px] text-white/25">{timeAgo(t.createdAt as string)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Info note */}
              <div className="flex items-start gap-2 text-[10px] text-white/30 bg-white/3 rounded-xl px-3 py-2.5 border border-white/8">
                <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5 text-blue-400" />
                <div>
                  <span className="text-blue-300 font-semibold">DB Sync column:</span>
                  {" "}Green "Synced" = webhook received + VIP granted.{" "}
                  Red "Not in DB" = payment succeeded but webhook hasn't fired — set the webhook URL in your Stripe Dashboard.
                  Full transaction history is in{" "}
                  <Link href="/admin/wallet">
                    <span className="text-blue-400 hover:text-blue-300 underline cursor-pointer">
                      Wallet → Transactions tab <ExternalLink className="inline w-2.5 h-2.5" />
                    </span>
                  </Link>.
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Activity item ──────────────────────────────────────────────────────────────

const ACTIVITY_COLORS: Record<string, string> = {
  login_success:          "text-emerald-400",
  login_failed:           "text-red-400",
  withdrawal_initiated:   "text-yellow-400",
  withdrawal_confirmed:   "text-emerald-400",
  otp_verified:           "text-blue-400",
  setting_changed:        "text-purple-400",
};

// ── Main dashboard ─────────────────────────────────────────────────────────────

function Dashboard({ secret, onLogout }: { secret: string; onLogout: () => void }) {
  const [stats, setStats]     = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState("");

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminFetch("/admin/stats", secret);
      if (!res.ok) { setError("Failed to load stats"); return; }
      setStats(await res.json());
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [secret]);

  useEffect(() => { loadStats(); }, [loadStats]);

  return (
    <div className="min-h-screen bg-background">
      {/* Top bar */}
      <div className="sticky top-0 z-40 border-b border-white/8 bg-background/95 backdrop-blur-xl">
        <div className="container mx-auto px-4 h-14 flex items-center gap-3">
          <LayoutDashboard className="w-5 h-5 text-red-400" />
          <span className="font-bold text-white">Admin Control Hub</span>
          <span className="ml-2 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/25 text-red-300 text-[10px] font-bold tracking-wide uppercase">
            SECURE
          </span>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={loadStats}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/5 text-xs transition-all"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
              Refresh
            </button>
            <button
              onClick={onLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white/40 hover:text-red-400 hover:bg-red-500/10 text-xs transition-all"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-4 py-6 max-w-4xl space-y-8">

        {/* Error */}
        {error && (
          <div className="rounded-xl bg-red-500/10 border border-red-500/20 p-4 flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <p className="text-sm text-red-300">{error}</p>
          </div>
        )}

        {/* ── Stats row ── */}
        <div>
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-3">📊 Live Overview</p>
          {loading && !stats ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-2xl border border-white/8 p-4 bg-white/3 animate-pulse h-28" />
              ))}
            </div>
          ) : stats ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard
                label="Total Users"
                value={stats.users.total.toLocaleString()}
                sub={`${stats.users.activeSubscriptions} VIP active`}
                icon={Users}
                color="from-pink-500/15 to-rose-700/10 border border-pink-500/25"
                href="/admin/users"
              />
              <StatCard
                label="Total Earnings"
                value={`$${stats.wallet.totalEarnings}`}
                sub={`$${stats.wallet.availableBalance} available`}
                icon={TrendingUp}
                color="from-emerald-500/15 to-green-700/10 border border-emerald-500/25"
                href="/admin/wallet"
              />
              <StatCard
                label="Active Bots"
                value={stats.bots.active}
                sub="24/7 automation"
                icon={Bot}
                color="from-blue-500/15 to-blue-700/10 border border-blue-500/25"
                href="/admin/bots"
              />
              <StatCard
                label="Server Uptime"
                value={stats.server.uptimeHuman}
                sub={`${stats.server.memHeapUsedMb} MB heap`}
                icon={Server}
                color="from-yellow-500/15 to-amber-700/10 border border-yellow-500/25"
                href="/admin/health"
              />
            </div>
          ) : null}
        </div>

        {/* ── Financial snapshot ── */}
        {stats && (
          <div className="rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/10 to-violet-700/5 p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-purple-400" />
                <span className="text-sm font-semibold text-white/80">Financial Snapshot</span>
              </div>
              <Link href="/admin/wallet">
                <span className="text-purple-400 text-xs hover:text-purple-300 flex items-center gap-1">
                  Full Wallet <ArrowRight className="w-3 h-3" />
                </span>
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: "Total Earnings",      value: `$${stats.wallet.totalEarnings}`,     color: "text-emerald-400" },
                { label: "Available Balance",   value: `$${stats.wallet.availableBalance}`,  color: "text-white" },
                { label: "Pending Withdrawal",  value: `$${stats.wallet.pendingWithdrawal}`, color: "text-yellow-400" },
                { label: "Total Withdrawn",     value: `$${stats.wallet.totalWithdrawn}`,    color: "text-blue-400" },
              ].map(item => (
                <div key={item.label}>
                  <p className={cn("text-lg font-bold", item.color)}>{item.value}</p>
                  <p className="text-[10px] text-white/35 mt-0.5">{item.label}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Section nav ── */}
        <div>
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-3">🗂️ Admin Panels</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {SECTIONS.map(s => (
              <Link key={s.href} href={s.href}>
                <motion.div
                  whileTap={{ scale: 0.97 }}
                  className={cn(
                    "relative rounded-2xl border p-4 cursor-pointer bg-gradient-to-br transition-all hover:brightness-110",
                    s.bg, s.border,
                  )}
                >
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center mb-3"
                    style={{ background: `${s.accent}20`, border: `1px solid ${s.accent}35` }}
                  >
                    <s.Icon className="w-4.5 h-4.5" style={{ color: s.accent }} />
                  </div>
                  <p className="text-sm font-bold text-white/90 leading-tight">{s.label}</p>
                  <p className="text-[10px] text-white/35 mt-0.5 leading-tight">{s.sub}</p>
                  <ArrowRight className="absolute bottom-3.5 right-3.5 w-3.5 h-3.5 text-white/20" />
                </motion.div>
              </Link>
            ))}
          </div>
        </div>

        {/* ── AI Command Terminal ── */}
        <div>
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-3">🤖 AI Command Terminal</p>
          <CommandTerminal secret={secret} />
        </div>

        {/* ── Recent Activity ── */}
        {stats?.recentActivity && stats.recentActivity.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase">🕐 Recent Activity</p>
              <Link href="/admin/wallet">
                <span className="text-white/30 hover:text-white/60 text-[10px] flex items-center gap-1">
                  View all <ChevronRight className="w-3 h-3" />
                </span>
              </Link>
            </div>
            <div className="rounded-2xl border border-white/8 bg-white/2 divide-y divide-white/5">
              {stats.recentActivity.map(a => (
                <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                  <div className={cn("w-1.5 h-1.5 rounded-full flex-shrink-0", ACTIVITY_COLORS[a.type] ?? "text-white/40")}
                    style={{ background: "currentColor" }} />
                  <p className="text-xs text-white/60 flex-1 truncate">{a.description}</p>
                  <span className="text-[10px] text-white/25 flex-shrink-0">{timeAgo(a.createdAt)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Stripe Transactions ── */}
        <div>
          <p className="text-white/30 text-[10px] font-bold tracking-widest uppercase mb-3">💳 Stripe Integration</p>
          <StripeTransactionsPanel secret={secret} />
        </div>

        {/* ── Server info ── */}
        {stats && (
          <div className="rounded-2xl border border-white/8 bg-white/2 p-4">
            <div className="flex items-center gap-2 mb-3">
              <Database className="w-3.5 h-3.5 text-white/30" />
              <span className="text-[10px] font-bold text-white/30 tracking-widest uppercase">Infrastructure</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div><p className="text-white/60 font-mono">{stats.server.nodeVersion}</p><p className="text-white/25 text-[10px]">Node.js</p></div>
              <div><p className="text-white/60 font-mono">{stats.server.cpuCores} cores</p><p className="text-white/25 text-[10px]">CPU</p></div>
              <div><p className="text-white/60 font-mono">{stats.server.memHeapUsedMb} MB</p><p className="text-white/25 text-[10px]">Heap Used</p></div>
              <div><p className="text-white/60 font-mono">{stats.server.memRssMb} MB</p><p className="text-white/25 text-[10px]">RSS</p></div>
            </div>
          </div>
        )}

        <p className="text-center text-white/15 text-[10px] pb-6">
          🔒 All admin actions are logged and audited • Unauthorized access is a criminal offence
        </p>

      </div>
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function AdminPage() {
  const [secret, setSecret] = useState<string>(() =>
    sessionStorage.getItem(SS_KEY) ?? ""
  );

  function handleLogout() {
    sessionStorage.removeItem(SS_KEY);
    setSecret("");
  }

  if (!secret) {
    return <AuthGate onAuth={setSecret} />;
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key="dashboard"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
      >
        <Dashboard secret={secret} onLogout={handleLogout} />
      </motion.div>
    </AnimatePresence>
  );
}
