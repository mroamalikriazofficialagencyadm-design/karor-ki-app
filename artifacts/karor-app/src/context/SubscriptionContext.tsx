/**
 * SubscriptionContext — VIP feature flags and subscription state.
 *
 * Reads the user's subscription status from the API on mount.
 * Provides `features` (free vs VIP capabilities) and `isVIP` to the whole app.
 *
 * Identity model:
 *   • Users are identified by a UUID persisted in localStorage ("malik_user_id").
 *   • On first visit, a random UUID is generated and stored.
 *   • No authentication is required for the demo; production deployments should
 *     replace getLocalUserId() with a real auth token.
 */
import {
  createContext, useContext, useEffect, useState, useCallback,
  type ReactNode,
} from "react";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SubscriptionFeatures {
  callMinutesPerDay:   number;        // Infinity for VIP
  videoQuality:        "SD" | "HD";
  hasVIPBadge:         boolean;
  hasPremiumChannels:  boolean;
  hasPrioritySupport:  boolean;
  hasAdFree:           boolean;
  maxGroupCallMembers: number;
  isVIP:               boolean;
}

const FREE_FEATURES: SubscriptionFeatures = {
  callMinutesPerDay:   5,
  videoQuality:        "SD",
  hasVIPBadge:         false,
  hasPremiumChannels:  false,
  hasPrioritySupport:  false,
  hasAdFree:           false,
  maxGroupCallMembers: 0,
  isVIP:               false,
};

const VIP_FEATURES: SubscriptionFeatures = {
  callMinutesPerDay:   Infinity,
  videoQuality:        "HD",
  hasVIPBadge:         true,
  hasPremiumChannels:  true,
  hasPrioritySupport:  true,
  hasAdFree:           true,
  maxGroupCallMembers: 8,
  isVIP:               true,
};

interface SubStatus {
  isVIP:     boolean;
  status:    "free" | "active" | "cancelled" | "expired";
  planId?:   string;
  expiresAt?: string;
}

interface SubscriptionCtx {
  features:    SubscriptionFeatures;
  subStatus:   SubStatus;
  isLoading:   boolean;
  userId:      string;
  displayName: string;
  setDisplayName: (name: string) => void;
  refreshStatus:  () => Promise<void>;
  needsVIP:       (feature: keyof SubscriptionFeatures) => boolean;
}

// ── Local identity helpers ────────────────────────────────────────────────────

function getLocalUserId(): string {
  let id = localStorage.getItem("malik_user_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("malik_user_id", id);
  }
  return id;
}

function getLocalDisplayName(): string {
  return localStorage.getItem("malik_display_name") ?? "";
}

// ── Context ───────────────────────────────────────────────────────────────────

const SubscriptionContext = createContext<SubscriptionCtx | null>(null);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const [userId]      = useState<string>(getLocalUserId);
  const [displayName, setDisplayNameState] = useState<string>(getLocalDisplayName);
  const [subStatus, setSubStatus] = useState<SubStatus>({ isVIP: false, status: "free" });
  const [isLoading, setIsLoading] = useState(true);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch(api(`/subscriptions/status?userId=${encodeURIComponent(userId)}`));
      if (res.ok) {
        const data = await res.json() as SubStatus;
        setSubStatus(data);
      }
    } catch {
      // Network error — keep current status
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  // Check subscription on mount (non-blocking)
  useEffect(() => { void refreshStatus(); }, [refreshStatus]);

  const setDisplayName = useCallback((name: string) => {
    const trimmed = name.trim().slice(0, 32);
    localStorage.setItem("malik_display_name", trimmed);
    setDisplayNameState(trimmed);
  }, []);

  const features = subStatus.isVIP ? VIP_FEATURES : FREE_FEATURES;

  const needsVIP = useCallback((feature: keyof SubscriptionFeatures): boolean => {
    return !subStatus.isVIP && FREE_FEATURES[feature] !== VIP_FEATURES[feature];
  }, [subStatus.isVIP]);

  return (
    <SubscriptionContext.Provider value={{
      features, subStatus, isLoading, userId, displayName,
      setDisplayName, refreshStatus, needsVIP,
    }}>
      {children}
    </SubscriptionContext.Provider>
  );
}

export function useSubscription(): SubscriptionCtx {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error("useSubscription must be used inside <SubscriptionProvider>");
  return ctx;
}
