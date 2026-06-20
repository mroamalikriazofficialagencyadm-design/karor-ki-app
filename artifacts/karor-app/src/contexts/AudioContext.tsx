/**
 * AudioContext — global volume + mute state for gaming and media sections.
 * Persists to localStorage so settings survive page refreshes.
 * effectiveVolume = isMuted ? 0 : volume
 */
import {
  createContext, useContext, useState, useCallback,
  useEffect, type ReactNode,
} from "react";

interface AudioContextValue {
  volume:          number;
  isMuted:         boolean;
  effectiveVolume: number;
  setVolume:       (v: number) => void;
  toggleMute:      () => void;
}

const AudioCtx = createContext<AudioContextValue>({
  volume:          0.7,
  isMuted:         false,
  effectiveVolume: 0.7,
  setVolume:       () => undefined,
  toggleMute:      () => undefined,
});

function readStorage(): { volume: number; isMuted: boolean } {
  try {
    const raw = localStorage.getItem("karor_audio");
    if (raw) {
      const parsed = JSON.parse(raw) as { volume?: number; isMuted?: boolean };
      return {
        volume:  typeof parsed.volume  === "number" ? Math.min(1, Math.max(0, parsed.volume)) : 0.7,
        isMuted: typeof parsed.isMuted === "boolean" ? parsed.isMuted : false,
      };
    }
  } catch { /* ignore */ }
  return { volume: 0.7, isMuted: false };
}

export function AudioProvider({ children }: { children: ReactNode }) {
  const [volume,  setVolumeState]  = useState(() => readStorage().volume);
  const [isMuted, setIsMuted]      = useState(() => readStorage().isMuted);

  useEffect(() => {
    try {
      localStorage.setItem("karor_audio", JSON.stringify({ volume, isMuted }));
    } catch { /* ignore */ }
  }, [volume, isMuted]);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolumeState(clamped);
    if (clamped > 0 && isMuted) setIsMuted(false);
  }, [isMuted]);

  const toggleMute = useCallback(() => setIsMuted(m => !m), []);

  const effectiveVolume = isMuted ? 0 : volume;

  return (
    <AudioCtx.Provider value={{ volume, isMuted, effectiveVolume, setVolume, toggleMute }}>
      {children}
    </AudioCtx.Provider>
  );
}

export function useAudio() {
  return useContext(AudioCtx);
}
