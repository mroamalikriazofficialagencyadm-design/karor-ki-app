/**
 * RewardedAd — Rewarded Interstitial for the Coins / Earn section.
 *
 * UX flow (per Google policy):
 *   1. RewardPrompt — user explicitly opts in, reward is shown upfront.
 *   2. PreWarning — 3-second "ad incoming" overlay (zero interaction).
 *   3. Ad — full-screen creative with countdown timer.
 *   4. onRewardGranted() callback fires — parent awards coins.
 *
 * AdMob Policy compliance:
 *  - User must explicitly tap "Watch Ad" before the ad plays (opt-in).
 *  - Reward amount is disclosed BEFORE the ad starts.
 *  - No forced viewing beyond the ad duration; skip unlocks on timer.
 *  - "Advertisement" label always visible during playback.
 *  - No interaction for the first second (accidental-tap guard).
 */
import { useState, useEffect, useCallback } from "react";
import { Coins, Gift, X, Loader2 } from "lucide-react";
import {
  AD_UNITS, INTERSTITIAL_SEC, PRE_WARNING_SEC,
  pickAdCreative, type AdCreative,
} from "@/lib/admob";

export interface RewardedAdProps {
  /** Coin amount shown to user before they opt in. */
  rewardCoins?:       number;
  /** Reward label shown to user before opt-in. */
  rewardLabel?:       string;
  /** Called when the user successfully watches the full ad. */
  onRewardGranted:    () => void;
  /** Called when the user dismisses the prompt without watching. */
  onDismiss:          () => void;
}

type Phase = "prompt" | "warning" | "ad" | "done";

