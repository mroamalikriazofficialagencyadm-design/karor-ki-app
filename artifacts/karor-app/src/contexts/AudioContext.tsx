/**
 * AudioContext — global volume + mute state + professional synthesized SFX engine.
 *
 * All sounds are procedurally synthesized using the Web Audio API — no audio files
 * needed, zero loading time, sub-5ms trigger latency (hardware sample-accurate).
 *
 * Design:
 *  • Master GainNode (0–2.5× boost): 100% slider = 2.5× amplification
 *  • Each sound is a dedicated multi-layer synthesizer:
 *      - Noise buffers  → percussion, impacts, dice rattle
 *      - Oscillator FM  → bells, synth leads
 *      - ADSR envelopes → punchy transients + smooth release
 *      - Chord voicings → harmonically rich victory fanfares
 *  • Sounds trigger at ctx.currentTime — sample-accurate, zero perceptible latency
 *  • Default volume: 1.0 (100%)
 */
import {
  createContext, useContext, useState, useCallback,
  useEffect, type ReactNode,
} from "react";

// ── Web Audio singleton ────────────────────────────────────────────────────────
let _engine:      globalThis.AudioContext | null = null;
let _masterGain:  GainNode | null = null;
let _noiseBuffer: AudioBuffer | null = null;
let _gainValue    = 2.5;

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
      // Pre-build a 2-second noise buffer at init — reused by all percussion sounds
      const sr  = _engine.sampleRate;
      const len = sr * 2;
      _noiseBuffer = _engine.createBuffer(1, len, sr);
      const d = _noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (_engine.state === "suspended") void _engine.resume();
    return _engine;
  } catch { return null; }
}

/** Map slider 0–1 → Web Audio gain 0–2.5 */
function sliderToGain(v: number): number { return v * 2.5; }

// ── Low-level synthesis primitives ────────────────────────────────────────────

/** Connect any AudioNode through the master gain to speakers. */
function out(ctx: globalThis.AudioContext, node: AudioNode): AudioNode {
  node.connect(_masterGain!);
  return node;
}

/** Noise source (uses pre-built buffer for instant start, no GC). */
function noise(ctx: globalThis.AudioContext): AudioBufferSourceNode {
  const n = ctx.createBufferSource();
  n.buffer = _noiseBuffer!;
  n.loop   = true;
  return n;
}

/**
 * Oscillator with optional frequency glide.
 * Returns the oscillator; caller is responsible for connecting + scheduling.
 */
function osc(
  ctx: globalThis.AudioContext,
  type: OscillatorType,
  freq: number,
  startT: number,
  endFreq?: number,
  glideT?: number,
): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, startT);
  if (endFreq !== undefined && glideT !== undefined) {
    o.frequency.linearRampToValueAtTime(endFreq, startT + glideT);
  }
  return o;
}

/**
 * ADSR gain envelope — applied to a GainNode starting at `startT`.
 * Returns the GainNode (already configured, not yet connected).
 */
function adsr(
  ctx: globalThis.AudioContext,
  startT: number,
  peakGain: number,
  attack: number,
  decay: number,
  sustainGain: number,
  sustainDur: number,
  release: number,
): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, startT);
  g.gain.linearRampToValueAtTime(peakGain,    startT + attack);
  g.gain.linearRampToValueAtTime(sustainGain, startT + attack + decay);
  g.gain.setValueAtTime(sustainGain,          startT + attack + decay + sustainDur);
  g.gain.exponentialRampToValueAtTime(
    0.0001,
    startT + attack + decay + sustainDur + release,
  );
  return g;
}

/** Simple one-shot: oscillator → gain envelope → master. */
function note(
  ctx: globalThis.AudioContext,
  type: OscillatorType,
  freq: number,
  startT: number,
  peak: number,
  attack: number,
  decay: number,
  sustain: number,
  sustainDur: number,
  release: number,
  endFreq?: number,
): void {
  const total = attack + decay + sustainDur + release + 0.02;
  const o = osc(ctx, type, freq, startT, endFreq, attack + decay);
  const g = adsr(ctx, startT, peak, attack, decay, sustain, sustainDur, release);
  o.connect(g); g.connect(_masterGain!);
  o.start(startT); o.stop(startT + total);
}

/** Noise burst through a BiquadFilter → ADSR → master. */
function percussionBurst(
  ctx: globalThis.AudioContext,
  filterType: BiquadFilterType,
  freq: number,
  Q: number,
  startT: number,
  peak: number,
  attack: number,
  decay: number,
  release: number,
): void {
  const total = attack + decay + release + 0.01;
  const n = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type      = filterType;
  f.frequency.value = freq;
  f.Q.value   = Q;
  const g = adsr(ctx, startT, peak, attack, decay, 0, 0, release);
  n.connect(f); f.connect(g); g.connect(_masterGain!);
  n.start(startT); n.stop(startT + total);
}

