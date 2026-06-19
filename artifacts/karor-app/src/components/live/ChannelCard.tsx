/**
 * ChannelCard — Premium live TV channel card.
 *
 * Design: logo-centric tile (no YouTube thumbnail dependency — live stream
 * thumbnails are notoriously black/empty). Each card shows:
 *
 *  ┌────────────────────────────────────┐
 *  │  [● LIVE]                   [HD]  │  ← badges
 *  │                                    │
 *  │          ┌──────────────┐          │
 *  │          │  Channel     │          │  ← official logo (Clearbit CDN)
 *  │          │  Logo / Init │          │    or colored initial fallback
 *  │          └──────────────┘          │
 *  │                                    │
 *  │  🏳️ PK                   👁 540K  │  ← flag + viewers
 *  └────────────────────────────────────┘  ← category-gradient background
 *  │  Channel Name                  🏳️  │
 *  │  [📰 News]             Pakistan     │
 *  └────────────────────────────────────┘
 *
 * Logo fallback chain:
 *  1. CHANNEL_LOGOS[id]  — curated Clearbit / CDN URL
 *  2. Colored initial letter (always works, always on-brand)
 */
import { useState } from "react";
import { Link } from "wouter";
import { Shield, Eye } from "lucide-react";
import type { LiveChannel } from "@/lib/live-channels";
import { getCategoryMeta, isChannelAllowed, getChannelLogo } from "@/lib/live-channels";
import { getCountryFlag, getCountryName } from "@/lib/country-flags";
import { cn } from "@/lib/utils";

// ── Category → gradient background for the logo tile ─────────────────────────
const CATEGORY_GRADIENT: Record<string, string> = {
  "holy-sites":    "from-yellow-950 via-yellow-900/80 to-amber-950",
  "religious":     "from-emerald-950 via-emerald-900/70 to-teal-950",
  "news":          "from-blue-950 via-blue-900/70 to-indigo-950",
  "sports":        "from-orange-950 via-orange-900/70 to-red-950",
  "entertainment": "from-pink-950 via-rose-900/70 to-fuchsia-950",
  "kids":          "from-purple-950 via-purple-900/70 to-violet-950",
  "music":         "from-cyan-950 via-cyan-900/70 to-sky-950",
  "documentary":   "from-amber-950 via-amber-900/60 to-yellow-950",
  "government":    "from-slate-900 via-slate-800/80 to-zinc-950",
};

// ── Logo proxy — routes all logos through our server ─────────────────────────
// Bypasses Imgur / Clearbit hotlink blocking on mobile browsers.
function proxyLogoUrl(url: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  return `${base}/api/logo/proxy?url=${encodeURIComponent(url)}`;
}

// ── Inner logo component — 3-source fallback chain ───────────────────────────
// 1. Curated URL via our proxy (no hotlink blocking)
// 2. Clearbit guess via proxy
// 3. Brand-colored initial letter
interface LogoProps {
  logoUrl: string | undefined;
  channelName: string;
  meta: ReturnType<typeof getCategoryMeta>;
}

const LIVE_DOMAIN_HINTS: Record<string, string> = {
  "makkah":     "saudiradio.sa",
  "madinah":    "saudiradio.sa",
  "al jazeera": "aljazeera.net",
  "bbc":        "bbc.com",
  "cnn":        "cnn.com",
  "france 24":  "france24.com",
  "nasa":       "nasa.gov",
  "bloomberg":  "bloomberg.com",
  "nhk":        "nhk.or.jp",
  "geo":        "geo.tv",
  "ary":        "arynews.tv",
  "hum":        "humtv.com",
  "samaa":      "samaa.tv",
  "dunya":      "dunyanews.tv",
  "express":    "express.pk",
  "aaj":        "aaj.tv",
  "ted":        "ted.com",
  "nat geo":    "natgeotv.com",
  "c-span":     "c-span.org",
};

function guessClearbit(name: string): string | null {
  const lower = name.toLowerCase();
  for (const [key, domain] of Object.entries(LIVE_DOMAIN_HINTS)) {
    if (lower.includes(key)) return proxyLogoUrl(`https://logo.clearbit.com/${domain}`);
  }
  return null;
}

function ChannelLogo({ logoUrl, channelName, meta }: LogoProps) {
  const [source, setSource] = useState<0 | 1 | 2>(() => (logoUrl ? 0 : 2));
  const initial  = channelName.trim().charAt(0).toUpperCase();
  const clearbit = guessClearbit(channelName);
  const proxied  = logoUrl ? proxyLogoUrl(logoUrl) : null;

  function handleError() {
    setSource((prev) => (prev === 0 && clearbit ? 1 : 2));
  }

  const src = source === 0 ? proxied : source === 1 ? clearbit : null;

  if (src) {
    return (
      <div className="w-[72px] h-[72px] rounded-2xl overflow-hidden bg-white shadow-[0_8px_32px_rgba(0,0,0,0.5)] ring-1 ring-white/20 flex-shrink-0">
        <img
          src={src}
          alt={channelName}
          className="w-full h-full object-contain p-1.5"
          loading="lazy"
          onError={handleError}
        />
      </div>
    );
  }

  // Final fallback: brand-colored initial letter
  return (
    <div className={cn(
      "w-[72px] h-[72px] rounded-2xl flex items-center justify-center flex-shrink-0",
      "text-3xl font-black select-none",
      "shadow-[0_8px_32px_rgba(0,0,0,0.5)] ring-2",
      meta.bgColor, meta.color, "ring-current/20",
    )}>
      {initial}
    </div>
  );
}

