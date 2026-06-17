/**
 * QualitySelector — NetShort-style bottom sheet quality picker.
 *
 * On mobile: slides up from the bottom with a backdrop.
 * On desktop: floating panel just above the control bar.
 *
 * Shows only the quality levels actually available for the current video
 * (pulled from YT player's getAvailableQualityLevels()).
 * Auto-detected quality is highlighted with a red checkmark.
 * 1080P is marked with a ◆ HD badge.
 */
import { useState } from "react";
import { X, Check } from "lucide-react";
import { QUALITY_OPTIONS, type StreamQuality } from "@/lib/bandwidth";
import { cn } from "@/lib/utils";

interface QualitySelectorProps {
  currentQuality: StreamQuality;
  autoLabel: string;
  onQualityChange: (q: StreamQuality) => void;
  isDetecting?: boolean;
  /** Live list from player.getAvailableQualityLevels(). Empty = show all. */
  availableQualities?: string[];
}

const QUALITY_ORDER: StreamQuality[] = [
  "hd1080", "hd720", "large", "medium",
];

const QUALITY_LABELS: Record<StreamQuality, string> = {
  highres: "8K",
  hd2160:  "4K",
  hd1440:  "2K",
  hd1080:  "1080P",
  hd720:   "720P",
  large:   "480P",
  medium:  "360P",
  auto:    "Auto",
};

const HD_BADGE: Partial<Record<StreamQuality, string>> = {
  hd1080: "Full HD",
  hd720:  "HD",
};

export function QualitySelector({
  currentQuality,
  autoLabel,
  onQualityChange,
  isDetecting = false,
  availableQualities = [],
}: QualitySelectorProps) {
  const [open, setOpen] = useState(false);

  const displayLabel =
    currentQuality === "auto"
      ? `Auto · ${autoLabel}`
      : (QUALITY_LABELS[currentQuality] ?? currentQuality);

  const options: StreamQuality[] = availableQualities.length > 0
    ? (QUALITY_ORDER.filter((q) => availableQualities.includes(q)))
    : QUALITY_ORDER;

  const allOptions: StreamQuality[] = ["auto", ...options];

  return (
    <div className="relative select-none" data-testid="quality-selector">
      {/* ── Trigger button ── */}
      <button
        onClick={() => setOpen(true)}
        className={cn(
          "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all",
          "bg-black/70 border border-white/15 text-white/80 hover:text-white hover:bg-black/90 hover:border-white/30",
          open && "bg-black/90 border-white/30 text-white"
        )}
        aria-label="Select video quality"
        data-testid="btn-quality-open"
      >
        {isDetecting ? (
          <span className="text-[10px] text-primary animate-pulse">Detecting…</span>
        ) : (
          <span>{displayLabel}</span>
        )}
      </button>

      {/* ── Bottom sheet / floating panel ── */}
      {open && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />

          {/* Panel — slides up on mobile, floats above bar on desktop */}
          <div
            className={cn(
              "fixed z-50 bg-[#1c1c2e] overflow-hidden",
              // Mobile: full-width bottom sheet
              "bottom-0 left-0 right-0 rounded-t-2xl",
              // Desktop: narrow floating above the bar
              "sm:fixed sm:bottom-auto sm:left-auto sm:right-4 sm:top-auto",
              "sm:absolute sm:bottom-full sm:right-0 sm:mb-2 sm:w-56 sm:rounded-2xl"
            )}
            data-testid="quality-dropdown"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-white/8">
              <h3 className="text-white font-semibold text-[15px]">Quality</h3>
              <button
                onClick={() => setOpen(false)}
                className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors"
              >
                <X className="w-4 h-4 text-white/70" />
              </button>
            </div>

            {/* Options */}
            <div className="py-2">
              {allOptions.map((q) => {
                const isSelected = currentQuality === q;
                const label = q === "auto"
                  ? `Auto · ${autoLabel}`
                  : QUALITY_LABELS[q];
                const badge = q !== "auto" ? HD_BADGE[q] : undefined;

                return (
                  <button
                    key={q}
                    onClick={() => { onQualityChange(q); setOpen(false); }}
                    className={cn(
                      "w-full flex items-center justify-between px-5 py-3.5 transition-colors",
                      isSelected
                        ? "bg-white/[0.07]"
                        : "hover:bg-white/[0.04]"
                    )}
                    data-testid={`quality-option-${q}`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className={cn(
                        "text-[15px] font-semibold",
                        isSelected ? "text-red-400" : "text-white/85"
                      )}>
                        {label}
                      </span>
                      {badge && (
                        <span className={cn(
                          "text-[10px] font-bold px-1.5 py-0.5 rounded",
                          q === "hd1080"
                            ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                            : "bg-white/10 text-white/40"
                        )}>
                          {badge}
                        </span>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-red-400 flex-shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Safe area spacer for mobile home bar */}
            <div className="h-safe-bottom sm:hidden" style={{ height: "env(safe-area-inset-bottom, 8px)" }} />
          </div>
        </>
      )}
    </div>
  );
}