// ── Professional SFX definitions ───────────────────────────────────────────────

/**
 * DICE ROLL — physical rattling dice sound.
 * Stochastic noise bursts through bandpass, tempo slowing like dice coming to rest.
 */
function sfxDiceRoll(ctx: globalThis.AudioContext, t: number): void {
  // 9 noise puffs — intervals slow from 45ms to 120ms
  const intervals = [0, 45, 90, 135, 185, 250, 330, 430, 550].map(ms => ms / 1000);
  for (const offset of intervals) {
    const st = t + offset;
    // Main rattle burst
    percussionBurst(ctx, "bandpass", 900 + Math.random() * 400, 3.5, st, 0.5, 0.003, 0.04, 0.06);
    // Secondary low-freq thud (table contact)
    percussionBurst(ctx, "lowpass",  220 + Math.random() * 80,  1.2, st, 0.35, 0.002, 0.025, 0.04);
  }
  // Final hard stop "thunk" at the end
  percussionBurst(ctx, "lowpass", 160, 1.0, t + 0.58, 0.7, 0.001, 0.06, 0.12);
}

/**
 * DICE SIX — celebratory ascending arpeggio + sparkle.
 * Bell timbre (sine + sine FM) rising pentatonic: C5-E5-G5-B5-D6.
 */
function sfxDiceSix(ctx: globalThis.AudioContext, t: number): void {
  const freqs = [523.25, 659.25, 784, 987.77, 1174.66]; // C5 E5 G5 B5 D6
  freqs.forEach((freq, i) => {
    const st = t + i * 0.085;
    // Main bell tone — sine with FM shimmer
    note(ctx, "sine",     freq,      st, 0.55, 0.005, 0.06, 0.12, 0.0, 0.22);
    note(ctx, "triangle", freq * 2,  st, 0.18, 0.003, 0.04, 0.06, 0.0, 0.15);
  });
  // Sparkle: high shimmer on the last two notes
  const sparkT = t + 3 * 0.085;
  note(ctx, "sine", 2093, sparkT, 0.15, 0.002, 0.02, 0.05, 0.05, 0.3);
  note(ctx, "sine", 2637, sparkT + 0.05, 0.12, 0.002, 0.02, 0.04, 0.0, 0.28);
}

/**
 * TOKEN MOVE — satisfying "thock" with pitch click.
 * Click transient (noise) + short pitch-up sine.
 */
function sfxTokenMove(ctx: globalThis.AudioContext, t: number): void {
  // Click transient
  percussionBurst(ctx, "bandpass", 1200, 4, t, 0.6, 0.001, 0.018, 0.025);
  // Pitch-up signature
  note(ctx, "sine", 420, t, 0.45, 0.002, 0.018, 0.0, 0.0, 0.055, 840);
}

/**
 * TOKEN CAPTURE — punchy impact with reverberant tail.
 * Low boom + mid crack + delay echo.
 */
function sfxTokenCapture(ctx: globalThis.AudioContext, t: number): void {
  // Low impact body
  note(ctx, "triangle", 90, t, 0.9, 0.001, 0.08, 0.0, 0.0, 0.15, 45);
  // Mid crack
  percussionBurst(ctx, "bandpass", 700, 5, t, 0.65, 0.001, 0.04, 0.07);
  // High crack layer
  percussionBurst(ctx, "highpass", 3500, 2, t, 0.35, 0.001, 0.02, 0.04);
  // Echo: quieter repeat at +120ms
  note(ctx, "triangle", 80, t + 0.12, 0.28, 0.001, 0.05, 0.0, 0.0, 0.12, 40);
  percussionBurst(ctx, "bandpass", 650, 4, t + 0.12, 0.2, 0.001, 0.03, 0.06);
}

/**
 * WIN — triumphant 4-voice fanfare.
 * Major chord stabs + ascending lead melody + bright shimmer tail.
 * Total duration: ~1.8s
 */
