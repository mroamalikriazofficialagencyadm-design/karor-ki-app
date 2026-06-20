/**
 * AppOpenAd — shown once per session when the app first loads.
 *
 * AdMob Policy compliance:
 *  - Shown ONLY on first launch / cold resume — never on internal navigation.
 *  - Non-interactive for the first 1 second (prevents accidental taps).
 *  - Clear "Advertisement" label always visible.
 *  - Skip button positioned bottom-right, well away from ad CTA (centre).
 *  - App content is NOT visible behind the overlay — no accidental content clicks.
 *
 * Session guard: uses sessionStorage so it only shows once per browser session.
 */
import { useEffect, useState, useCallback } from "react";
import { X } from "lucide-react";
import { APP_OPEN_SEC, AD_UNITS, pickAdCreative, type AdCreative } from "@/lib/admob";
import { useSubscription } from "@/context/SubscriptionContext";

/** Paths that suppress the App Open Ad (same list as AdMobContext bypass paths). */
const OPEN_AD_BYPASS_PATHS = ["/admin", "/login", "/auth", "/legal", "/vip", "/profile", "/security"];

const SESSION_KEY = "karor_app_open_shown";

export function AppOpenAd() {
  const [visible,     setVisible]     = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(APP_OPEN_SEC);
  const [canSkip,     setCanSkip]     = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [creative,    setCreative]    = useState<AdCreative | null>(null);
  const { features } = useSubscription();

  // Only show once per browser session — never on admin/auth/policy paths, never for VIP
  useEffect(() => {
    const path = window.location.pathname;
    const isExemptPath = OPEN_AD_BYPASS_PATHS.some(p => path === p || path.startsWith(p + "/"));
    if (sessionStorage.getItem(SESSION_KEY) || isExemptPath || features.hasAdFree) {
      sessionStorage.setItem(SESSION_KEY, "1");
      return;
    }
    sessionStorage.setItem(SESSION_KEY, "1");
    setCreative(pickAdCreative());
    setVisible(true);
  }, [features.hasAdFree]);

  // 1-second interaction guard (policy: no accidental taps on load)
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => setInteractive(true), 1_000);
    return () => clearTimeout(t);
  }, [visible]);

  // Countdown
  useEffect(() => {
    if (!visible || secondsLeft <= 0) return;
    const t = setInterval(() => {
      setSecondsLeft(s => {
        const next = s - 1;
        if (next <= 0) setCanSkip(true);
        return next;
      });
    }, 1_000);
    return () => clearInterval(t);
  }, [visible, secondsLeft]);

  const dismiss = useCallback(() => {
    if (canSkip && interactive) setVisible(false);
  }, [canSkip, interactive]);

  if (!visible || !creative) return null;

  const progress = ((APP_OPEN_SEC - secondsLeft) / APP_OPEN_SEC) * 100;

  return (
    <div
      className={`fixed inset-0 z-[10000] flex flex-col bg-gradient-to-br ${creative.bg}`}
      style={{ pointerEvents: interactive ? "auto" : "none" }}
      data-testid="ad-app-open"
      role="dialog"
      aria-label="App Open Advertisement"
    >
      {/* Ad label — always visible, top-left */}
      <div className="absolute top-4 left-4 px-2.5 py-1 rounded bg-black/60 border border-white/10 text-[10px] font-bold text-white/50 uppercase tracking-widest select-none">
        Advertisement
      </div>

      {/* Ad unit ID label — top-centre, small */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded bg-white/5 border border-white/8 text-[9px] text-white/25 font-mono select-none truncate max-w-[180px]">
        {AD_UNITS.APP_OPEN}
      </div>

      {/* Creative content — centre stage */}
      <div className="flex-1 flex flex-col items-center justify-center px-8 text-center relative">
        {/* Decorative blobs — purely visual, no interaction */}
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-white/5 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-white/5 blur-3xl pointer-events-none" />

        <p className={`text-xs font-bold uppercase tracking-[0.25em] ${creative.textAccent} mb-6`}>
          {creative.brand}
        </p>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-white leading-tight max-w-xl mb-4">
          {creative.headline}
        </h1>
        <p className="text-white/60 text-base sm:text-lg max-w-md mb-10">
          {creative.tagline}
        </p>

        {/*
         * CTA button — centred, at least 100 px from the skip button (bottom-right).
         * aria-label includes brand so screen readers announce it as an ad.
         */}
        <button
          className={`px-10 py-4 rounded-full ${creative.accent} text-white font-bold text-lg shadow-2xl transition-opacity`}
          aria-label={`${creative.brand}: ${creative.cta} — Advertisement`}
          data-testid="btn-app-open-cta"
        >
          {creative.cta}
        </button>
      </div>

      {/* Progress bar + skip — separated from creative content */}
      <div className="bg-black/70 backdrop-blur border-t border-white/8 px-5 pt-2 pb-6">
        <div className="w-full h-0.5 bg-white/10 rounded-full overflow-hidden mb-4">
          <div
            className="h-full bg-white/60 rounded-full transition-all duration-1000 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[11px] text-white/30 select-none">
            Sponsored · Google AdMob · {AD_UNITS.APP_OPEN.slice(-10)}
          </span>

          {/*
           * Skip button — bottom-right, well separated from the CTA (centre).
           * Disabled both visually and programmatically until canSkip && interactive.
           */}
          <button
            onClick={dismiss}
            disabled={!canSkip || !interactive}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-lg border text-sm font-semibold transition-all select-none ${
              canSkip && interactive
                ? "border-white/30 text-white bg-white/10 hover:bg-white/20 cursor-pointer"
                : "border-white/10 text-white/25 bg-transparent cursor-not-allowed"
            }`}
            aria-label={canSkip ? "Skip app open ad" : `Skip available in ${secondsLeft}s`}
            data-testid="btn-app-open-skip"
          >
            {canSkip && interactive ? (
              <><X className="w-4 h-4" /> Skip Ad</>
            ) : (
              `Skip in ${secondsLeft}s`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
