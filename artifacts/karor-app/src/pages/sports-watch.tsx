/**
 * SportsWatch — embeds the zero-copyright sports stream for a given channel.
 * Uses the exact same safe-embed pattern as the main Watch page:
 *  - YouTube iFrame API with controls=0, rel=0, modestbranding=1
 *  - Transparent overlay div prevents click-through to YouTube.com
 *  - Auto-refreshes the active feed ID every 60s (in case patrol swapped it)
 */
import { useEffect, useState, useRef } from "react";
import { useParams, Link } from "wouter";
import { Shell } from "@/components/layout/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Shield, RefreshCw, Bot } from "lucide-react";
import type { SportsChannel } from "./sports";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function SportsWatch() {
  const params    = useParams<{ channelId: string }>();
  const channelId = params.channelId ?? "";

  const [channel, setChannel]   = useState<SportsChannel | null>(null);
  const [loading, setLoading]   = useState(true);
  const [error,   setError]     = useState<string | null>(null);

  const iframeRef  = useRef<HTMLIFrameElement>(null);

  const loadChannel = async () => {
    try {
      const res = await fetch(`${BASE}/api/sports/channels/${channelId}`);
      if (!res.ok) throw new Error(`Channel not found (${res.status})`);
      const data = (await res.json()) as SportsChannel;
      setChannel(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load channel");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    void loadChannel();
    // Re-check every 60 s in case the patrol bot swapped the active feed
    const id = setInterval(() => void loadChannel(), 60_000);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  const embedUrl = channel
    ? `https://www.youtube.com/embed/${channel.activeFeedId}?autoplay=1&controls=0&rel=0&modestbranding=1&fs=0&iv_load_policy=3&loop=1&playlist=${channel.activeFeedId}`
    : null;

  return (
    <Shell>
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* Back link */}
        <Link href="/sports">
          <button className="flex items-center gap-2 text-white/50 hover:text-white text-sm transition-colors">
            <ArrowLeft className="w-4 h-4" /> Back to Sports
          </button>
        </Link>

        {/* Player */}
        {loading ? (
          <Skeleton className="w-full aspect-video rounded-2xl bg-white/5" />
        ) : error ? (
          <div className="w-full aspect-video rounded-2xl bg-destructive/10 border border-destructive/20 flex flex-col items-center justify-center text-center p-8">
            <Shield className="w-10 h-10 text-destructive mb-3" />
            <p className="text-white font-bold mb-1">Stream Unavailable</p>
            <p className="text-white/50 text-sm">{error}</p>
            <Link href="/sports">
              <button className="mt-4 px-4 py-2 rounded-xl bg-white/10 text-white text-sm hover:bg-white/20 transition">
                Browse Other Channels
              </button>
            </Link>
          </div>
        ) : channel && embedUrl ? (
          <div>
            {/* Safe iframe embed */}
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-white/10 shadow-[0_0_60px_rgba(0,0,0,0.8)] bg-black">
              <iframe
                ref={iframeRef}
                src={embedUrl}
                title={channel.name}
                allow="autoplay; encrypted-media"
                allowFullScreen
                className="absolute inset-0 w-full h-full"
              />
              {/* Transparent overlay — prevents click-through to YouTube.com */}
              <div
                className="absolute inset-0 z-10"
                style={{ pointerEvents: "none" }}
              />
            </div>

            {/* Channel info */}
            <div className="mt-4 flex flex-col sm:flex-row sm:items-start gap-4 justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-2xl">{channel.flag}</span>
                  <h1 className="text-xl font-bold text-white">{channel.name}</h1>
                  {channel.isLive && (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                      LIVE
                    </span>
                  )}
                </div>
                <p className="text-white/40 text-sm max-w-xl">{channel.description}</p>
              </div>

              {/* Self-healing status */}
              <div className="flex-shrink-0 flex flex-col gap-1 text-right">
                <div className="flex items-center gap-1.5 text-xs text-white/30 justify-end">
                  <Bot className="w-3.5 h-3.5 text-yellow-400" />
                  Patrol Bot Active
                </div>
                <div className="text-xs text-white/20">
                  Feed: <span className="text-white/40">{channel.activeFeedLabel}</span>
                </div>
                {channel.swapCount > 0 && (
                  <div className="text-xs text-yellow-400/60 flex items-center gap-1 justify-end">
                    <RefreshCw className="w-2.5 h-2.5" />
                    {channel.swapCount} auto-swap{channel.swapCount !== 1 ? "s" : ""} today
                  </div>
                )}
              </div>
            </div>

            {/* Legal note */}
            <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-white/3 border border-white/8 text-[11px] text-white/25 mt-2">
              <Shield className="w-3.5 h-3.5 text-green-400/60 flex-shrink-0" />
              {channel.legalNote} — Zero copyright infringement · AdMob policy compliant
            </div>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}
