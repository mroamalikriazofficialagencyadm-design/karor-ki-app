/**
 * Connect Four — vs AI
 * Player = 🔴  AI = 🟡
 */
import { useState, useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

const ROWS = 6, COLS = 7;
type Cell = 0 | 1 | 2;
type Board = Cell[][];
type Phase = "playing" | "won" | "lost" | "draw";

function makeBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(0));
}

function checkWin(board: Board, p: 1 | 2): [number, number][] | null {
  const dirs: [number, number][] = [[0,1],[1,0],[1,1],[1,-1]];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c] !== p) continue;
      for (const [dr, dc] of dirs) {
        const cells: [number,number][] = [[r,c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr*k, nc = c + dc*k;
          if (nr<0||nr>=ROWS||nc<0||nc>=COLS||board[nr][nc]!==p) break;
          cells.push([nr,nc]);
        }
        if (cells.length === 4) return cells;
      }
    }
  }
  return null;
}

function dropPiece(board: Board, col: number, p: 1 | 2): Board | null {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) {
      const nb = board.map(row => [...row] as Cell[]);
      nb[r][col] = p;
      return nb;
    }
  }
  return null;
}

function isFull(board: Board) { return board.every(row => row.every(c => c !== 0)); }

// Simple AI: win > block > center preference
function aiPick(board: Board): number {
  // 1. Win
  for (let c = 0; c < COLS; c++) {
    const nb = dropPiece(board, c, 2);
    if (nb && checkWin(nb, 2)) return c;
  }
  // 2. Block
  for (let c = 0; c < COLS; c++) {
    const nb = dropPiece(board, c, 1);
    if (nb && checkWin(nb, 1)) return c;
  }
  // 3. Prefer center columns
  const pref = [3,2,4,1,5,0,6];
  for (const c of pref) {
    if (dropPiece(board, c, 2)) return c;
  }
  return 0;
}

export function Connect4() {
  const [board, setBoard] = useState<Board>(makeBoard);
  const [phase, setPhase] = useState<Phase>("playing");
  const [turn, setTurn] = useState<1 | 2>(1);
  const [winCells, setWinCells] = useState<[number,number][]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const [dropAnim, setDropAnim] = useState<{col:number;row:number;p:Cell}|null>(null);

  function handleDrop(col: number) {
    if (phase !== "playing" || turn !== 1) return;
    const nb = dropPiece(board, col, 1);
    if (!nb) return;
    // Find the row the piece lands in
    const row = nb.findIndex((r,ri) => ri > 0 && nb[ri-1][col]===0 ? false : nb[ri][col]===1 && board[ri][col]===0);
    setDropAnim({col, row: row === -1 ? ROWS-1 : row, p:1});
    const win = checkWin(nb, 1);
    if (win) { setBoard(nb); setWinCells(win); setPhase("won"); setDropAnim(null); return; }
    if (isFull(nb)) { setBoard(nb); setPhase("draw"); setDropAnim(null); return; }
    setBoard(nb);
    setTurn(2);
    setTimeout(() => setDropAnim(null), 200);
  }

  // AI move
  useEffect(() => {
    if (phase !== "playing" || turn !== 2) return;
    const t = setTimeout(() => {
      const col = aiPick(board);
      const nb = dropPiece(board, col, 2);
      if (!nb) return;
      const win = checkWin(nb, 2);
      if (win) { setBoard(nb); setWinCells(win); setPhase("lost"); return; }
      if (isFull(nb)) { setBoard(nb); setPhase("draw"); return; }
      setBoard(nb);
      setTurn(1);
    }, 480);
    return () => clearTimeout(t);
  }, [board, turn, phase]);

  function reset() {
    setBoard(makeBoard()); setPhase("playing"); setTurn(1);
    setWinCells([]); setHover(null); setDropAnim(null);
  }

  const isWin = (r: number, c: number) => winCells.some(([wr,wc]) => wr===r && wc===c);

  const statusText =
    phase === "playing" ? (turn === 1 ? "🔴 Your turn" : "🟡 AI thinking…") :
    phase === "won"     ? "🎉 You win!" :
    phase === "lost"    ? "🤖 AI wins!" : "🤝 Draw!";

  return (
    <div className="flex flex-col items-center gap-3 select-none">
      <p className="text-sm font-semibold text-white/70">{statusText}</p>

      {/* Column tap targets */}
      <div className="flex gap-[6px]">
        {Array.from({length:COLS}, (_,c) => (
          <button
            key={c}
            onClick={() => handleDrop(c)}
            onMouseEnter={() => setHover(c)}
            onMouseLeave={() => setHover(null)}
            disabled={phase !== "playing" || turn !== 1}
            className={cn(
              "w-10 h-7 rounded-t-lg text-base flex items-center justify-center transition-colors",
              hover === c && phase === "playing" && turn === 1
                ? "bg-red-500/25 text-red-400" : "text-transparent"
            )}
          >▼</button>
        ))}
      </div>

      {/* Board */}
      <div
        className="bg-blue-800/70 border-2 border-blue-700/50 rounded-2xl p-[6px] shadow-xl"
        style={{ display:"grid", gridTemplateColumns:`repeat(${COLS},1fr)`, gap:6 }}
      >
        {board.map((row, r) => row.map((cell, c) => (
          <div
            key={`${r}-${c}`}
            onClick={() => handleDrop(c)}
            className="w-10 h-10 rounded-full bg-blue-950/90 border border-blue-900/60 flex items-center justify-center cursor-pointer overflow-hidden"
          >
            {cell !== 0 && (
              <div className={cn(
                "w-8 h-8 rounded-full transition-all duration-150",
                cell === 1
                  ? isWin(r,c)
                    ? "bg-red-400 shadow-[0_0_14px_rgba(255,60,60,0.9)] scale-110"
                    : "bg-gradient-to-br from-red-400 to-red-600 shadow"
                  : isWin(r,c)
                    ? "bg-yellow-300 shadow-[0_0_14px_rgba(255,220,0,0.9)] scale-110"
                    : "bg-gradient-to-br from-yellow-300 to-yellow-500 shadow"
              )} />
            )}
          </div>
        )))}
      </div>

      <div className="flex gap-4 text-xs text-white/40 mt-1">
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-red-500 inline-block"/>You</span>
        <span className="flex items-center gap-1"><span className="w-3 h-3 rounded-full bg-yellow-400 inline-block"/>AI</span>
      </div>

      {phase !== "playing" && (
        <button onClick={reset}
          className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm mt-1">
          <RotateCcw className="w-4 h-4" /> Play Again
        </button>
      )}
    </div>
  );
}
