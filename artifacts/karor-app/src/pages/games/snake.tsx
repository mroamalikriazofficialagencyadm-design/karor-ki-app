/**
 * snake.tsx — Professional Snake
 *
 * Canvas-based rendering · neon glow · smooth rounded body · pulsing food.
 * requestAnimationFrame game loop · touch swipe + D-pad · retina-crisp.
 */

import { useState, useEffect, useRef, useCallback, CSSProperties } from "react";
import { playGameSound } from "@/contexts/AudioContext";

// ── Constants ──────────────────────────────────────────────────────────────────

const COLS = 20;
const ROWS = 20;
const CELL = 17;                  // virtual px — retina scales this up
const BOARD = COLS * CELL;        // 340 px
const INIT_SPEED = 165;           // ms per game tick
const MIN_SPEED  = 72;

type Pt  = [number, number];
type Dir = 'up' | 'down' | 'left' | 'right';

const OPPOSITE: Record<Dir, Dir> = { up:'down', down:'up', left:'right', right:'left' };

// ── Game logic helpers ─────────────────────────────────────────────────────────

function ptKey([r,c]: Pt) { return r * 100 + c; }

function initSnake(): Pt[] {
  return [[10,10],[10,9],[10,8],[10,7]];
}

function randFood(snake: Pt[]): Pt {
  const occ = new Set(snake.map(ptKey));
  const free: Pt[] = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (!occ.has(ptKey([r,c]))) free.push([r,c]);
  return free[Math.floor(Math.random()*free.length)] ?? [2,2];
}

function nextHead([r,c]: Pt, dir: Dir): Pt {
  if (dir==='up')    return [r-1,c];
  if (dir==='down')  return [r+1,c];
  if (dir==='left')  return [r,c-1];
  return [r,c+1];
}

// ── Canvas drawing ─────────────────────────────────────────────────────────────

