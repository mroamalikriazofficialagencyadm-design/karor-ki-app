/**
 * ludo.tsx — Premium Ludo (Ludo Star style)
 *
 * Visual overhaul matching the reference:
 *  • Deep-purple gradient background with sparkle particles
 *  • Top HUD — ⚙️ Info | 🏆 WINNER coins | 👑 RANK coins | 💎 gems | ✕
 *  • 4-corner player panels — circular avatar + name + item card + chat bubble
 *  • Crown tokens: white ring → colored fill → ♔ crown
 *  • Board: vibrant yard colors, direction arrows, safe-star markers
 *  • Bottom action bar — emoji picker · dice/status · 🔁 Free Undo · chat
 *  • Functional 1-use Free Undo per game turn
 *
 * Game logic unchanged (Human=Red bottom-left vs CPU=Blue top-right).
 */

import { useState, useEffect, useRef, CSSProperties } from "react";
import { Settings, Info, X, Smile, MessageCircle, RotateCcw, Gem } from "lucide-react";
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

const YELLOW_HOME: [number,number][] = [[7,9],[7,10],[7,11],[7,12],[7,13]];
const GREEN_HOME:  [number,number][] = [[9,7],[10,7],[11,7],[12,7],[13,7]];

const GREEN_YARD_SLOTS:  [number,number][] = [[2,1],[2,3],[4,1],[4,3]];
const YELLOW_YARD_SLOTS: [number,number][] = [[10,10],[10,12],[12,10],[12,12]];

const RED_ENTRY  = 0;
const BLUE_ENTRY = 13;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// ── Color palette (premium vibrant, matching reference) ────────────────────────

const C = {
  red: {
    yard: '#b71c1c', inner: '#e53935',
    path: '#ffcdd2', home: ['#ffcdd2','#e53935'] as [string,string],
    token1: '#ff8a80', token2: '#e53935', token3: '#b71c1c', ring: '#ff5252',
  },
  blue: {
    yard: '#0d47a1', inner: '#1976d2',
    path: '#bbdefb', home: ['#bbdefb','#1976d2'] as [string,string],
    token1: '#82b1ff', token2: '#1e88e5', token3: '#0d47a1', ring: '#448aff',
  },
  green: {
    yard: '#1b5e20', inner: '#388e3c',
    path: '#c8e6c9', home: ['#c8e6c9','#388e3c'] as [string,string],
  },
  yellow: {
    yard: '#bf6000', inner: '#e6920a',
    path: '#fff3e0', home: ['#fff3e0','#e6920a'] as [string,string],
  },
};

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
    case 'yard_red':    return { background: (r===9||r===14||c===0||c===5) ? C.red.yard    : C.red.inner,    border: 'none' };
    case 'yard_blue':   return { background: (r===0||r===5||c===9||c===14) ? C.blue.yard   : C.blue.inner,   border: 'none' };
    case 'yard_green':  return { background: (r===0||r===5||c===0||c===5)  ? C.green.yard  : C.green.inner,  border: 'none' };
    case 'yard_yellow': return { background: (r===9||r===14||c===9||c===14)? C.yellow.yard : C.yellow.inner, border: 'none' };
    case 'path':        return { background: '#ffffff', border: '0.5px solid #ddd' };
    case 'safe':        return { background: '#ffffff', border: '0.5px solid #ddd' };
    case 'path_red':    return { background: C.red.path,    border: `0.5px solid ${C.red.inner}` };
    case 'path_blue':   return { background: C.blue.path,   border: `0.5px solid ${C.blue.inner}` };
    case 'path_yellow': return { background: C.yellow.path, border: `0.5px solid ${C.yellow.inner}` };
    case 'path_green':  return { background: C.green.path,  border: `0.5px solid ${C.green.inner}` };
    case 'home_red':    return { background: `linear-gradient(90deg,${C.red.path},${C.red.inner})`,       border: '0.5px solid #ef9a9a' };
    case 'home_blue':   return { background: `linear-gradient(180deg,${C.blue.path},${C.blue.inner})`,   border: '0.5px solid #90caf9' };
    case 'home_yellow': return { background: `linear-gradient(270deg,${C.yellow.path},${C.yellow.inner})`, border: '0.5px solid #ffcc80' };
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
  return { background: '#f5f5f5', border: 'none' };
}

