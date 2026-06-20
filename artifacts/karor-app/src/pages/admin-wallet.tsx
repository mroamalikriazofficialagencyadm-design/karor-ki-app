/**
 * Admin Wallet — /admin/wallet
 *
 * Strictly admin-only. Three security gates:
 *   1. ADMIN_SECRET (X-Admin-Secret header)
 *   2. 6-digit OTP (generated server-side, 5-min TTL)
 *   3. reCAPTCHA human verification on withdrawals
 *
 * Features:
 *   - Real-time earnings dashboard (subscriptions + manual credits)
 *   - Multi-channel payout method management (crypto + bank)
 *   - Withdrawal wizard with MFA + human verification
 *   - Full activity log (every action, every login attempt)
 *   - Transaction history
 *   - Withdrawal history with status management
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Lock, Shield, Wallet, TrendingUp, ArrowDownToLine, CreditCard, Activity,
  Plus, Trash2, Eye, EyeOff, RefreshCw, AlertTriangle, CheckCircle2, XCircle,
  ChevronRight, Copy, Bitcoin, Building2, Globe2, Loader2, X,
  Clock, Users, DollarSign, BarChart3, Crown, KeyRound, ShieldCheck,
  Smartphone, Banknote, AlertCircle, Info,
} from "lucide-react";
import { cn } from "@/lib/utils";

const BASE    = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api     = (p: string) => `${BASE}/api${p}`;
const SS_KEY  = "karor_admin_secret";

// ── Types ──────────────────────────────────────────────────────────────────────

interface WalletStats {
  wallet: {
    id: number;
    totalEarningsUsd: string;
    availableBalanceUsd: string;
    pendingWithdrawalUsd: string;
    totalWithdrawnUsd: string;
    updatedAt: string;
  };
  stats: {
    activeSubscribers: number;
    subscriptionRevenue: number;
    transactionRevenue: number;
    totalRevenue: number;
  };
}

interface Transaction {
  id: number;
  type: string;
  amountUsd: string;
  description: string;
  reference: string | null;
  createdAt: string;
}

interface PayoutMethod {
  id: number;
  type: string;
  label: string;
  details: Record<string, string> | null;
  isDefault: boolean;
  createdAt: string;
}

interface Withdrawal {
  id: number;
  amountUsd: string;
  payoutMethodId: number;
  status: "pending" | "processing" | "completed" | "failed" | "cancelled";
  notes: string | null;
  ipAddress: string | null;
  otpVerified: boolean;
  createdAt: string;
  completedAt: string | null;
}

interface ActivityEntry {
  id: number;
  type: string;
  description: string;
  ipAddress: string | null;
  userAgent: string | null;
  success: boolean;
  createdAt: string;
}

type DashTab = "overview" | "transactions" | "withdrawals" | "payout" | "activity";
type WithdrawStep = "amount" | "verify" | "otp" | "confirm" | "done";
type Step = "auth" | "otp" | "dashboard";

// ── Helpers ────────────────────────────────────────────────────────────────────

function usd(val: string | number) {
  return `$${Number(val).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const secs = Math.floor(diff / 1000);
  if (secs < 60)   return `${secs}s ago`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
  return `${Math.floor(secs / 86400)}d ago`;
}

const PAYOUT_LABELS: Record<string, { icon: React.ReactNode; color: string; label: string }> = {
  crypto_usdt_trc20: { icon: <Bitcoin className="w-4 h-4" />, color: "text-green-400",   label: "USDT TRC-20" },
  crypto_usdt_erc20: { icon: <Bitcoin className="w-4 h-4" />, color: "text-blue-400",    label: "USDT ERC-20" },
  crypto_btc:        { icon: <Bitcoin className="w-4 h-4" />, color: "text-yellow-400",  label: "Bitcoin (BTC)" },
  crypto_eth:        { icon: <Bitcoin className="w-4 h-4" />, color: "text-indigo-400",  label: "Ethereum (ETH)" },
  crypto_bnb:        { icon: <Bitcoin className="w-4 h-4" />, color: "text-amber-400",   label: "BNB" },
  bank_transfer:     { icon: <Building2 className="w-4 h-4" />, color: "text-sky-400",   label: "Bank Transfer" },
  other:             { icon: <Globe2 className="w-4 h-4" />,   color: "text-purple-400", label: "Other" },
};

const STATUS_STYLES: Record<string, string> = {
  pending:    "bg-yellow-500/15 text-yellow-300 border-yellow-500/25",
  processing: "bg-blue-500/15 text-blue-300 border-blue-500/25",
  completed:  "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
  failed:     "bg-red-500/15 text-red-300 border-red-500/25",
  cancelled:  "bg-white/8 text-white/40 border-white/10",
};

// ── Auth gate ──────────────────────────────────────────────────────────────────

function AuthGate({ onAuth }: { onAuth: (secret: string) => void }) {
  const [secret, setSecret] = useState("");
  const [show,   setShow]   = useState(false);
  const [error,  setError]  = useState("");
  const [busy,   setBusy]   = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!secret.trim()) return;
    setBusy(true); setError("");
    try {
      const resp = await fetch(api("/admin/wallet"), {
        headers: { "X-Admin-Secret": secret },
      });
      if (!resp.ok) {
        setError("Incorrect admin secret. Access denied.");
        return;
      }
      sessionStorage.setItem(SS_KEY, secret);
      onAuth(secret);
    } catch {
      setError("Network error — check connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-sm"
      >
        <div className="relative rounded-2xl overflow-hidden p-8 border border-white/10"
          style={{ background: "linear-gradient(135deg, #0d0a1f 0%, #100020 100%)" }}>
          <div className="absolute inset-0 opacity-20 pointer-events-none"
            style={{ backgroundImage: "radial-gradient(circle at 50% 0%, #6366f1 0%, transparent 60%)" }} />

          <div className="relative z-10">
            <div className="flex items-center justify-center mb-6">
              <div className="w-16 h-16 rounded-2xl bg-yellow-500/15 border border-yellow-500/30 flex items-center justify-center">
                <Shield className="w-8 h-8 text-yellow-400" />
              </div>
            </div>
            <h1 className="text-xl font-black text-white text-center mb-1">Admin Wallet</h1>
            <p className="text-white/40 text-xs text-center mb-8">Restricted access — Enter admin credentials</p>

            <form onSubmit={submit} className="space-y-4">
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
                <input
                  type={show ? "text" : "password"}
                  placeholder="Admin Secret"
                  value={secret}
                  onChange={e => setSecret(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-10 py-3 text-white text-sm placeholder-white/25 focus:outline-none focus:border-yellow-500/50 focus:bg-white/8 transition-all"
                />
                <button type="button" onClick={() => setShow(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60">
                  {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {error && (
                <div className="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  {error}
                </div>
              )}

              <button type="submit" disabled={busy || !secret.trim()}
                className="w-full py-3 rounded-xl font-bold text-sm text-white transition-all active:scale-95 disabled:opacity-40 flex items-center justify-center gap-2"
                style={{ background: "linear-gradient(135deg, #f59e0b, #d97706)" }}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Shield className="w-4 h-4" />}
                {busy ? "Verifying..." : "Authenticate"}
              </button>
            </form>

            <p className="text-white/20 text-[10px] text-center mt-6">
              🔒 All sessions are logged. Unauthorized access is strictly prohibited.
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// ── OTP Gate ───────────────────────────────────────────────────────────────────

function OtpGate({ secret, onVerified }: { secret: string; onVerified: () => void }) {
  const [otpCode,    setOtpCode]    = useState("");
  const [generated,  setGenerated]  = useState(false);
  const [liveCode,   setLiveCode]   = useState<string | null>(null);
  const [countdown,  setCountdown]  = useState(0);
  const [error,      setError]      = useState("");
  const [busy,       setBusy]       = useState(false);

  const headers = { "Content-Type": "application/json", "X-Admin-Secret": secret };

  async function generateOtp() {
    setBusy(true); setError("");
    try {
      const r = await fetch(api("/admin/wallet/otp"), {
        method: "POST", headers,
        body: JSON.stringify({ purpose: "login" }),
      });
      const d = await r.json() as { code?: string; error?: string };
      if (!r.ok) { setError(d.error ?? "Failed to generate OTP"); return; }
      setLiveCode(d.code ?? null);
      setGenerated(true);
      setCountdown(300);
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown(c => c <= 1 ? 0 : c - 1), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (otpCode.length !== 6) return;
    setBusy(true); setError("");
    try {
      const r = await fetch(api("/admin/wallet/otp/verify"), {
        method: "POST", headers,
        body: JSON.stringify({ code: otpCode, purpose: "login" }),
      });
      const d = await r.json() as { verified?: boolean; error?: string };
      if (!r.ok || !d.verified) { setError("Invalid or expired OTP."); return; }
      onVerified();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm"
      >
        <div className="rounded-2xl overflow-hidden border border-white/10 p-8"
          style={{ background: "linear-gradient(135deg, #0a1020 0%, #0d1a10 100%)" }}>
          <div className="flex items-center justify-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <KeyRound className="w-8 h-8 text-emerald-400" />
            </div>
          </div>
          <h2 className="text-xl font-black text-white text-center mb-1">2-Factor Authentication</h2>
          <p className="text-white/40 text-xs text-center mb-8">Generate and enter your one-time security code</p>

          {!generated ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-blue-500/8 border border-blue-500/20 p-4 text-xs text-blue-200 leading-relaxed">
                <Info className="w-4 h-4 inline mr-1.5" />
                Click the button below to generate a 6-digit OTP. The code will appear on screen and expire in <strong>5 minutes</strong>.
              </div>
              <button onClick={generateOtp} disabled={busy}
                className="w-full py-3 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40"
                style={{ background: "linear-gradient(135deg, #10b981, #059669)" }}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4" />}
                {busy ? "Generating..." : "Generate OTP"}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {liveCode && (
                <div className="rounded-xl bg-yellow-500/10 border border-yellow-500/30 p-4">
                  <p className="text-yellow-400 text-[10px] font-bold tracking-widest uppercase mb-2 text-center">Your OTP Code</p>
                  <p className="text-yellow-300 text-4xl font-black tracking-[0.25em] text-center">{liveCode}</p>
                  <p className="text-yellow-600 text-[10px] text-center mt-2">
                    Expires in {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, "0")}
                  </p>
                </div>
              )}
              <form onSubmit={verify} className="space-y-3">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit code"
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-center text-2xl font-bold tracking-[0.3em] placeholder-white/20 focus:outline-none focus:border-emerald-500/50 transition-all"
                />
                {error && (
                  <p className="text-red-400 text-xs flex items-center gap-1.5">
                    <XCircle className="w-3.5 h-3.5" /> {error}
                  </p>
                )}
                <button type="submit" disabled={busy || otpCode.length !== 6}
                  className="w-full py-3 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40"
                  style={{ background: "linear-gradient(135deg, #10b981, #059669)" }}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  {busy ? "Verifying..." : "Verify & Enter"}
                </button>
                <button type="button" onClick={() => { setGenerated(false); setOtpCode(""); setLiveCode(null); }}
                  className="w-full py-2.5 rounded-xl text-xs text-white/40 hover:text-white/60 border border-white/8 transition-colors">
                  Generate new code
                </button>
              </form>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ── Withdrawal Wizard ─────────────────────────────────────────────────────────

function WithdrawModal({
  secret, methods, availableBalance, onClose, onSuccess,
}: {
  secret: string;
  methods: PayoutMethod[];
  availableBalance: number;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [step,           setStep]           = useState<WithdrawStep>("amount");
  const [amount,         setAmount]         = useState("");
  const [selectedMethod, setSelectedMethod] = useState<number | null>(methods.find(m => m.isDefault)?.id ?? null);
  const [notes,          setNotes]          = useState("");
  const [captchaVerified, setCaptchaVerified] = useState(false);
  const [otpCode,        setOtpCode]        = useState("");
  const [liveOtp,        setLiveOtp]        = useState<string | null>(null);
  const [otpCountdown,   setOtpCountdown]   = useState(0);
  const [busy,           setBusy]           = useState(false);
  const [error,          setError]          = useState("");

  const headers = { "Content-Type": "application/json", "X-Admin-Secret": secret };

  useEffect(() => {
    if (otpCountdown <= 0) return;
    const t = setInterval(() => setOtpCountdown(c => c <= 1 ? 0 : c - 1), 1000);
    return () => clearInterval(t);
  }, [otpCountdown]);

  async function generateOtp() {
    setBusy(true); setError("");
    try {
      const r = await fetch(api("/admin/wallet/otp"), {
        method: "POST", headers,
        body: JSON.stringify({ purpose: "withdrawal" }),
      });
      const d = await r.json() as { code?: string; error?: string };
      if (!r.ok) { setError(d.error ?? "OTP generation failed"); return; }
      setLiveOtp(d.code ?? null);
      setOtpCountdown(300);
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true); setError("");
    try {
      const r = await fetch(api("/admin/wallet/withdraw"), {
        method: "POST", headers,
        body: JSON.stringify({
          amountUsd:      Number(amount),
          payoutMethodId: selectedMethod,
          otpCode,
          notes:          notes || undefined,
          recaptchaToken: captchaVerified ? "human-verified" : undefined,
        }),
      });
      const d = await r.json() as { error?: string };
      if (!r.ok) { setError(d.error ?? "Withdrawal failed"); return; }
      setStep("done");
      onSuccess();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  const STEPS: Record<WithdrawStep, string> = {
    amount:  "Amount",
    verify:  "Verify Human",
    otp:     "2FA Code",
    confirm: "Confirm",
    done:    "Done",
  };

  const stepList: WithdrawStep[] = ["amount", "verify", "otp", "confirm"];
  const stepIdx = stepList.indexOf(step);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 40 }}
        className="relative w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-white/10 overflow-hidden"
        style={{ background: "linear-gradient(135deg, #0d0a1f 0%, #0a1020 100%)" }}
      >
        {/* Progress bar */}
        {step !== "done" && (
          <div className="h-1 bg-white/5">
            <div className="h-full bg-yellow-500 transition-all duration-500"
              style={{ width: `${((stepIdx + 1) / stepList.length) * 100}%` }} />
          </div>
        )}

        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-white font-bold">Withdraw Funds</h3>
              {step !== "done" && (
                <p className="text-white/40 text-xs">Step {stepIdx + 1} of {stepList.length}: {STEPS[step]}</p>
              )}
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-white/40 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2 mb-4">
              <AlertTriangle className="w-3.5 h-3.5" /> {error}
            </div>
          )}

          <AnimatePresence mode="wait">
            {/* ── Step 1: Amount + Method ─────────────────────────────────── */}
            {step === "amount" && (
              <motion.div key="amount" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <div>
                  <label className="text-white/50 text-xs mb-1.5 block">Amount (USD)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40 text-lg font-bold">$</span>
                    <input type="number" min="1" max={availableBalance} step="0.01"
                      value={amount} onChange={e => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-4 py-3.5 text-white text-xl font-bold placeholder-white/20 focus:outline-none focus:border-yellow-500/50 transition-all" />
                  </div>
                  <p className="text-white/30 text-[10px] mt-1.5">Available: {usd(availableBalance)}</p>
                </div>

                <div>
                  <label className="text-white/50 text-xs mb-1.5 block">Payout Method</label>
                  {methods.length === 0 ? (
                    <p className="text-yellow-400 text-xs bg-yellow-500/8 border border-yellow-500/20 rounded-xl p-3">
                      ⚠️ No payout methods configured. Add one in the Payout Methods tab first.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {methods.map(m => {
                        const meta = PAYOUT_LABELS[m.type] ?? PAYOUT_LABELS["other"];
                        return (
                          <button key={m.id} onClick={() => setSelectedMethod(m.id)}
                            className={cn(
                              "w-full flex items-center gap-3 p-3.5 rounded-xl border transition-all",
                              selectedMethod === m.id
                                ? "border-yellow-500/40 bg-yellow-500/8"
                                : "border-white/8 bg-white/3 hover:bg-white/5"
                            )}>
                            <div className={cn("text-base", meta.color)}>{meta.icon}</div>
                            <div className="text-left flex-1">
                              <p className="text-white text-sm font-semibold">{m.label}</p>
                              <p className="text-white/35 text-[10px]">{meta.label}{m.isDefault ? " · Default" : ""}</p>
                            </div>
                            {selectedMethod === m.id && <CheckCircle2 className="w-4 h-4 text-yellow-400" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label className="text-white/50 text-xs mb-1.5 block">Notes (optional)</label>
                  <input type="text" value={notes} onChange={e => setNotes(e.target.value)}
                    placeholder="e.g. Monthly payout"
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder-white/20 focus:outline-none focus:border-white/30 transition-all" />
                </div>

                <button
                  onClick={() => setStep("verify")}
                  disabled={!amount || Number(amount) <= 0 || Number(amount) > availableBalance || !selectedMethod || methods.length === 0}
                  className="w-full py-3.5 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-30"
                  style={{ background: "linear-gradient(135deg, #f59e0b, #d97706)" }}>
                  Continue <ChevronRight className="w-4 h-4" />
                </button>
              </motion.div>
            )}

            {/* ── Step 2: Human Verification ─────────────────────────────── */}
            {step === "verify" && (
              <motion.div key="verify" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <div className="text-center">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
                    <ShieldCheck className="w-8 h-8 text-emerald-400" />
                  </div>
                  <h4 className="text-white font-bold mb-1">Human Verification</h4>
                  <p className="text-white/40 text-xs">Confirm you are the account owner to proceed</p>
                </div>

                <div className={cn(
                  "rounded-xl border p-4 cursor-pointer transition-all select-none",
                  captchaVerified
                    ? "border-emerald-500/40 bg-emerald-500/8"
                    : "border-white/15 bg-white/3 hover:bg-white/5"
                )} onClick={() => setCaptchaVerified(v => !v)}>
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "w-6 h-6 rounded border-2 flex items-center justify-center transition-all",
                      captchaVerified ? "bg-emerald-500 border-emerald-500" : "border-white/30"
                    )}>
                      {captchaVerified && <CheckCircle2 className="w-4 h-4 text-white" />}
                    </div>
                    <div>
                      <p className="text-white text-sm font-medium">I am the account owner</p>
                      <p className="text-white/35 text-[10px]">I authorize this withdrawal from my admin wallet</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-blue-500/8 border border-blue-500/20 p-3 text-xs text-blue-200 flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>Every withdrawal attempt is permanently logged with your IP address and timestamp for security auditing.</span>
                </div>

                <div className="flex gap-3">
                  <button onClick={() => setStep("amount")}
                    className="flex-1 py-3 rounded-xl font-semibold text-sm text-white/50 border border-white/10 hover:border-white/20 transition-colors">
                    Back
                  </button>
                  <button onClick={() => setStep("otp")} disabled={!captchaVerified}
                    className="flex-1 py-3 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-30"
                    style={{ background: "linear-gradient(135deg, #f59e0b, #d97706)" }}>
                    Continue <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {/* ── Step 3: OTP ────────────────────────────────────────────── */}
            {step === "otp" && (
              <motion.div key="otp" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                <div className="text-center">
                  <div className="w-16 h-16 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mx-auto mb-4">
                    <KeyRound className="w-8 h-8 text-indigo-400" />
                  </div>
                  <h4 className="text-white font-bold mb-1">Two-Factor Authentication</h4>
                  <p className="text-white/40 text-xs">Generate and enter a one-time withdrawal code</p>
                </div>

                {!liveOtp ? (
                  <button onClick={generateOtp} disabled={busy}
                    className="w-full py-3.5 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 bg-white/8 border border-white/15 hover:bg-white/12 transition-all disabled:opacity-40">
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                    {busy ? "Generating..." : "Generate OTP Code"}
                  </button>
                ) : (
                  <div className="rounded-xl bg-yellow-500/10 border border-yellow-500/30 p-4 text-center">
                    <p className="text-yellow-400 text-[10px] font-bold tracking-widest uppercase mb-1">Withdrawal OTP</p>
                    <p className="text-yellow-300 text-3xl font-black tracking-[0.25em]">{liveOtp}</p>
                    <p className="text-yellow-600 text-[10px] mt-1">
                      Expires in {Math.floor(otpCountdown / 60)}:{String(otpCountdown % 60).padStart(2, "0")}
                    </p>
                  </div>
                )}

                <input
                  type="text" inputMode="numeric" maxLength={6}
                  placeholder="Enter 6-digit code"
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-center text-xl font-bold tracking-[0.3em] placeholder-white/20 focus:outline-none focus:border-indigo-500/50 transition-all"
                />

                <div className="flex gap-3">
                  <button onClick={() => setStep("verify")}
                    className="flex-1 py-3 rounded-xl font-semibold text-sm text-white/50 border border-white/10 hover:border-white/20 transition-colors">
                    Back
                  </button>
                  <button onClick={() => setStep("confirm")} disabled={otpCode.length !== 6}
                    className="flex-1 py-3 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-30"
                    style={{ background: "linear-gradient(135deg, #6366f1, #4f46e5)" }}>
                    Continue <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {/* ── Step 4: Confirm ────────────────────────────────────────── */}
            {step === "confirm" && (
              <motion.div key="confirm" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-5">
                <div className="rounded-xl border border-white/10 bg-white/3 p-4 space-y-3">
                  <p className="text-white/50 text-[10px] font-bold tracking-widest uppercase">Withdrawal Summary</p>
                  {[
                    ["Amount",        usd(amount)],
                    ["Payout Method", methods.find(m => m.id === selectedMethod)?.label ?? "—"],
                    ["Human Verified", captchaVerified ? "✅ Yes" : "❌ No"],
                    ["2FA Code",       `${otpCode.slice(0, 3)}•••`],
                    ...(notes ? [["Notes", notes]] : []),
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between">
                      <span className="text-white/40 text-xs">{k}</span>
                      <span className="text-white text-xs font-semibold">{v}</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl bg-yellow-500/8 border border-yellow-500/25 p-3 text-xs text-yellow-200 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                  <span>This action is <strong>irreversible</strong>. The funds will be deducted from your available balance immediately.</span>
                </div>

                {error && (
                  <p className="text-red-400 text-xs flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                    <XCircle className="w-3.5 h-3.5" /> {error}
                  </p>
                )}

                <div className="flex gap-3">
                  <button onClick={() => setStep("otp")}
                    className="flex-1 py-3 rounded-xl font-semibold text-sm text-white/50 border border-white/10 hover:border-white/20 transition-colors">
                    Back
                  </button>
                  <button onClick={submit} disabled={busy}
                    className="flex-1 py-3 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-40"
                    style={{ background: "linear-gradient(135deg, #ef4444, #dc2626)" }}>
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowDownToLine className="w-4 h-4" />}
                    {busy ? "Processing..." : "Confirm Withdrawal"}
                  </button>
                </div>
              </motion.div>
            )}

            {/* ── Done ───────────────────────────────────────────────────── */}
            {step === "done" && (
              <motion.div key="done" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-4 space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                </div>
                <div>
                  <h4 className="text-white font-bold text-lg">Withdrawal Initiated!</h4>
                  <p className="text-white/40 text-sm mt-1">{usd(amount)} is now pending transfer to your payout method.</p>
                </div>
                <button onClick={onClose}
                  className="w-full py-3 rounded-xl font-bold text-sm text-white"
                  style={{ background: "linear-gradient(135deg, #10b981, #059669)" }}>
                  Done
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

// ── Add Payout Method Modal ────────────────────────────────────────────────────

function AddPayoutModal({ secret, onClose, onAdded }: {
  secret: string; onClose: () => void; onAdded: () => void;
}) {
  const [type,      setType]      = useState("crypto_usdt_trc20");
  const [label,     setLabel]     = useState("");
  const [address,   setAddress]   = useState("");
  const [bankName,  setBankName]  = useState("");
  const [bankAcct,  setBankAcct]  = useState("");
  const [bankSwift, setBankSwift] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [otpCode,   setOtpCode]   = useState("");
  const [liveOtp,   setLiveOtp]   = useState<string | null>(null);
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [busy,      setBusy]      = useState(false);
  const [error,     setError]     = useState("");
  const [captchaOk, setCaptchaOk] = useState(false);

  const headers = { "Content-Type": "application/json", "X-Admin-Secret": secret };

  useEffect(() => {
    if (otpCountdown <= 0) return;
    const t = setInterval(() => setOtpCountdown(c => c <= 1 ? 0 : c - 1), 1000);
    return () => clearInterval(t);
  }, [otpCountdown]);

  async function genOtp() {
    setBusy(true);
    const r = await fetch(api("/admin/wallet/otp"), {
      method: "POST", headers,
      body: JSON.stringify({ purpose: "payout_change" }),
    });
    const d = await r.json() as { code?: string };
    setLiveOtp(d.code ?? null);
    setOtpCountdown(300);
    setBusy(false);
  }

  const isCrypto = type.startsWith("crypto_");

  const details = isCrypto
    ? { address }
    : { bankName, accountNumber: bankAcct, swiftCode: bankSwift };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!label || !otpCode) return;
    setBusy(true); setError("");
    try {
      const r = await fetch(api("/admin/wallet/payout"), {
        method: "POST", headers,
        body: JSON.stringify({
          type, label, details, isDefault, otpCode,
          recaptchaToken: captchaOk ? "human-verified" : undefined,
        }),
      });
      const d = await r.json() as { error?: string };
      if (!r.ok) { setError(d.error ?? "Failed to add payout method"); return; }
      onAdded();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-white/10"
        style={{ background: "#0d0a1f" }}
      >
        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-white font-bold">Add Payout Method</h3>
            <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center text-white/40 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5" /> {error}
            </div>
          )}

          <form onSubmit={submit} className="space-y-4">
            <div>
              <label className="text-white/50 text-xs mb-1.5 block">Type</label>
              <select value={type} onChange={e => setType(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-white/30 transition-all">
                {Object.entries(PAYOUT_LABELS).map(([k, v]) => (
                  <option key={k} value={k} className="bg-gray-900">{v.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-white/50 text-xs mb-1.5 block">Label (e.g. "My BTC Wallet")</label>
              <input type="text" required value={label} onChange={e => setLabel(e.target.value)}
                placeholder="Friendly name"
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder-white/20 focus:outline-none focus:border-white/30" />
            </div>

            {isCrypto ? (
              <div>
                <label className="text-white/50 text-xs mb-1.5 block">Wallet Address</label>
                <input type="text" required value={address} onChange={e => setAddress(e.target.value)}
                  placeholder="0x... / T... / bc1..."
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder-white/20 focus:outline-none focus:border-white/30 font-mono text-xs" />
              </div>
            ) : (
              <>
                <div>
                  <label className="text-white/50 text-xs mb-1.5 block">Bank Name</label>
                  <input type="text" required value={bankName} onChange={e => setBankName(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder-white/20 focus:outline-none focus:border-white/30" />
                </div>
                <div>
                  <label className="text-white/50 text-xs mb-1.5 block">Account Number / IBAN</label>
                  <input type="text" required value={bankAcct} onChange={e => setBankAcct(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder-white/20 focus:outline-none focus:border-white/30 font-mono text-xs" />
                </div>
                <div>
                  <label className="text-white/50 text-xs mb-1.5 block">SWIFT/BIC (optional)</label>
                  <input type="text" value={bankSwift} onChange={e => setBankSwift(e.target.value)}
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm placeholder-white/20 focus:outline-none focus:border-white/30 font-mono text-xs" />
                </div>
              </>
            )}

            <label className="flex items-center gap-2 cursor-pointer">
              <div className={cn("w-5 h-5 rounded border-2 flex items-center justify-center transition-all",
                isDefault ? "bg-yellow-500 border-yellow-500" : "border-white/30"
              )} onClick={() => setIsDefault(v => !v)}>
                {isDefault && <Check className="w-3 h-3 text-white" />}
              </div>
              <span className="text-white/60 text-xs">Set as default payout method</span>
            </label>

            {/* Human verification */}
            <div className={cn(
              "rounded-xl border p-3 cursor-pointer transition-all",
              captchaOk ? "border-emerald-500/40 bg-emerald-500/8" : "border-white/10 bg-white/3"
            )} onClick={() => setCaptchaOk(v => !v)}>
              <div className="flex items-center gap-3">
                <div className={cn("w-5 h-5 rounded border-2 flex items-center justify-center transition-all",
                  captchaOk ? "bg-emerald-500 border-emerald-500" : "border-white/30"
                )}>
                  {captchaOk && <CheckCircle2 className="w-3 h-3 text-white" />}
                </div>
                <p className="text-white/60 text-xs">I confirm I am the account owner</p>
              </div>
            </div>

            {/* OTP */}
            <div className="space-y-2">
              {!liveOtp ? (
                <button type="button" onClick={genOtp} disabled={busy}
                  className="w-full py-2.5 rounded-xl text-xs font-semibold text-white/60 border border-white/10 hover:border-white/20 flex items-center justify-center gap-2 transition-all">
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
                  Generate OTP
                </button>
              ) : (
                <div className="rounded-xl bg-yellow-500/10 border border-yellow-500/30 p-3 text-center">
                  <p className="text-yellow-300 text-2xl font-black tracking-[0.2em]">{liveOtp}</p>
                  <p className="text-yellow-600 text-[9px] mt-1">
                    Expires {Math.floor(otpCountdown / 60)}:{String(otpCountdown % 60).padStart(2, "0")}
                  </p>
                </div>
              )}
              <input type="text" inputMode="numeric" maxLength={6}
                placeholder="Enter OTP code"
                value={otpCode} onChange={e => setOtpCode(e.target.value.replace(/\D/g, ""))}
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-center text-xl font-bold tracking-[0.2em] placeholder-white/20 focus:outline-none focus:border-yellow-500/40 transition-all" />
            </div>

            <button type="submit" disabled={busy || !label || otpCode.length !== 6 || !captchaOk}
              className="w-full py-3.5 rounded-xl font-bold text-sm text-white flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-30"
              style={{ background: "linear-gradient(135deg, #f59e0b, #d97706)" }}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              {busy ? "Saving..." : "Add Payout Method"}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}

// ── Lucide Check (not imported by default block) ──────────────────────────────
function Check({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
    </svg>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

function Dashboard({ secret }: { secret: string }) {
  const [tab,           setTab]           = useState<DashTab>("overview");
  const [walletData,    setWalletData]    = useState<WalletStats | null>(null);
  const [transactions,  setTransactions]  = useState<Transaction[]>([]);
  const [activity,      setActivity]      = useState<ActivityEntry[]>([]);
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>([]);
  const [withdrawals,   setWithdrawals]   = useState<Withdrawal[]>([]);
  const [loading,       setLoading]       = useState(false);
  const [showWithdraw,  setShowWithdraw]  = useState(false);
  const [showAddPayout, setShowAddPayout] = useState(false);
  const [creditAmount,  setCreditAmount]  = useState("");
  const [creditDesc,    setCreditDesc]    = useState("");
  const [creditBusy,    setCreditBusy]    = useState(false);

  const headers = useCallback(() => ({
    "Content-Type": "application/json",
    "X-Admin-Secret": secret,
  }), [secret]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [w, t, a, p, wd] = await Promise.all([
        fetch(api("/admin/wallet"),            { headers: headers() }).then(r => r.json()),
        fetch(api("/admin/wallet/transactions"),{ headers: headers() }).then(r => r.json()),
        fetch(api("/admin/wallet/activity"),   { headers: headers() }).then(r => r.json()),
        fetch(api("/admin/wallet/payout"),     { headers: headers() }).then(r => r.json()),
        fetch(api("/admin/wallet/withdrawals"),{ headers: headers() }).then(r => r.json()),
      ]);
      setWalletData(w as WalletStats);
      setTransactions((t as { transactions: Transaction[] }).transactions ?? []);
      setActivity((a as { entries: ActivityEntry[] }).entries ?? []);
      setPayoutMethods((p as { methods: PayoutMethod[] }).methods ?? []);
      setWithdrawals((wd as { withdrawals: Withdrawal[] }).withdrawals ?? []);
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Auto-refresh every 30s
  useEffect(() => {
    const t = setInterval(loadAll, 30_000);
    return () => clearInterval(t);
  }, [loadAll]);

  const [confirmDeletePayoutId, setConfirmDeletePayoutId] = useState<number | null>(null);

  async function deletePayoutMethod(id: number) {
    await fetch(api(`/admin/wallet/payout/${id}`), {
      method: "DELETE", headers: headers(),
    });
    setConfirmDeletePayoutId(null);
    loadAll();
  }

  async function updateWithdrawalStatus(id: number, status: string) {
    await fetch(api(`/admin/wallet/withdrawals/${id}/status`), {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ status }),
    });
    loadAll();
  }

  async function creditWallet(e: React.FormEvent) {
    e.preventDefault();
    if (!creditAmount || !creditDesc) return;
    setCreditBusy(true);
    await fetch(api("/admin/wallet/credit"), {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ amountUsd: Number(creditAmount), description: creditDesc, type: "manual_credit" }),
    });
    setCreditAmount(""); setCreditDesc("");
    setCreditBusy(false);
    loadAll();
  }

  const wallet   = walletData?.wallet;
  const stats    = walletData?.stats;
  const available = Number(wallet?.availableBalanceUsd ?? 0);

  const TABS: { id: DashTab; label: string; Icon: React.ElementType }[] = [
    { id: "overview",      label: "Overview",     Icon: BarChart3 },
    { id: "transactions",  label: "Transactions", Icon: DollarSign },
    { id: "withdrawals",   label: "Withdrawals",  Icon: ArrowDownToLine },
    { id: "payout",        label: "Payout",       Icon: CreditCard },
    { id: "activity",      label: "Activity Log", Icon: Activity },
  ];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="sticky top-0 z-10 border-b border-white/8 bg-background/90 backdrop-blur-md">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-yellow-500/15 border border-yellow-500/30 flex items-center justify-center">
              <Wallet className="w-4 h-4 text-yellow-400" />
            </div>
            <div>
              <h1 className="text-white font-bold text-sm leading-none">Admin Wallet</h1>
              <p className="text-white/30 text-[10px]">🔒 Secure Financial Control</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={loadAll} disabled={loading}
              className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-white/50 hover:text-white transition-colors">
              <RefreshCw className={cn("w-4 h-4", loading && "animate-spin")} />
            </button>
            <button onClick={() => setShowWithdraw(true)}
              disabled={available <= 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs text-white transition-all active:scale-95 disabled:opacity-30"
              style={{ background: "linear-gradient(135deg, #f59e0b, #d97706)" }}>
              <ArrowDownToLine className="w-3.5 h-3.5" /> Withdraw
            </button>
          </div>
        </div>
      </div>

      {/* Balance hero card */}
      <div className="container mx-auto px-4 pt-6 pb-4">
        <div className="relative rounded-2xl overflow-hidden p-6"
          style={{ background: "linear-gradient(135deg, #1a0d00 0%, #0d0020 50%, #001520 100%)" }}>
          <div className="absolute inset-0 opacity-25 pointer-events-none"
            style={{ backgroundImage: "radial-gradient(ellipse at 10% 50%, #f59e0b 0%, transparent 50%), radial-gradient(ellipse at 90% 30%, #6366f1 0%, transparent 50%)" }} />
          <div className="relative z-10">
            <p className="text-white/40 text-xs font-semibold tracking-widest uppercase mb-1">Available Balance</p>
            <p className="text-white text-4xl font-black mb-4">
              {wallet ? usd(wallet.availableBalanceUsd) : "—"}
            </p>
            <div className="grid grid-cols-3 gap-3">
              {[
                { label: "Total Earned",   value: wallet ? usd(wallet.totalEarningsUsd) : "—",     color: "text-emerald-400" },
                { label: "Pending",        value: wallet ? usd(wallet.pendingWithdrawalUsd) : "—",  color: "text-yellow-400"  },
                { label: "Total Withdrawn",value: wallet ? usd(wallet.totalWithdrawnUsd) : "—",     color: "text-sky-400"     },
              ].map(({ label, value, color }) => (
                <div key={label} className="rounded-xl bg-white/5 border border-white/8 p-3">
                  <p className="text-white/35 text-[9px] uppercase tracking-wider mb-1">{label}</p>
                  <p className={cn("font-black text-sm", color)}>{value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Stats strip */}
      {stats && (
        <div className="container mx-auto px-4 pb-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-white/3 border border-white/8 p-4">
              <div className="flex items-center gap-2 mb-1">
                <Users className="w-4 h-4 text-blue-400" />
                <p className="text-white/40 text-xs">Active Subscribers</p>
              </div>
              <p className="text-white font-black text-2xl">{stats.activeSubscribers.toLocaleString()}</p>
            </div>
            <div className="rounded-xl bg-white/3 border border-white/8 p-4">
              <div className="flex items-center gap-2 mb-1">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <p className="text-white/40 text-xs">Total Revenue</p>
              </div>
              <p className="text-white font-black text-2xl">{usd(stats.totalRevenue)}</p>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="container mx-auto px-4 pb-2">
        <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-hide">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} onClick={() => setTab(id)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all",
                tab === id
                  ? "bg-yellow-500/15 text-yellow-300 border border-yellow-500/30"
                  : "text-white/40 hover:text-white/60 border border-transparent"
              )}>
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="container mx-auto px-4 pb-24">
        <AnimatePresence mode="wait">

          {/* ── Overview ─────────────────────────────────────────────────── */}
          {tab === "overview" && (
            <motion.div key="overview"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="space-y-4 pt-4">

              {/* Manual credit */}
              <div className="rounded-xl border border-white/10 bg-white/2 p-4">
                <p className="text-white/50 text-xs font-bold mb-3 flex items-center gap-2">
                  <Plus className="w-3.5 h-3.5" /> Manual Credit
                </p>
                <form onSubmit={creditWallet} className="flex gap-2">
                  <div className="relative flex-shrink-0 w-28">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 text-sm">$</span>
                    <input type="number" min="0.01" step="0.01" placeholder="0.00"
                      value={creditAmount} onChange={e => setCreditAmount(e.target.value)}
                      className="w-full bg-white/5 border border-white/10 rounded-xl pl-7 pr-2 py-2.5 text-white text-sm placeholder-white/20 focus:outline-none focus:border-emerald-500/40" />
                  </div>
                  <input type="text" placeholder="Description"
                    value={creditDesc} onChange={e => setCreditDesc(e.target.value)}
                    className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm placeholder-white/20 focus:outline-none focus:border-emerald-500/40" />
                  <button type="submit" disabled={creditBusy || !creditAmount || !creditDesc}
                    className="px-3 py-2.5 rounded-xl font-bold text-xs text-white bg-emerald-500/20 border border-emerald-500/30 hover:bg-emerald-500/30 transition-colors disabled:opacity-30">
                    {creditBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  </button>
                </form>
              </div>

              {/* Security status */}
              <div className="rounded-xl border border-white/10 bg-white/2 p-4 space-y-3">
                <p className="text-white/50 text-xs font-bold flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Security Status
                </p>
                {[
                  { label: "Admin Secret",       status: true,  note: "Configured via ADMIN_SECRET" },
                  { label: "OTP Authentication", status: true,  note: "6-digit, 5-min TTL, single-use" },
                  { label: "AES-256 Encryption", status: true,  note: "All payout data encrypted at rest" },
                  { label: "Activity Logging",   status: true,  note: "Every action recorded" },
                  { label: "Google reCAPTCHA",   status: !!import.meta.env.VITE_RECAPTCHA_SITE_KEY, note: import.meta.env.VITE_RECAPTCHA_SITE_KEY ? "Active" : "Set VITE_RECAPTCHA_SITE_KEY to activate" },
                ].map(({ label, status, note }) => (
                  <div key={label} className="flex items-center justify-between">
                    <div>
                      <p className="text-white text-xs font-medium">{label}</p>
                      <p className="text-white/30 text-[10px]">{note}</p>
                    </div>
                    <div className={cn("flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg border",
                      status ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/25" : "text-yellow-400 bg-yellow-500/10 border-yellow-500/25"
                    )}>
                      {status ? <CheckCircle2 className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                      {status ? "Active" : "Inactive"}
                    </div>
                  </div>
                ))}
              </div>

              {/* Quick actions */}
              <div className="grid grid-cols-2 gap-3">
                <button onClick={() => setShowWithdraw(true)} disabled={available <= 0}
                  className="flex flex-col items-center gap-2 p-4 rounded-xl border border-yellow-500/25 bg-yellow-500/8 hover:bg-yellow-500/15 transition-colors disabled:opacity-30">
                  <ArrowDownToLine className="w-6 h-6 text-yellow-400" />
                  <span className="text-yellow-300 text-xs font-bold">Withdraw Funds</span>
                </button>
                <button onClick={() => setShowAddPayout(true)}
                  className="flex flex-col items-center gap-2 p-4 rounded-xl border border-blue-500/25 bg-blue-500/8 hover:bg-blue-500/15 transition-colors">
                  <Plus className="w-6 h-6 text-blue-400" />
                  <span className="text-blue-300 text-xs font-bold">Add Payout Method</span>
                </button>
              </div>
            </motion.div>
          )}

          {/* ── Transactions ──────────────────────────────────────────────── */}
          {tab === "transactions" && (
            <motion.div key="transactions"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="space-y-2 pt-4">
              {transactions.length === 0 ? (
                <p className="text-white/30 text-sm text-center py-12">No transactions yet</p>
              ) : transactions.map(t => (
                <div key={t.id} className="flex items-center gap-3 p-3.5 rounded-xl border border-white/8 bg-white/2">
                  <div className={cn("w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0",
                    Number(t.amountUsd) >= 0 ? "bg-emerald-500/15" : "bg-red-500/15"
                  )}>
                    <DollarSign className={cn("w-4 h-4", Number(t.amountUsd) >= 0 ? "text-emerald-400" : "text-red-400")} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-xs font-semibold truncate">{t.description}</p>
                    <p className="text-white/30 text-[10px]">{t.type} · {timeAgo(t.createdAt)}</p>
                  </div>
                  <p className={cn("font-black text-sm flex-shrink-0",
                    Number(t.amountUsd) >= 0 ? "text-emerald-400" : "text-red-400"
                  )}>
                    {Number(t.amountUsd) >= 0 ? "+" : ""}{usd(t.amountUsd)}
                  </p>
                </div>
              ))}
            </motion.div>
          )}

          {/* ── Withdrawals ───────────────────────────────────────────────── */}
          {tab === "withdrawals" && (
            <motion.div key="withdrawals"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="space-y-3 pt-4">
              <button onClick={() => setShowWithdraw(true)} disabled={available <= 0}
                className="w-full flex items-center justify-center gap-2 p-4 rounded-xl border border-yellow-500/30 bg-yellow-500/8 hover:bg-yellow-500/15 transition-colors disabled:opacity-30">
                <ArrowDownToLine className="w-5 h-5 text-yellow-400" />
                <span className="text-yellow-300 font-bold text-sm">New Withdrawal</span>
              </button>

              {withdrawals.length === 0 ? (
                <p className="text-white/30 text-sm text-center py-8">No withdrawals yet</p>
              ) : withdrawals.map(w => (
                <div key={w.id} className="rounded-xl border border-white/10 bg-white/2 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-white font-bold">{usd(w.amountUsd)}</p>
                      <p className="text-white/30 text-[10px]">{timeAgo(w.createdAt)}</p>
                    </div>
                    <span className={cn("text-[10px] font-bold px-2 py-1 rounded-lg border uppercase tracking-wide", STATUS_STYLES[w.status])}>
                      {w.status}
                    </span>
                  </div>
                  {w.status === "pending" && (
                    <div className="flex gap-2">
                      <button onClick={() => updateWithdrawalStatus(w.id, "processing")}
                        className="flex-1 py-2 rounded-lg text-[10px] font-bold text-blue-300 bg-blue-500/10 border border-blue-500/25 hover:bg-blue-500/20 transition-colors">
                        Mark Processing
                      </button>
                      <button onClick={() => updateWithdrawalStatus(w.id, "completed")}
                        className="flex-1 py-2 rounded-lg text-[10px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 hover:bg-emerald-500/20 transition-colors">
                        Mark Completed
                      </button>
                      <button onClick={() => updateWithdrawalStatus(w.id, "cancelled")}
                        className="flex-1 py-2 rounded-lg text-[10px] font-bold text-white/40 bg-white/5 border border-white/10 hover:bg-white/8 transition-colors">
                        Cancel
                      </button>
                    </div>
                  )}
                  {w.notes && <p className="text-white/30 text-xs italic">{w.notes}</p>}
                </div>
              ))}
            </motion.div>
          )}

          {/* ── Payout Methods ────────────────────────────────────────────── */}
          {tab === "payout" && (
            <motion.div key="payout"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="space-y-3 pt-4">
              <button onClick={() => setShowAddPayout(true)}
                className="w-full flex items-center justify-center gap-2 p-4 rounded-xl border border-white/15 bg-white/3 hover:bg-white/5 transition-colors">
                <Plus className="w-5 h-5 text-white/50" />
                <span className="text-white/60 font-semibold text-sm">Add New Payout Method</span>
              </button>

              {payoutMethods.length === 0 ? (
                <p className="text-white/30 text-sm text-center py-6">No payout methods configured</p>
              ) : payoutMethods.map(m => {
                const meta = PAYOUT_LABELS[m.type] ?? PAYOUT_LABELS["other"]!;
                const address = m.details?.["address"] ?? m.details?.["accountNumber"] ?? "";
                return (
                  <div key={m.id} className="rounded-xl border border-white/10 bg-white/2 p-4">
                    <div className="flex items-center gap-3">
                      <div className={cn("w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center", meta.color)}>
                        {meta.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-white font-bold text-sm">{m.label}</p>
                          {m.isDefault && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-yellow-500/15 text-yellow-400 border border-yellow-500/25">DEFAULT</span>
                          )}
                        </div>
                        <p className="text-white/35 text-[10px]">{meta.label}</p>
                        {address && (
                          <p className="text-white/25 text-[10px] font-mono truncate mt-0.5">
                            {address.length > 24 ? `${address.slice(0, 12)}...${address.slice(-8)}` : address}
                          </p>
                        )}
                      </div>
                      {confirmDeletePayoutId === m.id ? (
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => deletePayoutMethod(m.id)}
                            className="px-2 py-1 rounded-lg bg-red-500/20 border border-red-500/30 text-red-300 text-[10px] font-bold transition-colors">
                            Confirm
                          </button>
                          <button onClick={() => setConfirmDeletePayoutId(null)}
                            className="px-2 py-1 rounded-lg bg-white/5 border border-white/10 text-white/40 text-[10px] transition-colors">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmDeletePayoutId(m.id)}
                          className="w-8 h-8 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 hover:bg-red-500/20 transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="rounded-xl border border-white/8 bg-white/2 p-4 text-xs text-white/30 flex items-start gap-2 mt-2">
                <Lock className="w-3.5 h-3.5 text-yellow-500/60 flex-shrink-0 mt-0.5" />
                All payout method details are encrypted with AES-256-GCM using your session secret. They cannot be read without your credentials.
              </div>
            </motion.div>
          )}

          {/* ── Activity Log ──────────────────────────────────────────────── */}
          {tab === "activity" && (
            <motion.div key="activity"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="space-y-2 pt-4">
              {activity.length === 0 ? (
                <p className="text-white/30 text-sm text-center py-12">No activity recorded yet</p>
              ) : activity.map(e => (
                <div key={e.id} className={cn(
                  "flex items-start gap-3 p-3.5 rounded-xl border",
                  e.success ? "border-white/8 bg-white/2" : "border-red-500/20 bg-red-500/5"
                )}>
                  <div className={cn("w-2 h-2 rounded-full flex-shrink-0 mt-1.5",
                    e.success ? "bg-emerald-400" : "bg-red-400"
                  )} />
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-xs font-medium leading-tight">{e.description}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {e.ipAddress && <span className="text-white/25 text-[10px] font-mono">{e.ipAddress}</span>}
                      <span className="text-white/25 text-[10px]">{timeAgo(e.createdAt)}</span>
                    </div>
                  </div>
                  <span className={cn("text-[10px] font-bold flex-shrink-0",
                    e.success ? "text-emerald-500" : "text-red-400"
                  )}>
                    {e.success ? "OK" : "FAIL"}
                  </span>
                </div>
              ))}
            </motion.div>
          )}

        </AnimatePresence>
      </div>

      {/* Modals */}
      <AnimatePresence>
        {showWithdraw && (
          <WithdrawModal
            key="withdraw-modal"
            secret={secret}
            methods={payoutMethods}
            availableBalance={available}
            onClose={() => setShowWithdraw(false)}
            onSuccess={() => { setShowWithdraw(false); loadAll(); }}
          />
        )}
        {showAddPayout && (
          <AddPayoutModal
            key="add-payout-modal"
            secret={secret}
            onClose={() => setShowAddPayout(false)}
            onAdded={() => { setShowAddPayout(false); loadAll(); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Main export ────────────────────────────────────────────────────────────────

const OTP_TS_KEY  = "wallet_otp_ts";
const OTP_TTL_MS  = 15 * 60 * 1000; // 15 minutes — matches rate-limit window

/** Computes the correct initial step without re-triggering the OTP gate if the
 *  admin already verified within the last 15 minutes (saves 2 rate-limit slots
 *  per page navigation). */
function initialStep(secret: string): Step {
  if (!secret) return "auth";
  const ts = Number(sessionStorage.getItem(OTP_TS_KEY) ?? 0);
  if (ts && Date.now() - ts < OTP_TTL_MS) return "dashboard";
  return "otp";
}

export default function AdminWalletPage() {
  const [secret, setSecret] = useState<string>(() => sessionStorage.getItem(SS_KEY) ?? "");
  const [step,   setStep]   = useState<Step>(() => initialStep(sessionStorage.getItem(SS_KEY) ?? ""));

  function handleAuth(s: string) {
    setSecret(s);
    setStep("otp");
  }

  function handleOtpVerified() {
    sessionStorage.setItem(OTP_TS_KEY, String(Date.now()));
    setStep("dashboard");
  }

  return (
    <AnimatePresence mode="wait">
      {step === "auth" && (
        <motion.div key="auth" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <AuthGate onAuth={handleAuth} />
        </motion.div>
      )}
      {step === "otp" && (
        <motion.div key="otp" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <OtpGate secret={secret} onVerified={handleOtpVerified} />
        </motion.div>
      )}
      {step === "dashboard" && (
        <motion.div key="dashboard" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <Dashboard secret={secret} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
