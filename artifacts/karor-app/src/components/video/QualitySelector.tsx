/**
 * QualitySelector — floating gear button that opens a resolution picker.
 * Positioned bottom-right of the player, outside the iframe hit area.
 */
import { useState } from "react";
import { Settings, Check, Wifi } from "lucide-react";
import { QUALITY_OPTIONS, type StreamQuality } from "@/lib/bandwidth";
import { cn } from "@/lib/utils";

interface QualitySelectorProps {
  currentQuality: StreamQuality;
  autoLabel: string;
  onQualityChange: (q: StreamQuality) => void;
  isDetecting?: boolean;
}

export function QualitySelector({
  currentQuality,
  autoLabel,
  onQualityChange,
  isDetecting = false,
}: QualitySelectorProps) {
  const [open, setOpen] = useState(false);

  const displayLabel =
    currentQuality === "auto"
      ? `Auto · ${autoLabel}`
      : (QUALITY_OPTIONS.find((o) => o.value === currentQuality)?.label ?? currentQuality);

  return (
    <div className="relative select-none" data-testid="quality-selector">
      {/* Gear button */}
      <button
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all",
          "bg-black/70 border border-white/15 text-white/80 hover:text-white hover:bg-black/90 hover:border-white/30",
          open && "bg-black/90 border-white/30 text-white"
        )}
        aria-label="Select video quality"
        data-testid="btn-quality-open"
      >
        {isDetecting ? (
          <Wifi className="w-3.5 h-3.5 animate-pulse text-primary" />
        ) : (
          <Settings className={cn("w-3.5 h-3.5 transition-transform duration-300", open && "rotate-45")} />
        )}
        <span>{isDetecting ? "Detecting…" : displayLabel}</span>
      </button>

      {/* Dropdown */}
      {open && (
        <>
          {/* Click-away backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            className="absolute bottom-full right-0 mb-2 w-52 rounded-xl bg-zinc-900/95 border border-white/10 shadow-2xl overflow-hidden z-50 backdrop-blur-sm"
            data-testid="quality-dropdown"
          >
            <div className="px-3 py-2 border-b border-white/5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-white/30">
                Playback Quality
              </p>
            </div>
            {QUALITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => { onQualityChange(opt.value); setOpen(false); }}
                className={cn(
                  "w-full flex items-center justify-between px-3 py-2.5 text-sm transition-colors",
                  currentQuality === opt.value
                    ? "bg-primary/15 text-primary"
                    : "text-white/80 hover:bg-white/5 hover:text-white"
                )}
                data-testid={`quality-option-${opt.value}`}
              >
                <div className="flex flex-col items-start">
                  <span className="font-semibold leading-tight">{opt.label}</span>
                  <span className="text-[11px] text-white/40 leading-tight">{opt.description}</span>
                </div>
                {currentQuality === opt.value && (
                  <Check className="w-4 h-4 text-primary flex-shrink-0" />
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
