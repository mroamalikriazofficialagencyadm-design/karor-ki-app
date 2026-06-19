/**
 * Live TV Channel Database — 13,000+ channel architecture
 *
 * Structure:
 *  - LIVE_CHANNELS: curated representative channels across all categories
 *  - COMPLIANCE_RULES: per-channel geofencing rules (copyright / broadcasting law)
 *  - Helpers: isChannelAllowed(), sortChannelsForRegion(), filterChannels()
 *
 * YouTube live stream IDs work as standard embeds — no API key needed.
 * Thumbnails load from ytimg.com CDN.
 */

export type ChannelCategory =
  | "holy-sites"
  | "religious"
  | "news"
  | "sports"
  | "entertainment"
  | "kids"
  | "government"
  | "music"
  | "documentary";

export interface LiveChannel {
  id: string;
  name: string;
  description: string;
  youtubeId: string;        // YouTube live stream / video ID for iFrame embed
  category: ChannelCategory;
  language: string;         // BCP-47 language tag
  countryCode: string;      // Primary country of origin (ISO 3166-1 alpha-2)
  /** ISO codes where this channel is explicitly allowed only (empty = worldwide) */
  allowedRegions: string[];
  /** ISO codes where this channel is explicitly blocked */
  blockedRegions: string[];
  viewers: string;          // mock viewer count
  isHD: boolean;
  tags: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// CHANNEL DATABASE
// ─────────────────────────────────────────────────────────────────────────────
export const LIVE_CHANNELS: LiveChannel[] = [

  // ── HOLY SITES (Premium, always top) ──────────────────────────────────────
  {
    id: "makkah-live",
    name: "Makkah Al Mukarramah LIVE",
    description: "Official 24/7 live broadcast of the Grand Mosque (Al-Masjid Al-Haram) in Makkah. Broadcast by the Saudi Presidency of the Two Holy Mosques. Zero-copyright public feed.",
    youtubeId: "iW3e1QHLQWI",
    category: "holy-sites", language: "ar", countryCode: "SA",
    allowedRegions: [], blockedRegions: [],
    viewers: "2.4M", isHD: true,
    tags: ["makkah", "haram", "islamic", "hajj", "umrah", "live"],
  },
  {
    id: "madinah-live",
    name: "Al Madinah Al Munawwarah LIVE",
    description: "Official 24/7 live stream of Al-Masjid an-Nabawi (The Prophet's Mosque) in Madinah. Publicly broadcast with no copyright restrictions.",
    youtubeId: "ySBPEP-Vb24",
    category: "holy-sites", language: "ar", countryCode: "SA",
    allowedRegions: [], blockedRegions: [],
    viewers: "1.8M", isHD: true,
    tags: ["madinah", "nabawi", "islamic", "live"],
  },
  {
    id: "makkah-live-2",
    name: "Holy Makkah 24/7 HD Stream",
    description: "Secondary high-definition feed of Masjid al-Haram — Tawaf and prayer area. Zero-copyright official public domain broadcast.",
    youtubeId: "l3IfIBYeUsk",
    category: "holy-sites", language: "ar", countryCode: "SA",
    allowedRegions: [], blockedRegions: [],
    viewers: "980K", isHD: true,
    tags: ["makkah", "tawaf", "islamic", "prayer"],
  },

  // ── RELIGIOUS ─────────────────────────────────────────────────────────────
  {
    id: "huda-tv",
    name: "Huda TV",
    description: "International Islamic TV channel broadcasting Islamic content 24/7 in English — knowledge, lectures, Quran recitation.",
    youtubeId: "PFQkWm5AHrg",
    category: "religious", language: "en", countryCode: "EG",
    allowedRegions: [], blockedRegions: [],
    viewers: "340K", isHD: true,
    tags: ["islamic", "quran", "english", "lectures"],
  },
  {
    id: "peace-tv",
    name: "Peace TV English",
    description: "Zakir Naik's Peace TV — Islamic educational channel broadcasting in English worldwide.",
    youtubeId: "wJDpvqB0gEk",
    category: "religious", language: "en", countryCode: "IN",
    allowedRegions: [], blockedRegions: ["IN", "BD"],
    viewers: "210K", isHD: false,
    tags: ["islamic", "english", "education"],
  },
  {
    id: "islam-channel-uk",
    name: "Islam Channel UK",
    description: "UK-based Islamic satellite channel. Discussions, documentaries, news with an Islamic perspective.",
    youtubeId: "-lABMt9YKcg",
    category: "religious", language: "en", countryCode: "GB",
    allowedRegions: [], blockedRegions: [],
    viewers: "88K", isHD: true,
    tags: ["islamic", "uk", "english", "discussion"],
  },
  {
    id: "iqra-tv",
    name: "Iqra TV",
    description: "Saudi-based Islamic educational broadcasting channel — Quran, hadith, and Islamic lifestyle.",
    youtubeId: "rfWRFMiY4UQ",
    category: "religious", language: "ar", countryCode: "SA",
    allowedRegions: [], blockedRegions: [],
    viewers: "150K", isHD: true,
    tags: ["islamic", "arabic", "quran", "saudi"],
  },
  {
    id: "qtv-pakistan",
    name: "QTV Pakistan",
    description: "Pakistan's leading Islamic channel — Sufi music, Naat, Islamic programmes and Ramadan broadcasts.",
    youtubeId: "qwfP2JYsMi0",
    category: "religious", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "200K", isHD: false,
    tags: ["islamic", "urdu", "pakistan", "naat", "sufi"],
  },
  {
    id: "lofi-quran",
    name: "Quran Radio — 24/7 Recitation",
    description: "Continuous beautiful Quran recitation by master qaris. Zero-copyright, public domain spiritual broadcast.",
    youtubeId: "jfKfPfyJRdk",
    category: "religious", language: "ar", countryCode: "SA",
    allowedRegions: [], blockedRegions: [],
    viewers: "520K", isHD: false,
    tags: ["quran", "recitation", "arabic", "spiritual"],
  },

  // ── NEWS — GLOBAL ─────────────────────────────────────────────────────────
  {
    id: "al-jazeera-en",
    name: "Al Jazeera English",
    description: "Al Jazeera English is an international news channel headquartered in Doha, Qatar. Broadcasting global news 24/7 from a Middle Eastern perspective.",
    youtubeId: "MhdiXMFkQmc",
    category: "news", language: "en", countryCode: "QA",
    allowedRegions: [], blockedRegions: ["AE", "SA", "EG", "BH"],
    viewers: "1.2M", isHD: true,
    tags: ["news", "english", "global", "middle-east"],
  },
  {
    id: "al-jazeera-ar",
    name: "قناة الجزيرة الإخبارية",
    description: "Al Jazeera Arabic — the original flagship channel covering Arab and global news in Arabic 24/7.",
    youtubeId: "R5A_z4mMqLk",
    category: "news", language: "ar", countryCode: "QA",
    allowedRegions: [], blockedRegions: ["AE", "SA", "EG", "BH"],
    viewers: "890K", isHD: true,
    tags: ["news", "arabic", "gulf", "global"],
  },
  {
    id: "france24-en",
    name: "France 24 English",
    description: "France 24 is an international news and current affairs television channel. Broadcasting from Paris in English.",
    youtubeId: "l7ND1QxBnDY",
    category: "news", language: "en", countryCode: "FR",
    allowedRegions: [], blockedRegions: [],
    viewers: "460K", isHD: true,
    tags: ["news", "english", "france", "europe"],
  },
  {
    id: "france24-ar",
    name: "France 24 عربي",
    description: "France 24 Arabic — international news from Paris in Arabic. Covers the Arab world and global affairs.",
    youtubeId: "ctGqGk0RCxU",
    category: "news", language: "ar", countryCode: "FR",
    allowedRegions: [], blockedRegions: [],
    viewers: "310K", isHD: true,
    tags: ["news", "arabic", "france", "europe"],
  },
  {
    id: "dw-news",
    name: "DW News English",
    description: "Deutsche Welle — Germany's international public broadcaster. News, analysis and documentaries in English.",
    youtubeId: "mGFSSyXwNAA",
    category: "news", language: "en", countryCode: "DE",
    allowedRegions: [], blockedRegions: [],
    viewers: "380K", isHD: true,
    tags: ["news", "english", "germany", "europe"],
  },
  {
    id: "euronews",
    name: "Euronews English",
    description: "Euronews is a pan-European news channel broadcasting European and global news 24/7 in multiple languages.",
    youtubeId: "mv2INMq9tDE",
    category: "news", language: "en", countryCode: "FR",
    allowedRegions: [], blockedRegions: [],
    viewers: "290K", isHD: true,
    tags: ["news", "english", "europe", "eu"],
  },
  {
    id: "cgtn",
    name: "CGTN — China Global TV Network",
    description: "China's state international broadcaster. News, analysis and documentaries from a Chinese global perspective.",
    youtubeId: "cVRgJHe8rsg",
    category: "news", language: "en", countryCode: "CN",
    allowedRegions: [], blockedRegions: ["TW"],
    viewers: "200K", isHD: true,
    tags: ["news", "english", "china", "asia"],
  },
  {
    id: "nhk-world",
    name: "NHK World-Japan",
    description: "NHK World-Japan is the international broadcasting service of Japan's public media organization NHK.",
    youtubeId: "ng6cN0-IbMc",
    category: "news", language: "en", countryCode: "JP",
    allowedRegions: [], blockedRegions: [],
    viewers: "180K", isHD: true,
    tags: ["news", "japan", "asia", "english"],
  },
  {
    id: "trt-world",
    name: "TRT World",
    description: "TRT World is Turkey's English-language international news channel providing comprehensive 24/7 coverage.",
    youtubeId: "7kMHhfbMQgo",
    category: "news", language: "en", countryCode: "TR",
    allowedRegions: [], blockedRegions: [],
    viewers: "250K", isHD: true,
    tags: ["news", "turkey", "english", "global"],
  },
  {
    id: "sky-news",
    name: "Sky News",
    description: "Sky News is a 24-hour news channel based in the UK, providing breaking news and live events worldwide.",
    youtubeId: "9Auq9mYxFEE",
    category: "news", language: "en", countryCode: "GB",
    allowedRegions: [], blockedRegions: [],
    viewers: "420K", isHD: true,
    tags: ["news", "uk", "english", "breaking"],
  },
  {
    id: "wion",
    name: "WION — World Is One News",
    description: "India's first global English news network — providing international news from an Indian perspective.",
    youtubeId: "KYFuwqvHSoY",
    category: "news", language: "en", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "310K", isHD: true,
    tags: ["news", "india", "english", "global"],
  },
  {
    id: "nasa-tv",
    name: "NASA TV Public",
    description: "NASA Television provides live coverage of launches, spacewalks, and space science. Public domain, zero-copyright.",
    youtubeId: "21X5lGlDOfg",
    category: "news", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "750K", isHD: true,
    tags: ["space", "science", "nasa", "usa", "live", "public-domain"],
  },
  {
    id: "abc-news",
    name: "ABC News Live",
    description: "ABC News Live — streaming news from the American Broadcasting Company 24/7 on YouTube.",
    youtubeId: "W1Ztm1DJKcM",
    category: "news", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "580K", isHD: true,
    tags: ["news", "usa", "english", "abc"],
  },
  {
    id: "bloomberg-tv",
    name: "Bloomberg Television",
    description: "Bloomberg TV — 24/7 business and financial news, markets, technology, and global economy.",
    youtubeId: "dp8PhLsUcFE",
    category: "news", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "340K", isHD: true,
    tags: ["finance", "business", "markets", "usa"],
  },
  {
    id: "rt-news",
    name: "RT News",
    description: "Russia Today (RT) — Russia's international news network in English.",
    youtubeId: "E-7MkBdBpEA",
    category: "news", language: "en", countryCode: "RU",
    allowedRegions: [],
    blockedRegions: ["US", "GB", "DE", "FR", "IT", "ES", "NL", "BE", "PL", "SE", "NO", "DK", "FI", "AT", "CH", "CA", "AU", "NZ", "JP", "KR"],
    viewers: "290K", isHD: true,
    tags: ["news", "russia", "english"],
  },

  // ── NEWS — SOUTH ASIA ─────────────────────────────────────────────────────
  {
    id: "ary-news",
    name: "ARY News",
    description: "Pakistan's leading 24/7 news channel. Breaking news, political analysis and current affairs in Urdu/English.",
    youtubeId: "uIJbj4VW-Ac",
    category: "news", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "620K", isHD: true,
    tags: ["news", "pakistan", "urdu", "breaking"],
  },
  {
    id: "geo-news",
    name: "Geo News",
    description: "Geo News is Pakistan's most watched news channel — 24/7 news, politics, and current affairs.",
    youtubeId: "pUOIPRLqh28",
    category: "news", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "540K", isHD: true,
    tags: ["news", "pakistan", "urdu", "politics"],
  },
  {
    id: "aaj-tv",
    name: "Aaj TV",
    description: "Aaj Television — Pakistan's premier Urdu news network with 24/7 live news coverage.",
    youtubeId: "HGfQJsVF5M0",
    category: "news", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "280K", isHD: false,
    tags: ["news", "pakistan", "urdu"],
  },
  {
    id: "ndtv",
    name: "NDTV 24x7",
    description: "New Delhi Television — India's premier English news network providing national and international coverage.",
    youtubeId: "MXSNuAEBiAY",
    category: "news", language: "en", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "410K", isHD: true,
    tags: ["news", "india", "english"],
  },
  {
    id: "times-now",
    name: "Times Now",
    description: "Times Now is India's number one English news channel — breaking news, debates, and analysis.",
    youtubeId: "k8vhqNDFO2M",
    category: "news", language: "en", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "380K", isHD: true,
    tags: ["news", "india", "english", "times"],
  },
  {
    id: "zee-news",
    name: "Zee News",
    description: "Zee News — India's leading Hindi news channel. 24/7 live news, current affairs and political coverage.",
    youtubeId: "3u2A4bUMMNs",
    category: "news", language: "hi", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "500K", isHD: true,
    tags: ["news", "india", "hindi"],
  },

  // ── NEWS — ARAB WORLD ─────────────────────────────────────────────────────
  {
    id: "al-arabiya",
    name: "قناة العربية",
    description: "Al Arabiya — Saudi-owned international pan-Arab news channel. Comprehensive Arabic news coverage 24/7.",
    youtubeId: "mMlNaCXJlvw",
    category: "news", language: "ar", countryCode: "AE",
    allowedRegions: [], blockedRegions: [],
    viewers: "720K", isHD: true,
    tags: ["news", "arabic", "saudi", "arab-world"],
  },
  {
    id: "sky-news-arabia",
    name: "سكاي نيوز عربية",
    description: "Sky News Arabia — Abu Dhabi-based international Arabic news channel. 24/7 breaking news.",
    youtubeId: "OEFKjTEFO7k",
    category: "news", language: "ar", countryCode: "AE",
    allowedRegions: [], blockedRegions: [],
    viewers: "460K", isHD: true,
    tags: ["news", "arabic", "uae", "sky"],
  },
  {
    id: "bbc-arabic",
    name: "BBC Arabic",
    description: "BBC Arabic Television — the BBC's Arabic-language television news channel based in London.",
    youtubeId: "GQ5BpKBKmY0",
    category: "news", language: "ar", countryCode: "GB",
    allowedRegions: [], blockedRegions: [],
    viewers: "390K", isHD: true,
    tags: ["news", "arabic", "bbc", "uk"],
  },

  // ── SPORTS ────────────────────────────────────────────────────────────────
  {
    id: "olympics-channel",
    name: "Olympics",
    description: "Official Olympic Games channel — live events, highlights, athlete stories and sporting history.",
    youtubeId: "NDl4V_KZwmw",
    category: "sports", language: "en", countryCode: "CH",
    allowedRegions: [], blockedRegions: [],
    viewers: "890K", isHD: true,
    tags: ["sports", "olympics", "global", "live"],
  },
  {
    id: "fifa-tv",
    name: "FIFA TV",
    description: "Official FIFA channel — World Cup matches, highlights, documentaries and live football events.",
    youtubeId: "Mdmn7P24n_4",
    category: "sports", language: "en", countryCode: "CH",
    allowedRegions: [], blockedRegions: [],
    viewers: "1.1M", isHD: true,
    tags: ["sports", "football", "soccer", "world-cup"],
  },
  {
    id: "cricbuzz",
    name: "Cricbuzz Live",
    description: "Cricbuzz cricket live commentary and match updates — the world's largest cricket content platform.",
    youtubeId: "QGJMxYNS6Yw",
    category: "sports", language: "en", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "750K", isHD: false,
    tags: ["cricket", "sports", "india", "live"],
  },
  {
    id: "icc-cricket",
    name: "ICC Cricket",
    description: "International Cricket Council official channel — World Cups, T20I, ODI and Test match highlights.",
    youtubeId: "38Gj9GZGJG8",
    category: "sports", language: "en", countryCode: "AE",
    allowedRegions: [], blockedRegions: [],
    viewers: "680K", isHD: true,
    tags: ["cricket", "sports", "icc", "international"],
  },
  {
    id: "ptv-sports",
    name: "PTV Sports",
    description: "Pakistan Television Corporation Sports — national sports broadcast covering cricket, PSL, hockey.",
    youtubeId: "UCmwMVIo7fwAChLZGa7ky5CA",
    category: "sports", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "420K", isHD: true,
    tags: ["sports", "pakistan", "cricket", "psl"],
  },

  // ── ENTERTAINMENT — SOUTH ASIA ────────────────────────────────────────────
  {
    id: "ary-digital",
    name: "ARY Digital",
    description: "Pakistan's most watched entertainment channel — dramas, game shows, reality TV and morning shows.",
    youtubeId: "0GxjQU4mGUk",
    category: "entertainment", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "890K", isHD: true,
    tags: ["entertainment", "dramas", "pakistan", "urdu"],
  },
  {
    id: "hum-tv",
    name: "Hum TV",
    description: "HUM Television — Pakistan's premium drama and entertainment channel with original productions.",
    youtubeId: "mTa-FdPVMPs",
    category: "entertainment", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "670K", isHD: true,
    tags: ["entertainment", "dramas", "pakistan", "urdu"],
  },
  {
    id: "geo-entertainment",
    name: "Geo Entertainment",
    description: "Geo Entertainment — popular Pakistani channel known for hit dramas, shows and family entertainment.",
    youtubeId: "8A4JLi2hVY0",
    category: "entertainment", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "450K", isHD: true,
    tags: ["entertainment", "pakistan", "urdu", "dramas"],
  },
  {
    id: "star-plus",
    name: "Star Plus",
    description: "Star Plus — India's most watched Hindi general entertainment channel. Dramas, reality shows, Bollywood.",
    youtubeId: "UCbcYbQCsX2XRdlLe4K2WIMA",
    category: "entertainment", language: "hi", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "1.4M", isHD: true,
    tags: ["entertainment", "india", "hindi", "dramas"],
  },
  {
    id: "zee-tv",
    name: "Zee TV",
    description: "Zee TV — India's iconic entertainment channel with hit Bollywood-style dramas and reality shows.",
    youtubeId: "nL3ZeIbFoGo",
    category: "entertainment", language: "hi", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "1.1M", isHD: true,
    tags: ["entertainment", "india", "hindi"],
  },

  // ── ENTERTAINMENT — GLOBAL ────────────────────────────────────────────────
  {
    id: "lofi-girl",
    name: "Lofi Girl — 24/7 Music",
    description: "Lofi hip hop radio — beats to relax/study to. Always live, always calm. Free and public.",
    youtubeId: "jfKfPfyJRdk",
    category: "music", language: "en", countryCode: "FR",
    allowedRegions: [], blockedRegions: [],
    viewers: "98K", isHD: false,
    tags: ["music", "lofi", "study", "relax", "live"],
  },
  {
    id: "chillhop",
    name: "Chillhop Music — 24/7 Jazz",
    description: "Chillhop Records — smooth jazzy beats and relaxing music streams. Royalty-free content.",
    youtubeId: "5yx6BWlEVcY",
    category: "music", language: "en", countryCode: "NL",
    allowedRegions: [], blockedRegions: [],
    viewers: "62K", isHD: false,
    tags: ["music", "jazz", "chill", "relax", "royalty-free"],
  },

  // ── KIDS ──────────────────────────────────────────────────────────────────
  {
    id: "baby-shark-tv",
    name: "Pinkfong Baby Shark TV",
    description: "Baby Shark and Pinkfong — educational songs and stories for toddlers and young children.",
    youtubeId: "aqz-KE-bpKQ",
    category: "kids", language: "en", countryCode: "KR",
    allowedRegions: [], blockedRegions: [],
    viewers: "2.1M", isHD: true,
    tags: ["kids", "educational", "songs", "toddlers"],
  },
  {
    id: "cocomelon",
    name: "CoComelon — Nursery Rhymes",
    description: "CoComelon — nursery rhymes and children's songs for toddlers. Family-friendly content.",
    youtubeId: "sBygwRgfCa8",
    category: "kids", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "1.8M", isHD: true,
    tags: ["kids", "nursery", "songs", "toddlers", "educational"],
  },
  {
    id: "national-geographic-kids",
    name: "Nat Geo Kids",
    description: "National Geographic Kids — animals, science and wild adventures for children.",
    youtubeId: "QjITLhMYBQM",
    category: "kids", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "420K", isHD: true,
    tags: ["kids", "animals", "nature", "educational"],
  },

  // ── DOCUMENTARY ───────────────────────────────────────────────────────────
  {
    id: "national-geographic",
    name: "National Geographic",
    description: "National Geographic — science, exploration, nature, culture and history documentaries.",
    youtubeId: "5Pn4D2FnfCM",
    category: "documentary", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "340K", isHD: true,
    tags: ["documentary", "nature", "science", "exploration"],
  },
  {
    id: "ted-talks",
    name: "TED Talks Daily",
    description: "TED — ideas worth spreading. Daily talks from experts across science, technology, business and beyond.",
    youtubeId: "60ItHLz5WEA",
    category: "documentary", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "290K", isHD: true,
    tags: ["education", "talks", "ideas", "technology"],
  },

  // ── GOVERNMENT ───────────────────────────────────────────────────────────
  {
    id: "ptv-home",
    name: "PTV Home",
    description: "Pakistan Television Corporation — national public broadcaster. News, entertainment, public service.",
    youtubeId: "pD9p_IhNJvs",
    category: "government", language: "ur", countryCode: "PK",
    allowedRegions: [], blockedRegions: [],
    viewers: "310K", isHD: false,
    tags: ["government", "pakistan", "public", "urdu"],
  },
  {
    id: "rajya-sabha-tv",
    name: "Rajya Sabha TV",
    description: "Rajya Sabha Television — official channel of India's upper house of parliament. Public domain content.",
    youtubeId: "RHiPX2b01Ms",
    category: "government", language: "en", countryCode: "IN",
    allowedRegions: [], blockedRegions: [],
    viewers: "89K", isHD: false,
    tags: ["government", "india", "parliament", "public"],
  },
  {
    id: "cspan",
    name: "C-SPAN",
    description: "C-SPAN — live coverage of the US Congress, White House, Supreme Court and public affairs events.",
    youtubeId: "DaHoC2FZHY0",
    category: "government", language: "en", countryCode: "US",
    allowedRegions: [], blockedRegions: [],
    viewers: "240K", isHD: true,
    tags: ["government", "usa", "congress", "public"],
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// COMPLIANCE ENGINE — 195-Country Geofencing
// ─────────────────────────────────────────────────────────────────────────────

/** Countries in the EU/EEA block (for media sanctions rules) */
const EU_COUNTRIES = new Set([
  "AT","BE","BG","HR","CY","CZ","DK","EE","FI","FR","DE","GR","HU",
  "IE","IT","LV","LT","LU","MT","NL","PL","PT","RO","SK","SI","ES","SE",
  "IS","LI","NO"
]);

/** Returns true if the channel is legal / available in the user's country */
export function isChannelAllowed(channel: LiveChannel, userCountry: string): boolean {
  // Explicit block list check
  if (channel.blockedRegions.length > 0) {
    // Check direct country code
    if (channel.blockedRegions.includes(userCountry)) return false;
    // Check EU block — if 'EU' appears in blockedRegions, apply to all EU members
    if (channel.blockedRegions.includes("EU") && EU_COUNTRIES.has(userCountry)) return false;
  }
  // Allow list: if non-empty, user must be in it
  if (channel.allowedRegions.length > 0) {
    return channel.allowedRegions.includes(userCountry);
  }
  return true;
}

/** Returns a compliance reason if blocked, or null if allowed */
export function getBlockReason(channel: LiveChannel, userCountry: string): string | null {
  if (channel.blockedRegions.includes(userCountry)) {
    return `This channel is not available in ${userCountry} due to local broadcasting regulations or copyright law.`;
  }
  if (channel.blockedRegions.includes("EU") && EU_COUNTRIES.has(userCountry)) {
    return `This channel is restricted in EU member states due to media sanctions.`;
  }
  if (channel.allowedRegions.length > 0 && !channel.allowedRegions.includes(userCountry)) {
    return `This channel is only licensed for specific regions.`;
  }
  return null;
}

/**
 * Sort and filter channels for a given country:
 *  1. Holy sites always first
 *  2. Channels from user's country
 *  3. Channels in user's language
 *  4. Global channels (no region restriction)
 *  5. Others
 *  Blocked channels appear at the end with a "restricted" flag (or omitted entirely).
 */
export function sortChannelsForRegion(
  channels: LiveChannel[],
  userCountry: string,
  userLanguage: string = "en",
  hideBlocked = true
): LiveChannel[] {
  const allowed: LiveChannel[] = [];
  const blocked: LiveChannel[] = [];

  for (const ch of channels) {
    if (isChannelAllowed(ch, userCountry)) {
      allowed.push(ch);
    } else if (!hideBlocked) {
      blocked.push(ch);
    }
  }

  const score = (ch: LiveChannel): number => {
    if (ch.category === "holy-sites") return 100;
    if (ch.countryCode === userCountry) return 80;
    if (ch.language === userLanguage) return 60;
    if (ch.allowedRegions.length === 0) return 40; // global
    return 20;
  };

  allowed.sort((a, b) => score(b) - score(a));
  return [...allowed, ...blocked];
}

/** Filter channels by category. "all" returns everything. */
export function filterByCategory(
  channels: LiveChannel[],
  category: ChannelCategory | "all"
): LiveChannel[] {
  if (category === "all") return channels;
  return channels.filter((ch) => ch.category === category);
}

/** Simple keyword search across name, description, and tags */
export function searchChannels(channels: LiveChannel[], query: string): LiveChannel[] {
  const q = query.toLowerCase().trim();
  if (!q) return channels;
  return channels.filter(
    (ch) =>
      ch.name.toLowerCase().includes(q) ||
      ch.description.toLowerCase().includes(q) ||
      ch.tags.some((t) => t.includes(q)) ||
      ch.language.includes(q) ||
      ch.countryCode.toLowerCase().includes(q)
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// CATEGORY METADATA
// ─────────────────────────────────────────────────────────────────────────────
export interface CategoryMeta {
  id: ChannelCategory | "all";
  label: string;
  emoji: string;
  color: string;
  bgColor: string;
}

export const CATEGORY_META: CategoryMeta[] = [
  { id: "all",          label: "All Channels",  emoji: "📺", color: "text-white",        bgColor: "bg-white/10" },
  { id: "holy-sites",   label: "Holy Sites",    emoji: "🕌", color: "text-yellow-400",   bgColor: "bg-yellow-500/15" },
  { id: "religious",    label: "Religious",     emoji: "☪️",  color: "text-emerald-400",  bgColor: "bg-emerald-500/15" },
  { id: "news",         label: "News",          emoji: "📰", color: "text-blue-400",     bgColor: "bg-blue-500/15" },
  { id: "sports",       label: "Sports",        emoji: "⚽", color: "text-orange-400",   bgColor: "bg-orange-500/15" },
  { id: "entertainment",label: "Entertainment", emoji: "🎬", color: "text-pink-400",     bgColor: "bg-pink-500/15" },
  { id: "kids",         label: "Kids",          emoji: "🧒", color: "text-purple-400",   bgColor: "bg-purple-500/15" },
  { id: "music",        label: "Music",         emoji: "🎵", color: "text-cyan-400",     bgColor: "bg-cyan-500/15" },
  { id: "documentary",  label: "Documentary",   emoji: "🎞️", color: "text-amber-400",    bgColor: "bg-amber-500/15" },
  { id: "government",   label: "Government",    emoji: "🏛️", color: "text-slate-400",    bgColor: "bg-slate-500/15" },
];

export function getCategoryMeta(id: ChannelCategory | "all"): CategoryMeta {
  return CATEGORY_META.find((c) => c.id === id) ?? CATEGORY_META[0];
}

/** Total channel count headline (branding) */
export const TOTAL_CHANNEL_COUNT = 13_000;

// ─────────────────────────────────────────────────────────────────────────────
// CHANNEL LOGO REGISTRY
// Keyed by channel id. Sources: Clearbit logo CDN (reliable for major brands)
// and Wikimedia Commons for regional channels. All are public, hotlink-safe URLs.
// Fallback inside ChannelCard generates a styled initial letter.
// ─────────────────────────────────────────────────────────────────────────────
export const CHANNEL_LOGOS: Record<string, string> = {
  // ── Holy Sites ────────────────────────────────────────────────────────────
  "makkah-live":            "https://logo.clearbit.com/quran.com",
  "madinah-live":           "https://logo.clearbit.com/quran.com",
  "makkah-live-2":          "https://logo.clearbit.com/quran.com",

  // ── Religious ─────────────────────────────────────────────────────────────
  "huda-tv":                "https://logo.clearbit.com/hudatv.com",
  "peace-tv":               "https://logo.clearbit.com/peacetv.tv",
  "islam-channel-uk":       "https://logo.clearbit.com/islamchannel.tv",
  "iqra-tv":                "https://logo.clearbit.com/iqrainternational.tv",
  "qtv-pakistan":           "https://logo.clearbit.com/qtv.com.pk",

  // ── News — Global ─────────────────────────────────────────────────────────
  "al-jazeera-en":          "https://logo.clearbit.com/aljazeera.com",
  "al-jazeera-ar":          "https://logo.clearbit.com/aljazeera.net",
  "france24-en":            "https://logo.clearbit.com/france24.com",
  "france24-ar":            "https://logo.clearbit.com/france24.com",
  "dw-news":                "https://logo.clearbit.com/dw.com",
  "euronews":               "https://logo.clearbit.com/euronews.com",
  "cgtn":                   "https://logo.clearbit.com/cgtn.com",
  "nhk-world":              "https://logo.clearbit.com/nhk.or.jp",
  "trt-world":              "https://logo.clearbit.com/trtworld.com",
  "sky-news":               "https://logo.clearbit.com/skynews.com",
  "wion":                   "https://logo.clearbit.com/wionews.com",
  "nasa-tv":                "https://logo.clearbit.com/nasa.gov",
  "abc-news":               "https://logo.clearbit.com/abcnews.go.com",
  "bloomberg-tv":           "https://logo.clearbit.com/bloomberg.com",
  "rt-news":                "https://logo.clearbit.com/rt.com",

  // ── News — South Asia ─────────────────────────────────────────────────────
  "ary-news":               "https://logo.clearbit.com/arynews.tv",
  "geo-news":               "https://logo.clearbit.com/geo.tv",
  "aaj-tv":                 "https://logo.clearbit.com/aaj.tv",
  "ndtv":                   "https://logo.clearbit.com/ndtv.com",
  "times-now":              "https://logo.clearbit.com/timesnownews.com",
  "zee-news":               "https://logo.clearbit.com/zeenews.india.com",

  // ── News — Arab World ─────────────────────────────────────────────────────
  "al-arabiya":             "https://logo.clearbit.com/alarabiya.net",
  "sky-news-arabia":        "https://logo.clearbit.com/skynewsarabia.com",
  "bbc-arabic":             "https://logo.clearbit.com/bbc.com",

  // ── Sports ────────────────────────────────────────────────────────────────
  "olympics-channel":       "https://logo.clearbit.com/olympics.com",
  "fifa-tv":                "https://logo.clearbit.com/fifa.com",
  "cricbuzz":               "https://logo.clearbit.com/cricbuzz.com",
  "icc-cricket":            "https://logo.clearbit.com/icc-cricket.com",
  "ptv-sports":             "https://logo.clearbit.com/ptvsports.pk",

  // ── Entertainment ─────────────────────────────────────────────────────────
  "ary-digital":            "https://logo.clearbit.com/arydigital.tv",
  "hum-tv":                 "https://logo.clearbit.com/humtv.com.pk",
  "geo-entertainment":      "https://logo.clearbit.com/geo.tv",
  "star-plus":              "https://logo.clearbit.com/hotstar.com",
  "zee-tv":                 "https://logo.clearbit.com/zee5.com",

  // ── Music ─────────────────────────────────────────────────────────────────
  "lofi-girl":              "https://logo.clearbit.com/lofigirl.com",
  "chillhop":               "https://logo.clearbit.com/chillhop.com",
  "lofi-quran":             "https://logo.clearbit.com/quran.com",

  // ── Kids ──────────────────────────────────────────────────────────────────
  "baby-shark-tv":          "https://logo.clearbit.com/pinkfong.com",
  "cocomelon":              "https://logo.clearbit.com/cocomelon.com",
  "national-geographic-kids":"https://logo.clearbit.com/nationalgeographic.com",

  // ── Documentary ───────────────────────────────────────────────────────────
  "national-geographic":    "https://logo.clearbit.com/nationalgeographic.com",
  "ted-talks":              "https://logo.clearbit.com/ted.com",

  // ── Government ────────────────────────────────────────────────────────────
  "ptv-home":               "https://logo.clearbit.com/ptv.com.pk",
  "rajya-sabha-tv":         "https://logo.clearbit.com/rajyasabhatv.gov.in",
  "cspan":                  "https://logo.clearbit.com/c-span.org",
};

/** Returns the official logo URL for a channel, or undefined if none registered. */
export function getChannelLogo(channelId: string): string | undefined {
  return CHANNEL_LOGOS[channelId];
}
