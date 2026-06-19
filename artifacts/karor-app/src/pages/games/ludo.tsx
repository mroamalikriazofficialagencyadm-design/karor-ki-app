/**
 * ludo.tsx — Premium 4-Player Ludo (Ludo Star style)
 *
 * 4 players: Red (You) vs Blue (Alex) + Yellow (Sara) + Green (Raza) [AI]
 *  • Every yard is populated with its matching-color tokens
 *  • Each color exits its own yard and enters the path at its own entry point
 *  • Tokens slide step-by-step via CSS transitions — no jumping
 *  • No CPU/robot labels anywhere — all opponents look human
 */

import { useState, useEffect, useRef, CSSProperties } from "react";
import { Settings, Info, X, Smile, MessageCircle, RotateCcw, Gem } from "lucide-react";

// ── Board geometry ─────────────────────────────────────────────────────────────

const PATH: [number, number][] = [
  [6,1],[6,2],[6,3],[6,4],[6,5],          //  0– 4  Red entry lane
  [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],    //  5–10
  [0,7],[0,8],                             // 11–12
  [1,8],[2,8],[3,8],[4,8],[5,8],          // 13–17  Blue entry lane
  [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],// 18–23
  [7,14],[8,14],                           // 24–25
  [8,13],[8,12],[8,11],[8,10],[8,9],       // 26–30  Yellow entry lane
  [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],// 31–36
  [14,7],[14,6],                           // 37–38
  [13,6],[12,6],[11,6],[10,6],[9,6],       // 39–43  Green entry lane
  [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],    // 44–49
  [7,0],[6,0],                             // 50–51
];

// Home lanes (steps 51–55) — each ordered from border toward centre [7,7]
// Transition cell (step 50 for every player) is on the shared PATH, adjacent to HOME[0]:
//   Red   step 50 = PATH[37]=[14,7]  → HOME[0]=[13,7] (one step UP   into col 7)
//   Blue  step 50 = PATH[11]=[0,7]   → HOME[0]=[1,7]  (one step DOWN into col 7)
//   Yellow step 50= PATH[24]=[7,14]  → HOME[0]=[7,13] (one step LEFT into row 7)
//   Green step 50 = PATH[50]=[7,0]   → HOME[0]=[7,1]  (one step RIGHT into row 7)
// Red   (bottom-left yard):  col 7, rows 13→9  (enters from south, goes UP)
// Blue  (top-right  yard):   col 7, rows 1→5   (enters from north, goes DOWN)
// Yellow(bottom-right yard): row 7, cols 13→9  (enters from east,  goes LEFT)
// Green (top-left   yard):   row 7, cols 1→5   (enters from west,  goes RIGHT)
const RED_HOME:    [number,number][] = [[13,7],[12,7],[11,7],[10,7],[9,7]];
const BLUE_HOME:   [number,number][] = [[1,7],[2,7],[3,7],[4,7],[5,7]];
const YELLOW_HOME: [number,number][] = [[7,13],[7,12],[7,11],[7,10],[7,9]];
const GREEN_HOME:  [number,number][] = [[7,1],[7,2],[7,3],[7,4],[7,5]];

const HOMES = [RED_HOME, BLUE_HOME, YELLOW_HOME, GREEN_HOME] as const;

// Yard token slots (initial positions, steps = -1)
const RED_YARD:    [number,number][] = [[10,1],[10,3],[12,1],[12,3]];
const BLUE_YARD:   [number,number][] = [[2,10],[2,12],[4,10],[4,12]];
const YELLOW_YARD: [number,number][] = [[10,10],[10,12],[12,10],[12,12]];
const GREEN_YARD:  [number,number][] = [[2,1],[2,3],[4,1],[4,3]];

const YARDS = [RED_YARD, BLUE_YARD, YELLOW_YARD, GREEN_YARD] as const;

// Each player's entry step on PATH — aligned with yard positions:
//   Red  (player 0, bottom-left) enters at PATH[39]=[13,6] (right side of Red yard)
//   Blue (player 1, top-right)   enters at PATH[13]=[1,8]  (left side of Blue yard)
//   Yellow (player 2, bottom-right) enters at PATH[26]=[8,13] (top of Yellow yard)
//   Green (player 3, top-left)   enters at PATH[0]=[6,1]   (bottom of Green yard)
const ENTRIES = [39, 13, 26, 0] as const;

const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// ── Fixed clockwise turn sequences ──────────────────────────────────────────────
// 4P:  Red → Green → Blue → Yellow → Red …   (player indices 0→3→1→2→0)
// 2P:  Red → Blue → Red …                     (player indices 0→1→0)
const TURN_SEQ: Record<2|4, readonly P4[]> = {
  2: [0, 1],
  4: [0, 3, 1, 2],
} as const;

function nextPlayer(cur: P4, count: 2|4): P4 {
  const seq = TURN_SEQ[count];
  const i   = seq.indexOf(cur);
  return seq[(i + 1) % seq.length] as P4;
}

// ── Color palette — matching Ludo Star reference ────────────────────────────────

const C = {
  red: {
    yard:   '#c62828', inner:  '#f44336',
    path:   '#ffcdd2', home:   ['#ffcdd2','#f44336'] as [string,string],
    token1: '#ff8a80', token2: '#f44336', token3: '#b71c1c',
    ring:   '#ff5252',
  },
  blue: {
    yard:   '#1565c0', inner:  '#2979ff',
    path:   '#bbdefb', home:   ['#bbdefb','#2979ff'] as [string,string],
    token1: '#82b1ff', token2: '#2979ff', token3: '#0d47a1',
    ring:   '#448aff',
  },
  yellow: {
    yard:   '#c47600', inner:  '#f5a623',
    path:   '#ffe0b2', home:   ['#ffe0b2','#f5a623'] as [string,string],
    token1: '#ffcc80', token2: '#f5a623', token3: '#e65100',
    ring:   '#ffb74d',
  },
  green: {
    yard:   '#2e7d32', inner:  '#43a047',
    path:   '#c8e6c9', home:   ['#c8e6c9','#43a047'] as [string,string],
    token1: '#a5d6a7', token2: '#43a047', token3: '#1b5e20',
    ring:   '#69f0ae',
  },
} as const;

// Indexed palette for 4-player lookups: [Red, Blue, Yellow, Green]
const CP_ARR = [C.red, C.blue, C.yellow, C.green] as const;

// ── Cell map ───────────────────────────────────────────────────────────────────

type CellKind =
  | 'path' | 'safe'
  | 'path_red' | 'path_blue' | 'path_yellow' | 'path_green'
  | 'entry_red' | 'entry_blue' | 'entry_yellow' | 'entry_green'
  | 'home_red'  | 'home_blue' | 'home_yellow' | 'home_green'
  | 'yard_red'  | 'yard_blue' | 'yard_green'  | 'yard_yellow'
  | 'center';

function buildCellMap() {
  const m = new Map<string, CellKind>();
  for (let r = 0; r <= 5;  r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'yard_green');
  for (let r = 0; r <= 5;  r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'yard_blue');
  for (let r = 9; r <= 14; r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'yard_red');
  for (let r = 9; r <= 14; r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'yard_yellow');

  PATH.forEach(([r,c], i) => {
    // Entry squares (first cell of each exclusive lane = where tokens leave the yard)
    if      (i === 39) m.set(`${r},${c}`, 'entry_red');
    else if (i === 13) m.set(`${r},${c}`, 'entry_blue');
    else if (i === 26) m.set(`${r},${c}`, 'entry_yellow');
    else if (i === 0)  m.set(`${r},${c}`, 'entry_green');
    // Exclusive approach lanes (steps 1-4 of each lane, after the entry cell)
    else if (i >= 1  && i <= 4)  m.set(`${r},${c}`, 'path_green');
    else if (i >= 14 && i <= 17) m.set(`${r},${c}`, 'path_blue');
    else if (i >= 27 && i <= 30) m.set(`${r},${c}`, 'path_yellow');
    else if (i >= 40 && i <= 43) m.set(`${r},${c}`, 'path_red');
    else if (SAFE.has(i))        m.set(`${r},${c}`, 'safe');
    else                          m.set(`${r},${c}`, 'path');
  });

  RED_HOME.forEach(([r,c])    => m.set(`${r},${c}`, 'home_red'));
  BLUE_HOME.forEach(([r,c])   => m.set(`${r},${c}`, 'home_blue'));
  YELLOW_HOME.forEach(([r,c]) => m.set(`${r},${c}`, 'home_yellow'));
  GREEN_HOME.forEach(([r,c])  => m.set(`${r},${c}`, 'home_green'));
  for (let r = 6; r <= 8; r++) for (let c = 6; c <= 8; c++) m.set(`${r},${c}`, 'center');
  return m;
}
const CELL_MAP = buildCellMap();

