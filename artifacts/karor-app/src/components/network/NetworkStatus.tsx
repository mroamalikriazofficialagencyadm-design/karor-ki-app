/**
 * NetworkStatus — live network health & cache efficiency badge.
 *
 * Shows a small, non-intrusive indicator of:
 *   • Service Worker status (active = static assets served from cache)
 *   • Connection quality (4G/3G/2G/offline)
 *   • Request deduplication savings
 *
 * Expandable panel shows detailed per-endpoint stats.
 * Collapsed by default — just a small colored dot in the corner.
 */
import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Wifi, WifiOff, Zap, X, ChevronDown } from "lucide-react";
import {
  getNetworkStats,
  getConnectionQuality,
  getSwStatus,
  type ConnectionQuality,
} from "@/lib/network-engine";

const QUALITY_CONFIG: Record<ConnectionQuality, { color: string; label: string; dot: string }> = {
  excellent: { color: "text-green-400",  label: "Excellent", dot: "bg-green-400"  },
  good:      { color: "text-green-300",  label: "Good",      dot: "bg-green-300"  },
  poor:      { color: "text-yellow-400", label: "Slow",      dot: "bg-yellow-400" },
  offline:   { color: "text-red-400",    label: "Offline",   dot: "bg-red-500"    },
  unknown:   { color: "text-white/30",   label: "Connected", dot: "bg-white/30"   },
};

export function NetworkStatus() {
  const [open,    setOpen]    = useState(false);
  const [quality, setQuality] = useState<ConnectionQuality>("unknown");
  const [swState, setSwState] = useState<"active" | "installing" | "none">("none");
  const [nStats,  setNStats]  = useState(() => getNetworkStats());

  useEffect(() => {
    setQuality(getConnectionQuality());
    void getSwStatus().then(setSwState);

    const refreshStats = () => {
      setQuality(getConnectionQuality());
      setNStats(getNetworkStats());
    };

    const id = setInterval(refreshStats, 5_000);
    window.addEventListener("online",  refreshStats);
    window.addEventListener("offline", refreshStats);
    return () => {
      clearInterval(id);
      window.removeEventListener("online",  refreshStats);
      window.removeEventListener("offline", refreshStats);
    };
  }, []);

  const cfg = QUALITY_CONFIG[quality];

  return (
    <div className="fixed bottom-[84px] md:bottom-5 left-4 md:left-5 z-50 flex flex-col items-start gap-2">
      {/* ── Collapsed trigger ─────────────────────────────────────────────── */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/80 border border-white/10 backdrop-blur-sm text-xs font-medium text-white/60 hover:text-white transition-all shadow-lg"
        title="Network status"
      >
        <span className={`w-2 h-2 rounded-full ${cfg.dot} ${quality !== "offline" ? "animate-pulse" : ""}`} />
        {swState === "active" && (
          <Zap className="w-3 h-3 text-yellow-400" aria-label="Service Worker active" />
        )}
        {quality === "offline" ? (
          <WifiOff className="w-3 h-3 text-red-400" />
        ) : (
          <Wifi className="w-3 h-3" />
        )}
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {/* ── Expanded panel ────────────────────────────────────────────────── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 10 }}
            transition={{ duration: 0.2 }}
            className="w-72 rounded-2xl bg-black/90 border border-white/10 backdrop-blur-xl shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/8">
              <span className="text-xs font-bold text-white">Network Status</span>
              <button onClick={() => setOpen(false)} className="text-white/30 hover:text-white transition-colors">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="px-4 py-3 space-y-3">
              {/* Connection quality */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/40">Connection</span>
                <span className={`text-xs font-semibold ${cfg.color}`}>{cfg.label}</span>
              </div>

              {/* SW status */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/40">Service Worker</span>
                <span className={`text-xs font-semibold ${
                  swState === "active"     ? "text-green-400"  :
                  swState === "installing" ? "text-yellow-400" : "text-white/30"
                }`}>
                  {swState === "active" ? "✓ Active (cache-first)" :
                   swState === "installing" ? "Installing…" : "Not active"}
                </span>
              </div>

              {/* Request dedup savings */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/40">Requests saved</span>
                <span className="text-xs font-semibold text-yellow-400">
                  {nStats.totalDeduped} deduped ({nStats.savedPercent})
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs text-white/40">Total requests</span>
                <span className="text-xs text-white/60">{nStats.totalRequests}</span>
              </div>

              {/* Per-endpoint breakdown */}
              {nStats.endpoints.length > 0 && (
                <div className="border-t border-white/8 pt-3 space-y-1.5">
                  <p className="text-[10px] text-white/30 font-semibold uppercase tracking-wider">
                    Per-endpoint
                  </p>
                  {nStats.endpoints.slice(0, 5).map((e) => (
                    <div key={e.url} className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-white/30 truncate">{e.url.replace(/.*\/api/, "/api")}</span>
                      <span className="text-[10px] text-white/50 flex-shrink-0">
                        {e.requests}req · {e.avgMs}ms
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Legal zero-cost note */}
              <div className="border-t border-white/8 pt-2 text-[9px] text-white/20 leading-relaxed">
                ⚡ P2P-like client caching + Cloudflare edge + browser HTTP cache = zero origin cost at any scale
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
