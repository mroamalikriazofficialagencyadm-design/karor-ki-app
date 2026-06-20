/**
 * AppLock — PIN and/or biometric lock screen.
 *
 * Displayed whenever `isLocked` is true. The user must enter the correct
 * 4-digit PIN (or pass biometric) to unlock. Locks automatically after
 * configurable idle time via useAppLock.
 */
import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Lock, Fingerprint, Delete, ShieldCheck, Loader2 } from "lucide-react";
import type { AppLockState } from "@/hooks/useAppLock";

interface Props {
  lockState: AppLockState;
  children:  React.ReactNode;
}

const PAD = ["1","2","3","4","5","6","7","8","9","","0","⌫"];

export function AppLock({ lockState, children }: Props) {
  const { isLocked, hasPin, verifyPin, tryBiometric } = lockState;

  const [digits,    setDigits]    = useState("");
  const [error,     setError]     = useState("");
  const [checking,  setChecking]  = useState(false);
  const [bioChecking, setBioChecking] = useState(false);
  const [shake,     setShake]     = useState(false);

  const appendDigit = useCallback(async (key: string) => {
    if (checking) return;
    if (key === "⌫") { setDigits(d => d.slice(0, -1)); setError(""); return; }
    if (!key)        return;

    const next = digits + key;
    setDigits(next);
    setError("");

    if (next.length === 4) {
      setChecking(true);
      const ok = await verifyPin(next);
      setChecking(false);
      if (!ok) {
        setError("Incorrect PIN — try again");
        setShake(true);
        setTimeout(() => { setShake(false); setDigits(""); }, 700);
      }
    }
  }, [digits, checking, verifyPin]);

  const handleBiometric = useCallback(async () => {
    setBioChecking(true);
    await tryBiometric();
    setBioChecking(false);
  }, [tryBiometric]);

  if (!hasPin) return <>{children}</>;

  return (
    <>
      {/* Render children but keep them invisible while locked */}
      <div style={{ visibility: isLocked ? "hidden" : "visible", pointerEvents: isLocked ? "none" : "auto" }}>
        {children}
      </div>

      <AnimatePresence>
        {isLocked && (
          <motion.div
            key="app-lock"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9998] flex flex-col items-center justify-center"
            style={{ background: "linear-gradient(160deg, #0a0520 0%, #0f0030 60%, #110018 100%)" }}
          >
            {/* Background glow */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 rounded-full"
                style={{ background: "radial-gradient(circle, rgba(124,58,237,0.15) 0%, transparent 70%)" }} />
            </div>

            <div className="relative z-10 flex flex-col items-center gap-8 px-6 w-full max-w-xs">
              {/* Lock icon */}
              <motion.div
                animate={shake ? { x: [-8, 8, -6, 6, -4, 4, 0] } : {}}
                transition={{ duration: 0.5 }}
                className="flex flex-col items-center gap-3"
              >
                <div className="w-16 h-16 rounded-2xl flex items-center justify-center"
                  style={{ background: "linear-gradient(135deg, rgba(124,58,237,0.3), rgba(168,85,247,0.15))", boxShadow: "0 0 32px rgba(124,58,237,0.25)" }}>
                  <Lock className="w-8 h-8 text-purple-400" />
                </div>
                <div className="text-center">
                  <p className="text-white font-bold text-lg tracking-tight">App Locked</p>
                  <p className="text-white/35 text-xs mt-0.5">Enter your PIN to continue</p>
                </div>
              </motion.div>

              {/* PIN dots */}
              <div className="flex gap-4">
                {[0, 1, 2, 3].map(i => (
                  <motion.div
                    key={i}
                    animate={{ scale: digits.length > i ? 1.15 : 1 }}
                    transition={{ type: "spring", damping: 15 }}
                    className="w-4 h-4 rounded-full border-2 transition-colors duration-150"
                    style={{
                      borderColor: digits.length > i ? "#a855f7" : "rgba(255,255,255,0.2)",
                      background:  digits.length > i ? "#a855f7" : "transparent",
                      boxShadow:   digits.length > i ? "0 0 10px rgba(168,85,247,0.6)" : "none",
                    }}
                  />
                ))}
              </div>

              {/* Error */}
              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="text-red-400 text-xs font-medium -mt-4"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>

              {/* Numpad */}
              <div className="grid grid-cols-3 gap-3 w-full">
                {PAD.map((key, idx) => (
                  <button
                    key={idx}
                    onClick={() => appendDigit(key)}
                    disabled={!key || checking}
                    className="aspect-square rounded-2xl text-xl font-semibold text-white flex items-center justify-center transition-all duration-100 active:scale-90"
                    style={{
                      background: key
                        ? key === "⌫"
                          ? "rgba(239,68,68,0.1)"
                          : "rgba(255,255,255,0.06)"
                        : "transparent",
                      border:     key ? "1px solid rgba(255,255,255,0.08)" : "none",
                    }}
                  >
                    {key === "⌫"
                      ? <Delete className="w-5 h-5 text-red-400" />
                      : checking && digits.length === 4
                      ? <Loader2 className="w-4 h-4 animate-spin text-white/40" />
                      : key}
                  </button>
                ))}
              </div>

              {/* Biometric button */}
              <button
                onClick={handleBiometric}
                disabled={bioChecking}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-purple-500/20 bg-purple-500/8 text-purple-300 text-sm font-medium hover:bg-purple-500/15 transition-colors"
              >
                {bioChecking
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : <Fingerprint className="w-4 h-4" />}
                Use Biometrics
              </button>

              <div className="flex items-center gap-1.5 text-white/15 text-[10px]">
                <ShieldCheck className="w-3 h-3" />
                Protected by Malik Riaz Security
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
