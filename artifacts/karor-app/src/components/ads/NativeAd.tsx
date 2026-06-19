/**
 * NativeAd — Native Advanced ad unit for the Shopping section.
 *
 * Designed to blend naturally with product cards while remaining clearly
 * identifiable as an advertisement (AdMob policy requirement).
 *
 * AdMob Policy compliance:
 *  - Clear "Sponsored" label — cannot be disguised as organic content.
 *  - No overlap with any product card interactive elements.
 *  - CTA is a standard button, not mimicking a price or product badge.
 *  - "AdChoices" / "Why this ad?" link always present.
 *  - No animation that imitates a UI alert or notification.
 */
import { useState } from "react";
import { X, ExternalLink } from "lucide-react";
import { AD_UNITS, AD_CREATIVES } from "@/lib/admob";

interface NativeAdProps {
  /** Index within the product grid — used to pick a deterministic creative. */
  index?: number;
}

export function NativeAd({ index = 0 }: NativeAdProps) {
  const [dismissed, setDismissed] = useState(false);
  const ad = AD_CREATIVES[index % AD_CREATIVES.length]!;

  if (dismissed) return null;

  return (
    <div
      className="relative rounded-2xl overflow-hidden border border-amber-500/20 bg-gradient-to-br from-zinc-900 to-zinc-950 flex flex-col"
      data-testid="ad-native"
      role="complementary"
      aria-label="Sponsored Advertisement"
    >
      {/* Sponsored badge — top-left, always visible */}
      <div className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 text-[9px] font-bold text-amber-300 uppercase tracking-widest select-none">
        Sponsored
      </div>

      {/* Dismiss — top-right, cannot be confused with product actions */}
      <button
        onClick={() => setDismissed(true)}
        className="absolute top-2 right-2 z-10 p-1 rounded bg-black/50 text-white/30 hover:text-white/60 transition-colors"
        aria-label="Close sponsored ad"
        data-testid="btn-native-close"
      >
        <X className="w-3 h-3" />
      </button>

      {/* Ad image area (gradient placeholder — real SDK fills this) */}
      <div className={`aspect-[4/3] bg-gradient-to-br ${ad.bg} flex items-center justify-center relative overflow-hidden`}>
        <div className="absolute inset-0 bg-black/10" />
        <div className={`w-16 h-16 rounded-2xl ${ad.accent} flex items-center justify-center shadow-2xl`}>
          <span className="text-white font-black text-2xl">{ad.brand[0]}</span>
        </div>
        {/* Ad unit watermark */}
        <div className="absolute bottom-1.5 right-2 text-[8px] text-white/20 font-mono select-none">
          {AD_UNITS.NATIVE.slice(-8)}
        </div>
      </div>

      {/* Ad content */}
      <div className="p-3 flex flex-col flex-1">
        <p className={`text-[10px] font-bold uppercase tracking-wider ${ad.textAccent} mb-0.5`}>
          {ad.brand}
        </p>
        <p className="text-xs font-semibold text-white/85 leading-snug mb-1.5 line-clamp-2">
          {ad.headline}
        </p>
        <p className="text-[10px] text-white/40 mb-3 line-clamp-1">
          {ad.tagline}
        </p>

        {/* CTA — clearly separated from product info */}
        <button
          className={`mt-auto w-full py-2 rounded-lg ${ad.accent} text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-opacity`}
          aria-label={`${ad.cta} — ${ad.brand} sponsored content`}
          data-testid="btn-native-cta"
        >
          <ExternalLink className="w-3 h-3" />
          {ad.cta}
        </button>
      </div>

      {/* AdChoices footer */}
      <div className="px-3 pb-2 text-[9px] text-white/15 flex items-center justify-between select-none">
        <span>Google AdMob</span>
        <span className="underline cursor-pointer hover:text-white/30 transition-colors">Why this ad?</span>
      </div>
    </div>
  );
}