// ── Main card ─────────────────────────────────────────────────────────────────
interface ChannelCardProps {
  channel: LiveChannel;
  userCountry: string;
}

export function ChannelCard({ channel, userCountry }: ChannelCardProps) {
  const allowed    = isChannelAllowed(channel, userCountry);
  const meta       = getCategoryMeta(channel.category);
  const logoUrl    = getChannelLogo(channel.id);
  const flag       = getCountryFlag(channel.countryCode);
  const countryName = getCountryName(channel.countryCode);
  const isHolySite = channel.category === "holy-sites";
  const gradient   = CATEGORY_GRADIENT[channel.category] ?? "from-zinc-900 to-zinc-950";

  return (
    <Link
      href={allowed ? `/live/${channel.id}` : "#"}
      className={cn(
        "group block rounded-2xl overflow-hidden border transition-all duration-300",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        isHolySite
          ? "border-yellow-500/40 hover:border-yellow-400/70 shadow-[0_0_24px_rgba(234,179,8,0.1)] hover:shadow-[0_0_40px_rgba(234,179,8,0.25)]"
          : "border-white/8 hover:border-white/25 hover:shadow-[0_4px_24px_rgba(0,0,0,0.4)]",
        allowed
          ? "cursor-pointer bg-zinc-900/80 hover:-translate-y-0.5"
          : "cursor-not-allowed opacity-50 bg-zinc-950/80",
      )}
      onClick={!allowed ? (e) => e.preventDefault() : undefined}
      data-testid={`channel-card-${channel.id}`}
    >
      {/* ── Logo tile ──────────────────────────────────────────────────────── */}
      <div
        className={cn(
          "relative flex flex-col items-center justify-center gap-3 py-6 px-3",
          "bg-gradient-to-b", gradient,
          "overflow-hidden",
        )}
      >
        {/* Subtle radial glow behind the logo */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_50%_50%,rgba(255,255,255,0.04),transparent)] pointer-events-none" />

        {/* Top badges row */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between">
          {/* LIVE indicator */}
          {allowed ? (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-600/90 text-white text-[9px] font-bold uppercase tracking-wider shadow">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              Live
            </span>
          ) : (
            <span />
          )}

          {/* HD badge */}
          {channel.isHD && allowed && (
            <span className="px-1.5 py-0.5 rounded bg-black/60 border border-white/15 text-[9px] font-bold text-amber-300 uppercase tracking-wider">
              HD
            </span>
          )}
        </div>

        {/* Channel logo */}
        <ChannelLogo logoUrl={logoUrl} channelName={channel.name} meta={meta} />

        {/* Bottom info overlay: flag + viewers */}
        {allowed && (
          <div className="flex items-center justify-between w-full px-1 mt-1">
            <span
              className="flex items-center gap-1 text-[11px] text-white/60 font-medium"
              title={countryName}
            >
              <span className="text-base leading-none">{flag}</span>
              <span>{channel.countryCode}</span>
            </span>
            <span className="flex items-center gap-1 text-[10px] text-white/40">
              <Eye className="w-3 h-3" />
              {channel.viewers}
            </span>
          </div>
        )}

        {/* Blocked overlay */}
        {!allowed && (
          <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-2">
            <Shield className="w-5 h-5 text-red-400" />
            <span className="text-[11px] font-semibold text-red-400">Restricted</span>
          </div>
        )}

        {/* Holy sites golden shimmer */}
        {isHolySite && allowed && (
          <div className="absolute inset-0 bg-gradient-to-t from-yellow-800/20 via-transparent to-transparent pointer-events-none" />
        )}
      </div>

      {/* ── Info strip ─────────────────────────────────────────────────────── */}
      <div className="px-3 py-2.5 bg-zinc-900/90">
        {/* Channel name */}
        <div className="flex items-start justify-between gap-1.5 mb-1.5">
          <h3 className={cn(
            "font-bold text-[13px] leading-snug line-clamp-1 flex-1 min-w-0 transition-colors",
            isHolySite
              ? "text-yellow-300 group-hover:text-yellow-200"
              : "text-white/90 group-hover:text-white",
          )}>
            {channel.name}
          </h3>
          <span
            className="text-base flex-shrink-0 leading-none mt-px"
            title={countryName}
            aria-label={countryName}
          >
            {flag}
          </span>
        </div>

        {/* Category badge + country */}
        <div className="flex items-center justify-between gap-2">
          <span className={cn(
            "inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full truncate",
            meta.bgColor, meta.color,
          )}>
            <span className="leading-none">{meta.emoji}</span>
            {meta.label}
          </span>
          <span className="text-[10px] text-white/25 truncate flex-shrink-0">{countryName}</span>
        </div>
      </div>
    </Link>
  );
}