function cellBg(kind: CellKind, r: number, c: number): CSSProperties {
  switch (kind) {
    case 'yard_red':    return { background: (r===9||r===14||c===0||c===5)  ? C.red.yard    : C.red.inner,    border: 'none' };
    case 'yard_blue':   return { background: (r===0||r===5||c===9||c===14)  ? C.blue.yard   : C.blue.inner,   border: 'none' };
    case 'yard_green':  return { background: (r===0||r===5||c===0||c===5)   ? C.green.yard  : C.green.inner,  border: 'none' };
    case 'yard_yellow': return { background: (r===9||r===14||c===9||c===14) ? C.yellow.yard : C.yellow.inner, border: 'none' };
    // Premium path tiles — subtle warm gradient with depth
    case 'path':        return { background: 'linear-gradient(145deg,#ffffff 0%,#f7f4ee 55%,#ede8df 100%)', border: '0.5px solid #d6cfc4', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9),inset 0 -1px 0 rgba(0,0,0,0.06)' };
    // Safe tiles — warm ivory with golden accent
    case 'safe':        return { background: 'linear-gradient(145deg,#fffdf5 0%,#fff8e1 100%)', border: '1px solid rgba(255,215,0,0.55)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.9),inset 0 0 6px rgba(255,215,0,0.12)' };
    // Exclusive approach lanes
    case 'path_red':    return { background: `linear-gradient(145deg,${C.red.path},${C.red.path}cc)`,       border: `0.5px solid ${C.red.inner}50`,    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.5)` };
    case 'path_blue':   return { background: `linear-gradient(145deg,${C.blue.path},${C.blue.path}cc)`,     border: `0.5px solid ${C.blue.inner}50`,   boxShadow: `inset 0 1px 0 rgba(255,255,255,0.5)` };
    case 'path_yellow': return { background: `linear-gradient(145deg,${C.yellow.path},${C.yellow.path}cc)`, border: `0.5px solid ${C.yellow.inner}70`, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.5)` };
    case 'path_green':  return { background: `linear-gradient(145deg,${C.green.path},${C.green.path}cc)`,   border: `0.5px solid ${C.green.inner}50`,  boxShadow: `inset 0 1px 0 rgba(255,255,255,0.5)` };
    // ── Premium Entry Squares — gateway tiles where tokens first leave the yard ──
    case 'entry_red':    return { background: `radial-gradient(circle at 40% 36%,#ff9e9e 0%,${C.red.inner} 55%,${C.red.yard} 100%)`, border: '1.5px solid #ffd700', boxShadow: 'inset 0 1px 3px rgba(255,255,255,0.6),0 0 6px rgba(255,215,0,0.35)' };
    case 'entry_blue':   return { background: `radial-gradient(circle at 40% 36%,#82caff 0%,${C.blue.inner} 55%,${C.blue.yard} 100%)`, border: '1.5px solid #ffd700', boxShadow: 'inset 0 1px 3px rgba(255,255,255,0.6),0 0 6px rgba(255,215,0,0.35)' };
    case 'entry_yellow': return { background: `radial-gradient(circle at 40% 36%,#ffe080 0%,${C.yellow.inner} 55%,${C.yellow.yard} 100%)`, border: '1.5px solid #ffd700', boxShadow: 'inset 0 1px 3px rgba(255,255,255,0.6),0 0 6px rgba(255,215,0,0.35)' };
    case 'entry_green':  return { background: `radial-gradient(circle at 40% 36%,#80e880 0%,${C.green.inner} 55%,${C.green.yard} 100%)`, border: '1.5px solid #ffd700', boxShadow: 'inset 0 1px 3px rgba(255,255,255,0.6),0 0 6px rgba(255,215,0,0.35)' };
    // Red home = col 7 rows 13→9 (going UP): gradient bottom→top
    case 'home_red':    return { background: `linear-gradient(0deg,${C.red.path},${C.red.inner})`,         border: '0.5px solid #ef9a9a', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)' };
    // Blue home = col 7 rows 1→5 (going DOWN): gradient top→bottom
    case 'home_blue':   return { background: `linear-gradient(180deg,${C.blue.path},${C.blue.inner})`,     border: '0.5px solid #90caf9', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)' };
    // Yellow home = row 7 cols 13→9 (going LEFT): gradient right→left
    case 'home_yellow': return { background: `linear-gradient(270deg,${C.yellow.path},${C.yellow.inner})`, border: '0.5px solid #ffcc80', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)' };
    // Green home = row 7 cols 1→5 (going RIGHT): gradient left→right
    case 'home_green':  return { background: `linear-gradient(90deg,${C.green.path},${C.green.inner})`,    border: '0.5px solid #a5d6a7', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4)' };
    case 'center':      return centerCellBg(r, c);
    default:            return {};
  }
}

function centerCellBg(r: number, c: number): CSSProperties {
  if (r===7 && c===7) return {
    // Arms: Blue=top, Yellow=right, Red=bottom, Green=left (matching updated ENTRIES/HOME)
    background: `conic-gradient(from 0deg, ${C.blue.inner} 0deg 90deg, ${C.yellow.inner} 90deg 180deg, ${C.red.inner} 180deg 270deg, ${C.green.inner} 270deg 360deg)`,
    border: 'none',
  };
  // [7,6] — Green home approach from left (Green home goes right cols 1→5)
  if (r===7 && c===6) return { background: `linear-gradient(90deg,${C.green.path},${C.green.inner})`,    border: 'none' };
  // [7,8] — Yellow home approach from right (Yellow home goes left cols 13→9)
  if (r===7 && c===8) return { background: `linear-gradient(270deg,${C.yellow.path},${C.yellow.inner})`, border: 'none' };
  // [6,7] — Blue home approach from top (Blue home goes down rows 1→5)
  if (r===6 && c===7) return { background: `linear-gradient(180deg,${C.blue.path},${C.blue.inner})`,     border: 'none' };
  // [8,7] — Red home approach from bottom (Red home goes up rows 13→9)
  if (r===8 && c===7) return { background: `linear-gradient(0deg,${C.red.path},${C.red.inner})`,         border: 'none' };
  return { background: '#f8f8f8', border: 'none' };
}

// Arrows show the direction tokens travel through each exclusive lane
// Green lane (PATH 0-4) goes RIGHT, Blue lane (13-17) goes DOWN,
// Yellow lane (26-30) goes LEFT, Red lane (39-43) goes UP
const PATH_ARROWS: Record<number, string> = {
  0:'→',1:'→',2:'→',3:'→',4:'→',
  13:'↓',14:'↓',15:'↓',16:'↓',17:'↓',
  26:'←',27:'←',28:'←',29:'←',30:'←',
  39:'↑',40:'↑',41:'↑',42:'↑',43:'↑',
};
function pathArrow(r: number, c: number): string {
  const pi = PATH.findIndex(([pr,pc]) => pr===r && pc===c);
  return PATH_ARROWS[pi] ?? '';
}

// ── Token model ────────────────────────────────────────────────────────────────

type P4 = 0|1|2|3;
interface Token { player: P4; idx: number; steps: number }

/** 2P → 8 tokens (Red + Blue), 4P → 16 tokens (all four) */
function makeTokensFor(count: 2|4): Token[] {
  const players: P4[] = count === 2 ? [0, 1] : [0, 1, 2, 3];
  return players.flatMap(p => [0,1,2,3].map(idx => ({ player: p, idx, steps: -1 })));
}
function makeTokens(): Token[] { return makeTokensFor(4); }

function getPos(player: P4, idx: number, steps: number): [number,number] | null {
  if (steps < 0)   return YARDS[player][idx];
  if (steps >= 56) return null;                        // step 56+ = centre (done)
  if (steps >= 51) return HOMES[player][steps - 51];  // steps 51-55 = home column
  return PATH[(ENTRIES[player] + steps) % 52];        // steps 0-50 = shared circuit
}

function absIdx(player: P4, steps: number): number {
  if (steps < 0 || steps >= 52) return -1;
  return (ENTRIES[player] + steps) % 52;
}

/**
 * Returns which player "owns" the exclusive approach lane that contains
 * absolute PATH index `ai`, or null if it's a shared cell.
 * Each player's exclusive lane = their first 5 steps (PATH indices ENTRIES[p]..ENTRIES[p]+4).
 */
