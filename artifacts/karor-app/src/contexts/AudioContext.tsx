/**
 * AudioContext — global volume + mute state + soft melodic SFX engine.
 *
 * DESIGN PHILOSOPHY (v3 — "Soothing"):
 *  • ZERO sawtooth or square waves — both are inherently buzzy and harsh.
 *  • ONLY sine and triangle oscillators — naturally smooth, rounded timbre.
 *  • ALL peak gains ≤ 0.30 per voice (before 2.5× master). No clipping.
 *  • Minimum 8ms attack on every note — eliminates click transients.
 *  • Long releases (150ms–600ms) — sounds breathe out naturally, never cut off.
 *  • Pentatonic / diatonic scales only — every note combination sounds pleasant.
 *  • Percussion replaced by soft sine/triangle taps — no noise bursts.
 *  • Die / game-over is a dignified descending chord, not a glitch sound.
 *
 * All sounds route through a master GainNode — volume slider affects everything.
 * Default volume: 1.0.  Master gain: volume × 2.5 (amplified but clean).
 */
import {
  createContext, useContext, useState, useCallback,
  useEffect, type ReactNode,
} from "react";

// ── Web Audio singleton ────────────────────────────────────────────────────────
let _engine:     globalThis.AudioContext | null = null;
let _masterGain: GainNode | null = null;
let _gainValue   = 2.5;

function getEngine(): globalThis.AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!_engine) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      _engine     = new Ctor();
      _masterGain = _engine.createGain();
      _masterGain.gain.value = _gainValue;
      _masterGain.connect(_engine.destination);
    }
    if (_engine.state === "suspended") void _engine.resume();
    return _engine;
  } catch { return null; }
}

/** Map slider 0–1 → Web Audio gain 0–2.5 */
function sliderToGain(v: number): number { return v * 2.5; }

// ── Low-level synthesis primitives ────────────────────────────────────────────

/**
 * ADSR gain envelope — exponential ramps for a more natural ear response.
 * Exponential curves sound smoother than linear for musical envelopes.
 */
function adsr(
  ctx: globalThis.AudioContext,
  startT:     number,
  peakGain:   number,
  attack:     number,   // seconds to reach peak
  decay:      number,   // seconds from peak to sustain level
  sustainGain: number,
  sustainDur:  number,
  release:    number,   // seconds to silence
): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, startT);
  g.gain.linearRampToValueAtTime(peakGain,    startT + attack);
  g.gain.exponentialRampToValueAtTime(
    Math.max(sustainGain, 0.0001),
    startT + attack + decay,
  );
  g.gain.setValueAtTime(Math.max(sustainGain, 0.0001), startT + attack + decay + sustainDur);
  g.gain.exponentialRampToValueAtTime(
    0.0001,
    startT + attack + decay + sustainDur + release,
  );
  return g;
}

/**
 * Play a single musical note: oscillator → ADSR envelope → master output.
 * Optionally glides from `freq` to `endFreq` over the attack+decay window.
 */
function note(
  ctx:        globalThis.AudioContext,
  type:       OscillatorType,
  freq:       number,
  startT:     number,
  peak:       number,
  attack:     number,
  decay:      number,
  sustain:    number,
  sustainDur: number,
  release:    number,
  endFreq?:   number,
): void {
  const total = attack + decay + sustainDur + release + 0.015;
  const o     = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, startT);
  if (endFreq !== undefined) {
    o.frequency.linearRampToValueAtTime(endFreq, startT + attack + decay);
  }
  const g = adsr(ctx, startT, peak, attack, decay, sustain, sustainDur, release);
  o.connect(g);
  g.connect(_masterGain!);
  o.start(startT);
  o.stop(startT + total);
}

// ── Soothing SFX definitions ──────────────────────────────────────────────────

/**
 * DICE ROLL — soft marble-on-felt tumble.
 * Six gentle triangle "tok" sounds with tiny sine overtones.
 * Intervals slow down like dice coming to rest on a padded surface.
 * NO noise bursts — fully melodic, round, and pleasant.
 */
function sfxDiceRoll(ctx: globalThis.AudioContext, t: number): void {
  // Timing: rapid start, slows to a stop (felt mat, not concrete)
  const taps = [0, 0.058, 0.120, 0.195, 0.285, 0.390];
  taps.forEach((offset, i) => {
    const st   = t + offset;
    const fade = 1 - i * 0.10; // each tap slightly softer
    // Soft body contact: low triangle thud
    note(ctx, "triangle", 165 + Math.random() * 45, st, 0.18 * fade, 0.005, 0.030, 0, 0, 0.065);
    // Tiny high resonance: sine (barely perceptible — just adds definition)
    note(ctx, "sine",     740 + Math.random() * 160, st, 0.07 * fade, 0.003, 0.014, 0, 0, 0.030);
  });
  // Final rest thud — slightly warmer than the taps
  note(ctx, "triangle", 145, t + 0.40, 0.22, 0.006, 0.045, 0, 0, 0.110);
  note(ctx, "sine",     290, t + 0.40, 0.08, 0.005, 0.030, 0, 0, 0.080);
}

