/**
 * Free TV Page — Auto-fetched IPTV Channels
 *
 * Displays channels sourced automatically by the Content Management Robot.
 * All channels are copyright-free, free-to-air public broadcasts.
 * Dead links are auto-removed by the 24/7 validator. No manual curation needed.
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { useVideoWatchdog } from "@/hooks/useVideoWatchdog";
import { motion, AnimatePresence } from "framer-motion";
import {
  Tv2, Wifi, Globe2, Search, RefreshCw, Radio,
  Signal, ShieldCheck, Loader2,
  AlertCircle, Play, Clock, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AdBanner } from "@/components/ads/AdBanner";

// ── Types ─────────────────────────────────────────────────────────────────────

interface Channel {
  id:          number;
  name:        string;
  logo:        string | null;
  category:    string;
  country:     string | null;
  language:    string | null;
  streamUrl:   string;
  latencyMs:   number | null;
  lastHealthy: string | null;
}

interface ChannelResponse {
  channels:   Channel[];
  total:      number;
  categories: string[];
  source:     string;
  policy:     string;
}

interface RobotStatus {
  stats: {
    channels: { active: number; total: number };
    movies:   { active: number; total: number };
  };
  robot: {
    channelRefreshAt:  string | null;
    movieRefreshAt:    string | null;
    cycleCount:        number;
    validator: {
      running:    boolean;
      lastRunAt:  string | null;
    };
  };
}

// ── Country helpers ───────────────────────────────────────────────────────────

/** Comprehensive ISO 3166-1 alpha-2 → country name map */
const ISO2_TO_NAME: Record<string, string> = {
  AF: "Afghanistan",    AL: "Albania",        DZ: "Algeria",        AD: "Andorra",
  AO: "Angola",        AR: "Argentina",      AM: "Armenia",        AU: "Australia",
  AT: "Austria",       AZ: "Azerbaijan",     BS: "Bahamas",        BH: "Bahrain",
  BD: "Bangladesh",    BY: "Belarus",        BE: "Belgium",        BZ: "Belize",
  BJ: "Benin",         BT: "Bhutan",         BO: "Bolivia",        BA: "Bosnia",
  BW: "Botswana",      BR: "Brazil",         BN: "Brunei",         BG: "Bulgaria",
  BF: "Burkina Faso",  BI: "Burundi",        KH: "Cambodia",       CM: "Cameroon",
  CA: "Canada",        CV: "Cape Verde",     CF: "C. African Rep.",TD: "Chad",
  CL: "Chile",         CN: "China",          CO: "Colombia",       KM: "Comoros",
  CD: "Dem. Rep. Congo",CG: "Congo",         CR: "Costa Rica",     HR: "Croatia",
  CU: "Cuba",          CY: "Cyprus",         CZ: "Czech Republic", DK: "Denmark",
  DJ: "Djibouti",      DO: "Dominican Rep.", EC: "Ecuador",        EG: "Egypt",
  SV: "El Salvador",   GQ: "Eq. Guinea",     ER: "Eritrea",        EE: "Estonia",
  ET: "Ethiopia",      FJ: "Fiji",           FI: "Finland",        FR: "France",
  GA: "Gabon",         GM: "Gambia",         GE: "Georgia",        DE: "Germany",
  GH: "Ghana",         GR: "Greece",         GT: "Guatemala",      GN: "Guinea",
  GW: "Guinea-Bissau", GY: "Guyana",         HT: "Haiti",          HN: "Honduras",
  HU: "Hungary",       IS: "Iceland",        IN: "India",          ID: "Indonesia",
  IR: "Iran",          IQ: "Iraq",           IE: "Ireland",        IL: "Israel",
  IT: "Italy",         JM: "Jamaica",        JP: "Japan",          JO: "Jordan",
  KZ: "Kazakhstan",    KE: "Kenya",          KP: "North Korea",    KR: "South Korea",
  KW: "Kuwait",        KG: "Kyrgyzstan",     LA: "Laos",           LV: "Latvia",
  LB: "Lebanon",       LS: "Lesotho",        LR: "Liberia",        LY: "Libya",
  LI: "Liechtenstein", LT: "Lithuania",      LU: "Luxembourg",     MG: "Madagascar",
  MW: "Malawi",        MY: "Malaysia",       MV: "Maldives",       ML: "Mali",
  MT: "Malta",         MR: "Mauritania",     MU: "Mauritius",      MX: "Mexico",
  MD: "Moldova",       MC: "Monaco",         MN: "Mongolia",       ME: "Montenegro",
  MA: "Morocco",       MZ: "Mozambique",     MM: "Myanmar",        NA: "Namibia",
  NP: "Nepal",         NL: "Netherlands",    NZ: "New Zealand",    NI: "Nicaragua",
  NE: "Niger",         NG: "Nigeria",        MK: "North Macedonia", NO: "Norway",
  OM: "Oman",          PK: "Pakistan",       PA: "Panama",         PG: "Papua N.G.",
  PY: "Paraguay",      PE: "Peru",           PH: "Philippines",    PL: "Poland",
  PT: "Portugal",      QA: "Qatar",          RO: "Romania",        RU: "Russia",
  RW: "Rwanda",        SA: "Saudi Arabia",   SN: "Senegal",        RS: "Serbia",
  SL: "Sierra Leone",  SG: "Singapore",      SK: "Slovakia",       SI: "Slovenia",
  SO: "Somalia",       ZA: "South Africa",   SS: "South Sudan",    ES: "Spain",
  LK: "Sri Lanka",     SD: "Sudan",          SR: "Suriname",       SZ: "Eswatini",
  SE: "Sweden",        CH: "Switzerland",    SY: "Syria",          TW: "Taiwan",
  TJ: "Tajikistan",    TZ: "Tanzania",       TH: "Thailand",       TL: "Timor-Leste",
  TG: "Togo",          TT: "Trinidad",       TN: "Tunisia",        TR: "Turkey",
  TM: "Turkmenistan",  UG: "Uganda",         UA: "Ukraine",        AE: "UAE",
  GB: "United Kingdom",US: "United States",  UY: "Uruguay",        UZ: "Uzbekistan",
  VE: "Venezuela",     VN: "Vietnam",        YE: "Yemen",          ZM: "Zambia",
  ZW: "Zimbabwe",      PS: "Palestine",      XK: "Kosovo",
};

