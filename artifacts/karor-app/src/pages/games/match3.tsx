/**
 * match3.tsx — Candy Crush-style match-3 puzzle
 *
 * Visually polished: CSS gradient candy pieces, glossy highlights,
 * moves counter, pink header, cascade matching, gravity drop.
 */

import { useState, useEffect, CSSProperties } from "react";
import { RotateCcw, Heart } from "lucide-react";
import { cn } from "@/lib/utils";

const COLS = 8;
const ROWS = 8;
const CANDY_COUNT = 6;
const MAX_MOVES = 30;

// ── Candy visual definitions ───────────────────────────────────────────────────

interface CandyDef {
  gradient:    string;
  border:      string;
  shadow:      string;
  borderRadius: string;
  clipPath?:   string;       // when set, box-shadow → filter:drop-shadow
  dropShadow?: string;       // used with clipPath shapes
  symbol?:     string;       // icon shown inside the candy
}

// Star polygon (5-point)
const STAR_PATH = 'polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)';
// Hexagon
const HEX_PATH  = 'polygon(25% 6%,75% 6%,100% 50%,75% 94%,25% 94%,0% 50%)';
// Diamond
const DIAM_PATH = 'polygon(50% 0%,100% 50%,50% 100%,0% 50%)';

const CANDIES: CandyDef[] = [
  // 0 – Red circle (cherry jelly ball)  ●
  {
    gradient:     'radial-gradient(ellipse at 36% 26%, #ff9999, #ff2020 52%, #8b0000)',
    border:       '#ff5555',
    shadow:       '0 4px 14px rgba(220,0,0,0.65)',
    borderRadius: '50%',
    symbol:       '❤',
  },
  // 1 – Orange squircle (caramel chew)  ■
  {
    gradient:     'radial-gradient(ellipse at 36% 26%, #ffd480, #ff8800 52%, #b85000)',
    border:       '#ff9900',
    shadow:       '0 4px 14px rgba(255,130,0,0.65)',
    borderRadius: '22%',
    symbol:       '★',
  },
  // 2 – Yellow star (lemon drop)  ★
  {
    gradient:     'radial-gradient(ellipse at 42% 30%, #ffff99, #ffe000 52%, #b88800)',
    border:       '#ffcc00',
    shadow:       '0 4px 14px rgba(255,200,0,0.65)',
    borderRadius: '0',
    clipPath:     STAR_PATH,
    dropShadow:   'drop-shadow(0 4px 8px rgba(200,160,0,0.7))',
  },
  // 3 – Green oval (mint drop)  ◆
  {
    gradient:     'radial-gradient(ellipse at 36% 26%, #99ff99, #00cc00 52%, #005500)',
    border:       '#22dd22',
    shadow:       '0 4px 14px rgba(0,180,0,0.65)',
    borderRadius: '50% 50% 50% 50% / 40% 40% 60% 60%',
    symbol:       '◆',
  },
  // 4 – Blue diamond (sapphire)  ◇
  {
    gradient:     'radial-gradient(ellipse at 40% 26%, #aaddff, #2266ff 52%, #001188)',
    border:       '#4488ff',
    shadow:       '0 4px 14px rgba(50,100,255,0.65)',
    borderRadius: '0',
    clipPath:     DIAM_PATH,
    dropShadow:   'drop-shadow(0 4px 8px rgba(30,80,255,0.7))',
  },
  // 5 – Purple hexagon (grape gem)  ⬡
  {
    gradient:     'radial-gradient(ellipse at 40% 28%, #ee99ff, #aa22dd 52%, #440088)',
    border:       '#cc44ff',
    shadow:       '0 4px 14px rgba(160,30,220,0.65)',
    borderRadius: '0',
    clipPath:     HEX_PATH,
    dropShadow:   'drop-shadow(0 4px 8px rgba(160,30,220,0.7))',
  },
];

// ── Grid logic ─────────────────────────────────────────────────────────────────

type Grid = number[][];

function randCandy() { return Math.floor(Math.random() * CANDY_COUNT); }

function makeGrid(): Grid {
  const g: Grid = [];
  for (let r = 0; r < ROWS; r++) {
    const row: number[] = [];
    for (let c = 0; c < COLS; c++) {
      let v = randCandy();
      while (
        (c >= 2 && row[c-1] === v && row[c-2] === v) ||
        (r >= 2 && g[r-1]?.[c] === v && g[r-2]?.[c] === v)
      ) v = randCandy();
      row.push(v);
    }
    g.push(row);
  }
  return g;
}

