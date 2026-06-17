/**
 * AdInterstitial — full-screen mid-roll / video-switch ad unit.
 *
 * AdMob Policy compliance:
 *  - "Skip" button is far from any system/app UI controls.
 *  - "Advertisement" label always visible.
 *  - Skip unlocks only after INTERSTITIAL_SEC seconds — no accidental dismissal.
 *  - Entire ad is non-interactive for the first second (pointer-events guard).
 */
import { useEffect, useState, useCallback } from "react";
import { X, Volume2, VolumeX } from "lucide-react";
import { type AdCreative, INTERSTITIAL_SEC } from "@/lib/admob";

interface AdInterstitialProps {
  creative: AdCreative;
  onComplete: () => void;
  trigger: "frequency-cap" | "video-switch" | "pre-roll" | "episode-end";
}

export function AdInterstitial({ creative: ad, onComplete, trigger }: AdInterstitialProps) {
  const [secondsLeft, setSecondsLeft] = useState(INTERSTITIAL_SEC);
  const [canSkip, setCanSkip] = useState(false);
  const [muted, setMuted] = useState(true);
  // Block ALL interaction for 1 second — prevents any accidental first-touch
  const [interactive, setInteractive] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setInteractive(true), 1000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) { onComplete(); return; }
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        const next = s - 1;
        if (next <= 0) setCanSkip(true);
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [secondsLeft, onComplete]);

  const handleSkip = useCallback(() => {
    if (canSkip && interactive) onComplete();
  }, [canSkip, interactive, onComplete]);

  const progress = ((INTERSTITIAL_SEC - secondsLeft) / INTERSTITIAL_SEC) * 100;

  return (
    <div
      className="fixed inset-0 z-[9998] flex flex-col bg-black"
      style={{ pointerEvents: interactive ? "auto" : "none" }}
      data-testid="ad-interstitial"
    >
      {/* Ad creative area */}
      <div className={`flex-1 bg-gradient-to-br ${ad.bg} relative overflow-hidden flex flex-col items-center justify-center p-8`}>
        {/* Decorative blobs */}
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-white/5 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-white/5 blur-3xl pointer-events-none" />

        {/* Policy label — top left, always visible */}
        <div className="absolute top-4 left-4 px-2.5 py-1 rounded bg-black/60 border border-white/10 text-[10px] font-bold text-white/50 uppercase tracking-widest select-none">
          Advertisement
        </div>

        {/* Trigger label — top centre */}
        <div className="absolute top-4 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded bg-white/5 border border-white/5 text-[10px] text-white/30 uppercase tracking-widest select-none">
          {trigger === "frequency-cap"
            ? "Scheduled break"
            : trigger === "video-switch"
            ? "Loading next video"
            : trigger === "episode-end"
            ? "Up next episode"
            : "Pre-roll"
          }
        </div>

        {/* Mute — top right, far from skip which is at bottom right */}
        <button
          onClick={() => setMuted(!muted)}
          className="absolute top-4 right-4 p-2 rounded-full bg-black/50 border border-white/10 text-white/60 hover:text-white transition-colors"
          aria-label={muted ? "Unmute" : "Mute"}
          data-testid="btn-ad-mute"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {/* Creative content */}
        <p className={`text-xs font-bold uppercase tracking-[0.25em] ${ad.textAccent} mb-4`}>
          {ad.brand}
        </p>
        <h2 className="text-3xl sm:text-4xl font-extrabold text-white text-center leading-tight max-w-lg mb-3">
          {ad.headline}
        </h2>
        <p className="text-white/60 text-sm sm:text-base text-center max-w-md mb-8">
          {ad.tagline}
        </p>

        {/* CTA — centred, far from any skip/close control */}
        <button
          className={`px-8 py-3 rounded-full ${ad.accent} text-white font-semibold shadow-xl transition-opacity`}
          aria-label={`${ad.brand}: ${ad.cta}`}
          data-testid="btn-ad-cta"
        >
          {ad.cta}
        </button>
      </div>

      {/* Progress + skip bar — separated from creative by a clear divider */}
      <div className="bg-zinc-950 border-t border-white/5 px-5 pt-2 pb-5">
        {/* Progress track */}
        <div className="w-full h-0.5 bg-white/10 rounded-full overflow-hidden mb-4">
          <div
            className="h-full bg-primary rounded-full transition-all duration-1000 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-white/30 font-mono select-none">
            Ad 1 of 1 &nbsp;·&nbsp; {ad.brand}
          </span>

          {/*
           * Skip button is bottom-right, well away from any video player controls.
           * It is disabled (visually and programmatically) until canSkip && interactive.
           */}
          <button
            onClick={handleSkip}
            disabled={!canSkip || !interactive}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg border text-sm font-semibold transition-all duration-200 select-none ${
              canSkip && interactive
                ? "border-white/30 text-white bg-white/10 hover:bg-white/20 cursor-pointer"
                : "border-white/10 text-white/25 bg-transparent cursor-not-allowed"
            }`}
            aria-label={canSkip ? "Skip ad" : `Skip available in ${secondsLeft} seconds`}
            data-testid="btn-ad-skip"
          >
            {canSkip && interactive ? (
              <>
                <X className="w-4 h-4" />
                Skip Ad
              </>
            ) : (
              `Skip in ${secondsLeft}s`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
