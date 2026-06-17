/**
 * Content Pools for the Media Bot system.
 *
 * MOVIE_POOL, DRAMA_POOL, CLIP_POOL are intentionally empty.
 * All non-live content is now sourced from Internet Archive (archive.org)
 * by the ArchiveBot (see archive-bot.ts + archive-fetcher.ts).
 *
 * generateLiveMatches() remains here to supply the LiveBot with
 * simulated live match placeholders.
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
// MOVIES POOL — empty; content served by ArchiveBot (archive.org public domain)
// ─────────────────────────────────────────────────────────────────────────────
export const MOVIE_POOL: PoolEntry[] = [];

// ─────────────────────────────────────────────────────────────────────────────
// DRAMAS POOL — empty; content served by ArchiveBot (archive.org public domain)
// ─────────────────────────────────────────────────────────────────────────────
export const DRAMA_POOL: PoolEntry[] = [];

// ─────────────────────────────────────────────────────────────────────────────
// SHORT CLIPS POOL — empty; content served by ArchiveBot (archive.org public domain)
// ─────────────────────────────────────────────────────────────────────────────
export const CLIP_POOL: PoolEntry[] = [];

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
