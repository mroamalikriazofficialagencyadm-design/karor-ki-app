/**
 * ludo.tsx — Professional Ludo (Ludo Star style)
 *
 * Visual redesign: 4-color board · colored home lanes · crown tokens ·
 * inner yard boxes · 4-color pinwheel center · safe star squares.
 * Game logic: Human Red (bottom-left) vs Computer Blue (top-right).
 * Step-by-step token animation preserved.
 */

import { useState, useEffect, useRef, CSSProperties } from "react";
import { RotateCcw } from "lucide-react";

// ── Board geometry (unchanged) ─────────────────────────────────────────────────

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

// Decorative home lanes (not used in gameplay, visual only)
const YELLOW_HOME: [number,number][] = [[7,9],[7,10],[7,11],[7,12],[7,13]];
const GREEN_HOME:  [number,number][] = [[9,7],[10,7],[11,7],[12,7],[13,7]];

// Decorative yards (visual slots only)
const GREEN_YARD_SLOTS:  [number,number][] = [[2,1],[2,3],[4,1],[4,3]];
const YELLOW_YARD_SLOTS: [number,number][] = [[10,10],[10,12],[12,10],[12,12]];

const RED_ENTRY  = 0;
const BLUE_ENTRY = 13;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// ── Color palette ──────────────────────────────────────────────────────────────

const C = {
  red:    { yard: '#c62828', inner: '#e53935', path: '#ffcdd2', home: ['#ffcdd2','#e53935'] as [string,string], token1: '#ff8a80', token2: '#e53935', token3: '#b71c1c', ring: '#ff5252' },
  blue:   { yard: '#0d47a1', inner: '#1565c0', path: '#bbdefb', home: ['#bbdefb','#1565c0'] as [string,string], token1: '#82b1ff', token2: '#1e88e5', token3: '#0d47a1', ring: '#448aff' },
  green:  { yard: '#1b5e20', inner: '#2e7d32', path: '#c8e6c9', home: ['#c8e6c9','#2e7d32'] as [string,string] },
  yellow: { yard: '#bf360c', inner: '#e64a19', path: '#ffe0b2', home: ['#ffe0b2','#e64a19'] as [string,string] },
};

// ── Cell map ───────────────────────────────────────────────────────────────────

type CellKind =
  | 'path' | 'safe'
  | 'path_red' | 'path_blue' | 'path_yellow' | 'path_green'
  | 'home_red'  | 'home_blue'
  | 'home_yellow' | 'home_green'
  | 'yard_red'  | 'yard_blue'  | 'yard_green'  | 'yard_yellow'
  | 'center';

function buildCellMap() {
  const m = new Map<string, CellKind>();

  // Yards (6×6 corners)
  for (let r = 0; r <= 5;  r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'yard_green');
  for (let r = 0; r <= 5;  r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'yard_blue');
  for (let r = 9; r <= 14; r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'yard_red');
  for (let r = 9; r <= 14; r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'yard_yellow');

  // Main path
  PATH.forEach(([r,c], i) => {
    if      (i >= 0  && i <= 4)  m.set(`${r},${c}`, 'path_red');
    else if (i >= 13 && i <= 17) m.set(`${r},${c}`, 'path_blue');
    else if (i >= 26 && i <= 30) m.set(`${r},${c}`, 'path_yellow');
    else if (i >= 39 && i <= 43) m.set(`${r},${c}`, 'path_green');
    else if (SAFE.has(i))        m.set(`${r},${c}`, 'safe');
    else                          m.set(`${r},${c}`, 'path');
  });

  // Home lanes (4 colors)
  RED_HOME.forEach(([r,c])    => m.set(`${r},${c}`, 'home_red'));
  BLUE_HOME.forEach(([r,c])   => m.set(`${r},${c}`, 'home_blue'));
  YELLOW_HOME.forEach(([r,c]) => m.set(`${r},${c}`, 'home_yellow'));
  GREEN_HOME.forEach(([r,c])  => m.set(`${r},${c}`, 'home_green'));

  // Center 3×3
  for (let r = 6; r <= 8; r++) for (let c = 6; c <= 8; c++) m.set(`${r},${c}`, 'center');

  return m;
}
const CELL_MAP = buildCellMap();

