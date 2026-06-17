/**
 * episode-detect.ts
 *
 * Client-side episode sequence detection from YouTube video titles.
 *
 * Detects patterns like:
 *   "Show Name Episode 5 ..."        → ep 5
 *   "Show Name EP 5 / EP5 ..."       → ep 5
 *   "Show Name S01E05 ..."           → s1 ep 5
 *   "Show Name Season 1 Episode 5"   → s1 ep 5
 *   "Show Name Part 5 / Part 05"     → ep 5 (treated as episode)
 *   "5. Episode Title"               → ep 5
 *
 * Usage:
 *   const info = detectEpisode(currentVideo.title);
 *   const next = findNextEpisode(currentVideo.title, relatedVideos);
 */

export interface EpisodeInfo {
  /** Series / show name with episode token stripped */
  seriesName: string;
  /** Episode number within the season (or part number) */
  episodeNum: number;
  /** Season number if found (e.g. from S01E05) */
  seasonNum?: number;
  /** Which regex pattern matched */
  pattern: string;
}

// Order matters — more specific patterns first
const PATTERNS: Array<{ re: RegExp; name: string }> = [
  { re: /\bS(\d{1,2})E(\d{1,3})\b/i,                         name: "SxEx"        },
  { re: /\bSeason\s*(\d+)\s*[,·\-–|]?\s*Ep(?:isode)?\.?\s*(\d+)/i, name: "Season+Ep"  },
  { re: /\bEp(?:isode)?\.?\s*(\d{1,4})\b/i,                  name: "Episode"     },
  { re: /\bEP\.?\s*(\d{1,4})\b/i,                            name: "EP"          },
  { re: /\bPart\.?\s*(\d{1,4})\b/i,                          name: "Part"        },
  { re: /\bNo\.?\s*(\d{1,4})\b/i,                            name: "No"          },
  { re: /^(\d{1,3})\.\s+/,                                    name: "NumDot"      },
  { re: /\s[-–]\s*(\d{1,3})\s*[-–]/,                         name: "DashNum"     },
  { re: /\|?\s*(\d{1,3})\s*\|/,                               name: "PipeNum"     },
];

/** Parse episode metadata from a video title. Returns null if no episode pattern found. */
export function detectEpisode(title: string): EpisodeInfo | null {
  if (!title) return null;

  for (const { re, name } of PATTERNS) {
    const m = title.match(re);
    if (!m) continue;

    const isSxEx   = name === "SxEx" || name === "Season+Ep";
    const seasonNum = isSxEx ? parseInt(m[1], 10) : undefined;
    const epNum     = isSxEx ? parseInt(m[2], 10) : parseInt(m[1], 10);

    if (isNaN(epNum) || epNum <= 0 || epNum > 9999) continue;

    const seriesName = title
      .replace(re, " ")
      .replace(/[-–|:·,]\s*$/, "")
      .replace(/\s{2,}/g, " ")
      .trim();

    return { seriesName, episodeNum: epNum, seasonNum, pattern: name };
  }
  return null;
}

/**
 * From a list of candidate videos, find the one that is most likely to be the
 * next episode (current episode number + 1, same series name).
 *
 * Scoring:
 *   +100  exact episode number match (current + 1)
 *   +50   same season (if applicable)
 *   +30   series name similarity (≥ 60% word overlap)
 *   +10   first item in list (recency bias)
 *
 * Returns null if candidates is empty.
 */
export function findNextEpisode<T extends { id: string; title: string }>(
  currentTitle: string,
  candidates: T[],
): T | null {
  if (!candidates.length) return null;

  const current = detectEpisode(currentTitle);
  if (!current) {
    // No episode pattern — just return the first related video
    return candidates[0];
  }

  const targetEp = current.episodeNum + 1;
  const currentWords = wordsOf(current.seriesName);

  let best: T | null = null;
  let bestScore       = -1;

  candidates.forEach((c, i) => {
    const info = detectEpisode(c.title);
    let score = 0;

    if (info) {
      if (info.episodeNum === targetEp)            score += 100;
      else if (info.episodeNum > current.episodeNum) score += 20;

      if (current.seasonNum !== undefined && info.seasonNum === current.seasonNum) score += 50;

      const overlap = wordOverlap(currentWords, wordsOf(info.seriesName));
      if (overlap >= 0.6) score += 30;
      else if (overlap >= 0.4) score += 15;
    }

    if (i === 0) score += 10;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  });

  return best;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function wordsOf(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length > 1);
}

function wordOverlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setA = new Set(a);
  const matches = b.filter(w => setA.has(w)).length;
  return matches / Math.max(a.length, b.length);
}
