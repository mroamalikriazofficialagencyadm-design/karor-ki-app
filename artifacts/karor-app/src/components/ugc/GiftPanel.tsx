/**
 * GiftPanel — gift selector and animated gift overlay for live streams.
 *
 * Features:
 *  - Gift catalog with coin values
 *  - One-tap send
 *  - Animated gift float-up overlay (uses Framer Motion)
 *  - Live gift feed showing recent senders
 */
import { useState, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Coins } from "lucide-react";
import { cn } from "@/lib/utils";

export type GiftType = "rose" | "star" | "diamond" | "rocket" | "crown" | "gift_box" | "heart" | "fire";

export const GIFT_CATALOG: Record<GiftType, { emoji: string; coins: number; label: string }> = {
  rose:     { emoji: "🌹", coins: 10,  label: "Rose" },
  heart:    { emoji: "💝", coins: 20,  label: "Heart" },
  star:     { emoji: "⭐", coins: 25,  label: "Star" },
  gift_box: { emoji: "🎁", coins: 50,  label: "Gift Box" },
  diamond:  { emoji: "💎", coins: 100, label: "Diamond" },
  fire:     { emoji: "🔥", coins: 150, label: "Fire" },
  rocket:   { emoji: "🚀", coins: 200, label: "Rocket" },
  crown:    { emoji: "👑", coins: 500, label: "Crown" },
};

interface FloatingGift {
  id:        string;
  giftType:  GiftType;
  senderName: string;
  x:         number;  // 0-100% left position
}

interface GiftEvent {
  id:         string;
  senderName: string;
  giftType:   GiftType;
  coinValue:  number;
  sentAt:     string;
}

interface GiftPanelProps {
  sessionId:  string;
  senderName: string;
  senderId:   string;
  onGiftSent?: (gift: GiftEvent) => void;
  className?: string;
}

export function GiftPanel({ sessionId, senderName, senderId, onGiftSent, className }: GiftPanelProps) {
  const [sending, setSending] = useState<GiftType | null>(null);
  const [recentGifts, setRecentGifts] = useState<GiftEvent[]>([]);
  const [coins, setCoins] = useState(1000); // demo coin balance

  const sendGift = useCallback(async (giftType: GiftType) => {
    const catalog = GIFT_CATALOG[giftType];
    if (coins < catalog.coins) return;
    setSending(giftType);
    try {
      const res = await fetch("/api/ugc/live/gift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, senderId, senderName, giftType }),
      });
      if (res.ok) {
        const { gift } = await res.json();
        setCoins((c) => c - catalog.coins);
        const event: GiftEvent = {
          id:         gift.id,
          senderName,
          giftType,
          coinValue:  catalog.coins,
          sentAt:     gift.sentAt,
        };
        setRecentGifts((prev) => [event, ...prev].slice(0, 5));
        onGiftSent?.(event);
      }
    } finally {
      setSending(null);
    }
  }, [sessionId, senderId, senderName, coins, onGiftSent]);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {/* Coin balance */}
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-yellow-950/40 border border-yellow-500/20">
        <Coins className="w-4 h-4 text-yellow-400" />
        <span className="text-sm font-bold text-yellow-300">{coins.toLocaleString()} coins</span>
        <span className="text-xs text-yellow-500/60 ml-auto">Demo balance</span>
      </div>

      {/* Gift grid */}
      <div className="grid grid-cols-4 gap-2">
        {(Object.entries(GIFT_CATALOG) as [GiftType, typeof GIFT_CATALOG[GiftType]][]).map(([type, info]) => {
          const canAfford = coins >= info.coins;
          const isSending = sending === type;
          return (
            <button
              key={type}
              onClick={() => sendGift(type)}
              disabled={!canAfford || !!sending}
              className={cn(
                "flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition-all duration-200",
                canAfford
                  ? "bg-white/5 border-white/10 hover:bg-white/10 hover:border-primary/40 hover:scale-105 active:scale-95"
                  : "bg-white/2 border-white/5 opacity-40 cursor-not-allowed",
                isSending && "scale-110 border-primary/60 bg-primary/10",
              )}
              title={`${info.label} — ${info.coins} coins`}
            >
              <span className={cn("text-2xl leading-none transition-transform", isSending && "animate-bounce")}>
                {info.emoji}
              </span>
              <span className="text-[9px] font-bold text-white/50 uppercase tracking-wide">{info.label}</span>
              <span className="text-[10px] font-semibold text-yellow-400">{info.coins}🪙</span>
            </button>
          );
        })}
      </div>

      {/* Recent gift feed */}
      {recentGifts.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold text-white/30 uppercase tracking-wider">Recent Gifts</p>
          <AnimatePresence>
            {recentGifts.map((g) => (
              <motion.div
                key={g.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="flex items-center gap-2 text-xs text-white/60 bg-white/5 rounded-lg px-3 py-1.5"
              >
                <span className="text-base">{GIFT_CATALOG[g.giftType].emoji}</span>
                <span className="font-semibold text-white/80">{g.senderName}</span>
                <span>sent {GIFT_CATALOG[g.giftType].label}</span>
                <span className="ml-auto text-yellow-400 font-medium">{g.coinValue}🪙</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

// ── Floating gift animation overlay ──────────────────────────────────────────
interface FloatingGiftOverlayProps {
  gifts: FloatingGift[];
}

export function FloatingGiftOverlay({ gifts }: FloatingGiftOverlayProps) {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden z-30">
      <AnimatePresence>
        {gifts.map((g) => (
          <motion.div
            key={g.id}
            initial={{ y: "90%", x: `${g.x}vw`, opacity: 1, scale: 0.5 }}
            animate={{ y: "10%", opacity: [1, 1, 0], scale: [0.5, 1.4, 1.2] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 2.5, ease: "easeOut" }}
            className="absolute flex flex-col items-center gap-1"
          >
            <span className="text-4xl drop-shadow-lg">{GIFT_CATALOG[g.giftType].emoji}</span>
            <span className="text-[10px] font-bold text-white bg-black/60 rounded-full px-2 py-0.5 backdrop-blur-sm">
              {g.senderName}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
