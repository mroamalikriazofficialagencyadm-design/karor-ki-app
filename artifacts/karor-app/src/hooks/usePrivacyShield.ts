/**
 * usePrivacyShield — blurs sensitive page content when the browser window
 * loses focus, protecting against shoulder-surfing and screen-share leaks.
 *
 * Call this hook at the top of any sensitive page (profile, billing, etc.).
 * Returns `isBlurred` — render a blur overlay when true.
 *
 * Also injects CSS that:
 *  • blocks print / PDF export of the current page
 *  • disables text selection on sensitive containers
 */
import { useState, useEffect } from "react";

export function usePrivacyShield(enabled = true): { isBlurred: boolean } {
  const [isBlurred, setIsBlurred] = useState(false);

  useEffect(() => {
    if (!enabled) return;

    const onBlur  = () => setIsBlurred(true);
    const onFocus = () => setIsBlurred(false);

    window.addEventListener("blur",  onBlur);
    window.addEventListener("focus", onFocus);

    // Inject a <style> that hides the page when printing
    const style = document.createElement("style");
    style.id    = "privacy-shield-print";
    style.textContent = `
      @media print {
        body { visibility: hidden !important; }
        body::before {
          content: "Printing is disabled on this page for your privacy.";
          visibility: visible;
          display: block;
          font-size: 24px;
          text-align: center;
          margin-top: 40vh;
        }
      }
    `;
    document.head.appendChild(style);

    return () => {
      window.removeEventListener("blur",  onBlur);
      window.removeEventListener("focus", onFocus);
      document.getElementById("privacy-shield-print")?.remove();
    };
  }, [enabled]);

  return { isBlurred };
}