function drawFrame(
  ctx: CanvasRenderingContext2D,
  W: number, H: number,
  snake: Pt[],
  food: Pt,
  ts: number,
  dir: Dir,
) {
  const cell = W / COLS;

  // ── Background ────────────────────────────────────────────────────────────────
  ctx.fillStyle = '#060d18';
  ctx.fillRect(0, 0, W, H);

  // ── Grid ──────────────────────────────────────────────────────────────────────
  ctx.save();
  ctx.strokeStyle = 'rgba(0,255,80,0.045)';
  ctx.lineWidth = 0.7;
  for (let i = 0; i <= COLS; i++) {
    ctx.beginPath(); ctx.moveTo(i*cell, 0); ctx.lineTo(i*cell, H); ctx.stroke();
  }
  for (let j = 0; j <= ROWS; j++) {
    ctx.beginPath(); ctx.moveTo(0, j*cell); ctx.lineTo(W, j*cell); ctx.stroke();
  }
  ctx.restore();

  // ── Food ──────────────────────────────────────────────────────────────────────
  {
    const [fr, fc] = food;
    const fx = fc*cell + cell/2, fy = fr*cell + cell/2;
    const pulse = 0.36 + 0.08 * Math.sin(ts / 280);
    const r = cell * pulse;

    ctx.save();
    ctx.shadowColor = '#ff2222';
    ctx.shadowBlur   = 22;
    const g = ctx.createRadialGradient(fx-r*0.22, fy-r*0.22, 0, fx, fy, r);
    g.addColorStop(0,   '#ff9999');
    g.addColorStop(0.45,'#ff2222');
    g.addColorStop(1,   '#990000');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, Math.PI*2);
    ctx.fill();

    // Gloss highlight
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(fx - r*0.28, fy - r*0.26, r*0.28, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
  }

  if (snake.length === 0) return;

  // ── Snake body ────────────────────────────────────────────────────────────────
  const drawSnakePath = () => {
    ctx.beginPath();
    snake.forEach(([r,c], i) => {
      const x = c*cell + cell/2, y = r*cell + cell/2;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
  };

  if (snake.length > 1) {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap  = 'round';

    // Outer glow pass
    ctx.shadowColor  = '#00ff55';
    ctx.shadowBlur   = 26;
    ctx.strokeStyle  = 'rgba(0,220,70,0.35)';
    ctx.lineWidth    = cell * 0.82;
    drawSnakePath();
    ctx.stroke();

    // Main body pass
    ctx.shadowBlur  = 9;
    ctx.strokeStyle = '#00bb3f';
    ctx.lineWidth   = cell * 0.72;
    drawSnakePath();
    ctx.stroke();

    // Inner bright highlight (top half of body)
    ctx.shadowBlur  = 0;
    ctx.strokeStyle = 'rgba(100,255,140,0.18)';
    ctx.lineWidth   = cell * 0.3;
    drawSnakePath();
    ctx.stroke();

    ctx.restore();
  }

  // ── Head ──────────────────────────────────────────────────────────────────────
  {
    const [hr, hc] = snake[0];
    const hx = hc*cell + cell/2, hy = hr*cell + cell/2;
    const hr2 = cell * 0.44;

    ctx.save();
    ctx.shadowColor = '#66ffaa';
    ctx.shadowBlur  = 28;

    const hg = ctx.createRadialGradient(hx-hr2*0.22, hy-hr2*0.22, 0, hx, hy, hr2);
    hg.addColorStop(0,   '#ccffdd');
    hg.addColorStop(0.4, '#44ff88');
    hg.addColorStop(1,   '#00aa33');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, hy, hr2, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();

    // Eyes – position relative to movement direction
    const eyeOff: Record<Dir, [number,number][]> = {
      right: [[-3.5,-3.5],[-3.5, 3.5]],
      left:  [[ 3.5,-3.5],[ 3.5, 3.5]],
      up:    [[-3.5,-3.5],[ 3.5,-3.5]],
      down:  [[-3.5, 3.5],[ 3.5, 3.5]],
    };
    const eyeR = cell * 0.095;
    ctx.fillStyle = '#ffffff';
    eyeOff[dir].forEach(([dx,dy]) => {
      ctx.beginPath();
      ctx.arc(hx+dx, hy+dy, eyeR, 0, Math.PI*2);
      ctx.fill();
    });
    ctx.fillStyle = '#001a08';
    eyeOff[dir].forEach(([dx,dy]) => {
      ctx.beginPath();
      ctx.arc(hx+dx, hy+dy, eyeR*0.52, 0, Math.PI*2);
      ctx.fill();
    });
  }
}

// ── Score panel ───────────────────────────────────────────────────────────────

function ScorePanel({ label, value }: { label: string; value: number }) {
  return (
    <div style={{
      display:        'flex',
      flexDirection:  'column',
      alignItems:     'center',
      background:     'rgba(0,255,80,0.06)',
      border:         '1px solid rgba(0,255,80,0.18)',
      borderRadius:   14,
      padding:        '7px 18px',
      backdropFilter: 'blur(8px)',
      minWidth:       72,
    }}>
      <span style={{ color:'rgba(0,255,80,0.45)', fontSize:9.5, fontWeight:800, letterSpacing:3, textTransform:'uppercase' }}>
        {label}
      </span>
      <span style={{
        color:      '#00ff55',
        fontSize:   22,
        fontWeight: 900,
        lineHeight: 1.1,
        fontVariantNumeric: 'tabular-nums',
        fontFeatureSettings: '"tnum"',
        textShadow: '0 0 18px rgba(0,255,80,0.6)',
      }}>
        {String(value).padStart(4, '0')}
      </span>
    </div>
  );
}

// ── D-pad button ──────────────────────────────────────────────────────────────

function DBtn({ label, onDown }: { label: string; onDown: () => void }) {
  const [pressed, setPressed] = useState(false);
  const BASE: CSSProperties = {
    width: 54, height: 54,
    borderRadius: 14,
    background:   pressed ? 'rgba(0,255,80,0.18)' : 'rgba(0,255,80,0.07)',
    border:       `1.5px solid ${pressed ? 'rgba(0,255,80,0.55)' : 'rgba(0,255,80,0.22)'}`,
    color:        pressed ? '#00ff55' : 'rgba(0,255,80,0.65)',
    fontSize:     22,
    display:      'flex', alignItems: 'center', justifyContent: 'center',
    cursor:       'pointer',
    boxShadow:    pressed ? '0 0 18px rgba(0,255,80,0.35)' : '0 0 6px rgba(0,255,80,0.1)',
    transition:   'background 0.08s, border-color 0.08s, box-shadow 0.08s',
    userSelect:   'none',
    WebkitTapHighlightColor: 'transparent',
  };
  return (
    <div style={BASE}
      onPointerDown={() => { setPressed(true); onDown(); }}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onContextMenu={e => e.preventDefault()}
    >
      {label}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function Snake() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // React state (for UI)
  const [score,  setScore]  = useState(0);
  const [best,   setBest]   = useState(0);
  const [status, setStatus] = useState<'idle'|'playing'|'over'>('idle');
  const [speed,  setSpeed]  = useState(INIT_SPEED);

  // Refs (game loop reads these without stale closures)
  const snakeRef    = useRef<Pt[]>(initSnake());
  const foodRef     = useRef<Pt>([5,10]);
  const dirRef      = useRef<Dir>('right');
  const nextDirRef  = useRef<Dir>('right');
  const scoreRef    = useRef(0);
  const speedRef    = useRef(INIT_SPEED);
  const statusRef   = useRef<'idle'|'playing'|'over'>('idle');
  const lastTickRef = useRef(0);
  const rafRef      = useRef<number>(0);

  // Init canvas (retina)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width  = BOARD * dpr;
    canvas.height = BOARD * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
  }, []);

  // RAF loop (runs forever, checks statusRef)
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;

    function frame(ts: number) {
      // Game tick
      if (statusRef.current === 'playing') {
        if (ts - lastTickRef.current >= speedRef.current) {
          lastTickRef.current = ts;

          const cur   = dirRef.current = nextDirRef.current;
          const head  = nextHead(snakeRef.current[0], cur);
          const [r,c] = head;

          // Wall or self collision
          const body = snakeRef.current.slice(0, -1);
          const dead = r < 0 || r >= ROWS || c < 0 || c >= COLS
            || body.some(([br,bc]) => br===r && bc===c);

          if (dead) {
            statusRef.current = 'over';
            setStatus('over');
            setBest(b => Math.max(b, scoreRef.current));
            playGameSound('die');
          } else {
            const ate = r === foodRef.current[0] && c === foodRef.current[1];
            const newSnake: Pt[] = ate
              ? [head, ...snakeRef.current]
              : [head, ...snakeRef.current.slice(0,-1)];
            snakeRef.current = newSnake;

            if (ate) {
              foodRef.current = randFood(newSnake);
              playGameSound('eat');
              const ns = scoreRef.current + 10;
              scoreRef.current = ns;
              const sp = Math.max(MIN_SPEED, INIT_SPEED - Math.floor(ns / 50) * 12);
              speedRef.current = sp;
              setScore(ns);
              setSpeed(sp);
            }
          }
        }
      }

      // Draw every frame regardless of status
      drawFrame(ctx, BOARD, BOARD, snakeRef.current, foodRef.current, ts, dirRef.current);

      rafRef.current = requestAnimationFrame(frame);
    }

    rafRef.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Direction change (blocks reversal)
  const changeDir = useCallback((d: Dir) => {
    if (d !== OPPOSITE[dirRef.current]) nextDirRef.current = d;
  }, []);

  // Keyboard
  useEffect(() => {
    const MAP: Record<string, Dir> = {
      ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right',
      w:'up', s:'down', a:'left', d:'right',
    };
    const h = (e: KeyboardEvent) => {
      if (MAP[e.key]) { e.preventDefault(); changeDir(MAP[e.key]); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [changeDir]);

  // Touch swipe
  const touch = useRef<Pt|null>(null);
  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    touch.current = [t.clientY, t.clientX];
  }
  function onTouchEnd(e: React.TouchEvent) {
    if (!touch.current) return;
    const t  = e.changedTouches[0];
    const dy = t.clientY - touch.current[0];
    const dx = t.clientX - touch.current[1];
    touch.current = null;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
    if (Math.abs(dx) > Math.abs(dy)) changeDir(dx > 0 ? 'right' : 'left');
    else changeDir(dy > 0 ? 'down' : 'up');
  }

  function startGame() {
    const s = initSnake();
    snakeRef.current   = s;
    foodRef.current    = randFood(s);
    dirRef.current     = 'right';
    nextDirRef.current = 'right';
    scoreRef.current   = 0;
    speedRef.current   = INIT_SPEED;
    lastTickRef.current = 0;
    statusRef.current  = 'playing';
    setScore(0); setSpeed(INIT_SPEED); setStatus('playing');
  }

  // Speed bar levels (1–6)
  const speedLevel = Math.round((INIT_SPEED - speed) / ((INIT_SPEED - MIN_SPEED) / 5));

  return (
    <div
      style={{
        display:       'flex',
        flexDirection: 'column',
        alignItems:    'center',
        gap:           14,
        userSelect:    'none',
        fontFamily:    "'Segoe UI', system-ui, sans-serif",
        width:         '100%',
        maxWidth:      400,
      }}
    >
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 2px' }}>
        <div>
          <div style={{ fontSize:24, fontWeight:900, color:'#00ff55', letterSpacing:2, textShadow:'0 0 20px rgba(0,255,80,0.55)' }}>
            🐍 SNAKE
          </div>
          <div style={{ fontSize:11, color:'rgba(255,255,255,0.28)', letterSpacing:0.5 }}>
            Swipe or use arrow keys
          </div>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <ScorePanel label="Score" value={score} />
          <ScorePanel label="Best"  value={best}  />
        </div>
      </div>

      {/* ── Speed indicator ──────────────────────────────────────────────────── */}
      <div style={{ display:'flex', alignItems:'center', gap:8, alignSelf:'flex-start', paddingLeft:2 }}>
        <span style={{ fontSize:10, color:'rgba(0,255,80,0.35)', letterSpacing:1.5, textTransform:'uppercase' }}>Speed</span>
        <div style={{ display:'flex', gap:3 }}>
          {Array.from({length:6}).map((_,i) => (
            <div key={i} style={{
              width:14, height:5, borderRadius:3,
              background: i < speedLevel ? '#00ff55' : 'rgba(0,255,80,0.12)',
              boxShadow:  i < speedLevel ? '0 0 6px rgba(0,255,80,0.5)' : 'none',
              transition: 'background 0.2s',
            }}/>
          ))}
        </div>
      </div>

      {/* ── Canvas wrapper ───────────────────────────────────────────────────── */}
      <div style={{ position:'relative' }}>
        <canvas
          ref={canvasRef}
          style={{
            width:        BOARD,
            height:       BOARD,
            display:      'block',
            borderRadius: 18,
            border:       '1.5px solid rgba(0,255,80,0.15)',
            boxShadow:    '0 0 40px rgba(0,255,80,0.12), 0 12px 40px rgba(0,0,0,0.55)',
          }}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        />

        {/* ── Idle / Launch screen ────────────────────────────────────────── */}
        {status === 'idle' && (
          <div style={{
            position:'absolute', inset:0, borderRadius:18,
            background:'#030a12',
            display:'flex', flexDirection:'column',
            alignItems:'center', justifyContent:'flex-end',
            overflow:'hidden',
          }}>
            {/* Ambient radial glow behind cobra */}
            <div style={{
              position:'absolute', inset:0,
              background:'radial-gradient(ellipse 70% 60% at 50% 62%, rgba(0,200,60,0.18) 0%, transparent 70%)',
            }}/>

            {/* Cobra hero image */}
            <img
              src="/cobra.jpg"
              alt="cobra"
              style={{
                position:   'absolute',
                bottom:     52,
                left:       '50%',
                transform:  'translateX(-50%)',
                height:     '72%',
                width:      'auto',
                objectFit:  'contain',
                filter:     'drop-shadow(0 0 28px rgba(0,255,80,0.55)) drop-shadow(0 8px 24px rgba(0,0,0,0.9)) contrast(1.08) brightness(1.05)',
                pointerEvents: 'none',
              }}
            />

            {/* Bottom gradient fade so button floats cleanly */}
            <div style={{
              position:'absolute', bottom:0, left:0, right:0, height:'38%',
              background:'linear-gradient(to top, #030a12 40%, transparent 100%)',
              pointerEvents:'none',
            }}/>

            {/* Top: game title */}
            <div style={{
              position:'absolute', top:20, left:0, right:0,
              textAlign:'center',
            }}>
              <div style={{
                fontSize:32, fontWeight:900, letterSpacing:5,
                color:'#00ff55',
                textShadow:'0 0 30px rgba(0,255,80,0.9), 0 0 60px rgba(0,255,80,0.4)',
                lineHeight:1,
              }}>
                SNAKE
              </div>
              <div style={{ color:'rgba(0,255,80,0.4)', fontSize:10.5, letterSpacing:3.5, marginTop:4 }}>
                EAT · GROW · SURVIVE
              </div>
            </div>

            {/* Bottom CTA */}
            <div style={{ position:'relative', zIndex:5, width:'100%', textAlign:'center', paddingBottom:18 }}>
              <button
                onClick={startGame}
                style={{
                  padding:    '14px 52px',
                  borderRadius: 18,
                  background: 'linear-gradient(135deg,#00ff55 0%,#00cc44 60%,#009933 100%)',
                  color:      '#001a08',
                  fontWeight: 900,
                  fontSize:   17,
                  border:     'none',
                  cursor:     'pointer',
                  letterSpacing: 2,
                  boxShadow:  '0 0 32px rgba(0,255,80,0.65), 0 4px 16px rgba(0,0,0,0.4)',
                }}
              >
                ▶ PLAY
              </button>
            </div>
          </div>
        )}

        {/* ── Game Over overlay ────────────────────────────────────────────── */}
        {status === 'over' && (
          <div style={{
            position:'absolute', inset:0, borderRadius:18,
            background:'rgba(4,8,16,0.93)',
            display:'flex', flexDirection:'column',
            alignItems:'center', justifyContent:'flex-end',
            overflow:'hidden',
          }}>
            {/* Dimmed cobra in background */}
            <img
              src="/cobra.jpg"
              alt="cobra"
              style={{
                position:   'absolute',
                bottom:     60,
                left:       '50%',
                transform:  'translateX(-50%)',
                height:     '62%',
                width:      'auto',
                objectFit:  'contain',
                filter:     'grayscale(0.6) brightness(0.45) drop-shadow(0 0 14px rgba(255,40,40,0.35))',
                pointerEvents: 'none',
              }}
            />
            {/* Red vignette overlay */}
            <div style={{
              position:'absolute', inset:0,
              background:'radial-gradient(ellipse 80% 70% at 50% 55%, transparent 30%, rgba(120,0,0,0.45) 100%)',
              pointerEvents:'none',
            }}/>
            {/* Bottom gradient */}
            <div style={{
              position:'absolute', bottom:0, left:0, right:0, height:'45%',
              background:'linear-gradient(to top, rgba(4,8,16,1) 40%, transparent)',
              pointerEvents:'none',
            }}/>

            {/* Top: GAME OVER title */}
            <div style={{ position:'absolute', top:22, left:0, right:0, textAlign:'center' }}>
              <div style={{
                fontSize:28, fontWeight:900, letterSpacing:4,
                color:'#ff3333',
                textShadow:'0 0 28px rgba(255,40,40,0.9), 0 0 56px rgba(255,0,0,0.4)',
                lineHeight:1,
              }}>
                GAME OVER
              </div>
              <div style={{ color:'rgba(255,255,255,0.35)', fontSize:11, letterSpacing:1.5, marginTop:6 }}>
                The cobra wins this round…
              </div>
            </div>

            {/* Score badge */}
            <div style={{ position:'relative', zIndex:5, textAlign:'center', marginBottom:14 }}>
              <div style={{
                display:'inline-flex', flexDirection:'column', alignItems:'center',
                background:'rgba(0,0,0,0.55)', border:'1px solid rgba(255,255,255,0.1)',
                borderRadius:14, padding:'10px 28px', marginBottom:14,
              }}>
                <span style={{ color:'rgba(255,255,255,0.4)', fontSize:10, letterSpacing:3, textTransform:'uppercase' }}>Score</span>
                <span style={{ color:'#00ff55', fontSize:28, fontWeight:900, textShadow:'0 0 14px rgba(0,255,80,0.6)' }}>
                  {String(score).padStart(4,'0')}
                </span>
                {score > 0 && score === best && (
                  <span style={{ color:'#ffd700', fontSize:11, fontWeight:700 }}>🏆 New Best!</span>
                )}
              </div>
              <br/>
              <button
                onClick={startGame}
                style={{
                  padding:'13px 44px', borderRadius:16,
                  background:'linear-gradient(135deg,#00ff55,#009933)',
                  color:'#001a08', fontWeight:900, fontSize:16,
                  border:'none', cursor:'pointer', letterSpacing:1.5,
                  boxShadow:'0 0 28px rgba(0,255,80,0.5)',
                }}
              >
                🔄 RETRY
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── D-pad ───────────────────────────────────────────────────────────── */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(3,54px)', gridTemplateRows:'repeat(3,54px)', gap:7 }}>
        {([
          [null,              { d:'up'    as Dir, label:'▲' }, null               ],
          [{ d:'left'  as Dir, label:'◀' }, null, { d:'right' as Dir, label:'▶' }],
          [null,              { d:'down'  as Dir, label:'▼' }, null               ],
        ] as ({ d:Dir; label:string }|null)[][]).map((row,ri) =>
          row.map((btn, ci) =>
            btn
              ? <DBtn key={`${ri}-${ci}`} label={btn.label} onDown={() => changeDir(btn.d)} />
              : <div key={`${ri}-${ci}`} />
          )
        )}
      </div>

      {/* Quit hint */}
      {status === 'playing' && (
        <button
          onClick={() => { statusRef.current = 'idle'; setStatus('idle'); setScore(0); }}
          style={{ color:'rgba(255,255,255,0.18)', fontSize:11, background:'none', border:'none', cursor:'pointer', padding:'4px 8px' }}
        >
          ✕ Quit
        </button>
      )}
    </div>
  );
}
