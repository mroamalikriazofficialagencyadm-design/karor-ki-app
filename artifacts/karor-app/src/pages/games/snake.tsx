/**
 * snake.tsx — Classic Snake arcade game
 *
 * 20×20 CSS grid · arrow keys + on-screen D-pad · speed increases with score.
 * Pure React/CSS — no canvas, no external deps, instant load.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

const COLS = 20;
const ROWS = 20;
const CELL = 17; // px per cell → 20×17 = 340px board (fits mobile)
const INIT_SPEED = 160; // ms per tick
const MIN_SPEED = 70;

type Pt = [number, number];
type Dir = 'up' | 'down' | 'left' | 'right';

const OPPOSITE: Record<Dir, Dir> = { up:'down', down:'up', left:'right', right:'left' };

function randPt(snake: Pt[]): Pt {
  const occupied = new Set(snake.map(([r,c])=>`${r},${c}`));
  const free: Pt[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (!occupied.has(`${r},${c}`)) free.push([r,c]);
  return free[Math.floor(Math.random()*free.length)] ?? [0,0];
}

function moveHead([r,c]: Pt, dir: Dir): Pt {
  if (dir==='up')    return [r-1,c];
  if (dir==='down')  return [r+1,c];
  if (dir==='left')  return [r,c-1];
  return [r,c+1];
}

function initSnake(): Pt[] {
  return [[10,10],[10,9],[10,8]];
}

export function Snake() {
  const [snake,    setSnake]    = useState<Pt[]>(initSnake);
  const [food,     setFood]     = useState<Pt>([5,10]);
  const [dir,      setDir]      = useState<Dir>('right');
  const [nextDir,  setNextDir]  = useState<Dir>('right');
  const [score,    setScore]    = useState(0);
  const [best,     setBest]     = useState(0);
  const [status,   setStatus]   = useState<'idle'|'playing'|'over'>('idle');
  const [speed,    setSpeed]    = useState(INIT_SPEED);

  const stateRef = useRef({ snake, food, dir, nextDir, score, status, speed });
  stateRef.current = { snake, food, dir, nextDir, score, status, speed };

  // Game loop
  useEffect(() => {
    if (status !== 'playing') return;
    const id = setInterval(() => {
      const s = stateRef.current;
      const d = s.nextDir;
      const newHead = moveHead(s.snake[0], d);
      const [r, c] = newHead;

      // Wall collision
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) {
        setStatus('over');
        setBest(b => Math.max(b, s.score));
        return;
      }
      // Self collision (skip tail tip which is about to move)
      const body = s.snake.slice(0, -1);
      if (body.some(([br,bc]) => br===r && bc===c)) {
        setStatus('over');
        setBest(b => Math.max(b, s.score));
        return;
      }

      const ateFood = r===s.food[0] && c===s.food[1];
      const newSnake: Pt[] = ateFood ? [newHead,...s.snake] : [newHead,...s.snake.slice(0,-1)];
      const newFood = ateFood ? randPt(newSnake) : s.food;
      const newScore = ateFood ? s.score + 10 : s.score;
      const newSpeed = ateFood ? Math.max(MIN_SPEED, INIT_SPEED - Math.floor(newScore/50)*10) : s.speed;

      setSnake(newSnake);
      setFood(newFood);
      setDir(d);
      if (ateFood) { setScore(newScore); setSpeed(newSpeed); }
    }, speed);
    return () => clearInterval(id);
  }, [status, speed]);

  // Keyboard
  const changeDir = useCallback((d: Dir) => {
    const cur = stateRef.current.dir;
    if (d !== OPPOSITE[cur]) setNextDir(d);
  }, []);

  useEffect(() => {
    const map: Record<string, Dir> = {
      ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right',
      w:'up', s:'down', a:'left', d:'right',
    };
    const handler = (e: KeyboardEvent) => {
      if (map[e.key]) { e.preventDefault(); changeDir(map[e.key]); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [changeDir]);

  // Touch swipe
  const touch = useRef<Pt | null>(null);
  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    touch.current = [t.clientY, t.clientX];
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (!touch.current) return;
    const t = e.changedTouches[0];
    const dy = t.clientY - touch.current[0];
    const dx = t.clientX - touch.current[1];
    touch.current = null;
    if (Math.abs(dx) < 15 && Math.abs(dy) < 15) return;
    if (Math.abs(dx) > Math.abs(dy)) changeDir(dx > 0 ? 'right' : 'left');
    else changeDir(dy > 0 ? 'down' : 'up');
  }

  function startGame() {
    const s = initSnake();
    setSnake(s); setFood(randPt(s));
    setDir('right'); setNextDir('right');
    setScore(0); setSpeed(INIT_SPEED); setStatus('playing');
  }

  // Build cell sets for fast rendering
  const snakeSet = new Set(snake.map(([r,c])=>`${r},${c}`));
  const headKey = `${snake[0][0]},${snake[0][1]}`;
  const foodKey = `${food[0]},${food[1]}`;

  const BOARD = COLS * CELL;

  return (
    <div className="flex flex-col items-center gap-3 select-none" style={{ fontFamily: "'Segoe UI',sans-serif" }}>

      {/* Header */}
      <div className="w-full flex items-center justify-between px-1">
        <div>
          <div className="text-2xl font-black text-green-400 tracking-tight">🐍 Snake</div>
          <div className="text-xs text-white/35">Swipe or use arrow keys</div>
        </div>
        <div className="flex gap-2">
          {[{label:'SCORE',val:score},{label:'BEST',val:best}].map(({label,val})=>(
            <div key={label} className="text-center rounded-xl px-3 py-2 bg-white/8">
              <div className="text-[10px] font-bold text-white/50 tracking-wider">{label}</div>
              <div className="text-white font-black text-lg leading-none">{val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Speed indicator */}
      <div className="flex gap-1 items-center text-xs text-white/30">
        <span>Speed:</span>
        {Array.from({length:5}).map((_,i)=>(
          <div key={i} className={cn('w-3 h-1.5 rounded-sm', (INIT_SPEED-speed)/18>i?'bg-green-400':'bg-white/15')} />
        ))}
      </div>

      {/* Board */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        style={{
          width: BOARD, height: ROWS*CELL,
          background: '#0f1923',
          borderRadius: 14,
          border: '2px solid rgba(255,255,255,0.08)',
          display: 'grid',
          gridTemplateColumns: `repeat(${COLS},${CELL}px)`,
          gridTemplateRows: `repeat(${ROWS},${CELL}px)`,
          position: 'relative',
          flexShrink: 0,
          boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          touchAction: 'none',
          overflow: 'hidden',
        }}
      >
        {Array.from({length: ROWS*COLS}, (_,i)=>{
          const r = Math.floor(i/COLS), c = i%COLS;
          const key = `${r},${c}`;
          const isHead = key===headKey;
          const isSnake = snakeSet.has(key);
          const isFood  = key===foodKey;
          return (
            <div key={key} style={{
              width: CELL, height: CELL,
              background: isHead
                ? 'radial-gradient(circle at 35% 30%,#86efac,#16a34a)'
                : isSnake
                ? '#22c55e'
                : isFood
                ? 'radial-gradient(circle at 35% 30%,#fca5a5,#ef4444)'
                : (r+c)%2===0?'rgba(255,255,255,0.02)':'transparent',
              borderRadius: isHead ? 5 : isSnake ? 3 : isFood ? '50%' : 0,
              boxShadow: isHead
                ? '0 0 8px rgba(34,197,94,0.7)'
                : isFood
                ? '0 0 10px rgba(239,68,68,0.7)'
                : 'none',
              transition: 'background 0.05s',
              display: isFood ? 'flex' : 'block',
              alignItems: 'center', justifyContent: 'center',
              fontSize: 10,
            }}>
              {isFood && '🍎'}
            </div>
          );
        })}

        {/* Overlay: idle */}
        {status==='idle'&&(
          <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.75)',backdropFilter:'blur(3px)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:14,borderRadius:12}}>
            <div style={{fontSize:52}}>🐍</div>
            <div style={{color:'white',fontSize:20,fontWeight:900}}>Snake</div>
            <div style={{color:'rgba(255,255,255,0.5)',fontSize:13,textAlign:'center',padding:'0 20px'}}>Eat apples to grow · Don't hit the walls!</div>
            <button onClick={startGame} style={{padding:'12px 32px',borderRadius:14,background:'linear-gradient(135deg,#22c55e,#15803d)',color:'white',fontWeight:900,fontSize:16,border:'none',cursor:'pointer',boxShadow:'0 4px 16px rgba(34,197,94,0.5)'}}>
              ▶ Start Game
            </button>
          </div>
        )}

        {/* Overlay: game over */}
        {status==='over'&&(
          <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.82)',backdropFilter:'blur(4px)',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:14,borderRadius:12}}>
            <div style={{fontSize:52}}>💀</div>
            <div style={{color:'white',fontSize:22,fontWeight:900}}>Game Over!</div>
            <div style={{color:'rgba(255,255,255,0.5)',fontSize:14}}>Score: <b style={{color:'#86efac'}}>{score}</b></div>
            <button onClick={startGame} style={{padding:'12px 32px',borderRadius:14,background:'linear-gradient(135deg,#22c55e,#15803d)',color:'white',fontWeight:900,fontSize:16,border:'none',cursor:'pointer',boxShadow:'0 4px 16px rgba(34,197,94,0.5)'}}>
              🔄 Play Again
            </button>
          </div>
        )}
      </div>

      {/* D-pad */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,52px)', gridTemplateRows:'repeat(3,52px)', gap:6 }}>
        {([
          [null,         {d:'up'    as Dir, label:'▲'}, null],
          [{d:'left' as Dir, label:'◀'}, null, {d:'right' as Dir, label:'▶'}],
          [null,         {d:'down'  as Dir, label:'▼'}, null],
        ] as ({d:Dir;label:string}|null)[][]).map((row,ri)=>row.map((btn,ci)=>
          btn ? (
            <button key={`${ri}-${ci}`} onPointerDown={()=>changeDir(btn.d)}
              style={{width:52,height:52,borderRadius:12,background:'rgba(255,255,255,0.08)',border:'1px solid rgba(255,255,255,0.12)',color:'rgba(255,255,255,0.7)',fontSize:18,fontWeight:900,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',WebkitTapHighlightColor:'transparent'}}
              onContextMenu={e=>e.preventDefault()}>
              {btn.label}
            </button>
          ) : <div key={`${ri}-${ci}`}/>
        ))}
      </div>

      <button onClick={() => { setStatus('idle'); setSnake(initSnake()); setScore(0); }}
        className="flex items-center gap-1.5 text-white/20 text-xs hover:text-white/45 transition-colors">
        <RotateCcw className="w-3 h-3" /> Quit
      </button>
    </div>
  );
}
