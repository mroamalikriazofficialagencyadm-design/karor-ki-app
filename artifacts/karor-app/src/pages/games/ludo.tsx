/**
 * ludo.tsx — Full 2-player Ludo (Human Red vs Computer Blue)
 *
 * Board: 15×15 grid. 52-cell main path + 5-cell home columns.
 * Rules: Need 6 to exit yard · Capture on non-safe cells · Extra turn on 6
 * AI: prefers captures > yard exit > advancing furthest token
 */

import { useState, useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

// ── Board geometry ────────────────────────────────────────────────────────────

/** 52 main path cells [row, col], clockwise starting at Red's entry. */
const PATH: [number, number][] = [
  [6,1],[6,2],[6,3],[6,4],[6,5],             // 0-4   Red entry  (going right)
  [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],       // 5-10  going up
  [0,7],[0,8],                               // 11-12 top
  [1,8],[2,8],[3,8],[4,8],[5,8],             // 13-17 Blue entry (going down)
  [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],  // 18-23 going right
  [7,14],[8,14],                             // 24-25 right side
  [8,13],[8,12],[8,11],[8,10],[8,9],         // 26-30 going left
  [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],  // 31-36 going down
  [14,7],[14,6],                             // 37-38 bottom
  [13,6],[12,6],[11,6],[10,6],[9,6],         // 39-43 going up
  [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],      // 44-49 going left
  [7,0],[6,0],                               // 50-51 up to start
];

const RED_HOME:  [number,number][] = [[7,1],[7,2],[7,3],[7,4],[7,5]];
const BLUE_HOME: [number,number][] = [[1,7],[2,7],[3,7],[4,7],[5,7]];
const RED_YARD:  [number,number][] = [[10,1],[10,3],[12,1],[12,3]];
const BLUE_YARD: [number,number][] = [[2,10],[2,12],[4,10],[4,12]];

const RED_ENTRY  = 0;
const BLUE_ENTRY = 13;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// ── Cell colour map ───────────────────────────────────────────────────────────

type CellKind = 'unused'|'path'|'safe'|'red_path'|'blue_path'|
                'red_home'|'blue_home'|'red_yard'|'blue_yard'|'center';

const CELL_BG: Record<CellKind, string> = {
  unused:    '',
  path:      'bg-white/12 border border-white/10',
  safe:      'bg-yellow-500/30 border border-yellow-400/40',
  red_path:  'bg-red-500/35 border border-red-400/35',
  blue_path: 'bg-blue-500/35 border border-blue-400/35',
  red_home:  'bg-red-500/30 border border-red-400/25',
  blue_home: 'bg-blue-500/30 border border-blue-400/25',
  red_yard:  'bg-red-950/60',
  blue_yard: 'bg-blue-950/60',
  center:    'bg-white/8 border border-white/15',
};

function buildCellMap(): Map<string, CellKind> {
  const m = new Map<string, CellKind>();
  PATH.forEach(([r,c], i) => {
    if (i <= 4) m.set(`${r},${c}`, 'red_path');
    else if (i >= 13 && i <= 17) m.set(`${r},${c}`, 'blue_path');
    else if (SAFE.has(i)) m.set(`${r},${c}`, 'safe');
    else m.set(`${r},${c}`, 'path');
  });
  RED_HOME.forEach(([r,c])  => m.set(`${r},${c}`, 'red_home'));
  BLUE_HOME.forEach(([r,c]) => m.set(`${r},${c}`, 'blue_home'));
  for (let r = 9;  r <= 14; r++) for (let c = 0;  c <= 5;  c++) m.set(`${r},${c}`, 'red_yard');
  for (let r = 0;  r <= 5;  r++) for (let c = 9;  c <= 14; c++) m.set(`${r},${c}`, 'blue_yard');
  for (let r = 6;  r <= 8;  r++) for (let c = 6;  c <= 8;  c++) m.set(`${r},${c}`, 'center');
  return m;
}

const CELL_MAP = buildCellMap();

// ── Token model ───────────────────────────────────────────────────────────────

/** steps: -1=yard  0-51=main path  52-56=home col  57=done */
interface Token { player: 0|1; idx: number; steps: number }

function makeTokens(): Token[] {
  return [
    ...([0,1,2,3] as const).map(idx => ({ player: 0 as const, idx, steps: -1 })),
    ...([0,1,2,3] as const).map(idx => ({ player: 1 as const, idx, steps: -1 })),
  ];
}

function tokenPos(t: Token): [number,number] | null {
  if (t.steps === -1) return (t.player === 0 ? RED_YARD : BLUE_YARD)[t.idx];
  if (t.steps >= 57)  return null;
  if (t.steps >= 52)  return (t.player === 0 ? RED_HOME : BLUE_HOME)[t.steps - 52];
  return PATH[((t.player === 0 ? RED_ENTRY : BLUE_ENTRY) + t.steps) % 52];
}

function absIdx(t: Token): number {
  if (t.steps < 0 || t.steps >= 52) return -1;
  return ((t.player === 0 ? RED_ENTRY : BLUE_ENTRY) + t.steps) % 52;
}

function canMove(t: Token, dice: number): boolean {
  if (t.steps >= 57) return false;
  if (t.steps === -1) return dice === 6;
  return t.steps + dice <= 57;
}

function applyMove(toks: Token[], gi: number, dice: number): Token[] {
  const next = toks.map(t => ({ ...t }));
  const t = next[gi];
  t.steps = t.steps === -1 ? 0 : t.steps + dice;

  // Capture opponent tokens on non-safe main path cells
  if (t.steps >= 0 && t.steps < 52) {
    const ai = absIdx(t);
    if (!SAFE.has(ai)) {
      const opp = 1 - t.player as 0|1;
      next.forEach((ot, oi) => {
        if (oi !== gi && ot.player === opp && ot.steps >= 0 && ot.steps < 52 && absIdx(ot) === ai)
          next[oi] = { ...ot, steps: -1 };
      });
    }
  }
  return next;
}

function allDone(toks: Token[], p: 0|1) { return toks.filter(t => t.player === p).every(t => t.steps >= 57); }

// ── Component ─────────────────────────────────────────────────────────────────

type Phase = 'roll'|'pick'|'ai'|'over';
const CP = 26; // cell pixels

export function Ludo() {
  const [tokens,  setTokens]  = useState<Token[]>(makeTokens);
  const [player,  setPlayer]  = useState<0|1>(0);
  const [dice,    setDice]    = useState(0);
  const [phase,   setPhase]   = useState<Phase>('roll');
  const [movable, setMovable] = useState<number[]>([]);
  const [msg,     setMsg]     = useState('Your turn — roll the dice!');
  const [winner,  setWinner]  = useState<0|1|null>(null);

  function transition(currentPlayer: 0|1, toks: Token[], extra: boolean) {
    if (allDone(toks, currentPlayer)) {
      setWinner(currentPlayer);
      setPhase('over');
      setMsg(currentPlayer === 0 ? '🎉 You Win!' : '🤖 Computer Wins!');
      return;
    }
    if (extra) {
      setMsg(currentPlayer === 0 ? 'Rolled 6 — roll again!' : '🤖 Computer rolls again…');
      setPhase(currentPlayer === 0 ? 'roll' : 'ai');
    } else {
      const np: 0|1 = currentPlayer === 0 ? 1 : 0;
      setPlayer(np);
      setPhase(np === 0 ? 'roll' : 'ai');
      setMsg(np === 0 ? 'Your turn — roll the dice!' : '🤖 Computer is thinking…');
    }
  }

  function doRoll() {
    if (phase !== 'roll') return;
    const val = Math.floor(Math.random() * 6) + 1;
    setDice(val);
    const indices = tokens.map((t,i) => ({t,i})).filter(({t}) => t.player === 0 && canMove(t, val)).map(({i}) => i);
    if (indices.length === 0) {
      setMsg(`Rolled ${val} — no moves!`);
      setTimeout(() => { setPlayer(1); setPhase('ai'); setMsg('🤖 Computer is thinking…'); }, 1200);
    } else if (indices.length === 1) {
      const next = applyMove(tokens, indices[0], val);
      setTokens(next);
      setTimeout(() => transition(0, next, val === 6), 300);
    } else {
      setMovable(indices);
      setPhase('pick');
      setMsg(`Rolled ${val} — pick a token to move`);
    }
  }

  function doPick(gi: number) {
    if (!movable.includes(gi)) return;
    const next = applyMove(tokens, gi, dice);
    setTokens(next);
    setMovable([]);
    setTimeout(() => transition(0, next, dice === 6), 300);
  }

  // AI turn effect
  useEffect(() => {
    if (phase !== 'ai' || winner !== null) return;
    const snap = tokens;
    const t = setTimeout(() => {
      const val = Math.floor(Math.random() * 6) + 1;
      setDice(val);

      const aiIdxs = snap.map((t,i)=>({t,i})).filter(({t}) => t.player === 1 && canMove(t, val)).map(({i})=>i);
      if (aiIdxs.length === 0) {
        setMsg(`🤖 Rolled ${val} — no moves!`);
        setTimeout(() => { setPlayer(0); setPhase('roll'); setMsg('Your turn — roll the dice!'); }, 1000);
        return;
      }

      // AI heuristic: capture > exit yard > advance furthest
      let best = aiIdxs[0], bestScore = -Infinity;
      aiIdxs.forEach(gi => {
        const tok = snap[gi];
        let score = tok.steps;
        if (tok.steps === -1) score = 50;
        const newSteps = tok.steps === -1 ? 0 : tok.steps + val;
        if (newSteps < 52) {
          const ai = ((BLUE_ENTRY + newSteps) % 52);
          const wouldCapture = snap.some(ot =>
            ot.player === 0 && ot.steps >= 0 && ot.steps < 52 && absIdx(ot) === ai && !SAFE.has(ai)
          );
          if (wouldCapture) score += 200;
        }
        if (score > bestScore) { bestScore = score; best = gi; }
      });

      const next = applyMove(snap, best, val);
      setTokens(next);

      const captured = snap[best].steps >= 0 && next.some((nt,ni) => ni !== best && snap[ni]?.player === 0 && snap[ni].steps >= 0 && nt.steps === -1);
      setMsg(captured ? `🤖 Rolled ${val} — captured your token! 💀` : `🤖 Rolled ${val}`);
      setTimeout(() => transition(1, next, val === 6), 700);
    }, 900 + Math.random() * 400);
    return () => clearTimeout(t);
  }, [phase, winner]); // eslint-disable-line react-hooks/exhaustive-deps

  // Build token positions map for rendering
  const byCell = new Map<string, Token[]>();
  tokens.forEach(t => {
    const pos = tokenPos(t);
    if (!pos) return;
    const k = `${pos[0]},${pos[1]}`;
    byCell.set(k, [...(byCell.get(k) ?? []), t]);
  });

  function reset() {
    setTokens(makeTokens()); setPlayer(0); setDice(0);
    setPhase('roll'); setMovable([]); setWinner(null);
    setMsg('Your turn — roll the dice!');
  }

  return (
    <div className="flex flex-col items-center gap-4 select-none">
      {/* Status */}
      <div className="flex items-center gap-2">
        <div className={cn("w-2.5 h-2.5 rounded-full", player === 0 ? "bg-red-500" : "bg-blue-500")} />
        <p className="text-white/80 text-sm font-medium">{msg}</p>
      </div>

      {/* Dice face */}
      {dice > 0 && (
        <div className="text-4xl leading-none">
          {["","⚀","⚁","⚂","⚃","⚄","⚅"][dice]}
        </div>
      )}

      {/* Board */}
      <div
        className="relative rounded-xl overflow-hidden border border-white/10 bg-[#1a1a2e]"
        style={{ width: 15*CP, height: 15*CP, flexShrink: 0 }}
      >
        {Array.from({length:15}, (_,r) => Array.from({length:15}, (_,c) => {
          const key = `${r},${c}`;
          const kind = CELL_MAP.get(key) ?? 'unused';
          const toks = byCell.get(key) ?? [];
          const isTarget = movable.some(gi => { const p = tokenPos(tokens[gi]); return p?.[0]===r && p?.[1]===c; });

          return (
            <div
              key={key}
              className={cn(
                "absolute flex items-center justify-center",
                CELL_BG[kind],
                isTarget && "ring-2 ring-yellow-400/80",
              )}
              style={{ left:c*CP, top:r*CP, width:CP, height:CP }}
              onClick={() => {
                if (isTarget && toks.length > 0) doPick(tokens.indexOf(toks.find(t=>t.player===0)!));
              }}
            >
              {/* Safe star */}
              {kind === 'safe' && toks.length === 0 && (
                <span className="text-yellow-400 text-[9px] font-bold">★</span>
              )}
              {/* Tokens */}
              <div className="flex flex-wrap gap-px items-center justify-center w-full h-full p-0.5">
                {toks.map((tok, ti) => {
                  const gi = tokens.indexOf(tok);
                  const pickable = movable.includes(gi);
                  const sz = toks.length > 2 ? CP*0.35 : toks.length > 1 ? CP*0.42 : CP*0.62;
                  return (
                    <div
                      key={ti}
                      className={cn(
                        "rounded-full border border-white/30 flex-shrink-0 cursor-pointer transition-transform",
                        tok.player === 0 ? "bg-red-500" : "bg-blue-500",
                        pickable && "ring-2 ring-white ring-offset-1 ring-offset-black scale-110",
                      )}
                      style={{ width:sz, height:sz }}
                      onClick={e => { e.stopPropagation(); doPick(gi); }}
                    />
                  );
                })}
              </div>
            </div>
          );
        }))}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-4">
        {phase === 'roll' && winner === null && (
          <button onClick={doRoll}
            className="px-6 py-2.5 bg-primary text-black rounded-xl font-bold text-sm active:scale-95 transition-all">
            🎲 Roll Dice
          </button>
        )}
        {phase === 'ai' && <p className="text-white/40 text-xs animate-pulse">🤖 Computer playing…</p>}
        {phase === 'pick' && <p className="text-primary text-xs font-semibold animate-pulse">👆 Tap a red token</p>}
        {winner !== null && (
          <button onClick={reset}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm">
            <RotateCcw className="w-4 h-4" /> Play Again
          </button>
        )}
        {winner === null && (
          <button onClick={reset} className="text-white/25 text-xs hover:text-white/50 transition-colors">
            Restart
          </button>
        )}
      </div>

      {/* Legend */}
      <div className="flex gap-5 text-xs text-white/35">
        <span><span className="inline-block w-2 h-2 rounded-full bg-red-500 mr-1.5 align-middle" />You (Red)</span>
        <span><span className="inline-block w-2 h-2 rounded-full bg-blue-500 mr-1.5 align-middle" />Computer (Blue)</span>
        <span className="text-yellow-400/60">★ safe cell</span>
      </div>
    </div>
  );
}
