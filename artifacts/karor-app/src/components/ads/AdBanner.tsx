/**
 * AdBanner — standard 728×90 leaderboard / responsive banner ad unit.
 *
 * AdMob Policy compliance:
 *  - Placed BELOW the video description — zero overlap with player controls.
 *  - Clear "Ad" label, not disguised as content.
 *  - Not near play/pause, close, or navigation controls.
 *  - No animation that mimics UI elements (no fake buttons, no fake alerts).
 */
import { useState } from "react";
import { X } from "lucide-react";
import { AD_CREATIVES } from "@/lib/admob";

export function AdBanner() {
  const [dismissed, setDismissed] = useState(false);
  const [ad] = useState(() => AD_CREATIVES[Math.floor(Math.random() * AD_CREATIVES.length)]);

  if (dismissed) return null;

  return (
    <div
      className="relative w-full rounded-xl overflow-hidden border border-white/8 bg-zinc-900/80 backdrop-blur-sm mt-6"
      data-testid="ad-banner"
      role="complementary"
      aria-label="Advertisement"
    >
      {/* Policy label — always visible, top-left */}
      <div className="absolute top-2 left-3 text-[10px] font-bold text-white/30 uppercase tracking-widest select-none pointer-events-none">
        Ad
      </div>

      {/* Dismiss — top-right, cannot be confused with player controls (player is above) */}
      <button
        onClick={() => setDismissed(true)}
        className="absolute top-2 right-3 p-1 rounded text-white/30 hover:text-white/60 transition-colors z-10"
        aria-label="Close ad"
        data-testid="btn-banner-close"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      <div className="flex items-center gap-4 px-4 py-4 pt-6">
        {/* Brand icon placeholder */}
        <div className={`w-12 h-12 rounded-lg ${ad.accent.split(" ")[0]} flex-shrink-0 flex items-center justify-center`}>
          <span className="text-white font-black text-lg">{ad.brand[0]}</span>
        </div>

        <div className="flex-1 min-w-0">
          <p className={`text-xs font-bold uppercase tracking-wider ${ad.textAccent} mb-0.5`}>
            {ad.brand} — Sponsored
          </p>
          <p className="text-sm font-semibold text-white/90 truncate">
            {ad.headline}
          </p>
          <p className="text-xs text-white/40 truncate">
            {ad.tagline}
          </p>
        </div>

        <a
          href="#"
          onClick={(e) => e.preventDefault()}
          className={`flex-shrink-0 px-4 py-2 rounded-lg ${ad.accent} text-white text-xs font-semibold whitespace-nowrap transition-opacity`}
          aria-label={`${ad.cta} — ${ad.brand} advertisement`}
          data-testid="btn-banner-cta"
        >
          {ad.cta}
        </a>
      </div>

      {/* AdChoices-style disclaimer */}
      <div className="px-4 pb-2 text-[10px] text-white/20 select-none">
        Google AdMob · Why this ad?
      </div>
    </div>
  );
}
