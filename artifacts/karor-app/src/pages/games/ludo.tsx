/**
 * ludo.tsx — Full 2-player Ludo (Human Red vs Computer Blue)
 *
 * Visually polished: 4-color board, glossy gradient tokens,
 * animated dice, bright colors inspired by Ludo Star.
 * Board: 15×15 grid · 52-cell main path + 5-cell home columns.
 * Rules: Need 6 to exit yard · Capture on non-safe · Extra turn on 6
 */

import { useState, useEffect, CSSProperties } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

// ── Board geometry ─────────────────────────────────────────────────────────────

const PATH: [number, number][] = [
  [6,1],[6,2],[6,3],[6,4],[6,5],
  [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],
  [0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],
  [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],
  [7,14],[8,14],
  [8,13],[8,12],[8,11],[8,10],[8,9],
  [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
  [14,7],[14,6],
  [13,6],[12,6],[11,6],[10,6],[9,6],
  [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],
  [7,0],[6,0],
];

const RED_HOME:  [number,number][] = [[7,1],[7,2],[7,3],[7,4],[7,5]];
const BLUE_HOME: [number,number][] = [[1,7],[2,7],[3,7],[4,7],[5,7]];
const RED_YARD:  [number,number][] = [[10,1],[10,3],[12,1],[12,3]];
const BLUE_YARD: [number,number][] = [[2,10],[2,12],[4,10],[4,12]];

const RED_ENTRY  = 0;
const BLUE_ENTRY = 13;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// ── Cell kind & colors ─────────────────────────────────────────────────────────

type CellKind =
  | 'unused' | 'path' | 'safe'
  | 'red_path' | 'blue_path'
  | 'red_home' | 'blue_home'
  | 'red_yard' | 'blue_yard'
  | 'green_yard' | 'yellow_yard'
  | 'center';

// CSS inline style per cell kind (for vivid board colors)
const CELL_STYLE: Record<CellKind, CSSProperties> = {
  unused:      { background: 'transparent' },
  path:        { background: '#ffffff', border: '1px solid #ddd' },
  safe:        { background: '#ffd700', border: '1px solid #ccaa00' },
  red_path:    { background: '#ff6666', border: '1px solid #cc2222' },
  blue_path:   { background: '#66aaff', border: '1px solid #2266cc' },
  red_home:    { background: '#ffaaaa', border: '1px solid #ff6666' },
  blue_home:   { background: '#aaccff', border: '1px solid #6699ff' },
  red_yard:    { background: '#dc2626' },
  blue_yard:   { background: '#2563eb' },
  green_yard:  { background: '#16a34a' },
  yellow_yard: { background: '#d97706' },
  center:      { background: 'linear-gradient(135deg, #ff6666 25%, #66aaff 25%, #66aaff 50%, #22bb55 50%, #22bb55 75%, #ffcc00 75%)', border: '1px solid #ccc' },
};

function buildCellMap(): Map<string, CellKind> {
  const m = new Map<string, CellKind>();

  // 4-color home quadrants
  for (let r = 0; r <= 5;  r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'green_yard');
  for (let r = 0; r <= 5;  r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'blue_yard');
  for (let r = 9; r <= 14; r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'red_yard');
  for (let r = 9; r <= 14; r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'yellow_yard');

  // Path cells
  PATH.forEach(([r,c], i) => {
    if (i <= 4)            m.set(`${r},${c}`, 'red_path');
    else if (i >= 13 && i <= 17) m.set(`${r},${c}`, 'blue_path');
    else if (SAFE.has(i))  m.set(`${r},${c}`, 'safe');
    else                   m.set(`${r},${c}`, 'path');
  });

  // Home columns (colored strips leading to center)
  RED_HOME.forEach(([r,c])  => m.set(`${r},${c}`, 'red_home'));
  BLUE_HOME.forEach(([r,c]) => m.set(`${r},${c}`, 'blue_home'));

  // Center finish
  for (let r = 6; r <= 8; r++) for (let c = 6; c <= 8; c++) m.set(`${r},${c}`, 'center');

  return m;
}

const CELL_MAP = buildCellMap();

// ── Token model ────────────────────────────────────────────────────────────────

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

function allDone(toks: Token[], p: 0|1) {
  return toks.filter(t => t.player === p).every(t => t.steps >= 57);
}

// ── Dice faces (Unicode) ───────────────────────────────────────────────────────

const DICE_FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

// ── Token inline styles ────────────────────────────────────────────────────────

const TOKEN_GRADIENT: Record<0|1, string> = {
  0: 'radial-gradient(circle at 35% 28%, #ffaaaa 0%, #ee1111 55%, #880000 100%)',
  1: 'radial-gradient(circle at 35% 28%, #aaccff 0%, #2244ee 55%, #001188 100%)',
};
const TOKEN_SHADOW: Record<0|1, string> = {
  0: '0 2px 8px rgba(200,0,0,0.7)',
  1: '0 2px 8px rgba(0,40,220,0.7)',
};
const TOKEN_BORDER: Record<0|1, string> = {
  0: '#ff5555',
  1: '#5588ff',
};

// Cell pixel size
const CP = 24;

// ── Component ──────────────────────────────────────────────────────────────────

type Phase = 'roll' | 'pick' | 'ai' | 'over';

export function Ludo() {
  const [tokens,   setTokens]   = useState<Token[]>(makeTokens);
  const [player,   setPlayer]   = useState<0|1>(0);
  const [dice,     setDice]     = useState(0);
  const [phase,    setPhase]    = useState<Phase>('roll');
  const [movable,  setMovable]  = useState<number[]>([]);
  const [msg,      setMsg]      = useState('🎲 Your turn — roll the dice!');
  const [winner,   setWinner]   = useState<0|1|null>(null);
  const [rolling,  setRolling]  = useState(false);
  const [animDice, setAnimDice] = useState(0);
  // Increments every time it becomes the AI's turn — even if phase stays 'ai'
  // so the useEffect re-fires on AI's extra-roll after rolling a 6.
  const [aiKey,    setAiKey]    = useState(0);

  function transition(cur: 0|1, toks: Token[], extra: boolean) {
    if (allDone(toks, cur)) {
      setWinner(cur);
      setPhase('over');
      setMsg(cur === 0 ? '🏆 You Win! Congratulations!' : '🤖 Computer Wins!');
      return;
    }
    if (extra) {
      setMsg(cur === 0 ? '🎲 Rolled 6 — roll again!' : '🤖 Computer rolls again…');
      setPhase(cur === 0 ? 'roll' : 'ai');
      // Phase stays 'ai' on extra roll → must bump key so the effect re-fires
      if (cur === 1) setAiKey(k => k + 1);
    } else {
      const np: 0|1 = cur === 0 ? 1 : 0;
      setPlayer(np);
      setPhase(np === 0 ? 'roll' : 'ai');
      setMsg(np === 0 ? '🎲 Your turn — roll the dice!' : '🤖 Computer is thinking…');
      if (np === 1) setAiKey(k => k + 1);
    }
  }

  function doRoll() {
    if (phase !== 'roll' || rolling) return;
    setRolling(true);
    // Animate dice rolling
    let ticks = 0;
    const interval = setInterval(() => {
      setAnimDice(Math.floor(Math.random() * 6) + 1);
      ticks++;
      if (ticks >= 8) {
        clearInterval(interval);
        const val = Math.floor(Math.random() * 6) + 1;
        setDice(val);
        setAnimDice(val);
        setRolling(false);
        const indices = tokens
          .map((t, i) => ({ t, i }))
          .filter(({ t }) => t.player === 0 && canMove(t, val))
          .map(({ i }) => i);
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
          setMsg(`Rolled ${val} — pick a token!`);
        }
      }
    }, 80);
  }

  function doPick(gi: number) {
    if (!movable.includes(gi)) return;
    const next = applyMove(tokens, gi, dice);
    setTokens(next);
    setMovable([]);
    setTimeout(() => transition(0, next, dice === 6), 300);
  }

  useEffect(() => {
    if (phase !== 'ai' || winner !== null) return;
    const snap = tokens;
    const t = setTimeout(() => {
      const val = Math.floor(Math.random() * 6) + 1;
      setDice(val);
      setAnimDice(val);

      const aiIdxs = snap
        .map((t, i) => ({ t, i }))
        .filter(({ t }) => t.player === 1 && canMove(t, val))
        .map(({ i }) => i);

      if (aiIdxs.length === 0) {
        setMsg(`🤖 Rolled ${val} — no moves!`);
        setTimeout(() => { setPlayer(0); setPhase('roll'); setMsg('🎲 Your turn — roll the dice!'); }, 1000);
        return;
      }

      let best = aiIdxs[0], bestScore = -Infinity;
      aiIdxs.forEach(gi => {
        const tok = snap[gi];
        let score = tok.steps;
        if (tok.steps === -1) score = 50;
        const ns = tok.steps === -1 ? 0 : tok.steps + val;
        if (ns < 52) {
          const ai = (BLUE_ENTRY + ns) % 52;
          if (snap.some(ot => ot.player === 0 && ot.steps >= 0 && ot.steps < 52 && absIdx(ot) === ai && !SAFE.has(ai)))
            score += 200;
        }
        if (score > bestScore) { bestScore = score; best = gi; }
      });

      const next = applyMove(snap, best, val);
      setTokens(next);
      const captured = snap[best].steps >= 0 &&
        next.some((nt, ni) => ni !== best && snap[ni]?.player === 0 && snap[ni].steps >= 0 && nt.steps === -1);
      setMsg(captured ? `🤖 Rolled ${val} — captured your token! 💀` : `🤖 Rolled ${val}`);
      setTimeout(() => transition(1, next, val === 6), 700);
    }, 800 + Math.random() * 400);
    return () => clearTimeout(t);
  }, [phase, winner, aiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Token positions map
  const byCell = new Map<string, Token[]>();
  tokens.forEach(t => {
    const pos = tokenPos(t);
    if (!pos) return;
    const k = `${pos[0]},${pos[1]}`;
    byCell.set(k, [...(byCell.get(k) ?? []), t]);
  });

  function reset() {
    setTokens(makeTokens()); setPlayer(0); setDice(0); setAnimDice(0);
    setPhase('roll'); setMovable([]); setWinner(null); setRolling(false);
    setAiKey(0);
    setMsg('🎲 Your turn — roll the dice!');
  }

  const diceDisplay = rolling ? animDice : (animDice || dice);

  return (
    <div className="flex flex-col items-center gap-3 select-none w-full" style={{ fontFamily: "'Segoe UI', sans-serif" }}>

      {/* ── Status bar ── */}
      <div className="w-full rounded-2xl overflow-hidden shadow-lg"
        style={{ background: 'linear-gradient(135deg, #1e3a6e 0%, #2a52a0 100%)' }}>
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          {/* Player indicator */}
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-full shadow-lg flex-shrink-0" style={{
              background: player === 0 ? TOKEN_GRADIENT[0] : TOKEN_GRADIENT[1],
              border: `2px solid ${player === 0 ? TOKEN_BORDER[0] : TOKEN_BORDER[1]}`,
              boxShadow: TOKEN_SHADOW[player],
            }} />
            <span className="text-white text-sm font-bold">
              {player === 0 ? 'You' : 'Computer'}
            </span>
          </div>

          {/* Dice */}
          <div className="text-5xl leading-none" style={{
            filter: 'drop-shadow(0 2px 6px rgba(255,200,0,0.8))',
            transition: rolling ? 'none' : 'transform 0.2s',
            transform: rolling ? `rotate(${Math.random() * 360}deg)` : 'none',
          }}>
            {diceDisplay > 0 ? DICE_FACE[diceDisplay] : '🎲'}
          </div>

          {/* Score / progress */}
          <div className="text-right">
            <div className="text-white/60 text-[10px] uppercase tracking-wider">Tokens home</div>
            <div className="text-white font-black text-lg leading-none">
              {tokens.filter(t => t.player === 0 && t.steps >= 57).length}/4
              <span className="text-white/40 text-sm font-normal"> vs </span>
              {tokens.filter(t => t.player === 1 && t.steps >= 57).length}/4
            </div>
          </div>
        </div>

        {/* Message */}
        <div className="bg-black/20 px-4 py-2 text-center">
          <p className="text-white/90 text-sm font-medium">{msg}</p>
        </div>
      </div>

      {/* ── Board ── */}
      <div className="relative rounded-2xl overflow-hidden shadow-2xl"
        style={{
          width: 15 * CP + 6,
          height: 15 * CP + 6,
          background: '#f0e8d8',
          border: '3px solid #c8a850',
          flexShrink: 0,
        }}>
        {Array.from({length: 15}, (_, r) => Array.from({length: 15}, (_, c) => {
          const key  = `${r},${c}`;
          const kind = CELL_MAP.get(key) ?? 'unused';
          const toks = byCell.get(key) ?? [];
          const isTarget = movable.some(gi => {
            const p = tokenPos(tokens[gi]);
            return p?.[0] === r && p?.[1] === c;
          });

          if (kind === 'unused') return null;

          const baseStyle: CSSProperties = {
            position: 'absolute',
            left: c * CP + 3,
            top:  r * CP + 3,
            width: CP,
            height: CP,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            ...CELL_STYLE[kind],
            boxSizing: 'border-box',
            ...(isTarget ? { outline: '2px solid #ffe000', zIndex: 5 } : {}),
          };

          return (
            <div key={key} style={baseStyle}
              onClick={() => {
                if (isTarget && toks.length > 0) {
                  const redTok = toks.find(t => t.player === 0);
                  if (redTok) doPick(tokens.indexOf(redTok));
                }
              }}>

              {/* Safe star marker */}
              {kind === 'safe' && toks.length === 0 && (
                <span style={{ fontSize: 10, color: '#885500', fontWeight: 900, lineHeight: 1 }}>★</span>
              )}

              {/* Token dots in yard areas — 2×2 slot indicators */}
              {(kind === 'red_yard' || kind === 'blue_yard' || kind === 'green_yard' || kind === 'yellow_yard')
                && toks.length === 0 && (
                <div style={{
                  width: CP * 0.5, height: CP * 0.5,
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.15)',
                  border: '1.5px solid rgba(255,255,255,0.3)',
                }} />
              )}

              {/* Tokens */}
              {toks.length > 0 && (
                <div style={{
                  display: 'flex', flexWrap: 'wrap', gap: 1,
                  width: '100%', height: '100%',
                  padding: 2, alignItems: 'center', justifyContent: 'center',
                  position: 'relative', zIndex: 6,
                }}>
                  {toks.map((tok, ti) => {
                    const gi = tokens.indexOf(tok);
                    const pickable = movable.includes(gi);
                    const sz = toks.length > 2 ? CP * 0.36 : toks.length > 1 ? CP * 0.44 : CP * 0.68;
                    return (
                      <div key={ti}
                        style={{
                          width: sz, height: sz,
                          borderRadius: '50%',
                          background: TOKEN_GRADIENT[tok.player],
                          border: `2px solid ${TOKEN_BORDER[tok.player]}`,
                          boxShadow: pickable
                            ? `0 0 0 2px white, ${TOKEN_SHADOW[tok.player]}`
                            : TOKEN_SHADOW[tok.player],
                          flexShrink: 0,
                          cursor: 'pointer',
                          transform: pickable ? 'scale(1.15)' : 'scale(1)',
                          transition: 'transform 0.12s, box-shadow 0.12s',
                          position: 'relative',
                        }}
                        onClick={e => { e.stopPropagation(); doPick(gi); }}
                      >
                        {/* Crown for tokens near finish */}
                        {tok.steps >= 48 && tok.steps < 57 && (
                          <span style={{
                            position: 'absolute', top: -6, left: '50%',
                            transform: 'translateX(-50%)',
                            fontSize: 8, lineHeight: 1,
                          }}>👑</span>
                        )}
                        {/* Gloss */}
                        <div style={{
                          position: 'absolute', top: 2, left: 3,
                          width: sz * 0.35, height: sz * 0.22,
                          background: 'rgba(255,255,255,0.5)',
                          borderRadius: '50%',
                          pointerEvents: 'none',
                        }} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }))}

        {/* Winner overlay */}
        {winner !== null && (
          <div style={{
            position: 'absolute', inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', gap: 12,
            zIndex: 20,
          }}>
            <div style={{ fontSize: 60, lineHeight: 1 }}>{winner === 0 ? '🏆' : '🤖'}</div>
            <div style={{ color: 'white', fontSize: 22, fontWeight: 900 }}>
              {winner === 0 ? 'You Win!' : 'Computer Wins!'}
            </div>
            <button onClick={reset} style={{
              display: 'flex', alignItems: 'center', gap: 8,
              padding: '10px 24px', borderRadius: 14,
              background: 'linear-gradient(135deg, #ffd700, #ff8800)',
              color: '#000', fontWeight: 900, fontSize: 15,
              border: 'none', cursor: 'pointer',
              boxShadow: '0 4px 16px rgba(255,160,0,0.5)',
            }}>
              🎲 Play Again
            </button>
          </div>
        )}
      </div>

      {/* ── Roll button ── */}
      <div className="flex items-center gap-3 w-full justify-center">
        {phase === 'roll' && winner === null && (
          <button onClick={doRoll} disabled={rolling}
            className="flex items-center gap-2 px-8 py-3 rounded-2xl font-black text-lg text-white active:scale-95 transition-all disabled:opacity-60"
            style={{
              background: rolling
                ? 'linear-gradient(135deg, #888, #555)'
                : 'linear-gradient(135deg, #ffd700 0%, #ff8800 100%)',
              boxShadow: '0 4px 20px rgba(255,160,0,0.5)',
              border: 'none',
              color: '#000',
            }}>
            {rolling ? '🎲 Rolling…' : '🎲 Roll Dice'}
          </button>
        )}
        {phase === 'ai' && (
          <p className="text-white/50 text-sm animate-pulse">🤖 Computer is playing…</p>
        )}
        {phase === 'pick' && (
          <p className="text-yellow-400 text-sm font-bold animate-pulse">👆 Tap one of your red tokens to move</p>
        )}
        {winner === null && (
          <button onClick={reset}
            className="flex items-center gap-1 text-white/25 text-xs hover:text-white/50 transition-colors">
            <RotateCcw className="w-3 h-3" /> Restart
          </button>
        )}
      </div>

      {/* ── Legend ── */}
      <div className="flex flex-wrap gap-4 text-xs text-white/40 justify-center">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-full" style={{ background: TOKEN_GRADIENT[0], border: `1.5px solid ${TOKEN_BORDER[0]}` }} />
          You (Red)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-full" style={{ background: TOKEN_GRADIENT[1], border: `1.5px solid ${TOKEN_BORDER[1]}` }} />
          Computer (Blue)
        </span>
        <span className="text-yellow-500/60">★ safe cell</span>
        <span>👑 near finish</span>
      </div>
    </div>
  );
}
