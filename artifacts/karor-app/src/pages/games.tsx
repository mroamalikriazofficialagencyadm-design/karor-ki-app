/**
 * games.tsx — Instant-play HTML5 Game Hub
 * 10 games: Ludo, Candy Match-3, 2048, Snake, Tic Tac Toe,
 * Memory Match, Number Hunt, Word Scramble, Math Sprint, Simon Says.
 * No iframes · no external deps · instant load.
 */

import { lazy, Suspense, useState, useEffect } from "react";
import { ArrowLeft, Gamepad2, Loader2, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

const LudoGame   = lazy(() => import("./games/ludo").then(m   => ({ default: m.Ludo      })));
const CandyGame  = lazy(() => import("./games/match3").then(m => ({ default: m.Match3    })));
const G2048Game  = lazy(() => import("./games/g2048").then(m  => ({ default: m.Game2048  })));
const SnakeGame  = lazy(() => import("./games/snake").then(m  => ({ default: m.Snake     })));

type GameId = "ludo" | "candy" | "g2048" | "snake" | "tictactoe" | "memory" | "numguess" | "scramble" | "math" | "simon";

interface GameDef {
  id: GameId; title: string; desc: string; icon: string;
  genre: string; gradient: string; border: string; featured?: boolean;
}

const GAME_LIST: GameDef[] = [
  // ── Featured ──────────────────────────────────────────────────────────────
  { id: "ludo",      title: "Ludo",           desc: "Classic board game — tokens move step-by-step, race all 4 home before the computer!",   icon: "🎲", genre: "Board",    gradient: "from-amber-500/20 to-orange-600/20",  border: "border-amber-500/25",  featured: true },
  { id: "candy",     title: "Candy Match",    desc: "Candy Crush-style match-3 — swap gems to make rows of 3+ and cascade for big points!",  icon: "💎", genre: "Puzzle",   gradient: "from-pink-500/20 to-fuchsia-600/20",  border: "border-pink-500/25",   featured: true },
  { id: "g2048",     title: "2048",           desc: "Slide tiles to merge numbers — reach the legendary 2048 tile to win!",                  icon: "🔢", genre: "Brain",    gradient: "from-yellow-500/20 to-orange-500/20", border: "border-yellow-500/25", featured: true },
  { id: "snake",     title: "Snake",          desc: "Classic snake arcade — eat apples to grow, don't hit the walls or yourself!",            icon: "🐍", genre: "Arcade",   gradient: "from-green-500/20 to-emerald-600/20", border: "border-green-500/25",  featured: true },
  // ── Casual ────────────────────────────────────────────────────────────────
  { id: "tictactoe", title: "Tic Tac Toe",   desc: "Beat the computer — 3 in a row wins",            icon: "⭕", genre: "Strategy", gradient: "from-blue-500/15 to-indigo-600/15",  border: "border-blue-500/20"   },
  { id: "memory",    title: "Memory Match",   desc: "Find all 8 matching pairs",                      icon: "🃏", genre: "Memory",   gradient: "from-purple-500/15 to-pink-600/15",  border: "border-purple-500/20" },
  { id: "numguess",  title: "Number Hunt",    desc: "Guess 1–100 in 7 tries",                        icon: "🎯", genre: "Puzzle",   gradient: "from-green-500/15 to-emerald-600/15", border: "border-green-500/20"  },
  { id: "scramble",  title: "Word Scramble",  desc: "Unscramble Bollywood & drama words",             icon: "🔤", genre: "Word",     gradient: "from-orange-500/15 to-amber-600/15",  border: "border-orange-500/20" },
  { id: "math",      title: "Math Sprint",    desc: "10 questions — race against the clock",          icon: "🧮", genre: "Brain",    gradient: "from-red-500/15 to-rose-600/15",      border: "border-red-500/20"    },
  { id: "simon",     title: "Simon Says",     desc: "Repeat the color pattern — beat your best",      icon: "🌈", genre: "Reaction", gradient: "from-cyan-500/15 to-sky-600/15",      border: "border-cyan-500/20"   },
];

// ── Tic Tac Toe ───────────────────────────────────────────────────────────────
type Cell = null | "X" | "O";

function winner(b: Cell[]): Cell {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const [a,c,d] of lines) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return null;
}

