/**
 * FloatingAudioControl — persistent volume slider + mute toggle.
 * Floats above the bottom nav bar (bottom-right corner).
 *
 * Layout isolation notes:
 *  - The outer wrapper is position:fixed — it never participates in document flow.
 *  - The slider panel is position:absolute (bottom of the toggle button) so it
 *    grows upward OUT OF FLOW, preventing any flex/reflow effect on the wrapper.
 *  - will-change:transform on the wrapper creates a new compositing layer,
 *    isolating paint from the rest of the page and preventing game frame shifts.
 */
import { useState, useRef, useEffect } from "react";
import { Volume2, VolumeX, Volume1, Volume } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAudio } from "@/contexts/AudioContext";
import { cn } from "@/lib/utils";

function VolumeIcon({ vol, muted }: { vol: number; muted: boolean }) {
  if (muted || vol === 0) return <VolumeX className="w-4 h-4" />;
  if (vol < 0.35)         return <Volume  className="w-4 h-4" />;
  if (vol < 0.7)          return <Volume1 className="w-4 h-4" />;
  return                         <Volume2 className="w-4 h-4" />;
}

export function FloatingAudioControl() {
  const { volume, isMuted, setVolume, toggleMute } = useAudio();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function outside(e: MouseEvent | TouchEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", outside);
    document.addEventListener("touchstart", outside);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("touchstart", outside);
    };
  }, [open]);

  return (
    // Outer wrapper: fixed position, new compositing layer via will-change.
    // This completely decouples it from any document reflow.
    <div
      ref={panelRef}
      className="fixed bottom-[72px] right-4 z-[120]"
      style={{ willChange: "transform" }}
    >
      {/* Slider panel: absolutely positioned ABOVE the toggle button.
          Does not participate in any flex/block layout — zero layout side-effects. */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="slider-panel"
            initial={{ opacity: 0, scale: 0.85, y: 8 }}
            animate={{ opacity: 1, scale: 1,    y: 0 }}
            exit={{   opacity: 0, scale: 0.85, y: 8 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="absolute bottom-[calc(100%+10px)] right-0 flex flex-col items-center gap-3 bg-black/80 backdrop-blur-xl border border-white/12 rounded-2xl px-3 py-4 shadow-2xl"
            style={{ width: 48, willChange: "transform, opacity" }}
          >
            {/* Volume % label */}
            <span className="text-[10px] font-bold text-white/40 tabular-nums">
              {isMuted ? "0" : Math.round(volume * 100)}
            </span>

            {/* Vertical slider */}
            <div className="relative flex items-center justify-center" style={{ height: 100 }}>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={isMuted ? 0 : volume}
                onChange={e => setVolume(parseFloat(e.target.value))}
                className="appearance-none cursor-pointer"
                style={{
                  writingMode: "vertical-lr" as const,
                  direction: "rtl",
                  width: 6,
                  height: 100,
                  background: `linear-gradient(to top, #facc15 ${(isMuted ? 0 : volume) * 100}%, rgba(255,255,255,0.12) ${(isMuted ? 0 : volume) * 100}%)`,
                  borderRadius: 99,
                  outline: "none",
                  border: "none",
                  WebkitAppearance: "none",
                  cursor: "pointer",
                }}
              />
            </div>

            {/* Mute button */}
            <button
              onClick={toggleMute}
              className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center transition-all",
                isMuted
                  ? "bg-red-500/20 text-red-400 border border-red-500/30"
                  : "bg-white/10 text-white/60 border border-white/10 hover:bg-white/20",
              )}
            >
              <VolumeIcon vol={volume} muted={isMuted} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toggle button */}
      <motion.button
        whileTap={{ scale: 0.9 }}
        onClick={() => setOpen(o => !o)}
        className={cn(
          "w-10 h-10 rounded-full flex items-center justify-center shadow-lg border transition-all",
          open
            ? "bg-primary text-black border-primary/50"
            : isMuted
              ? "bg-red-600/80 text-white border-red-500/40 backdrop-blur-md"
              : "bg-black/60 text-white/70 border-white/12 backdrop-blur-md hover:bg-black/80",
        )}
        aria-label="Audio controls"
        style={{ willChange: "transform" }}
      >
        <VolumeIcon vol={volume} muted={isMuted} />
      </motion.button>
    </div>
  );
}
