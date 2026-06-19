/**
 * AdBanner — responsive bottom-of-page banner ad unit.
 *
 * AdMob / AdSense Policy compliance:
 *  - Placed BELOW page content — zero overlap with any button or control.
 *  - Clear "Ad" label (not disguised as content).
 *  - Dismiss "X" is visually separated from the ad CTA.
 *  - No animation mimicking UI elements.
 *  - Bottom padding (pb-20) ensures it doesn't cover BottomNav.
 *
 * Placement slots (matching ad unit IDs in admob.ts):
 *   "trading"  → Trading_Ijaz_Bhai   (ca-app-pub-4196491510867567/4902715140)
 *   "livetv"   → LiveTV_Mamtaz_Bhai  (ca-app-pub-4196491510867567/6024225122)
 *   "youtube"  → YouTube_Shahbaz_Bhai(ca-app-pub-4196491510867567/3126599040)
 */
import { useState } from "react";
import { X } from "lucide-react";
import { AD_CREATIVES, AD_UNITS } from "@/lib/admob";

type BannerSlot = "trading" | "livetv" | "youtube" | "generic";

const SLOT_AD_UNIT: Record<BannerSlot, string> = {
  trading: AD_UNITS.TRADING,
  livetv:  AD_UNITS.LIVE_TV,
  youtube: AD_UNITS.YOUTUBE,
  generic: AD_UNITS.YOUTUBE,
};

interface AdBannerProps {
  slot?: BannerSlot;
  /** When true, renders as a sticky fixed bar at bottom of viewport */
  sticky?: boolean;
}

export function AdBanner({ slot = "generic", sticky = false }: AdBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [ad] = useState(() => AD_CREATIVES[Math.floor(Math.random() * AD_CREATIVES.length)]!);
  const adUnitId = SLOT_AD_UNIT[slot];

  if (dismissed) return null;

  const inner = (
    <div
      className="relative w-full rounded-xl overflow-hidden border border-white/8 bg-zinc-900/90 backdrop-blur-sm"
      data-testid={`ad-banner-${slot}`}
      role="complementary"
      aria-label="Advertisement"
    >
      {/* Policy label — always visible, top-left */}
      <div className="absolute top-2 left-3 text-[9px] font-bold text-white/25 uppercase tracking-widest select-none pointer-events-none">
        Ad · {adUnitId.slice(-10)}
      </div>

      {/* Dismiss — top-right, well separated from CTA */}
      <button
        onClick={() => setDismissed(true)}
        className="absolute top-2 right-3 p-1 rounded text-white/30 hover:text-white/60 transition-colors z-10"
        aria-label="Close ad"
        data-testid={`btn-banner-close-${slot}`}
      >
        <X className="w-3.5 h-3.5" />
      </button>

      <div className="flex items-center gap-4 px-4 py-3 pt-6">
        {/* Brand icon */}
        <div className={`w-10 h-10 rounded-lg ${ad.accent.split(" ")[0]} flex-shrink-0 flex items-center justify-center`}>
          <span className="text-white font-black text-sm">{ad.brand[0]}</span>
        </div>

        <div className="flex-1 min-w-0">
          <p className={`text-[10px] font-bold uppercase tracking-wider ${ad.textAccent} mb-0.5`}>
            {ad.brand} — Sponsored
          </p>
          <p className="text-sm font-semibold text-white/90 truncate">{ad.headline}</p>
          <p className="text-[10px] text-white/40 truncate">{ad.tagline}</p>
        </div>

        {/*
         * CTA link — the href="#" + preventDefault ensures no navigation.
         * In production, the Google SDK replaces this with a tracked click URL.
         * Note: NEVER place this button near any video player or swipe control.
         */}
        <a
          href="#"
          onClick={(e) => e.preventDefault()}
          className={`flex-shrink-0 px-3 py-2 rounded-lg ${ad.accent} text-white text-xs font-semibold whitespace-nowrap transition-opacity`}
          aria-label={`${ad.cta} — ${ad.brand} advertisement`}
          data-testid={`btn-banner-cta-${slot}`}
        >
          {ad.cta}
        </a>
      </div>

      {/* AdChoices-style disclaimer */}
      <div className="px-4 pb-1.5 text-[9px] text-white/15 select-none flex items-center justify-between">
        <span>Google AdMob</span>
        <span className="underline cursor-pointer hover:text-white/30 transition-colors">Why this ad?</span>
      </div>
    </div>
  );

  if (sticky) {
    return (
      <div className="fixed bottom-16 left-0 right-0 z-30 px-3 pb-1 pointer-events-none">
        <div className="pointer-events-auto max-w-2xl mx-auto">{inner}</div>
      </div>
    );
  }

  return <div className="mt-4">{inner}</div>;
}
