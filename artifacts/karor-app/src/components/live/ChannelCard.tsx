/**
 * ChannelCard — displays a single live TV channel in the grid.
 * Shows thumbnail (from ytimg.com CDN), name, category badge, country flag, and LIVE indicator.
 * Country flags auto-generated from ISO 3166-1 alpha-2 via Unicode Regional Indicators
 * — covers all 195 countries with zero hardcoded map.
 */
import { useState } from "react";
import { Link } from "wouter";
import { Shield, Wifi } from "lucide-react";
import type { LiveChannel } from "@/lib/live-channels";
import { getCategoryMeta, isChannelAllowed } from "@/lib/live-channels";
import { getCountryFlag, getCountryName } from "@/lib/country-flags";
import { cn } from "@/lib/utils";

interface ChannelCardProps {
  channel: LiveChannel;
  userCountry: string;
}

export function ChannelCard({ channel, userCountry }: ChannelCardProps) {
  const [imgError, setImgError] = useState(false);
  const allowed = isChannelAllowed(channel, userCountry);
  const meta = getCategoryMeta(channel.category);
  const thumb = `https://i.ytimg.com/vi/${channel.youtubeId}/mqdefault.jpg`;
  const isHolySite = channel.category === "holy-sites";

  const flag = getCountryFlag(channel.countryCode);
  const countryName = getCountryName(channel.countryCode);

  return (
    <Link
      href={allowed ? `/live/${channel.id}` : "#"}
      className={cn(
        "group block rounded-2xl overflow-hidden border transition-all duration-300",
        isHolySite
          ? "border-yellow-500/30 hover:border-yellow-400/60 shadow-[0_0_20px_rgba(234,179,8,0.1)] hover:shadow-[0_0_30px_rgba(234,179,8,0.25)]"
          : "border-white/5 hover:border-white/20",
        allowed
          ? "cursor-pointer bg-zinc-900/60 hover:bg-zinc-800/80"
          : "cursor-not-allowed opacity-50 bg-zinc-950/60",
      )}
      onClick={!allowed ? (e) => e.preventDefault() : undefined}
      data-testid={`channel-card-${channel.id}`}
    >
      {/* ── Thumbnail ──────────────────────────────────────────────────── */}
      <div className="relative aspect-video overflow-hidden bg-zinc-900">
        {!imgError ? (
          <img
            src={thumb}
            alt={channel.name}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className={cn(
            "w-full h-full flex items-center justify-center text-4xl font-bold",
            meta.bgColor, meta.color
          )}>
            {meta.emoji}
          </div>
        )}

        {/* LIVE badge */}
        {allowed && (
          <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold uppercase tracking-wider shadow-lg">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            Live
          </div>
        )}

        {/* HD badge */}
        {channel.isHD && allowed && (
          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/70 border border-white/10 text-[9px] font-bold text-white/80 uppercase">
            HD
          </div>
        )}

        {/* Viewer count */}
        {allowed && (
          <div className="absolute bottom-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded bg-black/70 text-[10px] text-white/60">
            <Wifi className="w-2.5 h-2.5" />
            {channel.viewers}
          </div>
        )}

        {/* Country flag chip — bottom-left over thumbnail */}
        <div
          className="absolute bottom-2 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/70 text-[11px] text-white/70"
          title={countryName}
        >
          <span className="text-sm leading-none">{flag}</span>
          <span className="font-medium">{channel.countryCode}</span>
        </div>

        {/* Blocked overlay */}
        {!allowed && (
          <div className="absolute inset-0 bg-black/60 flex items-center justify-center gap-1.5">
            <Shield className="w-4 h-4 text-red-400" />
            <span className="text-xs font-medium text-red-400">Restricted</span>
          </div>
        )}

        {/* Holy sites golden glow */}
        {isHolySite && allowed && (
          <div className="absolute inset-0 bg-gradient-to-t from-yellow-900/40 via-transparent to-transparent pointer-events-none" />
        )}
      </div>

      {/* ── Info ────────────────────────────────────────────────────────── */}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <h3 className={cn(
            "font-semibold text-sm leading-snug line-clamp-1 transition-colors",
            isHolySite ? "text-yellow-300 group-hover:text-yellow-200" : "text-white/90 group-hover:text-white",
          )}>
            {channel.name}
          </h3>
          {/* Large flag in header alongside channel name */}
          <span
            className="text-xl flex-shrink-0 mt-px leading-none"
            title={countryName}
            aria-label={countryName}
          >
            {flag}
          </span>
        </div>

        <p className="text-[11px] text-white/40 line-clamp-2 leading-relaxed mb-2.5">
          {channel.description}
        </p>

        {/* Category badge + country name */}
        <div className="flex items-center justify-between gap-2">
          <span className={cn(
            "inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full",
            meta.bgColor, meta.color
          )}>
            {meta.emoji} {meta.label}
          </span>
          <span className="text-[10px] text-white/25 truncate">{countryName}</span>
        </div>
      </div>
    </Link>
  );
}
