/**
 * AdMobContext — global ad orchestration for video-switch interstitials.
 *
 * Provides `interceptNavigation(href)` so any VideoCard can request a page
 * change through the AdMob gate. The context owns all the overlay state and
 * renders the Pre-Warning → Interstitial sequence, then performs the navigation.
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

type AdPhase = "idle" | "warning" | "ad";

interface AdMobContextValue {
  /**
   * Call this instead of navigating directly.
   * If the AdMob policy says we can show an ad, the context will run the
   * pre-warning → interstitial flow and then navigate.
   * If no ad is due, it navigates immediately.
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

  const interceptNavigation = useCallback(
    (href: string) => {
      if (adMobManager.shouldShowSwitchAd()) {
        setPendingHref(href);
        setCreative(pickAdCreative());
        setPhase("warning");
      } else {
        navigate(href);
      }
    },
    [navigate]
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
