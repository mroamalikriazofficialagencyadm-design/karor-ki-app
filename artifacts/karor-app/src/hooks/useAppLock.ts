/**
 * useAppLock — manages the app PIN/biometric lock state.
 *
 * The PIN hash is stored server-side (SHA-256 hex), never the raw PIN.
 * Lock is re-engaged after `autoLockMinutes` of inactivity.
 */
import { useState, useEffect, useCallback, useRef } from "react";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

// ── SHA-256 helper (Web Crypto API) ──────────────────────────────────────────
export async function sha256Hex(text: string): Promise<string> {
  const buf    = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface AppLockState {
  isLocked:       boolean;
  hasPin:         boolean;
  pinHash:        string | null;
  isLoading:      boolean;
  unlock:         () => void;
  lock:           () => void;
  setPin:         (pin: string, userId: string) => Promise<void>;
  removePin:      (userId: string) => Promise<void>;
  verifyPin:      (pin: string) => Promise<boolean>;
  tryBiometric:   () => Promise<boolean>;
}

export function useAppLock(userId: string | null, autoLockMinutes = 5): AppLockState {
  const [isLocked,  setIsLocked]  = useState(false);
  const [hasPin,    setHasPin]    = useState(false);
  const [pinHash,   setPinHash]   = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const timerRef                  = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load saved PIN hash from server on mount
  useEffect(() => {
    if (!userId) { setIsLoading(false); return; }
    setIsLoading(true);
    fetch(api(`/user/pin/${userId}`))
      .then(r => r.json() as Promise<{ hasPin: boolean; pinHash: string | null }>)
      .then(d => {
        setHasPin(d.hasPin);
        setPinHash(d.pinHash);
        if (d.hasPin) setIsLocked(true);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [userId]);

  // Inactivity timer — re-locks after configured idle period
  const resetTimer = useCallback(() => {
    if (!hasPin) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setIsLocked(true);
    }, autoLockMinutes * 60 * 1000);
  }, [hasPin, autoLockMinutes]);

  useEffect(() => {
    if (!hasPin) return;
    const events = ["mousemove", "keydown", "touchstart", "scroll", "click"];
    events.forEach(e => document.addEventListener(e, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      events.forEach(e => document.removeEventListener(e, resetTimer));
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [hasPin, resetTimer]);

  const unlock = useCallback(() => { setIsLocked(false); resetTimer(); }, [resetTimer]);
  const lock   = useCallback(() => { setIsLocked(true); },  []);

  const setPin = useCallback(async (pin: string, uid: string) => {
    const hash = await sha256Hex(pin);
    await fetch(api(`/user/pin/${uid}`), {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ pinHash: hash }),
    });
    setPinHash(hash);
    setHasPin(true);
    setIsLocked(false);
  }, []);

  const removePin = useCallback(async (uid: string) => {
    await fetch(api(`/user/pin/${uid}`), {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ pinHash: null }),
    });
    setPinHash(null);
    setHasPin(false);
    setIsLocked(false);
  }, []);

  const verifyPin = useCallback(async (pin: string): Promise<boolean> => {
    if (!pinHash) return false;
    const hash = await sha256Hex(pin);
    if (hash === pinHash) { unlock(); return true; }
    return false;
  }, [pinHash, unlock]);

  // WebAuthn biometric authentication
  const tryBiometric = useCallback(async (): Promise<boolean> => {
    try {
      if (!navigator.credentials) return false;
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const cred = await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId:        window.location.hostname,
          timeout:     60000,
          userVerification: "required",
        },
      });
      if (cred) { unlock(); return true; }
      return false;
    } catch {
      return false;
    }
  }, [unlock]);

  return { isLocked, hasPin, pinHash, isLoading, unlock, lock, setPin, removePin, verifyPin, tryBiometric };
}
