/**
 * games.tsx — Instant-play HTML5 Game Hub
 * 20 games: Ludo, Candy Match-3, 2048, Snake, Flappy Bird, Connect Four,
 * Tic Tac Toe, Memory Match, Number Hunt, Word Scramble, Math Sprint,
 * Simon Says, Rock Paper Scissors, Hangman, Higher or Lower, Reaction Test,
 * Whack-a-Mole, Bollywood Quiz, Minesweeper, Speed Tap.
 * No iframes · no external deps · instant load.
 */

import { lazy, Suspense, useState, useEffect, useRef } from "react";
import { ArrowLeft, Gamepad2, Loader2, Play, RotateCcw, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

const LudoGame    = lazy(() => import("./games/ludo").then(m    => ({ default: m.Ludo      })));
const CandyGame   = lazy(() => import("./games/match3").then(m  => ({ default: m.Match3    })));
const G2048Game   = lazy(() => import("./games/g2048").then(m   => ({ default: m.Game2048  })));
const SnakeGame   = lazy(() => import("./games/snake").then(m   => ({ default: m.Snake     })));
const FlappyGame  = lazy(() => import("./games/flappy").then(m  => ({ default: m.Flappy    })));
const Connect4Game = lazy(() => import("./games/connect4").then(m => ({ default: m.Connect4 })));

type GameId =
  | "ludo" | "candy" | "g2048" | "snake" | "flappy" | "connect4"
  | "tictactoe" | "memory" | "numguess" | "scramble" | "math" | "simon"
  | "rps" | "hangman" | "higher" | "reaction" | "mole" | "trivia" | "mine" | "speedtap";

interface GameDef {
  id: GameId; title: string; desc: string; icon: string;
  genre: string; gradient: string; border: string; featured?: boolean; isNew?: boolean;
}

const GAME_LIST: GameDef[] = [
  // ── Featured ──────────────────────────────────────────────────────────────
  { id: "ludo",     title: "Ludo",          desc: "Classic board game — race all 4 tokens home before the AI!",           icon: "🎲", genre: "Board",    gradient: "from-amber-500/20 to-orange-600/20",   border: "border-amber-500/25",  featured: true },
  { id: "candy",    title: "Candy Match",   desc: "Candy Crush-style match-3 — swap gems, cascade for big points!",       icon: "💎", genre: "Puzzle",   gradient: "from-pink-500/20 to-fuchsia-600/20",   border: "border-pink-500/25",   featured: true },
  { id: "flappy",   title: "Flappy Bird",  desc: "Tap to fly through pipes — how long can you survive?",                  icon: "🐦", genre: "Arcade",   gradient: "from-sky-500/20 to-blue-600/20",       border: "border-sky-500/25",    featured: true, isNew: true },
  { id: "connect4", title: "Connect Four", desc: "Drop tokens to get 4 in a row — beat the AI!",                          icon: "🔴", genre: "Strategy", gradient: "from-red-500/20 to-orange-600/20",     border: "border-red-500/25",    featured: true, isNew: true },
  { id: "g2048",    title: "2048",          desc: "Slide tiles to merge numbers — reach the legendary 2048 tile!",         icon: "🔢", genre: "Brain",    gradient: "from-yellow-500/20 to-orange-500/20",  border: "border-yellow-500/25", featured: true },
  { id: "snake",    title: "Snake",         desc: "Classic snake arcade — eat apples to grow, don't hit yourself!",        icon: "🐍", genre: "Arcade",   gradient: "from-green-500/20 to-emerald-600/20",  border: "border-green-500/25",  featured: true },
  // ── Casual ────────────────────────────────────────────────────────────────
  { id: "tictactoe", title: "Tic Tac Toe",          desc: "Beat the computer — 3 in a row wins",                 icon: "⭕", genre: "Strategy",  gradient: "from-blue-500/15 to-indigo-600/15",    border: "border-blue-500/20"   },
  { id: "memory",    title: "Memory Match",          desc: "Find all 8 matching pairs as fast as you can",        icon: "🃏", genre: "Memory",    gradient: "from-purple-500/15 to-pink-600/15",    border: "border-purple-500/20" },
  { id: "numguess",  title: "Number Hunt",           desc: "Guess 1–100 in 7 tries",                              icon: "🎯", genre: "Puzzle",    gradient: "from-green-500/15 to-emerald-600/15",  border: "border-green-500/20"  },
  { id: "scramble",  title: "Word Scramble",         desc: "Unscramble Bollywood & drama words",                  icon: "🔤", genre: "Word",      gradient: "from-orange-500/15 to-amber-600/15",   border: "border-orange-500/20" },
  { id: "math",      title: "Math Sprint",           desc: "10 questions — race against the clock",               icon: "🧮", genre: "Brain",     gradient: "from-red-500/15 to-rose-600/15",       border: "border-red-500/20"    },
  { id: "simon",     title: "Simon Says",            desc: "Repeat the color pattern — beat your best",           icon: "🌈", genre: "Reaction",  gradient: "from-cyan-500/15 to-sky-600/15",       border: "border-cyan-500/20"   },
  { id: "rps",       title: "Rock Paper Scissors",   desc: "Classic 3-choice battle vs the computer",             icon: "✊", genre: "Casual",    gradient: "from-teal-500/15 to-green-600/15",     border: "border-teal-500/20",   isNew: true },
  { id: "hangman",   title: "Hangman",               desc: "Guess the word letter by letter — 6 tries allowed",   icon: "📝", genre: "Word",      gradient: "from-amber-500/15 to-yellow-600/15",   border: "border-amber-500/20",  isNew: true },
  { id: "higher",    title: "Higher or Lower",       desc: "Guess if the next card is higher or lower — streak!",  icon: "🃏", genre: "Card",      gradient: "from-indigo-500/15 to-blue-600/15",    border: "border-indigo-500/20", isNew: true },
  { id: "reaction",  title: "Reaction Test",         desc: "Tap the green screen as fast as possible — 5 rounds", icon: "⚡", genre: "Reaction",  gradient: "from-lime-500/15 to-green-600/15",     border: "border-lime-500/20",   isNew: true },
  { id: "mole",      title: "Whack-a-Mole",          desc: "Tap the moles before they hide — 30 seconds!",        icon: "🐹", genre: "Arcade",    gradient: "from-emerald-500/15 to-teal-600/15",   border: "border-emerald-500/20",isNew: true },
  { id: "trivia",    title: "Bollywood Quiz",        desc: "10 questions on Bollywood, Pakistan & cricket",        icon: "🎬", genre: "Knowledge", gradient: "from-fuchsia-500/15 to-purple-600/15",  border: "border-fuchsia-500/20",isNew: true },
  { id: "mine",      title: "Minesweeper",           desc: "Reveal the grid — avoid 5 hidden mines!",             icon: "💣", genre: "Strategy",  gradient: "from-slate-500/15 to-zinc-600/15",     border: "border-slate-500/20",  isNew: true },
  { id: "speedtap",  title: "Speed Tap",             desc: "Tap the circle before it vanishes — 20 seconds!",     icon: "👆", genre: "Arcade",    gradient: "from-violet-500/15 to-purple-600/15",  border: "border-violet-500/20", isNew: true },
];

// ── Tic Tac Toe ───────────────────────────────────────────────────────────────
type Cell = null | "X" | "O";

function tttWinner(b: Cell[]): Cell {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const [a,c,d] of lines) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return null;
}