// ── Path direction arrows ──────────────────────────────────────────────────────
// Map path index → arrow char for colored path tiles
const PATH_ARROWS: Record<number, string> = {
  0:'↑',1:'↑',2:'↑',3:'↑',4:'↑',            // red entry — going up
  13:'→',14:'→',15:'→',16:'→',17:'→',         // blue entry — going right
  26:'↓',27:'↓',28:'↓',29:'↓',30:'↓',         // yellow entry — going down
  39:'←',40:'←',41:'←',42:'←',43:'←',         // green entry — going left
};

function pathArrow(r: number, c: number): string {
  const pi = PATH.findIndex(([pr,pc])=>pr===r&&pc===c);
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

const CP  = 25;   // cell pixels (15×25 = 375px board)
const PAD = 3;

// ── Yard inner box ─────────────────────────────────────────────────────────────

function YardBox({ startRow, startCol, color }: { startRow: number; startCol: number; color: 'red'|'blue'|'green'|'yellow' }) {
  const palette = C[color];
  const slots =
    color === 'red'    ? RED_YARD
  : color === 'blue'   ? BLUE_YARD
  : color === 'green'  ? GREEN_YARD_SLOTS
  :                      YELLOW_YARD_SLOTS;

  return (
    <div style={{
      position: 'absolute',
      left:     (startCol + 1) * CP + PAD,
      top:      (startRow + 1) * CP + PAD,
      width:    4 * CP, height: 4 * CP,
      borderRadius: 14,
      background:   `${palette.inner}e8`,
      boxShadow:    `inset 0 2px 12px rgba(0,0,0,0.4), inset 0 -1px 0 rgba(255,255,255,0.18)`,
      zIndex: 2, pointerEvents: 'none',
    }}>
      {slots.map(([sr, sc], i) => {
        const relRow = sr - (startRow + 1);
        const relCol = sc - (startCol + 1);
        return (
          <div key={i} style={{
            position: 'absolute',
            left:     relCol * CP + CP * 0.1,
            top:      relRow * CP + CP * 0.1,
            width:    CP * 0.8, height: CP * 0.8,
            borderRadius: '50%',
            background:   'rgba(0,0,0,0.22)',
            border:       '1.5px solid rgba(255,255,255,0.22)',
            boxShadow:    'inset 0 2px 6px rgba(0,0,0,0.35)',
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
      position:   'relative',
      width: sz, height: sz,
      borderRadius: '50%',
      flexShrink: 0,
      cursor: 'pointer',
      // White outer ring + colored inner gradient
      background: `radial-gradient(circle at 35% 28%, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.85) 28%, ${col.token1} 30%, ${col.token2} 60%, ${col.token3} 100%)`,
      border:     `2.5px solid white`,
      boxShadow:  pickable
        ? `0 0 0 3.5px ${col.ring}, 0 0 12px ${col.ring}99, 0 4px 16px rgba(0,0,0,0.5)`
        : `0 0 0 1.5px ${col.ring}80, 0 3px 8px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.5)`,
      transform:  pickable ? 'scale(1.22)' : 'scale(1)',
      transition: 'transform 0.12s, box-shadow 0.12s',
      display:    'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      {/* Crown icon */}
      <span style={{
        fontSize:   sz * 0.46,
        lineHeight: 1,
        color:      'rgba(255,255,255,0.96)',
        textShadow: `0 1px 3px rgba(0,0,0,0.7), 0 0 6px ${col.ring}`,
        userSelect: 'none',
        pointerEvents: 'none',
        zIndex: 2,
      }}>♔</span>
      {/* Gloss overlay */}
      <div style={{
        position:   'absolute',
        top:         sz * 0.08, left: sz * 0.15,
        width:       sz * 0.4,  height: sz * 0.2,
        background:  'rgba(255,255,255,0.55)',
        borderRadius: '50%',
        pointerEvents: 'none',
      }}/>
      {/* Near-finish badge */}
      {nearFinish && (
        <div style={{
          position: 'absolute', top: -9, left: '50%', transform: 'translateX(-50%)',
          fontSize: 8, lineHeight: 1, background: '#ffd700', borderRadius: 4,
          padding: '1px 3px', color: '#7a4800', fontWeight: 900, whiteSpace: 'nowrap',
          boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
        }}>★ CLOSE</div>
      )}
    </div>
  );
}

// ── Dice face ──────────────────────────────────────────────────────────────────

function DiceFace({ val, player, sz = 48 }: { val: number; player: 0|1; sz?: number }) {
  const PIPS: Record<number,[number,number][]> = {
    1: [[50,50]],
    2: [[25,25],[75,75]],
    3: [[25,25],[50,50],[75,75]],
    4: [[25,25],[75,25],[25,75],[75,75]],
    5: [[25,25],[75,25],[50,50],[25,75],[75,75]],
    6: [[25,22],[75,22],[25,50],[75,50],[25,78],[75,78]],
  };
  const col = player === 0 ? C.red : C.blue;
  if (val < 1 || val > 6) return (
    <div style={{ width: sz, height: sz, display:'flex', alignItems:'center', justifyContent:'center', fontSize: sz*0.65 }}>🎲</div>
  );
  return (
    <div style={{
      width: sz, height: sz,
      background: player === 0 ? 'linear-gradient(145deg,#fff8f8,#ffffff)' : 'linear-gradient(145deg,#f0f4ff,#ffffff)',
      borderRadius: sz * 0.2,
      border: `2.5px solid ${col.ring}`,
      boxShadow: `0 3px 10px rgba(0,0,0,0.3), 0 0 0 1px rgba(255,255,255,0.6), 0 0 12px ${col.ring}55`,
      position: 'relative', flexShrink: 0,
    }}>
      {PIPS[val].map(([x,y],i) => (
        <div key={i} style={{
          position: 'absolute',
          left: `calc(${x}% - ${sz*0.1}px)`,
          top:  `calc(${y}% - ${sz*0.1}px)`,
          width: sz*0.2, height: sz*0.2,
          borderRadius: '50%',
          background: col.inner,
          boxShadow: `0 1px 3px rgba(0,0,0,0.35)`,
        }}/>
      ))}
    </div>
  );
}

// ── Player corner panel ────────────────────────────────────────────────────────

const PLAYER_META = [
  { name: 'You',    emoji: '😎', itemEmoji: '🦋', color: '#e53935', bgGrad: 'from-red-900/60 to-red-800/40',   border: 'border-red-500/50',   avatarBg: '#e53935' },
  { name: 'CPU',    emoji: '🤖', itemEmoji: '👑', color: '#1976d2', bgGrad: 'from-blue-900/60 to-blue-800/40', border: 'border-blue-500/50',  avatarBg: '#1976d2' },
  { name: 'P3',     emoji: '😄', itemEmoji: '🍕', color: '#e6920a', bgGrad: 'from-yellow-900/60 to-yellow-800/40', border: 'border-yellow-500/50', avatarBg: '#cc7700' },
  { name: 'P4',     emoji: '🌟', itemEmoji: '🍦', color: '#388e3c', bgGrad: 'from-green-900/60 to-green-800/40',  border: 'border-green-500/50',  avatarBg: '#388e3c' },
] as const;

function PlayerPanel({
  pIdx, wins, isActive, chatEmoji,
}: {
  pIdx: 0|1|2|3; wins: number; isActive: boolean; chatEmoji?: string | null;
}) {
  const meta = PLAYER_META[pIdx];
  return (
    <div className={cn(
      "relative flex flex-col items-center gap-1 w-[78px]",
    )}>
      {/* Chat bubble */}
      {chatEmoji && (
        <div style={{
          position: 'absolute', top: -6, left: '50%', transform: 'translateX(-50%)',
          background: 'white', borderRadius: 14, padding: '4px 8px', fontSize: 20,
          boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          animation: 'floatUp 2.5s ease-out forwards',
          zIndex: 20, whiteSpace: 'nowrap',
        }}>{chatEmoji}</div>
      )}
      {/* Avatar circle */}
      <div style={{
        width: 52, height: 52, borderRadius: '50%',
        background: isActive
          ? `radial-gradient(circle at 35% 30%, ${meta.color}dd, ${meta.color})`
          : `radial-gradient(circle at 35% 30%, ${meta.color}80, ${meta.color}55)`,
        border: `3px solid ${isActive ? meta.color : meta.color + '60'}`,
        boxShadow: isActive ? `0 0 0 2.5px rgba(255,255,255,0.8), 0 0 16px ${meta.color}88` : `0 2px 8px rgba(0,0,0,0.3)`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 26, transition: 'all 0.3s',
        position: 'relative',
      }}>
        {meta.emoji}
        {/* Active indicator ring pulse */}
        {isActive && (
          <div style={{
            position: 'absolute', inset: -5,
            borderRadius: '50%',
            border: `2px solid ${meta.color}`,
            animation: 'ping 1.2s cubic-bezier(0,0,0.2,1) infinite',
            opacity: 0.6,
          }}/>
        )}
      </div>
      {/* Item card */}
      <div style={{
        background: 'rgba(255,255,255,0.12)', borderRadius: 8,
        border: '1px solid rgba(255,255,255,0.2)',
        width: 34, height: 34,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 18,
        boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
      }}>{meta.itemEmoji}</div>
      {/* Name + home count */}
      <div style={{ textAlign: 'center' }}>
        <div style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: 700, lineHeight: 1 }}>{meta.name}</div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 2, marginTop: 2 }}>
          {[0,1,2,3].map(i => (
            <div key={i} style={{
              width: 6, height: 6, borderRadius: '50%',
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
      background: 'rgba(0,0,0,0.35)',
      borderBottom: '1px solid rgba(255,255,255,0.08)',
    }}>
      {/* Left buttons */}
      <div style={{ display: 'flex', gap: 6 }}>
        <button style={{
          width: 32, height: 32, borderRadius: 8, border: 'none',
          background: 'rgba(255,255,255,0.12)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Settings size={15} color="rgba(255,255,255,0.75)" />
        </button>
        <button style={{
          width: 32, height: 32, borderRadius: 8, border: 'none',
          background: 'rgba(255,255,255,0.12)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Info size={15} color="rgba(255,255,255,0.75)" />
        </button>
      </div>

      {/* Center currency badges */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {/* WINNER badge */}
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          background: 'linear-gradient(135deg, #7a3800, #c45c00)',
          borderRadius: 8, padding: '3px 8px',
          border: '1px solid #ffa040',
          boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
          minWidth: 52,
        }}>
          <div style={{ fontSize: 8, color: '#ffd080', letterSpacing: 1, fontWeight: 800 }}>WINNER</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: 12 }}>🪙</span>
            <span style={{ color: 'white', fontWeight: 900, fontSize: 13 }}>{coins.toLocaleString()}</span>
          </div>
        </div>
        {/* RANK badge */}
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          background: 'linear-gradient(135deg, #1a3a7a, #2255b0)',
          borderRadius: 8, padding: '3px 8px',
          border: '1px solid #4488ff',
          boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
          minWidth: 52,
        }}>
          <div style={{ fontSize: 8, color: '#88aaff', letterSpacing: 1, fontWeight: 800 }}>RANK 2</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            <span style={{ fontSize: 12 }}>🪙</span>
            <span style={{ color: 'white', fontWeight: 900, fontSize: 13 }}>{Math.round(coins * 0.34).toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Right: gems + close */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 4,
          background: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: '4px 8px',
          border: '1px solid rgba(255,255,255,0.15)',
        }}>
          <Gem size={14} color="#a855f7" />
          <span style={{ color: 'white', fontWeight: 800, fontSize: 12 }}>{gems.toLocaleString()}</span>
        </div>
        <button onClick={onReset} style={{
          width: 28, height: 28, borderRadius: 7, border: 'none',
          background: 'rgba(255,80,80,0.2)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#ff8888',
        }}>
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

// ── Bottom action bar ──────────────────────────────────────────────────────────

const EMOJI_OPTIONS = ['😎','😂','🔥','💪','👑','😤','🎉','😏'] as const;

function BottomBar({
  phase, rolling, isAnimating, player, dispDice, winner,
  onRoll, onUndo, undoAvailable, gemCount,
  onEmojiPick,
}: {
  phase: string; rolling: boolean; isAnimating: boolean; player: 0|1;
  dispDice: number; winner: 0|1|null;
  onRoll: () => void;
  onUndo: () => void; undoAvailable: boolean; gemCount: number;
  onEmojiPick: (e: string) => void;
}) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const col = player === 0 ? C.red : C.blue;
  const canRoll = phase === 'roll' && !rolling && !isAnimating && winner === null;

  return (
    <div style={{ padding: '10px 12px 8px', display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Emoji picker popup */}
      {emojiOpen && (
        <div style={{
          display: 'flex', gap: 6, justifyContent: 'center',
          background: 'rgba(0,0,0,0.5)', borderRadius: 16, padding: '8px 12px',
          border: '1px solid rgba(255,255,255,0.12)',
          flexWrap: 'wrap',
        }}>
          {EMOJI_OPTIONS.map(e => (
            <button key={e} onClick={() => { onEmojiPick(e); setEmojiOpen(false); }}
              style={{
                fontSize: 24, background: 'none', border: 'none', cursor: 'pointer',
                padding: '2px 4px', borderRadius: 8,
                transition: 'transform 0.1s',
              }}>{e}</button>
          ))}
        </div>
      )}

      {/* Main action row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        {/* Left: emoji + chat + mic */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            onClick={() => setEmojiOpen(o => !o)}
            style={{
              width: 38, height: 38, borderRadius: 12,
              background: emojiOpen ? 'rgba(255,255,100,0.25)' : 'rgba(255,255,255,0.1)',
              border: '1.5px solid rgba(255,255,255,0.18)',
              cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
            <Smile size={18} color="rgba(255,255,200,0.9)" />
          </button>
          <button style={{
            width: 38, height: 38, borderRadius: 12,
            background: 'rgba(255,255,255,0.1)', border: '1.5px solid rgba(255,255,255,0.18)',
            cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <MessageCircle size={18} color="rgba(255,255,255,0.75)" />
          </button>
          {/* Gem counter */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 4,
            background: 'rgba(168,85,247,0.15)', borderRadius: 10, padding: '4px 8px',
            border: '1px solid rgba(168,85,247,0.3)',
          }}>
            <Gem size={12} color="#c084fc" />
            <span style={{ color: '#e9d5ff', fontWeight: 800, fontSize: 13 }}>{gemCount}</span>
          </div>
        </div>

        {/* Center: dice */}
        <button
          onClick={onRoll}
          disabled={!canRoll}
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
            background: 'none', border: 'none', cursor: canRoll ? 'pointer' : 'default',
            opacity: 1,
          }}
        >
          <div style={{ position: 'relative' }}>
            <DiceFace val={dispDice} player={player} sz={52} />
            {rolling && (
              <div style={{
                position: 'absolute', inset: -3, borderRadius: 12,
                border: `3px solid ${col.ring}`,
                animation: 'spin 0.4s linear infinite',
                opacity: 0.8,
              }}/>
            )}
          </div>
          <span style={{
            fontSize: 9, color: canRoll ? col.ring : 'rgba(255,255,255,0.4)',
            fontWeight: 800, letterSpacing: 0.5, textTransform: 'uppercase',
          }}>
            {winner !== null ? (winner === 0 ? '🏆 Win!' : '🤖 CPU Wins') :
             phase === 'roll' ? (rolling ? 'Rolling…' : 'Tap to Roll') :
             phase === 'pick' ? 'Pick token' :
             phase === 'ai'   ? 'CPU turn…' : ''}
          </span>
        </button>

        {/* Right: Undo + chat */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
          {/* Free Undo button */}
          <button
            onClick={onUndo}
            disabled={!undoAvailable}
            style={{
              display: 'flex', alignItems: 'center', gap: 5,
              background: undoAvailable
                ? 'linear-gradient(135deg,#1a7a2a,#2db83f)'
                : 'rgba(255,255,255,0.08)',
              borderRadius: 12, padding: '7px 12px',
              border: undoAvailable ? '1.5px solid #4dcc5f' : '1.5px solid rgba(255,255,255,0.12)',
              cursor: undoAvailable ? 'pointer' : 'not-allowed',
              boxShadow: undoAvailable ? '0 3px 12px rgba(30,180,50,0.4)' : 'none',
              transition: 'all 0.2s',
            }}
          >
            <RotateCcw size={14} color={undoAvailable ? '#a0ffa8' : 'rgba(255,255,255,0.35)'} />
            <div>
              <div style={{ color: undoAvailable ? '#a0ffa8' : 'rgba(255,255,255,0.35)', fontSize: 9, fontWeight: 800 }}>Free Undo</div>
              <div style={{ color: undoAvailable ? '#e0ffe0' : 'rgba(255,255,255,0.25)', fontSize: 8 }}>1 use / turn</div>
            </div>
          </button>
          {/* Chat bubble */}
          <button style={{
            width: 38, height: 38, borderRadius: 12,
            background: 'rgba(255,255,255,0.1)', border: '1.5px solid rgba(255,255,255,0.18)',
            cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <MessageCircle size={18} color="rgba(255,255,255,0.75)" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Sparkle background dots ────────────────────────────────────────────────────

function SparklesBg() {
  const pts = [
    [8,12],[15,30],[25,18],[35,8],[45,22],[55,10],[65,25],[75,15],[85,8],[92,20],
    [5,50],[18,65],[28,80],[38,55],[48,70],[58,85],[68,60],[78,75],[88,50],[95,65],
  ];
  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {pts.map(([x,y],i) => (
        <div key={i} style={{
          position: 'absolute',
          left: `${x}%`, top: `${y}%`,
          width: i%3===0 ? 3 : 2, height: i%3===0 ? 3 : 2,
          borderRadius: '50%',
          background: `rgba(255,255,255,${0.25 + (i%4)*0.12})`,
          animation: `twinkle ${1.5 + (i%4)*0.7}s ease-in-out infinite alternate`,
          animationDelay: `${(i*0.3)%2}s`,
        }}/>
      ))}
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────────

type Phase = 'roll'|'pick'|'ai'|'over';

interface Snapshot {
  tokens: Token[]; animSteps: number[];
  player: 0|1; dice: number; dispDice: number;
  phase: Phase; msg: string;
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
  // New premium state
  const [chatEmoji,   setChatEmoji]   = useState<{p: 0|1|2|3; emoji: string; id: number} | null>(null);
  const [undoSnap,    setUndoSnap]    = useState<Snapshot | null>(null);
  const [undoUsed,    setUndoUsed]    = useState(false);
  const [coins]                       = useState(1500 + Math.floor(Math.random() * 500));
  const [gems,        setGems]        = useState(12);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const chatTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearTimers() { timers.current.forEach(clearTimeout); timers.current = []; }

  function saveSnap() {
    setUndoSnap({ tokens: tokens.map(t=>({...t})), animSteps: [...animSteps], player, dice, dispDice, phase, msg });
    setUndoUsed(false);
  }

  function doUndo() {
    if (!undoSnap || undoUsed || gems < 1) return;
    clearTimers();
    setTokens(undoSnap.tokens.map(t=>({...t})));
    setAnimSteps([...undoSnap.animSteps]);
    setPlayer(undoSnap.player);
    setDice(undoSnap.dice);
    setDispDice(undoSnap.dispDice);
    setPhase(undoSnap.phase);
    setMsg(undoSnap.msg);
    setMovable([]);
    setIsAnimating(false);
    setUndoSnap(null);
    setUndoUsed(true);
    setGems(g => g - 1);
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
    const done = setTimeout(() => { setIsAnimating(false); onDone(); }, steps.length * MS + 120);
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

  // Chat emoji with auto-dismiss
  function sendEmoji(emoji: string) {
    const id = Date.now();
    setChatEmoji({ p: 0, emoji, id });
    if (chatTimer.current) clearTimeout(chatTimer.current);
    chatTimer.current = setTimeout(() => setChatEmoji(null), 2800);
  }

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
    setUndoSnap(null); setUndoUsed(false); setChatEmoji(null);
  }

  const redHome  = tokens.filter(t=>t.player===0&&t.steps>=57).length;
  const blueHome = tokens.filter(t=>t.player===1&&t.steps>=57).length;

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
      {/* CSS keyframes injected inline */}
      <style>{`
        @keyframes twinkle { from { opacity: 0.2; transform: scale(0.8); } to { opacity: 1; transform: scale(1.3); } }
        @keyframes ping { 75%,100% { transform: scale(1.6); opacity: 0; } }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes floatUp { 0% { opacity:0; transform: translateX(-50%) translateY(0); }
          15% { opacity:1; } 80% { opacity:1; transform: translateX(-50%) translateY(-28px); }
          100% { opacity:0; transform: translateX(-50%) translateY(-40px); } }
      `}</style>

      {/* Sparkle bg */}
      <SparklesBg />

      {/* ── Top HUD ─────────────────────────────────────────────────────────── */}
      <TopHUD coins={coins} gems={gems} onReset={reset} />

      {/* ── Msg banner ──────────────────────────────────────────────────────── */}
      <div style={{
        textAlign: 'center', padding: '5px 12px',
        fontSize: 12, fontWeight: 700, letterSpacing: 0.3,
        color: winner !== null ? '#ffd700' : phase === 'pick' ? '#ff8a65' : 'rgba(255,255,255,0.75)',
        background: 'rgba(0,0,0,0.2)',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        minHeight: 26,
      }}>{msg}</div>

      {/* ── Top player panels (Yellow P3, Blue CPU) ─────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', padding: '8px 14px 4px' }}>
        <PlayerPanel pIdx={2} wins={0} isActive={false} chatEmoji={null} />
        <PlayerPanel pIdx={1} wins={blueHome} isActive={player===1 && winner===null}
          chatEmoji={chatEmoji?.p === 1 ? chatEmoji.emoji : null} />
      </div>

      {/* ── Board ────────────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'center', padding: '2px 0' }}>
        <div
          style={{
            position: 'relative',
            width:  15*CP + 2*PAD,
            height: 15*CP + 2*PAD,
            background: '#fdf8f0',
            border:       '4px solid #c47830',
            borderRadius: 16,
            boxShadow: '0 0 0 2px rgba(255,200,80,0.3), 0 8px 32px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.3)',
            flexShrink: 0, overflow: 'hidden',
          }}
        >
          {/* Yard box overlays */}
          <YardBox startRow={0}  startCol={0}  color="green"  />
          <YardBox startRow={0}  startCol={9}  color="blue"   />
          <YardBox startRow={9}  startCol={0}  color="red"    />
          <YardBox startRow={9}  startCol={9}  color="yellow" />

          {/* Cells */}
          {Array.from({length:15}, (_,r) => Array.from({length:15}, (_,c) => {
            const key  = `${r},${c}`;
            const kind = CELL_MAP.get(key);
            if (!kind) return null;

            const items    = byCell.get(key) ?? [];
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
              position: 'absolute',
              left:   c*CP + PAD,
              top:    r*CP + PAD,
              width:  CP, height: CP,
              boxSizing: 'border-box',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              zIndex: isTarget ? 8 : items.length > 0 ? 7 : 3,
              ...cellBg(kind, r, c),
              ...(isTarget ? { outline: '2.5px solid #ffd600', outlineOffset: '-1px', zIndex: 9 } : {}),
            };

            // Direction arrow for colored path tiles
            const arrow = (kind.startsWith('path_') || kind.startsWith('home_')) ? pathArrow(r, c) : '';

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
                  <div style={{ fontSize: CP * 0.52, color: '#bbb', lineHeight: 1, userSelect: 'none' }}>★</div>
                )}
                {/* Direction arrow on colored path */}
                {arrow && !items.length && (
                  <div style={{
                    fontSize: CP * 0.46,
                    color: 'rgba(0,0,0,0.28)',
                    lineHeight: 1,
                    fontWeight: 900,
                    userSelect: 'none',
                  }}>{arrow}</div>
                )}
                {/* Target glow ring */}
                {isTarget && !items.length && (
                  <div style={{
                    width: CP * 0.6, height: CP * 0.6,
                    borderRadius: '50%',
                    background: 'rgba(255,214,0,0.35)',
                    border: '2px dashed #ffd600',
                    animation: 'ping 1s ease-in-out infinite',
                  }}/>
                )}

                {/* Tokens */}
                {items.length === 1 && !isSlot && (
                  <div onClick={(e) => { e.stopPropagation(); if (isTarget) doPick(items[0].gi); }}>
                    <TokenPiece
                      player={items[0].tok.player}
                      sz={CP * 0.82}
                      pickable={isTarget && items[0].tok.player === 0}
                      nearFinish={items[0].tok.steps >= 48 && items[0].tok.steps < 52}
                    />
                  </div>
                )}
                {items.length > 1 && !isSlot && (
                  <div style={{ position: 'relative', width: CP * 0.82, height: CP * 0.82 }}>
                    {items.slice(0,2).map((it, ti) => (
                      <div key={ti} style={{
                        position: 'absolute',
                        left: ti === 0 ? 0 : '30%',
                        top:  ti === 0 ? 0 : '30%',
                        zIndex: ti + 1,
                      }}
                        onClick={(e) => { e.stopPropagation(); if (isTarget && it.tok.player===0) doPick(it.gi); }}>
                        <TokenPiece
                          player={it.tok.player}
                          sz={CP * 0.58}
                          pickable={isTarget && it.tok.player === 0}
                          nearFinish={false}
                        />
                      </div>
                    ))}
                    {items.length > 2 && (
                      <div style={{
                        position: 'absolute', bottom: -3, right: -3,
                        background: '#ffd600', borderRadius: '50%',
                        width: 13, height: 13,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 8, fontWeight: 900, color: '#7a4800',
                      }}>{items.length}</div>
                    )}
                  </div>
                )}

                {/* Yard slot tokens */}
                {isSlot && items.length > 0 && items.map((it, ti) => (
                  <div key={ti}
                    onClick={(e) => { e.stopPropagation(); if (isTarget && it.tok.player===0) doPick(it.gi); }}
                    style={{ zIndex: ti+4, position: 'absolute' }}>
                    <TokenPiece
                      player={it.tok.player}
                      sz={CP * 0.78}
                      pickable={isTarget && it.tok.player === 0}
                      nearFinish={false}
                    />
                  </div>
                ))}
              </div>
            );
          }))}
        </div>
      </div>

      {/* ── Bottom player panels (Red=You, Green P4) ─────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '4px 14px 0' }}>
        <PlayerPanel pIdx={0} wins={redHome} isActive={player===0 && winner===null}
          chatEmoji={chatEmoji?.p === 0 ? chatEmoji.emoji : null} />
        <PlayerPanel pIdx={3} wins={0} isActive={false} chatEmoji={null} />
      </div>

      {/* ── Winner overlay ───────────────────────────────────────────────────── */}
      {winner !== null && (
        <div style={{
          position: 'absolute', inset: 0, zIndex: 30,
          background: 'rgba(0,0,0,0.65)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          gap: 14, borderRadius: 20,
        }}>
          <div style={{ fontSize: 64 }}>{winner === 0 ? '🏆' : '🤖'}</div>
          <div style={{ fontSize: 28, fontWeight: 900, color: winner===0?'#ffd700':'#82b1ff' }}>
            {winner === 0 ? 'You Win!' : 'CPU Wins!'}
          </div>
          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)' }}>
            {winner === 0 ? `+${coins} coins earned!` : 'Better luck next time!'}
          </div>
          <button onClick={reset} style={{
            display: 'flex', alignItems: 'center', gap: 8,
            background: 'linear-gradient(135deg,#7c1fa0,#b020d0)',
            border: '2px solid rgba(255,255,255,0.3)',
            borderRadius: 14, padding: '10px 24px', cursor: 'pointer',
            color: 'white', fontWeight: 800, fontSize: 15,
            boxShadow: '0 4px 20px rgba(180,40,220,0.5)',
          }}>
            <RotateCcw size={16} /> Play Again
          </button>
        </div>
      )}

      {/* ── Bottom action bar ────────────────────────────────────────────────── */}
      <BottomBar
        phase={phase} rolling={rolling} isAnimating={isAnimating}
        player={player} dispDice={dispDice} winner={winner}
        onRoll={doRoll}
        onUndo={doUndo}
        undoAvailable={undoSnap !== null && !undoUsed && gems >= 1}
        gemCount={gems}
        onEmojiPick={sendEmoji}
      />
    </div>
  );
}