/** Compute flag emoji from ISO 3166-1 alpha-2 code (works in all modern browsers). */
function isoFlag(code: string): string {
  return [...code.toUpperCase()]
    .map((c) => String.fromCodePoint(0x1F1E6 - 65 + c.charCodeAt(0)))
    .join("");
}

/** Short display name for chip (use abbreviations to keep chips compact). */
function countryShortName(code: string): string {
  return ISO2_TO_NAME[code.toUpperCase()] ?? code.toUpperCase();
}

/** Map of common country search keywords → ISO 2-letter code (lowercase) */
const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  pakistan:              "pk",  india:          "in",  bangladesh:    "bd",
  "saudi arabia":        "sa",  ksa:            "sa",  "united arab emirates": "ae",
  uae:                   "ae",  emirates:        "ae",  turkey:         "tr",
  türkiye:               "tr",  egypt:          "eg",  iraq:           "iq",
  afghanistan:           "af",  indonesia:      "id",  nigeria:        "ng",
  kenya:                 "ke",  morocco:        "ma",  "united states":"us",
  usa:                   "us",  america:        "us",  "united kingdom":"gb",
  uk:                    "gb",  britain:        "gb",  england:        "gb",
  germany:               "de",  france:         "fr",  "south korea":  "kr",
  korea:                 "kr",  china:          "cn",  iran:           "ir",
  russia:                "ru",  japan:          "jp",  brazil:         "br",
  mexico:                "mx",  italy:          "it",  spain:          "es",
  australia:             "au",  canada:         "ca",  netherlands:    "nl",
  portugal:              "pt",  poland:         "pl",  ukraine:        "ua",
  vietnam:               "vn",  thailand:       "th",  malaysia:       "my",
  philippines:           "ph",  ethiopia:       "et",  ghana:          "gh",
  tanzania:              "tz",  algeria:        "dz",  sudan:          "sd",
  senegal:               "sn",  colombia:       "co",  argentina:      "ar",
  peru:                  "pe",  venezuela:      "ve",  chile:          "cl",
  romania:               "ro",  qatar:          "qa",  kuwait:         "kw",
  oman:                  "om",  jordan:         "jo",  syria:          "sy",
  libya:                 "ly",  tunisia:        "tn",  lebanon:        "lb",
  yemen:                 "ye",  azerbaijan:     "az",  kazakhstan:     "kz",
  uzbekistan:            "uz",  myanmar:        "mm",  cambodia:       "kh",
  "sri lanka":           "lk",  nepal:          "np",  "ivory coast":  "ci",
};

/** Map a user search string to a country code if it matches a country name. */
function searchToCountryCode(q: string): string | null {
  const lower = q.toLowerCase().trim();
  if (!lower) return null;
  if (COUNTRY_NAME_TO_CODE[lower]) return COUNTRY_NAME_TO_CODE[lower];
  for (const [name, code] of Object.entries(COUNTRY_NAME_TO_CODE)) {
    if (name.startsWith(lower) || lower.startsWith(name.split(" ")[0])) return code;
  }
  // Also try direct ISO2 match (e.g. user types "PK")
  const up = lower.toUpperCase();
  if (ISO2_TO_NAME[up]) return lower;
  return null;
}

