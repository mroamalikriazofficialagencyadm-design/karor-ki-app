/**
 * AudioContext — global volume + mute state for gaming and media sections.
 * Persists to localStorage so settings survive page refreshes.
 *
 * Audio engine:
 *  - Web Audio API GainNode provides 0–2.5× amplification
 *  - 100% slider = 2.5× gain — overcomes low-recorded-level assets
 *  - playGameSound() is exported as a standalone function (safe to call from
 *    RAF game loops without hook closure issues)
 *  - effectiveVolume = isMuted ? 0 : volume  (0–1 for external players)
 */
import {
  createContext, useContext, useState, useCallback,
  useEffect, type ReactNode,
} from "react";

// ── Web Audio singleton ────────────────────────────────────────────────────────
// Lazy-init on first user interaction; browsers block AudioContext before gesture.
let _engine:     globalThis.AudioContext | null = null;
let _masterGain: GainNode | null = null;
let _gainValue   = 2.5; // current master gain (updated by provider)

function getEngine(): { ctx: globalThis.AudioContext; gain: GainNode } | null {
  if (typeof window === "undefined") return null;
  try {
    if (!_engine) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      _engine     = new Ctor();
      _masterGain = _engine.createGain();
      _masterGain.gain.value = _gainValue;
      _masterGain.connect(_engine.destination);
    }
    if (_engine.state === "suspended") {
      void _engine.resume();
    }
    return { ctx: _engine, gain: _masterGain! };
  } catch {
    return null;
  }
}

/** Map slider 0–1 → Web Audio gain 0–2.5 (linear). At 100% = 2.5× boost. */
function sliderToGain(v: number): number {
  return v * 2.5;
}

// Sound definitions: [freq(Hz), duration(s), type, envelope-decay]
const SOUNDS: Record<string, [number, number, OscillatorType, number]> = {
  eat:   [880,  0.12, "sine",     0.1 ],
  die:   [150,  0.35, "sawtooth", 0.3 ],
  jump:  [600,  0.08, "sine",     0.07],
  score: [1046, 0.15, "triangle", 0.12],
  move:  [440,  0.06, "sine",     0.05],
  roll:  [330,  0.18, "triangle", 0.15],
  win:   [1320, 0.5,  "sine",     0.45],
};

/**
 * Standalone game sound player — safe to call from RAF loops.
 * Uses the shared Web Audio GainNode so master volume is respected.
 */
export function playGameSound(
  kind: "eat" | "die" | "jump" | "score" | "move" | "roll" | "win",
): void {
  if (_gainValue <= 0) return; // muted or zero volume
  const engine = getEngine();
  if (!engine) return;
  const { ctx } = engine;
  const [freq, dur, type] = SOUNDS[kind] ?? SOUNDS.move;
  try {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    // Boost: gain at note start = _gainValue (capped to avoid distortion)
    const startGain = Math.min(_gainValue, 2.5);
    env.gain.setValueAtTime(startGain * 0.35, ctx.currentTime);
    env.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + dur + 0.01);
  } catch { /* ok */ }
}

// ── React context ──────────────────────────────────────────────────────────────
interface AudioContextValue {
  volume:          number;
  isMuted:         boolean;
  effectiveVolume: number;
  setVolume:       (v: number) => void;
  toggleMute:      () => void;
  playGameSound:   typeof playGameSound;
}

const AudioCtx = createContext<AudioContextValue>({
  volume:          1,
  isMuted:         false,
  effectiveVolume: 1,
  setVolume:       () => undefined,
  toggleMute:      () => undefined,
  playGameSound,
});

function readStorage(): { volume: number; isMuted: boolean } {
  try {
    const raw = localStorage.getItem("karor_audio");
    if (raw) {
      const parsed = JSON.parse(raw) as { volume?: number; isMuted?: boolean };
      return {
        volume:  typeof parsed.volume  === "number" ? Math.min(1, Math.max(0, parsed.volume)) : 1,
        isMuted: typeof parsed.isMuted === "boolean" ? parsed.isMuted : false,
      };
    }
  } catch { /* ignore */ }
  return { volume: 1, isMuted: false };
}

export function AudioProvider({ children }: { children: ReactNode }) {
  const [volume,  setVolumeState] = useState(() => readStorage().volume);
  const [isMuted, setIsMuted]     = useState(() => readStorage().isMuted);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("karor_audio", JSON.stringify({ volume, isMuted }));
    } catch { /* ignore */ }
  }, [volume, isMuted]);

  // Sync Web Audio master gain whenever effective volume changes
  const effectiveVolume = isMuted ? 0 : volume;
  useEffect(() => {
    const gain = sliderToGain(effectiveVolume);
    _gainValue = gain; // module-level — used by standalone playGameSound
    if (_masterGain) {
      _masterGain.gain.setTargetAtTime(gain, _engine!.currentTime, 0.02);
    }
  }, [effectiveVolume]);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolumeState(clamped);
    if (clamped > 0 && isMuted) setIsMuted(false);
  }, [isMuted]);

  const toggleMute = useCallback(() => setIsMuted(m => !m), []);

  return (
    <AudioCtx.Provider value={{
      volume, isMuted, effectiveVolume,
      setVolume, toggleMute, playGameSound,
    }}>
      {children}
    </AudioCtx.Provider>
  );
}

export function useAudio() {
  return useContext(AudioCtx);
}