// Per-cell background style
function cellBg(kind: CellKind, r: number, c: number): CSSProperties {
  switch (kind) {
    // ── Yards ────────────────────────────────────────────────────────────────
    case 'yard_red': {
      const isEdge = r===9||r===14||c===0||c===5;
      return { background: isEdge ? C.red.yard : C.red.inner, border: 'none' };
    }
    case 'yard_blue': {
      const isEdge = r===0||r===5||c===9||c===14;
      return { background: isEdge ? C.blue.yard : C.blue.inner, border: 'none' };
    }
    case 'yard_green': {
      const isEdge = r===0||r===5||c===0||c===5;
      return { background: isEdge ? C.green.yard : C.green.inner, border: 'none' };
    }
    case 'yard_yellow': {
      const isEdge = r===9||r===14||c===9||c===14;
      return { background: isEdge ? C.yellow.yard : C.yellow.inner, border: 'none' };
    }

    // ── Path ─────────────────────────────────────────────────────────────────
    case 'path':        return { background: '#ffffff', border: '0.5px solid #e0e0e0' };
    case 'safe':        return { background: '#ffffff', border: '0.5px solid #e0e0e0' };
    case 'path_red':    return { background: C.red.path,    border: `0.5px solid ${C.red.inner}` };
    case 'path_blue':   return { background: C.blue.path,   border: `0.5px solid ${C.blue.inner}` };
    case 'path_yellow': return { background: C.yellow.path,  border: `0.5px solid ${C.yellow.inner}` };
    case 'path_green':  return { background: C.green.path,   border: `0.5px solid ${C.green.inner}` };

    // ── Home lanes ────────────────────────────────────────────────────────────
    case 'home_red':    return { background: `linear-gradient(90deg,${C.red.path},${C.red.inner})`,       border: '0.5px solid #ef9a9a' };
    case 'home_blue':   return { background: `linear-gradient(180deg,${C.blue.path},${C.blue.inner})`,    border: '0.5px solid #90caf9' };
    case 'home_yellow': return { background: `linear-gradient(270deg,${C.yellow.path},${C.yellow.inner})`, border: '0.5px solid #ffcc80' };
    case 'home_green':  return { background: `linear-gradient(0deg,${C.green.path},${C.green.inner})`,    border: '0.5px solid #a5d6a7' };

    // ── Center: handled per-position ─────────────────────────────────────────
    case 'center': return centerCellBg(r, c);

    default: return {};
  }
}

function centerCellBg(r: number, c: number): CSSProperties {
  // Center pinwheel [7,7]
  if (r===7 && c===7) return {
    background: `conic-gradient(from 315deg, ${C.blue.inner} 0deg 90deg, ${C.yellow.inner} 90deg 180deg, ${C.green.inner} 180deg 270deg, ${C.red.inner} 270deg 360deg)`,
    border: 'none',
  };
  // 4 arms
  if (r===7 && c===6) return { background: `linear-gradient(90deg,${C.red.path},${C.red.inner})`,       border: 'none' };
  if (r===7 && c===8) return { background: `linear-gradient(270deg,${C.yellow.path},${C.yellow.inner})`, border: 'none' };
  if (r===6 && c===7) return { background: `linear-gradient(180deg,${C.blue.path},${C.blue.inner})`,    border: 'none' };
  if (r===8 && c===7) return { background: `linear-gradient(0deg,${C.green.path},${C.green.inner})`,    border: 'none' };
  // White corners
  return { background: '#f5f5f5', border: 'none' };
}

// ── Token model (unchanged) ────────────────────────────────────────────────────

interface Token { player: 0|1; idx: number; steps: number }

function makeTokens(): Token[] {
  return [
    ...[0,1,2,3].map(idx => ({ player: 0 as const, idx, steps: -1 })),
    ...[0,1,2,3].map(idx => ({ player: 1 as const, idx, steps: -1 })),
  ];
}

function getPos(player: 0|1, idx: number, steps: number): [number,number] | null {
  if (steps < 0)   return (player === 0 ? RED_YARD : BLUE_YARD)[idx];
  if (steps >= 57) return null;
  if (steps >= 52) return (player === 0 ? RED_HOME : BLUE_HOME)[steps - 52];
  return PATH[((player === 0 ? RED_ENTRY : BLUE_ENTRY) + steps) % 52];
}

function absIdx(player: 0|1, steps: number): number {
  if (steps < 0 || steps >= 52) return -1;
  return ((player === 0 ? RED_ENTRY : BLUE_ENTRY) + steps) % 52;
}

function canMove(t: Token, dice: number) {
  if (t.steps >= 57) return false;
  if (t.steps === -1) return dice === 6;
  return t.steps + dice <= 57;
}

