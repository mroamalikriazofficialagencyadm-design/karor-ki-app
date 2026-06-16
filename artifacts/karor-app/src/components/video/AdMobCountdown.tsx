import { useState, useEffect, useCallback } from "react";
import { X, Volume2, VolumeX } from "lucide-react";

interface AdMobCountdownProps {
  onComplete: () => void;
  skipAfter?: number;
}

const AD_DURATION = 5;

const MOCK_ADS = [
  {
    brand: "StreamPlus",
    headline: "Watch unlimited movies & shows",
    tagline: "Start your free 30-day trial today",
    bg: "from-violet-950 via-purple-900 to-violet-950",
    accent: "bg-violet-500",
    textAccent: "text-violet-300",
  },
  {
    brand: "KarorPrime",
    headline: "Premium content from 195 countries",
    tagline: "No borders. No limits. Just cinema.",
    bg: "from-amber-950 via-yellow-900 to-amber-950",
    accent: "bg-amber-500",
    textAccent: "text-amber-300",
  },
  {
    brand: "CineMax Pro",
    headline: "4K streaming at your fingertips",
    tagline: "Experience movies the way they were meant to be seen",
    bg: "from-slate-950 via-blue-950 to-slate-950",
    accent: "bg-blue-500",
    textAccent: "text-blue-300",
  },
];

export function AdMobCountdown({ onComplete, skipAfter = AD_DURATION }: AdMobCountdownProps) {
  const [secondsLeft, setSecondsLeft] = useState(AD_DURATION);
  const [canSkip, setCanSkip] = useState(skipAfter === 0);
  const [muted, setMuted] = useState(true);
  const [ad] = useState(() => MOCK_ADS[Math.floor(Math.random() * MOCK_ADS.length)]);

  const handleSkip = useCallback(() => {
    if (canSkip) onComplete();
  }, [canSkip, onComplete]);

  useEffect(() => {
    if (secondsLeft <= 0) {
      onComplete();
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((s) => {
        const next = s - 1;
        if (next <= AD_DURATION - skipAfter) setCanSkip(true);
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft, skipAfter, onComplete]);

  const progress = ((AD_DURATION - secondsLeft) / AD_DURATION) * 100;

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-black">
      {/* Ad creative */}
      <div className={`flex-1 bg-gradient-to-br ${ad.bg} flex flex-col items-center justify-center p-8 relative overflow-hidden`}>
        {/* Decorative circles */}
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-white/5 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-white/5 blur-3xl" />

        {/* Ad label */}
        <div className="absolute top-4 left-4 px-2 py-1 rounded bg-black/60 border border-white/10 text-[10px] font-bold text-white/50 uppercase tracking-widest">
          Advertisement
        </div>

        {/* Mute button */}
        <button
          onClick={() => setMuted(!muted)}
          className="absolute top-4 right-4 p-2 rounded-full bg-black/50 border border-white/10 text-white/60 hover:text-white transition-colors"
          data-testid="button-admob-mute"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {/* Brand */}
        <div className={`text-xs font-bold uppercase tracking-[0.25em] ${ad.textAccent} mb-4`}>
          {ad.brand}
        </div>
        <h2 className="text-3xl sm:text-4xl font-extrabold text-white text-center leading-tight max-w-lg mb-3">
          {ad.headline}
        </h2>
        <p className="text-white/60 text-sm sm:text-base text-center max-w-md">
          {ad.tagline}
        </p>

        <button
          className={`mt-8 px-6 py-3 rounded-full ${ad.accent} text-white text-sm font-semibold shadow-lg hover:opacity-90 transition-opacity`}
          data-testid="button-admob-cta"
        >
          Learn More
        </button>
      </div>

      {/* Progress bar + skip controls */}
      <div className="bg-black px-4 pt-1 pb-4">
        {/* Progress bar */}
        <div className="w-full h-0.5 bg-white/10 rounded-full overflow-hidden mb-3">
          <div
            className="h-full bg-primary rounded-full transition-all duration-1000 ease-linear"
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex items-center justify-between">
          <span className="text-xs text-white/40 font-mono">
            Ad {Math.ceil((AD_DURATION - secondsLeft) + 1)} of 1
          </span>

          <button
            onClick={handleSkip}
            disabled={!canSkip}
            data-testid="button-admob-skip"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-semibold transition-all ${
              canSkip
                ? "border-white/30 text-white bg-white/10 hover:bg-white/20 cursor-pointer"
                : "border-white/10 text-white/30 bg-transparent cursor-not-allowed"
            }`}
          >
            {canSkip ? (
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
