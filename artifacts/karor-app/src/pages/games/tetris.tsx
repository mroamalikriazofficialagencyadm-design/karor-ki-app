/**
 * Tetris — Canvas-based with RAF game loop.
 * Mobile: on-screen ← ↻ → ↓↓ buttons.
 * Desktop: arrow keys + Z/↑ rotate + Space hard-drop.
 * All state lives in a ref-object to avoid stale closures in the RAF loop.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { RotateCcw } from "lucide-react";

const W = 10, H = 20, CELL = 28;

type Color = string;
type Board = (Color | 0)[][];

const SHAPES: { cells: [number, number][]; color: Color }[] = [
  { cells: [[0,1],[1,1],[2,1],[3,1]], color: "#22D3EE" }, // I
  { cells: [[0,0],[1,0],[0,1],[1,1]], color: "#FBBF24" }, // O
  { cells: [[1,0],[0,1],[1,1],[2,1]], color: "#A855F7" }, // T
  { cells: [[1,0],[2,0],[0,1],[1,1]], color: "#22C55E" }, // S
  { cells: [[0,0],[1,0],[1,1],[2,1]], color: "#EF4444" }, // Z
  { cells: [[2,0],[0,1],[1,1],[2,1]], color: "#F97316" }, // L
  { cells: [[0,0],[0,1],[1,1],[2,1]], color: "#3B82F6" }, // J
];

interface Piece { cells: [number, number][]; color: Color; x: number; y: number }

function makeBoard(): Board { return Array.from({ length: H }, () => Array(W).fill(0)); }

function randPiece(): Piece {
  const s = SHAPES[Math.floor(Math.random() * SHAPES.length)];
  return { cells: s.cells.map(c => [...c] as [number, number]), color: s.color, x: 3, y: -1 };
}

function rotateCW(cells: [number, number][]): [number, number][] {
  const maxY = Math.max(...cells.map(c => c[1]));
  const r = cells.map(([x, y]) => [maxY - y, x] as [number, number]);
  const minX = Math.min(...r.map(c => c[0]));
  const minY = Math.min(...r.map(c => c[1]));
  return r.map(([x, y]) => [x - minX, y - minY]);
}

function valid(board: Board, cells: [number, number][], px: number, py: number): boolean {
  return cells.every(([cx, cy]) => {
    const x = px + cx, y = py + cy;
    return x >= 0 && x < W && y < H && (y < 0 || !board[y][x]);
  });
}

function lockBoard(board: Board, piece: Piece): Board {
  const nb = board.map(r => [...r]) as Board;
  piece.cells.forEach(([cx, cy]) => {
    const x = piece.x + cx, y = piece.y + cy;
    if (y >= 0) nb[y][x] = piece.color;
  });
  return nb;
}

function clearLines(board: Board): { board: Board; cleared: number } {
  const kept = board.filter(row => row.some(c => !c));
  const cleared = H - kept.length;
  const empty: Board = Array.from({ length: cleared }, () => Array(W).fill(0));
  return { board: [...empty, ...kept] as Board, cleared };
}

function ghostRow(board: Board, piece: Piece): number {
  let gy = piece.y;
  while (valid(board, piece.cells, piece.x, gy + 1)) gy++;
  return gy;
}

interface GState {
  board: Board; piece: Piece; next: Piece;
  score: number; level: number; lines: number;
  over: boolean; lastDrop: number;
}

export function Tetris() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gs = useRef<GState>({
    board: makeBoard(), piece: randPiece(), next: randPiece(),
    score: 0, level: 1, lines: 0, over: false, lastDrop: Date.now(),
  });
  const [uiScore, setUiScore] = useState(0);
  const [uiLevel, setUiLevel] = useState(1);
  const [uiOver, setUiOver] = useState(false);

  const restart = useCallback(() => {
    const g = gs.current;
    g.board = makeBoard(); g.piece = randPiece(); g.next = randPiece();
    g.score = 0; g.level = 1; g.lines = 0;
    g.over = false; g.lastDrop = Date.now();
    setUiScore(0); setUiLevel(1); setUiOver(false);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const g = gs.current;

    function draw() {
      if (!canvas) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#06060e";
      ctx.fillRect(0, 0, W * CELL, H * CELL);

      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          if (g.board[r][c]) {
            ctx.fillStyle = g.board[r][c] as string;
            ctx.fillRect(c * CELL + 1, r * CELL + 1, CELL - 2, CELL - 2);
            ctx.fillStyle = "rgba(255,255,255,0.18)";
            ctx.fillRect(c * CELL + 2, r * CELL + 2, CELL - 4, 5);
          } else {
            ctx.strokeStyle = "rgba(255,255,255,0.05)";
            ctx.lineWidth = 0.5;
            ctx.strokeRect(c * CELL + 0.5, r * CELL + 0.5, CELL - 1, CELL - 1);
          }
        }
      }

      const gy = ghostRow(g.board, g.piece);
      g.piece.cells.forEach(([cx, cy]) => {
        if (gy !== g.piece.y && gy + cy >= 0) {
          ctx.strokeStyle = g.piece.color;
          ctx.globalAlpha = 0.28;
          ctx.lineWidth = 1.5;
          ctx.strokeRect((g.piece.x + cx) * CELL + 2, (gy + cy) * CELL + 2, CELL - 4, CELL - 4);
          ctx.globalAlpha = 1;
        }
      });

      g.piece.cells.forEach(([cx, cy]) => {
        if (g.piece.y + cy >= 0) {
          ctx.fillStyle = g.piece.color;
          ctx.fillRect((g.piece.x + cx) * CELL + 1, (g.piece.y + cy) * CELL + 1, CELL - 2, CELL - 2);
          ctx.fillStyle = "rgba(255,255,255,0.2)";
          ctx.fillRect((g.piece.x + cx) * CELL + 2, (g.piece.y + cy) * CELL + 2, CELL - 4, 5);
        }
      });

      if (g.over) {
        ctx.fillStyle = "rgba(0,0,0,0.78)";
        ctx.fillRect(0, 0, W * CELL, H * CELL);
        ctx.fillStyle = "#D4AF37";
        ctx.font = "bold 22px system-ui";
        ctx.textAlign = "center";
        ctx.fillText("GAME OVER", W * CELL / 2, H * CELL / 2 - 12);
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.font = "13px system-ui";
        ctx.fillText("Tap Restart to play again", W * CELL / 2, H * CELL / 2 + 14);
      }
    }

    function spawnNext() {
      g.piece = { ...g.next, x: 3, y: -1 };
      g.next = randPiece();
      if (!valid(g.board, g.piece.cells, g.piece.x, g.piece.y + 1)) {
        g.over = true;
        setUiOver(true);
      }
    }

    function commitDrop() {
      g.board = lockBoard(g.board, g.piece);
      const { board: nb, cleared } = clearLines(g.board);
      g.board = nb;
      if (cleared) {
        const pts = [0, 100, 300, 500, 800][Math.min(cleared, 4)] * g.level;
        g.score += pts;
        g.lines += cleared;
        g.level = Math.floor(g.lines / 10) + 1;
        setUiScore(g.score);
        setUiLevel(g.level);
      }
      spawnNext();
    }

    function softDrop() {
      if (g.over) return;
      if (!valid(g.board, g.piece.cells, g.piece.x, g.piece.y + 1)) commitDrop();
      else g.piece.y++;
    }

    function moveLeft()  { if (!g.over && valid(g.board, g.piece.cells, g.piece.x - 1, g.piece.y)) g.piece.x--; }
    function moveRight() { if (!g.over && valid(g.board, g.piece.cells, g.piece.x + 1, g.piece.y)) g.piece.x++; }

    function rotate() {
      if (g.over) return;
      const rot = rotateCW(g.piece.cells);
      for (const kick of [0, -1, 1, -2, 2]) {
        if (valid(g.board, rot, g.piece.x + kick, g.piece.y)) {
          g.piece.cells = rot; g.piece.x += kick; break;
        }
      }
    }

    function hardDrop() {
      if (g.over) return;
      while (valid(g.board, g.piece.cells, g.piece.x, g.piece.y + 1)) g.piece.y++;
      commitDrop();
    }

    (canvas as unknown as Record<string, unknown>).__ctrl = { moveLeft, moveRight, rotate, hardDrop, softDrop };

    function onKey(e: KeyboardEvent) {
      if (g.over) return;
      const map: Record<string, () => void> = {
        ArrowLeft: moveLeft, ArrowRight: moveRight,
        ArrowDown: softDrop, ArrowUp: rotate,
        z: rotate, Z: rotate, " ": hardDrop,
      };
      if (map[e.key]) { e.preventDefault(); map[e.key](); g.lastDrop = Date.now(); }
    }
    document.addEventListener("keydown", onKey);

    let rafId: number;
    function loop() {
      if (!g.over) {
        const dropMs = Math.max(80, 800 - (g.level - 1) * 70);
        if (Date.now() - g.lastDrop >= dropMs) { softDrop(); g.lastDrop = Date.now(); }
      }
      draw();
      rafId = requestAnimationFrame(loop);
    }
    rafId = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(rafId); document.removeEventListener("keydown", onKey); };
  }, []);

  function ctrl() { return (canvasRef.current as unknown as Record<string, Record<string, () => void>>)?.__ctrl; }

  return (
    <div className="flex flex-col items-center gap-3 pb-4">
      <div className="flex gap-8 text-center">
        <div><p className="text-white/35 text-[10px] uppercase tracking-wider">Score</p><p className="text-white font-black text-2xl leading-none">{uiScore.toLocaleString()}</p></div>
        <div><p className="text-white/35 text-[10px] uppercase tracking-wider">Level</p><p className="text-white font-black text-2xl leading-none">{uiLevel}</p></div>
      </div>

      <canvas
        ref={canvasRef}
        width={W * CELL}
        height={H * CELL}
        className="rounded-xl border border-white/10 shadow-2xl"
        style={{ maxWidth: "100%", touchAction: "none" }}
      />

      <div className="grid grid-cols-4 gap-2 w-full max-w-[280px]">
        {([
          ["←",  () => ctrl()?.moveLeft()],
          ["↻",  () => ctrl()?.rotate()],
          ["→",  () => ctrl()?.moveRight()],
          ["↓↓", () => ctrl()?.hardDrop()],
        ] as [string, () => void][]).map(([label, fn]) => (
          <button
            key={label}
            onPointerDown={e => { e.preventDefault(); fn(); }}
            className="py-4 rounded-xl bg-white/8 border border-white/12 text-white font-black text-xl active:bg-primary/30 active:scale-90 transition-all select-none touch-none"
          >{label}</button>
        ))}
      </div>

      {uiOver && (
        <button onClick={restart}
          className="flex items-center gap-2 px-7 py-3 rounded-xl font-black text-black text-sm"
          style={{ background: "linear-gradient(135deg,#D4AF37,#FFD700)" }}>
          <RotateCcw className="w-4 h-4" /> Restart
        </button>
      )}
      <p className="text-white/20 text-[10px] text-center">Desktop: ← → move · ↑/Z rotate · Space drop</p>
    </div>
  );
}
