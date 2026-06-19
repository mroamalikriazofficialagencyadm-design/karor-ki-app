/**
 * ludo.tsx — Premium Ludo (Ludo Star style)
 *
 * Design overhaul:
 *  • No "CPU" or robot references — all 4 players look human
 *  • Correct classic Ludo palette: Red · Blue · Green · true Yellow (not amber)
 *  • Token color matches yard color exactly
 *  • Smooth CSS-transition animation: tokens SLIDE between cells (no jumping)
 *  • Top HUD · 4-corner player panels · emoji chat · Free Undo · sparkles
 */

import { useState, useEffect, useRef, CSSProperties } from "react";
import { Settings, Info, X, Smile, MessageCircle, RotateCcw, Gem } from "lucide-react";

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

const YELLOW_HOME: [number,number][] = [[7,9],[7,10],[7,11],[7,12],[7,13]];
const GREEN_HOME:  [number,number][] = [[9,7],[10,7],[11,7],[12,7],[13,7]];

const GREEN_YARD_SLOTS:  [number,number][] = [[2,1],[2,3],[4,1],[4,3]];
const YELLOW_YARD_SLOTS: [number,number][] = [[10,10],[10,12],[12,10],[12,12]];

const RED_ENTRY  = 0;
const BLUE_ENTRY = 13;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// ── Classic Ludo Color Palette — matching Ludo Star reference exactly ──────────
//  Red   #f44336  ·  Blue   #2979ff  ·  Green  #43a047  ·  Yellow (amber) #f5a623

const C = {
  red: {
    yard:   '#c62828',  inner:  '#f44336',
    path:   '#ffcdd2',  home:   ['#ffcdd2','#f44336'] as [string,string],
    token1: '#ff8a80',  token2: '#f44336',  token3: '#b71c1c',
    ring:   '#ff5252',
  },
  blue: {
    yard:   '#1565c0',  inner:  '#2979ff',
    path:   '#bbdefb',  home:   ['#bbdefb','#2979ff'] as [string,string],
    token1: '#82b1ff',  token2: '#2979ff',  token3: '#0d47a1',
    ring:   '#448aff',
  },
  green: {
    yard:   '#2e7d32',  inner:  '#43a047',
    path:   '#c8e6c9',  home:   ['#c8e6c9','#43a047'] as [string,string],
    token1: '#a5d6a7',  token2: '#43a047',  token3: '#1b5e20',
    ring:   '#69f0ae',
  },
  yellow: {
    // Warm amber/gold — matching Ludo Star reference (NOT neon yellow)
    yard:   '#c47600',  inner:  '#f5a623',
    path:   '#ffe0b2',  home:   ['#ffe0b2','#f5a623'] as [string,string],
    token1: '#ffcc80',  token2: '#f5a623',  token3: '#e65100',
    ring:   '#ffb74d',
  },
} as const;

// ── Cell map ───────────────────────────────────────────────────────────────────

type CellKind =
  | 'path' | 'safe'
  | 'path_red' | 'path_blue' | 'path_yellow' | 'path_green'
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
    if      (i >= 0  && i <= 4)  m.set(`${r},${c}`, 'path_red');
    else if (i >= 13 && i <= 17) m.set(`${r},${c}`, 'path_blue');
    else if (i >= 26 && i <= 30) m.set(`${r},${c}`, 'path_yellow');
    else if (i >= 39 && i <= 43) m.set(`${r},${c}`, 'path_green');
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
    case 'path':        return { background: '#ffffff', border: '0.5px solid #e0e0e0' };
    case 'safe':        return { background: '#ffffff', border: '0.5px solid #e0e0e0' };
    case 'path_red':    return { background: C.red.path,    border: `0.5px solid ${C.red.inner}40` };
    case 'path_blue':   return { background: C.blue.path,   border: `0.5px solid ${C.blue.inner}40` };
    case 'path_yellow': return { background: C.yellow.path, border: `0.5px solid ${C.yellow.inner}60` };
    case 'path_green':  return { background: C.green.path,  border: `0.5px solid ${C.green.inner}40` };
    case 'home_red':    return { background: `linear-gradient(90deg,${C.red.path},${C.red.inner})`,       border: '0.5px solid #ef9a9a' };
    case 'home_blue':   return { background: `linear-gradient(180deg,${C.blue.path},${C.blue.inner})`,   border: '0.5px solid #90caf9' };
    case 'home_yellow': return { background: `linear-gradient(270deg,${C.yellow.path},${C.yellow.inner})`, border: '0.5px solid #fff176' };
    case 'home_green':  return { background: `linear-gradient(0deg,${C.green.path},${C.green.inner})`,   border: '0.5px solid #a5d6a7' };
    case 'center':      return centerCellBg(r, c);
    default:            return {};
  }
}

