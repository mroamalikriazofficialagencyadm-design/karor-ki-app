/**
 * match3.tsx — Candy Crush-style match-3 puzzle game
 *
 * 8×8 grid · 6 gem colors · click-to-swap adjacent gems
 * Cascading matches · gravity drop · score + level system
 */

import { useState, useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

const COLS = 8;
const ROWS = 8;
const GEM_COUNT = 6;

const GEMS = [
  { bg: "bg-red-500",    glow: "shadow-red-500/60",    emoji: "🔴" },
  { bg: "bg-blue-500",   glow: "shadow-blue-500/60",   emoji: "🔵" },
  { bg: "bg-green-500",  glow: "shadow-green-500/60",  emoji: "🟢" },
  { bg: "bg-yellow-400", glow: "shadow-yellow-400/60", emoji: "🟡" },
  { bg: "bg-purple-500", glow: "shadow-purple-500/60", emoji: "🟣" },
  { bg: "bg-orange-500", glow: "shadow-orange-500/60", emoji: "🟠" },
];

type Grid = number[][];   // -1 = empty, 0-5 = gem type

// ── Grid helpers ──────────────────────────────────────────────────────────────

function randGem() { return Math.floor(Math.random() * GEM_COUNT); }

function makeGrid(): Grid {
  const g: Grid = [];
  for (let r = 0; r < ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < COLS; c++) {
      let gem = randGem();
      // Avoid starting matches
      while (
        (c >= 2 && row[c-1] === gem && row[c-2] === gem) ||
        (r >= 2 && g[r-1]?.[c] === gem && g[r-2]?.[c] === gem)
      ) gem = randGem();
      row.push(gem);
    }
    g.push(row);
  }
  return g;
}

function findMatches(g: Grid): Set<string> {
  const hits = new Set<string>();
  // Horizontal
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS - 2; c++) {
      if (g[r][c] < 0) continue;
      if (g[r][c] === g[r][c+1] && g[r][c] === g[r][c+2]) {
        let len = 3;
        while (c + len < COLS && g[r][c+len] === g[r][c]) len++;
        for (let i = 0; i < len; i++) hits.add(`${r},${c+i}`);
      }
    }
  }
  // Vertical
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS - 2; r++) {
      if (g[r][c] < 0) continue;
      if (g[r][c] === g[r+1][c] && g[r][c] === g[r+2][c]) {
        let len = 3;
        while (r + len < ROWS && g[r+len][c] === g[r][c]) len++;
        for (let i = 0; i < len; i++) hits.add(`${r+i},${c}`);
      }
    }
  }
  return hits;
}

function clearAndDrop(g: Grid, matches: Set<string>): Grid {
  // Clear matched cells
  const cleared = g.map((row, r) => row.map((gem, c) => matches.has(`${r},${c}`) ? -1 : gem));
  // Gravity: compact each column downward
  const result: Grid = Array.from({length: ROWS}, () => Array(COLS).fill(-1));
  for (let c = 0; c < COLS; c++) {
    const gems: number[] = [];
    for (let r = ROWS - 1; r >= 0; r--) if (cleared[r][c] >= 0) gems.push(cleared[r][c]);
    for (let r = ROWS - 1; r >= 0; r--) result[r][c] = gems.length > 0 ? gems.shift()! : randGem();
  }
  return result;
}

function swap(g: Grid, r1: number, c1: number, r2: number, c2: number): Grid {
  const n = g.map(row => [...row]);
  [n[r1][c1], n[r2][c2]] = [n[r2][c2], n[r1][c1]];
  return n;
}

// ── Component ─────────────────────────────────────────────────────────────────

type M3Phase = 'idle' | 'cascade';

