/**
 * g2048.tsx — Classic 2048 number puzzle
 *
 * Slide tiles in 4 directions · merge same numbers · reach 2048!
 * Touch swipe + arrow keys supported. Pure React, zero deps.
 */

import { useState, useEffect, useCallback, useRef, CSSProperties } from "react";
import { RotateCcw } from "lucide-react";

const SIZE = 4;

type Grid = (number | 0)[][];

// ── Tile colors (matching original 2048 palette) ────────────────────────────

const TILE_STYLE: Record<number, { bg: string; color: string; fontSize: string }> = {
  0:    { bg: 'rgba(255,255,255,0.06)', color: 'transparent', fontSize: '28px' },
  2:    { bg: '#eee4da', color: '#776e65', fontSize: '28px' },
  4:    { bg: '#ede0c8', color: '#776e65', fontSize: '28px' },
  8:    { bg: '#f2b179', color: '#f9f6f2', fontSize: '28px' },
  16:   { bg: '#f59563', color: '#f9f6f2', fontSize: '26px' },
  32:   { bg: '#f67c5f', color: '#f9f6f2', fontSize: '26px' },
  64:   { bg: '#f65e3b', color: '#f9f6f2', fontSize: '26px' },
  128:  { bg: '#edcf72', color: '#f9f6f2', fontSize: '22px' },
  256:  { bg: '#edcc61', color: '#f9f6f2', fontSize: '22px' },
  512:  { bg: '#edc850', color: '#f9f6f2', fontSize: '22px' },
  1024: { bg: '#edc53f', color: '#f9f6f2', fontSize: '18px' },
  2048: { bg: '#edc22e', color: '#f9f6f2', fontSize: '18px' },
};

function tileStyle(val: number): { bg: string; color: string; fontSize: string } {
  return TILE_STYLE[val] ?? { bg: '#3c3a32', color: '#f9f6f2', fontSize: '16px' };
}

// ── Grid logic ─────────────────────────────────────────────────────────────

function emptyGrid(): Grid {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
}

function addRandom(g: Grid): Grid {
  const empty: [number, number][] = [];
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++)
      if (g[r][c] === 0) empty.push([r, c]);
  if (!empty.length) return g;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  const n = g.map(row => [...row]);
  n[r][c] = Math.random() < 0.85 ? 2 : 4;
  return n;
}

function startGrid(): Grid {
  return addRandom(addRandom(emptyGrid()));
}

/** Slide a single row left: compact + merge */
function slideRow(row: number[]): { result: number[]; score: number } {
  const tiles = row.filter(v => v !== 0);
  let score = 0;
  const merged: number[] = [];
  let i = 0;
  while (i < tiles.length) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      const val = tiles[i] * 2;
      merged.push(val);
      score += val;
      i += 2;
    } else {
      merged.push(tiles[i]);
      i++;
    }
  }
  while (merged.length < SIZE) merged.push(0);
  return { result: merged, score };
}

type Dir = 'up' | 'down' | 'left' | 'right';

function move(grid: Grid, dir: Dir): { grid: Grid; score: number; moved: boolean } {
  let totalScore = 0;
  let moved = false;

  // Rotate grid so we always slide left, then rotate back
  function rotateRight(g: Grid): Grid {
    return Array.from({ length: SIZE }, (_, r) =>
      Array.from({ length: SIZE }, (_, c) => g[SIZE - 1 - c][r])
    );
  }

  let g = grid.map(row => [...row]);
  let times = dir === 'left' ? 0 : dir === 'down' ? 1 : dir === 'right' ? 2 : 3;
  for (let i = 0; i < times; i++) g = rotateRight(g);

  // Slide each row left
  const result: Grid = g.map(row => {
    const orig = [...row];
    const { result: slid, score } = slideRow(row);
    totalScore += score;
    if (slid.some((v, i) => v !== orig[i])) moved = true;
    return slid;
  });

  // Rotate back
  let final = result;
  const back = (4 - times) % 4;
  for (let i = 0; i < back; i++) final = rotateRight(final);

  return { grid: final, score: totalScore, moved };
}

function hasWon(g: Grid) {
  return g.some(row => row.some(v => v >= 2048));
}

function hasMoves(g: Grid) {
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      if (g[r][c] === 0) return true;
      if (c + 1 < SIZE && g[r][c] === g[r][c + 1]) return true;
      if (r + 1 < SIZE && g[r][c] === g[r + 1][c]) return true;
    }
  return false;
}

// ── Component ──────────────────────────────────────────────────────────────

