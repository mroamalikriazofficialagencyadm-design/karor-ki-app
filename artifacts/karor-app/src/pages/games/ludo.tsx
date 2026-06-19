/**
 * ludo.tsx — 2-player Ludo (Human Red vs Computer Blue)
 *
 * Smooth step-by-step token animation: each token walks through
 * every board tile in sequence, never jumping.
 * 4-color board · glossy gradient tokens · animated dice.
 */

import { useState, useEffect, useRef, CSSProperties } from "react";
import { RotateCcw } from "lucide-react";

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

// ── Cell map ───────────────────────────────────────────────────────────────────

type CellKind =
  | 'path' | 'safe' | 'red_path' | 'blue_path'
  | 'red_home' | 'blue_home'
  | 'red_yard' | 'blue_yard' | 'green_yard' | 'yellow_yard'
  | 'center';

const CELL_CSS: Record<CellKind, CSSProperties> = {
  path:        { background: '#ffffff', border: '1px solid #ddd' },
  safe:        { background: '#ffe84d', border: '1px solid #ccaa00' },
  red_path:    { background: '#ff7070', border: '1px solid #cc2222' },
  blue_path:   { background: '#6ab0ff', border: '1px solid #2266cc' },
  red_home:    { background: '#ffb8b8', border: '1px solid #ff6666' },
  blue_home:   { background: '#b8d4ff', border: '1px solid #6699ff' },
  red_yard:    { background: 'linear-gradient(135deg,#ef4444,#991b1b)' },
  blue_yard:   { background: 'linear-gradient(135deg,#3b82f6,#1e3a8a)' },
  green_yard:  { background: 'linear-gradient(135deg,#22c55e,#14532d)' },
  yellow_yard: { background: 'linear-gradient(135deg,#f59e0b,#78350f)' },
  center:      { background: 'linear-gradient(135deg,#ef4444 25%,#3b82f6 25%,#3b82f6 50%,#22c55e 50%,#22c55e 75%,#f59e0b 75%)' },
};

function buildCellMap() {
  const m = new Map<string, CellKind>();
  for (let r = 0; r <= 5;  r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'green_yard');
  for (let r = 0; r <= 5;  r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'blue_yard');
  for (let r = 9; r <= 14; r++) for (let c = 0; c <= 5;  c++) m.set(`${r},${c}`, 'red_yard');
  for (let r = 9; r <= 14; r++) for (let c = 9; c <= 14; c++) m.set(`${r},${c}`, 'yellow_yard');
  PATH.forEach(([r,c], i) => {
    if      (i <= 4)            m.set(`${r},${c}`, 'red_path');
    else if (i >= 13 && i <= 17) m.set(`${r},${c}`, 'blue_path');
    else if (SAFE.has(i))        m.set(`${r},${c}`, 'safe');
    else                         m.set(`${r},${c}`, 'path');
  });
  RED_HOME.forEach(([r,c])  => m.set(`${r},${c}`, 'red_home'));
  BLUE_HOME.forEach(([r,c]) => m.set(`${r},${c}`, 'blue_home'));
  for (let r = 6; r <= 8; r++) for (let c = 6; c <= 8; c++) m.set(`${r},${c}`, 'center');
  return m;
}
const CELL_MAP = buildCellMap();

// ── Token model ────────────────────────────────────────────────────────────────

interface Token { player: 0|1; idx: number; steps: number }

function makeTokens(): Token[] {
  return [
    ...[0,1,2,3].map(idx => ({ player: 0 as const, idx, steps: -1 })),
    ...[0,1,2,3].map(idx => ({ player: 1 as const, idx, steps: -1 })),
  ];
}