function aiPick(board: Cell[]): number {
  function mm(b: Cell[], isMax: boolean): number {
    const w = tttWinner(b);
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
  const w = tttWinner(board);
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
const TOTAL_Q = 10;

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
    setQs(Array.from({ length: TOTAL_Q }, makeQ));
    setCur(0); setCorrect(0); setElapsed(0); setInput(""); setPhase("playing");
  }

  function submit() {
    if (parseInt(input) === qs[cur].a) setCorrect(c => c + 1);
    setInput("");
    if (cur + 1 >= TOTAL_Q) setPhase("done"); else setCur(c => c + 1);
  }

  const score = Math.max(0, Math.round((correct / TOTAL_Q) * 100 - elapsed * 0.5));

  if (phase === "ready") return (
    <div className="flex flex-col items-center gap-5 text-center">
      <p className="text-white/60 text-sm">Answer {TOTAL_Q} math questions as fast as you can.<br/>Score = accuracy − time penalty.</p>
      <button onClick={start} className="flex items-center gap-2 px-6 py-3 bg-primary text-black rounded-xl font-bold">Start Sprint</button>
    </div>
  );

  if (phase === "done") return (
    <div className="flex flex-col items-center gap-5 text-center">
      <div className="text-5xl">🏆</div>
      <div><p className="text-2xl font-bold">{correct}/{TOTAL_Q} correct</p><p className="text-white/50 text-sm">Time: {elapsed}s</p></div>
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
        <span>Q {cur + 1}/{TOTAL_Q}</span><span>⏱ {elapsed}s</span><span>✅ {correct}</span>
      </div>
      <div className="w-full bg-white/6 rounded-full h-1.5">
        <div className="bg-primary h-1.5 rounded-full transition-all" style={{ width: `${(cur / TOTAL_Q) * 100}%` }} />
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

// ── Rock Paper Scissors ───────────────────────────────────────────────────────
const RPS_CHOICES = ["✊", "✋", "✌️"] as const;
type RPSChoice = typeof RPS_CHOICES[number];

function RockPaperScissors() {
  const [score, setScore] = useState({ w: 0, l: 0, d: 0 });
  const [last, setLast] = useState<{ you: RPSChoice; cpu: RPSChoice; result: string } | null>(null);

  function play(i: number) {
    const youIdx = i;
    const cpuIdx = Math.floor(Math.random() * 3);
    const diff = ((youIdx - cpuIdx) + 3) % 3;
    const result = diff === 0 ? "Draw 🤝" : diff === 1 ? "You Win! 🎉" : "CPU Wins! 🤖";
    setLast({ you: RPS_CHOICES[youIdx], cpu: RPS_CHOICES[cpuIdx], result });
    setScore(s => ({
      w: s.w + (diff === 1 ? 1 : 0),
      l: s.l + (diff === 2 ? 1 : 0),
      d: s.d + (diff === 0 ? 1 : 0),
    }));
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex gap-5 text-sm">
        <span className="text-green-400 font-bold">W {score.w}</span>
        <span className="text-red-400 font-bold">L {score.l}</span>
        <span className="text-white/40">D {score.d}</span>
      </div>
      {last && (
        <div className="bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-center space-y-1 w-full max-w-xs">
          <p className="text-3xl">{last.you} vs {last.cpu}</p>
          <p className="font-bold text-white/80">{last.result}</p>
        </div>
      )}
      <p className="text-white/40 text-sm">Pick your move:</p>
      <div className="flex gap-3">
        {RPS_CHOICES.map((c, i) => (
          <button key={i} onClick={() => play(i)}
            className="w-20 h-20 text-4xl bg-white/6 border border-white/12 rounded-2xl hover:bg-white/12 hover:scale-105 active:scale-90 transition-all">
            {c}
          </button>
        ))}
      </div>
      <p className="text-white/25 text-xs">✊ Rock · ✋ Paper · ✌️ Scissors</p>
    </div>
  );
}

// ── Hangman ───────────────────────────────────────────────────────────────────
const HG_WORDS = [
  { word: "BOLLYWOOD", hint: "Indian film industry" },
  { word: "PAKISTAN",  hint: "South Asian country" },
  { word: "CRICKET",   hint: "Favourite sport of South Asia" },
  { word: "KARACHI",   hint: "Pakistan's largest city" },
  { word: "LAHORE",    hint: "Cultural heartland city" },
  { word: "PUNJABI",   hint: "Language of five rivers" },
  { word: "CINEMA",    hint: "Movie theatre" },
  { word: "VILLAIN",   hint: "The bad guy in the story" },
  { word: "THRILLER",  hint: "Edge-of-seat movie genre" },
  { word: "HEROINE",   hint: "Female film lead" },
];
const MAX_WRONG = 6;
const HG_STAGES = ["🪝","😶","😟","🫂","🦵","🦶","💀"];

function Hangman() {
  const [idx, setIdx] = useState(() => Math.floor(Math.random() * HG_WORDS.length));
  const [guessed, setGuessed] = useState<Set<string>>(new Set());

  const { word, hint } = HG_WORDS[idx];
  const wrong = [...guessed].filter(l => !word.includes(l)).length;
  const won  = word.split("").every(l => guessed.has(l));
  const over = wrong >= MAX_WRONG;

  function newGame() {
    setIdx(Math.floor(Math.random() * HG_WORDS.length));
    setGuessed(new Set());
  }
  function guess(l: string) {
    if (guessed.has(l) || won || over) return;
    setGuessed(g => new Set([...g, l]));
  }

  return (
    <div className="flex flex-col items-center gap-4 w-full max-w-xs mx-auto">
      <p className="text-white/40 text-xs italic">"{hint}"</p>
      <div className="text-5xl">{HG_STAGES[Math.min(wrong, 6)]}</div>
      <p className="text-white/30 text-sm">{wrong}/{MAX_WRONG} wrong guesses</p>
      <div className="flex gap-2 flex-wrap justify-center">
        {word.split("").map((l, i) => (
          <div key={i} className="w-8 h-10 border-b-2 border-white/30 flex items-end justify-center pb-1 text-lg font-bold text-white">
            {guessed.has(l) || over ? l : ""}
          </div>
        ))}
      </div>
      {!won && !over && (
        <div className="flex flex-wrap gap-1.5 justify-center">
          {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(l => (
            <button key={l} onClick={() => guess(l)} disabled={guessed.has(l)}
              className={cn(
                "w-8 h-8 rounded-lg text-xs font-bold transition-all",
                guessed.has(l)
                  ? word.includes(l)
                    ? "bg-green-500/20 text-green-400 border border-green-500/30"
                    : "bg-red-500/15 text-red-400/40 border border-red-500/20"
                  : "bg-white/8 border border-white/15 hover:bg-white/15 active:scale-90"
              )}>{l}</button>
          ))}
        </div>
      )}
      {(won || over) && (
        <div className="text-center space-y-3">
          <p className="font-bold text-lg">{won ? "🎉 Correct!" : `💀 It was: ${word}`}</p>
          <button onClick={newGame}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm mx-auto">
            <RotateCcw className="w-4 h-4" /> New Word
          </button>
        </div>
      )}
    </div>
  );
}

// ── Higher or Lower ───────────────────────────────────────────────────────────
const CARD_NAMES = ["","A","2","3","4","5","6","7","8","9","10","J","Q","K"];
const CARD_SUITS = ["♠","♥","♦","♣"];

function randCard() { return Math.ceil(Math.random() * 13); }
function suitOf(n: number) { return CARD_SUITS[Math.floor(n / 3.5) % 4]; }
function isRed(n: number) { const s = Math.floor(n/3.5)%4; return s===1||s===2; }

function HigherOrLower() {
  const [current, setCurrent] = useState(randCard);
  const [next, setNext] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const [result, setResult] = useState<"correct" | "wrong" | null>(null);

  function guess(higher: boolean) {
    if (result !== null) return;
    const n = randCard();
    setNext(n);
    const correct = higher ? n >= current : n <= current;
    setResult(correct ? "correct" : "wrong");
    if (correct) {
      const ns = streak + 1;
      setStreak(ns); setBest(b => Math.max(b, ns));
      setTimeout(() => { setCurrent(n); setNext(null); setResult(null); }, 900);
    } else {
      setTimeout(() => { setCurrent(randCard()); setNext(null); setResult(null); setStreak(0); }, 1200);
    }
  }

  function Card({ val, bg }: { val: number; bg?: string }) {
    const red = isRed(val);
    return (
      <div className={cn("w-24 h-32 rounded-2xl flex flex-col items-center justify-center gap-1 shadow-xl border",
        bg ?? "bg-white border-gray-200")}>
        <span className={cn("text-3xl font-black", red ? "text-red-500" : "text-gray-800")}>{CARD_NAMES[val]}</span>
        <span className={cn("text-xl", red ? "text-red-500" : "text-gray-800")}>{suitOf(val)}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex gap-4 text-sm">
        <span className="text-white/50">Streak: <b className="text-white">{streak}</b></span>
        <span className="text-white/50">Best: <b className="text-primary">{best}</b></span>
      </div>
      <div className="flex gap-4 items-center">
        <Card val={current} />
        {next !== null && (
          <Card val={next}
            bg={result === "correct" ? "bg-green-100 border-green-300" : "bg-red-100 border-red-300"} />
        )}
      </div>
      {result === null ? (
        <div className="flex gap-3">
          <button onClick={() => guess(true)}
            className="flex-1 py-3 px-5 bg-green-500/20 border border-green-500/30 hover:bg-green-500/30 rounded-xl font-bold text-green-300 text-lg active:scale-95 transition-all">
            ↑ Higher
          </button>
          <button onClick={() => guess(false)}
            className="flex-1 py-3 px-5 bg-red-500/20 border border-red-500/30 hover:bg-red-500/30 rounded-xl font-bold text-red-300 text-lg active:scale-95 transition-all">
            ↓ Lower
          </button>
        </div>
      ) : (
        <p className={cn("font-bold text-xl", result === "correct" ? "text-green-400" : "text-red-400")}>
          {result === "correct" ? "✅ Correct!" : "❌ Wrong!"}
        </p>
      )}
    </div>
  );
}

// ── Reaction Test ─────────────────────────────────────────────────────────────
type RxPhase = "ready" | "waiting" | "go" | "done";

function ReactionTest() {
  const [phase, setPhase] = useState<RxPhase>("ready");
  const [startTime, setStartTime] = useState(0);
  const [times, setTimes] = useState<number[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function begin() {
    setPhase("waiting");
    timerRef.current = setTimeout(() => {
      setStartTime(Date.now());
      setPhase("go");
    }, 1200 + Math.random() * 2800);
  }

  function tap() {
    if (phase === "waiting") {
      if (timerRef.current) clearTimeout(timerRef.current);
      setPhase("ready");
      return;
    }
    if (phase === "go") {
      const t = Date.now() - startTime;
      const newTimes = [...times, t];
      setTimes(newTimes);
      setPhase(newTimes.length >= 5 ? "done" : "ready");
    }
  }

  function reset() { setTimes([]); setPhase("ready"); }

  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0;
  const best = times.length ? Math.min(...times) : 0;

  if (phase === "done") return (
    <div className="flex flex-col items-center gap-5 text-center">
      <div className="text-5xl">⚡</div>
      <p className="text-3xl font-bold">{avg}<span className="text-lg text-white/50">ms avg</span></p>
      <p className="text-white/50 text-sm">Best: {best}ms over 5 rounds</p>
      <p className="text-primary font-semibold text-sm">
        {avg < 180 ? "Lightning reflexes! 🔥" : avg < 250 ? "Great speed! 👍" : avg < 350 ? "Average — keep training!" : "Keep practising!"}
      </p>
      <button onClick={reset}
        className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm">
        <RotateCcw className="w-4 h-4" /> Play Again
      </button>
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-5">
      <p className="text-white/40 text-xs">Round {times.length + 1}/5 · {phase === "waiting" ? "Wait for green…" : "Tap when green!"}</p>
      <button onClick={phase === "ready" ? begin : tap}
        className={cn(
          "w-52 h-52 rounded-3xl text-xl font-bold border-2 transition-all duration-150 active:scale-95",
          phase === "ready"   ? "bg-white/6 border-white/15 text-white/60 hover:bg-white/10" :
          phase === "waiting" ? "bg-red-500/25 border-red-500/50 text-red-300 cursor-pointer" :
          "bg-green-500 border-green-300 text-black shadow-[0_0_50px_rgba(0,255,0,0.45)]"
        )}>
        {phase === "ready" ? "Tap to Start" : phase === "waiting" ? "Wait…" : "TAP NOW!"}
      </button>
      {times.length > 0 && (
        <div className="flex gap-1.5 flex-wrap justify-center">
          {times.map((t, i) => (
            <span key={i} className="text-xs bg-white/6 px-2 py-1 rounded-lg text-white/50">{t}ms</span>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Whack-a-Mole ──────────────────────────────────────────────────────────────
function WhackAMole() {
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(30);
  const [active, setActive] = useState<number | null>(null);
  const [phase, setPhase] = useState<"idle" | "playing" | "done">("idle");
  const HOLES = 9;

  useEffect(() => {
    if (phase !== "playing") return;
    const t = setInterval(() => {
      setTimeLeft(tl => {
        if (tl <= 1) { setPhase("done"); setActive(null); return 0; }
        return tl - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== "playing") return;
    const speed = Math.max(600, 1200 - score * 18);
    const t = setInterval(() => setActive(Math.floor(Math.random() * HOLES)), speed);
    return () => clearInterval(t);
  }, [phase, score]);

  function start() { setScore(0); setTimeLeft(30); setPhase("playing"); setActive(null); }

  function whack(i: number) {
    if (phase !== "playing" || active !== i) return;
    setScore(s => s + 1); setActive(null);
  }

  if (phase !== "playing") return (
    <div className="flex flex-col items-center gap-5 text-center">
      {phase === "done" && (
        <>
          <p className="text-5xl">🐹</p>
          <p className="text-2xl font-bold">Score: {score}</p>
          <p className="text-white/50 text-sm">{score >= 20 ? "Mole master! 🏆" : score >= 10 ? "Good reactions!" : "Keep training!"}</p>
        </>
      )}
      {phase === "idle" && <p className="text-white/60 text-sm">Tap moles before they hide! — 30 seconds</p>}
      <button onClick={start}
        className="flex items-center gap-2 px-6 py-3 bg-primary text-black rounded-xl font-bold">
        {phase === "done" ? <><RotateCcw className="w-4 h-4"/>Play Again</> : "Start Game"}
      </button>
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex gap-6 text-sm">
        <span className="text-white/50">⏱ <b className="text-white">{timeLeft}s</b></span>
        <span className="text-white/50">Score: <b className="text-primary text-base">{score}</b></span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: HOLES }, (_, i) => (
          <button key={i} onClick={() => whack(i)}
            className={cn(
              "w-24 h-24 rounded-2xl border-2 transition-all duration-150 text-4xl flex items-center justify-center",
              active === i
                ? "bg-amber-800/70 border-amber-500/70 scale-105 shadow-amber-400/30 shadow-lg"
                : "bg-amber-950/40 border-amber-900/40 hover:bg-amber-900/50"
            )}>
            {active === i ? "🐹" : "🕳️"}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Bollywood Quiz ────────────────────────────────────────────────────────────
const TRIVIA_QS = [
  { q: "Which city is Bollywood located in?",                           a: 1, opts: ["Karachi","Mumbai","Delhi","Lahore"] },
  { q: "Who is the 'King of Romance' in Bollywood?",                   a: 2, opts: ["Salman Khan","Amitabh Bachchan","Shah Rukh Khan","Aamir Khan"] },
  { q: "Which Pakistani drama set YouTube views records?",              a: 0, opts: ["Mere Pass Tum Ho","Humsafar","Zindagi Gulzar Hai","Mann Mayal"] },
  { q: "Pakistan's national sport is:",                                  a: 2, opts: ["Football","Cricket","Hockey","Kabaddi"] },
  { q: "Who directed 'Dilwale Dulhania Le Jayenge'?",                  a: 2, opts: ["Karan Johar","Farah Khan","Aditya Chopra","Sanjay Leela Bhansali"] },
  { q: "Fawad Khan is best known for which drama?",                     a: 0, opts: ["Humsafar","Zindagi Gulzar Hai","Mann Mayal","Dillagi"] },
  { q: "Which actress is known as Bollywood's 'Dream Girl'?",           a: 1, opts: ["Madhuri Dixit","Hema Malini","Sridevi","Rekha"] },
  { q: "The language of most Pakistani prime-time dramas is:",          a: 2, opts: ["Punjabi","Sindhi","Urdu","Pashto"] },
  { q: "Which Pakistani film won at Cannes 2023?",                      a: 1, opts: ["Bol","In Flames","Joyland","Khuda Kay Liye"] },
  { q: "HUM TV was launched in:",                                        a: 2, opts: ["2000","2002","2004","2006"] },
];

function Trivia() {
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [done, setDone] = useState(false);

  const q = TRIVIA_QS[idx];

  function pick(i: number) {
    if (picked !== null) return;
    setPicked(i);
    if (i === q.a) setScore(s => s + 1);
    setTimeout(() => {
      if (idx + 1 >= TRIVIA_QS.length) { setDone(true); }
      else { setIdx(n => n + 1); setPicked(null); }
    }, 900);
  }

  if (done) return (
    <div className="flex flex-col items-center gap-4 text-center">
      <div className="text-5xl">🏆</div>
      <p className="text-3xl font-bold">{score}/{TRIVIA_QS.length}</p>
      <p className="text-white/50 text-sm">
        {score >= 8 ? "Film genius! 🌟" : score >= 5 ? "Film buff! 👍" : "Watch more dramas! 📺"}
      </p>
      <button onClick={() => { setIdx(0); setScore(0); setPicked(null); setDone(false); }}
        className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm">
        <RotateCcw className="w-4 h-4" /> Try Again
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-4 w-full max-w-sm mx-auto">
      <div className="flex justify-between text-xs text-white/40">
        <span>Q {idx + 1}/{TRIVIA_QS.length}</span>
        <span>Score: {score}</span>
      </div>
      <div className="w-full bg-white/6 rounded-full h-1">
        <div className="bg-primary h-1 rounded-full transition-all" style={{ width: `${(idx / TRIVIA_QS.length) * 100}%` }} />
      </div>
      <div className="bg-white/5 border border-white/10 rounded-2xl px-5 py-5 text-center">
        <p className="text-white font-semibold text-sm leading-snug">{q.q}</p>
      </div>
      <div className="grid grid-cols-1 gap-2">
        {q.opts.map((opt, i) => (
          <button key={i} onClick={() => pick(i)}
            className={cn(
              "text-left px-4 py-3 rounded-xl border text-sm font-medium transition-all",
              picked === null
                ? "bg-white/5 border-white/12 hover:bg-white/10 active:scale-[0.98]"
                : i === q.a
                  ? "bg-green-500/25 border-green-500/40 text-green-300"
                  : picked === i
                    ? "bg-red-500/20 border-red-500/30 text-red-300"
                    : "bg-white/3 border-white/6 text-white/30"
            )}>
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── Minesweeper ───────────────────────────────────────────────────────────────
const MS_R = 5, MS_C = 5, MS_MINES = 5;
type MSCell = { mine: boolean; revealed: boolean; flagged: boolean; adj: number };

function makeMineGrid(): MSCell[][] {
  const g: MSCell[][] = Array.from({ length: MS_R }, () =>
    Array.from({ length: MS_C }, () => ({ mine: false, revealed: false, flagged: false, adj: 0 })));
  let placed = 0;
  while (placed < MS_MINES) {
    const r = Math.floor(Math.random() * MS_R), c = Math.floor(Math.random() * MS_C);
    if (!g[r][c].mine) { g[r][c].mine = true; placed++; }
  }
  for (let r = 0; r < MS_R; r++) for (let c = 0; c < MS_C; c++) {
    if (g[r][c].mine) continue;
    let adj = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const nr = r+dr, nc = c+dc;
      if (nr>=0&&nr<MS_R&&nc>=0&&nc<MS_C&&g[nr][nc].mine) adj++;
    }
    g[r][c].adj = adj;
  }
  return g;
}

const ADJ_CLR = ["","text-blue-400","text-green-400","text-red-400","text-indigo-400","text-red-600","text-teal-400","text-purple-400","text-gray-400"];

function Minesweeper() {
  const [grid, setGrid] = useState<MSCell[][]>(makeMineGrid);
  const [phase, setPhase] = useState<"playing" | "won" | "lost">("playing");
  const [flagMode, setFlagMode] = useState(false);

  function reveal(r: number, c: number) {
    if (phase !== "playing") return;
    const g = grid.map(row => row.map(cell => ({ ...cell })));
    const cell = g[r][c];
    if (cell.revealed) return;
    if (flagMode) { cell.flagged = !cell.flagged; setGrid(g); return; }
    if (cell.flagged) return;
    if (cell.mine) {
      g.forEach(row => row.forEach(mc => { if (mc.mine) mc.revealed = true; }));
      setGrid(g); setPhase("lost"); return;
    }
    const queue: [number,number][] = [[r, c]];
    while (queue.length) {
      const [cr, cc] = queue.shift()!;
      if (cr<0||cr>=MS_R||cc<0||cc>=MS_C) continue;
      const tc = g[cr][cc];
      if (tc.revealed || tc.mine || tc.flagged) continue;
      tc.revealed = true;
      if (tc.adj === 0) for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) queue.push([cr+dr,cc+dc]);
    }
    setGrid(g);
    if (g.every(row => row.every(mc => mc.revealed || mc.mine))) setPhase("won");
  }

  function reset() { setGrid(makeMineGrid()); setPhase("playing"); setFlagMode(false); }

  const flags = grid.flat().filter(c => c.flagged).length;

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex gap-3 items-center">
        <span className="text-sm text-white/50">💣 {MS_MINES - flags} left</span>
        <button onClick={() => setFlagMode(f => !f)}
          className={cn("px-3 py-1 rounded-lg border text-xs font-semibold transition-colors",
            flagMode ? "bg-yellow-500/20 border-yellow-500/40 text-yellow-300" : "bg-white/6 border-white/12 text-white/60")}>
          {flagMode ? "🚩 Flagging" : "👆 Revealing"}
        </button>
      </div>
      <div className="inline-grid gap-1.5" style={{ gridTemplateColumns: `repeat(${MS_C},1fr)` }}>
        {grid.map((row, r) => row.map((cell, c) => (
          <button key={`${r}-${c}`} onClick={() => reveal(r, c)}
            className={cn(
              "w-14 h-14 rounded-xl border text-sm font-bold transition-all active:scale-90",
              cell.revealed
                ? cell.mine ? "bg-red-500/60 border-red-400/80" : "bg-white/8 border-white/10 cursor-default"
                : "bg-white/6 border-white/12 hover:bg-white/12"
            )}>
            {cell.revealed
              ? cell.mine ? "💥" : cell.adj > 0 ? <span className={ADJ_CLR[cell.adj]}>{cell.adj}</span> : ""
              : cell.flagged ? "🚩" : ""}
          </button>
        )))}
      </div>
      {(phase === "won" || phase === "lost") && (
        <div className="text-center space-y-3 mt-1">
          <p className="text-xl font-bold">{phase === "won" ? "🎉 You cleared it!" : "💥 Boom! Game over!"}</p>
          <button onClick={reset}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-semibold text-sm mx-auto">
            <RotateCcw className="w-4 h-4" /> New Game
          </button>
        </div>
      )}
    </div>
  );
}

// ── Speed Tap ─────────────────────────────────────────────────────────────────
interface Target { id: number; x: number; y: number; born: number }

function SpeedTap() {
  const [phase, setPhase] = useState<"idle" | "playing" | "done">("idle");
  const [targets, setTargets] = useState<Target[]>([]);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(20);
  const nextId = useRef(0);
  const AREA = 300;
  const CIRCLE_R = 34;
  const LIFETIME = 1500;

  useEffect(() => {
    if (phase !== "playing") return;
    const t = setInterval(() => {
      setTimeLeft(tl => {
        if (tl <= 1) { setPhase("done"); return 0; }
        return tl - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Spawn a new target every ~900ms, faster as score rises
  useEffect(() => {
    if (phase !== "playing") return;
    const delay = Math.max(500, 900 - score * 15);
    const t = setTimeout(() => {
      const id = nextId.current++;
      const x = CIRCLE_R + Math.random() * (AREA - CIRCLE_R * 2);
      const y = CIRCLE_R + Math.random() * (AREA - CIRCLE_R * 2);
      setTargets(ts => [...ts.filter(t2 => Date.now() - t2.born < LIFETIME), { id, x, y, born: Date.now() }]);
    }, delay);
    return () => clearTimeout(t);
  }, [phase, score, targets]);

  // Cull expired targets
  useEffect(() => {
    if (phase !== "playing") return;
    const t = setInterval(() => {
      setTargets(ts => ts.filter(t2 => Date.now() - t2.born < LIFETIME));
    }, 200);
    return () => clearInterval(t);
  }, [phase]);

  function start() { setPhase("playing"); setScore(0); setTimeLeft(20); setTargets([]); nextId.current = 0; }

  function tap(id: number) {
    setTargets(ts => ts.filter(t => t.id !== id));
    setScore(s => s + 1);
  }

  if (phase !== "playing") return (
    <div className="flex flex-col items-center gap-5 text-center">
      {phase === "done" && (
        <>
          <p className="text-5xl">👆</p>
          <p className="text-3xl font-bold">{score} taps!</p>
          <p className="text-white/50 text-sm">
            {score >= 25 ? "Tap god! 🔥" : score >= 15 ? "Sharp reflexes! 👍" : "Keep tapping!"}
          </p>
        </>
      )}
      {phase === "idle" && <p className="text-white/60 text-sm">Tap circles before they vanish — 20 seconds!</p>}
      <button onClick={start}
        className="flex items-center gap-2 px-6 py-3 bg-primary text-black rounded-xl font-bold">
        {phase === "done" ? <><RotateCcw className="w-4 h-4"/>Play Again</> : <><Zap className="w-4 h-4"/>Start!</>}
      </button>
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex gap-6 text-sm">
        <span className="text-white/50">⏱ <b className="text-white">{timeLeft}s</b></span>
        <span className="text-white/50">Taps: <b className="text-primary">{score}</b></span>
      </div>
      <div className="relative bg-white/4 border border-white/10 rounded-2xl overflow-hidden touch-none"
        style={{ width: AREA, height: AREA }}>
        {targets.map(tgt => {
          const age = Date.now() - tgt.born;
          const scale = Math.max(0.3, 1 - age / LIFETIME * 0.7);
          return (
            <button key={tgt.id}
              onClick={() => tap(tgt.id)}
              style={{
                position: "absolute",
                left: tgt.x - CIRCLE_R,
                top: tgt.y - CIRCLE_R,
                width: CIRCLE_R * 2,
                height: CIRCLE_R * 2,
                borderRadius: "50%",
                transform: `scale(${scale})`,
                transformOrigin: "center",
                background: "radial-gradient(circle at 38% 30%, #ffe066, #ff6600 60%, #aa3300)",
                border: "2.5px solid rgba(255,160,0,0.6)",
                boxShadow: "0 0 14px rgba(255,120,0,0.5)",
                cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 18,
              }}
            >👆</button>
          );
        })}
        {targets.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-white/20 text-sm">
            Wait for circles…
          </div>
        )}
      </div>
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
    case "flappy":    return <Suspense fallback={<GameSpinner />}><FlappyGame /></Suspense>;
    case "connect4":  return <Suspense fallback={<GameSpinner />}><Connect4Game /></Suspense>;
    case "tictactoe": return <TicTacToe />;
    case "memory":    return <MemoryMatch />;
    case "numguess":  return <NumberGuess />;
    case "scramble":  return <WordScramble />;
    case "math":      return <MathSprint />;
    case "simon":     return <SimonSays />;
    case "rps":       return <RockPaperScissors />;
    case "hangman":   return <Hangman />;
    case "higher":    return <HigherOrLower />;
    case "reaction":  return <ReactionTest />;
    case "mole":      return <WhackAMole />;
    case "trivia":    return <Trivia />;
    case "mine":      return <Minesweeper />;
    case "speedtap":  return <SpeedTap />;
  }
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function Games() {
  const [active, setActive] = useState<GameId | null>(null);
  const gameDef = GAME_LIST.find(g => g.id === active);

  const isCanvasGame = active === "ludo" || active === "candy" || active === "flappy";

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
        {gameDef?.isNew && (
          <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-green-400/90 bg-green-500/10 rounded-full px-2 py-0.5 border border-green-500/20">
            NEW
          </span>
        )}
        {gameDef?.featured && !gameDef.isNew && (
          <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-primary/80 bg-primary/10 rounded-full px-2 py-0.5">
            Featured
          </span>
        )}
      </div>
      <div className={cn(
        "flex-1 flex items-start justify-center py-8",
        isCanvasGame ? "overflow-x-auto px-2" : "px-4"
      )}>
        <div className={cn(isCanvasGame ? "w-full" : "w-full max-w-sm")}>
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
        <p className="text-white/35 text-sm">20 instant games — play now, no download needed</p>
      </div>

      {/* Featured row */}
      <div className="px-4 mb-5">
        <p className="text-[11px] font-bold uppercase tracking-widest text-white/30 mb-2">⭐ Featured Games</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {featured.map(game => (
            <div key={game.id} className={cn(
              "bg-gradient-to-br border rounded-2xl p-5 flex gap-4 items-center",
              game.gradient, game.border,
            )}>
              <div className="text-5xl flex-shrink-0">{game.icon}</div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-white text-base">{game.title}</h3>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-primary/80 bg-primary/10 rounded-full px-1.5 py-0.5 flex-shrink-0">{game.genre}</span>
                  {game.isNew && <span className="text-[9px] font-bold uppercase tracking-wider text-green-400 bg-green-500/10 rounded-full px-1.5 py-0.5 border border-green-500/20 flex-shrink-0">NEW</span>}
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
                <div className="flex flex-col items-end gap-1">
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-white/40 bg-white/6 rounded-full px-1.5 py-0.5">{game.genre}</span>
                  {game.isNew && <span className="text-[8px] font-bold uppercase tracking-wider text-green-400 bg-green-500/10 rounded-full px-1.5 py-0.5 border border-green-500/15">NEW</span>}
                </div>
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