// ── Category metadata ─────────────────────────────────────────────────────────

const CATEGORY_META: Record<string, { emoji: string; label: string }> = {
  news:          { emoji: "📰", label: "News" },
  kids:          { emoji: "🧸", label: "Kids" },
  documentary:   { emoji: "🎬", label: "Docs" },
  education:     { emoji: "📚", label: "Education" },
  religious:     { emoji: "🕌", label: "Religious" },
  weather:       { emoji: "🌤️", label: "Weather" },
  science:       { emoji: "🔬", label: "Science" },
  nature:        { emoji: "🌿", label: "Nature" },
  family:        { emoji: "👨‍👩‍👧", label: "Family" },
  animation:     { emoji: "🎨", label: "Animation" },
  cooking:       { emoji: "🍳", label: "Cooking" },
  health:        { emoji: "💊", label: "Health" },
  travel:        { emoji: "✈️", label: "Travel" },
  business:      { emoji: "💼", label: "Business" },
  general:       { emoji: "📺", label: "General" },
  culture:       { emoji: "🎭", label: "Culture" },
  entertainment: { emoji: "🎪", label: "Entertainment" },
  music:         { emoji: "🎵", label: "Music" },
  sports:        { emoji: "⚽", label: "Sports" },
  movies:        { emoji: "🍿", label: "Movies" },
  lifestyle:     { emoji: "💅", label: "Lifestyle" },
  comedy:        { emoji: "😂", label: "Comedy" },
  classic:       { emoji: "📻", label: "Classic" },
  gaming:        { emoji: "🎮", label: "Gaming" },
  tech:          { emoji: "💻", label: "Tech" },
  auto:          { emoji: "🚗", label: "Auto" },
  military:      { emoji: "🎖️", label: "Military" },
  outdoor:       { emoji: "🏕️", label: "Outdoor" },
};

function catMeta(cat: string) {
  return CATEGORY_META[cat] ?? { emoji: "📺", label: cat };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildApiUrl(path: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  return `${base}/api${path}`;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "never";
  const secs = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60)   return `${secs}s ago`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
  return `${Math.floor(secs / 3600)}h ago`;
}

// ── TV Player Modal ───────────────────────────────────────────────────────────