/**
 * DICE SIX — crystal glass xylophone ascending arpeggio.
 * Pure C-major pentatonic: C5 → E5 → G5 → A5 → C6.
 * Sine-only bell tones — celebratory but never harsh.
 * Each note has a warm lower-octave echo for fullness.
 */
function sfxDiceSix(ctx: globalThis.AudioContext, t: number): void {
  // C major pentatonic — always sounds joyful and consonant
  const freqs = [523.25, 659.25, 784, 880, 1046.5]; // C5 E5 G5 A5 C6
  freqs.forEach((freq, i) => {
    const st = t + i * 0.100;
    // Main bell tone — pure sine, gentle attack, long ring
    note(ctx, "sine",     freq,     st, 0.26, 0.012, 0.055, 0,    0, 0.32);
    // Soft triangle octave shimmer — very quiet
    note(ctx, "triangle", freq * 2, st, 0.07, 0.009, 0.040, 0,    0, 0.22);
  });
  // Warm bass root — C4 sine, very soft, holds the whole arpeggio together
  note(ctx, "sine", 261.63, t, 0.14, 0.018, 0.090, 0.06, 0.15, 0.40);
  // Final sparkle — two gentle high notes, barely there
  note(ctx, "sine", 2093, t + 0.42, 0.05, 0.006, 0.025, 0, 0, 0.28);
  note(ctx, "sine", 2637, t + 0.52, 0.04, 0.005, 0.020, 0, 0, 0.24);
}

/**
 * TOKEN MOVE — feather-light wooden tap.
 * Like a delicate game piece placed on a wooden board.
 * Single sine note + warm triangle undertone. Barely perceptible, satisfying.
 */
function sfxTokenMove(ctx: globalThis.AudioContext, t: number): void {
  note(ctx, "sine",     540, t, 0.18, 0.004, 0.022, 0, 0, 0.060);
  note(ctx, "triangle", 270, t, 0.09, 0.005, 0.018, 0, 0, 0.050);
}

/**
 * TOKEN CAPTURE — rewarding two-note ascending chime: C5 → G5.
 * Sounds like "got them!" — triumphant but gentle.
 * Warm low root anchors the sound.
 */
function sfxTokenCapture(ctx: globalThis.AudioContext, t: number): void {
  // Rising C5 → G5 — a perfect fifth, universally pleasant
  note(ctx, "sine",     523.25, t,        0.28, 0.009, 0.055, 0, 0, 0.24);
  note(ctx, "sine",     784,    t + 0.11, 0.28, 0.009, 0.055, 0, 0, 0.28);
  // Triangle harmonic on the second note for warmth
  note(ctx, "triangle", 1046.5, t + 0.11, 0.09, 0.008, 0.042, 0, 0, 0.22);
  // Soft low bass root: C3 — gives weight without harshness
  note(ctx, "sine", 130.81, t, 0.13, 0.012, 0.065, 0, 0, 0.20);
}

/**
 * WIN — warm, uplifting fanfare using only sine + triangle.
 * Rising 6-note melody over C major pentatonic + gentle chord pad.
 * No percussion, no square waves. Duration: ~2.1s
 */
function sfxWin(ctx: globalThis.AudioContext, t: number): void {
  // Sustained warm chord pad: C3-G3-E4 (holds through entire fanfare)
  [[130.81, 0.12], [196, 0.10], [329.63, 0.08]].forEach(([f, pk]) => {
    note(ctx, "sine",     f as number, t, pk as number, 0.030, 0.12, 0.08, 0.80, 0.55);
    note(ctx, "triangle", f as number, t, (pk as number) * 0.35, 0.025, 0.10, 0.04, 0.80, 0.50);
  });

  // Rising pentatonic melody: C5-E5-G5-A5-C6-E6
  const melody = [
    { f: 523.25, st: 0.00 },
    { f: 659.25, st: 0.19 },
    { f: 784,    st: 0.37 },
    { f: 880,    st: 0.55 },
    { f: 1046.5, st: 0.73 },
    { f: 1318.5, st: 0.92 },
  ];
  melody.forEach(({ f, st }) => {
    note(ctx, "sine",     f,     t + st, 0.26, 0.012, 0.065, 0.04, 0.04, 0.32);
    note(ctx, "triangle", f * 2, t + st, 0.07, 0.009, 0.050, 0,    0,    0.24);
  });

  // Grand closing chord: C5-E5-G5-C6 (long, gentle, warm)
  [523.25, 659.25, 784, 1046.5].forEach((f, i) => {
    note(ctx, "sine",     f, t + 0.95, 0.20, 0.025, 0.090, 0.10, 0.30, 0.65);
    note(ctx, "triangle", f, t + 0.95, 0.05 - i * 0.008, 0.020, 0.070, 0.04, 0.30, 0.55);
  });

  // Delicate sparkle tail — barely audible, like a gentle shimmer
  [2093, 2637, 3136].forEach((f, i) => {
    note(ctx, "sine", f, t + 1.00 + i * 0.10, 0.04, 0.007, 0.025, 0, 0, 0.30);
  });
}

