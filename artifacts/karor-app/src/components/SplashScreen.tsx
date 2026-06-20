/**
 * SplashScreen — branded app loading screen shown on cold start.
 *
 * Centering strategy:
 *   • A plain <div> handles the CSS centering (absolute + translate(-50%,-50%))
 *     so it is completely independent of Framer Motion's transform pipeline.
 *   • A child <motion.div> handles the scale+fade animation without any
 *     CSS transform of its own — no conflict with the centering translate.
 *
 * This guarantees the logo sits at the exact geometric centre of the viewport
 * on every device, regardless of browser chrome / address bar / notch height.
 */
import { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";

const HOLD_MS = 1800;
const EXIT_MS = 450;

interface Props {
  onDone: () => void;
}

export function SplashScreen({ onDone }: Props) {
  const [visible, setVisible] = useState(true);

  const dismiss = useCallback(() => {
    setVisible(false);
    setTimeout(onDone, EXIT_MS);
  }, [onDone]);

  useEffect(() => {
    const t = setTimeout(dismiss, HOLD_MS);
    return () => clearTimeout(t);
  }, [dismiss]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: EXIT_MS / 1000, ease: "easeOut" }}
          className="fixed inset-0 z-[99999] bg-[#0d0d0d]"
          aria-label="Loading Karor Ki App"
          role="status"
        >
          {/*
           * CSS centering wrapper — plain div, no Framer Motion transforms.
           * Splits the centering responsibility away from the animated child.
           */}
          <div
            className="absolute flex flex-col items-center gap-5"
            style={{
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
            }}
          >
            {/* Scale + fade animation — no transform properties here */}
            <motion.div
              initial={{ opacity: 0, scale: 0.78 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: 0.08 }}
              className="flex flex-col items-center gap-5"
            >
              {/* App icon */}
              <div
                className="w-28 h-28 rounded-[28px] overflow-hidden"
                style={{
                  boxShadow:
                    "0 8px 40px rgba(212,175,55,0.20), 0 2px 16px rgba(0,0,0,0.8)",
                }}
              >
                <img
                  src={`${import.meta.env.BASE_URL}app-icon.jpg`}
                  alt="Karor Ki App"
                  className="w-full h-full object-cover"
                  draggable={false}
                />
              </div>

              {/* App name + subtitle */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.35 }}
                className="text-center"
              >
                <h1
                  className="text-2xl font-black tracking-tight"
                  style={{
                    background:
                      "linear-gradient(135deg, #fff 0%, #D4AF37 55%, #FFD700 100%)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                    backgroundClip: "text",
                  }}
                >
                  Karor Ki App
                </h1>
                <p className="text-white/35 text-xs mt-1 tracking-wide">
                  Global Safe Streaming · 195 Nations
                </p>
              </motion.div>
            </motion.div>
          </div>

          {/* Pulsing dots — anchored to viewport bottom, never affects centre */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.7 }}
            className="absolute bottom-10 left-0 right-0 flex justify-center gap-2"
          >
            {[0, 1, 2].map((i) => (
              <motion.div
                key={i}
                animate={{ scale: [1, 1.5, 1], opacity: [0.35, 1, 0.35] }}
                transition={{
                  repeat: Infinity,
                  duration: 0.9,
                  delay: i * 0.18,
                  ease: "easeInOut",
                }}
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: "#D4AF37" }}
              />
            ))}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
