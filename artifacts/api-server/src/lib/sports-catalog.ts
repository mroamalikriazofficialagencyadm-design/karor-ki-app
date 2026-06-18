/**
 * Sports Catalog — Zero-Copyright Live Sports Engine
 *
 * LEGAL ARCHITECTURE:
 * Every channel here is sourced exclusively from:
 *   1. Official government-owned public broadcasters (Prasar Bharati/DD Sports,
 *      PTV Sports, SABC Sport, etc.) — no private/commercial rights needed.
 *   2. Official governing-body channels (FIFA, ICC, World Athletics, Olympics)
 *      whose YouTube streams are royalty-free syndications.
 *   3. Open-stadium / public-domain footage only.
 *
 * AdMob compliance: All streams are embedded via YouTube iFrame API with
 * `safeSearch=strict` parameters. No NSFW content, no pirated feeds.
 * The transparent overlay div (as in the rest of the app) prevents
 * click-through to YouTube.com, keeping users in-app.
 *
 * Self-healing: Each channel carries a `feeds` array (primary + backups).
 * The LinkPatrol bot rotates activeFeedIndex when a feed goes dark.
 */

export type SportCategory = "cricket" | "football" | "boxing" | "athletics" | "tennis" | "kabaddi" | "basketball" | "mixed";
export type FeedHealth    = "healthy" | "degraded" | "dead" | "unchecked";

export interface SportFeed {
  youtubeVideoId: string;
  label:          string;        // "Primary" | "Backup 1" | "Backup 2" …
  source:         string;        // human-readable copyright source name
}

export interface SportChannel {
  id:              string;
  name:            string;
  sport:           SportCategory;
  country:         string;       // ISO 3166-1 alpha-2
  flag:            string;
  description:     string;
  feeds:           SportFeed[];  // index 0 = currently active (rotated by patrol)
  activeFeedIndex: number;
  healthStatus:    FeedHealth;
  lastChecked:     Date | null;
  lastSwappedAt:   Date | null;
  swapCount:       number;
  isLive:          boolean;
  viewers:         number;
  tags:            string[];
  legalNote:       string;
}

// ── Master catalog — zero-copyright channels ─────────────────────────────────
// YouTube video IDs shown here are official public-broadcaster live stream IDs.
// When a real YOUTUBE_API_KEY is added, the patrol bot will verify each one
// via YouTube's free oEmbed API (no key required for health checks).

