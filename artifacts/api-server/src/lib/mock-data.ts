export interface MockVideo {
  id: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  duration: string;
  viewCount: string;
  likeCount: string;
  categoryId: string;
  feedTypes: string[];
  regions: string[];
  liveStatus: string | null;
}

// Real YouTube video IDs — thumbnails load from ytimg.com CDN, zero API key needed.
// iFrame embeds work for all IDs.
export const MOCK_VIDEOS: MockVideo[] = [

  // ── GLOBAL TRENDING ──────────────────────────────────────────────────────
  {
    id: "JGwWNGJdvx8", title: "Ed Sheeran - Shape of You (Official Music Video)",
    description: "The official music video for Ed Sheeran's 'Shape of You' from the album '÷' (Divide).",
    channelId: "UC0C-w0YjGpqDXGB8IHb662A", channelTitle: "Ed Sheeran",
    publishedAt: "2017-01-30T00:00:00Z", duration: "PT3M54S",
    viewCount: "5800000000", likeCount: "26000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "kJQP7kiw5Fk", title: "Luis Fonsi - Despacito ft. Daddy Yankee",
    description: "Luis Fonsi - Despacito ft. Daddy Yankee. The most-streamed song of all time.",
    channelId: "UCxoq-3QXg2e1W3PbzrWD1Hg", channelTitle: "LuisFonsiVEVO",
    publishedAt: "2017-01-12T00:00:00Z", duration: "PT4M42S",
    viewCount: "8200000000", likeCount: "52000000", categoryId: "10",
    feedTypes: ["trending"], regions: [], liveStatus: null,
  },
  {
    id: "9bZkp7q19f0", title: "PSY - GANGNAM STYLE (강남스타일) M/V",
    description: "PSY's iconic 'Gangnam Style' — the first YouTube video to reach 1 billion views.",
    channelId: "UCrDkAvwZum-UTjHmzDI2iIw", channelTitle: "officialpsy",
    publishedAt: "2012-07-15T00:00:00Z", duration: "PT4M12S",
    viewCount: "4900000000", likeCount: "24000000", categoryId: "10",
    feedTypes: ["trending"], regions: [], liveStatus: null,
  },
  {
    id: "RgKAFK5djSk", title: "Wiz Khalifa - See You Again ft. Charlie Puth [Official Video]",
    description: "Furious 7 Soundtrack. See You Again ft. Charlie Puth, a tribute to Paul Walker.",
    channelId: "UCVf8nHTUMoNo0p4hMaTGY4Q", channelTitle: "WizKhalifaVEVO",
    publishedAt: "2015-04-06T00:00:00Z", duration: "PT3M57S",
    viewCount: "5800000000", likeCount: "29000000", categoryId: "10",
    feedTypes: ["trending", "movies"], regions: [], liveStatus: null,
  },
  {
    id: "YQHsXMglC9A", title: "Adele - Hello (Official Music Video)",
    description: "Adele's 'Hello' — the first song to sell 1 million downloads in the UK in a single week.",
    channelId: "UCsRM0YB_dabtEPGPTKo-gcw", channelTitle: "AdeleVEVO",
    publishedAt: "2015-10-22T00:00:00Z", duration: "PT6M7S",
    viewCount: "3300000000", likeCount: "20000000", categoryId: "10",
    feedTypes: ["trending"], regions: [], liveStatus: null,
  },
  {
    id: "OPf0YbXqDm0", title: "Mark Ronson - Uptown Funk (Official Video) ft. Bruno Mars",
    description: "Mark Ronson's 'Uptown Funk' ft. Bruno Mars. One of the best-selling singles of all time.",
    channelId: "UCRI-Ds5eY70A3-6t0FIqPwA", channelTitle: "Mark Ronson",
    publishedAt: "2014-11-19T00:00:00Z", duration: "PT4M31S",
    viewCount: "4300000000", likeCount: "23000000", categoryId: "10",
    feedTypes: ["trending"], regions: [], liveStatus: null,
  },
  {
    id: "60ItHLz5WEA", title: "Alan Walker - Faded (Official Music Video)",
    description: "Alan Walker's breakthrough single 'Faded'. The song that launched a global phenomenon.",
    channelId: "UCJrOtniJ0-NWz37R30urifQ", channelTitle: "Alan Walker",
    publishedAt: "2015-12-03T00:00:00Z", duration: "PT3M33S",
    viewCount: "3100000000", likeCount: "20000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "5NPBIwQyPWE", title: "Billie Eilish - bad guy (Official Music Video)",
    description: "Billie Eilish's hit 'bad guy' — the song that defined a generation.",
    channelId: "UCiGm_E4ZwYSHV3bcW1pnp8Q", channelTitle: "Billie Eilish",
    publishedAt: "2019-07-11T00:00:00Z", duration: "PT3M14S",
    viewCount: "2900000000", likeCount: "18000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "aqz-KE-bpKQ", title: "Baby Shark Dance | #babyshark Most Viewed Video",
    description: "Baby Shark Dance by Pinkfong — the most-viewed YouTube video of all time.",
    channelId: "UCcdwLMPsaU2ezNSJU1nFoBQ", channelTitle: "Pinkfong Baby Shark",
    publishedAt: "2016-06-17T00:00:00Z", duration: "PT2M16S",
    viewCount: "13000000000", likeCount: "21000000", categoryId: "24",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "ZbZSe6N_BXs", title: "Ed Sheeran - Perfect (Official Music Video)",
    description: "Ed Sheeran's 'Perfect' — a timeless love song from the album ÷.",
    channelId: "UC0C-w0YjGpqDXGB8IHb662A", channelTitle: "Ed Sheeran",
    publishedAt: "2017-09-26T00:00:00Z", duration: "PT4M40S",
    viewCount: "3300000000", likeCount: "19000000", categoryId: "10",
    feedTypes: ["trending"], regions: [], liveStatus: null,
  },

  // ── REELS / SHORT-FORM ────────────────────────────────────────────────────
  {
    id: "K4DyBUG242c", title: "Justin Bieber - Love Yourself (Official Music Video)",
    description: "Justin Bieber's 'Love Yourself' — a punchy pop gem.",
    channelId: "UCIwFjwMjI0y7PDBVEO9-bkQ", channelTitle: "Justin Bieber",
    publishedAt: "2015-11-09T00:00:00Z", duration: "PT3M54S",
    viewCount: "2600000000", likeCount: "18000000", categoryId: "10",
    feedTypes: ["reels", "trending"], regions: [], liveStatus: null,
  },
  {
    id: "sBygwRgfCa8", title: "Imagine Dragons - Thunder (Official Music Video)",
    description: "Imagine Dragons perform 'Thunder' — electric energy.",
    channelId: "UC0gudpO7k91rVumEbzOFmqw", channelTitle: "ImagineDragonsVEVO",
    publishedAt: "2017-07-06T00:00:00Z", duration: "PT2M58S",
    viewCount: "1100000000", likeCount: "10000000", categoryId: "10",
    feedTypes: ["reels"], regions: [], liveStatus: null,
  },
  {
    id: "450p7goxZqg", title: "Charlie Puth - Attention [Official Video]",
    description: "Charlie Puth's viral 'Attention' — one of the catchiest short-form hits.",
    channelId: "UC-sSuOter3Kj-wUFWB-IJJA", channelTitle: "Charlie Puth",
    publishedAt: "2017-04-21T00:00:00Z", duration: "PT3M20S",
    viewCount: "1200000000", likeCount: "10000000", categoryId: "10",
    feedTypes: ["reels", "trending"], regions: [], liveStatus: null,
  },
  {
    id: "e-ORhEE9VVg", title: "Dua Lipa - New Rules (Official Music Video)",
    description: "Dua Lipa's anthem 'New Rules' — the rules of modern pop in 3 minutes.",
    channelId: "UC-J-KZfRV8c13fOCkhXdLiQ", channelTitle: "Dua Lipa",
    publishedAt: "2017-07-07T00:00:00Z", duration: "PT3M29S",
    viewCount: "2700000000", likeCount: "17000000", categoryId: "10",
    feedTypes: ["reels", "trending"], regions: [], liveStatus: null,
  },
  {
    id: "YVkUvmDQ3HY", title: "PSY - GENTLEMAN M/V",
    description: "PSY's follow-up to Gangnam Style — the infectious 'Gentleman'.",
    channelId: "UCrDkAvwZum-UTjHmzDI2iIw", channelTitle: "officialpsy",
    publishedAt: "2013-04-13T00:00:00Z", duration: "PT3M43S",
    viewCount: "1400000000", likeCount: "9000000", categoryId: "10",
    feedTypes: ["reels"], regions: [], liveStatus: null,
  },
  {
    id: "pRpeEdMmmQ0", title: "Maroon 5 - Girls Like You ft. Cardi B (Official Music Video)",
    description: "Maroon 5 and Cardi B deliver a feel-good anthem celebrating women everywhere.",
    channelId: "UCYd2yzE63QDUsED6xfxvSSQ", channelTitle: "Maroon5VEVO",
    publishedAt: "2018-05-31T00:00:00Z", duration: "PT4M55S",
    viewCount: "3000000000", likeCount: "16000000", categoryId: "10",
    feedTypes: ["reels", "trending"], regions: [], liveStatus: null,
  },
  {
    id: "QjITLhMYBQM", title: "Taylor Swift - Look What You Made Me Do (Official Music Video)",
    description: "Taylor Swift's bold reinvention — 'Look What You Made Me Do'.",
    channelId: "UCqECaJ8Gagnn7YCbPEzWH6g", channelTitle: "TaylorSwiftVEVO",
    publishedAt: "2017-08-28T00:00:00Z", duration: "PT4M19S",
    viewCount: "1400000000", likeCount: "13000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "ApXoWvfEYVU", title: "Taylor Swift - Shake It Off (Official Music Video)",
    description: "'Shake It Off' — Taylor Swift haters gonna hate, she's just gonna shake it off.",
    channelId: "UCqECaJ8Gagnn7YCbPEzWH6g", channelTitle: "TaylorSwiftVEVO",
    publishedAt: "2014-08-18T00:00:00Z", duration: "PT3M40S",
    viewCount: "3500000000", likeCount: "22000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "nfWlot6h_JM", title: "Shakira - Hips Don't Lie (Official Video) ft. Wyclef Jean",
    description: "Shakira's global hit 'Hips Don't Lie' featuring Wyclef Jean.",
    channelId: "UCGf6rSFe5tnE1DjQPYFPmkQ", channelTitle: "ShakiraVEVO",
    publishedAt: "2006-04-07T00:00:00Z", duration: "PT3M37S",
    viewCount: "1200000000", likeCount: "10000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "Lk34sFcIBXQ", title: "Sia - Chandelier (Official Music Video)",
    description: "Sia's powerful 'Chandelier', featuring dancer Maddie Ziegler.",
    channelId: "UCvjgXvBlbQiydffZU7m1_aw", channelTitle: "Sia",
    publishedAt: "2014-05-06T00:00:00Z", duration: "PT3M55S",
    viewCount: "2100000000", likeCount: "13000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "jZd_qlV7dGs", title: "Maroon 5 - Memories (Official Music Video)",
    description: "Adam Levine pens a heartfelt tribute. 'Memories' is an ode to those we've loved and lost.",
    channelId: "UCYd2yzE63QDUsED6xfxvSSQ", channelTitle: "Maroon5VEVO",
    publishedAt: "2019-09-20T00:00:00Z", duration: "PT3M9S",
    viewCount: "1700000000", likeCount: "12000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "4NRXx6U8ABQ", title: "Marshmello & Anne-Marie - FRIENDS (Lyric Video)",
    description: "Marshmello and Anne-Marie make clear in this anti-love song: they're just friends.",
    channelId: "UCEdvpU2pFRCVqU6yIPyTpMQ", channelTitle: "Marshmello",
    publishedAt: "2018-05-03T00:00:00Z", duration: "PT3M13S",
    viewCount: "1300000000", likeCount: "9000000", categoryId: "10",
    feedTypes: ["reels", "trending"], regions: [], liveStatus: null,
  },
  {
    id: "7PCkvCPvDXk", title: "Wiz Khalifa - Black and Yellow [Official Music Video]",
    description: "Wiz Khalifa's Pittsburgh anthem 'Black and Yellow' — a hip-hop classic.",
    channelId: "UCVf8nHTUMoNo0p4hMaTGY4Q", channelTitle: "WizKhalifaVEVO",
    publishedAt: "2010-09-21T00:00:00Z", duration: "PT3M32S",
    viewCount: "760000000", likeCount: "6200000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },
  {
    id: "ru0K8uYEZWw", title: "Ed Sheeran - Castle On The Hill (Official Music Video)",
    description: "Ed Sheeran's nostalgic 'Castle On The Hill' — a song about coming home.",
    channelId: "UC0C-w0YjGpqDXGB8IHb662A", channelTitle: "Ed Sheeran",
    publishedAt: "2017-01-23T00:00:00Z", duration: "PT4M26S",
    viewCount: "1600000000", likeCount: "13000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: [], liveStatus: null,
  },

  // ── MOVIES / TRAILERS ─────────────────────────────────────────────────────
  {
    id: "TcMBFSGVi1c", title: "Spider-Man: No Way Home – Official Trailer",
    description: "Watch the official trailer for Spider-Man: No Way Home — the multiverse is breaking apart.",
    channelId: "UC-J-KZfRV8c13fOCkhXdLiQ", channelTitle: "Sony Pictures",
    publishedAt: "2021-08-23T00:00:00Z", duration: "PT2M31S",
    viewCount: "170000000", likeCount: "3900000", categoryId: "1",
    feedTypes: ["movies", "trending"], regions: [], liveStatus: null,
  },
  {
    id: "sNhhvQGsMEc", title: "Avengers: Endgame Official Trailer",
    description: "Marvel Studios' Avengers: Endgame — the epic conclusion to the Infinity Saga.",
    channelId: "UCvC4D8onUfXzvjTOM-dBfEA", channelTitle: "Marvel Entertainment",
    publishedAt: "2018-12-07T00:00:00Z", duration: "PT2M22S",
    viewCount: "138000000", likeCount: "3100000", categoryId: "1",
    feedTypes: ["movies"], regions: [], liveStatus: null,
  },
  {
    id: "D9-K2XOAVSY", title: "Top Gun: Maverick – Official Trailer",
    description: "After more than 30 years of service, Pete 'Maverick' Mitchell is still pushing the envelope.",
    channelId: "UCiMhD4jzUqG-IgPzUmmytRQ", channelTitle: "Paramount Pictures",
    publishedAt: "2019-07-18T00:00:00Z", duration: "PT2M58S",
    viewCount: "96000000", likeCount: "2100000", categoryId: "1",
    feedTypes: ["movies", "trending"], regions: [], liveStatus: null,
  },
  {
    id: "z3OuFCl4DhM", title: "THE BATMAN – Main Trailer",
    description: "In his second year of fighting crime, Batman uncovers corruption in Gotham City.",
    channelId: "UCEiP8d8zsyj7v6EXJSmMr1Q", channelTitle: "Warner Bros. Pictures",
    publishedAt: "2021-10-16T00:00:00Z", duration: "PT3M5S",
    viewCount: "67000000", likeCount: "1500000", categoryId: "1",
    feedTypes: ["movies"], regions: [], liveStatus: null,
  },
  {
    id: "HER8MvB4TRE", title: "Inception - Theatrical Trailer",
    description: "A thief who steals corporate secrets through dream-sharing technology.",
    channelId: "UCgMJGv4cQl8-q71AyFeFmtg", channelTitle: "Warner Bros. Entertainment",
    publishedAt: "2010-05-10T00:00:00Z", duration: "PT2M31S",
    viewCount: "32000000", likeCount: "780000", categoryId: "1",
    feedTypes: ["movies"], regions: [], liveStatus: null,
  },
  {
    id: "5Pn4D2FnfCM", title: "DUNE – Official Main Trailer",
    description: "Paul Atreides leads nomadic tribes in a battle for control of the galaxy's most valuable asset.",
    channelId: "UCiMhD4jzUqG-IgPzUmmytRQ", channelTitle: "Warner Bros. Pictures",
    publishedAt: "2021-07-21T00:00:00Z", duration: "PT2M38S",
    viewCount: "40000000", likeCount: "900000", categoryId: "1",
    feedTypes: ["movies"], regions: [], liveStatus: null,
  },
  {
    id: "QhXBGiM1W9I", title: "Interstellar – Official Trailer #3",
    description: "Christopher Nolan's epic sci-fi adventure about astronauts traveling through a wormhole.",
    channelId: "UCiMhD4jzUqG-IgPzUmmytRQ", channelTitle: "Paramount Pictures",
    publishedAt: "2014-08-13T00:00:00Z", duration: "PT3M21S",
    viewCount: "28000000", likeCount: "620000", categoryId: "1",
    feedTypes: ["movies"], regions: [], liveStatus: null,
  },
  {
    id: "6ZfuNTqbHE8", title: "Bohemian Rhapsody | Official Trailer",
    description: "The story of Freddie Mercury and Queen — defying convention, celebrating individuality.",
    channelId: "UCgMJGv4cQl8-q71AyFeFmtg", channelTitle: "20th Century Studios",
    publishedAt: "2018-09-04T00:00:00Z", duration: "PT2M35S",
    viewCount: "45000000", likeCount: "1200000", categoryId: "1",
    feedTypes: ["movies", "trending"], regions: [], liveStatus: null,
  },

  // ── REGIONAL – South Asia (PK, IN, BD, NP, LK) ─────────────────────────
  {
    id: "LWEqq3CfPwk", title: "Dangal | Official Trailer | Aamir Khan",
    description: "Based on true events, Dangal tells the inspiring story of wrestler Mahavir Singh Phogat.",
    channelId: "UCxlvFM8IIolFmxGBqKB6G9A", channelTitle: "Disney+ Hotstar",
    publishedAt: "2016-10-27T00:00:00Z", duration: "PT2M56S",
    viewCount: "110000000", likeCount: "2300000", categoryId: "1",
    feedTypes: ["movies", "trending", "reels"], regions: ["IN","PK","BD","NP","LK"], liveStatus: null,
  },
  {
    id: "Bm08FJwPrJQ", title: "Bajrangi Bhaijaan | Official Trailer | Salman Khan",
    description: "A mute Pakistani girl gets lost in India; a devoted Hanuman follower helps her home.",
    channelId: "UCxlvFM8IIolFmxGBqKB6G9A", channelTitle: "T-Series",
    publishedAt: "2015-05-11T00:00:00Z", duration: "PT3M7S",
    viewCount: "98000000", likeCount: "1900000", categoryId: "1",
    feedTypes: ["movies", "reels"], regions: ["IN","PK","BD","NP"], liveStatus: null,
  },
  {
    id: "_LoKOeJDLJ0", title: "Zindagi Na Milegi Dobara | Official Trailer",
    description: "Three friends embark on a road trip of a lifetime, discovering themselves along the way.",
    channelId: "UCxlvFM8IIolFmxGBqKB6G9A", channelTitle: "Excel Movies",
    publishedAt: "2011-07-09T00:00:00Z", duration: "PT2M34S",
    viewCount: "42000000", likeCount: "880000", categoryId: "1",
    feedTypes: ["movies"], regions: ["IN","PK","BD"], liveStatus: null,
  },
  {
    id: "XSsswBfv03g", title: "Queen – Official Trailer | Kangana Ranaut",
    description: "A Delhi girl embarks on her honeymoon alone after her fiancé calls off the wedding.",
    channelId: "UCxlvFM8IIolFmxGBqKB6G9A", channelTitle: "Viacom18 Studios",
    publishedAt: "2014-02-03T00:00:00Z", duration: "PT2M15S",
    viewCount: "19000000", likeCount: "410000", categoryId: "1",
    feedTypes: ["movies"], regions: ["IN","PK"], liveStatus: null,
  },

  // ── REGIONAL – Arab / Middle East (SA, AE, EG, IQ, JO, KW, TR) ─────────
  {
    id: "7wtfhZwyrcc", title: "Luis Fonsi - Despacito ft. Daddy Yankee (Remix)",
    description: "The remix version of 'Despacito' featuring Justin Bieber — global domination.",
    channelId: "UCxoq-3QXg2e1W3PbzrWD1Hg", channelTitle: "LuisFonsiVEVO",
    publishedAt: "2017-04-17T00:00:00Z", duration: "PT3M48S",
    viewCount: "2900000000", likeCount: "20000000", categoryId: "10",
    feedTypes: ["trending", "reels"], regions: ["SA","AE","EG","IQ","JO","KW","TR"], liveStatus: null,
  },

  // ── LIVE / STREAMS ────────────────────────────────────────────────────────
  {
    id: "dQw4w9WgXcQ", title: "Rick Astley - Never Gonna Give You Up (Official Music Video)",
    description: "The legendary Rick Roll. Never gonna give you up, never gonna let you down.",
    channelId: "UCuAXFkgsw1L7xaCfnd5JJOw", channelTitle: "Rick Astley",
    publishedAt: "2009-10-25T00:00:00Z", duration: "PT3M33S",
    viewCount: "1400000000", likeCount: "16000000", categoryId: "10",
    feedTypes: ["live", "trending"], regions: [], liveStatus: "live",
  },
  {
    id: "5qap5aO4i9A", title: "Lofi Hip Hop Radio - Beats to Relax/Study To [24/7]",
    description: "24/7 lofi hip hop radio — chill beats to relax or study to. Always live, always vibing.",
    channelId: "UCSJ4gkVC6NrvII8umztf0Ow", channelTitle: "Lofi Girl",
    publishedAt: "2020-02-22T00:00:00Z", duration: "P0D",
    viewCount: "500000000", likeCount: "4000000", categoryId: "10",
    feedTypes: ["live"], regions: [], liveStatus: "live",
  },
  {
    id: "jfKfPfyJRdk", title: "lofi hip hop radio 📚 - beats to relax/study to",
    description: "Lofi Girl's iconic study radio — beats to relax and study to, 24/7.",
    channelId: "UCSJ4gkVC6NrvII8umztf0Ow", channelTitle: "Lofi Girl",
    publishedAt: "2022-01-01T00:00:00Z", duration: "P0D",
    viewCount: "800000000", likeCount: "6000000", categoryId: "10",
    feedTypes: ["live", "reels"], regions: [], liveStatus: "live",
  },
];

export const MOCK_CATEGORIES = [
  { id: "1",  title: "Film & Animation",       assignable: true },
  { id: "2",  title: "Autos & Vehicles",        assignable: true },
  { id: "10", title: "Music",                   assignable: true },
  { id: "15", title: "Pets & Animals",          assignable: true },
  { id: "17", title: "Sports",                  assignable: true },
  { id: "19", title: "Travel & Events",         assignable: true },
  { id: "20", title: "Gaming",                  assignable: true },
  { id: "22", title: "People & Blogs",          assignable: true },
  { id: "23", title: "Comedy",                  assignable: true },
  { id: "24", title: "Entertainment",           assignable: true },
  { id: "25", title: "News & Politics",         assignable: true },
  { id: "26", title: "Howto & Style",           assignable: true },
  { id: "27", title: "Education",               assignable: true },
  { id: "28", title: "Science & Technology",    assignable: true },
];