export function Game2048() {
  const [grid,      setGrid]      = useState<Grid>(startGrid);
  const [score,     setScore]     = useState(0);
  const [best,      setBest]      = useState(0);
  const [status,    setStatus]    = useState<'playing' | 'won' | 'over'>('playing');
  const [wonDismissed, setWonDismissed] = useState(false);

  // Touch tracking
  const touchStart = useRef<[number, number] | null>(null);

  const doMove = useCallback((dir: Dir) => {
    setGrid(prev => {
      const { grid: next, score: gained, moved } = move(prev, dir);
      if (!moved) return prev;
      const withNew = addRandom(next);
      setScore(s => {
        const ns = s + gained;
        setBest(b => Math.max(b, ns));
        return ns;
      });
      if (hasWon(withNew)) setStatus('won');
      else if (!hasMoves(withNew)) setStatus('over');
      return withNew;
    });
  }, []);

  // Keyboard
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const map: Record<string, Dir> = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right' };
      doMove(map[e.key]);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [doMove]);

  // Touch swipe
  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    touchStart.current = [t.clientX, t.clientY];
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (!touchStart.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.current[0];
    const dy = t.clientY - touchStart.current[1];
    touchStart.current = null;
    if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) doMove(dx > 0 ? 'right' : 'left');
    else doMove(dy > 0 ? 'down' : 'up');
  }

  function newGame() {
    setGrid(startGrid()); setScore(0); setStatus('playing'); setWonDismissed(false);
  }

  const GAP = 8;
  const CELL = 72;
  const BOARD = SIZE * CELL + (SIZE + 1) * GAP;

  return (
    <div className="flex flex-col items-center gap-4 select-none w-full" style={{ fontFamily: "'Segoe UI',sans-serif" }}>

      {/* Header */}
      <div className="w-full flex items-center justify-between px-1">
        <div>
          <div className="text-3xl font-black" style={{ color: '#776e65', letterSpacing: '-1px' }}>2048</div>
          <div className="text-xs text-white/35">Swipe or use arrow keys</div>
        </div>
        <div className="flex gap-2">
          {[{label:'SCORE',val:score},{label:'BEST',val:best}].map(({label,val})=>(
            <div key={label} className="text-center rounded-xl px-4 py-2" style={{ background: '#bbada0' }}>
              <div className="text-[10px] font-bold text-white/70 tracking-wider">{label}</div>
              <div className="text-white font-black text-lg leading-none">{val.toLocaleString()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Board */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="relative rounded-2xl"
        style={{
          width: BOARD, height: BOARD,
          background: '#bbada0',
          padding: GAP,
          display: 'grid',
          gridTemplateColumns: `repeat(${SIZE},${CELL}px)`,
          gridTemplateRows: `repeat(${SIZE},${CELL}px)`,
          gap: GAP,
          flexShrink: 0,
          boxShadow: '0 8px 32px rgba(0,0,0,0.35)',
          touchAction: 'none',
        }}
      >
        {grid.map((row, r) => row.map((val, c) => {
          const ts = tileStyle(val);
          const cellStyle: CSSProperties = {
            width: CELL, height: CELL,
            borderRadius: 8,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: ts.bg,
            color: ts.color,
            fontSize: ts.fontSize,
            fontWeight: 900,
            transition: 'background 0.1s',
            userSelect: 'none',
            boxShadow: val >= 8 ? '0 2px 8px rgba(0,0,0,0.2)' : 'none',
          };
          return <div key={`${r}-${c}`} style={cellStyle}>{val || ''}</div>;
        }))}

        {/* Overlays */}
        {(status === 'over' || (status === 'won' && !wonDismissed)) && (
          <div style={{
            position: 'absolute', inset: 0, borderRadius: 16,
            background: status === 'won' ? 'rgba(237,197,63,0.9)' : 'rgba(238,228,218,0.85)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: 12,
            zIndex: 10,
          }}>
            <div style={{ fontSize: 52, lineHeight: 1 }}>{status === 'won' ? '🏆' : '😔'}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: '#776e65' }}>
              {status === 'won' ? 'You reached 2048!' : 'Game Over!'}
            </div>
            <div style={{ color: '#776e65', fontWeight: 700 }}>{score.toLocaleString()} pts</div>
            <div className="flex gap-3">
              {status === 'won' && (
                <button onClick={() => setWonDismissed(true)} style={{ padding: '10px 20px', borderRadius: 10, background: '#8f7a66', color: '#fff', fontWeight: 900, fontSize: 14, border: 'none', cursor: 'pointer' }}>
                  Keep Playing
                </button>
              )}
              <button onClick={newGame} style={{ padding: '10px 20px', borderRadius: 10, background: '#f65e3b', color: '#fff', fontWeight: 900, fontSize: 14, border: 'none', cursor: 'pointer' }}>
                New Game
              </button>
            </div>
          </div>
        )}
      </div>

      {/* D-pad for mobile */}
      <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(3, 52px)', gridTemplateRows: 'repeat(3, 52px)' }}>
        {[
          [null, { dir: 'up'   as Dir, label: '▲' }, null],
          [{ dir: 'left' as Dir, label: '◀' }, null, { dir: 'right' as Dir, label: '▶' }],
          [null, { dir: 'down' as Dir, label: '▼' }, null],
        ].map((row, ri) => row.map((btn, ci) =>
          btn ? (
            <button key={`${ri}-${ci}`} onClick={() => doMove(btn.dir)}
              className="flex items-center justify-center rounded-xl font-black text-lg active:scale-90 transition-all"
              style={{ background: '#bbada0', color: '#f9f6f2', border: 'none', cursor: 'pointer', width: 52, height: 52 }}>
              {btn.label}
            </button>
          ) : <div key={`${ri}-${ci}`} />
        ))}
      </div>

      <button onClick={newGame} className="flex items-center gap-1.5 text-white/25 text-xs hover:text-white/50 transition-colors">
        <RotateCcw className="w-3 h-3" /> New Game
      </button>
    </div>
  );
}