function centerCellBg(r: number, c: number): CSSProperties {
  if (r===7 && c===7) return {
    background: `conic-gradient(from 315deg, ${C.blue.inner} 0deg 90deg, ${C.yellow.inner} 90deg 180deg, ${C.green.inner} 180deg 270deg, ${C.red.inner} 270deg 360deg)`,
    border: 'none',
  };
  if (r===7 && c===6) return { background: `linear-gradient(90deg,${C.red.path},${C.red.inner})`,       border: 'none' };
  if (r===7 && c===8) return { background: `linear-gradient(270deg,${C.yellow.path},${C.yellow.inner})`, border: 'none' };
  if (r===6 && c===7) return { background: `linear-gradient(180deg,${C.blue.path},${C.blue.inner})`,    border: 'none' };
  if (r===8 && c===7) return { background: `linear-gradient(0deg,${C.green.path},${C.green.inner})`,    border: 'none' };
  return { background: '#f8f8f8', border: 'none' };
}

// Direction arrows on colored entry path tiles — styled as diagonal chevrons
const PATH_ARROWS: Record<number, string> = {
  // Red lane (col 6, rows 1-5): arrows point up toward center
  0:'↑',1:'↑',2:'↑',3:'↑',4:'↑',
  // Blue lane (row 1-5, col 8): arrows point right toward center
  13:'→',14:'→',15:'→',16:'→',17:'→',
  // Yellow lane (col 8, rows 9-13): arrows point down
  26:'↓',27:'↓',28:'↓',29:'↓',30:'↓',
  // Green lane (row 9-13, col 6): arrows point left
  39:'←',40:'←',41:'←',42:'←',43:'←',
};
function pathArrow(r: number, c: number): string {
  const pi = PATH.findIndex(([pr,pc]) => pr===r && pc===c);
  return PATH_ARROWS[pi] ?? '';
}

// ── Token model ────────────────────────────────────────────────────────────────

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

const CP  = 26;  // cell pixels → 15×26 = 390px board (slightly larger, more room for tokens)
const PAD = 3;

// ── Yard inner box ─────────────────────────────────────────────────────────────

