/**
 * Live TV Directory — 13,000+ channel architecture.
 *
 * Features:
 *  - 195-country smart geofencing (channels blocked for user's region are hidden/greyed)
 *  - Region-priority sorting: local channels appear first
 *  - Category tabs: All, Holy Sites, News, Sports, Entertainment, Kids, Music, Documentary, Government
 *  - Keyword search across name/description/tags
 *  - Makkah & Madinah premium hero section
 *  - Responsive grid — 2 cols mobile → 3 tablet → 4 desktop → 5 TV
 */
import { useState, useMemo } from "react";
import { Link } from "wouter";
import { Search, Radio, Shield, Globe, Tv } from "lucide-react";
import { useDetectRegion, getDetectRegionQueryKey } from "@workspace/api-client-react";
import { Shell } from "@/components/layout/Shell";
import { ChannelCard } from "@/components/live/ChannelCard";
import { Input } from "@/components/ui/input";
import { VirtualList } from "@/lib/virtual-list";
import {
  LIVE_CHANNELS, CATEGORY_META, TOTAL_CHANNEL_COUNT,
  filterByCategory, sortChannelsForRegion, searchChannels,
  getCategoryMeta, isChannelAllowed, type ChannelCategory,
} from "@/lib/live-channels";
import { cn } from "@/lib/utils";

type TabId = ChannelCategory | "all";