function exclusiveOwner(ai: number): P4 | null {
  for (let p = 0; p < 4; p++) {
    for (let i = 0; i < 5; i++) {
      if ((ENTRIES[p as P4] + i) % 52 === ai) return p as P4;
    }
  }
  return null;
}

function canMove(t: Token, dice: number) {
  if (t.steps >= 56) return false;
  if (t.steps === -1) return dice === 6;
  // Home-column exclusivity is enforced by HOMES arrays; shared path is fully open.
  return t.steps + dice <= 56;
}

function applyMove(toks: Token[], gi: number, dice: number): Token[] {
  const next = toks.map(t => ({ ...t }));
  const t = next[gi];
  t.steps = t.steps === -1 ? 0 : t.steps + dice;
  // Capture only applies on the shared path (steps 0–50); home column is exclusive
  if (t.steps >= 0 && t.steps < 51) {
    const ai = absIdx(t.player, t.steps);
    if (!SAFE.has(ai)) {
      next.forEach((ot, oi) => {
        if (oi !== gi && ot.player !== t.player && ot.steps >= 0 && ot.steps < 51 && absIdx(ot.player, ot.steps) === ai)
          next[oi] = { ...ot, steps: -1 };
      });
    }
  }
  return next;
}

function allDone(toks: Token[], p: P4) {
  return toks.filter(t => t.player === p).every(t => t.steps >= 56);
}

// ── Visual constants ───────────────────────────────────────────────────────────

const CP  = 26;
const PAD = 3;

// ── Yard inner box ─────────────────────────────────────────────────────────────

const YARD_COLOR_KEYS = ['red', 'blue', 'yellow', 'green'] as const;
type YardColor = typeof YARD_COLOR_KEYS[number];

function YardBox({ startRow, startCol, color }: { startRow: number; startCol: number; color: YardColor }) {
  const palette = C[color];
  const slots = YARDS[YARD_COLOR_KEYS.indexOf(color) as P4];
  return (
    <div style={{
      position: 'absolute',
      left: (startCol + 1) * CP + PAD, top: (startRow + 1) * CP + PAD,
      width: 4 * CP, height: 4 * CP,
      borderRadius: 13,
      background: `${palette.inner}e0`,
      boxShadow: `inset 0 2px 12px rgba(0,0,0,0.38), inset 0 -1px 0 rgba(255,255,255,0.2)`,
      zIndex: 2, pointerEvents: 'none',
    }}>
      {slots.map(([sr, sc], i) => {
        const relRow = sr - (startRow + 1);
        const relCol = sc - (startCol + 1);
        return (
          <div key={i} style={{
            position: 'absolute',
            left: relCol * CP + CP * 0.07, top: relRow * CP + CP * 0.07,
            width: CP * 0.86, height: CP * 0.86,
            borderRadius: '50%',
            background: 'rgba(0,0,0,0.28)',
            border: '2px solid rgba(255,255,255,0.32)',
            boxShadow: 'inset 0 3px 8px rgba(0,0,0,0.45), 0 1px 0 rgba(255,255,255,0.1)',
          }}/>
        );
      })}
    </div>
  );
}

// ── Premium 3D-metallic token ──────────────────────────────────────────────────

function TokenPiece({ player, sz, pickable, nearFinish }: {
  player: P4; sz: number; pickable: boolean; nearFinish: boolean;
}) {
  const col = CP_ARR[player];
  return (
    <div style={{
      position: 'relative',
      width: sz, height: sz,
      borderRadius: '50%',
      cursor: pickable ? 'pointer' : 'default',
      // Multi-stop radial for realistic sphere depth
      background: [
        `radial-gradient(circle at 32% 28%,`,
        `  ${col.token1} 0%,`,
        `  ${col.token2} 42%,`,
        `  ${col.token3} 72%,`,
        `  rgba(0,0,0,0.35) 100%)`,
      ].join(''),
      // Outer chrome ring
      border: '2px solid rgba(255,255,255,0.92)',
      boxShadow: pickable
        ? `0 0 0 3px ${col.ring}, 0 0 0 5px ${col.ring}44, 0 0 20px ${col.ring}cc, 0 5px 16px rgba(0,0,0,0.65), inset 0 2px 0 rgba(255,255,255,0.5)`
        : `0 0 0 1.5px ${col.ring}60, 0 3px 10px rgba(0,0,0,0.55), inset 0 2px 0 rgba(255,255,255,0.45)`,
      transform: pickable ? 'scale(1.3)' : 'scale(1)',
      transition: 'transform 0.14s, box-shadow 0.14s',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {/* Crown emblem */}
      <span style={{
        fontSize: sz * 0.48, lineHeight: 1, color: 'rgba(255,255,255,0.97)',
        textShadow: `0 1px 4px rgba(0,0,0,0.75), 0 0 8px ${col.ring}cc`,
        userSelect: 'none', pointerEvents: 'none', zIndex: 2,
        filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.5))',
      }}>♔</span>
      {/* Primary gloss — top-left bright ellipse */}
      <div style={{
        position: 'absolute', top: sz * 0.07, left: sz * 0.11,
        width: sz * 0.44, height: sz * 0.22,
        background: 'radial-gradient(ellipse,rgba(255,255,255,0.78) 0%,rgba(255,255,255,0) 100%)',
        borderRadius: '50%', pointerEvents: 'none',
      }}/>
      {/* Secondary gloss — bottom rim */}
      <div style={{
        position: 'absolute', bottom: sz * 0.05, left: '50%', transform: 'translateX(-50%)',
        width: sz * 0.55, height: sz * 0.11,
        background: 'radial-gradient(ellipse,rgba(255,255,255,0.28) 0%,rgba(255,255,255,0) 100%)',
        borderRadius: '50%', pointerEvents: 'none',
      }}/>
      {/* Pickable pulse ring */}
      {pickable && (
        <div style={{
          position: 'absolute', inset: -5, borderRadius: '50%',
          border: `2.5px solid ${col.ring}`,
          animation: 'pickGlow 0.65s ease-in-out infinite',
          pointerEvents: 'none',
        }}/>
      )}
      {nearFinish && (
        <div style={{
          position: 'absolute', top: -10, left: '50%', transform: 'translateX(-50%)',
          fontSize: 7.5, lineHeight: 1,
          background: 'linear-gradient(135deg,#ffd700,#ffb300)',
          borderRadius: 4, padding: '1px 4px', color: '#7a4800',
          fontWeight: 900, whiteSpace: 'nowrap',
          boxShadow: '0 1px 5px rgba(0,0,0,0.5)',
        }}>★ NEAR</div>
      )}
    </div>
  );
}

// ── Dice face ──────────────────────────────────────────────────────────────────

function DiceFace({ val, player, sz = 52 }: { val: number; player: P4; sz?: number }) {
  const PIPS: Record<number,[number,number][]> = {
    1: [[50,50]],
    2: [[27,27],[73,73]],
    3: [[27,27],[50,50],[73,73]],
    4: [[27,27],[73,27],[27,73],[73,73]],
    5: [[27,27],[73,27],[50,50],[27,73],[73,73]],
    6: [[27,22],[73,22],[27,50],[73,50],[27,78],[73,78]],
  };
  const col = CP_ARR[player];
  if (val < 1 || val > 6) {
    return <div style={{ width:sz, height:sz, display:'flex', alignItems:'center', justifyContent:'center', fontSize:sz*0.65 }}>🎲</div>;
  }
  const pip = sz * 0.17;
  return (
    <div style={{
      width: sz, height: sz,
      background: 'linear-gradient(145deg,#ffffff,#f0f0f0)',
      borderRadius: sz * 0.2,
      border: `2.5px solid ${col.ring}`,
      boxShadow: `0 3px 12px rgba(0,0,0,0.3), 0 0 0 1px rgba(255,255,255,0.6), 0 0 14px ${col.ring}55`,
      position: 'relative', flexShrink: 0,
    }}>
      {PIPS[val].map(([x,y],i) => (
        <div key={i} style={{
          position: 'absolute',
          left: `calc(${x}% - ${pip/2}px)`, top: `calc(${y}% - ${pip/2}px)`,
          width: pip, height: pip,
          borderRadius: '50%', background: col.inner,
          boxShadow: `0 1px 3px rgba(0,0,0,0.35)`,
        }}/>
      ))}
    </div>
  );
}

// ── Player corner panel ────────────────────────────────────────────────────────

const PLAYER_META: { name: string; emoji: string; itemEmoji: string; color: string }[] = [
  { name: 'You',  emoji: '😎', itemEmoji: '🦋', color: C.red.inner    },
  { name: 'Alex', emoji: '🧒', itemEmoji: '🎯', color: C.blue.inner   },
  { name: 'Sara', emoji: '👩', itemEmoji: '🍕', color: C.yellow.inner },
  { name: 'Raza', emoji: '👦', itemEmoji: '🏆', color: C.green.inner  },
];

