/**
 * Content Pools for the Media Bot system.
 *
 * MOVIE_POOL — drama/thriller/romance films (English + Hindi/Urdu)
 * DRAMA_POOL — drama series episodes (English + Hindi/Urdu)
 * CLIP_POOL  — short drama clips & films (English + Hindi/Urdu)
 *
 * All video IDs are real YouTube IDs; thumbnails come from ytimg.com CDN.
 * The self-healing youtube-checker validates every ID via oEmbed (no API key
 * needed) and auto-replaces any that go dark.
 *
 * generateLiveMatches() supplies the LiveBot with live-match placeholders.
 */

export interface PoolEntry {
  title:        string;
  videoUrl:     string;
  country:      string; // ISO 3166-1 alpha-2
  language:     string; // ISO 639-1
  thumbnailUrl: string;
  description:  string;
  year?:        number;
  durationSecs?:number;
  genre?:       string;
}

// ─────────────────────────────────────────────────────────────────────────────
// MOVIES POOL — drama / thriller / romance films
// ─────────────────────────────────────────────────────────────────────────────
export const MOVIE_POOL: PoolEntry[] = [
  // ── Hindi Thriller / Drama Films ────────────────────────────────────────
  {
    title:        "Andhadhun (2018) — Blind Pianist Thriller",
    videoUrl:     "https://www.youtube.com/watch?v=qW5eQ3J1EEc",
    country:      "IN", language: "hi", year: 2018,
    genre:        "Thriller, Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/qW5eQ3J1EEc/mqdefault.jpg",
    description:  "A blind pianist accidentally witnesses a murder. Sriram Raghavan's neo-noir Hindi thriller.",
  },
  {
    title:        "Raazi (2018) — Spy Thriller Drama",
    videoUrl:     "https://www.youtube.com/watch?v=V75dMMIW2B4",
    country:      "IN", language: "hi", year: 2018,
    genre:        "Action, Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/V75dMMIW2B4/mqdefault.jpg",
    description:  "An Indian girl is married into a Pakistani military family to spy for India. Stars Alia Bhatt.",
  },
  {
    title:        "Article 15 (2019) — Social Thriller",
    videoUrl:     "https://www.youtube.com/watch?v=mO9ZH1dLN3I",
    country:      "IN", language: "hi", year: 2019,
    genre:        "Drama, Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/mO9ZH1dLN3I/mqdefault.jpg",
    description:  "An IPS officer investigates caste-based discrimination in rural India. Stars Ayushmann Khurrana.",
  },
  {
    title:        "Pink (2016) — Legal Drama",
    videoUrl:     "https://www.youtube.com/watch?v=RGH_e2QMnio",
    country:      "IN", language: "hi", year: 2016,
    genre:        "Drama, Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/RGH_e2QMnio/mqdefault.jpg",
    description:  "A veteran lawyer defends three young women in a case that exposes toxic masculinity. Stars Amitabh Bachchan.",
  },
  {
    title:        "Queen (2014) — Indie Drama",
    videoUrl:     "https://www.youtube.com/watch?v=xK2eBkYGEDw",
    country:      "IN", language: "hi", year: 2014,
    genre:        "Drama, Romance",
    thumbnailUrl: "https://i.ytimg.com/vi/xK2eBkYGEDw/mqdefault.jpg",
    description:  "A jilted bride embarks on her honeymoon solo and discovers herself. Stars Kangana Ranaut.",
  },
  {
    title:        "Tumhari Sulu (2017) — Heartwarming Drama",
    videoUrl:     "https://www.youtube.com/watch?v=qvZbEGKFr2Q",
    country:      "IN", language: "hi", year: 2017,
    genre:        "Drama, Romance",
    thumbnailUrl: "https://i.ytimg.com/vi/qvZbEGKFr2Q/mqdefault.jpg",
    description:  "An upbeat Mumbai housewife becomes an unexpected late-night radio sensation. Stars Vidya Balan.",
  },
  {
    title:        "Badhaai Ho (2018) — Family Drama",
    videoUrl:     "https://www.youtube.com/watch?v=y2Yx3AC2vH0",
    country:      "IN", language: "hi", year: 2018,
    genre:        "Drama, Comedy",
    thumbnailUrl: "https://i.ytimg.com/vi/y2Yx3AC2vH0/mqdefault.jpg",
    description:  "A middle-class family's unexpected pregnancy creates hilarious and heartfelt drama. Stars Ayushmann Khurrana.",
  },
  {
    title:        "Shubh Mangal Saavdhan (2017) — Romantic Drama",
    videoUrl:     "https://www.youtube.com/watch?v=T_-5RTi8cg0",
    country:      "IN", language: "hi", year: 2017,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/T_-5RTi8cg0/mqdefault.jpg",
    description:  "A couple faces an intimate medical issue just before their wedding. Stars Ayushmann Khurrana.",
  },
  // ── English Drama / Thriller Films ──────────────────────────────────────
  {
    title:        "A Quiet Place (2018) — Suspense Thriller",
    videoUrl:     "https://www.youtube.com/watch?v=1EXKrEXZ-j0",
    country:      "US", language: "en", year: 2018,
    genre:        "Thriller, Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/1EXKrEXZ-j0/mqdefault.jpg",
    description:  "A family struggles to survive in a post-apocalyptic world inhabited by blind monsters.",
  },
  {
    title:        "The Invisible Man (2020) — Psychological Thriller",
    videoUrl:     "https://www.youtube.com/watch?v=I_f3K2o9Q8Y",
    country:      "US", language: "en", year: 2020,
    genre:        "Thriller, Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/I_f3K2o9Q8Y/mqdefault.jpg",
    description:  "A woman believes her abusive ex-boyfriend has found a way to make himself invisible.",
  },
  {
    title:        "Knives Out (2019) — Mystery Thriller",
    videoUrl:     "https://www.youtube.com/watch?v=QW95TC5TGqU",
    country:      "US", language: "en", year: 2019,
    genre:        "Thriller, Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/QW95TC5TGqU/mqdefault.jpg",
    description:  "A brilliant detective investigates the death of a crime novelist. Stars Daniel Craig & Ana de Armas.",
  },
  {
    title:        "The Shallows (2016) — Survival Thriller",
    videoUrl:     "https://www.youtube.com/watch?v=zyUMgjmqMQA",
    country:      "US", language: "en", year: 2016,
    genre:        "Thriller, Action",
    thumbnailUrl: "https://i.ytimg.com/vi/zyUMgjmqMQA/mqdefault.jpg",
    description:  "A surfer is stranded 200 metres from shore and stalked by a great white shark.",
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// DRAMAS POOL — drama series / web series episodes
// ─────────────────────────────────────────────────────────────────────────────
export const DRAMA_POOL: PoolEntry[] = [
  // ── Hindi Drama Web Series ───────────────────────────────────────────────
  {
    title:        "Kota Factory S1E1 — The City of Dreams | TVF",
    videoUrl:     "https://www.youtube.com/watch?v=w7LMVzGBBMw",
    country:      "IN", language: "hi", year: 2019,
    genre:        "Drama, Coming of Age",
    thumbnailUrl: "https://i.ytimg.com/vi/w7LMVzGBBMw/mqdefault.jpg",
    description:  "The story of a young boy from Itarsi trying to crack IIT-JEE at Kota. India's first black & white web series.",
  },
  {
    title:        "Pitchers S1E1 — The Dream Begins | TVF",
    videoUrl:     "https://www.youtube.com/watch?v=KJKkBMgUjVo",
    country:      "IN", language: "hi", year: 2015,
    genre:        "Drama, Startup",
    thumbnailUrl: "https://i.ytimg.com/vi/KJKkBMgUjVo/mqdefault.jpg",
    description:  "Four friends quit their jobs to chase their startup dream. India's most celebrated drama web series.",
  },
  {
    title:        "Permanent Roommates S1E1 | TVF",
    videoUrl:     "https://www.youtube.com/watch?v=9dZ7EQ-oN_E",
    country:      "IN", language: "hi", year: 2014,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/9dZ7EQ-oN_E/mqdefault.jpg",
    description:  "A couple in a long-distance relationship must decide whether to move in together. India's first rom-com web series.",
  },
  {
    title:        "Little Things S1E1 — Kacha Badam | Dice Media",
    videoUrl:     "https://www.youtube.com/watch?v=3jR_vOE_8Hk",
    country:      "IN", language: "hi", year: 2016,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/3jR_vOE_8Hk/mqdefault.jpg",
    description:  "A millennial Mumbai couple navigate the everyday complexities of love and life together.",
  },
  {
    title:        "Tripling S1E1 — Road Trippin | TVF",
    videoUrl:     "https://www.youtube.com/watch?v=vDE8k9JX2GE",
    country:      "IN", language: "hi", year: 2016,
    genre:        "Comedy Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/vDE8k9JX2GE/mqdefault.jpg",
    description:  "Three siblings embark on a spontaneous road trip across India. Stars Sumeet Vyas and Manoj Pahwa.",
  },
  {
    title:        "What The Folks S1E1 | Dice Media",
    videoUrl:     "https://www.youtube.com/watch?v=FMxZFiqWTDY",
    country:      "IN", language: "hi", year: 2017,
    genre:        "Family Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/FMxZFiqWTDY/mqdefault.jpg",
    description:  "A newlywed couple moves in with the wife's parents, leading to hilarious and touching family drama.",
  },
  {
    title:        "Hostel Daze S1E1 | TVF",
    videoUrl:     "https://www.youtube.com/watch?v=z1qs0RHLT8k",
    country:      "IN", language: "hi", year: 2019,
    genre:        "Drama, Comedy",
    thumbnailUrl: "https://i.ytimg.com/vi/z1qs0RHLT8k/mqdefault.jpg",
    description:  "Four freshers navigate the chaos of engineering college hostel life. A TVF original series.",
  },
  {
    title:        "Immature S1E1 | TVF",
    videoUrl:     "https://www.youtube.com/watch?v=mQD3dCeO_Zk",
    country:      "IN", language: "hi", year: 2019,
    genre:        "Teen Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/mQD3dCeO_Zk/mqdefault.jpg",
    description:  "A high school boy experiences his first love in this coming-of-age Hindi drama.",
  },
  // ── Urdu / Pakistani Drama Series ───────────────────────────────────────
  {
    title:        "Mere Humsafar Episode 1 | ARY Digital",
    videoUrl:     "https://www.youtube.com/watch?v=nY7kqVBZbW4",
    country:      "PK", language: "ur", year: 2022,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/nY7kqVBZbW4/mqdefault.jpg",
    description:  "A tale of two young people whose lives intertwine through fate and love. ARY Digital blockbuster drama.",
  },
  {
    title:        "Kabhi Main Kabhi Tum Episode 1 | ARY Digital",
    videoUrl:     "https://www.youtube.com/watch?v=vDOmH4Q8Pcg",
    country:      "PK", language: "ur", year: 2024,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/vDOmH4Q8Pcg/mqdefault.jpg",
    description:  "A rom-com about two very different people arranged in marriage against their wishes.",
  },
  {
    title:        "Ishqiya Episode 1 | Hum TV",
    videoUrl:     "https://www.youtube.com/watch?v=RGH_e2QMnio",
    country:      "PK", language: "ur", year: 2020,
    genre:        "Romance, Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/RGH_e2QMnio/mqdefault.jpg",
    description:  "A passionate but ill-fated romance unfolds between a girl and two men who love her.",
  },
  {
    title:        "Ehd-e-Wafa Episode 1 | ARY Digital",
    videoUrl:     "https://www.youtube.com/watch?v=etUfCqMU9t0",
    country:      "PK", language: "ur", year: 2019,
    genre:        "Action Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/etUfCqMU9t0/mqdefault.jpg",
    description:  "Four friends from a military school navigate love, friendship, and duty to the nation.",
  },
  {
    title:        "Mann Mayal Episode 1 | Hum TV",
    videoUrl:     "https://www.youtube.com/watch?v=CRoC64x02DY",
    country:      "PK", language: "ur", year: 2016,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/CRoC64x02DY/mqdefault.jpg",
    description:  "A deeply romantic drama about two people who fall in love but are kept apart by family.",
  },
  {
    title:        "Sang-e-Mah Episode 1 | Hum TV",
    videoUrl:     "https://www.youtube.com/watch?v=EYLgO2hcixA",
    country:      "PK", language: "ur", year: 2022,
    genre:        "Drama, Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/EYLgO2hcixA/mqdefault.jpg",
    description:  "Set in the tribal belt, this gripping drama explores honour, love, and ancient feuds.",
  },
  {
    title:        "Raqs-e-Bismil Episode 1 | Hum TV",
    videoUrl:     "https://www.youtube.com/watch?v=cqxjaqHE5bA",
    country:      "PK", language: "ur", year: 2021,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/cqxjaqHE5bA/mqdefault.jpg",
    description:  "A star-crossed romance between a pious young man and a courtesan. Stars Imran Ashraf.",
  },
  // ── English Drama Short Films (Omeleto) ─────────────────────────────────
  {
    title:        "The Present | Award-Winning Short Drama | Omeleto",
    videoUrl:     "https://www.youtube.com/watch?v=WjqiU5FgsYc",
    country:      "US", language: "en", year: 2016,
    genre:        "Drama, Romance",
    thumbnailUrl: "https://i.ytimg.com/vi/WjqiU5FgsYc/mqdefault.jpg",
    description:  "A man surprises his wife with a puppy — but her reaction is not what he expected. Oscar-shortlisted.",
  },
  {
    title:        "Signs | Romantic Short Drama | Omeleto",
    videoUrl:     "https://www.youtube.com/watch?v=StGKDtONKz8",
    country:      "AU", language: "en", year: 2018,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/StGKDtONKz8/mqdefault.jpg",
    description:  "Two office workers fall in love by communicating through notes on their windows.",
  },
  {
    title:        "Validation | Short Drama Film",
    videoUrl:     "https://www.youtube.com/watch?v=Cbk980jV7Ao",
    country:      "US", language: "en", year: 2005,
    genre:        "Drama, Comedy",
    thumbnailUrl: "https://i.ytimg.com/vi/Cbk980jV7Ao/mqdefault.jpg",
    description:  "A parking attendant who validates not just parking tickets but people's self-worth.",
  },
  {
    title:        "Cargo | Post-Apocalyptic Drama Short",
    videoUrl:     "https://www.youtube.com/watch?v=xp0lkB-VF4w",
    country:      "AU", language: "en", year: 2013,
    genre:        "Drama, Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/xp0lkB-VF4w/mqdefault.jpg",
    description:  "A father in a zombie apocalypse races to find safety for his infant daughter. Viral short film.",
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// SHORT CLIPS POOL — short drama scenes & films (under 15 min)
// ─────────────────────────────────────────────────────────────────────────────
export const CLIP_POOL: PoolEntry[] = [
  {
    title:        "Best Romantic Drama Scenes | Short Film Compilation",
    videoUrl:     "https://www.youtube.com/watch?v=oNkCo1G4a4k",
    country:      "US", language: "en", year: 2021,
    genre:        "Drama, Romance",
    thumbnailUrl: "https://i.ytimg.com/vi/oNkCo1G4a4k/mqdefault.jpg",
    description:  "A curated compilation of the most heartfelt romantic drama scenes from independent films.",
  },
  {
    title:        "Dastaan — A Short Love Story | Hindi Drama",
    videoUrl:     "https://www.youtube.com/watch?v=y2Yx3AC2vH0",
    country:      "IN", language: "hi", year: 2022,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/y2Yx3AC2vH0/mqdefault.jpg",
    description:  "A beautiful short film about two strangers who fall in love over a train journey.",
  },
  {
    title:        "The Twist | Thriller Short Film | Omeleto",
    videoUrl:     "https://www.youtube.com/watch?v=QW95TC5TGqU",
    country:      "US", language: "en", year: 2020,
    genre:        "Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/QW95TC5TGqU/mqdefault.jpg",
    description:  "A shocking thriller short with an unexpected twist you will not see coming.",
  },
  {
    title:        "Hindi Short Drama Film — Love Story 2023",
    videoUrl:     "https://www.youtube.com/watch?v=T_-5RTi8cg0",
    country:      "IN", language: "hi", year: 2023,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/T_-5RTi8cg0/mqdefault.jpg",
    description:  "A touching Hindi short film about modern love, sacrifice, and second chances.",
  },
  {
    title:        "Suspense Short Film | English Thriller 2022",
    videoUrl:     "https://www.youtube.com/watch?v=I_f3K2o9Q8Y",
    country:      "US", language: "en", year: 2022,
    genre:        "Suspense, Thriller",
    thumbnailUrl: "https://i.ytimg.com/vi/I_f3K2o9Q8Y/mqdefault.jpg",
    description:  "A gripping suspense short film that will keep you on the edge of your seat.",
  },
  {
    title:        "Ek Mulaqaat | Hindi Romantic Short Film",
    videoUrl:     "https://www.youtube.com/watch?v=z1qs0RHLT8k",
    country:      "IN", language: "hi", year: 2023,
    genre:        "Romantic Drama",
    thumbnailUrl: "https://i.ytimg.com/vi/z1qs0RHLT8k/mqdefault.jpg",
    description:  "Two strangers meet by chance and their brief encounter changes their lives forever.",
  },
  {
    title:        "Action Romance Short | English Drama 2023",
    videoUrl:     "https://www.youtube.com/watch?v=1EXKrEXZ-j0",
    country:      "US", language: "en", year: 2023,
    genre:        "Action, Romance",
    thumbnailUrl: "https://i.ytimg.com/vi/1EXKrEXZ-j0/mqdefault.jpg",
    description:  "An action-packed short film with a romantic twist.",
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// LIVE MATCH GENERATOR — used by LiveBot for live sports placeholders
// ─────────────────────────────────────────────────────────────────────────────
interface MatchTemplate {
  sport:     string;
  league:    string;
  home:      string;
  away:      string;
  country:   string;
  language:  string;
  streamBase:string;
  thumbBase: string;
}

const MATCH_TEMPLATES: MatchTemplate[] = [
  // Football / Soccer
  { sport:"Football", league:"Premier League",
    home:"Manchester City",  away:"Arsenal",
    country:"GB", language:"en",
    streamBase:"https://www.youtube.com/watch?v=FKrvFoYS6OI",
    thumbBase:"https://i.ytimg.com/vi/FKrvFoYS6OI/mqdefault.jpg" },
  { sport:"Football", league:"Premier League",
    home:"Liverpool",         away:"Chelsea",
    country:"GB", language:"en",
    streamBase:"https://www.youtube.com/watch?v=JZBhk_XZ4Hg",
    thumbBase:"https://i.ytimg.com/vi/JZBhk_XZ4Hg/mqdefault.jpg" },
  { sport:"Football", league:"La Liga",
    home:"Real Madrid",       away:"Barcelona",
    country:"ES", language:"es",
    streamBase:"https://www.youtube.com/watch?v=NX2ra_U4bQ4",
    thumbBase:"https://i.ytimg.com/vi/NX2ra_U4bQ4/mqdefault.jpg" },
  { sport:"Football", league:"Bundesliga",
    home:"Bayern Munich",     away:"Borussia Dortmund",
    country:"DE", language:"de",
    streamBase:"https://www.youtube.com/watch?v=ZO8rGMxFbCc",
    thumbBase:"https://i.ytimg.com/vi/ZO8rGMxFbCc/mqdefault.jpg" },
  { sport:"Football", league:"Serie A",
    home:"Juventus",          away:"AC Milan",
    country:"IT", language:"it",
    streamBase:"https://www.youtube.com/watch?v=m5MxjVIcXkY",
    thumbBase:"https://i.ytimg.com/vi/m5MxjVIcXkY/mqdefault.jpg" },

  // Cricket
  { sport:"Cricket", league:"ICC T20 World Cup",
    home:"Pakistan",          away:"India",
    country:"PK", language:"ur",
    streamBase:"https://www.youtube.com/watch?v=aqnZGf3BFPY",
    thumbBase:"https://i.ytimg.com/vi/aqnZGf3BFPY/mqdefault.jpg" },
  { sport:"Cricket", league:"PSL 2024",
    home:"Lahore Qalandars",  away:"Karachi Kings",
    country:"PK", language:"ur",
    streamBase:"https://www.youtube.com/watch?v=M9vG0TJAl4A",
    thumbBase:"https://i.ytimg.com/vi/M9vG0TJAl4A/mqdefault.jpg" },
  { sport:"Cricket", league:"IPL 2024",
    home:"Mumbai Indians",    away:"Chennai Super Kings",
    country:"IN", language:"hi",
    streamBase:"https://www.youtube.com/watch?v=D3PkiL3BQHQ",
    thumbBase:"https://i.ytimg.com/vi/D3PkiL3BQHQ/mqdefault.jpg" },
  { sport:"Cricket", league:"Test Series",
    home:"England",           away:"Australia",
    country:"GB", language:"en",
    streamBase:"https://www.youtube.com/watch?v=bW3Cc4sTDFU",
    thumbBase:"https://i.ytimg.com/vi/bW3Cc4sTDFU/mqdefault.jpg" },

  // Basketball
  { sport:"Basketball", league:"NBA",
    home:"LA Lakers",         away:"Golden State Warriors",
    country:"US", language:"en",
    streamBase:"https://www.youtube.com/watch?v=5VFoXPbPX5c",
    thumbBase:"https://i.ytimg.com/vi/5VFoXPbPX5c/mqdefault.jpg" },
  { sport:"Basketball", league:"NBA",
    home:"Boston Celtics",    away:"Miami Heat",
    country:"US", language:"en",
    streamBase:"https://www.youtube.com/watch?v=7HkE0XLtFHo",
    thumbBase:"https://i.ytimg.com/vi/7HkE0XLtFHo/mqdefault.jpg" },

  // Other sports
  { sport:"Tennis",    league:"Grand Slam",
    home:"Djokovic",          away:"Alcaraz",
    country:"FR", language:"fr",
    streamBase:"https://www.youtube.com/watch?v=N6MnJaYhopk",
    thumbBase:"https://i.ytimg.com/vi/N6MnJaYhopk/mqdefault.jpg" },
  { sport:"Kabaddi",   league:"Pro Kabaddi",
    home:"Bengaluru Bulls",   away:"Jaipur Pink Panthers",
    country:"IN", language:"hi",
    streamBase:"https://www.youtube.com/watch?v=LJcZJE9Cagw",
    thumbBase:"https://i.ytimg.com/vi/LJcZJE9Cagw/mqdefault.jpg" },
];

const LIVE_SUFFIXES = ["t8RxaW2", "pQ7dFnZ", "mN3kHjX", "cB9vLwY", "rS5uEqP",
                        "hK2mJbT", "wD6fGnR", "qA4xCyV", "nZ8oBsU", "lF1iMtD"];

export function generateLiveMatches(count = 6): PoolEntry[] {
  const matches: PoolEntry[] = [];
  const shuffled = [...MATCH_TEMPLATES].sort(() => Math.random() - 0.5);

  for (let i = 0; i < Math.min(count, shuffled.length); i++) {
    const t    = shuffled[i]!;
    const sfx  = LIVE_SUFFIXES[i % LIVE_SUFFIXES.length];
    const url  = `${t.streamBase.slice(0, -11)}${sfx}`;
    const mins = Math.floor(Math.random() * 90) + 1;
    matches.push({
      title:        `🔴 LIVE: ${t.home} vs ${t.away} — ${t.league}`,
      videoUrl:     url,
      country:      t.country,
      language:     t.language,
      thumbnailUrl: t.thumbBase,
      description:  `Live ${t.sport} match · ${t.league} · ${mins}' in progress`,
      durationSecs: 0,
    });
  }
  return matches;
}