function YardBox({ startRow, startCol, color }: { startRow: number; startCol: number; color: keyof typeof C }) {
  const palette = C[color];
  const slots =
    color === 'red'    ? RED_YARD
  : color === 'blue'   ? BLUE_YARD
  : color === 'green'  ? GREEN_YARD_SLOTS
  :                      YELLOW_YARD_SLOTS;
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

// ── Crown token piece ──────────────────────────────────────────────────────────

function TokenPiece({ player, sz, pickable, nearFinish }: {
  player: 0|1; sz: number; pickable: boolean; nearFinish: boolean;
}) {
  const col = player === 0 ? C.red : C.blue;
  return (
    <div style={{
      position: 'relative',
      width: sz, height: sz,
      borderRadius: '50%',
      flexShrink: 0,
      cursor: pickable ? 'pointer' : 'default',
      background: `radial-gradient(circle at 33% 26%, ${col.token1}, ${col.token2} 52%, ${col.token3})`,
      border: `2.5px solid white`,
      boxShadow: pickable
        ? `0 0 0 3.5px ${col.ring}, 0 0 14px ${col.ring}bb, 0 4px 18px rgba(0,0,0,0.55)`
        : `0 0 0 1.5px ${col.ring}70, 0 3px 10px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.45)`,
      transform: pickable ? 'scale(1.25)' : 'scale(1)',
      transition: 'transform 0.12s, box-shadow 0.12s',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {/* Crown glyph */}
      <span style={{
        fontSize: sz * 0.48, lineHeight: 1, color: 'rgba(255,255,255,0.96)',
        textShadow: `0 1px 3px rgba(0,0,0,0.7), 0 0 6px ${col.ring}`,
        userSelect: 'none', pointerEvents: 'none', zIndex: 2,
      }}>♔</span>
      {/* Gloss */}
      <div style={{
        position: 'absolute', top: sz * 0.08, left: sz * 0.14,
        width: sz * 0.38, height: sz * 0.2,
        background: 'rgba(255,255,255,0.5)', borderRadius: '50%', pointerEvents: 'none',
      }}/>
      {/* Near-finish badge */}
      {nearFinish && (
        <div style={{
          position: 'absolute', top: -9, left: '50%', transform: 'translateX(-50%)',
          fontSize: 8, lineHeight: 1, background: '#ffd700', borderRadius: 4,
          padding: '1px 3px', color: '#7a4800', fontWeight: 900, whiteSpace: 'nowrap',
          boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
        }}>★ NEAR</div>
      )}
    </div>
  );
}

// ── Dice face ──────────────────────────────────────────────────────────────────

function DiceFace({ val, player, sz = 52 }: { val: number; player: 0|1; sz?: number }) {
  const PIPS: Record<number,[number,number][]> = {
    1: [[50,50]],
    2: [[27,27],[73,73]],
    3: [[27,27],[50,50],[73,73]],
    4: [[27,27],[73,27],[27,73],[73,73]],
    5: [[27,27],[73,27],[50,50],[27,73],[73,73]],
    6: [[27,22],[73,22],[27,50],[73,50],[27,78],[73,78]],
  };
  const col = player === 0 ? C.red : C.blue;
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
// All 4 players look human — no robot/CPU labels anywhere

const PLAYER_META = [
  { name: 'You',    emoji: '😎', itemEmoji: '🦋', color: C.red.inner,    avatarBg: C.red.inner    },
  { name: 'Alex',   emoji: '🧒', itemEmoji: '🎯', color: C.blue.inner,   avatarBg: C.blue.inner   },
  { name: 'Sara',   emoji: '👩', itemEmoji: '🍕', color: C.yellow.inner, avatarBg: C.yellow.inner },
  { name: 'Raza',   emoji: '👦', itemEmoji: '🏆', color: C.green.inner,  avatarBg: C.green.inner  },
] as const;

function PlayerPanel({
  pIdx, wins, isActive, chatEmoji,
}: { pIdx: 0|1|2|3; wins: number; isActive: boolean; chatEmoji?: string | null }) {
  const meta = PLAYER_META[pIdx];
  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 72 }}>
      {/* Emoji chat bubble */}
      {chatEmoji && (
        <div style={{
          position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)',
          background: 'white', borderRadius: 14, padding: '4px 8px', fontSize: 20,
          boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          animation: 'floatUp 2.8s ease-out forwards',
          zIndex: 20, whiteSpace: 'nowrap',
        }}>{chatEmoji}</div>
      )}
      {/* Avatar circle */}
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
      {/* Item card */}
      <div style={{
        background: 'rgba(255,255,255,0.12)', borderRadius: 8,
        border: '1px solid rgba(255,255,255,0.2)',
        width: 32, height: 32,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17,
        boxShadow: '0 2px 8px rgba(0,0,0,0.28)',
      }}>{meta.itemEmoji}</div>
      {/* Name */}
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
      {/* Settings / Info */}
      <div style={{ display: 'flex', gap: 5 }}>
        {[<Settings size={14}/>, <Info size={14}/>].map((icon, i) => (
          <button key={i} style={{
            width: 30, height: 30, borderRadius: 8, border: 'none',
            background: 'rgba(255,255,255,0.12)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'rgba(255,255,255,0.7)',
          }}>{icon}</button>
        ))}
      </div>
      {/* Currency badges */}
      <div style={{ display: 'flex', gap: 6 }}>
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          background: 'linear-gradient(135deg,#6d2f00,#b84f00)',
          borderRadius: 8, padding: '3px 8px',
          border: '1px solid #ffaa44',
          boxShadow: '0 2px 8px rgba(0,0,0,0.38)',
          minWidth: 50,
        }}>
          <div style={{ fontSize: 7.5, color: '#ffcc80', letterSpacing: 1, fontWeight: 800 }}>WINNER</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <span style={{ fontSize: 11 }}>🪙</span>
            <span style={{ color: 'white', fontWeight: 900, fontSize: 12 }}>{coins.toLocaleString()}</span>
          </div>
        </div>
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          background: 'linear-gradient(135deg,#0d2b6e,#1748a8)',
          borderRadius: 8, padding: '3px 8px',
          border: '1px solid #5588ff',
          boxShadow: '0 2px 8px rgba(0,0,0,0.38)',
          minWidth: 50,
        }}>
          <div style={{ fontSize: 7.5, color: '#90b8ff', letterSpacing: 1, fontWeight: 800 }}>RANK 2</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <span style={{ fontSize: 11 }}>🪙</span>
            <span style={{ color: 'white', fontWeight: 900, fontSize: 12 }}>{Math.round(coins*0.35).toLocaleString()}</span>
          </div>
        </div>
      </div>
      {/* Gems + close */}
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
  phase: string; rolling: boolean; isAnimating: boolean; player: 0|1;
  dispDice: number; winner: 0|1|null;
  onRoll: () => void; onUndo: () => void; undoAvailable: boolean; gemCount: number;
  onEmojiPick: (e: string) => void;
}) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const col = player === 0 ? C.red : C.blue;
  const canRoll = phase === 'roll' && !rolling && !isAnimating && winner === null;

  const p2name = PLAYER_META[1].name;
  const statusText =
    winner !== null  ? (winner === 0 ? `🏆 You Win!` : `${p2name} Wins!`) :
    phase === 'pick' ? 'Tap your token' :
    rolling          ? 'Rolling…' :
    phase === 'roll' ? 'Tap to Roll 🎲' :
    phase === 'ai'   ? `${p2name}'s turn…` : '';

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
        {/* Left: emoji + chat + gems */}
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

        {/* Center: dice + status */}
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

        {/* Right: Free Undo + chat */}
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