function PlayerPanel({ pIdx, wins, isActive, chatEmoji }: {
  pIdx: P4; wins: number; isActive: boolean; chatEmoji?: string | null;
}) {
  const meta = PLAYER_META[pIdx];
  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 72 }}>
      {chatEmoji && (
        <div style={{
          position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)',
          background: 'white', borderRadius: 14, padding: '4px 8px', fontSize: 20,
          boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          animation: 'floatUp 2.8s ease-out forwards',
          zIndex: 20, whiteSpace: 'nowrap',
        }}>{chatEmoji}</div>
      )}
      <div style={{
        width: 50, height: 50, borderRadius: '50%',
        background: isActive
          ? `radial-gradient(circle at 35% 28%, ${meta.color}ee, ${meta.color})`
          : `radial-gradient(circle at 35% 28%, ${meta.color}66, ${meta.color}44)`,
        border: `3px solid ${isActive ? meta.color : meta.color + '55'}`,
        boxShadow: isActive
          ? `0 0 0 3px rgba(255,255,255,0.85), 0 0 18px ${meta.color}88`
          : `0 2px 8px rgba(0,0,0,0.3)`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 24, transition: 'all 0.3s', position: 'relative',
      }}>
        {meta.emoji}
        {isActive && (
          <div style={{
            position: 'absolute', inset: -6, borderRadius: '50%',
            border: `2.5px solid ${meta.color}`,
            animation: 'ping 1.1s cubic-bezier(0,0,0.2,1) infinite',
            opacity: 0.65,
          }}/>
        )}
      </div>
      <div style={{
        background: 'rgba(255,255,255,0.12)', borderRadius: 8,
        border: '1px solid rgba(255,255,255,0.2)',
        width: 32, height: 32,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17,
        boxShadow: '0 2px 8px rgba(0,0,0,0.28)',
      }}>{meta.itemEmoji}</div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ color: 'rgba(255,255,255,0.88)', fontSize: 11, fontWeight: 700, lineHeight: 1 }}>{meta.name}</div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 2, marginTop: 2 }}>
          {[0,1,2,3].map(i => (
            <div key={i} style={{
              width: 5, height: 5, borderRadius: '50%',
              background: wins > i ? meta.color : 'rgba(255,255,255,0.2)',
              transition: 'background 0.3s',
            }}/>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Top HUD ────────────────────────────────────────────────────────────────────

function TopHUD({ coins, gems, onReset }: { coins: number; gems: number; onReset: () => void }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '8px 12px', gap: 4,
      background: 'rgba(0,0,0,0.3)',
      borderBottom: '1px solid rgba(255,255,255,0.07)',
    }}>
      <div style={{ display: 'flex', gap: 5 }}>
        {([<Settings size={14}/>, <Info size={14}/>] as const).map((icon, i) => (
          <button key={i} style={{
            width: 30, height: 30, borderRadius: 8, border: 'none',
            background: 'rgba(255,255,255,0.12)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'rgba(255,255,255,0.7)',
          }}>{icon}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        {[
          { label:'WINNER', bg:'linear-gradient(135deg,#6d2f00,#b84f00)', border:'#ffaa44', textColor:'#ffcc80' },
          { label:'RANK 2', bg:'linear-gradient(135deg,#0d2b6e,#1748a8)', border:'#5588ff', textColor:'#90b8ff' },
        ].map(({ label, bg, border, textColor }, i) => (
          <div key={i} style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            background: bg, borderRadius: 8, padding: '3px 8px',
            border: `1px solid ${border}`,
            boxShadow: '0 2px 8px rgba(0,0,0,0.38)', minWidth: 50,
          }}>
            <div style={{ fontSize: 7.5, color: textColor, letterSpacing: 1, fontWeight: 800 }}>{label}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <span style={{ fontSize: 11 }}>🪙</span>
              <span style={{ color: 'white', fontWeight: 900, fontSize: 12 }}>{coins.toLocaleString()}</span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 3,
          background: 'rgba(168,85,247,0.18)', borderRadius: 8, padding: '4px 7px',
          border: '1px solid rgba(168,85,247,0.32)',
        }}>
          <Gem size={13} color="#c084fc"/>
          <span style={{ color: '#e9d5ff', fontWeight: 800, fontSize: 12 }}>{gems}</span>
        </div>
        <button onClick={onReset} style={{
          width: 26, height: 26, borderRadius: 7, border: 'none',
          background: 'rgba(255,60,60,0.18)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#ff8888',
        }}><X size={13}/></button>
      </div>
    </div>
  );
}

// ── Bottom action bar ──────────────────────────────────────────────────────────

const EMOJI_SET = ['😎','😂','🔥','💪','👑','😤','🎉','🤩'] as const;

function BottomBar({
  phase, rolling, isAnimating, player, dispDice, winner,
  onRoll, onUndo, undoAvailable, gemCount, onEmojiPick,
}: {
  phase: string; rolling: boolean; isAnimating: boolean; player: P4;
  dispDice: number; winner: P4|null;
  onRoll: () => void; onUndo: () => void; undoAvailable: boolean; gemCount: number;
  onEmojiPick: (e: string) => void;
}) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const col = CP_ARR[player];
  const canRoll = phase === 'roll' && !rolling && !isAnimating && winner === null;
  const winnerName = winner !== null ? PLAYER_META[winner].name : '';
  const statusText =
    winner !== null  ? (winner === 0 ? '🏆 You Win!' : `${winnerName} Wins!`) :
    phase === 'pick' ? 'Tap your token' :
    rolling          ? 'Rolling…' :
    phase === 'roll' ? 'Tap to Roll 🎲' :
    phase === 'ai'   ? `${PLAYER_META[player].name}'s turn…` : '';

  return (
    <div style={{ padding: '10px 12px 10px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      {emojiOpen && (
        <div style={{
          display: 'flex', gap: 5, justifyContent: 'center', flexWrap: 'wrap',
          background: 'rgba(0,0,0,0.45)', borderRadius: 16, padding: '8px 12px',
          border: '1px solid rgba(255,255,255,0.1)',
        }}>
          {EMOJI_SET.map(e => (
            <button key={e} onClick={() => { onEmojiPick(e); setEmojiOpen(false); }}
              style={{ fontSize: 24, background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px' }}>
              {e}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
          <button onClick={() => setEmojiOpen(o => !o)} style={{
            width: 36, height: 36, borderRadius: 11,
            background: emojiOpen ? 'rgba(255,255,100,0.22)' : 'rgba(255,255,255,0.1)',
            border: '1.5px solid rgba(255,255,255,0.16)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}><Smile size={17} color="rgba(255,255,200,0.9)"/></button>
          <button style={{
            width: 36, height: 36, borderRadius: 11,
            background: 'rgba(255,255,255,0.1)',
            border: '1.5px solid rgba(255,255,255,0.16)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}><MessageCircle size={17} color="rgba(255,255,255,0.72)"/></button>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 3,
            background: 'rgba(168,85,247,0.15)', borderRadius: 9, padding: '4px 7px',
            border: '1px solid rgba(168,85,247,0.28)',
          }}>
            <Gem size={11} color="#c084fc"/>
            <span style={{ color: '#e9d5ff', fontWeight: 800, fontSize: 12 }}>{gemCount}</span>
          </div>
        </div>

        <button onClick={onRoll} disabled={!canRoll}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, background: 'none', border: 'none', cursor: canRoll ? 'pointer' : 'default' }}>
          <div style={{ position: 'relative' }}>
            <DiceFace val={dispDice} player={player} sz={50}/>
            {rolling && (
              <div style={{
                position: 'absolute', inset: -3, borderRadius: 12,
                border: `3px solid ${col.ring}`,
                animation: 'spin 0.45s linear infinite', opacity: 0.75,
              }}/>
            )}
          </div>
          <span style={{
            fontSize: 9.5, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase',
            color: winner !== null ? '#ffd700' : canRoll ? col.ring : 'rgba(255,255,255,0.45)',
          }}>{statusText}</span>
        </button>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-end' }}>
          <button onClick={onUndo} disabled={!undoAvailable} style={{
            display: 'flex', alignItems: 'center', gap: 5,
            background: undoAvailable ? 'linear-gradient(135deg,#1a7a2a,#28b43d)' : 'rgba(255,255,255,0.07)',
            borderRadius: 11, padding: '7px 11px',
            border: undoAvailable ? '1.5px solid #4dcc5f' : '1.5px solid rgba(255,255,255,0.1)',
            cursor: undoAvailable ? 'pointer' : 'not-allowed',
            boxShadow: undoAvailable ? '0 3px 12px rgba(30,180,50,0.35)' : 'none',
            transition: 'all 0.2s',
          }}>
            <RotateCcw size={13} color={undoAvailable ? '#a0ffa8' : 'rgba(255,255,255,0.3)'}/>
            <div>
              <div style={{ color: undoAvailable ? '#a0ffa8' : 'rgba(255,255,255,0.3)', fontSize: 9, fontWeight: 800 }}>Free Undo</div>
              <div style={{ color: undoAvailable ? '#d0ffd4' : 'rgba(255,255,255,0.2)', fontSize: 7.5 }}>1 per turn</div>
            </div>
          </button>
          <button style={{
            width: 36, height: 36, borderRadius: 11,
            background: 'rgba(255,255,255,0.1)',
            border: '1.5px solid rgba(255,255,255,0.16)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}><MessageCircle size={17} color="rgba(255,255,255,0.72)"/></button>
        </div>
      </div>
    </div>
  );
}

// ── Setup screen ──────────────────────────────────────────────────────────────

function SetupScreen({ onStart }: { onStart: (count: 2|4) => void }) {
  return (
    <div style={{
      fontFamily: "'Segoe UI', system-ui, sans-serif",
      background: 'radial-gradient(ellipse at 50% 35%, #5a1090 0%, #2a0058 50%, #100020 100%)',
      borderRadius: 20,
      boxShadow: '0 12px 48px rgba(0,0,0,0.75)',
      minWidth: 390,
      position: 'relative', overflow: 'hidden',
    }}>
      <style>{`
        @keyframes twinkle { from { opacity:0.18; transform:scale(0.7); } to { opacity:1; transform:scale(1.4); } }
        @keyframes setupPop { 0% { transform:scale(0.82) translateY(12px); opacity:0; } 100% { transform:scale(1) translateY(0); opacity:1; } }
      `}</style>

      {/* Sparkles */}
      <div style={{ position:'absolute', inset:0, pointerEvents:'none', overflow:'hidden' }}>
        {[[6,10],[14,28],[24,16],[34,7],[44,21],[54,9],[64,24],[74,14],[84,7],[91,19],[4,52],[17,67],[27,82],[37,57],[47,72],[57,87],[67,62],[77,77],[87,52],[94,68]].map(([x,y],i) => (
          <div key={i} style={{ position:'absolute', left:`${x}%`, top:`${y}%`, width:i%3===0?3:2, height:i%3===0?3:2, borderRadius:'50%', background:`rgba(255,255,255,${0.22+(i%4)*0.13})`, animation:`twinkle ${1.4+(i%4)*0.65}s ease-in-out infinite alternate`, animationDelay:`${(i*0.28)%1.8}s` }}/>
        ))}
      </div>

      <div style={{
        padding: '36px 24px 32px',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28,
        animation: 'setupPop 0.38s cubic-bezier(0.34,1.56,0.64,1) forwards',
        position: 'relative',
      }}>
        {/* Logo / title */}
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 58, marginBottom: 6, lineHeight: 1 }}>🎲</div>
          <div style={{ fontSize: 32, fontWeight: 900, letterSpacing: 1, color: '#fff', textShadow: '0 2px 18px rgba(200,100,255,0.7)' }}>LUDO</div>
          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', marginTop: 4, letterSpacing: 0.4 }}>Race all tokens home before the opponents!</div>
        </div>

        {/* Mode cards */}
        <div style={{ display:'flex', gap:16, width:'100%' }}>
          {/* 2 Players */}
          <button onClick={() => onStart(2)} style={{
            flex: 1, padding: '18px 10px 16px', border: '2.5px solid rgba(255,255,255,0.18)',
            borderRadius: 18, cursor: 'pointer',
            background: 'linear-gradient(145deg, rgba(255,255,255,0.09), rgba(255,255,255,0.04))',
            backdropFilter: 'blur(8px)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
            transition: 'all 0.18s',
            boxShadow: '0 4px 24px rgba(0,0,0,0.4)',
          }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor='rgba(255,100,100,0.7)'; (e.currentTarget as HTMLButtonElement).style.background='linear-gradient(145deg,rgba(244,67,54,0.18),rgba(255,100,100,0.08))'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor='rgba(255,255,255,0.18)'; (e.currentTarget as HTMLButtonElement).style.background='linear-gradient(145deg,rgba(255,255,255,0.09),rgba(255,255,255,0.04))'; }}
          >
            <div style={{ fontSize: 28, fontWeight: 900, color: '#fff', letterSpacing: 1 }}>2P</div>
            {/* Mini board preview: Red vs Blue (opposing corners) */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap: 4, width: 60 }}>
              <div style={{ background: C.green.yard, borderRadius: 6, height: 22, opacity: 0.28 }}/>
              <div style={{ background: C.blue.yard,  borderRadius: 6, height: 22, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13 }}>♔</div>
              <div style={{ background: C.red.yard,   borderRadius: 6, height: 22, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13 }}>♔</div>
              <div style={{ background: C.yellow.yard, borderRadius: 6, height: 22, opacity: 0.28 }}/>
            </div>
            <div style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: 700, textAlign:'center', lineHeight: 1.3 }}>
              You vs Alex<br/>
              <span style={{ fontSize: 9.5, color:'rgba(255,255,255,0.4)', fontWeight:500 }}>Red · Blue</span>
            </div>
          </button>

          {/* 4 Players */}
          <button onClick={() => onStart(4)} style={{
            flex: 1, padding: '18px 10px 16px', border: '2.5px solid rgba(255,215,0,0.45)',
            borderRadius: 18, cursor: 'pointer',
            background: 'linear-gradient(145deg, rgba(255,215,0,0.10), rgba(255,165,0,0.06))',
            backdropFilter: 'blur(8px)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
            transition: 'all 0.18s',
            boxShadow: '0 4px 24px rgba(255,200,0,0.18)',
            position: 'relative',
          }}
            onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor='rgba(255,215,0,0.85)'; (e.currentTarget as HTMLButtonElement).style.boxShadow='0 4px 32px rgba(255,200,0,0.35)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor='rgba(255,215,0,0.45)'; (e.currentTarget as HTMLButtonElement).style.boxShadow='0 4px 24px rgba(255,200,0,0.18)'; }}
          >
            {/* Popular badge */}
            <div style={{ position:'absolute', top:-10, left:'50%', transform:'translateX(-50%)', background:'linear-gradient(90deg,#ff8c00,#ffcc00)', borderRadius:20, padding:'2px 10px', fontSize:9.5, fontWeight:900, color:'#3a1a00', letterSpacing:0.5, whiteSpace:'nowrap', boxShadow:'0 2px 8px rgba(255,150,0,0.45)' }}>⭐ POPULAR</div>
            <div style={{ fontSize: 28, fontWeight: 900, color: '#ffd700', letterSpacing: 1 }}>4P</div>
            {/* Mini board preview: all 4 corners active */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap: 4, width: 60 }}>
              <div style={{ background: C.green.yard,  borderRadius: 6, height: 22, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13 }}>♔</div>
              <div style={{ background: C.blue.yard,   borderRadius: 6, height: 22, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13 }}>♔</div>
              <div style={{ background: C.red.yard,    borderRadius: 6, height: 22, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13 }}>♔</div>
              <div style={{ background: C.yellow.yard, borderRadius: 6, height: 22, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13 }}>♔</div>
            </div>
            <div style={{ color: 'rgba(255,255,255,0.82)', fontSize: 11, fontWeight: 700, textAlign:'center', lineHeight: 1.3 }}>
              You + 3 Opponents<br/>
              <span style={{ fontSize: 9.5, color:'rgba(255,255,255,0.45)', fontWeight:500 }}>Red · Blue · Yellow · Green</span>
            </div>
          </button>
        </div>

        {/* Player roster */}
        <div style={{ display:'flex', gap:10, justifyContent:'center' }}>
          {PLAYER_META.map((m,i) => (
            <div key={i} style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4, opacity: 1 }}>
              <div style={{ width:38, height:38, borderRadius:'50%', background:`${CP_ARR[i as P4].inner}33`, border:`2px solid ${CP_ARR[i as P4].inner}66`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:20 }}>{m.emoji}</div>
              <div style={{ fontSize:10, color:'rgba(255,255,255,0.6)', fontWeight:700 }}>{m.name}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Sparkle background ─────────────────────────────────────────────────────────

function SparklesBg() {
  const pts = [
    [6,10],[14,28],[24,16],[34,7],[44,21],[54,9],[64,24],[74,14],[84,7],[91,19],
    [4,52],[17,67],[27,82],[37,57],[47,72],[57,87],[67,62],[77,77],[87,52],[94,68],
  ];
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {pts.map(([x,y],i) => (
        <div key={i} style={{
          position: 'absolute', left:`${x}%`, top:`${y}%`,
          width: i%3===0 ? 3 : 2, height: i%3===0 ? 3 : 2,
          borderRadius: '50%',
          background: `rgba(255,255,255,${0.22+(i%4)*0.13})`,
          animation: `twinkle ${1.4+(i%4)*0.65}s ease-in-out infinite alternate`,
          animationDelay: `${(i*0.28)%1.8}s`,
        }}/>
      ))}
    </div>
  );
}

// ── Main game component ────────────────────────────────────────────────────────

type Phase = 'roll'|'pick'|'ai'|'over';

interface Snapshot {
  tokens: Token[]; animSteps: number[];
  player: P4; dice: number; dispDice: number; phase: Phase; msg: string;
}

export function Ludo() {
  // ── Setup state ─────────────────────────────────────────────────────────────
  const [playerCount,  setPlayerCount]  = useState<2|4>(4);
  const [gameStarted,  setGameStarted]  = useState(false);

  // ── Game tokens — size depends on playerCount ───────────────────────────────
  const [tokens,      setTokens]      = useState<Token[]>(() => makeTokensFor(4));
  const [animSteps,   setAnimSteps]   = useState<number[]>(() => Array(16).fill(-1));
  const [player,      setPlayer]      = useState<P4>(0);
  const [dice,        setDice]        = useState(0);
  const [dispDice,    setDispDice]    = useState(0);
  const [phase,       setPhase]       = useState<Phase>('roll');
  const [movable,     setMovable]     = useState<number[]>([]);
  const [msg,         setMsg]         = useState('Your turn! Roll the dice 🎲');
  const [winner,      setWinner]      = useState<P4|null>(null);
  const [rolling,     setRolling]     = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [aiKey,       setAiKey]       = useState(0);
  const [chatEmoji,   setChatEmoji]   = useState<{p:P4; emoji:string; id:number}|null>(null);
  const [undoSnap,    setUndoSnap]    = useState<Snapshot|null>(null);
  const [undoUsed,    setUndoUsed]    = useState(false);
  const [coins]                       = useState(1500 + Math.floor(Math.random()*600));
  const [gems,        setGems]        = useState(12);

  const timers  = useRef<ReturnType<typeof setTimeout>[]>([]);
  const chatTmr = useRef<ReturnType<typeof setTimeout>|null>(null);

  function clearTimers() { timers.current.forEach(clearTimeout); timers.current = []; }

  function saveSnap() {
    setUndoSnap({ tokens: tokens.map(t=>({...t})), animSteps:[...animSteps], player, dice, dispDice, phase, msg });
    setUndoUsed(false);
  }

  function doUndo() {
    if (!undoSnap || undoUsed || gems < 1) return;
    clearTimers();
    setTokens(undoSnap.tokens.map(t=>({...t})));
    setAnimSteps([...undoSnap.animSteps]);
    setPlayer(undoSnap.player); setDice(undoSnap.dice); setDispDice(undoSnap.dispDice);
    setPhase(undoSnap.phase); setMsg(undoSnap.msg); setMovable([]); setIsAnimating(false);
    setUndoSnap(null); setUndoUsed(true); setGems(g=>g-1);
  }

  // ── Turn rotation (respects 2P / 4P) ────────────────────────────────────────

  function transition(cur: P4, toks: Token[], extra: boolean) {
    if (allDone(toks, cur)) {
      setWinner(cur); setPhase('over');
      setMsg(cur === 0 ? '🏆 You Win!' : `${PLAYER_META[cur].name} wins!`);
      return;
    }
    if (extra) {
      const msg2 = cur === 0 ? 'Rolled 6 — roll again! 🎲' : `${PLAYER_META[cur].name} rolls again…`;
      setMsg(msg2);
      setPhase(cur === 0 ? 'roll' : 'ai');
      if (cur !== 0) setAiKey(k=>k+1);
    } else {
      // Fixed clockwise sequence: Red→Green→Blue→Yellow (4P) / Red→Blue (2P)
      const np = nextPlayer(cur, playerCount);
      setPlayer(np);
      setPhase(np === 0 ? 'roll' : 'ai');
      setMsg(np === 0 ? 'Your turn! Roll the dice 🎲' : `${PLAYER_META[np].name} is thinking…`);
      if (np !== 0) setAiKey(k=>k+1);
    }
  }

  // ── Animation: CSS-transition smooth slide, 120ms per step ──────────────────

  function animateToken(gi: number, fromSteps: number, toSteps: number, onDone: () => void) {
    clearTimers();
    setIsAnimating(true);
    const steps: number[] = [];
    for (let s = fromSteps + 1; s <= toSteps; s++) steps.push(s);
    if (steps.length === 0) { setIsAnimating(false); onDone(); return; }

    const MS = 120;
    steps.forEach((s, idx) => {
      const t = setTimeout(() => {
        setAnimSteps(prev => { const n=[...prev]; n[gi]=s; return n; });
      }, idx * MS);
      timers.current.push(t);
    });
    const done = setTimeout(() => { setIsAnimating(false); onDone(); }, steps.length * MS + 80);
    timers.current.push(done);
  }

  function executeMove(gi: number, cur: P4, toks: Token[], val: number) {
    const fromSteps = toks[gi].steps;
    const next = applyMove(toks, gi, val);
    setTokens(next);
    setAnimSteps(prev => {
      const n = [...prev];
      next.forEach((t, i) => { if (i !== gi && toks[i].steps >= 0 && t.steps === -1) n[i] = -1; });
      return n;
    });
    animateToken(gi, fromSteps, next[gi].steps, () => transition(cur, next, val === 6));
  }

  // ── Human roll ───────────────────────────────────────────────────────────────

  function doRoll() {
    if (phase !== 'roll' || rolling || isAnimating) return;
    saveSnap();
    setRolling(true);
    let ticks = 0;
    const iv = setInterval(() => {
      setDispDice(Math.ceil(Math.random()*6));
      if (++ticks < 9) return;
      clearInterval(iv);
      const val = Math.ceil(Math.random()*6);
      setDice(val); setDispDice(val); setRolling(false);
      const idxs = tokens.map((t,i)=>({t,i})).filter(({t})=>t.player===0&&canMove(t,val)).map(({i})=>i);
      if (idxs.length === 0) {
        setMsg(`Rolled ${val} — no moves!`);
        const np = nextPlayer(0, playerCount);
        const t = setTimeout(()=>{ setPlayer(np); setPhase(np===0?'roll':'ai'); setMsg(np===0?'Your turn! Roll the dice 🎲':`${PLAYER_META[np].name} is thinking…`); if (np!==0) setAiKey(k=>k+1); }, 1100);
        timers.current.push(t);
      } else {
        // Always wait for manual tap — never auto-move even with 1 eligible token
        setMovable(idxs); setPhase('pick');
        setMsg(`Rolled ${val} — tap your token!`);
      }
    }, 80);
  }

  function doPick(gi: number) {
    if (!movable.includes(gi) || isAnimating) return;
    setMovable([]); setPhase('roll');
    executeMove(gi, 0, tokens, dice);
  }

  // ── AI turn (players 1, 2, 3) ────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== 'ai' || winner !== null) return;
    const cur = player;
    const snap = tokens;
    const t = setTimeout(() => {
      const val = Math.ceil(Math.random()*6);
      setDice(val); setDispDice(val);
      const aiIdxs = snap.map((t,i)=>({t,i})).filter(({t})=>t.player===cur&&canMove(t,val)).map(({i})=>i);
      if (aiIdxs.length === 0) {
        setMsg(`${PLAYER_META[cur].name} rolled ${val} — no moves`);
        const np = nextPlayer(cur, playerCount);
        const t2 = setTimeout(()=>{
          setPlayer(np); setPhase(np===0?'roll':'ai');
          setMsg(np===0?'Your turn! Roll the dice 🎲':`${PLAYER_META[np].name} is thinking…`);
          if (np!==0) setAiKey(k=>k+1);
        }, 900);
        timers.current.push(t2);
        return;
      }
      // AI strategy: prefer captures > advance farthest > enter board on 6
      let best = aiIdxs[0], bestScore = -Infinity;
      aiIdxs.forEach(gi => {
        const tok = snap[gi];
        let score = tok.steps === -1 ? 50 : tok.steps;
        const ns = tok.steps === -1 ? 0 : tok.steps + val;
        if (ns < 51) {
          const ai = (ENTRIES[cur] + ns) % 52;
          if (snap.some(ot => ot.player !== cur && ot.steps >= 0 && ot.steps < 51 && absIdx(ot.player, ot.steps) === ai && !SAFE.has(ai)))
            score += 200;
        }
        if (score > bestScore) { bestScore = score; best = gi; }
      });
      const ns2 = snap[best].steps === -1 ? 0 : snap[best].steps + val;
      const captured = ns2 < 51 && snap.some(ot => {
        if (ot.player === cur || ot.steps < 0 || ot.steps >= 51) return false;
        const ai = (ENTRIES[cur] + ns2) % 52;
        return absIdx(ot.player, ot.steps) === ai && !SAFE.has(ai);
      });
      setMsg(captured
        ? `${PLAYER_META[cur].name} rolled ${val} — captures a token! 💀`
        : `${PLAYER_META[cur].name} rolled ${val}`);
      executeMove(best, cur, snap, val);
    }, 500 + Math.random()*300);
    timers.current.push(t);
    return () => clearTimeout(t);
  }, [phase, winner, aiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function sendEmoji(emoji: string) {
    setChatEmoji({ p: 0, emoji, id: Date.now() });
    if (chatTmr.current) clearTimeout(chatTmr.current);
    chatTmr.current = setTimeout(() => setChatEmoji(null), 2800);
  }

  /** Called when user picks 2P or 4P from the setup screen */
  function startGame(count: 2|4) {
    clearTimers();
    const sz = count === 2 ? 8 : 16;
    setPlayerCount(count);
    setTokens(makeTokensFor(count)); setAnimSteps(Array(sz).fill(-1));
    setPlayer(0); setDice(0); setDispDice(0); setPhase('roll');
    setMovable([]); setWinner(null); setRolling(false); setIsAnimating(false);
    setAiKey(0); setMsg('Your turn! Roll the dice 🎲');
    setUndoSnap(null); setUndoUsed(false); setChatEmoji(null);
    setGameStarted(true);
  }

  /** X button → back to setup screen */
  function reset() {
    clearTimers();
    setGameStarted(false);
    setTokens(makeTokensFor(4)); setAnimSteps(Array(16).fill(-1));
    setPlayer(0); setDice(0); setDispDice(0); setPhase('roll');
    setMovable([]); setWinner(null); setRolling(false); setIsAnimating(false);
    setAiKey(0); setMsg('Your turn! Roll the dice 🎲');
    setUndoSnap(null); setUndoUsed(false); setChatEmoji(null);
  }

  // Count tokens home per player (for panel dots)
  const homeCount = ([0,1,2,3] as P4[]).map(p => tokens.filter(t=>t.player===p&&t.steps>=56).length);

  // Target cells (movable token positions for highlight)
  const targetCells = new Set(
    movable.map(gi => {
      const pos = getPos(tokens[gi].player, tokens[gi].idx, animSteps[gi]);
      return pos ? `${pos[0]},${pos[1]}` : '';
    }).filter(Boolean)
  );

  // Token visual positions (for smooth animated CSS-transition layer)
  const tokenPositions = tokens.map((tok, gi) => {
    const pos = getPos(tok.player, tok.idx, animSteps[gi]);
    return pos ? { pos, gi, tok } : null;
  });

  const BOARD_W  = 15 * CP + 2 * PAD;
  const TOKEN_SZ = CP * 0.86;

  // ── Show setup screen until the user picks a mode ───────────────────────────
  if (!gameStarted) return <SetupScreen onStart={startGame} />;

  // 2P: only Green (top-left) and Yellow (bottom-right) yards are "inactive"
  const inactiveYards = playerCount === 2;

  return (
    <div
      className="select-none relative"
      style={{
        fontFamily: "'Segoe UI', system-ui, sans-serif",
        background: 'radial-gradient(ellipse at 50% 35%, #5a1090 0%, #2a0058 50%, #100020 100%)',
        borderRadius: 20,
        boxShadow: '0 12px 48px rgba(0,0,0,0.75)',
        minWidth: 390,
      }}
    >
      <style>{`
        @keyframes twinkle  { from { opacity:0.18; transform:scale(0.7); } to { opacity:1; transform:scale(1.4); } }
        @keyframes ping     { 75%,100% { transform:scale(1.65); opacity:0; } }
        @keyframes spin     { to { transform:rotate(360deg); } }
        @keyframes floatUp  { 0% { opacity:0; transform:translateX(-50%) translateY(0); }
          12% { opacity:1; } 82% { opacity:1; transform:translateX(-50%) translateY(-30px); }
          100% { opacity:0; transform:translateX(-50%) translateY(-44px); } }
        @keyframes pulseGlow { 0%,100% { box-shadow:0 0 0 3px #ffd60088; } 50% { box-shadow:0 0 0 7px #ffd60022; } }
        @keyframes pickGlow  { 0%,100% { opacity:0.55; transform:scale(1);    } 50% { opacity:1;    transform:scale(1.22); } }
        @keyframes entryShimmer { 0%,100% { opacity:0.7; } 50% { opacity:1; } }
      `}</style>

      <SparklesBg />
      <TopHUD coins={coins} gems={gems} onReset={reset}/>

      {/* Status bar — shows whose turn it is with a colour badge */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: 6, padding: '5px 12px',
        background: 'rgba(0,0,0,0.18)',
        borderBottom: '1px solid rgba(255,255,255,0.05)',
        minHeight: 28,
      }}>
        {winner === null && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 4,
            background: `${CP_ARR[player].ring}22`,
            border: `1.5px solid ${CP_ARR[player].ring}88`,
            borderRadius: 20, padding: '1px 7px 1px 4px',
            flexShrink: 0,
          }}>
            <div style={{
              width: 9, height: 9, borderRadius: '50%',
              background: CP_ARR[player].ring,
              boxShadow: `0 0 5px ${CP_ARR[player].ring}`,
            }}/>
            <span style={{ fontSize: 10, fontWeight: 800, color: CP_ARR[player].ring, letterSpacing: 0.4 }}>
              {player === 0 ? 'YOU' : PLAYER_META[player].name.toUpperCase()}
            </span>
          </div>
        )}
        <span style={{
          fontSize: 12, fontWeight: 700, letterSpacing: 0.3,
          color: winner !== null ? '#ffd700' : phase === 'pick' ? '#ffab40' : 'rgba(255,255,255,0.82)',
        }}>{msg}</span>
      </div>

      {/* Top row: Green/Raza (top-left) | Blue/Alex (top-right) */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-end', padding:'8px 10px 5px', gap: 4 }}>
        {/* Top-left corner = Green yard (player 3, Raza) */}
        <div style={{
          background: inactiveYards ? 'rgba(0,0,0,0.18)' : `${C.green.inner}14`,
          border: `1.5px solid ${inactiveYards ? 'rgba(255,255,255,0.08)' : C.green.inner+'40'}`,
          borderRadius: 12, padding: '6px 8px', minWidth: 76, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'visible',
        }}>
          {inactiveYards
            ? <div style={{ width:60, height:76, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4, opacity:0.3 }}>
                <div style={{ fontSize:22 }}>🔒</div>
                <div style={{ fontSize:9, color:'white', fontWeight:700 }}>LOCKED</div>
              </div>
            : <PlayerPanel pIdx={3} wins={homeCount[3]} isActive={player===3 && winner===null}
                chatEmoji={chatEmoji?.p===3 ? chatEmoji.emoji : null}/>
          }
        </div>
        {/* Top-right corner = Blue yard (player 1, Alex) */}
        <div style={{
          background: `${C.blue.inner}14`,
          border: `1.5px solid ${C.blue.inner}40`,
          borderRadius: 12, padding: '6px 8px', minWidth: 76, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'visible',
        }}>
          <PlayerPanel pIdx={1} wins={homeCount[1]} isActive={player===1 && winner===null}
            chatEmoji={chatEmoji?.p===1 ? chatEmoji.emoji : null}/>
        </div>
      </div>

      {/* Board */}
      <div style={{ display:'flex', justifyContent:'center', padding:'2px 0' }}>
        <div style={{
          position: 'relative',
          width: BOARD_W, height: BOARD_W,
          background: '#fdf8f0',
          border: '4px solid #c47830',
          borderRadius: 16,
          boxShadow: '0 0 0 2px rgba(255,200,80,0.28), 0 8px 32px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.3)',
          flexShrink: 0, overflow: 'hidden',
        }}>
          {/* Colored yard overlays with slot circles */}
          <YardBox startRow={0}  startCol={0}  color="green"  />
          <YardBox startRow={0}  startCol={9}  color="blue"   />
          <YardBox startRow={9}  startCol={0}  color="red"    />
          <YardBox startRow={9}  startCol={9}  color="yellow" />

          {/* 2P mode: dim the two inactive yards (Green top-left, Yellow bottom-right) */}
          {inactiveYards && (<>
            <div style={{ position:'absolute', left:PAD, top:PAD, width:6*CP, height:6*CP, borderRadius:12, background:'rgba(0,0,0,0.55)', zIndex:20, pointerEvents:'none', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <span style={{ fontSize:22, opacity:0.6 }}>🔒</span>
            </div>
            <div style={{ position:'absolute', left:9*CP+PAD, top:9*CP+PAD, width:6*CP, height:6*CP, borderRadius:12, background:'rgba(0,0,0,0.55)', zIndex:20, pointerEvents:'none', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <span style={{ fontSize:22, opacity:0.6 }}>🔒</span>
            </div>
          </>)}

          {/* Static cell grid */}
          {Array.from({length:15}, (_,r) => Array.from({length:15}, (_,c) => {
            const key  = `${r},${c}`;
            const kind = CELL_MAP.get(key);
            if (!kind) return null;
            const isTarget = targetCells.has(key);
            const arrow = (kind.startsWith('path_') || kind.startsWith('home_') || kind.startsWith('entry_')) ? pathArrow(r, c) : '';

            return (
              <div key={key} style={{
                position: 'absolute',
                left: c*CP+PAD, top: r*CP+PAD,
                width: CP, height: CP,
                boxSizing: 'border-box',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                zIndex: isTarget ? 8 : 3,
                ...cellBg(kind, r, c),
                ...(isTarget ? { outline:'2.5px solid #ffd600', outlineOffset:'-1px', animation:'pulseGlow 0.8s ease-in-out infinite' } : {}),
              }} onClick={() => {
                if (!isTarget) return;
                const gi = movable.find(i => {
                  const p = getPos(tokens[i].player, tokens[i].idx, animSteps[i]);
                  return p?.[0]===r && p?.[1]===c;
                });
                if (gi !== undefined) doPick(gi);
              }}>
                {/* Safe mid-path tiles — golden star */}
                {kind === 'safe' && !isTarget && (
                  <span style={{
                    fontSize: CP*0.62, color: '#f5c518', lineHeight: 1,
                    userSelect: 'none', zIndex: 1,
                    filter: 'drop-shadow(0 1px 2px rgba(180,130,0,0.6))',
                    textShadow: '0 0 4px rgba(255,215,0,0.5)',
                  }}>★</span>
                )}
                {/* Entry squares — golden star + shimmer, no directional arrow */}
                {kind.startsWith('entry_') && !isTarget && (
                  <span style={{
                    fontSize: CP*0.66, lineHeight: 1,
                    color: '#ffd700',
                    filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.55))',
                    textShadow: '0 0 6px rgba(255,215,0,0.9)',
                    userSelect: 'none', zIndex: 1,
                    animation: 'entryShimmer 1.8s ease-in-out infinite',
                  }}>★</span>
                )}
                {/* Directional arrows on non-entry exclusive and home lanes */}
                {arrow && !isTarget && !kind.startsWith('entry_') && (
                  <span style={{
                    fontSize: CP*0.44, lineHeight: 1, fontWeight: 900,
                    userSelect: 'none', zIndex: 1,
                    color: kind==='path_red'    ? `${C.red.inner}99`
                         : kind==='path_blue'   ? `${C.blue.inner}99`
                         : kind==='path_yellow' ? `${C.yellow.inner}cc`
                         : kind==='path_green'  ? `${C.green.inner}99`
                         : 'rgba(0,0,0,0.22)',
                  }}>{arrow}</span>
                )}
                {/* Pickable cell target indicator */}
                {isTarget && (
                  <div style={{
                    position:'absolute', width:CP*0.6, height:CP*0.6, borderRadius:'50%',
                    background:'rgba(255,214,0,0.22)', border:'2.5px solid #ffd600',
                    boxShadow:'0 0 8px #ffd60099',
                    animation:'ping 0.8s ease-in-out infinite', zIndex:2,
                  }}/>
                )}
              </div>
            );
          }))}

          {/* ── Token layer: absolute positioning + CSS slide transitions ── */}
          {tokenPositions.map(item => {
            if (!item) return null;
            const { pos:[r,c], gi, tok } = item;
            const pickable  = movable.includes(gi);
            const nearFinish = tok.steps >= 47 && tok.steps < 51;
            const left = c * CP + PAD + CP * 0.5 - TOKEN_SZ * 0.5;
            const top  = r * CP + PAD + CP * 0.5 - TOKEN_SZ * 0.5;
            return (
              <div
                key={gi}
                style={{
                  position: 'absolute',
                  left, top,
                  width: TOKEN_SZ, height: TOKEN_SZ,
                  zIndex: pickable ? 15 : 10,
                  cursor: pickable ? 'pointer' : 'default',
                  // Smooth step-by-step CSS slide — eliminates "jumping"
                  transition: 'left 0.1s ease-out, top 0.1s ease-out',
                }}
                onClick={() => { if (pickable) doPick(gi); }}
              >
                <TokenPiece player={tok.player} sz={TOKEN_SZ} pickable={pickable} nearFinish={nearFinish}/>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom row: Red/You (bottom-left) | Yellow/Sara (bottom-right) */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', padding:'5px 10px 8px', gap: 4 }}>
        {/* Bottom-left corner = Red yard (player 0, You) */}
        <div style={{
          background: `${C.red.inner}14`,
          border: `1.5px solid ${C.red.inner}40`,
          borderRadius: 12, padding: '6px 8px', minWidth: 76, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'visible',
        }}>
          <PlayerPanel pIdx={0} wins={homeCount[0]} isActive={player===0 && winner===null}
            chatEmoji={chatEmoji?.p===0 ? chatEmoji.emoji : null}/>
        </div>
        {/* Bottom-right corner = Yellow yard (player 2, Sara) */}
        <div style={{
          background: inactiveYards ? 'rgba(0,0,0,0.18)' : `${C.yellow.inner}14`,
          border: `1.5px solid ${inactiveYards ? 'rgba(255,255,255,0.08)' : C.yellow.inner+'40'}`,
          borderRadius: 12, padding: '6px 8px', minWidth: 76, flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'visible',
        }}>
          {inactiveYards
            ? <div style={{ width:60, height:76, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4, opacity:0.3 }}>
                <div style={{ fontSize:22 }}>🔒</div>
                <div style={{ fontSize:9, color:'white', fontWeight:700 }}>LOCKED</div>
              </div>
            : <PlayerPanel pIdx={2} wins={homeCount[2]} isActive={player===2 && winner===null}
                chatEmoji={chatEmoji?.p===2 ? chatEmoji.emoji : null}/>
          }
        </div>
      </div>

      {/* Winner overlay */}
      {winner !== null && (
        <div style={{
          position:'absolute', inset:0, zIndex:30,
          background:'rgba(0,0,0,0.65)',
          display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
          gap:14, borderRadius:20,
        }}>
          <div style={{ fontSize:64 }}>{winner===0 ? '🏆' : PLAYER_META[winner].emoji}</div>
          <div style={{ fontSize:28, fontWeight:900, color: CP_ARR[winner].ring }}>
            {winner===0 ? 'You Win!' : `${PLAYER_META[winner].name} Wins!`}
          </div>
          <div style={{ fontSize:13, color:'rgba(255,255,255,0.6)' }}>
            {winner===0 ? `+${coins} coins earned!` : 'Better luck next time!'}
          </div>
          <button onClick={reset} style={{
            display:'flex', alignItems:'center', gap:8,
            background:'linear-gradient(135deg,#7c1fa0,#b020d0)',
            border:'2px solid rgba(255,255,255,0.3)',
            borderRadius:14, padding:'10px 24px', cursor:'pointer',
            color:'white', fontWeight:800, fontSize:15,
            boxShadow:'0 4px 20px rgba(180,40,220,0.5)',
          }}>
            <RotateCcw size={16}/> Play Again
          </button>
        </div>
      )}

      <BottomBar
        phase={phase} rolling={rolling} isAnimating={isAnimating}
        player={player} dispDice={dispDice} winner={winner}
        onRoll={doRoll} onUndo={doUndo}
        undoAvailable={undoSnap !== null && !undoUsed && gems >= 1}
        gemCount={gems} onEmojiPick={sendEmoji}
      />
    </div>
  );
}