function findMatches(g: Grid): Set<string> {
  const hits = new Set<string>();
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
  const cleared = g.map((row, r) => row.map((v, c) => matches.has(`${r},${c}`) ? -1 : v));
  const result: Grid = Array.from({length: ROWS}, () => Array(COLS).fill(-1));
  for (let c = 0; c < COLS; c++) {
    const col: number[] = [];
    for (let r = ROWS - 1; r >= 0; r--) if (cleared[r][c] >= 0) col.push(cleared[r][c]);
    for (let r = ROWS - 1; r >= 0; r--) result[r][c] = col.length ? col.shift()! : randCandy();
  }
  return result;
}

function swap(g: Grid, r1: number, c1: number, r2: number, c2: number): Grid {
  const n = g.map(row => [...row]);
  [n[r1][c1], n[r2][c2]] = [n[r2][c2], n[r1][c1]];
  return n;
}

// ── Component ──────────────────────────────────────────────────────────────────

type Phase = 'idle' | 'cascade' | 'gameover' | 'won';

export function Match3() {
  const [grid,    setGrid]    = useState<Grid>(makeGrid);
  const [sel,     setSel]     = useState<[number,number] | null>(null);
  const [score,   setScore]   = useState(0);
  const [moves,   setMoves]   = useState(MAX_MOVES);
  const [level,   setLevel]   = useState(1);
  const [target,  setTarget]  = useState(500);
  const [phase,   setPhase]   = useState<Phase>('idle');
  const [cascade, setCascade] = useState(0);
  const [popping, setPopping] = useState<Set<string>>(new Set());
  const [flash,   setFlash]   = useState<string>('');

  // Cascade loop
  useEffect(() => {
    if (phase !== 'cascade') return;
    const matches = findMatches(grid);
    if (matches.size === 0) {
      setPhase('idle');
      setSel(null);
      setCascade(0);
      return;
    }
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
          setTarget(prev => Math.round(prev * 1.5));
          setFlash('🎉 Level Up!');
          setTimeout(() => setFlash(''), 2000);
        }
        return ns;
      });
      setCascade(n => n + 1);
    }, 380);
    return () => clearTimeout(t);
  }, [phase, grid]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleCell(r: number, c: number) {
    if (phase !== 'idle' || moves <= 0) return;
    if (!sel) { setSel([r, c]); return; }
    const [sr, sc] = sel;
    if (sr === r && sc === c) { setSel(null); return; }
    const adjacent = (Math.abs(r-sr) === 1 && c === sc) || (r === sr && Math.abs(c-sc) === 1);
    if (!adjacent) { setSel([r, c]); return; }

    const swapped = swap(grid, sr, sc, r, c);
    setSel(null);
    if (findMatches(swapped).size === 0) {
      // Animate invalid swap then revert
      setGrid(swapped);
      setTimeout(() => setGrid(g => swap(g, sr, sc, r, c)), 250);
      return;
    }
    const newMoves = moves - 1;
    setMoves(newMoves);
    setGrid(swapped);
    setPhase('cascade');
    if (newMoves <= 0) setTimeout(() => setPhase('gameover'), 1800);
  }

  function newGame() {
    setGrid(makeGrid()); setScore(0); setMoves(MAX_MOVES);
    setLevel(1); setTarget(500); setPhase('idle');
    setSel(null); setCascade(0); setFlash('');
  }

  const pct = Math.min(100, Math.round((score / target) * 100));
  const livesLeft = Math.max(0, Math.ceil(moves / 6));

  return (
    <div className="flex flex-col items-center select-none w-full" style={{ fontFamily: "'Segoe UI', sans-serif" }}>

      {/* ── Header ── */}
      <div className="w-full rounded-t-2xl px-4 pt-3 pb-3 flex items-center justify-between gap-3"
        style={{ background: 'linear-gradient(135deg, #ff6eb4 0%, #ff3d9a 50%, #cc1177 100%)' }}>
        <div className="text-center">
          <div className="text-white/70 text-[10px] font-bold uppercase tracking-wider">Level</div>
          <div className="text-white text-2xl font-black leading-none">{level}</div>
        </div>
        <div className="flex-1 flex flex-col items-center gap-1">
          {/* Star progress */}
          <div className="flex gap-1">
            {[0.33, 0.66, 1].map((t, i) => (
              <span key={i} className="text-lg" style={{ filter: pct >= t*100 ? 'none' : 'grayscale(1) opacity(0.4)' }}>⭐</span>
            ))}
          </div>
          <div className="w-full bg-pink-800/50 rounded-full h-2 overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500"
              style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #ffe066, #ffcc00)' }} />
          </div>
        </div>
        <div className="text-center">
          <div className="text-white/70 text-[10px] font-bold uppercase tracking-wider">Moves</div>
          <div className="text-white text-2xl font-black leading-none">{moves}</div>
        </div>
      </div>

      {/* Hearts row */}
      <div className="w-full flex justify-center gap-0.5 bg-pink-900/40 py-1.5">
        {Array.from({length: 5}).map((_,i) => (
          <Heart key={i} className="w-4 h-4" fill={i < livesLeft ? '#ff3d9a' : 'none'}
            stroke={i < livesLeft ? '#ff3d9a' : '#ffffff40'} />
        ))}
      </div>

      {/* Score */}
      <div className="w-full bg-pink-950/50 text-center py-1 text-pink-200 text-sm font-bold">
        {score.toLocaleString()} pts
      </div>

      {/* Flash banner */}
      {flash && (
        <div className="absolute z-20 pointer-events-none text-3xl font-black text-white drop-shadow-lg animate-bounce"
          style={{ textShadow: '0 2px 12px #ff3d9a' }}>
          {flash}
        </div>
      )}

      {/* ── Grid ── */}
      <div className="relative p-2 rounded-b-2xl"
        style={{ background: 'linear-gradient(180deg, #4ec8f5 0%, #82d9f0 100%)' }}>
        <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}>
          {grid.map((row, r) => row.map((candy, c) => {
            const key = `${r},${c}`;
            const isSel  = sel?.[0] === r && sel?.[1] === c;
            const isPop  = popping.has(key);
            const def    = CANDIES[candy] ?? CANDIES[0];

            const hasClip = !!def.clipPath;
            const cellStyle: CSSProperties = {
              background:   def.gradient,
              border:       hasClip ? 'none' : `2.5px solid ${def.border}`,
              boxShadow:    hasClip ? 'none'
                            : isSel ? `0 0 0 3px white, 0 0 0 5px ${def.border}, ${def.shadow}`
                            : isPop ? 'none' : def.shadow,
              filter:       hasClip
                            ? (isSel ? `drop-shadow(0 0 5px white) drop-shadow(0 0 8px ${def.border}) ${def.dropShadow ?? ''}`
                               : isPop ? 'none' : def.dropShadow)
                            : undefined,
              borderRadius: def.borderRadius,
              clipPath:     def.clipPath,
              width: 40, height: 40,
              position: 'relative',
              cursor: 'pointer',
              transition: isPop ? 'none' : 'transform 0.12s, box-shadow 0.12s, filter 0.12s',
              transform: isSel ? 'scale(1.18)' : isPop ? 'scale(1.5)' : 'scale(1)',
              opacity: isPop ? 0 : 1,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
              zIndex: isSel ? 10 : 1,
            };

            return (
              <div key={key} style={cellStyle} onClick={() => handleCell(r, c)}>
                {/* Top gloss highlight */}
                <div style={{
                  position: 'absolute', top: hasClip ? 6 : 4, left: hasClip ? 9 : 6,
                  width: hasClip ? 9 : 11, height: hasClip ? 5 : 6,
                  background: 'rgba(255,255,255,0.58)',
                  borderRadius: '50%',
                  pointerEvents: 'none',
                }} />
                {/* Symbol (for circle/squircle/oval types) */}
                {def.symbol && (
                  <span style={{
                    fontSize: 13,
                    lineHeight: 1,
                    color: 'rgba(255,255,255,0.88)',
                    textShadow: '0 1px 4px rgba(0,0,0,0.55)',
                    userSelect: 'none',
                    pointerEvents: 'none',
                    fontWeight: 'bold',
                    position: 'relative',
                    zIndex: 2,
                  }}>{def.symbol}</span>
                )}
              </div>
            );
          }))}
        </div>

        {/* Game Over overlay */}
        {(phase === 'gameover' || phase === 'won') && (
          <div className="absolute inset-0 rounded-b-2xl flex flex-col items-center justify-center gap-4"
            style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)' }}>
            <div className="text-5xl">{phase === 'won' ? '🏆' : '💔'}</div>
            <div className="text-white text-2xl font-black">
              {phase === 'won' ? 'You Won!' : 'Out of Moves!'}
            </div>
            <div className="text-pink-300 text-lg font-bold">{score.toLocaleString()} pts</div>
            <button onClick={newGame}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-white text-base active:scale-95 transition-all"
              style={{ background: 'linear-gradient(135deg, #ff6eb4, #cc1177)', boxShadow: '0 4px 16px rgba(255,60,160,0.5)' }}>
              <RotateCcw className="w-4 h-4" /> Play Again
            </button>
          </div>
        )}
      </div>

      {/* Reset link */}
      <button onClick={newGame}
        className="mt-3 flex items-center gap-1.5 text-white/25 text-xs hover:text-white/50 transition-colors">
        <RotateCcw className="w-3 h-3" /> New Game
      </button>
    </div>
  );
}