function TvPlayer({ channel, onClose }: { channel: Channel; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError]     = useState(false);
  const [loading, setLoading] = useState(true);

  // Stall recovery — if the video stops advancing for 5s, attempt a silent reload.
  const onStallRecover = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.load();
    video.play().catch(() => {});
  }, []);

  useVideoWatchdog(videoRef, { onStall: onStallRecover, enabled: !error && !loading });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const isHls = channel.streamUrl.includes(".m3u8") || channel.streamUrl.includes(".m3u");
    let hlsInstance: { destroy: () => void } | null = null;
    let cancelled = false;

    if (isHls && !video.canPlayType("application/vnd.apple.mpegurl")) {
      import("hls.js").then((mod) => {
        if (cancelled) return;
        const Hls = mod.default;
        if (Hls.isSupported()) {
          const hls = new Hls({ maxBufferLength: 30 });
          hlsInstance = hls;
          hls.loadSource(channel.streamUrl);
          hls.attachMedia(video);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!cancelled) { setLoading(false); video.play().catch(() => {}); }
          });
          hls.on(Hls.Events.ERROR, (_: unknown, data: { fatal?: boolean }) => {
            if (!cancelled && data.fatal) setError(true);
          });
        } else {
          video.src = channel.streamUrl;
          video.play().catch(() => setError(true));
          setLoading(false);
        }
      }).catch(() => {
        if (!cancelled) { video.src = channel.streamUrl; setLoading(false); }
      });
    } else {
      video.src = channel.streamUrl;
      video.play().catch(() => setError(true));
      setLoading(false);
    }

    return () => {
      cancelled = true;
      hlsInstance?.destroy();
    };
  }, [channel.streamUrl]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.9, y: 20 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl overflow-hidden border border-white/10 bg-black"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 bg-white/5">
          {channel.logo
            ? <img src={channel.logo} alt="" className="w-8 h-8 rounded object-contain bg-black" />
            : <div className="w-8 h-8 rounded bg-white/10 flex items-center justify-center"><Tv2 className="w-4 h-4 text-white/50" /></div>
          }
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-sm truncate">{channel.name}</p>
            <p className="text-white/40 text-xs">{catMeta(channel.category).emoji} {catMeta(channel.category).label} · Free to Air</p>
          </div>
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-green-500/15 border border-green-500/25 text-green-400 text-xs font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />LIVE
          </div>
          <button onClick={onClose} className="ml-2 text-white/40 hover:text-white text-xl leading-none">✕</button>
        </div>

        <div className="relative aspect-video bg-black">
          {loading && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
            </div>
          )}
          {error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/50">
              <AlertCircle className="w-10 h-10" />
              <p className="text-sm">Stream temporarily unavailable</p>
              <p className="text-xs text-white/30">The robot will auto-replace this feed within 30 min</p>
            </div>
          ) : (
            <video
              ref={videoRef}
              className="w-full h-full"
              controls
              autoPlay
              playsInline
              onCanPlay={() => setLoading(false)}
              onError={() => { setError(true); setLoading(false); }}
            />
          )}
        </div>

        <div className="px-4 py-2.5 flex items-center justify-between border-t border-white/8 bg-white/3">
          <div className="flex items-center gap-1.5 text-xs text-white/30">
            <ShieldCheck className="w-3.5 h-3.5 text-green-400" />
            <span className="text-green-400">AdMob safe · Copyright-free · Public broadcast</span>
          </div>
          {channel.latencyMs && (
            <span className="text-xs text-white/20">{channel.latencyMs}ms</span>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Category gradient map for the logo tile ───────────────────────────────────

const CAT_GRADIENT: Record<string, string> = {
  news:          "from-blue-950 via-blue-900/70 to-indigo-950",
  sports:        "from-orange-950 via-orange-900/70 to-red-950",
  entertainment: "from-pink-950 via-rose-900/70 to-fuchsia-950",
  kids:          "from-purple-950 via-purple-900/70 to-violet-950",
  music:         "from-cyan-950 via-cyan-900/70 to-sky-950",
  documentary:   "from-amber-950 via-amber-900/60 to-yellow-950",
  religious:     "from-emerald-950 via-emerald-900/70 to-teal-950",
  travel:        "from-teal-950 via-teal-900/70 to-green-950",
  education:     "from-indigo-950 via-indigo-900/70 to-blue-950",
  business:      "from-slate-900 via-slate-800/80 to-zinc-950",
  government:    "from-slate-900 via-slate-800/80 to-zinc-950",
  science:       "from-sky-950 via-sky-900/70 to-blue-950",
  nature:        "from-green-950 via-green-900/70 to-emerald-950",
  health:        "from-rose-950 via-rose-900/60 to-pink-950",
  cooking:       "from-orange-950 via-amber-900/60 to-yellow-950",
  lifestyle:     "from-pink-950 via-pink-900/60 to-rose-950",
  movies:        "from-violet-950 via-violet-900/70 to-purple-950",
  comedy:        "from-yellow-950 via-yellow-900/60 to-amber-950",
  tech:          "from-cyan-950 via-slate-900/80 to-blue-950",
  general:       "from-zinc-900 via-zinc-800/70 to-zinc-950",
};

// ── Accent colour for initial letter fallback ─────────────────────────────────

const CAT_ACCENT: Record<string, string> = {
  news:          "text-blue-400",
  sports:        "text-orange-400",
  entertainment: "text-pink-400",
  kids:          "text-purple-400",
  music:         "text-cyan-400",
  documentary:   "text-amber-400",
  religious:     "text-emerald-400",
  travel:        "text-teal-400",
  education:     "text-indigo-400",
  business:      "text-slate-300",
  science:       "text-sky-400",
  nature:        "text-green-400",
  health:        "text-rose-400",
  cooking:       "text-orange-300",
  lifestyle:     "text-pink-300",
  movies:        "text-violet-400",
  comedy:        "text-yellow-400",
  general:       "text-zinc-300",
};

// ── Logo proxy helper — routes all logos through our server ──────────────────
// Bypasses Imgur / Clearbit hotlink blocking on mobile browsers.

function proxyLogoUrl(url: string): string {
  const base = (import.meta.env.BASE_URL as string).replace(/\/$/, "");
  return `${base}/api/logo/proxy?url=${encodeURIComponent(url)}`;
}

// Clearbit domain guesses for common Pakistani / global channels
const CHANNEL_DOMAIN_HINTS: Record<string, string> = {
  "geo":          "geo.tv",
  "ary":          "arynews.tv",
  "express":      "express.pk",
  "aaj":          "aaj.tv",
  "bol":          "bolentertainment.com",
  "hum":          "humtv.com",
  "ptv":          "ptv.com.pk",
  "samaa":        "samaa.tv",
  "dawn":         "dawn.com",
  "dunya":        "dunyanews.tv",
  "capital":      "capitaltvnews.pk",
  "92 news":      "92newshd.tv",
  "neo":          "neotv.pk",
  "urdu1":        "urdu1.tv",
  "tv one":       "tvone.com.pk",
  "bbc":          "bbc.com",
  "cnn":          "cnn.com",
  "aljazeera":    "aljazeera.net",
  "france 24":    "france24.com",
  "rt ":          "rt.com",
  "nasa":         "nasa.gov",
  "bloomberg":    "bloomberg.com",
  "fox":          "foxnews.com",
  "euronews":     "euronews.com",
  "dw ":          "dw.com",
  "nhk":          "nhk.or.jp",
};

function guessClearbitUrl(name: string): string | null {
  const lower = name.toLowerCase();
  for (const [key, domain] of Object.entries(CHANNEL_DOMAIN_HINTS)) {
    if (lower.includes(key)) {
      return proxyLogoUrl(`https://logo.clearbit.com/${domain}`);
    }
  }
  return null;
}

// ── Channel logo with 3-source fallback chain ─────────────────────────────────
// Source 1: DB logo URL (via proxy — no hotlink blocking)
// Source 2: Clearbit domain guess (via proxy)
// Source 3: Styled initial letter (always works)

function FreeTvLogo({ logo, name, accent }: { logo: string | null; name: string; accent: string }) {
  // Track which source we're on: 0=proxy, 1=clearbit, 2=initial
  const [source, setSource] = useState<0 | 1 | 2>(() => (logo ? 0 : 2));
  const initial  = name.trim().charAt(0).toUpperCase();
  const clearbit = guessClearbitUrl(name);

  const proxied = logo ? proxyLogoUrl(logo) : null;

  function handleError() {
    setSource((prev) => {
      if (prev === 0 && clearbit) return 1;
      return 2;
    });
  }

  const src = source === 0 ? proxied : source === 1 ? clearbit : null;

  if (src) {
    return (
      <div className="w-[60px] h-[60px] rounded-xl overflow-hidden bg-white shadow-[0_6px_24px_rgba(0,0,0,0.5)] ring-1 ring-white/20 flex-shrink-0">
        <img
          src={src}
          alt={name}
          className="w-full h-full object-contain p-1"
          loading="lazy"
          onError={handleError}
        />
      </div>
    );
  }

  // Final fallback: styled initial letter
  return (
    <div className={cn(
      "w-[60px] h-[60px] rounded-xl flex items-center justify-center flex-shrink-0",
      "bg-black/40 ring-1 ring-white/10 shadow-[0_6px_24px_rgba(0,0,0,0.5)]",
      "text-[28px] font-black select-none", accent,
    )}>
      {initial}
    </div>
  );
}

// ── Channel Card ──────────────────────────────────────────────────────────────

function ChannelCard({ channel, onClick }: { channel: Channel; onClick: () => void }) {
  const meta     = catMeta(channel.category);
  const gradient = CAT_GRADIENT[channel.category] ?? CAT_GRADIENT.general;
  const accent   = CAT_ACCENT[channel.category] ?? "text-zinc-300";
  const isRecent = channel.lastHealthy
    && (Date.now() - new Date(channel.lastHealthy).getTime()) < 60 * 60_000;
  const flag = channel.country ? isoFlag(channel.country.toUpperCase()) : null;

  return (
    <motion.button
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="relative flex flex-col rounded-2xl border border-white/8 hover:border-white/22 overflow-hidden text-left group transition-all duration-300 bg-zinc-900/80 hover:shadow-[0_4px_20px_rgba(0,0,0,0.4)]"
    >
      {/* ── Logo tile ──────────────────────────────────────────────────────── */}
      <div className={cn(
        "relative flex flex-col items-center justify-center py-5 px-2 gap-2",
        "bg-gradient-to-b", gradient,
      )}>
        {/* Subtle radial glow */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_60%_at_50%_50%,rgba(255,255,255,0.03),transparent)] pointer-events-none" />

        {/* LIVE badge + status dot */}
        <div className="absolute top-2 left-2 right-2 flex items-center justify-between">
          <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-600/85 text-white text-[8px] font-bold uppercase tracking-wider">
            <span className={cn("w-1 h-1 rounded-full bg-white", isRecent && "animate-pulse")} />
            Live
          </span>
          {flag && <span className="text-sm leading-none">{flag}</span>}
        </div>

        <FreeTvLogo logo={channel.logo} name={channel.name} accent={accent} />

        {/* Category badge inside tile */}
        <span className="text-[9px] text-white/40 font-medium">{meta.emoji} {meta.label}</span>

        {/* Play overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center shadow-lg">
            <Play className="w-5 h-5 text-black fill-black ml-0.5" />
          </div>
        </div>
      </div>

      {/* ── Name strip ─────────────────────────────────────────────────────── */}
      <div className="px-2.5 py-2 bg-zinc-900">
        <p className="text-white/85 text-[11px] font-semibold leading-tight line-clamp-2 group-hover:text-white transition-colors">
          {channel.name}
        </p>
        {channel.latencyMs && (
          <p className="text-white/25 text-[9px] mt-0.5">{channel.latencyMs}ms</p>
        )}
      </div>
    </motion.button>
  );
}

// ── Robot Status Bar ──────────────────────────────────────────────────────────

function RobotStatusBar({ status }: { status: RobotStatus | null }) {
  if (!status) return null;
  const { stats, robot } = status;

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-2xl bg-white/4 border border-white/8 text-xs">
      <div className="flex items-center gap-1.5 text-green-400 font-semibold">
        <Signal className="w-3.5 h-3.5 animate-pulse" />
        Robot Active
      </div>
      <span className="text-white/20">·</span>
      <span className="text-white/50">
        <span className="text-white font-medium">{stats.channels.active}</span>/{stats.channels.total} channels live
      </span>
      <span className="text-white/20">·</span>
      <span className="text-white/50">
        <span className="text-white font-medium">{stats.movies.active}</span> movies
      </span>
      <span className="text-white/20">·</span>
      <span className="text-white/50 flex items-center gap-1">
        <Clock className="w-3 h-3" />
        Validated {timeAgo(robot.validator.lastRunAt)}
      </span>
      <span className="text-white/20">·</span>
      <span className="text-white/50 flex items-center gap-1">
        <RefreshCw className="w-3 h-3" />
        Refreshed {timeAgo(robot.channelRefreshAt)}
      </span>
      {robot.validator.running && (
        <span className="ml-auto text-yellow-400 flex items-center gap-1">
          <Loader2 className="w-3 h-3 animate-spin" />Validating…
        </span>
      )}
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function FreeTvPage() {
  const [channels, setChannels]       = useState<Channel[]>([]);
  const [categories, setCategories]   = useState<string[]>([]);
  const [activeCategory, setCategory] = useState<string>("all");
  const [activeCountry, setCountry]   = useState<string>("");      // ISO code e.g. "PK"
  const [search, setSearch]           = useState("");
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState(false);
  const [robotStatus, setRobotStatus] = useState<RobotStatus | null>(null);
  const [playing, setPlaying]         = useState<Channel | null>(null);
  const [refreshing, setRefreshing]   = useState(false);
  const [countryList, setCountryList] = useState<{ code: string; count: number }[]>([]);

  // ── Fetch channels from server ─────────────────────────────────────────────

  const fetchChannels = useCallback(async (opts?: {
    category?: string;
    country?:  string;
    q?:        string;
  }) => {
    setLoading(true);
    setError(false);
    try {
      const cat = opts?.category ?? activeCategory;
      const cou = opts?.country  !== undefined ? opts.country : activeCountry;
      const q   = opts?.q        !== undefined ? opts.q       : "";

      const params = new URLSearchParams({ limit: "300" });
      if (cat && cat !== "all")  params.set("category", cat);
      if (cou)                   params.set("country",  cou.toUpperCase());
      if (q)                     params.set("q",        q);

      const res = await fetch(buildApiUrl(`/content/channels?${params}`));
      if (!res.ok) throw new Error("Failed");
      const data = await res.json() as ChannelResponse;
      setChannels(data.channels);
      setCategories(data.categories ?? []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [activeCategory, activeCountry]);

  const fetchStatus = async () => {
    try {
      const res = await fetch(buildApiUrl("/content/robot/status"));
      if (res.ok) setRobotStatus(await res.json() as RobotStatus);
    } catch {}
  };

  const fetchCountries = async () => {
    try {
      const res = await fetch(buildApiUrl("/content/channels/countries"));
      if (res.ok) {
        const data = await res.json() as { countries: { code: string; count: number }[] };
        setCountryList(data.countries ?? []);
      }
    } catch {}
  };

  useEffect(() => {
    fetchChannels();
    fetchStatus();
    fetchCountries();
    const t = setInterval(fetchStatus, 30_000);
    return () => clearInterval(t);
  }, []);

  // ── Debounced search — sends request to server after 350 ms ───────────────

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

    searchTimerRef.current = setTimeout(() => {
      // If the search matches a country name, also apply a country filter
      const countryCode = searchToCountryCode(value);
      fetchChannels({
        category: activeCategory,
        country:  countryCode ?? activeCountry,
        q:        value,
      });
    }, 350);
  };

  const clearSearch = () => {
    setSearch("");
    fetchChannels({ category: activeCategory, country: activeCountry, q: "" });
  };

  // ── Category & country filter handlers ────────────────────────────────────

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    fetchChannels({ category: cat, country: activeCountry, q: search });
  };

  const handleCountryChange = (code: string) => {
    const next = activeCountry === code ? "" : code;  // toggle
    setCountry(next);
    fetchChannels({ category: activeCategory, country: next, q: search });
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await fetch(buildApiUrl("/content/robot/refresh"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "validate" }),
      });
      setTimeout(fetchStatus, 3000);
    } finally {
      setRefreshing(false);
    }
  };

  const allCategories = ["all", ...categories];

  return (
    <div className="min-h-screen pt-4 pb-24 px-4 md:px-6 max-w-screen-xl mx-auto">

      {/* ── Page Header ──────────────────────────────────────────────────────── */}
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-1">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
            <Tv2 className="w-5 h-5 text-black" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Free Live TV</h1>
            <p className="text-white/40 text-sm">Auto-fetched · Copyright-free · AdMob compliant</p>
          </div>
          <button
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-white/60 hover:text-white text-xs transition-all"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin")} />
            {refreshing ? "Running…" : "Validate Links"}
          </button>
        </div>

        {/* Trust badges */}
        <div className="flex flex-wrap gap-2 mt-3">
          {[
            { icon: ShieldCheck, text: "AdMob Safe",         color: "text-green-400" },
            { icon: Globe2,      text: "195 Nations",         color: "text-blue-400"  },
            { icon: Radio,       text: "Free-to-Air Only",    color: "text-yellow-400"},
            { icon: Wifi,        text: "24/7 Auto-Validated", color: "text-purple-400"},
          ].map((b) => (
            <div key={b.text} className={cn("flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-white/5 border border-white/8", b.color)}>
              <b.icon className="w-3 h-3" />{b.text}
            </div>
          ))}
        </div>
      </div>

      {/* ── Robot Status ─────────────────────────────────────────────────────── */}
      <div className="mb-5">
        <RobotStatusBar status={robotStatus} />
      </div>

      {/* ── Search ───────────────────────────────────────────────────────────── */}
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
        <input
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Search by channel name or country (e.g. Pakistan, India, USA…)"
          className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-primary/50 transition-colors"
        />
        {search && (
          <button
            onClick={clearSearch}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ── Country quick-filter chips (regional countries pinned first) ────────── */}
      {countryList.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-3 scrollbar-none">
          {[
            // Pin key regional countries first so South Asian / Arab users see them immediately
            ...["PK", "IN", "SA", "AE", "TR", "BD", "ID", "NG", "EG", "IR"].map((pin) => {
              const entry = countryList.find((c) => c.code.toUpperCase() === pin);
              return entry ? { code: pin, count: entry.count, pinned: true } : null;
            }).filter(Boolean) as { code: string; count: number; pinned: boolean }[],
            // Remaining countries by channel count
            ...countryList
              .filter((c) => !["PK","IN","SA","AE","TR","BD","ID","NG","EG","IR"].includes(c.code.toUpperCase()))
              .map((c) => ({ ...c, pinned: false })),
          ].map(({ code, count, pinned }) => {
            const upper  = code.toUpperCase();
            const active = activeCountry.toUpperCase() === upper;
            const flag   = isoFlag(upper);
            const name   = countryShortName(upper);
            return (
              <button
                key={code}
                onClick={() => handleCountryChange(upper)}
                title={`${name} · ${count} channels`}
                className={cn(
                  "flex-shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all whitespace-nowrap border",
                  active
                    ? "border-primary/50 text-black"
                    : pinned
                      ? "border-primary/20 text-white/70 bg-primary/8 hover:bg-primary/15 hover:text-white"
                      : "border-white/10 text-white/50 bg-white/4 hover:bg-white/8 hover:text-white",
                )}
                style={active ? { background: "linear-gradient(135deg, #D4AF37, #FFD700)" } : {}}
              >
                <span>{flag}</span> {name}
                <span className={cn("ml-0.5 text-[10px]", active ? "text-black/60" : "text-white/30")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Category tabs ─────────────────────────────────────────────────────── */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-5 scrollbar-none">
        {allCategories.map((cat) => {
          const meta = cat === "all" ? { emoji: "📺", label: "All" } : catMeta(cat);
          const active = activeCategory === cat;
          return (
            <button
              key={cat}
              onClick={() => handleCategoryChange(cat)}
              className={cn(
                "flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-all whitespace-nowrap border",
                active
                  ? "border-primary/50 text-black"
                  : "border-white/10 text-white/50 bg-white/4 hover:bg-white/8 hover:text-white",
              )}
              style={active ? { background: "linear-gradient(135deg, #D4AF37, #FFD700)" } : {}}
            >
              <span>{meta.emoji}</span> {meta.label}
            </button>
          );
        })}
      </div>

      {/* ── Active filters summary ─────────────────────────────────────────── */}
      {(activeCountry || (search && !loading)) && (
        <div className="flex items-center gap-2 mb-4 text-xs text-white/40">
          <span>Showing</span>
          {activeCountry && (
            <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">
              {isoFlag(activeCountry)} {countryShortName(activeCountry)}
            </span>
          )}
          {search && (
            <span className="px-2 py-0.5 rounded-full bg-white/8 text-white/60 border border-white/10">
              "{search}"
            </span>
          )}
          <button onClick={() => {
            setSearch("");
            setCountry("");
            fetchChannels({ category: activeCategory, country: "", q: "" });
          }} className="text-white/30 hover:text-white transition-colors flex items-center gap-0.5">
            <X className="w-3 h-3" /> clear
          </button>
        </div>
      )}

      {/* ── Channel Grid ─────────────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
            <p className="text-white/40 text-sm">Loading channels…</p>
          </div>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 py-20 text-white/40">
          <AlertCircle className="w-10 h-10" />
          <p>Failed to load channels — the robot may be refreshing</p>
          <button onClick={() => fetchChannels()} className="text-primary text-sm">Try again</button>
        </div>
      ) : channels.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-20 text-white/40">
          <Tv2 className="w-10 h-10" />
          {activeCountry && !search ? (
            <>
              <p>No country-specific channels yet for this region</p>
              <p className="text-xs text-white/25">
                The robot fetches country-tagged channels every 6 hours.
                Try clicking "Validate Links" to trigger a refresh.
              </p>
            </>
          ) : search ? (
            <>
              <p>No channels matching "{search}"</p>
              <p className="text-xs text-white/25">
                Try a broader search or browse by country filter above
              </p>
            </>
          ) : (
            <>
              <p>No active channels in this category yet</p>
              <p className="text-xs text-white/25">The robot is validating links — check back in a minute</p>
            </>
          )}
        </div>
      ) : (
        <div>
          <p className="text-white/30 text-xs mb-3">{channels.length} channels available</p>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8 gap-3">
            {channels.map((ch) => (
              <ChannelCard key={ch.id} channel={ch} onClick={() => setPlaying(ch)} />
            ))}
          </div>
        </div>
      )}

      {/* ── How it works ─────────────────────────────────────────────────────── */}
      <div className="mt-10 p-5 rounded-2xl border border-white/8 bg-white/3">
        <h3 className="text-white font-semibold mb-3 flex items-center gap-2">
          <Signal className="w-4 h-4 text-primary" /> How the Content Robot Works
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { step: "1", title: "Auto-Fetch",    desc: "Every 6 hours, the robot fetches fresh channel lists from iptv-org — a curated database of public free-to-air broadcasts from 195 countries." },
            { step: "2", title: "Safety Filter", desc: "Every channel is checked against a keyword blocklist and category allowlist. Adult, pirated, and copyrighted content is blocked automatically." },
            { step: "3", title: "Live Validate", desc: "Every 30 minutes, all stream URLs are tested. HLS manifests are verified; MP4 links are HEAD-checked. Dead streams are auto-disabled." },
            { step: "4", title: "Auto-Replace",  desc: "On the next 6-hour refresh cycle, disabled channels are replaced with fresh working alternatives from the same category." },
          ].map((s) => (
            <div key={s.step} className="flex gap-3">
              <div className="w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold text-black"
                style={{ background: "linear-gradient(135deg, #D4AF37, #FFD700)" }}>
                {s.step}
              </div>
              <div>
                <p className="text-white/80 font-medium text-sm mb-1">{s.title}</p>
                <p className="text-white/40 text-xs leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/*
       * Banner Ad — LiveTV_Mamtaz_Bhai (ca-app-pub-4196491510867567/6024225122)
       * Placed below all channel grids. Not near any play button or stream control.
       */}
      <div className="mt-6 px-1">
        <AdBanner slot="livetv" />
      </div>

      {/* ── TV Player modal ───────────────────────────────────────────────────── */}
      <AnimatePresence>
        {playing && (
          <TvPlayer channel={playing} onClose={() => setPlaying(null)} />
        )}
      </AnimatePresence>
    </div>
  );
}