function applyMove(toks: Token[], gi: number, dice: number): Token[] {
  const next = toks.map(t => ({ ...t }));
  const t = next[gi];
  t.steps = t.steps === -1 ? 0 : t.steps + dice;
  if (t.steps >= 0 && t.steps < 52) {
    const ai = absIdx(t.player, t.steps);
    if (!SAFE.has(ai)) {
      const opp = 1 - t.player as 0|1;
      next.forEach((ot, oi) => {
        if (oi !== gi && ot.player === opp && ot.steps >= 0 && ot.steps < 52 && absIdx(ot.player, ot.steps) === ai)
          next[oi] = { ...ot, steps: -1 };
      });
    }
  }
  return next;
}

function allDone(toks: Token[], p: 0|1) {
  return toks.filter(t => t.player === p).every(t => t.steps >= 57);
}

// ── Visual constants ───────────────────────────────────────────────────────────

const CP  = 25;  // cell px → 15×25 = 375px board
const PAD = 3;   // inner board padding

// ── Sub-components ─────────────────────────────────────────────────────────────

/** Inner yard box overlay — purely decorative */
function YardBox({ startRow, startCol, color }: { startRow: number; startCol: number; color: 'red'|'blue'|'green'|'yellow' }) {
  const palette = C[color];
  const slots = color === 'red'    ? RED_YARD
              : color === 'blue'   ? BLUE_YARD
              : color === 'green'  ? GREEN_YARD_SLOTS
              :                      YELLOW_YARD_SLOTS;

  return (
    <div style={{
      position:  'absolute',
      left:      (startCol + 1) * CP + PAD,
      top:       (startRow + 1) * CP + PAD,
      width:     4 * CP,
      height:    4 * CP,
      borderRadius: 12,
      background:   `${palette.inner}dd`,
      boxShadow:    `inset 0 2px 10px rgba(0,0,0,0.35), inset 0 -1px 0 rgba(255,255,255,0.15)`,
      zIndex:    2,
      pointerEvents: 'none',
    }}>
      {/* 4 token slot circles */}
      {slots.map(([sr, sc], i) => {
        // Slot position relative to inner box start
        const relRow = sr - (startRow + 1);
        const relCol = sc - (startCol + 1);
        return (
          <div key={i} style={{
            position:     'absolute',
            left:         relCol * CP + CP * 0.12,
            top:          relRow * CP + CP * 0.12,
            width:        CP * 0.76,
            height:       CP * 0.76,
            borderRadius: '50%',
            background:   'rgba(0,0,0,0.25)',
            border:       '1.5px solid rgba(255,255,255,0.15)',
            boxShadow:    'inset 0 2px 6px rgba(0,0,0,0.3)',
          }}/>
        );
      })}
    </div>
  );
}