function sfxWin(ctx: globalThis.AudioContext, t: number): void {
  // Opening chord STAB (C major: C4-E4-G4-C5)
  const chord1 = [261.63, 329.63, 392, 523.25];
  chord1.forEach(f => {
    note(ctx, "square",   f,     t, 0.30, 0.003, 0.05, 0.18, 0.05, 0.12);
    note(ctx, "triangle", f * 2, t, 0.15, 0.003, 0.04, 0.10, 0.05, 0.10);
  });
  // Second chord stab at +0.35s (G major: G4-B4-D5-G5)
  const chord2 = [392, 493.88, 587.33, 784];
  chord2.forEach(f => {
    note(ctx, "square",   f,     t + 0.35, 0.28, 0.003, 0.04, 0.16, 0.05, 0.12);
    note(ctx, "triangle", f * 2, t + 0.35, 0.12, 0.003, 0.04, 0.08, 0.05, 0.10);
  });
  // Melody line over the top: C5-E5-G5-C6-E6
  const melody = [
    { f: 523.25, st: t + 0.0  },
    { f: 659.25, st: t + 0.18 },
    { f: 784,    st: t + 0.35 },
    { f: 1046.5, st: t + 0.55 },
    { f: 1318.5, st: t + 0.72 },
  ];
  melody.forEach(({ f, st }) => {
    note(ctx, "sine",     f,     st, 0.55, 0.004, 0.05, 0.18, 0.02, 0.20);
    note(ctx, "triangle", f * 2, st, 0.18, 0.003, 0.04, 0.06, 0.0,  0.18);
  });
  // Final grand chord at +0.72s (C major high: E5-G5-C6-E6)
  const finalChord = [659.25, 784, 1046.5, 1318.5];
  finalChord.forEach(f => {
    note(ctx, "sine",     f, t + 0.75, 0.45, 0.005, 0.06, 0.20, 0.10, 0.40);
    note(ctx, "square",   f, t + 0.75, 0.20, 0.005, 0.06, 0.14, 0.10, 0.35);
  });
  // Shimmer tail — very high pitched sparkle
  [2093, 2637, 3136].forEach((f, i) => {
    note(ctx, "sine", f, t + 0.80 + i * 0.08, 0.12, 0.002, 0.02, 0.0, 0.0, 0.35);
  });
  // Percussion hit on the downbeats
  percussionBurst(ctx, "lowpass",  200, 1.5, t,        0.8, 0.001, 0.06, 0.15);
  percussionBurst(ctx, "lowpass",  180, 1.5, t + 0.35, 0.6, 0.001, 0.05, 0.12);
  percussionBurst(ctx, "bandpass", 900, 3,   t,        0.5, 0.001, 0.03, 0.06);
  percussionBurst(ctx, "bandpass", 850, 3,   t + 0.35, 0.4, 0.001, 0.03, 0.06);
}

/**
 * SNAKE EAT — satisfying rising blip with bell overtone.
 * Quick pitch-glide + harmonic partial.
 */
function sfxEat(ctx: globalThis.AudioContext, t: number): void {
  note(ctx, "sine",     440,  t, 0.60, 0.003, 0.025, 0.0, 0.0, 0.10, 1100);
  note(ctx, "triangle", 880,  t, 0.25, 0.002, 0.018, 0.0, 0.0, 0.08, 1760);
  note(ctx, "sine",     1320, t, 0.10, 0.001, 0.012, 0.0, 0.0, 0.06);
}

/**
 * SNAKE/FLAPPY DIE — dramatic falling sweep + impact thud.
 * Sawtooth glide down + distorted low boom.
 */
function sfxDie(ctx: globalThis.AudioContext, t: number): void {
  // Falling pitch glide
  note(ctx, "sawtooth", 660,  t, 0.50, 0.005, 0.0, 0.30, 0.0, 0.20, 55);
  note(ctx, "square",   330,  t, 0.30, 0.005, 0.0, 0.28, 0.0, 0.18, 28);
  // Impact thud
  percussionBurst(ctx, "lowpass",  120, 1.0, t,        0.80, 0.001, 0.08, 0.18);
  percussionBurst(ctx, "bandpass", 600, 4,   t,        0.45, 0.001, 0.04, 0.08);
  percussionBurst(ctx, "highpass", 4000, 2,  t + 0.01, 0.25, 0.001, 0.03, 0.06);
}

/**
 * FLAPPY JUMP — light breathy whoosh + short sine chirp.
 */
function sfxJump(ctx: globalThis.AudioContext, t: number): void {
  // Noise whoosh (bandpass up-sweep via frequency modulation)
  const n = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(300, t);
  f.frequency.linearRampToValueAtTime(1800, t + 0.10);
  f.Q.value = 2.5;
  const g = adsr(ctx, t, 0.42, 0.004, 0.04, 0.0, 0.0, 0.06);
  n.connect(f); f.connect(g); g.connect(_masterGain!);
  n.start(t); n.stop(t + 0.18);
  // Pitch chirp
  note(ctx, "sine", 520, t, 0.35, 0.003, 0.015, 0.0, 0.0, 0.07, 1040);
}

/**
 * FLAPPY SCORE — clean musical ding (bell timbre).
 */
function sfxScore(ctx: globalThis.AudioContext, t: number): void {
  const freq = 1046.5; // C6
  note(ctx, "sine",     freq,      t, 0.60, 0.003, 0.04, 0.10, 0.0, 0.28);
  note(ctx, "triangle", freq * 2,  t, 0.22, 0.002, 0.03, 0.06, 0.0, 0.22);
  note(ctx, "sine",     freq * 3,  t, 0.10, 0.001, 0.02, 0.0,  0.0, 0.16);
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
  if (!ctx || !_noiseBuffer) return;
  try {
    if (ctx.state === "suspended") { void ctx.resume(); }
    const t = ctx.currentTime + 0.003; // 3ms scheduling buffer — still imperceptible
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
