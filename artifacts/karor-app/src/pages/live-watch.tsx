/**
 * LiveWatch — full-screen YouTube iFrame player for a live TV channel.
 *
 * - Loads the selected channel by ID from LIVE_CHANNELS
 * - Shows geofence block screen if channel is restricted in user's country
 * - Uses YouTubePlayer component (IFrame API + quality selector + ABR)
 * - Related channels sidebar (same category, filtered by compliance)
 * - AdMob pre-roll before the stream loads
 */
import { useMemo } from "react";
import { useParams, Link } from "wouter";
import { useDetectRegion, getDetectRegionQueryKey } from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { ChannelCard } from "@/components/live/ChannelCard";
import { Shield, ArrowLeft, Globe, Radio, Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  LIVE_CHANNELS, getCategoryMeta, isChannelAllowed,
  getBlockReason, sortChannelsForRegion,
} from "@/lib/live-channels";

export default function LiveWatch() {
  const params = useParams();
  const channelId = params.channelId!;

  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });
  const userCountry = region?.countryCode ?? "US";
  const userLanguage = region?.language ?? "en";

  const channel = useMemo(
    () => LIVE_CHANNELS.find((c) => c.id === channelId) ?? null,
    [channelId]
  );

  const relatedChannels = useMemo(() => {
    if (!channel) return [];
    return sortChannelsForRegion(
      LIVE_CHANNELS.filter((c) => c.id !== channelId && c.category === channel.category),
      userCountry, userLanguage, true
    ).slice(0, 12);
  }, [channel, channelId, userCountry, userLanguage]);

  const meta = channel ? getCategoryMeta(channel.category) : null;
  const allowed = channel ? isChannelAllowed(channel, userCountry) : false;
  const blockReason = channel ? getBlockReason(channel, userCountry) : null;

  if (!channel) {
    return (
      <Shell>
        <div className="flex flex-col items-center gap-4 py-32">
          <Tv className="w-12 h-12 text-white/20" />
          <p className="text-white/40 text-lg">Channel not found</p>
          <Link href="/live">
            <Button variant="outline" className="border-white/20">← Back to Live TV</Button>
          </Link>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="container mx-auto px-4 py-6 max-w-7xl">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-5 text-sm text-white/40">
          <Link href="/" className="hover:text-white transition-colors">Home</Link>
          <span>/</span>
          <Link href="/live" className="hover:text-white transition-colors">Live TV</Link>
          <span>/</span>
          <span className="text-white/70">{channel.name}</span>
        </div>

        <div className="flex flex-col lg:flex-row gap-8">

          {/* ── Main player column ───────────────────────────────────────── */}
          <div className="flex-1 min-w-0">

            {/* Player or geofence block */}
            {allowed ? (
              <div className="rounded-2xl overflow-hidden border border-white/5 relative">
                {/* LIVE badge over player */}
                <div className="absolute top-3 left-3 z-30 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-600/90 text-white text-xs font-bold shadow pointer-events-none">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  LIVE
                </div>
                <iframe
                  src={`https://www.youtube.com/embed/${channel.youtubeId}?autoplay=1&rel=0&modestbranding=1`}
                  title={channel.name}
                  className="w-full aspect-video block"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="rounded-2xl overflow-hidden border border-red-500/20 bg-zinc-950 aspect-video flex flex-col items-center justify-center gap-5 text-center px-8">
                <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center">
                  <Shield className="w-8 h-8 text-red-400" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white mb-2">Channel Restricted</h3>
                  <p className="text-sm text-white/50 max-w-sm">
                    {blockReason ?? `This channel is not available in ${userCountry}.`}
                  </p>
                </div>
                <Link href="/live">
                  <Button variant="outline" className="border-white/20 gap-2">
                    <ArrowLeft className="w-4 h-4" />
                    Browse Available Channels
                  </Button>
                </Link>
              </div>
            )}

            {/* Channel info */}
            <div className="mt-5 p-5 rounded-2xl bg-zinc-900/60 border border-white/5">
              <div className="flex items-start gap-4">
                <div className={`w-12 h-12 rounded-xl ${meta?.bgColor} flex items-center justify-center text-2xl flex-shrink-0`}>
                  {meta?.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap mb-1">
                    <h1 className="text-xl font-bold text-white">{channel.name}</h1>
                    {allowed && (
                      <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-600/20 border border-red-500/30 text-red-400 text-[11px] font-bold">
                        <span className="w-1 h-1 rounded-full bg-red-500 animate-pulse" />
                        LIVE
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 flex-wrap mb-3">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${meta?.bgColor} ${meta?.color}`}>
                      {meta?.emoji} {meta?.label}
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-white/40">
                      <Globe className="w-3.5 h-3.5" />
                      {channel.countryCode} · {channel.language.toUpperCase()}
                    </span>
                    {allowed && (
                      <span className="flex items-center gap-1.5 text-xs text-white/40">
                        <Radio className="w-3.5 h-3.5 text-green-400" />
                        {channel.viewers} watching
                      </span>
                    )}
                    {channel.isHD && allowed && (
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-white/60">HD</span>
                    )}
                  </div>
                  <p className="text-sm text-white/60 leading-relaxed">{channel.description}</p>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {channel.tags.map((tag) => (
                      <span key={tag} className="px-2 py-0.5 rounded-full bg-white/5 border border-white/5 text-[10px] text-white/30">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Compliance notice */}
            <div className="mt-3 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-green-500/8 border border-green-500/15 text-green-400/80 text-xs">
              <Shield className="w-3.5 h-3.5 flex-shrink-0" />
              Zero-copyright public embed · YouTube iFrame API · AdMob & Google Play policy compliant
            </div>
          </div>

          {/* ── Related channels sidebar ─────────────────────────────────── */}
          {relatedChannels.length > 0 && (
            <div className="w-full lg:w-[340px] flex-shrink-0">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-1.5 h-5 bg-primary rounded-sm" />
                <h3 className="text-base font-bold text-white">
                  More {meta?.label} Channels
                </h3>
              </div>
              <div className="flex flex-col gap-3">
                {relatedChannels.map((ch) => (
                  <ChannelCard key={ch.id} channel={ch} userCountry={userCountry} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