function aiPick(board: Cell[]): number {
  function mm(b: Cell[], isMax: boolean): number {
    const w = winner(b);
    if (w === "O") return 10; if (w === "X") return -10;
    if (b.every(Boolean)) return 0;
    let best = isMax ? -Infinity : Infinity;
    b.forEach((c, i) => {
      if (!c) {
        const nb = [...b] as Cell[]; nb[i] = isMax ? "O" : "X";
        const v = mm(nb, !isMax);
        best = isMax ? Math.max(best, v) : Math.min(best, v);
      }
    });
    return best;
  }
  let best = -Infinity, move = board.findIndex(c => !c);
  board.forEach((c, i) => {
    if (!c) {
      const nb = [...board] as Cell[]; nb[i] = "O";
      const v = mm(nb, false);
      if (v > best) { best = v; move = i; }
    }
  });
  return move;
}

function TicTacToe() {
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(null));
  const [xTurn, setXTurn] = useState(true);
  const w = winner(board);
  const draw = !w && board.every(Boolean);

  useEffect(() => {
    if (!xTurn && !w && !draw) {
      const t = setTimeout(() => {
        const move = aiPick(board);
        if (move >= 0) {
          const nb = [...board] as Cell[]; nb[move] = "O";
          setBoard(nb); setXTurn(true);
        }
      }, 380);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [board, xTurn, w, draw]);

  function click(i: number) {
    if (board[i] || !xTurn || w || draw) return;
    const nb = [...board] as Cell[]; nb[i] = "X";
    setBoard(nb); setXTurn(false);
  }

  const status = w ? (w === "X" ? "You win! 🎉" : "Computer wins!")
    : draw ? "Draw — nice try!"
    : xTurn ? "Your turn (X)" : "Computer thinking…";

  return (
    <div className="flex flex-col items-center gap-6">
      <p className="text-white/70 text-sm font-medium">{status}</p>
      <div className="grid grid-cols-3 gap-2">
        {board.map((cell, i) => (
          <button key={i} onClick={() => click(i)} className={cn(
            "w-20 h-20 rounded-xl border text-3xl font-bold transition-all",
            cell ? "bg-white/8 border-white/15 cursor-default" : "bg-white/4 border-white/10 hover:bg-white/10 active:scale-95",
            cell === "X" && "text-primary", cell === "O" && "text-red-400",
          )}>{cell}</button>
        ))}
      </div>
      {(w || draw) && (
        <button onClick={() => { setBoard(Array(9).fill(null)); setXTurn(true); }}
          className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm">
          <RotateCcw className="w-4 h-4" /> Play Again
        </button>
      )}
    </div>
  );
}

// ── Memory Match ──────────────────────────────────────────────────────────────
const EMOJIS = ["🎬","🎭","🎪","🎯","🎰","🎲","🎸","🎺"];

type MCard = { id: number; emoji: string; flipped: boolean; matched: boolean };

function makeCards(): MCard[] {
  const deck = [...EMOJIS, ...EMOJIS].map((e, i) => ({ id: i, emoji: e, flipped: false, matched: false }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function MemoryMatch() {
  const [cards, setCards] = useState<MCard[]>(makeCards);
  const [selected, setSelected] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const won = cards.every(c => c.matched);

  useEffect(() => {
    if (selected.length !== 2) return;
    const [a, b] = selected;
    const match = cards[a].emoji === cards[b].emoji;
    if (match) {
      setCards(c => c.map((card, i) => i === a || i === b ? { ...card, matched: true } : card));
      setSelected([]);
    } else {
      const t = setTimeout(() => {
        setCards(c => c.map((card, i) => i === a || i === b ? { ...card, flipped: false } : card));
        setSelected([]);
      }, 800);
      return () => clearTimeout(t);
    }
    setMoves(m => m + 1);
    return undefined;
  }, [selected]);

  function flip(i: number) {
    if (selected.length === 2 || cards[i].flipped || cards[i].matched) return;
    setCards(c => c.map((card, ci) => ci === i ? { ...card, flipped: true } : card));
    setSelected(s => [...s, i]);
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex gap-4 text-sm text-white/50">
        <span>Moves: <b className="text-white/80">{moves}</b></span>
        <span>Matched: <b className="text-white/80">{cards.filter(c => c.matched).length / 2}/8</b></span>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {cards.map((card, i) => (
          <button key={card.id} onClick={() => flip(i)} className={cn(
            "w-16 h-16 rounded-xl border text-2xl transition-all duration-200",
            card.matched ? "bg-green-500/15 border-green-500/30 cursor-default"
              : card.flipped ? "bg-white/10 border-white/20 cursor-default"
              : "bg-white/4 border-white/10 hover:bg-white/8 active:scale-95"
          )}>
            {(card.flipped || card.matched) ? card.emoji : "❓"}
          </button>
        ))}
      </div>
      {won && (
        <div className="text-center space-y-3">
          <p className="text-primary font-semibold">🎉 Done in {moves} moves!</p>
          <button onClick={() => { setCards(makeCards()); setMoves(0); setSelected([]); }}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm mx-auto">
            <RotateCcw className="w-4 h-4" /> Play Again
          </button>
        </div>
      )}
    </div>
  );
}

// ── Number Hunt ───────────────────────────────────────────────────────────────
const MAX_GUESSES = 7;

function NumberGuess() {
  const [target] = useState(() => Math.floor(Math.random() * 100) + 1);
  const [input, setInput] = useState("");
  const [guesses, setGuesses] = useState<{ n: number; hint: string }[]>([]);
  const won = guesses.at(-1)?.n === target;
  const over = won || guesses.length >= MAX_GUESSES;

  function guess() {
    const n = parseInt(input);
    if (isNaN(n) || n < 1 || n > 100 || over) return;
    const hint = n === target ? "✅ Correct!" : n < target ? "⬆️ Too low" : "⬇️ Too high";
    setGuesses(g => [...g, { n, hint }]);
    setInput("");
  }

  return (
    <div className="flex flex-col gap-4 w-full max-w-xs mx-auto">
      <div className="text-center space-y-1">
        <p className="text-white/60 text-sm">Guess a number between <b className="text-white">1 – 100</b></p>
        <p className="text-white/40 text-xs">{MAX_GUESSES - guesses.length} guesses left</p>
      </div>
      {!over && (
        <div className="flex gap-2">
          <input value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === "Enter" && guess()} type="number" min={1} max={100}
            placeholder="Enter number…"
            className="flex-1 bg-white/6 border border-white/12 rounded-xl px-4 py-2.5 text-white placeholder-white/30 text-sm outline-none focus:border-primary/50" />
          <button onClick={guess} className="px-4 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm">Go</button>
        </div>
      )}
      <div className="space-y-1.5">
        {guesses.map((g, i) => (
          <div key={i} className="flex justify-between bg-white/4 border border-white/8 rounded-lg px-4 py-2 text-sm">
            <span className="text-white/80 font-bold">{g.n}</span>
            <span>{g.hint}</span>
          </div>
        ))}
      </div>
      {over && (
        <div className="text-center space-y-3">
          <p className="font-semibold text-lg">{won ? "🎉 Got it!" : `😔 It was ${target}`}</p>
          <button onClick={() => window.location.reload()}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm mx-auto">
            <RotateCcw className="w-4 h-4" /> Try Again
          </button>
        </div>
      )}
    </div>
  );
}

// ── Word Scramble ─────────────────────────────────────────────────────────────
const WORD_LIST = [
  { word: "BOLLYWOOD", hint: "Indian film industry" },
  { word: "LAHORE",    hint: "Cultural capital of Pakistan" },
  { word: "DRAMA",     hint: "Pakistani serial genre" },
  { word: "CINEMA",    hint: "Movie theatre" },
  { word: "VILLAIN",   hint: "The bad guy" },
  { word: "ROMANCE",   hint: "Love story genre" },
  { word: "THRILLER",  hint: "Edge-of-your-seat movie" },
  { word: "PUNJABI",   hint: "Language of the five rivers" },
  { word: "KARACHI",   hint: "Pakistan's largest city" },
  { word: "ACTION",    hint: "Fight scenes & explosions" },
  { word: "COMEDY",    hint: "Makes you laugh" },
  { word: "HEROINE",   hint: "Female lead in a film" },
];

function scr(w: string): string {
  const a = w.split(""); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } const r = a.join(""); return r === w ? scr(w) : r;
}

function WordScramble() {
  const [idx, setIdx] = useState(0);
  const [scrambled, setScrambled] = useState(() => scr(WORD_LIST[0].word));
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<"" | "correct" | "wrong">("");
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);

  function next(correct: boolean) {
    const ni = (idx + 1) % WORD_LIST.length;
    setIdx(ni); setScrambled(scr(WORD_LIST[ni].word));
    setInput(""); setFeedback("");
    if (correct) { setScore(s => s + 1); setStreak(s => s + 1); } else setStreak(0);
  }

  function check() {
    if (!input.trim()) return;
    const ok = input.trim().toUpperCase() === WORD_LIST[idx].word;
    setFeedback(ok ? "correct" : "wrong");
    setTimeout(() => next(ok), 1000);
  }

  return (
    <div className="flex flex-col items-center gap-5 w-full max-w-xs mx-auto">
      <div className="flex gap-3 text-sm text-white/50">
        <span>Score: <b className="text-white/80">{score}</b></span>
        {streak > 1 && <span className="text-primary font-bold">🔥 {streak}× streak!</span>}
      </div>
      <div className="bg-white/4 border border-white/10 rounded-2xl px-8 py-6 text-center space-y-2 w-full">
        <p className="text-white/40 text-xs">{WORD_LIST[idx].hint}</p>
        <p className="text-3xl font-bold tracking-[0.3em] text-white">{scrambled}</p>
      </div>
      <div className="flex gap-2 w-full">
        <input value={input} onChange={e => setInput(e.target.value.toUpperCase())}
          onKeyDown={e => e.key === "Enter" && check()} placeholder="Your answer…"
          className="flex-1 bg-white/6 border border-white/12 rounded-xl px-4 py-2.5 text-white placeholder-white/30 text-sm outline-none focus:border-primary/50 uppercase tracking-wider" />
        <button onClick={check} className="px-4 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm">Check</button>
      </div>
      {feedback && (
        <p className={cn("font-semibold text-sm", feedback === "correct" ? "text-green-400" : "text-red-400")}>
          {feedback === "correct" ? `✅ Correct! +1 point` : `❌ Answer: ${WORD_LIST[idx].word}`}
        </p>
      )}
      {!feedback && (
        <button onClick={() => next(false)} className="text-white/25 text-xs hover:text-white/50 transition-colors">Skip →</button>
      )}
    </div>
  );
}

// ── Math Sprint ───────────────────────────────────────────────────────────────
interface MathQ { q: string; a: number }

function makeQ(): MathQ {
  const t = Math.floor(Math.random() * 3);
  if (t === 0) { const a = ri(1,50), b = ri(1,50); return { q: `${a} + ${b}`, a: a + b }; }
  if (t === 1) { const a = ri(20,70), b = ri(1,20); return { q: `${a} − ${b}`, a: a - b }; }
  const a = ri(2,9), b = ri(2,9); return { q: `${a} × ${b}`, a: a * b };
}
function ri(min: number, max: number) { return Math.floor(Math.random() * (max - min + 1)) + min; }
const TOTAL = 10;

function MathSprint() {
  const [phase, setPhase] = useState<"ready" | "playing" | "done">("ready");
  const [qs, setQs] = useState<MathQ[]>([]);
  const [cur, setCur] = useState(0);
  const [input, setInput] = useState("");
  const [correct, setCorrect] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (phase !== "playing") return;
    const t = setInterval(() => setElapsed(e => e + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  function start() {
    setQs(Array.from({ length: TOTAL }, makeQ));
    setCur(0); setCorrect(0); setElapsed(0); setInput(""); setPhase("playing");
  }

  function submit() {
    if (parseInt(input) === qs[cur].a) setCorrect(c => c + 1);
    setInput("");
    if (cur + 1 >= TOTAL) setPhase("done"); else setCur(c => c + 1);
  }

  const score = Math.max(0, Math.round((correct / TOTAL) * 100 - elapsed * 0.5));

  if (phase === "ready") return (
    <div className="flex flex-col items-center gap-5 text-center">
      <p className="text-white/60 text-sm">Answer {TOTAL} math questions as fast as you can.<br/>Score = accuracy − time penalty.</p>
      <button onClick={start} className="flex items-center gap-2 px-6 py-3 bg-primary text-black rounded-xl font-bold">Start Sprint</button>
    </div>
  );

  if (phase === "done") return (
    <div className="flex flex-col items-center gap-5 text-center">
      <div className="text-5xl">🏆</div>
      <div><p className="text-2xl font-bold">{correct}/{TOTAL} correct</p><p className="text-white/50 text-sm">Time: {elapsed}s</p></div>
      <p className="text-primary font-semibold text-lg">Score: {score}</p>
      <button onClick={start} className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm">
        <RotateCcw className="w-4 h-4" /> Try Again
      </button>
    </div>
  );

  const q = qs[cur];
  return (
    <div className="flex flex-col items-center gap-5 w-full max-w-xs mx-auto">
      <div className="flex justify-between text-sm text-white/50 w-full">
        <span>Q {cur + 1}/{TOTAL}</span><span>⏱ {elapsed}s</span><span>✅ {correct}</span>
      </div>
      <div className="w-full bg-white/6 rounded-full h-1.5">
        <div className="bg-primary h-1.5 rounded-full transition-all" style={{ width: `${(cur / TOTAL) * 100}%` }} />
      </div>
      <div className="bg-white/5 border border-white/10 rounded-2xl px-10 py-8 text-center w-full">
        <p className="text-4xl font-bold">{q?.q}</p>
        <p className="text-white/30 text-xs mt-2">= ?</p>
      </div>
      <div className="flex gap-2 w-full">
        <input value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && submit()} type="number" placeholder="Answer…" autoFocus
          className="flex-1 bg-white/6 border border-white/12 rounded-xl px-4 py-3 text-white text-lg font-bold outline-none focus:border-primary/50 text-center" />
        <button onClick={submit} className="px-5 py-3 bg-primary text-black rounded-xl font-bold">OK</button>
      </div>
    </div>
  );
}

// ── Simon Says ────────────────────────────────────────────────────────────────
const PADS = [
  { id: "red",    dim: "bg-red-600",    lit: "bg-red-300 shadow-red-400/60"    },
  { id: "blue",   dim: "bg-blue-600",   lit: "bg-blue-300 shadow-blue-400/60"  },
  { id: "green",  dim: "bg-green-600",  lit: "bg-green-300 shadow-green-400/60"},
  { id: "yellow", dim: "bg-yellow-500", lit: "bg-yellow-200 shadow-yellow-300/60" },
];

function SimonSays() {
  const [seq, setSeq] = useState<number[]>([]);
  const [userSeq, setUserSeq] = useState<number[]>([]);
  const [lit, setLit] = useState<number | null>(null);
  const [phase, setPhase] = useState<"idle" | "showing" | "input" | "over">("idle");
  const [round, setRound] = useState(0);

  function start() {
    const first = Math.floor(Math.random() * 4);
    setSeq([first]); setUserSeq([]); setRound(1); setPhase("showing");
  }

  useEffect(() => {
    if (phase !== "showing") return;
    let i = 0;
    const iv = setInterval(() => {
      if (i < seq.length) {
        setLit(seq[i]); setTimeout(() => setLit(null), 500); i++;
      } else {
        clearInterval(iv); setTimeout(() => setPhase("input"), 200);
      }
    }, 850);
    return () => clearInterval(iv);
  }, [phase, seq]);

  function tap(idx: number) {
    if (phase !== "input") return;
    setLit(idx); setTimeout(() => setLit(null), 200);
    const next = [...userSeq, idx];
    const pos = next.length - 1;
    if (next[pos] !== seq[pos]) { setPhase("over"); return; }
    if (next.length === seq.length) {
      const ns = [...seq, Math.floor(Math.random() * 4)];
      setSeq(ns); setUserSeq([]); setRound(r => r + 1);
      setTimeout(() => setPhase("showing"), 700);
    } else { setUserSeq(next); }
  }

  if (phase === "idle") return (
    <div className="flex flex-col items-center gap-5 text-center">
      <p className="text-white/60 text-sm">Watch the color pattern light up,<br/>then tap each color in the same order.</p>
      <button onClick={start} className="flex items-center gap-2 px-6 py-3 bg-primary text-black rounded-xl font-bold">Start Game</button>
    </div>
  );

  const statusText = phase === "showing" ? "👀 Watch the pattern…"
    : phase === "input"  ? "👆 Tap the pattern!"
    : "💀 Wrong! Game Over";

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex gap-3 text-sm text-white/50">
        <span>Round: <b className="text-white">{round}</b></span>
        <span>·</span>
        <span className={phase === "over" ? "text-red-400" : ""}>{statusText}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {PADS.map((pad, i) => (
          <button key={pad.id} onClick={() => tap(i)} disabled={phase !== "input"}
            className={cn(
              "w-32 h-32 rounded-2xl border-2 border-black/20 transition-all duration-100",
              lit === i ? `${pad.lit} scale-105 shadow-lg` : pad.dim,
              phase === "input" ? "cursor-pointer active:scale-95" : "cursor-default",
            )} />
        ))}
      </div>
      {phase === "over" && (
        <div className="text-center space-y-3">
          <p className="text-white/70 text-sm">You reached <b className="text-white">round {round}</b></p>
          <button onClick={start}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm mx-auto">
            <RotateCcw className="w-4 h-4" /> Try Again
          </button>
        </div>
      )}
    </div>
  );
}

// ── Game Router ───────────────────────────────────────────────────────────────
const GameSpinner = () => (
  <div className="flex justify-center py-20">
    <Loader2 className="w-8 h-8 text-primary animate-spin" />
  </div>
);

function GameRenderer({ id }: { id: GameId }) {
  switch (id) {
    case "ludo":      return <Suspense fallback={<GameSpinner />}><LudoGame /></Suspense>;
    case "candy":     return <Suspense fallback={<GameSpinner />}><CandyGame /></Suspense>;
    case "g2048":     return <Suspense fallback={<GameSpinner />}><G2048Game /></Suspense>;
    case "snake":     return <Suspense fallback={<GameSpinner />}><SnakeGame /></Suspense>;
    case "tictactoe": return <TicTacToe />;
    case "memory":    return <MemoryMatch />;
    case "numguess":  return <NumberGuess />;
    case "scramble":  return <WordScramble />;
    case "math":      return <MathSprint />;
    case "simon":     return <SimonSays />;
  }
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function Games() {
  const [active, setActive] = useState<GameId | null>(null);
  const gameDef = GAME_LIST.find(g => g.id === active);

  // Board games need overflow-x to fit on narrow screens
  const isBoardGame = active === "ludo" || active === "candy";

  if (active) return (
    <div className="min-h-screen bg-background text-white flex flex-col">
      <div className="sticky top-0 z-20 bg-background/95 backdrop-blur border-b border-white/8 px-4 py-3 flex items-center gap-3">
        <button onClick={() => setActive(null)}
          className="flex items-center gap-1.5 text-white/60 hover:text-white transition-colors text-sm">
          <ArrowLeft className="w-4 h-4" /> Games
        </button>
        <span className="text-white/20">·</span>
        <span className="text-white/80 font-semibold text-sm">
          {gameDef?.icon} {gameDef?.title}
        </span>
        {gameDef?.featured && (
          <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-primary/80 bg-primary/10 rounded-full px-2 py-0.5">
            Featured
          </span>
        )}
      </div>
      <div className={cn(
        "flex-1 flex items-start justify-center px-2 py-8",
        isBoardGame ? "overflow-x-auto" : "px-4"
      )}>
        <div className={cn(isBoardGame ? "w-full" : "w-full max-w-sm")}>
          <GameRenderer id={active} />
        </div>
      </div>
    </div>
  );

  const featured = GAME_LIST.filter(g => g.featured);
  const casual   = GAME_LIST.filter(g => !g.featured);

  return (
    <div className="min-h-screen bg-background text-white pb-28">
      {/* Header */}
      <div className="px-4 pt-6 pb-4">
        <div className="flex items-center gap-3 mb-1">
          <Gamepad2 className="w-6 h-6 text-primary" />
          <h1 className="text-xl font-bold tracking-tight">Game Hub</h1>
        </div>
        <p className="text-white/35 text-sm">10 instant games — play now, no download needed</p>
      </div>

      {/* Featured row (Ludo + Candy) */}
      <div className="px-4 mb-4">
        <p className="text-[11px] font-bold uppercase tracking-widest text-white/30 mb-2">⭐ Featured Games</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {featured.map(game => (
            <div key={game.id} className={cn(
              "bg-gradient-to-br border rounded-2xl p-5 flex gap-4 items-center",
              game.gradient, game.border,
            )}>
              <div className="text-5xl flex-shrink-0">{game.icon}</div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-white text-base">{game.title}</h3>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-primary/80 bg-primary/10 rounded-full px-1.5 py-0.5 flex-shrink-0">{game.genre}</span>
                </div>
                <p className="text-white/50 text-xs leading-snug line-clamp-2">{game.desc}</p>
                <button onClick={() => setActive(game.id)}
                  className="flex items-center gap-1.5 px-4 py-2 bg-primary text-black rounded-lg font-bold text-sm active:scale-95 transition-all">
                  <Play className="w-3.5 h-3.5 fill-current" /> Play Now
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Casual games grid */}
      <div className="px-4">
        <p className="text-[11px] font-bold uppercase tracking-widest text-white/30 mb-2">🎮 Casual Games</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {casual.map(game => (
            <div key={game.id} className={cn(
              "bg-gradient-to-br border rounded-2xl p-4 flex flex-col gap-3",
              game.gradient, game.border,
            )}>
              <div className="flex items-start justify-between">
                <span className="text-3xl">{game.icon}</span>
                <span className="text-[9px] font-semibold uppercase tracking-wider text-white/40 bg-white/6 rounded-full px-1.5 py-0.5">
                  {game.genre}
                </span>
              </div>
              <div className="flex-1 space-y-0.5">
                <h3 className="font-bold text-white text-sm">{game.title}</h3>
                <p className="text-white/45 text-xs leading-snug line-clamp-2">{game.desc}</p>
              </div>
              <button onClick={() => setActive(game.id)}
                className="flex items-center justify-center gap-1.5 w-full py-2 bg-white/8 hover:bg-white/15 active:scale-95 border border-white/12 rounded-lg font-semibold text-xs transition-all">
                <Play className="w-3 h-3 fill-current" /> Play Now
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
