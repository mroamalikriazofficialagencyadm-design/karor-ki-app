/**
 * RatingGate — mandatory 5-star rating overlay.
 *
 * Shown once per user (guests see it too, per-device).
 * The "Proceed" button stays disabled until exactly 5 stars are selected.
 * On confirm, rating is saved to DB and the gate is permanently dismissed.
 */
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Star, Loader2, Sparkles } from "lucide-react";

const BASE = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
const api  = (p: string) => `${BASE}/api${p}`;

const LS_KEY = "karor_has_rated";

interface Props {
  userId:   string;
  isGuest:  boolean;
  children: React.ReactNode;
}

export function RatingGate({ userId, isGuest, children }: Props) {
  const [checked,  setChecked]  = useState(false);
  const [show,     setShow]     = useState(false);
  const [stars,    setStars]    = useState(0);
  const [hovered,  setHovered]  = useState(0);
  const [saving,   setSaving]   = useState(false);
  const [nudge,    setNudge]    = useState(false);

  useEffect(() => {
    // Check if already rated (localStorage fast-path)
    if (localStorage.getItem(LS_KEY) === "1") {
      setChecked(true);
      return;
    }
    // Guests: show gate after first visit
    if (isGuest) {
      setTimeout(() => setShow(true), 1200);
      setChecked(true);
      return;
    }
    // Verified users: check DB
    fetch(api(`/user/rating/${userId}`))
      .then(r => r.json() as Promise<{ rated: boolean }>)
      .then(d => {
        if (d.rated) {
          localStorage.setItem(LS_KEY, "1");
          setChecked(true);
        } else {
          setTimeout(() => setShow(true), 1200);
          setChecked(true);
        }
      })
      .catch(() => setChecked(true)); // fail-open: don't block on API error
  }, [userId, isGuest]);

  async function handleConfirm() {
    if (stars < 5) {
      setNudge(true);
      setTimeout(() => setNudge(false), 1400);
      return;
    }
    setSaving(true);
    try {
      await fetch(api("/user/rating"), {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ userId, rating: stars }),
      });
    } catch { /* fail-open */ }
    localStorage.setItem(LS_KEY, "1");
    setSaving(false);
    setShow(false);
  }

  const activeStars = hovered || stars;

  return (
    <>
      {children}

      <AnimatePresence>
        {show && (
          <motion.div
            key="rating-gate"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.88)", backdropFilter: "blur(12px)" }}
          >
            <motion.div
              initial={{ scale: 0.88, opacity: 0, y: 24 }}
              animate={{ scale: 1,    opacity: 1, y: 0  }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={{ type: "spring", damping: 22, stiffness: 280 }}
              className="w-full max-w-sm rounded-3xl overflow-hidden border border-white/10"
              style={{ background: "linear-gradient(145deg, #1a1040, #0f0825)" }}
            >
              {/* Header glow strip */}
              <div className="h-1 w-full" style={{ background: "linear-gradient(90deg, #7c3aed, #a855f7, #ec4899)" }} />

              <div className="p-8 flex flex-col items-center gap-6 text-center">
                {/* Icon */}
                <div className="relative">
                  <div className="w-20 h-20 rounded-2xl flex items-center justify-center"
                    style={{ background: "linear-gradient(135deg, rgba(124,58,237,0.3), rgba(168,85,247,0.15))", boxShadow: "0 0 40px rgba(124,58,237,0.3)" }}>
                    <Sparkles className="w-10 h-10 text-purple-400" />
                  </div>
                </div>

                {/* Text */}
                <div className="space-y-2">
                  <h2 className="text-2xl font-bold text-white tracking-tight">Unlock Premium Access</h2>
                  <p className="text-white/50 text-sm leading-relaxed">
                    Rate your experience to unlock full access to all features and content.
                  </p>
                </div>

                {/* Stars */}
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map(n => (
                    <button
                      key={n}
                      onClick={() => setStars(n)}
                      onMouseEnter={() => setHovered(n)}
                      onMouseLeave={() => setHovered(0)}
                      className="transition-transform hover:scale-110 active:scale-95"
                    >
                      <Star
                        className="w-10 h-10 transition-all duration-150"
                        style={{
                          color:  n <= activeStars ? "#facc15" : "rgba(255,255,255,0.15)",
                          fill:   n <= activeStars ? "#facc15" : "transparent",
                          filter: n <= activeStars ? "drop-shadow(0 0 6px #facc1580)" : "none",
                        }}
                      />
                    </button>
                  ))}
                </div>

                {/* Nudge message */}
                <AnimatePresence>
                  {nudge && (
                    <motion.p
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="text-yellow-400 text-xs font-medium -mt-2"
                    >
                      Please give us 5 stars to unlock premium access ⭐
                    </motion.p>
                  )}
                </AnimatePresence>

                {/* Star label */}
                {stars > 0 && !nudge && (
                  <p className="text-white/40 text-xs -mt-2">
                    {["", "Poor", "Fair", "Good", "Great", "Excellent! 🎉"][stars]}
                  </p>
                )}

                {/* CTA Button */}
                <button
                  onClick={handleConfirm}
                  disabled={saving}
                  className="w-full py-3.5 rounded-2xl font-bold text-white text-sm transition-all duration-200 flex items-center justify-center gap-2 relative overflow-hidden"
                  style={{
                    background: stars === 5
                      ? "linear-gradient(135deg, #7c3aed, #a855f7)"
                      : "rgba(255,255,255,0.06)",
                    color:      stars === 5 ? "#fff" : "rgba(255,255,255,0.3)",
                    boxShadow:  stars === 5 ? "0 0 24px rgba(124,58,237,0.4)" : "none",
                    cursor:     stars === 5 ? "pointer" : "not-allowed",
                  }}
                >
                  {saving
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : stars === 5
                    ? "🚀 Get Premium Access"
                    : "Select 5 stars to continue"}
                </button>

                <p className="text-white/20 text-[10px]">
                  Your feedback helps us serve 195 countries better
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