function getPos(player: 0|1, idx: number, steps: number): [number,number] | null {
  if (steps < 0)  return (player === 0 ? RED_YARD : BLUE_YARD)[idx];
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

// ── Visual helpers ─────────────────────────────────────────────────────────────

const DICE_FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

const TOKEN_GRAD: Record<0|1, string> = {
  0: 'radial-gradient(circle at 32% 26%, #fca5a5 0%, #dc2626 55%, #7f1d1d 100%)',
  1: 'radial-gradient(circle at 32% 26%, #93c5fd 0%, #2563eb 55%, #1e3a8a 100%)',
};
const TOKEN_BORDER: Record<0|1, string> = { 0: '#f87171', 1: '#60a5fa' };
const TOKEN_SHADOW: Record<0|1, string> = {
  0: '0 3px 10px rgba(185,28,28,0.7)',
  1: '0 3px 10px rgba(29,78,216,0.7)',
};

const CP = 25; // cell pixels (15×25 = 375px board)

// ── Component ──────────────────────────────────────────────────────────────────

type Phase = 'roll'|'pick'|'ai'|'over';

export function Ludo() {
  const [tokens,      setTokens]      = useState<Token[]>(makeTokens);
  // animSteps mirrors logical steps but lags during animation (visual state)
  const [animSteps,   setAnimSteps]   = useState<number[]>(() => Array(8).fill(-1));
  const [player,      setPlayer]      = useState<0|1>(0);
  const [dice,        setDice]        = useState(0);
  const [dispDice,    setDispDice]    = useState(0);
  const [phase,       setPhase]       = useState<Phase>('roll');
  const [movable,     setMovable]     = useState<number[]>([]);
  const [msg,         setMsg]         = useState('🎲 Your turn — roll the dice!');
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
      setMsg(cur === 0 ? '🎲 Rolled 6 — roll again!' : '🤖 Computer rolls again…');
      setPhase(cur === 0 ? 'roll' : 'ai');
      if (cur === 1) setAiKey(k => k + 1);
    } else {
      const np: 0|1 = cur === 0 ? 1 : 0;
      setPlayer(np);
      setPhase(np === 0 ? 'roll' : 'ai');
      setMsg(np === 0 ? '🎲 Your turn — roll the dice!' : '🤖 Computer is thinking…');
      if (np === 1) setAiKey(k => k + 1);
    }
  }

  /** Animate token gi from fromSteps→toSteps one tile at a time, then call onDone */
  function animateToken(gi: number, player: 0|1, fromSteps: number, toSteps: number, onDone: () => void) {
    clearTimers();
    setIsAnimating(true);
    const steps: number[] = [];
    for (let s = fromSteps + 1; s <= toSteps; s++) steps.push(s);
    if (steps.length === 0) {
      // Instant (e.g. token done/finished)
      setIsAnimating(false);
      onDone();
      return;
    }
    const MS = Math.max(80, Math.min(130, 650 / steps.length)); // adaptive speed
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

  /** Apply logical move + start visual animation */
  function executeMove(gi: number, currentPlayer: 0|1, currentTokens: Token[], diceVal: number) {
    const fromSteps = currentTokens[gi].steps;
    const next = applyMove(currentTokens, gi, diceVal);
    setTokens(next);
    // Snap captured tokens back to yard instantly
    setAnimSteps(prev => {
      const n = [...prev];
      next.forEach((t, i) => { if (i !== gi && currentTokens[i].steps >= 0 && t.steps === -1) n[i] = -1; });
      return n;
    });
    animateToken(gi, currentPlayer, fromSteps, next[gi].steps, () => {
      transition(currentPlayer, next, diceVal === 6);
    });
  }

  // ── Roll dice ────────────────────────────────────────────────────────────────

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
        setMsg(`Rolled ${val} — pick a token!`);
      }
    }, 80);
  }

  function doPick(gi: number) {
    if (!movable.includes(gi) || isAnimating) return;
    setMovable([]);
    setPhase('roll'); // temp
    executeMove(gi, 0, tokens, dice);
  }

  // ── AI turn ──────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (phase !== 'ai' || winner !== null) return;
    const snap = tokens;
    const t = setTimeout(() => {
      const val = Math.ceil(Math.random() * 6);
      setDice(val); setDispDice(val);
      const aiIdxs = snap.map((t,i)=>({t,i})).filter(({t})=>t.player===1&&canMove(t,val)).map(({i})=>i);
      if (aiIdxs.length === 0) {
        setMsg(`🤖 Rolled ${val} — no moves!`);
        const t2 = setTimeout(()=>{ setPlayer(0); setPhase('roll'); setMsg('🎲 Your turn — roll the dice!'); }, 900);
        timers.current.push(t2);
        return;
      }
      // Heuristic: prefer capture > exit yard > advance furthest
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

  // ── Build visual cell map ────────────────────────────────────────────────────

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
    setAiKey(0); setMsg('🎲 Your turn — roll the dice!');
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col items-center gap-3 select-none w-full" style={{ fontFamily: "'Segoe UI',sans-serif" }}>

      {/* Status bar */}
      <div className="w-full rounded-2xl overflow-hidden shadow-lg" style={{ background: 'linear-gradient(135deg,#1e3a6e,#2a52a0)' }}>
        <div className="px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 rounded-full" style={{
              background: TOKEN_GRAD[player], border: `2px solid ${TOKEN_BORDER[player]}`,
              boxShadow: TOKEN_SHADOW[player],
            }} />
            <span className="text-white text-sm font-bold">{player===0?'You':'Computer'}</span>
          </div>
          <div className="text-4xl leading-none" style={{ filter:'drop-shadow(0 2px 6px rgba(255,200,0,0.8))' }}>
            {dispDice > 0 ? DICE_FACE[dispDice] : '🎲'}
          </div>
          <div className="text-right">
            <div className="text-white/50 text-[10px] uppercase tracking-wider">Home</div>
            <div className="text-white font-black text-lg leading-none">
              {tokens.filter(t=>t.player===0&&t.steps>=57).length}
              <span className="text-white/30 text-xs"> vs </span>
              {tokens.filter(t=>t.player===1&&t.steps>=57).length}
              <span className="text-white/40 text-sm font-normal">/4</span>
            </div>
          </div>
        </div>
        <div className="bg-black/20 px-4 py-2 text-center">
          <p className="text-white/90 text-sm font-medium">{msg}</p>
        </div>
      </div>

      {/* Board */}
      <div className="relative rounded-2xl overflow-hidden shadow-2xl" style={{
        width: 15*CP+6, height: 15*CP+6,
        background: '#fef3c7',
        border: '3px solid #d97706',
        flexShrink: 0,
      }}>
        {Array.from({length:15},(_,r)=>Array.from({length:15},(_,c)=>{
          const key  = `${r},${c}`;
          const kind = CELL_MAP.get(key);
          if (!kind) return null;
          const items = byCell.get(key) ?? [];
          const isTarget = movable.some(gi=>{
            const p=getPos(tokens[gi].player,tokens[gi].idx,animSteps[gi]);
            return p?.[0]===r&&p?.[1]===c;
          });
          const cellStyle: CSSProperties = {
            position: 'absolute', left: c*CP+3, top: r*CP+3,
            width: CP, height: CP, boxSizing: 'border-box',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            ...CELL_CSS[kind],
            ...(isTarget ? { outline: '2.5px solid #ffe000', zIndex: 6 } : {}),
          };
          return (
            <div key={key} style={cellStyle} onClick={()=>{
              if (isTarget && items.length) {
                const redItem = items.find(x=>x.tok.player===0);
                if (redItem) doPick(redItem.gi);
              }
            }}>
              {/* Safe star */}
              {kind==='safe'&&!items.length&&(
                <span style={{fontSize:10,color:'#78350f',fontWeight:900}}>★</span>
              )}
              {/* Yard slot dot */}
              {(kind==='red_yard'||kind==='blue_yard'||kind==='green_yard'||kind==='yellow_yard')&&!items.length&&(
                <div style={{width:CP*0.45,height:CP*0.45,borderRadius:'50%',background:'rgba(255,255,255,0.18)',border:'1.5px solid rgba(255,255,255,0.35)'}}/>
              )}
              {/* Tokens */}
              {items.length>0&&(
                <div style={{display:'flex',flexWrap:'wrap',gap:1,width:'100%',height:'100%',padding:2,alignItems:'center',justifyContent:'center',position:'relative',zIndex:7}}>
                  {items.map(({tok,gi},ti)=>{
                    const pickable = movable.includes(gi);
                    const sz = items.length>2?CP*0.34:items.length>1?CP*0.44:CP*0.7;
                    return (
                      <div key={ti} onClick={e=>{e.stopPropagation();doPick(gi);}} style={{
                        width:sz,height:sz,borderRadius:'50%',flexShrink:0,cursor:'pointer',
                        background:TOKEN_GRAD[tok.player],
                        border:`2px solid ${TOKEN_BORDER[tok.player]}`,
                        boxShadow:pickable?`0 0 0 2.5px white,${TOKEN_SHADOW[tok.player]}`:TOKEN_SHADOW[tok.player],
                        transform:pickable?'scale(1.18)':'scale(1)',
                        transition:'transform 0.12s,box-shadow 0.12s',
                        position:'relative',
                      }}>
                        {tok.steps>=48&&tok.steps<57&&(
                          <span style={{position:'absolute',top:-7,left:'50%',transform:'translateX(-50%)',fontSize:8,lineHeight:1}}>👑</span>
                        )}
                        {/* gloss */}
                        <div style={{position:'absolute',top:sz*0.1,left:sz*0.15,width:sz*0.35,height:sz*0.22,background:'rgba(255,255,255,0.55)',borderRadius:'50%',pointerEvents:'none'}}/>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }))}

        {/* Winner overlay */}
        {winner!==null&&(
          <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.78)',backdropFilter:'blur(4px)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:14,zIndex:20}}>
            <div style={{fontSize:64,lineHeight:1}}>{winner===0?'🏆':'🤖'}</div>
            <div style={{color:'white',fontSize:24,fontWeight:900}}>{winner===0?'You Win!':'Computer Wins!'}</div>
            <button onClick={reset} style={{display:'flex',alignItems:'center',gap:8,padding:'11px 28px',borderRadius:16,background:'linear-gradient(135deg,#fbbf24,#d97706)',color:'#000',fontWeight:900,fontSize:16,border:'none',cursor:'pointer',boxShadow:'0 4px 18px rgba(251,191,36,0.55)'}}>
              🎲 Play Again
            </button>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center gap-4 flex-wrap justify-center">
        {phase==='roll'&&winner===null&&(
          <button onClick={doRoll} disabled={rolling||isAnimating}
            className="flex items-center gap-2 px-8 py-3 rounded-2xl font-black text-lg active:scale-95 transition-all disabled:opacity-50"
            style={{background:'linear-gradient(135deg,#fbbf24,#d97706)',color:'#000',border:'none',boxShadow:'0 4px 20px rgba(251,191,36,0.5)',cursor:'pointer'}}>
            {rolling?'🎲 Rolling…':isAnimating?'⏳ Moving…':'🎲 Roll Dice'}
          </button>
        )}
        {phase==='ai'&&<p className="text-white/45 text-sm animate-pulse">🤖 Computer is playing…</p>}
        {phase==='pick'&&!isAnimating&&<p className="text-yellow-400 text-sm font-bold animate-pulse">👆 Tap your red token to move</p>}
        {isAnimating&&phase!=='ai'&&<p className="text-white/40 text-xs animate-pulse">Moving…</p>}
        {winner===null&&(
          <button onClick={reset} className="flex items-center gap-1 text-white/25 text-xs hover:text-white/50 transition-colors">
            <RotateCcw className="w-3 h-3"/> Restart
          </button>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs text-white/40 justify-center">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-full" style={{background:TOKEN_GRAD[0],border:`1.5px solid ${TOKEN_BORDER[0]}`}}/>You (Red)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-3 h-3 rounded-full" style={{background:TOKEN_GRAD[1],border:`1.5px solid ${TOKEN_BORDER[1]}`}}/>Computer (Blue)
        </span>
        <span className="text-yellow-500/60">★ safe</span>
        <span>👑 near finish</span>
      </div>
    </div>
  );
}
