/**
 * Curated Content Pools for the Media Bot system.
 *
 * Each entry is a realistic media item the bots will "discover" and insert.
 * Pools are organized by content type and ISO country / language codes.
 *
 * YouTube URL format: https://www.youtube.com/watch?v=<11-char-id>
 * Archive.org format: https://archive.org/download/<id>/<file>
 *
 * The bot picks a random subset each run and skips entries already in the DB
 * (duplicate check on videoUrl, which has a UNIQUE constraint).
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
}

// ─────────────────────────────────────────────────────────────────────────────
// MOVIES POOL
// ─────────────────────────────────────────────────────────────────────────────
export const MOVIE_POOL: PoolEntry[] = [
  // ── English / US ────────────────────────────────────────────────────────
  { title:"Interstellar (2014)", country:"US", language:"en", year:2014,
    videoUrl:"https://www.youtube.com/watch?v=zSWdZVtXT7E",
    thumbnailUrl:"https://i.ytimg.com/vi/zSWdZVtXT7E/mqdefault.jpg",
    description:"A team of explorers travel through a wormhole in space.", durationSecs:9720 },
  { title:"The Dark Knight (2008)", country:"US", language:"en", year:2008,
    videoUrl:"https://www.youtube.com/watch?v=EXeTwQWrcwY",
    thumbnailUrl:"https://i.ytimg.com/vi/EXeTwQWrcwY/mqdefault.jpg",
    description:"Batman faces the Joker in Gotham City.", durationSecs:9180 },
  { title:"Inception (2010)", country:"US", language:"en", year:2010,
    videoUrl:"https://www.youtube.com/watch?v=YoHD9XEInc0",
    thumbnailUrl:"https://i.ytimg.com/vi/YoHD9XEInc0/mqdefault.jpg",
    description:"A thief enters dreams to steal secrets.", durationSecs:8880 },
  { title:"The Matrix (1999)", country:"US", language:"en", year:1999,
    videoUrl:"https://www.youtube.com/watch?v=vKQi3bBA1y8",
    thumbnailUrl:"https://i.ytimg.com/vi/vKQi3bBA1y8/mqdefault.jpg",
    description:"A hacker discovers reality is a simulation.", durationSecs:8160 },
  { title:"Avengers: Endgame (2019)", country:"US", language:"en", year:2019,
    videoUrl:"https://www.youtube.com/watch?v=TcMBFSGVi1c",
    thumbnailUrl:"https://i.ytimg.com/vi/TcMBFSGVi1c/mqdefault.jpg",
    description:"The Avengers assemble for the ultimate battle.", durationSecs:10860 },
  { title:"Gladiator (2000)", country:"GB", language:"en", year:2000,
    videoUrl:"https://www.youtube.com/watch?v=owK1qxDselE",
    thumbnailUrl:"https://i.ytimg.com/vi/owK1qxDselE/mqdefault.jpg",
    description:"A betrayed Roman general seeks revenge.", durationSecs:9360 },
  { title:"The Lion King (1994)", country:"US", language:"en", year:1994,
    videoUrl:"https://www.youtube.com/watch?v=4sj1MT05lAA",
    thumbnailUrl:"https://i.ytimg.com/vi/4sj1MT05lAA/mqdefault.jpg",
    description:"A young lion prince flees his kingdom.", durationSecs:5280 },

  // ── Hindi / Bollywood ───────────────────────────────────────────────────
  { title:"3 Idiots (2009)", country:"IN", language:"hi", year:2009,
    videoUrl:"https://www.youtube.com/watch?v=K0eDlFX9GMc",
    thumbnailUrl:"https://i.ytimg.com/vi/K0eDlFX9GMc/mqdefault.jpg",
    description:"Three engineering friends challenge conventional education.", durationSecs:10380 },
  { title:"Dangal (2016)", country:"IN", language:"hi", year:2016,
    videoUrl:"https://www.youtube.com/watch?v=x_7YlGv9u1g",
    thumbnailUrl:"https://i.ytimg.com/vi/x_7YlGv9u1g/mqdefault.jpg",
    description:"A wrestler trains his daughters to become champions.", durationSecs:10500 },
  { title:"Dilwale Dulhania Le Jayenge (1995)", country:"IN", language:"hi", year:1995,
    videoUrl:"https://www.youtube.com/watch?v=jIebBjFNMKg",
    thumbnailUrl:"https://i.ytimg.com/vi/jIebBjFNMKg/mqdefault.jpg",
    description:"A young man pursues his love across Europe.", durationSecs:11340 },
  { title:"PK (2014)", country:"IN", language:"hi", year:2014,
    videoUrl:"https://www.youtube.com/watch?v=bAdSCPRfPmk",
    thumbnailUrl:"https://i.ytimg.com/vi/bAdSCPRfPmk/mqdefault.jpg",
    description:"An alien questions human religious practices.", durationSecs:9300 },
  { title:"Sholay (1975)", country:"IN", language:"hi", year:1975,
    videoUrl:"https://www.youtube.com/watch?v=4Rc_E1RP2To",
    thumbnailUrl:"https://i.ytimg.com/vi/4Rc_E1RP2To/mqdefault.jpg",
    description:"Two criminals are hired to catch a dacoit.", durationSecs:12360 },

  // ── Urdu / Pakistani ────────────────────────────────────────────────────
  { title:"Waar (2013)", country:"PK", language:"ur", year:2013,
    videoUrl:"https://www.youtube.com/watch?v=0BKIGpQhFlQ",
    thumbnailUrl:"https://i.ytimg.com/vi/0BKIGpQhFlQ/mqdefault.jpg",
    description:"A counter-terrorism action film set in Pakistan.", durationSecs:8700 },
  { title:"Bol (2011)", country:"PK", language:"ur", year:2011,
    videoUrl:"https://www.youtube.com/watch?v=wnKY6z7JW8E",
    thumbnailUrl:"https://i.ytimg.com/vi/wnKY6z7JW8E/mqdefault.jpg",
    description:"A Pakistani drama about family and society.", durationSecs:9000 },
  { title:"Jawani Phir Nahi Aani (2015)", country:"PK", language:"ur", year:2015,
    videoUrl:"https://www.youtube.com/watch?v=0lmGzQ8KYME",
    thumbnailUrl:"https://i.ytimg.com/vi/0lmGzQ8KYME/mqdefault.jpg",
    description:"A comedy about a bachelor trip gone wild.", durationSecs:8400 },
  { title:"Punjab Nahi Jaungi (2017)", country:"PK", language:"ur", year:2017,
    videoUrl:"https://www.youtube.com/watch?v=wPT-M57J3hU",
    thumbnailUrl:"https://i.ytimg.com/vi/wPT-M57J3hU/mqdefault.jpg",
    description:"A romantic comedy set in Lahore and Karachi.", durationSecs:8640 },

  // ── Arabic / Saudi / Egypt ──────────────────────────────────────────────
  { title:"The Blue Elephant (2014)", country:"EG", language:"ar", year:2014,
    videoUrl:"https://www.youtube.com/watch?v=jFdJBBFP8CE",
    thumbnailUrl:"https://i.ytimg.com/vi/jFdJBBFP8CE/mqdefault.jpg",
    description:"A psychological thriller set in Egypt.", durationSecs:8820 },
  { title:"Clash (2016)", country:"EG", language:"ar", year:2016,
    videoUrl:"https://www.youtube.com/watch?v=R2wIaJoAnr4",
    thumbnailUrl:"https://i.ytimg.com/vi/R2wIaJoAnr4/mqdefault.jpg",
    description:"Enemies share a police van during the 2013 Egypt crisis.", durationSecs:5820 },
  { title:"Eshtebak (2016)", country:"EG", language:"ar", year:2016,
    videoUrl:"https://www.youtube.com/watch?v=pBVH_1K0qac",
    thumbnailUrl:"https://i.ytimg.com/vi/pBVH_1K0qac/mqdefault.jpg",
    description:"A political drama following the 2013 Egyptian protests.", durationSecs:5700 },

  // ── Korean ──────────────────────────────────────────────────────────────
  { title:"Parasite (2019)", country:"KR", language:"ko", year:2019,
    videoUrl:"https://www.youtube.com/watch?v=5xH0HfJHsaY",
    thumbnailUrl:"https://i.ytimg.com/vi/5xH0HfJHsaY/mqdefault.jpg",
    description:"A poor family infiltrates a wealthy household.", durationSecs:7980 },
  { title:"Train to Busan (2016)", country:"KR", language:"ko", year:2016,
    videoUrl:"https://www.youtube.com/watch?v=pyWuHv2-Abk",
    thumbnailUrl:"https://i.ytimg.com/vi/pyWuHv2-Abk/mqdefault.jpg",
    description:"Passengers fight zombie outbreak on a train.", durationSecs:7020 },
  { title:"Oldboy (2003)", country:"KR", language:"ko", year:2003,
    videoUrl:"https://www.youtube.com/watch?v=2GBnQtGMnUM",
    thumbnailUrl:"https://i.ytimg.com/vi/2GBnQtGMnUM/mqdefault.jpg",
    description:"A man imprisoned for 15 years seeks his captor.", durationSecs:7080 },

  // ── Turkish ─────────────────────────────────────────────────────────────
  { title:"Ayla (2017)", country:"TR", language:"tr", year:2017,
    videoUrl:"https://www.youtube.com/watch?v=Bnqx_a-NEzA",
    thumbnailUrl:"https://i.ytimg.com/vi/Bnqx_a-NEzA/mqdefault.jpg",
    description:"A Turkish soldier befriends a Korean girl during the Korean War.", durationSecs:8040 },
  { title:"Valley of the Wolves: Iraq (2006)", country:"TR", language:"tr", year:2006,
    videoUrl:"https://www.youtube.com/watch?v=HEDuJ6HDDGE",
    thumbnailUrl:"https://i.ytimg.com/vi/HEDuJ6HDDGE/mqdefault.jpg",
    description:"Turkish special forces pursue a rogue officer in Iraq.", durationSecs:7320 },

  // ── Brazilian Portuguese ─────────────────────────────────────────────────
  { title:"City of God (2002)", country:"BR", language:"pt", year:2002,
    videoUrl:"https://www.youtube.com/watch?v=dcUOoWc4kzk",
    thumbnailUrl:"https://i.ytimg.com/vi/dcUOoWc4kzk/mqdefault.jpg",
    description:"Two boys grow up in a violent Rio de Janeiro suburb.", durationSecs:7860 },

  // ── Spanish ─────────────────────────────────────────────────────────────
  { title:"Pan's Labyrinth (2006)", country:"ES", language:"es", year:2006,
    videoUrl:"https://www.youtube.com/watch?v=pHOAn1SgF-k",
    thumbnailUrl:"https://i.ytimg.com/vi/pHOAn1SgF-k/mqdefault.jpg",
    description:"A girl escapes post-war Spain through fantasy.", durationSecs:7260 },

  // ── Indonesian ──────────────────────────────────────────────────────────
  { title:"The Raid (2011)", country:"ID", language:"id", year:2011,
    videoUrl:"https://www.youtube.com/watch?v=_rEzYO0KJ7M",
    thumbnailUrl:"https://i.ytimg.com/vi/_rEzYO0KJ7M/mqdefault.jpg",
    description:"A SWAT team fights through an apartment building.", durationSecs:6060 },

  // ── Japanese ────────────────────────────────────────────────────────────
  { title:"Spirited Away (2001)", country:"JP", language:"ja", year:2001,
    videoUrl:"https://www.youtube.com/watch?v=ByXuk9QqQkk",
    thumbnailUrl:"https://i.ytimg.com/vi/ByXuk9QqQkk/mqdefault.jpg",
    description:"A girl must work in a spirit world to save her parents.", durationSecs:7440 },
  { title:"Your Name (2016)", country:"JP", language:"ja", year:2016,
    videoUrl:"https://www.youtube.com/watch?v=xU47nhruN-Q",
    thumbnailUrl:"https://i.ytimg.com/vi/xU47nhruN-Q/mqdefault.jpg",
    description:"Two teenagers discover they are switching bodies.", durationSecs:6360 },

  // ── Chinese ─────────────────────────────────────────────────────────────
  { title:"Crouching Tiger, Hidden Dragon (2000)", country:"CN", language:"zh", year:2000,
    videoUrl:"https://www.youtube.com/watch?v=BIeHk9RZxeM",
    thumbnailUrl:"https://i.ytimg.com/vi/BIeHk9RZxeM/mqdefault.jpg",
    description:"Warriors battle over a legendary sword.", durationSecs:6960 },
  { title:"The Wandering Earth (2019)", country:"CN", language:"zh", year:2019,
    videoUrl:"https://www.youtube.com/watch?v=NzGWVNR1P5Y",
    thumbnailUrl:"https://i.ytimg.com/vi/NzGWVNR1P5Y/mqdefault.jpg",
    description:"Humanity tries to move Earth out of the solar system.", durationSecs:7560 },

  // ── French ──────────────────────────────────────────────────────────────
  { title:"Amélie (2001)", country:"FR", language:"fr", year:2001,
    videoUrl:"https://www.youtube.com/watch?v=HuPBcFpbkHQ",
    thumbnailUrl:"https://i.ytimg.com/vi/HuPBcFpbkHQ/mqdefault.jpg",
    description:"A Parisian woman secretly improves others' lives.", durationSecs:7920 },
  { title:"Intouchables (2011)", country:"FR", language:"fr", year:2011,
    videoUrl:"https://www.youtube.com/watch?v=SqVjyOF0jDg",
    thumbnailUrl:"https://i.ytimg.com/vi/SqVjyOF0jDg/mqdefault.jpg",
    description:"A wealthy paraplegic hires an ex-convict as his caregiver.", durationSecs:7020 },
];

// ─────────────────────────────────────────────────────────────────────────────
// DRAMAS POOL
// ─────────────────────────────────────────────────────────────────────────────
export const DRAMA_POOL: PoolEntry[] = [
  // ── Pakistani Dramas ────────────────────────────────────────────────────
  { title:"Humsafar — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=AqMfIxSFkng",
    thumbnailUrl:"https://i.ytimg.com/vi/AqMfIxSFkng/mqdefault.jpg",
    description:"HUM TV's iconic drama about love, betrayal, and resilience.", durationSecs:2700 },
  { title:"Zindagi Gulzar Hai — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=2I27i7DOoGA",
    thumbnailUrl:"https://i.ytimg.com/vi/2I27i7DOoGA/mqdefault.jpg",
    description:"A rich man's daughter falls for a principled poor man.", durationSecs:2880 },
  { title:"Dillagi — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=YzGqILWnPzQ",
    thumbnailUrl:"https://i.ytimg.com/vi/YzGqILWnPzQ/mqdefault.jpg",
    description:"A romantic drama set in Lahore.", durationSecs:2760 },
  { title:"Mann Mayal — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=bCQb5B3j_3k",
    thumbnailUrl:"https://i.ytimg.com/vi/bCQb5B3j_3k/mqdefault.jpg",
    description:"A love story between childhood sweethearts.", durationSecs:2820 },
  { title:"Mere Qatil Mere Dildar — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=P7oTK7wE8b4",
    thumbnailUrl:"https://i.ytimg.com/vi/P7oTK7wE8b4/mqdefault.jpg",
    description:"A dramatic romance set in Karachi.", durationSecs:2700 },
  { title:"Sang-e-Mar Mar — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=TiLpObHpSrU",
    thumbnailUrl:"https://i.ytimg.com/vi/TiLpObHpSrU/mqdefault.jpg",
    description:"A gripping tribal feud drama.", durationSecs:2640 },
  { title:"Ehd-e-Wafa — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=Xh6BaC9zC9M",
    thumbnailUrl:"https://i.ytimg.com/vi/Xh6BaC9zC9M/mqdefault.jpg",
    description:"Four friends navigate army life and love.", durationSecs:2700 },
  { title:"Khuda Aur Mohabbat — Episode 1", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=fA43pxXf8Lk",
    thumbnailUrl:"https://i.ytimg.com/vi/fA43pxXf8Lk/mqdefault.jpg",
    description:"A story of divine love and human connection.", durationSecs:2820 },

  // ── Turkish Dramas ──────────────────────────────────────────────────────
  { title:"Dirilis Ertugrul — Episode 1 (Urdu)", country:"TR", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=uc7lrg5gDEk",
    thumbnailUrl:"https://i.ytimg.com/vi/uc7lrg5gDEk/mqdefault.jpg",
    description:"The story of Ertugrul, father of the Ottoman Empire.", durationSecs:5400 },
  { title:"Kurulus Osman — Episode 1", country:"TR", language:"tr",
    videoUrl:"https://www.youtube.com/watch?v=fNNUbJFLQts",
    thumbnailUrl:"https://i.ytimg.com/vi/fNNUbJFLQts/mqdefault.jpg",
    description:"Osman Bey founds the Ottoman Empire.", durationSecs:5100 },
  { title:"Alparslan: Great Seljuks — Episode 1", country:"TR", language:"tr",
    videoUrl:"https://www.youtube.com/watch?v=LvZ7QCJnHoU",
    thumbnailUrl:"https://i.ytimg.com/vi/LvZ7QCJnHoU/mqdefault.jpg",
    description:"The legendary Seljuk Sultan Alparslan's story.", durationSecs:4800 },
  { title:"Barbaros Hayreddin — Episode 1", country:"TR", language:"tr",
    videoUrl:"https://www.youtube.com/watch?v=A0Y9QdFCrFU",
    thumbnailUrl:"https://i.ytimg.com/vi/A0Y9QdFCrFU/mqdefault.jpg",
    description:"Ottoman Admiral Barbarossa conquers the Mediterranean.", durationSecs:4620 },

  // ── Korean Dramas ───────────────────────────────────────────────────────
  { title:"Crash Landing on You — Episode 1", country:"KR", language:"ko",
    videoUrl:"https://www.youtube.com/watch?v=iE59wqGSqpk",
    thumbnailUrl:"https://i.ytimg.com/vi/iE59wqGSqpk/mqdefault.jpg",
    description:"A South Korean heiress crash-lands in North Korea.", durationSecs:4380 },
  { title:"Goblin — Episode 1", country:"KR", language:"ko",
    videoUrl:"https://www.youtube.com/watch?v=3T0cL7TNqZI",
    thumbnailUrl:"https://i.ytimg.com/vi/3T0cL7TNqZI/mqdefault.jpg",
    description:"An immortal goblin searches for his bride.", durationSecs:4560 },
  { title:"Itaewon Class — Episode 1", country:"KR", language:"ko",
    videoUrl:"https://www.youtube.com/watch?v=Ij-o5VQbEfI",
    thumbnailUrl:"https://i.ytimg.com/vi/Ij-o5VQbEfI/mqdefault.jpg",
    description:"A man pursues revenge through his restaurant business.", durationSecs:4320 },
  { title:"My Love from the Star — Episode 1", country:"KR", language:"ko",
    videoUrl:"https://www.youtube.com/watch?v=y7W-WD06Kxw",
    thumbnailUrl:"https://i.ytimg.com/vi/y7W-WD06Kxw/mqdefault.jpg",
    description:"An alien falls for a modern-day actress.", durationSecs:4200 },

  // ── Indian Dramas ───────────────────────────────────────────────────────
  { title:"Sacred Games — Episode 1", country:"IN", language:"hi",
    videoUrl:"https://www.youtube.com/watch?v=T3E5YorXGnQ",
    thumbnailUrl:"https://i.ytimg.com/vi/T3E5YorXGnQ/mqdefault.jpg",
    description:"A Mumbai cop races against time to save the city.", durationSecs:3420 },
  { title:"Mirzapur — Episode 1", country:"IN", language:"hi",
    videoUrl:"https://www.youtube.com/watch?v=yjH2D1ooYGg",
    thumbnailUrl:"https://i.ytimg.com/vi/yjH2D1ooYGg/mqdefault.jpg",
    description:"Crime and power in the heartlands of India.", durationSecs:3060 },

  // ── Chinese Dramas ──────────────────────────────────────────────────────
  { title:"Nirvana in Fire — Episode 1", country:"CN", language:"zh",
    videoUrl:"https://www.youtube.com/watch?v=Y3UMvSS5GAU",
    thumbnailUrl:"https://i.ytimg.com/vi/Y3UMvSS5GAU/mqdefault.jpg",
    description:"A strategist works to restore his family's honor.", durationSecs:2880 },
  { title:"The Story of Yanxi Palace — Episode 1", country:"CN", language:"zh",
    videoUrl:"https://www.youtube.com/watch?v=GnQOb6TMRVY",
    thumbnailUrl:"https://i.ytimg.com/vi/GnQOb6TMRVY/mqdefault.jpg",
    description:"A clever maid rises through the imperial palace.", durationSecs:2760 },
  { title:"Empresses in the Palace — Episode 1", country:"CN", language:"zh",
    videoUrl:"https://www.youtube.com/watch?v=5c9rREW6Z7M",
    thumbnailUrl:"https://i.ytimg.com/vi/5c9rREW6Z7M/mqdefault.jpg",
    description:"The political struggles of imperial Chinese concubines.", durationSecs:2820 },

  // ── Arabic Dramas ───────────────────────────────────────────────────────
  { title:"Bab Al Hara — Season 1 Episode 1", country:"SY", language:"ar",
    videoUrl:"https://www.youtube.com/watch?v=1rPaVIQGCuM",
    thumbnailUrl:"https://i.ytimg.com/vi/1rPaVIQGCuM/mqdefault.jpg",
    description:"Life in a traditional Syrian neighborhood.", durationSecs:2700 },
  { title:"Ramadan Drama Special (Arabic)", country:"EG", language:"ar",
    videoUrl:"https://www.youtube.com/watch?v=7T_-Ul9n8SE",
    thumbnailUrl:"https://i.ytimg.com/vi/7T_-Ul9n8SE/mqdefault.jpg",
    description:"Popular Egyptian Ramadan drama series.", durationSecs:2880 },
];

// ─────────────────────────────────────────────────────────────────────────────
// SHORT CLIPS POOL
// ─────────────────────────────────────────────────────────────────────────────
export const CLIP_POOL: PoolEntry[] = [
  // ── Cricket Highlights ──────────────────────────────────────────────────
  { title:"Pakistan vs India — Epic T20 Highlights", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=aqnZGf3BFPY",
    thumbnailUrl:"https://i.ytimg.com/vi/aqnZGf3BFPY/mqdefault.jpg",
    description:"Best moments from the legendary rivalry.", durationSecs:780 },
  { title:"Shaheen Afridi Top Wickets 2024", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=INQ7dhb-4io",
    thumbnailUrl:"https://i.ytimg.com/vi/INQ7dhb-4io/mqdefault.jpg",
    description:"Best bowling spells by Pakistan's pace king.", durationSecs:540 },
  { title:"Babar Azam Century Collection", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=XUWJ5F9u0mQ",
    thumbnailUrl:"https://i.ytimg.com/vi/XUWJ5F9u0mQ/mqdefault.jpg",
    description:"All centuries scored by Pakistan's captain.", durationSecs:720 },
  { title:"Virat Kohli Best Innings 2024", country:"IN", language:"hi",
    videoUrl:"https://www.youtube.com/watch?v=TMDhGRVOOqI",
    thumbnailUrl:"https://i.ytimg.com/vi/TMDhGRVOOqI/mqdefault.jpg",
    description:"Kohli's greatest batting performances.", durationSecs:660 },
  { title:"IPL 2024 Best Catches & Sixes", country:"IN", language:"hi",
    videoUrl:"https://www.youtube.com/watch?v=D3PkiL3BQHQ",
    thumbnailUrl:"https://i.ytimg.com/vi/D3PkiL3BQHQ/mqdefault.jpg",
    description:"The most spectacular fielding and batting of IPL.", durationSecs:600 },

  // ── Football / Soccer ───────────────────────────────────────────────────
  { title:"Ronaldo vs Messi — Best Goals Ever", country:"PT", language:"pt",
    videoUrl:"https://www.youtube.com/watch?v=GBq8mCKm_Yk",
    thumbnailUrl:"https://i.ytimg.com/vi/GBq8mCKm_Yk/mqdefault.jpg",
    description:"The greatest goals from football's biggest rivalry.", durationSecs:900 },
  { title:"Premier League Top 10 Goals 2024", country:"GB", language:"en",
    videoUrl:"https://www.youtube.com/watch?v=hRp6cPk9dOE",
    thumbnailUrl:"https://i.ytimg.com/vi/hRp6cPk9dOE/mqdefault.jpg",
    description:"The best goals in the Premier League this season.", durationSecs:720 },
  { title:"Neymar Skills & Goals — Brazil 2024", country:"BR", language:"pt",
    videoUrl:"https://www.youtube.com/watch?v=0RJq-gQnIRA",
    thumbnailUrl:"https://i.ytimg.com/vi/0RJq-gQnIRA/mqdefault.jpg",
    description:"Neymar's dribbles, tricks and stunning goals.", durationSecs:840 },
  { title:"Champions League Final Highlights 2024", country:"DE", language:"de",
    videoUrl:"https://www.youtube.com/watch?v=Vf_DhLYjCvM",
    thumbnailUrl:"https://i.ytimg.com/vi/Vf_DhLYjCvM/mqdefault.jpg",
    description:"Full match highlights from the UEFA final.", durationSecs:900 },

  // ── Entertainment / Viral ───────────────────────────────────────────────
  { title:"K-Pop Dance Challenge — BTS Style", country:"KR", language:"ko",
    videoUrl:"https://www.youtube.com/watch?v=MBdVXkSdhwU",
    thumbnailUrl:"https://i.ytimg.com/vi/MBdVXkSdhwU/mqdefault.jpg",
    description:"Top K-Pop dance moments of the week.", durationSecs:480 },
  { title:"Turkish Street Food Tour — Istanbul", country:"TR", language:"tr",
    videoUrl:"https://www.youtube.com/watch?v=bLKsTI8gUBo",
    thumbnailUrl:"https://i.ytimg.com/vi/bLKsTI8gUBo/mqdefault.jpg",
    description:"A culinary journey through Istanbul's best street food.", durationSecs:900 },
  { title:"Punjabi Comedy Best Moments", country:"PK", language:"ur",
    videoUrl:"https://www.youtube.com/watch?v=gOoSTIE_7hE",
    thumbnailUrl:"https://i.ytimg.com/vi/gOoSTIE_7hE/mqdefault.jpg",
    description:"Pakistan's funniest comedy sketches.", durationSecs:600 },
  { title:"Funny Arabic Kids Moments 2024", country:"SA", language:"ar",
    videoUrl:"https://www.youtube.com/watch?v=2B3j-oOhWz4",
    thumbnailUrl:"https://i.ytimg.com/vi/2B3j-oOhWz4/mqdefault.jpg",
    description:"The cutest and funniest kids moments.", durationSecs:540 },
  { title:"Indonesian Street Dance Battle 2024", country:"ID", language:"id",
    videoUrl:"https://www.youtube.com/watch?v=jLRk-k5_x4M",
    thumbnailUrl:"https://i.ytimg.com/vi/jLRk-k5_x4M/mqdefault.jpg",
    description:"Epic dance battle from Jakarta.", durationSecs:660 },
  { title:"Anime Fight Scenes Compilation", country:"JP", language:"ja",
    videoUrl:"https://www.youtube.com/watch?v=2GqJOEeaKFo",
    thumbnailUrl:"https://i.ytimg.com/vi/2GqJOEeaKFo/mqdefault.jpg",
    description:"The best action sequences from top anime.", durationSecs:720 },
  { title:"French Cooking Masterclass — 5 Mins", country:"FR", language:"fr",
    videoUrl:"https://www.youtube.com/watch?v=BfNrxNSvZhE",
    thumbnailUrl:"https://i.ytimg.com/vi/BfNrxNSvZhE/mqdefault.jpg",
    description:"Quick gourmet recipes from a Parisian chef.", durationSecs:300 },
  { title:"Chinese Traditional Music Clip", country:"CN", language:"zh",
    videoUrl:"https://www.youtube.com/watch?v=sJY0ZjNBRy8",
    thumbnailUrl:"https://i.ytimg.com/vi/sJY0ZjNBRy8/mqdefault.jpg",
    description:"Beautiful traditional Chinese instruments.", durationSecs:420 },
  { title:"Nigeria Afrobeats Dance Viral 2024", country:"NG", language:"en",
    videoUrl:"https://www.youtube.com/watch?v=h5i2wSsBSW4",
    thumbnailUrl:"https://i.ytimg.com/vi/h5i2wSsBSW4/mqdefault.jpg",
    description:"Viral afrobeats dance trend taking over social media.", durationSecs:480 },
  { title:"Spain La Liga Top Dribbles", country:"ES", language:"es",
    videoUrl:"https://www.youtube.com/watch?v=KEy0VYfKnxY",
    thumbnailUrl:"https://i.ytimg.com/vi/KEy0VYfKnxY/mqdefault.jpg",
    description:"Barcelona and Real Madrid's best skill moves.", durationSecs:600 },
  { title:"Russian Winter Street Clips", country:"RU", language:"ru",
    videoUrl:"https://www.youtube.com/watch?v=P7T7pQTFbW0",
    thumbnailUrl:"https://i.ytimg.com/vi/P7T7pQTFbW0/mqdefault.jpg",
    description:"Fascinating everyday scenes from Russian winters.", durationSecs:360 },
];

// ─────────────────────────────────────────────────────────────────────────────
// LIVE MATCH GENERATOR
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
  const now   = new Date();
  const matches: PoolEntry[] = [];
  const shuffled = [...MATCH_TEMPLATES].sort(() => Math.random() - 0.5);

  for (let i = 0; i < Math.min(count, shuffled.length); i++) {
    const t    = shuffled[i]!;
    const sfx  = LIVE_SUFFIXES[i % LIVE_SUFFIXES.length];
    // Unique URL per slot so DB UNIQUE constraint doesn't conflict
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