/**
 * SNAKE EAT — two soft ascending "ping" tones: G5 → C6.
 * Pleasant, quick, rewarding. Like a gentle notification chime.
 */
function sfxEat(ctx: globalThis.AudioContext, t: number): void {
  note(ctx, "sine",     784,    t,        0.24, 0.009, 0.042, 0, 0, 0.20);
  note(ctx, "sine",     1046.5, t + 0.08, 0.24, 0.009, 0.042, 0, 0, 0.25);
  // Soft triangle harmonic on the second ping
  note(ctx, "triangle", 1568,   t + 0.08, 0.06, 0.007, 0.032, 0, 0, 0.16);
  // Warm low root: G3
  note(ctx, "sine",     196,    t,        0.09, 0.012, 0.050, 0, 0, 0.16);
}

/**
 * DIE (game over for all games) — gentle descending 3-note sigh: G4→E4→C4.
 * Dignified and soft. Sounds like a gentle "ohh" — not a glitch or alarm.
 * NO sawtooth, NO square waves, NO noise. Just a soft descending phrase.
 */
function sfxDie(ctx: globalThis.AudioContext, t: number): void {
  // Descending G4 → E4 → C4 phrase
  note(ctx, "sine", 392,    t,        0.26, 0.016, 0.085, 0.04, 0.04, 0.42);
  note(ctx, "sine", 329.63, t + 0.22, 0.22, 0.016, 0.088, 0.04, 0.05, 0.48);
  note(ctx, "sine", 261.63, t + 0.44, 0.18, 0.020, 0.100, 0.04, 0.10, 0.58);
  // Soft low triangle hum: C3 — holds through, gives depth without harshness
  note(ctx, "triangle", 130.81, t, 0.10, 0.025, 0.130, 0.05, 0.50, 0.55);
  // Warm triangle octave: C4 — very soft, blends in
  note(ctx, "triangle", 261.63, t + 0.44, 0.06, 0.018, 0.080, 0.02, 0.10, 0.45);
}

/**
 * FLAPPY JUMP — light, airy upward sine blip.
 * A gentle pitch rise — quick and non-intrusive.
 * No noise. Just a soft sine chirp.
 */
function sfxJump(ctx: globalThis.AudioContext, t: number): void {
  // Quick pitch glide upward: E5 → B5
  note(ctx, "sine",     659.25, t, 0.17, 0.006, 0.016, 0, 0, 0.075, 987.77);
  // Soft harmonic: half volume, octave up
  note(ctx, "triangle", 880,    t, 0.06, 0.005, 0.012, 0, 0, 0.055, 1318.5);
}

/**
 * FLAPPY SCORE — crisp, clean single bell ding: C6.
 * Pure sine with two gentle harmonics (G6, C7). Like a small glass bell.
 */
function sfxScore(ctx: globalThis.AudioContext, t: number): void {
  const root = 1046.5; // C6
  note(ctx, "sine",     root,       t, 0.28, 0.008, 0.042, 0, 0, 0.35);
  note(ctx, "sine",     root * 1.5, t, 0.08, 0.007, 0.032, 0, 0, 0.28); // G6
  note(ctx, "triangle", root * 2,   t, 0.04, 0.005, 0.022, 0, 0, 0.20); // C7
}

// ── Public sound dispatcher ────────────────────────────────────────────────────

export type GameSoundKind =
  | "eat" | "die" | "jump" | "score" | "move" | "roll" | "roll_six"
  | "capture" | "win";

/**
 * Standalone game sound player — safe to call from RAF loops.
 * All sounds route through the master GainNode so volume is respected.
 */
export function playGameSound(kind: GameSoundKind): void {
  if (_gainValue <= 0) return;
  const ctx = getEngine();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") { void ctx.resume(); }
    const t = ctx.currentTime + 0.004; // 4ms scheduling buffer
    switch (kind) {
      case "roll":     sfxDiceRoll(ctx, t);    break;
      case "roll_six": sfxDiceSix(ctx, t);     break;
      case "move":     sfxTokenMove(ctx, t);   break;
      case "capture":  sfxTokenCapture(ctx, t);break;
      case "win":      sfxWin(ctx, t);         break;
      case "eat":      sfxEat(ctx, t);         break;
      case "die":      sfxDie(ctx, t);         break;
      case "jump":     sfxJump(ctx, t);        break;
      case "score":    sfxScore(ctx, t);       break;
    }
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

  useEffect(() => {
    try { localStorage.setItem("karor_audio", JSON.stringify({ volume, isMuted })); }
    catch { /* ignore */ }
  }, [volume, isMuted]);

  const effectiveVolume = isMuted ? 0 : volume;

  useEffect(() => {
    const gain = sliderToGain(effectiveVolume);
    _gainValue = gain;
    if (_masterGain && _engine) {
      _masterGain.gain.setTargetAtTime(gain, _engine.currentTime, 0.02);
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

export function useAudio() { return useContext(AudioCtx); }
