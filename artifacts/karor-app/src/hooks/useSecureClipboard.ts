/**
 * useSecureClipboard — copies text to the clipboard and automatically
 * clears it after `clearAfterMs` milliseconds (default 30 s).
 *
 * Prevents other apps reading sensitive data from the OS clipboard.
 */
import { useCallback, useRef } from "react";

export function useSecureClipboard(clearAfterMs = 30_000) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const copySecure = useCallback(
    async (text: string): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(text);

        // Schedule auto-clear
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(async () => {
          try {
            // Only clear if we still own the clipboard content
            const current = await navigator.clipboard.readText();
            if (current === text) await navigator.clipboard.writeText("");
          } catch {
            // Clipboard read may be denied — silently ignore
          }
        }, clearAfterMs);

        return true;
      } catch {
        return false;
      }
    },
    [clearAfterMs],
  );

  return { copySecure };
}