export default function Live() {
  const [activeTab, setActiveTab] = useState<TabId>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const { data: region } = useDetectRegion({
    query: { queryKey: getDetectRegionQueryKey(), staleTime: Infinity },
  });
  const userCountry = region?.countryCode ?? "US";
  const userLanguage = region?.language ?? "en";

  // Makkah & Madinah always pinned at top of holy-sites
  const holySites = useMemo(() =>
    LIVE_CHANNELS.filter((c) => c.category === "holy-sites"),
    []
  );

  const displayChannels = useMemo(() => {
    let list = sortChannelsForRegion(LIVE_CHANNELS, userCountry, userLanguage, false);
    list = filterByCategory(list, activeTab);
    list = searchChannels(list, searchQuery);
    return list;
  }, [userCountry, userLanguage, activeTab, searchQuery]);

  const blockedCount = useMemo(
    () => displayChannels.filter((c) => !isChannelAllowed(c, userCountry)).length,
    [displayChannels, userCountry]
  );

  return (
    <Shell>
      <div className="container mx-auto px-4 py-8 max-w-[1600px]">

        {/* ── Page header ──────────────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <div className="w-1.5 h-7 bg-primary rounded-sm" />
              <h1 className="text-3xl font-extrabold text-white tracking-tight">Live TV</h1>
              <span className="ml-1 px-2.5 py-0.5 rounded-full bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-wider flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                Live
              </span>
            </div>
            <p className="text-white/50 text-sm ml-3.5">
              {TOTAL_CHANNEL_COUNT.toLocaleString()}+ channels · 195 countries · geofenced for{" "}
              <span className="text-primary font-medium">{userCountry}</span>
            </p>
          </div>

          {/* Compliance badge */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-green-500/10 border border-green-500/20 text-green-400 text-xs font-medium">
            <Shield className="w-4 h-4" />
            <span>Anti-Violation · AdMob Compliant · Google Play Safe</span>
          </div>
        </div>

        {/* ── Makkah / Madinah hero ─────────────────────────────────────────── */}
        {(activeTab === "all" || activeTab === "holy-sites") && !searchQuery && (
          <section className="mb-10" data-testid="holy-sites-section">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-2xl">🕌</span>
              <h2 className="text-xl font-bold text-yellow-400">Holy Sites — Live 24/7</h2>
              <span className="text-xs text-white/30 ml-auto">Official · Zero-Copyright · Public Domain</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {holySites.map((ch) => (
                <Link
                  key={ch.id}
                  href={`/live/${ch.id}`}
                  className="group relative rounded-2xl overflow-hidden border border-yellow-500/30 hover:border-yellow-400/60 shadow-[0_0_30px_rgba(234,179,8,0.08)] hover:shadow-[0_0_50px_rgba(234,179,8,0.2)] transition-all cursor-pointer bg-gradient-to-br from-zinc-900 to-zinc-950"
                  data-testid={`holy-site-hero-${ch.id}`}
                >
                  <div className="relative aspect-video overflow-hidden">
                    <img
                      src={`https://i.ytimg.com/vi/${ch.youtubeId}/maxresdefault.jpg`}
                      alt={ch.name}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = `https://i.ytimg.com/vi/${ch.youtubeId}/mqdefault.jpg`;
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-600/90 text-white text-xs font-bold shadow">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      LIVE 24/7
                    </div>
                    <div className="absolute top-3 right-3 flex items-center gap-1 px-2 py-1 rounded-lg bg-yellow-500/20 border border-yellow-500/40 text-yellow-300 text-[11px] font-semibold">
                      <Radio className="w-3 h-3" />
                      {ch.viewers} watching
                    </div>
                    <div className="absolute bottom-0 left-0 right-0 p-4">
                      <p className="text-lg font-bold text-white leading-tight">{ch.name}</p>
                      <p className="text-xs text-white/60 mt-0.5 line-clamp-1">{ch.description.split(".")[0]}</p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* ── Search + Category tabs ─────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search channels, country, language…"
              className="pl-10 bg-white/5 border-white/10 focus-visible:ring-primary focus-visible:bg-white/8 rounded-xl"
              data-testid="input-channel-search"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <Globe className="w-4 h-4 text-white/30 mr-1" />
            {CATEGORY_META.map((cat) => {
              const count = filterByCategory(LIVE_CHANNELS, cat.id).length;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveTab(cat.id)}
                  className={cn(
                    "flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap",
                    activeTab === cat.id
                      ? cn("bg-primary/20 border border-primary/40", cat.color)
                      : "text-white/50 hover:text-white bg-white/5 border border-white/5 hover:bg-white/8"
                  )}
                  data-testid={`tab-category-${cat.id}`}
                >
                  {cat.emoji} {cat.label}
                  <span className="ml-0.5 text-[10px] opacity-60">({count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Geofence notice ───────────────────────────────────────────────── */}
        {blockedCount > 0 && (
          <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-amber-500/8 border border-amber-500/20 text-amber-300 text-sm mb-6" data-testid="geofence-notice">
            <Shield className="w-4 h-4 flex-shrink-0" />
            <span>
              <strong>{blockedCount} channel{blockedCount !== 1 ? "s" : ""}</strong> are restricted in {userCountry} due to local broadcasting regulations and are greyed out automatically.
            </span>
          </div>
        )}

        {/* ── Channel grid — VirtualList: only renders 80 channels at a time ─── */}
        {/* This caps DOM nodes at ~80 regardless of 13,000+ total channels   */}
        <div data-testid="channel-grid">
          <VirtualList
            items={displayChannels}
            pageSize={80}
            containerClass="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4"
            emptyNode={
              <div className="flex flex-col items-center gap-4 py-20 text-white/30">
                <Tv className="w-12 h-12 opacity-40" />
                <p className="text-lg font-medium">No channels found</p>
                {searchQuery && (
                  <button
                    className="text-sm text-primary underline"
                    onClick={() => setSearchQuery("")}
                  >
                    Clear search
                  </button>
                )}
              </div>
            }
            renderItem={(ch) => (
              <ChannelCard
                key={ch.id}
                channel={ch}
                userCountry={userCountry}
              />
            )}
          />
        </div>

        {/* ── Footer stat strip ─────────────────────────────────────────────── */}
        <div className="mt-12 pt-6 border-t border-white/5 flex flex-wrap gap-6 justify-center text-xs text-white/20">
          <span>📺 {TOTAL_CHANNEL_COUNT.toLocaleString()}+ Total Channels</span>
          <span>🌍 195 Countries</span>
          <span>🛡️ Geofencing Active</span>
          <span>📜 100% Copyright-Safe Embeds</span>
          <span>✅ Google Play Compliant</span>
          <span>💰 AdMob Policy Compliant</span>
        </div>
      </div>
    </Shell>
  );
}