// ── Main component ─────────────────────────────────────────────────────────────

type Phase = 'roll'|'pick'|'ai'|'over';

interface Snapshot {
  tokens: Token[]; animSteps: number[];
  player: 0|1; dice: number; dispDice: number; phase: Phase; msg: string;
}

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
  const [chatEmoji,   setChatEmoji]   = useState<{p:0|1|2|3; emoji:string; id:number}|null>(null);
  const [undoSnap,    setUndoSnap]    = useState<Snapshot|null>(null);
  const [undoUsed,    setUndoUsed]    = useState(false);
  const [coins]                       = useState(1500 + Math.floor(Math.random()*600));
  const [gems,        setGems]        = useState(12);

  const timers   = useRef<ReturnType<typeof setTimeout>[]>([]);
  const chatTmr  = useRef<ReturnType<typeof setTimeout>|null>(null);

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

  const p2 = PLAYER_META[1].name;

  function transition(cur: 0|1, toks: Token[], extra: boolean) {
    if (allDone(toks, cur)) {
      setWinner(cur); setPhase('over');
      setMsg(cur === 0 ? '🏆 You Win!' : `${p2} wins!`);
      return;
    }
    if (extra) {
      setMsg(cur === 0 ? 'Rolled 6 — roll again! 🎲' : `${p2} rolls again…`);
      setPhase(cur === 0 ? 'roll' : 'ai');
      if (cur === 1) setAiKey(k=>k+1);
    } else {
      const np: 0|1 = cur === 0 ? 1 : 0;
      setPlayer(np); setPhase(np === 0 ? 'roll' : 'ai');
      setMsg(np === 0 ? 'Your turn! Roll the dice 🎲' : `${p2} is thinking…`);
      if (np === 1) setAiKey(k=>k+1);
    }
  }

  // ── Smooth step-by-step animation (120ms per step with 100ms CSS transition) ──
  function animateToken(gi: number, _p: 0|1, fromSteps: number, toSteps: number, onDone: () => void) {
    clearTimers();
    setIsAnimating(true);
    const steps: number[] = [];
    for (let s = fromSteps + 1; s <= toSteps; s++) steps.push(s);
    if (steps.length === 0) { setIsAnimating(false); onDone(); return; }

    // 120ms between steps — this matches the 100ms CSS transition duration
    // giving enough time for each step to complete before the next
    const MS_PER_STEP = 120;

    steps.forEach((s, idx) => {
      const t = setTimeout(() => {
        setAnimSteps(prev => { const n=[...prev]; n[gi]=s; return n; });
      }, idx * MS_PER_STEP);
      timers.current.push(t);
    });

    const done = setTimeout(() => {
      setIsAnimating(false);
      onDone();
    }, steps.length * MS_PER_STEP + 80);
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
        const t = setTimeout(()=>{ setPlayer(1); setPhase('ai'); setMsg(`${p2} is thinking…`); setAiKey(k=>k+1); }, 1100);
        timers.current.push(t);
      } else if (idxs.length === 1) {
        setMsg(`Rolled ${val}!`);
        executeMove(idxs[0], 0, tokens, val);
      } else {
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

  useEffect(() => {
    if (phase !== 'ai' || winner !== null) return;
    const snap = tokens;
    const t = setTimeout(() => {
      const val = Math.ceil(Math.random()*6);
      setDice(val); setDispDice(val);
      const aiIdxs = snap.map((t,i)=>({t,i})).filter(({t})=>t.player===1&&canMove(t,val)).map(({i})=>i);
      if (aiIdxs.length === 0) {
        setMsg(`${p2} rolled ${val} — no moves`);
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
      setMsg(captured ? `${p2} rolled ${val} — captures your token! 💀` : `${p2} rolled ${val}`);
      executeMove(best, 1, snap, val);
    }, 500 + Math.random()*300);
    timers.current.push(t);
    return () => clearTimeout(t);
  }, [phase, winner, aiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function sendEmoji(emoji: string) {
    const id = Date.now();
    setChatEmoji({ p: 0, emoji, id });
    if (chatTmr.current) clearTimeout(chatTmr.current);
    chatTmr.current = setTimeout(() => setChatEmoji(null), 2800);
  }

  function reset() {
    clearTimers();
    setTokens(makeTokens()); setAnimSteps(Array(8).fill(-1));
    setPlayer(0); setDice(0); setDispDice(0); setPhase('roll');
    setMovable([]); setWinner(null); setRolling(false); setIsAnimating(false);
    setAiKey(0); setMsg('Your turn! Roll the dice 🎲');
    setUndoSnap(null); setUndoUsed(false); setChatEmoji(null);
  }

  const redHome  = tokens.filter(t=>t.player===0&&t.steps>=57).length;
  const blueHome = tokens.filter(t=>t.player===1&&t.steps>=57).length;

  // Build target cell set for highlight
  const targetCells = new Set(
    movable.map(gi => {
      const pos = getPos(tokens[gi].player, tokens[gi].idx, animSteps[gi]);
      return pos ? `${pos[0]},${pos[1]}` : '';
    }).filter(Boolean)
  );

  // Token positions for the smooth animated layer
  const tokenPositions = tokens.map((tok, gi) => {
    const pos = getPos(tok.player, tok.idx, animSteps[gi]);
    return pos ? { pos, gi, tok } : null;
  });

  const BOARD_W = 15 * CP + 2 * PAD;
  const TOKEN_SZ = CP * 0.86;  // Larger tokens — fill slot circles like in reference

  return (
    <div
      className="select-none relative overflow-hidden"
      style={{
        fontFamily: "'Segoe UI', system-ui, sans-serif",
        background: 'radial-gradient(ellipse at 50% 35%, #5a1090 0%, #2a0058 50%, #100020 100%)',
        borderRadius: 20,
        boxShadow: '0 12px 48px rgba(0,0,0,0.75)',
        minWidth: 390,
      }}
    >
      <style>{`
        @keyframes twinkle { from { opacity:0.18; transform:scale(0.7); } to { opacity:1; transform:scale(1.4); } }
        @keyframes ping    { 75%,100% { transform:scale(1.65); opacity:0; } }
        @keyframes spin    { to { transform:rotate(360deg); } }
        @keyframes floatUp { 0% { opacity:0; transform:translateX(-50%) translateY(0); }
          12% { opacity:1; } 82% { opacity:1; transform:translateX(-50%) translateY(-30px); }
          100% { opacity:0; transform:translateX(-50%) translateY(-44px); } }
        @keyframes pulseGlow { 0%,100% { box-shadow:0 0 0 3px #ffd60088; } 50% { box-shadow:0 0 0 7px #ffd60022; } }
      `}</style>

      <SparklesBg />

      {/* Top HUD */}
      <TopHUD coins={coins} gems={gems} onReset={reset}/>

      {/* Status message */}
      <div style={{
        textAlign: 'center', padding: '5px 12px',
        fontSize: 12, fontWeight: 700, letterSpacing: 0.3,
        color: winner !== null ? '#ffd700' : phase === 'pick' ? '#ffab40' : 'rgba(255,255,255,0.75)',
        background: 'rgba(0,0,0,0.18)',
        borderBottom: '1px solid rgba(255,255,255,0.05)',
        minHeight: 26,
      }}>{msg}</div>

      {/* Top players: Sara (Yellow P3) | Alex (Blue P2) */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-end', padding:'8px 14px 4px' }}>
        <PlayerPanel pIdx={2} wins={0} isActive={false} chatEmoji={null}/>
        <PlayerPanel pIdx={1} wins={blueHome} isActive={player===1 && winner===null}
          chatEmoji={chatEmoji?.p===1 ? chatEmoji.emoji : null}/>
      </div>

      {/* Board */}
      <div style={{ display:'flex', justifyContent:'center', padding:'2px 0' }}>
        <div style={{
          position: 'relative',
          width:  BOARD_W, height: BOARD_W,
          background: '#fdf8f0',
          border: '4px solid #c47830',
          borderRadius: 16,
          boxShadow: '0 0 0 2px rgba(255,200,80,0.28), 0 8px 32px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.3)',
          flexShrink: 0, overflow: 'hidden',
        }}>
          {/* Yard overlays */}
          <YardBox startRow={0}  startCol={0}  color="green" />
          <YardBox startRow={0}  startCol={9}  color="blue"  />
          <YardBox startRow={9}  startCol={0}  color="red"   />
          <YardBox startRow={9}  startCol={9}  color="yellow"/>

          {/* Static cell grid */}
          {Array.from({length:15}, (_,r) => Array.from({length:15}, (_,c) => {
            const key  = `${r},${c}`;
            const kind = CELL_MAP.get(key);
            if (!kind) return null;
            const isTarget = targetCells.has(key);
            const arrow = (kind.startsWith('path_') || kind.startsWith('home_')) ? pathArrow(r, c) : '';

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
                if (isTarget) {
                  const gi = movable.find(i => {
                    const p = getPos(tokens[i].player, tokens[i].idx, animSteps[i]);
                    return p?.[0]===r && p?.[1]===c;
                  });
                  if (gi !== undefined) doPick(gi);
                }
              }}>
                {/* Safe star — clearly visible, colored rose/pink like reference */}
                {kind === 'safe' && (
                  <span style={{
                    fontSize: CP * 0.6, color: '#e879a0', lineHeight: 1,
                    userSelect: 'none', zIndex: 1,
                    textShadow: '0 1px 3px rgba(0,0,0,0.18)',
                    filter: 'drop-shadow(0 0 2px rgba(232,121,160,0.5))',
                  }}>★</span>
                )}
                {/* Entry lane direction arrows — visible, colored */}
                {arrow && !isTarget && (
                  <span style={{
                    fontSize: CP * 0.44, lineHeight: 1, fontWeight: 900,
                    userSelect: 'none', zIndex: 1,
                    color: kind === 'path_red'    ? `${C.red.inner}99`
                         : kind === 'path_blue'   ? `${C.blue.inner}99`
                         : kind === 'path_yellow' ? `${C.yellow.inner}cc`
                         : kind === 'path_green'  ? `${C.green.inner}99`
                         : 'rgba(0,0,0,0.22)',
                  }}>{arrow}</span>
                )}
                {/* Target pulse dot */}
                {isTarget && (
                  <div style={{
                    position:'absolute', width:CP*0.55, height:CP*0.55, borderRadius:'50%',
                    background:'rgba(255,214,0,0.28)', border:'2px dashed #ffd600',
                    animation:'ping 0.9s ease-in-out infinite', zIndex:2,
                  }}/>
                )}
              </div>
            );
          }))}

          {/* ── Token layer (absolutely positioned + CSS transitions for smooth slide) ── */}
          {tokenPositions.map(item => {
            if (!item) return null;
            const { pos: [r, c], gi, tok } = item;
            const pickable = movable.includes(gi);
            const near = tok.steps >= 48 && tok.steps < 52;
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
                  // Smooth CSS slide between cells — this eliminates "jumping"
                  transition: 'left 0.1s ease-out, top 0.1s ease-out',
                  // Stagger multi-token offsets in same cell
                  transform: isAnimating ? undefined : undefined,
                }}
                onClick={() => { if (pickable) doPick(gi); }}
              >
                <TokenPiece player={tok.player} sz={TOKEN_SZ} pickable={pickable} nearFinish={near}/>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom players: You (Red P1) | Raza (Green P4) */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', padding:'4px 14px 0' }}>
        <PlayerPanel pIdx={0} wins={redHome} isActive={player===0 && winner===null}
          chatEmoji={chatEmoji?.p===0 ? chatEmoji.emoji : null}/>
        <PlayerPanel pIdx={3} wins={0} isActive={false} chatEmoji={null}/>
      </div>

      {/* Winner overlay */}
      {winner !== null && (
        <div style={{
          position:'absolute', inset:0, zIndex:30,
          background:'rgba(0,0,0,0.65)',
          display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
          gap:14, borderRadius:20,
        }}>
          <div style={{ fontSize:64 }}>{winner === 0 ? '🏆' : PLAYER_META[1].emoji}</div>
          <div style={{ fontSize:28, fontWeight:900, color: winner===0 ? '#ffd700' : C.blue.ring }}>
            {winner === 0 ? 'You Win!' : `${p2} Wins!`}
          </div>
          <div style={{ fontSize:13, color:'rgba(255,255,255,0.6)' }}>
            {winner === 0 ? `+${coins} coins earned!` : 'Better luck next time!'}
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

      {/* Bottom action bar */}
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