/** Single crown token */
function TokenPiece({
  player, sz, pickable, nearFinish,
}: { player: 0|1; sz: number; pickable: boolean; nearFinish: boolean }) {
  const col = player === 0 ? C.red : C.blue;
  return (
    <div style={{
      position:     'relative',
      width:        sz,
      height:       sz,
      borderRadius: '50%',
      flexShrink:   0,
      cursor:       'pointer',
      background:   `radial-gradient(circle at 35% 28%, ${col.token1}, ${col.token2} 55%, ${col.token3})`,
      border:       `2px solid ${col.ring}`,
      boxShadow:    pickable
        ? `0 0 0 3px white, 0 0 0 5px ${col.ring}, 0 4px 12px rgba(0,0,0,0.5)`
        : `0 3px 8px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.3)`,
      transform:    pickable ? 'scale(1.2)' : 'scale(1)',
      transition:   'transform 0.12s, box-shadow 0.12s',
      display:      'flex',
      alignItems:   'center',
      justifyContent: 'center',
    }}>
      {/* Crown */}
      <span style={{
        fontSize:   sz * 0.44,
        lineHeight: 1,
        color:      'rgba(255,255,255,0.92)',
        textShadow: '0 1px 3px rgba(0,0,0,0.6)',
        userSelect: 'none',
        pointerEvents: 'none',
      }}>♔</span>
      {/* Gloss */}
      <div style={{
        position:     'absolute',
        top:          sz * 0.1,
        left:         sz * 0.15,
        width:        sz * 0.38,
        height:       sz * 0.22,
        background:   'rgba(255,255,255,0.5)',
        borderRadius: '50%',
        pointerEvents: 'none',
      }}/>
      {/* Near-finish crown badge */}
      {nearFinish && (
        <div style={{
          position:    'absolute',
          top:         -8,
          left:        '50%',
          transform:   'translateX(-50%)',
          fontSize:    8,
          lineHeight:  1,
          background:  '#ffd700',
          borderRadius: 4,
          padding:     '1px 3px',
          color:       '#7a4800',
          fontWeight:  900,
          whiteSpace:  'nowrap',
          boxShadow:   '0 1px 4px rgba(0,0,0,0.5)',
        }}>★</div>
      )}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

type Phase = 'roll'|'pick'|'ai'|'over';

export function Ludo() {
  const [tokens,      setTokens]      = useState<Token[]>(makeTokens);
  const [animSteps,   setAnimSteps]   = useState<number[]>(() => Array(8).fill(-1));
  const [player,      setPlayer]      = useState<0|1>(0);
  const [dice,        setDice]        = useState(0);
  const [dispDice,    setDispDice]    = useState(0);
  const [phase,       setPhase]       = useState<Phase>('roll');
  const [movable,     setMovable]     = useState<number[]>([]);
  const [msg,         setMsg]         = useState('Your turn! Roll the dice 🎲');
  const [winner,      setWinner]      = useState<0|1|null>(null);
  const [rolling,     setRolling]     = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [aiKey,       setAiKey]       = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearTimers() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }

  function transition(cur: 0|1, toks: Token[], extra: boolean) {
    if (allDone(toks, cur)) {
      setWinner(cur); setPhase('over');
      setMsg(cur === 0 ? '🏆 You Win!' : '🤖 Computer Wins!');
      return;
    }
    if (extra) {
      setMsg(cur === 0 ? 'Rolled 6 — roll again! 🎲' : 'Computer rolls again…');
      setPhase(cur === 0 ? 'roll' : 'ai');
      if (cur === 1) setAiKey(k => k + 1);
    } else {
      const np: 0|1 = cur === 0 ? 1 : 0;
      setPlayer(np);
      setPhase(np === 0 ? 'roll' : 'ai');
      setMsg(np === 0 ? 'Your turn! Roll the dice 🎲' : '🤖 Computer is thinking…');
      if (np === 1) setAiKey(k => k + 1);
    }
  }

  function animateToken(gi: number, _p: 0|1, fromSteps: number, toSteps: number, onDone: () => void) {
    clearTimers();
    setIsAnimating(true);
    const steps: number[] = [];
    for (let s = fromSteps + 1; s <= toSteps; s++) steps.push(s);
    if (steps.length === 0) { setIsAnimating(false); onDone(); return; }
    const MS = Math.max(80, Math.min(130, 650 / steps.length));
    steps.forEach((s, idx) => {
      const t = setTimeout(() => {
        setAnimSteps(prev => { const n = [...prev]; n[gi] = s; return n; });
      }, idx * MS);
      timers.current.push(t);
    });
    const done = setTimeout(() => {
      setIsAnimating(false);
      onDone();
    }, steps.length * MS + 120);
    timers.current.push(done);
  }

  function executeMove(gi: number, currentPlayer: 0|1, currentTokens: Token[], diceVal: number) {
    const fromSteps = currentTokens[gi].steps;
    const next = applyMove(currentTokens, gi, diceVal);
    setTokens(next);
    setAnimSteps(prev => {
      const n = [...prev];
      next.forEach((t, i) => { if (i !== gi && currentTokens[i].steps >= 0 && t.steps === -1) n[i] = -1; });
      return n;
    });
    animateToken(gi, currentPlayer, fromSteps, next[gi].steps, () => {
      transition(currentPlayer, next, diceVal === 6);
    });
  }

  function doRoll() {
    if (phase !== 'roll' || rolling || isAnimating) return;
    setRolling(true);
    let ticks = 0;
    const iv = setInterval(() => {
      setDispDice(Math.ceil(Math.random() * 6));
      if (++ticks < 9) return;
      clearInterval(iv);
      const val = Math.ceil(Math.random() * 6);
      setDice(val); setDispDice(val); setRolling(false);
      const indices = tokens.map((t,i)=>({t,i})).filter(({t})=>t.player===0&&canMove(t,val)).map(({i})=>i);
      if (indices.length === 0) {
        setMsg(`Rolled ${val} — no moves!`);
        const t = setTimeout(()=>{ setPlayer(1); setPhase('ai'); setMsg('🤖 Computer is thinking…'); setAiKey(k=>k+1); }, 1100);
        timers.current.push(t);
      } else if (indices.length === 1) {
        setMsg(`Rolled ${val}!`);
        executeMove(indices[0], 0, tokens, val);
      } else {
        setMovable(indices); setPhase('pick');
        setMsg(`Rolled ${val} — tap your token!`);
      }
    }, 80);
  }

  function doPick(gi: number) {
    if (!movable.includes(gi) || isAnimating) return;
    setMovable([]);
    setPhase('roll');
    executeMove(gi, 0, tokens, dice);
  }

  useEffect(() => {
    if (phase !== 'ai' || winner !== null) return;
    const snap = tokens;
    const t = setTimeout(() => {
      const val = Math.ceil(Math.random() * 6);
      setDice(val); setDispDice(val);
      const aiIdxs = snap.map((t,i)=>({t,i})).filter(({t})=>t.player===1&&canMove(t,val)).map(({i})=>i);
      if (aiIdxs.length === 0) {
        setMsg(`🤖 Rolled ${val} — no moves!`);
        const t2 = setTimeout(()=>{ setPlayer(0); setPhase('roll'); setMsg('Your turn! Roll the dice 🎲'); }, 900);
        timers.current.push(t2);
        return;
      }
      let best = aiIdxs[0], bestScore = -Infinity;
      aiIdxs.forEach(gi => {
        const tok = snap[gi];
        let score = tok.steps === -1 ? 50 : tok.steps;
        const ns = tok.steps === -1 ? 0 : tok.steps + val;
        if (ns < 52) {
          const ai = (BLUE_ENTRY + ns) % 52;
          if (snap.some(ot=>ot.player===0&&ot.steps>=0&&ot.steps<52&&absIdx(0,ot.steps)===ai&&!SAFE.has(ai)))
            score += 200;
        }
        if (score > bestScore) { bestScore = score; best = gi; }
      });
      const captured = (() => {
        const ns = snap[best].steps === -1 ? 0 : snap[best].steps + val;
        if (ns >= 52) return false;
        const ai = (BLUE_ENTRY + ns) % 52;
        return snap.some(ot=>ot.player===0&&ot.steps>=0&&ot.steps<52&&absIdx(0,ot.steps)===ai&&!SAFE.has(ai));
      })();
      setMsg(captured ? `🤖 Rolled ${val} — captures your token! 💀` : `🤖 Rolled ${val}`);
      executeMove(best, 1, snap, val);
    }, 500 + Math.random() * 300);
    timers.current.push(t);
    return () => clearTimeout(t);
  }, [phase, winner, aiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Build visual cell map
  const byCell = new Map<string, {tok: Token; gi: number}[]>();
  tokens.forEach((t, gi) => {
    const pos = getPos(t.player, t.idx, animSteps[gi]);
    if (!pos) return;
    const k = `${pos[0]},${pos[1]}`;
    byCell.set(k, [...(byCell.get(k) ?? []), {tok: t, gi}]);
  });

  function reset() {
    clearTimers();
    const fresh = makeTokens();
    setTokens(fresh); setAnimSteps(Array(8).fill(-1));
    setPlayer(0); setDice(0); setDispDice(0); setPhase('roll');
    setMovable([]); setWinner(null); setRolling(false); setIsAnimating(false);
    setAiKey(0); setMsg('Your turn! Roll the dice 🎲');
  }

  const redHome  = tokens.filter(t=>t.player===0&&t.steps>=57).length;
  const blueHome = tokens.filter(t=>t.player===1&&t.steps>=57).length;

  // ── Dice display helper ────────────────────────────────────────────────────
  function renderDiceFace(val: number) {
    const PIPS: Record<number,[number,number][]> = {
      1: [[50,50]],
      2: [[25,25],[75,75]],
      3: [[25,25],[50,50],[75,75]],
      4: [[25,25],[75,25],[25,75],[75,75]],
      5: [[25,25],[75,25],[50,50],[25,75],[75,75]],
      6: [[25,22],[75,22],[25,50],[75,50],[25,78],[75,78]],
    };
    if (val < 1 || val > 6) return <span style={{ fontSize: 32 }}>🎲</span>;
    const pips = PIPS[val];
    return (
      <div style={{
        width:48, height:48,
        background: player===0
          ? 'linear-gradient(135deg,#fff5f5,#ffffff)'
          : 'linear-gradient(135deg,#f0f5ff,#ffffff)',
        borderRadius:10,
        border: `2.5px solid ${player===0?C.red.ring:C.blue.ring}`,
        boxShadow: `0 3px 10px rgba(0,0,0,0.25), 0 0 0 1px rgba(255,255,255,0.6)`,
        position:'relative', flexShrink:0,
      }}>
        {pips.map(([x,y],i)=>(
          <div key={i} style={{
            position:'absolute',
            left:`calc(${x}% - 5px)`,
            top:`calc(${y}% - 5px)`,
            width:10, height:10,
            borderRadius:'50%',
            background: player===0 ? C.red.inner : C.blue.inner,
            boxShadow:`0 1px 3px rgba(0,0,0,0.3)`,
          }}/>
        ))}
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className="flex flex-col items-center gap-0 select-none w-full"
      style={{
        fontFamily: "'Segoe UI', system-ui, sans-serif",
        background: 'radial-gradient(ellipse at 50% 40%, #4a1070 0%, #1a0035 100%)',
        borderRadius: 22,
        padding: '14px 10px 18px',
        boxShadow: '0 8px 40px rgba(0,0,0,0.7)',
      }}
    >
      {/* ── Player panels (top) ───────────────────────────────────────────── */}
      <div style={{ width:'100%', display:'flex', justifyContent:'space-between', alignItems:'center', padding:'0 2px 10px' }}>

        {/* Green yard label (decorative) */}
        <div style={{ textAlign:'center', opacity:0.45 }}>
          <div style={{ fontSize:8, color:'#a5d6a7', letterSpacing:1, textTransform:'uppercase' }}>Top Left</div>
          <div style={{ display:'flex', gap:2, marginTop:3 }}>
            {[0,1,2,3].map(i=>(
              <div key={i} style={{ width:7,height:7,borderRadius:'50%',background:C.green.inner,border:'1px solid rgba(255,255,255,0.3)' }}/>
            ))}
          </div>
        </div>

        {/* Blue (Computer) */}
        <div style={{ textAlign:'center' }}>
          <div style={{
            background: player===1 ? `linear-gradient(135deg,${C.blue.inner},${C.blue.yard})` : 'rgba(255,255,255,0.08)',
            borderRadius:12, padding:'6px 14px',
            border: player===1 ? `2px solid ${C.blue.ring}` : '2px solid transparent',
            boxShadow: player===1 ? `0 0 14px rgba(68,138,255,0.55)` : 'none',
            transition:'all 0.3s',
          }}>
            <div style={{ color:'rgba(255,255,255,0.55)', fontSize:10, letterSpacing:1 }}>🤖 COMPUTER</div>
            <div style={{ color:'white', fontWeight:900, fontSize:18, lineHeight:1 }}>
              {blueHome}<span style={{ fontSize:12, fontWeight:400, color:'rgba(255,255,255,0.45)' }}>/4</span>
            </div>
          </div>
          <div style={{ display:'flex', gap:3, justifyContent:'center', marginTop:4 }}>
            {[0,1,2,3].map(i=>(
              <div key={i} style={{
                width:8,height:8,borderRadius:'50%',
                background: tokens.filter(t=>t.player===1&&t.steps>=57).length>i ? C.blue.ring : 'rgba(255,255,255,0.2)',
                transition:'background 0.3s',
              }}/>
            ))}
          </div>
        </div>
      </div>

      {/* ── Board ─────────────────────────────────────────────────────────── */}
      <div
        style={{
          position:     'relative',
          width:        15*CP + 2*PAD,
          height:       15*CP + 2*PAD,
          background:   '#f8f0e0',
          border:       '4px solid #c4782f',
          borderRadius: 14,
          boxShadow:    '0 0 0 2px rgba(255,255,255,0.15), 0 8px 30px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.3)',
          flexShrink:   0,
          overflow:     'hidden',
        }}
      >
        {/* Yard inner box overlays */}
        <YardBox startRow={0}  startCol={0}  color="green"  />
        <YardBox startRow={0}  startCol={9}  color="blue"   />
        <YardBox startRow={9}  startCol={0}  color="red"    />
        <YardBox startRow={9}  startCol={9}  color="yellow" />

        {/* All cells */}
        {Array.from({length:15}, (_,r) => Array.from({length:15}, (_,c) => {
          const key  = `${r},${c}`;
          const kind = CELL_MAP.get(key);
          if (!kind) return null;

          const items = byCell.get(key) ?? [];
          const isTarget = movable.some(gi => {
            const p = getPos(tokens[gi].player, tokens[gi].idx, animSteps[gi]);
            return p?.[0]===r && p?.[1]===c;
          });

          const isSlot = (
            RED_YARD.some(([sr,sc])=>sr===r&&sc===c) ||
            BLUE_YARD.some(([sr,sc])=>sr===r&&sc===c) ||
            GREEN_YARD_SLOTS.some(([sr,sc])=>sr===r&&sc===c) ||
            YELLOW_YARD_SLOTS.some(([sr,sc])=>sr===r&&sc===c)
          );

          const cellStyle: CSSProperties = {
            position:    'absolute',
            left:        c*CP + PAD,
            top:         r*CP + PAD,
            width:       CP,
            height:      CP,
            boxSizing:   'border-box',
            display:     'flex',
            alignItems:  'center',
            justifyContent: 'center',
            zIndex:      isTarget ? 8 : items.length > 0 ? 7 : 3,
            ...cellBg(kind, r, c),
            ...(isTarget ? { outline: '2.5px solid #ffd600', outlineOffset: '-1px' } : {}),
          };

          return (
            <div
              key={key}
              style={cellStyle}
              onClick={() => {
                if (isTarget && items.length) {
                  const redItem = items.find(x=>x.tok.player===0);
                  if (redItem) doPick(redItem.gi);
                }
              }}
            >
              {/* Safe star */}
              {kind === 'safe' && !items.length && (
                <div style={{
                  width:CP*0.52, height:CP*0.52,
                  borderRadius:'50%',
                  background:'rgba(180,120,0,0.12)',
                  display:'flex', alignItems:'center', justifyContent:'center',
                }}>
                  <span style={{ fontSize:CP*0.28, color:'#b8860b', lineHeight:1 }}>★</span>
                </div>
              )}

              {/* Colored path entry safe star */}
              {(kind==='path_red'||kind==='path_blue'||kind==='path_yellow'||kind==='path_green') && SAFE.has(
                PATH.findIndex(([pr,pc])=>pr===r&&pc===c)
              ) && !items.length && (
                <span style={{ fontSize:CP*0.28, color:'rgba(0,0,0,0.4)', lineHeight:1 }}>★</span>
              )}

              {/* Empty slot indicator (yard token positions with no token) */}
              {isSlot && !items.length && (
                <div style={{
                  width:CP*0.72, height:CP*0.72, borderRadius:'50%',
                  background:'rgba(0,0,0,0.2)',
                  border:'1.5px solid rgba(255,255,255,0.25)',
                  boxShadow:'inset 0 2px 4px rgba(0,0,0,0.3)',
                  zIndex:5,
                }}/>
              )}

              {/* Tokens */}
              {items.length > 0 && (
                <div style={{
                  display:'flex', flexWrap:'wrap', gap:1.5,
                  width:'100%', height:'100%', padding:2,
                  alignItems:'center', justifyContent:'center',
                  position:'relative', zIndex:9,
                }}>
                  {items.map(({tok, gi}, ti) => {
                    const pickable    = movable.includes(gi);
                    const nearFinish  = tok.steps >= 48 && tok.steps < 57;
                    const sz = items.length > 2 ? CP*0.32 : items.length > 1 ? CP*0.44 : CP*0.74;
                    return (
                      <div key={ti} onClick={e=>{e.stopPropagation(); doPick(gi);}}>
                        <TokenPiece player={tok.player} sz={sz} pickable={pickable} nearFinish={nearFinish}/>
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
            position:'absolute', inset:0, zIndex:20,
            background:'rgba(0,0,0,0.82)', backdropFilter:'blur(6px)',
            display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:14,
          }}>
            <div style={{ fontSize:64, lineHeight:1 }}>{winner===0?'🏆':'🤖'}</div>
            <div style={{ color:'white', fontSize:26, fontWeight:900, textShadow:'0 2px 10px rgba(0,0,0,0.8)' }}>
              {winner===0?'You Win!':'Computer Wins!'}
            </div>
            <button onClick={reset} style={{
              padding:'12px 32px', borderRadius:16,
              background:`linear-gradient(135deg,${winner===0?'#fbbf24,#d97706':'#60a5fa,#2563eb'})`,
              color:'white', fontWeight:900, fontSize:16,
              border:'none', cursor:'pointer',
              boxShadow:'0 4px 20px rgba(0,0,0,0.4)',
            }}>
              🎲 Play Again
            </button>
          </div>
        )}
      </div>

      {/* ── Player panels (bottom) ──────────────────────────────────────── */}
      <div style={{ width:'100%', display:'flex', justifyContent:'space-between', alignItems:'center', padding:'10px 2px 0' }}>

        {/* Red (Human) */}
        <div style={{ textAlign:'center' }}>
          <div style={{
            background: player===0 ? `linear-gradient(135deg,${C.red.inner},${C.red.yard})` : 'rgba(255,255,255,0.08)',
            borderRadius:12, padding:'6px 14px',
            border: player===0 ? `2px solid ${C.red.ring}` : '2px solid transparent',
            boxShadow: player===0 ? `0 0 14px rgba(255,82,82,0.55)` : 'none',
            transition:'all 0.3s',
          }}>
            <div style={{ color:'rgba(255,255,255,0.55)', fontSize:10, letterSpacing:1 }}>👤 YOU</div>
            <div style={{ color:'white', fontWeight:900, fontSize:18, lineHeight:1 }}>
              {redHome}<span style={{ fontSize:12, fontWeight:400, color:'rgba(255,255,255,0.45)' }}>/4</span>
            </div>
          </div>
          <div style={{ display:'flex', gap:3, justifyContent:'center', marginTop:4 }}>
            {[0,1,2,3].map(i=>(
              <div key={i} style={{
                width:8,height:8,borderRadius:'50%',
                background: redHome>i ? C.red.ring : 'rgba(255,255,255,0.2)',
                transition:'background 0.3s',
              }}/>
            ))}
          </div>
        </div>

        {/* Dice + Roll button (center) */}
        <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:8 }}>
          {dispDice > 0 && renderDiceFace(dispDice)}
          {phase==='roll' && winner===null && (
            <button
              onClick={doRoll}
              disabled={rolling||isAnimating}
              style={{
                padding:'9px 22px', borderRadius:14,
                background: rolling||isAnimating
                  ? 'rgba(255,255,255,0.12)'
                  : `linear-gradient(135deg,${C.red.inner},${C.red.yard})`,
                color:'white', fontWeight:900, fontSize:13,
                border:'none', cursor: rolling||isAnimating ? 'not-allowed' : 'pointer',
                boxShadow: rolling||isAnimating ? 'none' : '0 3px 14px rgba(229,57,53,0.55)',
                opacity: rolling||isAnimating ? 0.55 : 1,
                transition:'all 0.2s',
                letterSpacing:0.5,
              }}
            >
              {rolling ? '🎲 Rolling…' : isAnimating ? '⏳ Moving…' : '🎲 ROLL'}
            </button>
          )}
          {phase==='ai' && (
            <div style={{ color:'rgba(100,180,255,0.8)', fontSize:11, animation:'pulse 1s infinite' }}>
              🤖 Computer…
            </div>
          )}
          {phase==='pick' && !isAnimating && (
            <div style={{ color:'#ffd600', fontSize:11, fontWeight:700 }}>
              👆 Tap token
            </div>
          )}
        </div>

        {/* Yellow yard label (decorative) */}
        <div style={{ textAlign:'center', opacity:0.45 }}>
          <div style={{ fontSize:8, color:'#ffcc80', letterSpacing:1, textTransform:'uppercase' }}>Bot Right</div>
          <div style={{ display:'flex', gap:2, marginTop:3 }}>
            {[0,1,2,3].map(i=>(
              <div key={i} style={{ width:7,height:7,borderRadius:'50%',background:C.yellow.inner,border:'1px solid rgba(255,255,255,0.3)' }}/>
            ))}
          </div>
        </div>
      </div>

      {/* Status message */}
      <div style={{
        marginTop:10, padding:'6px 18px',
        background:'rgba(0,0,0,0.3)', borderRadius:20,
        color:'rgba(255,255,255,0.75)', fontSize:12, fontWeight:500,
        border:'1px solid rgba(255,255,255,0.08)',
        textAlign:'center',
      }}>
        {msg}
      </div>

      {/* Reset */}
      <button
        onClick={reset}
        style={{
          marginTop:8, display:'flex', alignItems:'center', gap:4,
          background:'none', border:'none', cursor:'pointer',
          color:'rgba(255,255,255,0.2)', fontSize:11,
        }}
      >
        <RotateCcw size={10}/> Restart
      </button>
    </div>
  );
}
