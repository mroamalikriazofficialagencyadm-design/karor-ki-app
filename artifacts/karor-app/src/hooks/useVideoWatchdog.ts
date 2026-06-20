/**
 * useVideoWatchdog — Silent video stall detector + auto-recovery trigger.
 *
 * Monitors a <video> element's currentTime every `checkIntervalMs` (default 3s).
 * If currentTime stops advancing for `stallThresholdMs` (default 5s) while the
 * video is supposed to be playing, fires `onStall()` so the parent can switch
 * feeds, reload the stream, or take any other corrective action.
 *
 * All recovery is silent — this hook emits no UI changes itself.
 *
 * Designed specifically for HLS live streams where network variance causes
 * frequent short stalls that the browser won't self-report as an error.
 */
import { useEffect, useRef } from "react";

interface Options {
  onStall:           () => void;
  enabled?:          boolean;
  stallThresholdMs?: number;
  checkIntervalMs?:  number;
}

export function useVideoWatchdog(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  {
    onStall,
    enabled          = true,
    stallThresholdMs = 5_000,
    checkIntervalMs  = 3_000,
  }: Options,
): void {
  const lastTimeRef    = useRef<number>(-1);
  const stallStartRef  = useRef<number | null>(null);
  const onStallRef     = useRef(onStall);

  useEffect(() => { onStallRef.current = onStall; }, [onStall]);

  useEffect(() => {
    if (!enabled) return;
    const video = videoRef.current;
    if (!video) return;

    lastTimeRef.current   = -1;
    stallStartRef.current = null;

    const check = () => {
      if (video.paused || video.ended || video.readyState < 2 || video.seeking) {
        lastTimeRef.current   = -1;
        stallStartRef.current = null;
        return;
      }

      const now  = Date.now();
      const time = video.currentTime;

      if (lastTimeRef.current < 0) {
        lastTimeRef.current   = time;
        stallStartRef.current = null;
        return;
      }

      const advanced = Math.abs(time - lastTimeRef.current);
      if (advanced >= 0.05) {
        lastTimeRef.current   = time;
        stallStartRef.current = null;
      } else {
        if (stallStartRef.current === null) stallStartRef.current = now;
        if (now - stallStartRef.current >= stallThresholdMs) {
          stallStartRef.current = null;
          lastTimeRef.current   = -1;
          onStallRef.current();
        }
      }
    };

    const resetTracking = () => {
      lastTimeRef.current   = -1;
      stallStartRef.current = null;
    };

    video.addEventListener("play",    resetTracking);
    video.addEventListener("playing", resetTracking);
    video.addEventListener("seeking", resetTracking);

    const id = setInterval(check, checkIntervalMs);

    return () => {
      clearInterval(id);
      video.removeEventListener("play",    resetTracking);
      video.removeEventListener("playing", resetTracking);
      video.removeEventListener("seeking", resetTracking);
    };
  }, [videoRef, enabled, stallThresholdMs, checkIntervalMs]);
}
