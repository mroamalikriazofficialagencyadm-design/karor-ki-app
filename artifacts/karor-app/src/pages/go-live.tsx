/**
 * Go Live — broadcaster dashboard.
 * Simulates a live stream session with real-time gift animations and viewer count.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Radio, Users, Coins, StopCircle, ArrowLeft,
  Camera, Settings, Gift, AlertTriangle, X,
} from "lucide-react";
import { Shell } from "@/components/layout/Shell";
import { GiftPanel, FloatingGiftOverlay, GIFT_CATALOG, type GiftType } from "@/components/ugc/GiftPanel";
import { ModerationBadge, type ModerationStatus } from "@/components/ugc/ModerationBadge";
import { cn } from "@/lib/utils";
import { VIPGate } from "@/components/VIPGate";

interface LiveEvent {
  id: string;
  viewerCount: number;
  totalCoins: number;
  gifts: Array<{
    id: string; senderName: string; giftType: GiftType; coinValue: number; sentAt: string;
  }>;
  chat: Array<{
    id: string; senderName: string; text: string; sentAt: string;
  }>;
}

interface FloatingGift {
  id: string; giftType: GiftType; senderName: string; x: number;
}

function GoLiveContent() {
  const [, navigate] = useLocation();

  // Setup phase
  const [phase, setPhase]         = useState<"setup"|"live"|"ended">("setup");
  const [title, setTitle]         = useState("");
  const [category, setCategory]   = useState("general");
  const [sessionId, setSessionId] = useState("");

  // Moderation
  const [modStatus, setModStatus]   = useState<ModerationStatus>("idle");
  const [modNote, setModNote]       = useState("");

  // Stream start error (replaces native alert())
  const [startError, setStartError] = useState<string | null>(null);

  // Live stats
  const [viewerCount,  setViewerCount]  = useState(0);
  const [totalCoins,   setTotalCoins]   = useState(0);
  const [liveSeconds,  setLiveSeconds]  = useState(0);
  const [chatMessages, setChatMessages] = useState<LiveEvent["chat"]>([]);
  const [recentGifts,  setRecentGifts]  = useState<LiveEvent["gifts"]>([]);
  const [floatingGifts, setFloatingGifts] = useState<FloatingGift[]>([]);

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastPollAt = useRef<string | undefined>(undefined);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // ── Title moderation scan ──────────────────────────────────────────────
  useEffect(() => {
    if (!title.trim()) { setModStatus("idle"); return; }
    setModStatus("scanning");
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/ugc/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: "demo_user", title, description: "", dryRun: true }),
        });
        if (res.ok) {
          const { moderation } = await res.json();
          if (moderation.action === "ban" || moderation.action === "reject") {
            setModStatus("rejected");
            setModNote(moderation.note);
          } else if (moderation.action === "flag") {
            setModStatus("flagged");
            setModNote(moderation.note);
          } else {
            setModStatus("approved");
            setModNote(moderation.note);
          }
        }
      } catch { setModStatus("idle"); }
    }, 800);
    return () => clearTimeout(t);
  }, [title]);

  // ── Go live ────────────────────────────────────────────────────────────
  const startLive = async () => {
    if (!title.trim() || modStatus === "rejected" || modStatus === "banned") return;
    const res = await fetch("/api/ugc/live/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "demo_broadcaster", title, category, regionCode: "US" }),
    });
    if (!res.ok) {
      const { error } = await res.json() as { error: string };
      setStartError(error ?? "Failed to start stream. Please try again.");
      return;
    }
    const { sessionId: sid } = await res.json();
    setSessionId(sid);
    setPhase("live");
    setLiveSeconds(0);

    // Timer
    timerRef.current = setInterval(() => setLiveSeconds((s) => s + 1), 1000);

    // Poll events every 3 seconds
    pollRef.current = setInterval(async () => {
      try {
        const url = `/api/ugc/live/${sid}/events${lastPollAt.current ? `?since=${lastPollAt.current}` : ""}`;
        const r = await fetch(url);
        if (r.ok) {
          const data: LiveEvent = await r.json();
          lastPollAt.current = new Date().toISOString();
          setViewerCount(data.viewerCount);
          setTotalCoins(data.totalCoins);
          if (data.gifts.length > 0) {
            setRecentGifts((prev) => [...data.gifts, ...prev].slice(0, 20));
            // Add floating animations
            data.gifts.forEach((g) => {
              const floater: FloatingGift = {
                id: g.id,
                giftType: g.giftType as GiftType,
                senderName: g.senderName,
                x: Math.random() * 60 + 10,
              };
              setFloatingGifts((prev) => [...prev, floater]);
              setTimeout(() => setFloatingGifts((prev) => prev.filter((f) => f.id !== floater.id)), 2600);
            });
          }
          if (data.chat.length > 0) {
            setChatMessages((prev) => [...prev, ...data.chat].slice(-100));
            setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
          }
        }
      } catch { /* ignore */ }
    }, 3000);
  };

  // ── End live ───────────────────────────────────────────────────────────
  const endLive = async () => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    await fetch("/api/ugc/live/end", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    setPhase("ended");
  };

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  const formatDuration = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
    return `${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
  };

  // ── ENDED screen ───────────────────────────────────────────────────────
  if (phase === "ended") {
    return (
      <Shell>
        <div className="min-h-[60vh] flex flex-col items-center justify-center gap-6 text-center px-4">
          <div className="w-24 h-24 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center">
            <StopCircle className="w-12 h-12 text-white/40" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-white mb-2">Stream Ended</h2>
            <p className="text-white/50">"{title}"</p>
          </div>
          <div className="grid grid-cols-3 gap-4 w-full max-w-sm">
            {[["⏱", formatDuration(liveSeconds), "Duration"],
              ["👁", viewerCount, "Peak Viewers"],
              ["🪙", totalCoins, "Coins Earned"]
            ].map(([icon, val, label]) => (
              <div key={String(label)} className="flex flex-col items-center p-4 rounded-2xl bg-zinc-900 border border-white/5">
                <span className="text-2xl mb-1">{icon}</span>
                <span className="text-xl font-bold text-white">{val}</span>
                <span className="text-xs text-white/30">{label}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            <Link href="/studio" className="px-6 py-2.5 rounded-full bg-primary text-black font-bold text-sm">
              View Studio
            </Link>
            <button onClick={() => setPhase("setup")} className="px-6 py-2.5 rounded-full bg-white/10 border border-white/10 text-white text-sm font-semibold">
              Go Live Again
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  // ── LIVE screen ────────────────────────────────────────────────────────
  if (phase === "live") {
    return (
      <div className="fixed inset-0 bg-black flex flex-col" data-testid="go-live-page">
        {/* Header bar */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/5 bg-black/80 backdrop-blur-sm z-20">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-600">
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
            <span className="text-xs font-bold text-white uppercase">LIVE</span>
          </div>
          <span className="font-mono text-white/60 text-sm">{formatDuration(liveSeconds)}</span>
          <span className="text-white/80 font-medium truncate flex-1 text-sm">{title}</span>
          <div className="flex items-center gap-3 text-sm">
            <span className="flex items-center gap-1 text-white/60"><Users className="w-4 h-4" />{viewerCount}</span>
            <span className="flex items-center gap-1 text-yellow-400"><Coins className="w-4 h-4" />{totalCoins}</span>
          </div>
          <button onClick={endLive} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-bold hover:bg-red-600/30 transition-colors">
            <StopCircle className="w-4 h-4" />END
          </button>
        </div>

        <div className="flex-1 flex overflow-hidden">
          {/* Preview area */}
          <div className="flex-1 relative bg-zinc-950">
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="flex flex-col items-center gap-4 text-center">
                <Camera className="w-16 h-16 text-white/10" />
                <p className="text-white/20 text-sm">Camera preview available on mobile</p>
                <p className="text-white/10 text-xs">Peer-to-peer streaming active</p>
              </div>
            </div>
            {/* Floating gift animations */}
            <FloatingGiftOverlay gifts={floatingGifts} />
          </div>

          {/* Right panel */}
          <div className="w-80 flex flex-col border-l border-white/5 bg-zinc-950/80">
            {/* Chat */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 min-h-0">
              <p className="text-[10px] font-semibold text-white/20 uppercase tracking-wider pb-2">Live Chat</p>
              {chatMessages.map((msg) => (
                <div key={msg.id} className="text-xs">
                  <span className="font-semibold text-primary">{msg.senderName}: </span>
                  <span className="text-white/70">{msg.text}</span>
                </div>
              ))}
              {chatMessages.length === 0 && (
                <p className="text-xs text-white/20 text-center pt-8">Chat messages will appear here</p>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Gift feed */}
            {recentGifts.length > 0 && (
              <div className="border-t border-white/5 p-3 space-y-1.5 max-h-40 overflow-y-auto">
                <p className="text-[10px] font-semibold text-white/20 uppercase tracking-wider">Recent Gifts</p>
                <AnimatePresence>
                  {recentGifts.slice(0, 5).map((g) => (
                    <motion.div
                      key={g.id}
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span>{GIFT_CATALOG[g.giftType as GiftType]?.emoji}</span>
                      <span className="text-white/60 truncate">{g.senderName}</span>
                      <span className="ml-auto text-yellow-400 font-medium">{g.coinValue}🪙</span>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── SETUP screen ───────────────────────────────────────────────────────
  return (
    <Shell>
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <div className="flex items-center gap-4 mb-8">
          <Link href="/studio" className="p-2 rounded-full bg-white/5 border border-white/10 text-white/60 hover:text-white transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white">Go Live</h1>
            <p className="text-sm text-white/40">AI safety scan runs before your stream starts</p>
          </div>
        </div>

        <div className="space-y-5">
          {/* Title */}
          <div className="space-y-2">
            <label className="text-sm font-semibold text-white/70">Stream Title *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What are you streaming about?"
              className="w-full px-4 py-3 rounded-xl bg-zinc-900/80 border border-white/10 text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 transition-colors"
            />
          </div>

          <AnimatePresence>
            {modStatus !== "idle" && (
              <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <ModerationBadge status={modStatus} note={modNote} />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Category */}
          <div className="space-y-2">
            <label className="text-sm font-semibold text-white/70">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-4 py-3 rounded-xl bg-zinc-900/80 border border-white/10 text-white focus:outline-none focus:border-primary/50"
            >
              {[["general","🎬 General"],["gaming","🎮 Gaming"],["music","🎵 Music"],
                ["education","📚 Education"],["cooking","🍳 Cooking"],["sports","⚽ Sports"],
                ["travel","✈️ Travel"],["news","📰 News & Talk"]
              ].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>

          {/* Compliance notes */}
          <div className="p-4 rounded-2xl bg-zinc-900/60 border border-white/5 space-y-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-primary" />
              <span className="text-sm font-bold text-white">Live Streaming Rules</span>
            </div>
            {["AI robot monitors every frame in real-time",
              "Explicit content = immediate stream termination",
              "Copyright material triggers instant mute",
              "Viewer gifting is subject to our coin policy",
              "Banned users cannot start live streams",
            ].map((rule) => (
              <p key={rule} className="text-xs text-white/40 pl-6">• {rule}</p>
            ))}
          </div>

          {/* Start error banner — replaces native alert() */}
          {startError && (
            <div className="flex items-start gap-3 p-3 rounded-xl bg-red-950/50 border border-red-500/25 text-red-300 text-sm">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-400" />
              <span>{startError}</span>
              <button onClick={() => setStartError(null)} className="ml-auto text-red-400/60 hover:text-red-300 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            onClick={() => { setStartError(null); startLive(); }}
            disabled={!title.trim() || modStatus === "rejected" || modStatus === "banned" || modStatus === "scanning"}
            className={cn(
              "w-full py-4 rounded-2xl font-bold text-base flex items-center justify-center gap-2 transition-all duration-300",
              title.trim() && modStatus !== "rejected" && modStatus !== "banned" && modStatus !== "scanning"
                ? "bg-red-600 text-white hover:bg-red-500 shadow-[0_0_30px_rgba(220,38,38,0.4)]"
                : "bg-white/5 border border-white/10 text-white/30 cursor-not-allowed"
            )}
          >
            <span className="w-3 h-3 rounded-full bg-white animate-pulse" />
            Start Live Stream
          </button>
        </div>
      </div>
    </Shell>
  );
}

export default function GoLive() {
  return (
    <VIPGate module="studio" title="Go Live">
      <GoLiveContent />
    </VIPGate>
  );
}
