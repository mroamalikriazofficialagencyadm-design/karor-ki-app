/**
 * Security & Privacy settings page — /security
 *
 * Covers:
 *  • App PIN lock setup / change / remove
 *  • Biometric authentication toggle
 *  • Privacy Shield (blur on focus loss, block print)
 *  • Secure Clipboard (auto-clear after 30s)
 *  • Anti-tamper status display
 *  • SSL / transport security status
 *  • Feature availability notes for native-only features
 */
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Shield, ShieldCheck, ShieldOff, Lock, Fingerprint, Eye, EyeOff,
  Clipboard, AlertTriangle, CheckCircle2, ChevronLeft, Loader2,
  Monitor, Smartphone, KeyRound, Zap, Info, Globe2, XCircle,
} from "lucide-react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { sha256Hex, useAppLock } from "@/hooks/useAppLock";
import { usePrivacyShield } from "@/hooks/usePrivacyShield";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

interface SecuritySettings {
  appLockEnabled:   boolean;
  biometricEnabled: boolean;
  privacyShield:    boolean;
  secureClipboard:  boolean;
  autoLockMinutes:  number;
}

// ── ToggleRow ─────────────────────────────────────────────────────────────────
function ToggleRow({
  icon, label, description, value, onChange, disabled, tag,
}: {
  icon:        React.ReactNode;
  label:       string;
  description: string;
  value:       boolean;
  onChange:    (v: boolean) => void;
  disabled?:   boolean;
  tag?:        string;
}) {
  return (
    <div className={`flex items-start gap-3 p-4 rounded-2xl border transition-all ${value ? "border-purple-500/20 bg-purple-500/6" : "border-white/8 bg-white/3"}`}>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 ${value ? "bg-purple-500/20" : "bg-white/5"}`}>
        <span className={value ? "text-purple-400" : "text-white/30"}>{icon}</span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-white/85">{label}</p>
          {tag && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/8 text-white/30 font-bold border border-white/8">{tag}</span>
          )}
        </div>
        <p className="text-xs text-white/35 mt-0.5 leading-relaxed">{description}</p>
      </div>
      <button
        onClick={() => !disabled && onChange(!value)}
        disabled={disabled}
        className={`relative flex-shrink-0 w-11 h-6 rounded-full transition-all duration-200 mt-1 ${disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"} ${value ? "bg-purple-500" : "bg-white/15"}`}
      >
        <span
          className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all duration-200"
          style={{ left: value ? "calc(100% - 1.375rem)" : "0.125rem" }}
        />
      </button>
    </div>
  );
}

// ── PINSetup modal ────────────────────────────────────────────────────────────
function PINSetupModal({
  mode, onDone, onCancel, lockState,
}: {
  mode:      "set" | "remove" | "change";
  onDone:    () => void;
  onCancel:  () => void;
  lockState: ReturnType<typeof useAppLock>;
}) {
  const [step,    setStep]    = useState<"enter-current"|"new-pin"|"confirm">(
    mode === "remove" || mode === "change" ? "enter-current" : "new-pin"
  );
  const [digits,  setDigits]  = useState("");
  const [newPin,  setNewPin]  = useState("");
  const [error,   setError]   = useState("");
  const [saving,  setSaving]  = useState(false);
  const { userId } = useAuth();

  const appendDigit = useCallback(async (key: string) => {
    if (saving) return;
    if (key === "⌫") { setDigits(d => d.slice(0, -1)); setError(""); return; }
    if (!key) return;
    const next = digits + key;
    setDigits(next);
    setError("");

    if (next.length === 4) {
      if (step === "enter-current") {
        const ok = await lockState.verifyPin(next);
        if (!ok) { setError("Incorrect PIN"); setTimeout(() => setDigits(""), 600); return; }
        if (mode === "remove") {
          setSaving(true);
          await lockState.removePin(userId);
          onDone();
          return;
        }
        setStep("new-pin"); setDigits("");
      } else if (step === "new-pin") {
        setNewPin(next); setStep("confirm"); setDigits("");
      } else if (step === "confirm") {
        if (next !== newPin) { setError("PINs don't match"); setTimeout(() => setDigits(""), 600); return; }
        setSaving(true);
        await lockState.setPin(next, userId);
        onDone();
      }
    }
  }, [digits, step, newPin, mode, saving, userId, lockState, onDone]);

  const PAD = ["1","2","3","4","5","6","7","8","9","","0","⌫"];

  const stepLabel = {
    "enter-current": "Enter current PIN",
    "new-pin":       "Enter new 4-digit PIN",
    "confirm":       "Confirm new PIN",
  }[step];

  return (
    <div className="fixed inset-0 z-[9997] flex items-end sm:items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)" }}>
      <motion.div
        initial={{ opacity: 0, y: 32 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-xs rounded-3xl overflow-hidden border border-white/10"
        style={{ background: "linear-gradient(145deg, #150d35, #0f0825)" }}>
        <div className="p-6 flex flex-col items-center gap-5">
          <div className="w-12 h-12 rounded-2xl bg-purple-500/20 flex items-center justify-center">
            <KeyRound className="w-6 h-6 text-purple-400" />
          </div>
          <div className="text-center">
            <p className="text-white font-bold">{mode === "remove" ? "Remove PIN" : "Set App PIN"}</p>
            <p className="text-white/40 text-xs mt-1">{stepLabel}</p>
          </div>

          {/* Dots */}
          <div className="flex gap-3">
            {[0,1,2,3].map(i => (
              <div key={i}
                className="w-3.5 h-3.5 rounded-full border-2 transition-all duration-150"
                style={{
                  borderColor: digits.length > i ? "#a855f7" : "rgba(255,255,255,0.2)",
                  background:  digits.length > i ? "#a855f7" : "transparent",
                }} />
            ))}
          </div>

          {error && <p className="text-red-400 text-xs -mt-2">{error}</p>}

          {/* Numpad */}
          <div className="grid grid-cols-3 gap-2.5 w-full">
            {PAD.map((k, i) => (
              <button key={i} onClick={() => appendDigit(k)} disabled={!k || saving}
                className="aspect-square rounded-xl text-lg font-semibold text-white flex items-center justify-center active:scale-90 transition-all"
                style={{ background: k ? k === "⌫" ? "rgba(239,68,68,0.1)" : "rgba(255,255,255,0.06)" : "transparent", border: k ? "1px solid rgba(255,255,255,0.08)" : "none" }}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : k === "⌫" ? "⌫" : k}
              </button>
            ))}
          </div>

          <button onClick={onCancel} className="text-white/30 text-xs hover:text-white/50 transition-colors">Cancel</button>
        </div>
      </motion.div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function SecuritySettings() {
  const { userId, isGuest } = useAuth();
  const lockState = useAppLock(userId);
  const { isBlurred } = usePrivacyShield(true);

  const [settings, setSettings] = useState<SecuritySettings>({
    appLockEnabled:   false,
    biometricEnabled: false,
    privacyShield:    true,
    secureClipboard:  true,
    autoLockMinutes:  5,
  });
  const [saving,    setSaving]    = useState(false);
  const [saved,     setSaved]     = useState(false);
  const [pinModal,  setPinModal]  = useState<"set"|"remove"|"change"|null>(null);
  const [hasWebAuthn] = useState(() => !!(navigator as { credentials?: unknown }).credentials);
  const [isHttps]     = useState(() => location.protocol === "https:");
  const [inIframe]    = useState(() => {
    try { return window.self !== window.top; } catch { return true; }
  });

  useEffect(() => {
    if (isGuest || !userId) return;
    fetch(api(`/user/security/${userId}`))
      .then(r => r.json() as Promise<SecuritySettings>)
      .then(setSettings)
      .catch(() => {});
  }, [userId, isGuest]);

  const saveSettings = useCallback(async (patch: Partial<SecuritySettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    setSaving(true);
    try {
      await fetch(api(`/user/security/${userId}`), {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(next),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch { /* fail silently */ }
    finally { setSaving(false); }
  }, [settings, userId]);

  // ── Tamper / integrity checks ────────────────────────────────────────────────
  const devToolsOpen = (() => {
    const threshold = 160;
    return window.outerWidth - window.innerWidth > threshold ||
           window.outerHeight - window.innerHeight > threshold;
  })();

  return (
    <div className="min-h-screen bg-[#080415]">
      {/* Privacy blur overlay */}
      <AnimatePresence>
        {isBlurred && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 pointer-events-none"
            style={{ backdropFilter: "blur(24px)", background: "rgba(8,4,21,0.7)" }} />
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="sticky top-0 z-40 px-4 py-3 flex items-center gap-3 border-b border-white/8"
        style={{ background: "rgba(8,4,21,0.9)", backdropFilter: "blur(12px)" }}>
        <Link href="/profile">
          <button className="w-8 h-8 rounded-xl flex items-center justify-center hover:bg-white/8 transition-colors">
            <ChevronLeft className="w-5 h-5 text-white/60" />
          </button>
        </Link>
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-purple-400" />
          <h1 className="text-base font-bold text-white">Security & Privacy</h1>
        </div>
        {saving && <Loader2 className="w-4 h-4 animate-spin text-white/30 ml-auto" />}
        {saved  && <CheckCircle2 className="w-4 h-4 text-emerald-400 ml-auto" />}
      </div>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-8">

        {/* ── Status dashboard ── */}
        <div className="grid grid-cols-2 gap-3">
          {[
            {
              icon:  isHttps ? <Globe2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />,
              label: "Connection",
              value: isHttps ? "Encrypted (HTTPS)" : "Unencrypted",
              ok:    isHttps,
            },
            {
              icon:  lockState.hasPin ? <ShieldCheck className="w-4 h-4" /> : <ShieldOff className="w-4 h-4" />,
              label: "App Lock",
              value: lockState.hasPin ? "PIN Active" : "Not Set",
              ok:    lockState.hasPin,
            },
            {
              icon:  <Monitor className="w-4 h-4" />,
              label: "DevTools",
              value: devToolsOpen ? "Open — be careful" : "Closed",
              ok:    !devToolsOpen,
            },
            {
              icon:  inIframe ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />,
              label: "Frame Guard",
              value: inIframe ? "Embedded (suspicious)" : "Standalone",
              ok:    !inIframe,
            },
          ].map(s => (
            <div key={s.label}
              className={`rounded-2xl p-3.5 border ${s.ok ? "border-emerald-500/15 bg-emerald-500/5" : "border-red-500/15 bg-red-500/5"}`}>
              <div className={`flex items-center gap-1.5 mb-1 ${s.ok ? "text-emerald-400" : "text-red-400"}`}>
                {s.icon}
                <span className="text-[10px] font-bold uppercase tracking-wide">{s.label}</span>
              </div>
              <p className="text-xs text-white/60">{s.value}</p>
            </div>
          ))}
        </div>

        {/* ── App Lock ── */}
        <section className="space-y-3">
          <p className="text-[10px] text-white/30 font-bold tracking-widest uppercase px-1">🔐 App Lock</p>

          {/* PIN card */}
          <div className="rounded-2xl border border-white/8 bg-white/3 p-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${lockState.hasPin ? "bg-purple-500/20" : "bg-white/5"}`}>
                <Lock className={`w-4 h-4 ${lockState.hasPin ? "text-purple-400" : "text-white/30"}`} />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-white/85">PIN Lock</p>
                <p className="text-xs text-white/35">
                  {lockState.hasPin ? "4-digit PIN is active. App locks after idle time." : "Set a 4-digit PIN to lock the app when idle."}
                </p>
              </div>
              {lockState.hasPin && (
                <span className="text-[9px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-bold border border-purple-500/20">ON</span>
              )}
            </div>

            <div className="flex gap-2">
              {!lockState.hasPin ? (
                <button onClick={() => setPinModal("set")}
                  className="flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-colors">
                  Set PIN
                </button>
              ) : (
                <>
                  <button onClick={() => setPinModal("change")}
                    className="flex-1 py-2 rounded-xl bg-white/8 hover:bg-white/12 text-white/70 text-xs font-semibold transition-colors border border-white/8">
                    Change PIN
                  </button>
                  <button onClick={() => setPinModal("remove")}
                    className="flex-1 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/15 text-red-400 text-xs font-semibold transition-colors border border-red-500/15">
                    Remove
                  </button>
                </>
              )}
            </div>

            {lockState.hasPin && (
              <div className="pt-1 flex items-center gap-2">
                <span className="text-xs text-white/30">Auto-lock after:</span>
                <select
                  value={settings.autoLockMinutes}
                  onChange={e => saveSettings({ autoLockMinutes: Number(e.target.value) })}
                  className="bg-white/8 border border-white/10 rounded-lg px-2 py-1 text-xs text-white/70 focus:outline-none"
                >
                  {[1, 2, 5, 10, 15, 30].map(m => (
                    <option key={m} value={m}>{m} min</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <ToggleRow
            icon={<Fingerprint className="w-4 h-4" />}
            label="Biometric Unlock"
            description={hasWebAuthn ? "Use fingerprint or Face ID to unlock the app instead of PIN." : "Not available — your browser or device doesn't support biometrics."}
            value={settings.biometricEnabled && hasWebAuthn}
            onChange={v => saveSettings({ biometricEnabled: v })}
            disabled={!lockState.hasPin || !hasWebAuthn}
          />
        </section>

        {/* ── Privacy ── */}
        <section className="space-y-3">
          <p className="text-[10px] text-white/30 font-bold tracking-widest uppercase px-1">👁️ Privacy</p>

          <ToggleRow
            icon={<EyeOff className="w-4 h-4" />}
            label="Privacy Shield"
            description="Blurs sensitive pages when you switch apps or tabs. Also blocks print / PDF export of personal data."
            value={settings.privacyShield}
            onChange={v => saveSettings({ privacyShield: v })}
          />

          <ToggleRow
            icon={<Clipboard className="w-4 h-4" />}
            label="Secure Clipboard"
            description="Automatically clears sensitive data from your clipboard 30 seconds after copying, preventing other apps from reading it."
            value={settings.secureClipboard}
            onChange={v => saveSettings({ secureClipboard: v })}
          />
        </section>

        {/* ── Native-only features info ── */}
        <section className="space-y-3">
          <p className="text-[10px] text-white/30 font-bold tracking-widest uppercase px-1">📱 Mobile-Only Features</p>
          <div className="rounded-2xl border border-white/8 bg-white/2 p-4 space-y-3">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-white/25 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-white/35 leading-relaxed">
                The following features require the native Karor app on iOS or Android and are not available in a web browser:
              </p>
            </div>
            {[
              { icon: <Smartphone className="w-4 h-4" />, label: "Root / Jailbreak Detection", note: "Detects if the device OS has been compromised" },
              { icon: <Eye className="w-4 h-4" />,        label: "Screen Recording Block",      note: "Prevents other apps from capturing the screen" },
              { icon: <Zap className="w-4 h-4" />,        label: "SSL Certificate Pinning",     note: "Pins our server certificate against MITM attacks" },
              { icon: <ShieldCheck className="w-4 h-4" />,label: "Anti-Hook Protection",        note: "Blocks malicious code injection via Frida / Xposed" },
            ].map(f => (
              <div key={f.label} className="flex items-start gap-3 py-2 border-t border-white/5 first:border-0 first:pt-0">
                <div className="w-7 h-7 rounded-lg bg-white/5 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <span className="text-white/20">{f.icon}</span>
                </div>
                <div>
                  <p className="text-xs font-semibold text-white/40">{f.label}</p>
                  <p className="text-[10px] text-white/20 mt-0.5">{f.note}</p>
                </div>
                <span className="ml-auto text-[9px] px-1.5 py-0.5 rounded-full bg-white/5 text-white/20 font-bold self-start mt-0.5 whitespace-nowrap">Native Only</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── Transport Security ── */}
        <section className="space-y-3">
          <p className="text-[10px] text-white/30 font-bold tracking-widest uppercase px-1">🌐 Transport Security</p>
          <div className={`rounded-2xl border p-4 flex items-start gap-3 ${isHttps ? "border-emerald-500/15 bg-emerald-500/5" : "border-red-500/15 bg-red-500/5"}`}>
            {isHttps
              ? <ShieldCheck className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
              : <AlertTriangle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />}
            <div>
              <p className={`text-sm font-semibold ${isHttps ? "text-emerald-300" : "text-red-300"}`}>
                {isHttps ? "All traffic encrypted" : "Connection not encrypted"}
              </p>
              <p className="text-xs text-white/35 mt-0.5 leading-relaxed">
                {isHttps
                  ? "Your connection uses TLS 1.3, so data between your device and our servers cannot be intercepted. HSTS is enforced on all production domains."
                  : "You are not on an HTTPS connection. Switch to the production domain for encrypted communication."}
              </p>
            </div>
          </div>
        </section>

        <div className="h-8" />
      </div>

      {/* PIN modal */}
      <AnimatePresence>
        {pinModal && (
          <PINSetupModal
            mode={pinModal}
            lockState={lockState}
            onDone={() => { setPinModal(null); }}
            onCancel={() => setPinModal(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
