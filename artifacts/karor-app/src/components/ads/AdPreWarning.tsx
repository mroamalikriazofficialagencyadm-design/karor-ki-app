/**
 * AdPreWarning — shown for PRE_WARNING_SEC seconds before any interstitial.
 *
 * Google AdMob Policy compliance:
 *  - ZERO interactive/clickable elements during this phase.
 *  - Full-screen, pointer-events: none so no accidental touches register.
 *  - Clearly communicates that an ad is incoming so users are prepared.
 */
import { useEffect, useState } from "react";
import { PRE_WARNING_SEC } from "@/lib/admob";

interface AdPreWarningProps {
  onComplete: () => void;
}

export function AdPreWarning({ onComplete }: AdPreWarningProps) {
  const [count, setCount] = useState(PRE_WARNING_SEC);

  useEffect(() => {
    if (count <= 0) {
      onComplete();
      return;
    }
    const t = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [count, onComplete]);

  const progress = ((PRE_WARNING_SEC - count) / PRE_WARNING_SEC) * 100;

  return (
    /*
     * pointer-events: none on the ENTIRE overlay — policy requirement.
     * No element here can receive a click or touch.
     */
    <div
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/92 backdrop-blur-sm"
      style={{ pointerEvents: "none" }}
      aria-live="polite"
      data-testid="ad-pre-warning"
    >
      {/* Pulsing ring */}
      <div className="relative mb-8">
        <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
          <circle
            cx="50" cy="50" r="44"
            fill="none" stroke="rgba(255,255,255,0.08)"
            strokeWidth="8"
          />
          <circle
            cx="50" cy="50" r="44"
            fill="none" stroke="#facc15"
            strokeWidth="8"
            strokeDasharray={`${2 * Math.PI * 44}`}
            strokeDashoffset={`${2 * Math.PI * 44 * (1 - progress / 100)}`}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 0.9s linear" }}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-4xl font-black text-white">
          {count}
        </span>
      </div>

      <h2 className="text-2xl font-bold text-white mb-2 text-center">
        An ad is about to play
      </h2>
      <p className="text-white/50 text-sm text-center">
        Please keep your hands away from the screen
      </p>

      {/* Policy badge */}
      <div className="absolute bottom-8 px-3 py-1.5 rounded-full bg-white/5 border border-white/10">
        <span className="text-[11px] text-white/30 font-medium tracking-wide">
          Advertisement • Google AdMob
        </span>
      </div>
    </div>
  );
}