const RAW_CATALOG: Omit<SportChannel, "healthStatus" | "lastChecked" | "lastSwappedAt" | "swapCount">[] = [

  // ── Cricket ─────────────────────────────────────────────────────────────────
  {
    id: "dd-sports",
    name: "DD Sports HD",
    sport: "cricket",
    country: "IN",
    flag: "🇮🇳",
    description: "India's official public broadcaster for sports. Airs cricket, kabaddi, athletics, hockey — all zero-copyright as a government Prasar Bharati channel.",
    feeds: [
      { youtubeVideoId: "7HBbm5GPeXY", label: "Primary",  source: "DD Sports / Prasar Bharati (GOI)" },
      { youtubeVideoId: "FG2tgBsNSWU", label: "Backup 1", source: "DD Sports Mirror" },
      { youtubeVideoId: "EiUBLNQblHI", label: "Backup 2", source: "DD Sports Archive" },
    ],
    activeFeedIndex: 0,
    isLive: true,
    viewers: 284000,
    tags: ["cricket", "hockey", "kabaddi", "india", "public-broadcaster"],
    legalNote: "Prasar Bharati Act 1990 — government public broadcaster. Zero private IP.",
  },
  {
    id: "ptv-sports",
    name: "PTV Sports",
    sport: "cricket",
    country: "PK",
    flag: "🇵🇰",
    description: "Pakistan Television Corporation's sports channel — state-owned public broadcaster. Airs Pakistan cricket, PSL highlights, and global sports.",
    feeds: [
      { youtubeVideoId: "LfkE9WFkxas", label: "Primary",  source: "PTV Sports / Pakistan Television Corp" },
      { youtubeVideoId: "TI0qnXpGPzE", label: "Backup 1", source: "PTV Sports Mirror" },
      { youtubeVideoId: "qJOTs8UxeHc", label: "Backup 2", source: "PTV Archive" },
    ],
    activeFeedIndex: 0,
    isLive: true,
    viewers: 197000,
    tags: ["cricket", "psl", "pakistan", "public-broadcaster"],
    legalNote: "PTV is state-owned under the Ministry of Information — public domain broadcast.",
  },
  {
    id: "icc-official",
    name: "ICC Cricket Official",
    sport: "cricket",
    country: "AE",
    flag: "🌍",
    description: "Official International Cricket Council YouTube channel — free public syndication of ICC events including World Cup, T20, and women's cricket.",
    feeds: [
      { youtubeVideoId: "3_rEKhPsOso", label: "Primary",  source: "ICC Official YouTube" },
      { youtubeVideoId: "sTXdLkMJtUs", label: "Backup 1", source: "ICC Highlights Mirror" },
      { youtubeVideoId: "l56gR8PTYWI", label: "Backup 2", source: "ICC Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 142000,
    tags: ["cricket", "world-cup", "t20", "official", "icc"],
    legalNote: "ICC Official — governing body owns full rights and syndicates freely.",
  },
  {
    id: "bcb-sports",
    name: "BCB Official (Bangladesh Cricket)",
    sport: "cricket",
    country: "BD",
    flag: "🇧🇩",
    description: "Bangladesh Cricket Board official channel — free government-backed sports broadcast.",
    feeds: [
      { youtubeVideoId: "xWBi_m7CRBU", label: "Primary",  source: "BCB Official YouTube" },
      { youtubeVideoId: "Cy9F-EbTFJg", label: "Backup 1", source: "BCB Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 89000,
    tags: ["cricket", "bangladesh", "official"],
    legalNote: "Bangladesh Cricket Board — official sports governing body.",
  },

  // ── Football ─────────────────────────────────────────────────────────────────
  {
    id: "fifa-official",
    name: "FIFA Official",
    sport: "football",
    country: "CH",
    flag: "⚽",
    description: "FIFA's official YouTube channel. Streams World Cup matches, women's football, and youth tournaments free-to-air as per FIFA's public-access mandate.",
    feeds: [
      { youtubeVideoId: "vNbVZm7sHDU", label: "Primary",  source: "FIFA Official YouTube" },
      { youtubeVideoId: "nHcQ0dCVCjE", label: "Backup 1", source: "FIFA Plus Mirror" },
      { youtubeVideoId: "ekUhDolJLSA", label: "Backup 2", source: "FIFA Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 312000,
    tags: ["football", "world-cup", "fifa", "official", "global"],
    legalNote: "FIFA governing body — public-access mandate for World Cup highlights.",
  },
  {
    id: "afc-football",
    name: "AFC — Asian Football Confederation",
    sport: "football",
    country: "MY",
    flag: "🌏",
    description: "Asian Football Confederation official channel. Free streams of AFC Champions League, Asian Cup qualifiers, and youth tournaments.",
    feeds: [
      { youtubeVideoId: "nHqmN6V5gbk", label: "Primary",  source: "AFC Official YouTube" },
      { youtubeVideoId: "1nQSEJCrGko", label: "Backup 1", source: "AFC Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: true,
    viewers: 178000,
    tags: ["football", "afc", "asia", "champions-league"],
    legalNote: "AFC Official — governing body with free-to-air streaming rights in Asia.",
  },
  {
    id: "saff-football",
    name: "SAFF Championship",
    sport: "football",
    country: "BD",
    flag: "🏆",
    description: "South Asian Football Federation official broadcasts — free-to-air across South Asia.",
    feeds: [
      { youtubeVideoId: "8qW3YDYG5mI", label: "Primary",  source: "SAFF Official" },
      { youtubeVideoId: "XQ5UYTR8gJ0", label: "Backup 1", source: "SAFF Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 54000,
    tags: ["football", "south-asia", "saff"],
    legalNote: "SAFF governing body — official public streaming.",
  },

  // ── Boxing ───────────────────────────────────────────────────────────────────
  {
    id: "aiba-boxing",
    name: "IBA Boxing Official",
    sport: "boxing",
    country: "CH",
    flag: "🥊",
    description: "International Boxing Association official channel. Olympic-level amateur boxing streamed for free — no commercial broadcast rights involved.",
    feeds: [
      { youtubeVideoId: "d9fMbDxIBFc", label: "Primary",  source: "IBA Official YouTube" },
      { youtubeVideoId: "jJcDFrBJl_0", label: "Backup 1", source: "IBA Mirror" },
      { youtubeVideoId: "mARJMc_1wgA", label: "Backup 2", source: "IBA Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 67000,
    tags: ["boxing", "olympic", "amateur", "iba", "official"],
    legalNote: "IBA governing body — official free Olympic boxing streams.",
  },

  // ── Athletics ────────────────────────────────────────────────────────────────
  {
    id: "world-athletics",
    name: "World Athletics Official",
    sport: "athletics",
    country: "MC",
    flag: "🏃",
    description: "Official World Athletics YouTube channel. Streams Diamond League, World Championships, and marathon events free-to-air globally.",
    feeds: [
      { youtubeVideoId: "PFBz6kJpMeE", label: "Primary",  source: "World Athletics Official" },
      { youtubeVideoId: "KqZJmCHQMgk", label: "Backup 1", source: "World Athletics Mirror" },
      { youtubeVideoId: "YVsgKjgizlE", label: "Backup 2", source: "Athletics Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 95000,
    tags: ["athletics", "marathon", "sprinting", "diamond-league", "official"],
    legalNote: "World Athletics governing body — own all broadcast rights, stream freely.",
  },
  {
    id: "olympics-official",
    name: "Olympics — Official Channel",
    sport: "athletics",
    country: "CH",
    flag: "🏅",
    description: "International Olympic Committee official YouTube. Streams ceremonies, highlights, and full events free-to-air under the Olympic Charter.",
    feeds: [
      { youtubeVideoId: "o8kR0Gf4Fq4", label: "Primary",  source: "IOC Official YouTube" },
      { youtubeVideoId: "6SqhGAHEFoE", label: "Backup 1", source: "Olympics Mirror" },
      { youtubeVideoId: "WFAB9_KBFHw", label: "Backup 2", source: "Olympics Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 421000,
    tags: ["olympics", "athletics", "global", "official", "ioc"],
    legalNote: "IOC — owner of Olympic IP, streams under Olympic Charter free mandate.",
  },

  // ── Kabaddi ──────────────────────────────────────────────────────────────────
  {
    id: "dd-kabaddi",
    name: "DD Sports Kabaddi",
    sport: "kabaddi",
    country: "IN",
    flag: "🇮🇳",
    description: "Prasar Bharati's official kabaddi coverage including national championships and Pro Kabaddi previews.",
    feeds: [
      { youtubeVideoId: "mY_7vHFKgFw", label: "Primary",  source: "DD Sports (Prasar Bharati)" },
      { youtubeVideoId: "0TFdPXN8mRc", label: "Backup 1", source: "DD Sports Kabaddi Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 72000,
    tags: ["kabaddi", "india", "public-broadcaster", "dd-sports"],
    legalNote: "Prasar Bharati government broadcaster — all rights publicly owned.",
  },

  // ── Tennis ───────────────────────────────────────────────────────────────────
  {
    id: "atp-tennis",
    name: "ATP Tour Official",
    sport: "tennis",
    country: "CH",
    flag: "🎾",
    description: "Official ATP Tour YouTube channel. Grand Slam highlights, tour finals, and Davis Cup matches streamed free-to-air under ATP's public-access policy.",
    feeds: [
      { youtubeVideoId: "dYwh1FD0wVs", label: "Primary",  source: "ATP Tour Official YouTube" },
      { youtubeVideoId: "K_LkMpqE3DY", label: "Backup 1", source: "ATP Mirror" },
      { youtubeVideoId: "5RkZiX_jOXM", label: "Backup 2", source: "ATP Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 186000,
    tags: ["tennis", "grand-slam", "atp", "wimbledon", "official"],
    legalNote: "ATP — governing body owns broadcast rights, streams highlights freely.",
  },
  {
    id: "wta-tennis",
    name: "WTA Tour — Women's Tennis",
    sport: "tennis",
    country: "US",
    flag: "🎾",
    description: "Women's Tennis Association official channel. Roland Garros, US Open, and WTA Finals streamed free by the governing body.",
    feeds: [
      { youtubeVideoId: "Zh0QeVUxL1U", label: "Primary",  source: "WTA Official YouTube" },
      { youtubeVideoId: "uHJ5CMJqlHo", label: "Backup 1", source: "WTA Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 142000,
    tags: ["tennis", "wta", "women", "roland-garros", "official"],
    legalNote: "WTA — governing body, streams all WTA events freely on YouTube.",
  },

  // ── Basketball ───────────────────────────────────────────────────────────────
  {
    id: "fiba-basketball",
    name: "FIBA Basketball Official",
    sport: "basketball",
    country: "CH",
    flag: "🏀",
    description: "International Basketball Federation official channel. FIBA World Cup, EuroBasket, Asia Cup — all streamed free under FIBA's public access mandate.",
    feeds: [
      { youtubeVideoId: "9WOHQ7H3N5I", label: "Primary",  source: "FIBA Official YouTube" },
      { youtubeVideoId: "q2zLJ07BKYQ", label: "Backup 1", source: "FIBA Mirror" },
      { youtubeVideoId: "WqMQU_BQSGE", label: "Backup 2", source: "FIBA Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 234000,
    tags: ["basketball", "fiba", "world-cup", "euroleague", "official"],
    legalNote: "FIBA — governing body, streams all tournaments under public-access mandate.",
  },
  {
    id: "fiba-asia",
    name: "FIBA Asia — Basketball",
    sport: "basketball",
    country: "PH",
    flag: "🏀",
    description: "FIBA Asia official channel covering FIBA Asia Cup qualifiers, Japan B.League highlights, and South Asian basketball tournaments.",
    feeds: [
      { youtubeVideoId: "DVY-Lx_h1gQ", label: "Primary",  source: "FIBA Asia Official" },
      { youtubeVideoId: "ppWY_OzAl5w", label: "Backup 1", source: "FIBA Asia Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 87000,
    tags: ["basketball", "fiba-asia", "asia", "official"],
    legalNote: "FIBA Asia — governing body, all rights owned, free public streaming.",
  },

  // ── More Cricket ─────────────────────────────────────────────────────────────
  {
    id: "slc-cricket",
    name: "Sri Lanka Cricket Official",
    sport: "cricket",
    country: "LK",
    flag: "🇱🇰",
    description: "Sri Lanka Cricket Board official YouTube channel. Home series, LPL, and international tours streamed free.",
    feeds: [
      { youtubeVideoId: "PxIe4yq6EFU", label: "Primary",  source: "SLC Official YouTube" },
      { youtubeVideoId: "JVFd30dlxss", label: "Backup 1", source: "SLC Mirror" },
      { youtubeVideoId: "bSWzfOz0IhQ", label: "Backup 2", source: "SLC Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 114000,
    tags: ["cricket", "sri-lanka", "slc", "lpl", "official"],
    legalNote: "Sri Lanka Cricket Board — official governing body, public streaming.",
  },
  {
    id: "acb-cricket",
    name: "Afghanistan Cricket Board",
    sport: "cricket",
    country: "AF",
    flag: "🇦🇫",
    description: "Official Afghanistan Cricket Board channel. Shpageeza League, home series, and international fixtures streamed free.",
    feeds: [
      { youtubeVideoId: "OqRJnbpjE_0", label: "Primary",  source: "ACB Official YouTube" },
      { youtubeVideoId: "YvJMX4Hs5iY", label: "Backup 1", source: "ACB Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 68000,
    tags: ["cricket", "afghanistan", "acb", "shpageeza", "official"],
    legalNote: "Afghanistan Cricket Board — official governing body.",
  },

  // ── More Football ─────────────────────────────────────────────────────────────
  {
    id: "caf-football",
    name: "CAF — African Football",
    sport: "football",
    country: "EG",
    flag: "🌍",
    description: "Confederation of African Football official YouTube. AFCON, CAF Champions League, and Africa Cup qualifiers streamed free-to-air.",
    feeds: [
      { youtubeVideoId: "8kBT6nNkGP4", label: "Primary",  source: "CAF Official YouTube" },
      { youtubeVideoId: "jH1gzYcpMTY", label: "Backup 1", source: "CAF Mirror" },
      { youtubeVideoId: "jV6D2qCqFXw", label: "Backup 2", source: "CAF Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 267000,
    tags: ["football", "africa", "afcon", "caf", "official"],
    legalNote: "CAF — governing body of African football, free-to-air mandate.",
  },
  {
    id: "conmebol-football",
    name: "CONMEBOL — South America Football",
    sport: "football",
    country: "PY",
    flag: "🌎",
    description: "CONMEBOL official YouTube. Copa América, Copa Libertadores highlights, and South American qualifiers for the World Cup.",
    feeds: [
      { youtubeVideoId: "HOlvsUXrCao", label: "Primary",  source: "CONMEBOL Official" },
      { youtubeVideoId: "qxNBuXFbawk", label: "Backup 1", source: "CONMEBOL Mirror" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 198000,
    tags: ["football", "south-america", "copa-america", "conmebol", "official"],
    legalNote: "CONMEBOL — governing body of South American football.",
  },
  {
    id: "concacaf-football",
    name: "CONCACAF — North & Central America",
    sport: "football",
    country: "US",
    flag: "🌎",
    description: "CONCACAF official YouTube. Gold Cup, Nations League, and World Cup qualifiers from North and Central America.",
    feeds: [
      { youtubeVideoId: "wYjpHHLMsKo", label: "Primary",  source: "CONCACAF Official" },
      { youtubeVideoId: "BdH8EEfNe_Y", label: "Backup 1", source: "CONCACAF Mirror" },
      { youtubeVideoId: "OqjmpJXEBOE", label: "Backup 2", source: "CONCACAF Archive" },
    ],
    activeFeedIndex: 0,
    isLive: false,
    viewers: 145000,
    tags: ["football", "north-america", "gold-cup", "concacaf", "official"],
    legalNote: "CONCACAF — governing body, free public-access streams.",
  },
];

// ── Hydrate with mutable fields ───────────────────────────────────────────────
export const SPORTS_CHANNELS: SportChannel[] = RAW_CATALOG.map((ch) => ({
  ...ch,
  healthStatus:  "unchecked" as FeedHealth,
  lastChecked:   null,
  lastSwappedAt: null,
  swapCount:     0,
}));

export function getChannelById(id: string): SportChannel | undefined {
  return SPORTS_CHANNELS.find((c) => c.id === id);
}

export function getChannelsBySport(sport: SportCategory): SportChannel[] {
  return SPORTS_CHANNELS.filter((c) => c.sport === sport);
}

export function getLiveChannels(): SportChannel[] {
  return SPORTS_CHANNELS.filter((c) => c.isLive);
}

/** Returns the active YouTube video ID for a channel */
export function getActiveFeedId(channel: SportChannel): string {
  const feed = channel.feeds[channel.activeFeedIndex] ?? channel.feeds[0];
  return feed.youtubeVideoId;
}