export function Match3() {
  const [grid,     setGrid]     = useState<Grid>(makeGrid);
  const [sel,      setSel]      = useState<[number,number] | null>(null);
  const [score,    setScore]    = useState(0);
  const [level,    setLevel]    = useState(1);
  const [target,   setTarget]   = useState(300);
  const [phase,    setPhase]    = useState<M3Phase>('idle');
  const [cascade,  setCascade]  = useState(0);
  const [popping,  setPopping]  = useState<Set<string>>(new Set());
  const [levelUp,  setLevelUp]  = useState(false);

  // Cascade effect: detect → pop → drop → repeat
  useEffect(() => {
    if (phase !== 'cascade') return;

    const matches = findMatches(grid);
    if (matches.size === 0) {
      setPhase('idle');
      setSel(null);
      setCascade(0);
      return;
    }

    // Show popping animation
    setPopping(matches);
    const pts = matches.size * 10 * (cascade + 1);

    const t = setTimeout(() => {
      setPopping(new Set());
      const next = clearAndDrop(grid, matches);
      setGrid(next);
      setScore(s => {
        const ns = s + pts;
        if (ns >= target) {
          setLevel(l => l + 1);
          setTarget(prev => prev + 300);
          setLevelUp(true);
          setTimeout(() => setLevelUp(false), 2200);
        }
        return ns;
      });
      setCascade(n => n + 1);
      // effect re-runs because grid changed while phase===cascade
    }, 350);

    return () => clearTimeout(t);
  }, [phase, grid]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleCell(r: number, c: number) {
    if (phase !== 'idle') return;

    if (!sel) {
      setSel([r, c]);
      return;
    }

    const [sr, sc] = sel;
    if (sr === r && sc === c) { setSel(null); return; }

    const adjacent = (Math.abs(r-sr) === 1 && c === sc) || (r === sr && Math.abs(c-sc) === 1);
    if (!adjacent) { setSel([r, c]); return; }

    // Try the swap
    const swapped = swap(grid, sr, sc, r, c);
    if (findMatches(swapped).size === 0) {
      // Invalid — flash then revert
      setGrid(swapped);
      setSel(null);
      setTimeout(() => setGrid(grid), 280);
      return;
    }

    setGrid(swapped);
    setSel(null);
    setPhase('cascade');
  }

  function newGame() {
    setGrid(makeGrid()); setScore(0); setLevel(1);
    setTarget(300); setPhase('idle'); setSel(null); setCascade(0);
  }

  const pct = Math.min(100, Math.round((score / target) * 100));

  return (
    <div className="flex flex-col items-center gap-4 select-none">
      {/* Header */}
      <div className="flex gap-6 text-sm text-white/50 w-full max-w-xs justify-between">
        <span>Level <b className="text-white">{level}</b></span>
        <span className="text-primary font-bold">{score} pts</span>
        <span>Target <b className="text-white/70">{target}</b></span>
      </div>

      {/* Progress */}
      <div className="w-full max-w-xs bg-white/8 rounded-full h-2 overflow-hidden">
        <div className="bg-primary h-full rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>

      {/* Level-up banner */}
      {levelUp && (
        <div className="text-primary font-bold text-base animate-pulse">🎉 Level {level}! Keep going!</div>
      )}

      {/* Instructions */}
      {score === 0 && phase === 'idle' && !sel && (
        <p className="text-white/30 text-xs">Tap a gem, then tap an adjacent gem to swap</p>
      )}

      {/* Grid */}
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
        {grid.map((row, r) => row.map((gem, c) => {
          const key = `${r},${c}`;
          const isSel   = sel?.[0] === r && sel?.[1] === c;
          const isPop   = popping.has(key);
          const g = GEMS[gem] ?? GEMS[0];

          return (
            <button
              key={key}
              onClick={() => handleCell(r, c)}
              disabled={phase !== 'idle'}
              className={cn(
                "w-10 h-10 rounded-lg border border-white/15 transition-all duration-150",
                "flex items-center justify-center text-sm shadow-md",
                g.bg, g.glow,
                isSel  && "scale-110 ring-2 ring-white/70 z-10",
                isPop  && "scale-150 opacity-0 transition-none",
                phase === 'idle' && !isPop && "hover:scale-105 active:scale-95 cursor-pointer",
                phase !== 'idle' && "cursor-default",
              )}
            >
              {g.emoji}
            </button>
          );
        }))}
      </div>

      {/* Reset */}
      <button onClick={newGame}
        className="flex items-center gap-1.5 text-white/25 text-xs hover:text-white/55 transition-colors mt-1">
        <RotateCcw className="w-3 h-3" /> New Game
      </button>
    </div>
  );
}