export function RewardedAd({
  rewardCoins    = 50,
  rewardLabel    = "Karor Coins",
  onRewardGranted,
  onDismiss,
}: RewardedAdProps) {
  const [phase,       setPhase]       = useState<Phase>("prompt");
  const [warningLeft, setWarningLeft] = useState(PRE_WARNING_SEC);
  const [adLeft,      setAdLeft]      = useState(INTERSTITIAL_SEC);
  const [canSkip,     setCanSkip]     = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [creative,    setCreative]    = useState<AdCreative | null>(null);

  // 1-second interaction guard when ad phase starts
  useEffect(() => {
    if (phase !== "ad") return;
    setInteractive(false);
    const t = setTimeout(() => setInteractive(true), 1_000);
    return () => clearTimeout(t);
  }, [phase]);

  // Pre-warning countdown
  useEffect(() => {
    if (phase !== "warning") return;
    if (warningLeft <= 0) { setPhase("ad"); return; }
    const t = setTimeout(() => setWarningLeft(s => s - 1), 1_000);
    return () => clearTimeout(t);
  }, [phase, warningLeft]);

  // Ad countdown
  useEffect(() => {
    if (phase !== "ad") return;
    if (adLeft <= 0) {
      setCanSkip(true);
      setPhase("done");
      onRewardGranted();
      return;
    }
    const t = setTimeout(() => setAdLeft(s => {
      const next = s - 1;
      if (next <= 0) setCanSkip(true);
      return next;
    }), 1_000);
    return () => clearTimeout(t);
  }, [phase, adLeft, onRewardGranted]);

  const startAd = useCallback(() => {
    setCreative(pickAdCreative());
    setPhase("warning");
  }, []);

  const handleSkip = useCallback(() => {
    if (canSkip && interactive) onRewardGranted();
  }, [canSkip, interactive, onRewardGranted]);

  const adProgress = ((INTERSTITIAL_SEC - adLeft) / INTERSTITIAL_SEC) * 100;
  const warnProgress = ((PRE_WARNING_SEC - warningLeft) / PRE_WARNING_SEC) * 100;

  // ── Prompt ─────────────────────────────────────────────────────────────────
  if (phase === "prompt") {
    return (
      <div
        className="fixed inset-0 z-[9997] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        data-testid="ad-rewarded-prompt"
      >
        <div className="relative w-full max-w-sm rounded-3xl border border-amber-500/25 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black p-6 shadow-2xl">
          {/* Dismiss */}
          <button
            onClick={onDismiss}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/5 text-white/30 hover:text-white/60 transition-colors"
            aria-label="No thanks"
            data-testid="btn-rewarded-dismiss"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Icon */}
          <div className="flex justify-center mb-5">
            <div className="relative">
              <div className="w-20 h-20 rounded-full bg-amber-500/15 border-2 border-amber-500/30 flex items-center justify-center">
                <Coins className="w-10 h-10 text-amber-400" />
              </div>
              <div className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-emerald-500 border-2 border-zinc-950 flex items-center justify-center">
                <Gift className="w-3.5 h-3.5 text-white" />
              </div>
            </div>
          </div>

          {/* Reward info — disclosed BEFORE ad starts (policy requirement) */}
          <h2 className="text-xl font-extrabold text-white text-center mb-2">
            Earn {rewardCoins} {rewardLabel}
          </h2>
          <p className="text-white/50 text-sm text-center mb-1">
            Watch a short ad to earn your reward instantly.
          </p>
          <p className="text-white/30 text-xs text-center mb-6">
            Ad duration: ~{INTERSTITIAL_SEC} seconds · You can skip after it completes.
          </p>

          {/* Ad unit reference */}
          <div className="flex items-center justify-center gap-1 mb-5 text-[9px] text-white/20 font-mono">
            <span>Unit: {AD_UNITS.COINS}</span>
          </div>

          {/* CTA */}
          <button
            onClick={startAd}
            className="w-full py-3.5 rounded-2xl font-bold text-black text-base flex items-center justify-center gap-2 shadow-xl transition-opacity"
            style={{ background: "linear-gradient(135deg, #f59e0b, #fbbf24)" }}
            data-testid="btn-rewarded-watch"
          >
            <Gift className="w-5 h-5" />
            Watch Ad &amp; Earn Coins
          </button>

          <p className="text-center text-[10px] text-white/20 mt-3 select-none">
            Rewarded by Google AdMob · Skipping forfeits reward
          </p>
        </div>
      </div>
    );
  }

  // ── Pre-warning ────────────────────────────────────────────────────────────
  if (phase === "warning") {
    return (
      <div
        className="fixed inset-0 z-[9998] flex flex-col items-center justify-center bg-black/92 backdrop-blur-sm"
        style={{ pointerEvents: "none" }}
        data-testid="ad-rewarded-warning"
      >
        <div className="relative mb-8">
          <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
            <circle
              cx="50" cy="50" r="44" fill="none" stroke="#f59e0b" strokeWidth="8"
              strokeDasharray={`${2 * Math.PI * 44}`}
              strokeDashoffset={`${2 * Math.PI * 44 * (1 - warnProgress / 100)}`}
              strokeLinecap="round"
              style={{ transition: "stroke-dashoffset 0.9s linear" }}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-4xl font-black text-white">
            {warningLeft}
          </span>
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Ad is about to start</h2>
        <p className="text-amber-400 text-sm font-semibold mb-1">🎁 Reward ready: {rewardCoins} {rewardLabel}</p>
        <p className="text-white/40 text-sm">Please keep your hands away from the screen</p>
        <div className="absolute bottom-8 px-3 py-1.5 rounded-full bg-white/5 border border-white/10">
          <span className="text-[11px] text-white/30 tracking-wide">Rewarded Advertisement · Google AdMob</span>
        </div>
      </div>
    );
  }

  // ── Ad playing ─────────────────────────────────────────────────────────────
  if ((phase === "ad" || phase === "done") && creative) {
    return (
      <div
        className="fixed inset-0 z-[9998] flex flex-col bg-black"
        style={{ pointerEvents: interactive ? "auto" : "none" }}
        data-testid="ad-rewarded-playing"
      >
        {/* Creative */}
        <div className={`flex-1 bg-gradient-to-br ${creative.bg} flex flex-col items-center justify-center p-8 relative overflow-hidden`}>
          <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-white/5 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-white/5 blur-3xl pointer-events-none" />

          <div className="absolute top-4 left-4 px-2.5 py-1 rounded bg-black/60 border border-white/10 text-[10px] font-bold text-white/50 uppercase tracking-widest select-none">
            Advertisement
          </div>
          <div className="absolute top-4 right-4 px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/30 text-[10px] font-bold text-amber-300 uppercase tracking-widest select-none">
            🎁 Earning {rewardCoins} coins
          </div>

          <p className={`text-xs font-bold uppercase tracking-[0.25em] ${creative.textAccent} mb-4`}>
            {creative.brand}
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white text-center leading-tight max-w-lg mb-3">
            {creative.headline}
          </h2>
          <p className="text-white/60 text-sm sm:text-base text-center max-w-md mb-8">
            {creative.tagline}
          </p>
          <button
            className={`px-8 py-3 rounded-full ${creative.accent} text-white font-semibold shadow-xl`}
            aria-label={`${creative.brand}: ${creative.cta}`}
            data-testid="btn-rewarded-cta"
          >
            {creative.cta}
          </button>
        </div>

        {/* Progress + skip */}
        <div className="bg-zinc-950 border-t border-white/5 px-5 pt-2 pb-5">
          <div className="w-full h-0.5 bg-white/10 rounded-full overflow-hidden mb-4">
            <div
              className="h-full bg-amber-500 rounded-full transition-all duration-1000 ease-linear"
              style={{ width: `${adProgress}%` }}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs text-white/30 font-mono select-none">
              {adLeft > 0 ? `Reward in ${adLeft}s…` : "🎁 Reward earned!"}
            </span>
            <button
              onClick={handleSkip}
              disabled={!canSkip || !interactive}
              className={`flex items-center gap-2 px-5 py-2 rounded-lg border text-sm font-semibold transition-all select-none ${
                canSkip && interactive
                  ? "border-amber-500/40 text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 cursor-pointer"
                  : "border-white/10 text-white/25 bg-transparent cursor-not-allowed"
              }`}
              aria-label={canSkip ? "Claim reward and close" : `Reward in ${adLeft}s`}
              data-testid="btn-rewarded-skip"
            >
              {canSkip && interactive ? (
                <><Coins className="w-4 h-4" /> Claim Reward</>
              ) : (
                phase === "done" ? <><Loader2 className="w-4 h-4 animate-spin" /> Claiming…</> : `Reward in ${adLeft}s`
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
