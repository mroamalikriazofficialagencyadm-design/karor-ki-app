/**
 * AdMobContext — global ad orchestration for video-switch interstitials.
 *
 * Provides `interceptNavigation(href)` so any VideoCard can request a page
 * change through the AdMob gate. The context owns all the overlay state and
 * renders the Pre-Warning → Interstitial sequence, then performs the navigation.
 *
 * Policy: VIP subscribers (hasAdFree = true) NEVER see interstitials.
 * Navigating to /vip, /legal, /login, /profile always bypasses ads.
 */
import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "wouter";
import { adMobManager, pickAdCreative, type AdCreative } from "@/lib/admob";
import { AdPreWarning } from "@/components/ads/AdPreWarning";
import { AdInterstitial } from "@/components/ads/AdInterstitial";
import { useSubscription } from "@/context/SubscriptionContext";

type AdPhase = "idle" | "warning" | "ad";

/** Paths that must never be gated by an ad (conversion-critical or policy-required). */
const AD_BYPASS_PATHS = ["/vip", "/legal", "/login", "/auth", "/profile", "/security", "/admin"];

interface AdMobContextValue {
  /**
   * Call this instead of navigating directly.
   * If the AdMob policy says we can show an ad, the context will run the
   * pre-warning → interstitial flow and then navigate.
   * If no ad is due, it navigates immediately.
   * VIP users and bypass paths skip ads entirely.
   */
  interceptNavigation: (href: string) => void;
}

const AdMobContext = createContext<AdMobContextValue | null>(null);

export function useAdMob() {
  const ctx = useContext(AdMobContext);
  if (!ctx) throw new Error("useAdMob must be used inside <AdMobProvider>");
  return ctx;
}

export function AdMobProvider({ children }: { children: ReactNode }) {
  const [, navigate] = useLocation();
  const [phase, setPhase] = useState<AdPhase>("idle");
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [creative, setCreative] = useState<AdCreative | null>(null);
  const { features } = useSubscription();

  const interceptNavigation = useCallback(
    (href: string) => {
      const isBypassPath = AD_BYPASS_PATHS.some(p => href === p || href.startsWith(p + "/") || href.startsWith(p + "?"));
      if (features.hasAdFree || isBypassPath) {
        navigate(href);
        return;
      }
      if (adMobManager.shouldShowSwitchAd()) {
        setPendingHref(href);
        setCreative(pickAdCreative());
        setPhase("warning");
      } else {
        navigate(href);
      }
    },
    [navigate, features.hasAdFree]
  );

  const handleWarningComplete = useCallback(() => {
    setPhase("ad");
  }, []);

  const handleAdComplete = useCallback(() => {
    adMobManager.recordSwitchAd();
    setPhase("idle");
    if (pendingHref) {
      navigate(pendingHref);
      setPendingHref(null);
    }
  }, [navigate, pendingHref]);

  return (
    <AdMobContext.Provider value={{ interceptNavigation }}>
      {children}

      {/* Pre-warning overlay — no pointer events inside (handled by AdPreWarning) */}
      {phase === "warning" && (
        <AdPreWarning onComplete={handleWarningComplete} />
      )}

      {/* Full-screen interstitial */}
      {phase === "ad" && creative && (
        <AdInterstitial
          creative={creative}
          trigger="video-switch"
          onComplete={handleAdComplete}
        />
      )}
    </AdMobContext.Provider>
  );
}
