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
import { ErrorBoundary } from "@/components/ErrorBoundary";

const LudoGame    = lazy(() => import("./games/ludo").then(m    => ({ default: m.Ludo      })));
const CandyGame   = lazy(() => import("./games/match3").then(m  => ({ default: m.Match3    })));
const G2048Game   = lazy(() => import("./games/g2048").then(m   => ({ default: m.Game2048  })));
const SnakeGame   = lazy(() => import("./games/snake").then(m   => ({ default: m.Snake     })));
const FlappyGame  = lazy(() => import("./games/flappy").then(m  => ({ default: m.Flappy    })));
const Connect4Game = lazy(() => import("./games/connect4").then(m => ({ default: m.Connect4 })));
const TetrisGame   = lazy(() => import("./games/tetris").then(m  => ({ default: m.Tetris   })));

type GameId =
  | "ludo" | "candy" | "g2048" | "snake" | "flappy" | "connect4" | "tetris"
  | "tictactoe" | "memory" | "numguess" | "scramble" | "math" | "simon"
  | "rps" | "hangman" | "higher" | "reaction" | "mole" | "trivia" | "mine" | "speedtap"
  | "racing" | "breakout" | "pong"
  | "sliding" | "colorflood" | "dicepoker" | "emojiquiz" | "flagquiz" | "typingsprint" | "wordle";

interface GameDef {
  id: GameId; title: string; desc: string; icon: string;
  genre: string; gradient: string; border: string; featured?: boolean; isNew?: boolean;
}

const GAME_LIST: GameDef[] = [
  // ── Top Picks — Ludo · Snake · Car Racing (pinned to front per admin request) ─
  { id: "ludo",     title: "Ludo",          desc: "Classic board game — race all 4 tokens home before the AI!",           icon: "🎲", genre: "Board",    gradient: "from-amber-500/20 to-orange-600/20",   border: "border-amber-500/25",  featured: true },
  { id: "snake",    title: "Snake",         desc: "Classic snake arcade — eat apples to grow, don't hit yourself!",        icon: "🐍", genre: "Arcade",   gradient: "from-green-500/20 to-emerald-600/20",  border: "border-green-500/25",  featured: true },
  { id: "racing",   title: "Car Racing",    desc: "Dodge traffic on the highway — how far can you go before crashing?",     icon: "🏎️", genre: "Racing",   gradient: "from-red-500/20 to-orange-600/20",   border: "border-red-500/25",   featured: true, isNew: true },
  // ── Featured ──────────────────────────────────────────────────────────────
  { id: "breakout", title: "Brick Breaker", desc: "Smash all the bricks with your ball and paddle — classic Breakout fun!", icon: "🧱", genre: "Arcade",   gradient: "from-cyan-500/20 to-blue-600/20",    border: "border-cyan-500/25",  featured: true, isNew: true },
  { id: "pong",     title: "Pong",          desc: "1-player Pong vs a smart AI — first to miss loses a life!",              icon: "🏓", genre: "Sport",    gradient: "from-lime-500/20 to-green-600/20",   border: "border-lime-500/25",  featured: true, isNew: true },
  { id: "candy",    title: "Candy Match",   desc: "Candy Crush-style match-3 — swap gems, cascade for big points!",       icon: "💎", genre: "Puzzle",   gradient: "from-pink-500/20 to-fuchsia-600/20",   border: "border-pink-500/25",   featured: true },
  { id: "flappy",   title: "Flappy Bird",  desc: "Tap to fly through pipes — how long can you survive?",                  icon: "🐦", genre: "Arcade",   gradient: "from-sky-500/20 to-blue-600/20",       border: "border-sky-500/25",    featured: true, isNew: true },
  { id: "connect4", title: "Connect Four", desc: "Drop tokens to get 4 in a row — beat the AI!",                          icon: "🔴", genre: "Strategy", gradient: "from-red-500/20 to-orange-600/20",     border: "border-red-500/25",    featured: true, isNew: true },
  { id: "g2048",    title: "2048",          desc: "Slide tiles to merge numbers — reach the legendary 2048 tile!",         icon: "🔢", genre: "Brain",    gradient: "from-yellow-500/20 to-orange-500/20",  border: "border-yellow-500/25", featured: true },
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
  // ── NEW Featured ──────────────────────────────────────────────────────────
  { id: "tetris",     title: "Tetris",         desc: "Classic falling blocks — clear lines, level up, survive as long as you can!",   icon: "🟦", genre: "Arcade",   gradient: "from-cyan-500/20 to-indigo-600/20",    border: "border-cyan-500/25",   featured: true, isNew: true },
  // ── NEW Casual ────────────────────────────────────────────────────────────
  { id: "sliding",    title: "Sliding Puzzle",  desc: "Slide tiles into order — solve the 8-puzzle in fewest moves!",                 icon: "🔲", genre: "Puzzle",   gradient: "from-sky-500/15 to-cyan-600/15",       border: "border-sky-500/20",    isNew: true },
  { id: "colorflood", title: "Color Flood",     desc: "Flood-fill the 6×6 grid with one colour in 20 moves or fewer!",               icon: "🌊", genre: "Puzzle",   gradient: "from-teal-500/15 to-emerald-600/15",   border: "border-teal-500/20",   isNew: true },
  { id: "dicepoker",  title: "Dice Poker",      desc: "Roll 5 dice up to 3 times — score Yahtzee, Full House & more!",               icon: "🎲", genre: "Strategy", gradient: "from-amber-500/15 to-yellow-600/15",   border: "border-amber-500/20",  isNew: true },
  { id: "emojiquiz",  title: "Emoji Quiz",      desc: "Guess the Bollywood movie from 3 emoji clues — 10 rounds!",                   icon: "🎬", genre: "Trivia",   gradient: "from-fuchsia-500/15 to-pink-600/15",   border: "border-fuchsia-500/20",isNew: true },
  { id: "flagquiz",   title: "Flag Quiz",       desc: "Which country is that flag? Pick from 4 options — 10 questions!",             icon: "🏴", genre: "Knowledge",gradient: "from-blue-500/15 to-indigo-600/15",    border: "border-blue-500/20",   isNew: true },
  { id: "typingsprint",title: "Typing Sprint",  desc: "Type the phrase as fast as you can — beat your WPM record!",                  icon: "⌨️", genre: "Skill",    gradient: "from-green-500/15 to-lime-600/15",     border: "border-green-500/20",  isNew: true },
  { id: "wordle",     title: "Wordle",          desc: "Guess the 5-letter word in 6 tries — green = right spot, yellow = wrong spot",icon: "🟩", genre: "Word",     gradient: "from-emerald-500/15 to-green-600/15",  border: "border-emerald-500/20",isNew: true },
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

// ── Car Racing ────────────────────────────────────────────────────────────────
function CarRacing() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const W = 320, H = 500;
  const ROAD_L = 20, ROAD_R = 300;
  const CAR_W = 44, CAR_H = 72;
  const ENEMY_COLORS = ["#ef4444","#f97316","#a855f7","#06b6d4","#84cc16"];

  const st = useRef({
    playerX: 138, enemies: [] as {x:number;y:number;color:string}[],
    roadOffset: 0, score: 0, lives: 3, speed: 3,
    spawnCooldown: 60, spawnTimer: 0, frameCount: 0,
    gameOver: false, started: false,
    leftDown: false, rightDown: false, rafId: 0,
  });
  const [hud, setHud] = useState({score:0, lives:3, gameOver:false, started:false});

  function drawCar(ctx: CanvasRenderingContext2D, x:number, y:number, color:string, player:boolean) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x, y, CAR_W, CAR_H, 8); ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(x+7, y+10, CAR_W-14, 18);
    ctx.fillRect(x+7, y+CAR_H-26, CAR_W-14, 14);
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(x-4, y+8, 8, 14); ctx.fillRect(x+CAR_W-4, y+8, 8, 14);
    ctx.fillRect(x-4, y+CAR_H-22, 8, 14); ctx.fillRect(x+CAR_W-4, y+CAR_H-22, 8, 14);
    if (player) {
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(x+4, y+2, 10, 6); ctx.fillRect(x+CAR_W-14, y+2, 10, 6);
    }
  }

  function loop() {
    const s = st.current;
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    if (s.gameOver) {
      ctx.fillStyle = "rgba(0,0,0,0.75)"; ctx.fillRect(0,0,W,H);
      ctx.textAlign = "center";
      ctx.fillStyle = "#ef4444"; ctx.font = "bold 32px sans-serif"; ctx.fillText("GAME OVER", W/2, H/2-20);
      ctx.fillStyle = "#fff"; ctx.font = "20px sans-serif"; ctx.fillText(`Score: ${s.score}`, W/2, H/2+20);
      return;
    }
    s.frameCount++;
    const mv = 4.5;
    if (s.leftDown)  s.playerX = Math.max(ROAD_L+4, s.playerX-mv);
    if (s.rightDown) s.playerX = Math.min(ROAD_R-CAR_W-4, s.playerX+mv);
    s.roadOffset = (s.roadOffset + s.speed) % 40;
    s.spawnTimer++;
    if (s.spawnTimer >= s.spawnCooldown) {
      s.spawnTimer = 0;
      const ex = ROAD_L+4+Math.floor(Math.random()*(ROAD_R-ROAD_L-CAR_W-8));
      s.enemies.push({x:ex, y:-CAR_H, color:ENEMY_COLORS[Math.floor(Math.random()*ENEMY_COLORS.length)]});
    }
    s.enemies = s.enemies.filter(e => { e.y += s.speed*1.1; return e.y < H+CAR_H; });
    const px=s.playerX+4, py=H-CAR_H-10+4, pw=CAR_W-8, ph=CAR_H-8;
    for (const e of s.enemies) {
      if (px < e.x+pw && px+pw > e.x+4 && py < e.y+ph && py+ph > e.y+4) {
        s.lives--; s.enemies = s.enemies.filter(en => en !== e);
        if (s.lives <= 0) { s.gameOver = true; setHud(h=>({...h,lives:0,gameOver:true})); return; }
        setHud(h=>({...h,lives:s.lives})); break;
      }
    }
    if (s.frameCount % 60 === 0) {
      s.score++; s.speed = 3+Math.floor(s.score/10)*0.5;
      s.spawnCooldown = Math.max(25, 60-Math.floor(s.score/5)*3);
      setHud(h=>({...h,score:s.score}));
    }
    ctx.fillStyle = "#111827"; ctx.fillRect(0,0,W,H);
    ctx.fillStyle = "#166534"; ctx.fillRect(0,0,ROAD_L,H); ctx.fillRect(ROAD_R,0,W-ROAD_R,H);
    ctx.fillStyle = "#374151"; ctx.fillRect(ROAD_L,0,ROAD_R-ROAD_L,H);
    const laneW = (ROAD_R-ROAD_L)/3;
    for (let lane=1; lane<=2; lane++) {
      const lx = ROAD_L+laneW*lane;
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.setLineDash([20,20]); ctx.lineWidth = 2;
      ctx.beginPath();
      for (let y=-40+(s.roadOffset%40); y<H+40; y+=40) { ctx.moveTo(lx,y); ctx.lineTo(lx,y+20); }
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.strokeStyle="#f59e0b"; ctx.lineWidth=3;
    ctx.beginPath(); ctx.moveTo(ROAD_L+2,0); ctx.lineTo(ROAD_L+2,H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ROAD_R-2,0); ctx.lineTo(ROAD_R-2,H); ctx.stroke();
    for (const e of s.enemies) drawCar(ctx, e.x, e.y, e.color, false);
    drawCar(ctx, s.playerX, H-CAR_H-10, "#fbbf24", true);
    s.rafId = requestAnimationFrame(loop);
  }

  function start() {
    const s = st.current;
    Object.assign(s, {playerX:138, enemies:[], roadOffset:0, score:0, lives:3, speed:3,
      spawnCooldown:60, spawnTimer:0, frameCount:0, gameOver:false, started:true});
    setHud({score:0, lives:3, gameOver:false, started:true});
    if (s.rafId) cancelAnimationFrame(s.rafId);
    s.rafId = requestAnimationFrame(loop);
  }

  useEffect(() => {
    const ok = (e:KeyboardEvent) => { const down=e.type==="keydown"; const s=st.current;
      if(e.key==="ArrowLeft") s.leftDown=down; if(e.key==="ArrowRight") s.rightDown=down; };
    window.addEventListener("keydown",ok); window.addEventListener("keyup",ok);
    return () => { window.removeEventListener("keydown",ok); window.removeEventListener("keyup",ok);
      cancelAnimationFrame(st.current.rafId); };
  }, []);

  const btn = "select-none flex-1 py-5 rounded-xl text-2xl bg-white/8 border border-white/15 active:bg-white/20 transition-all touch-none";
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-6 text-sm">
        <span className="text-white/50">Score: <b className="text-primary">{hud.score}</b></span>
        <span className="text-white/50">Lives: <b className="text-red-400">{"❤️".repeat(Math.max(0,hud.lives))}</b></span>
      </div>
      <canvas ref={canvasRef} width={W} height={H} className="rounded-2xl border border-white/10 touch-none" style={{maxWidth:"100%"}} />
      {(!hud.started || hud.gameOver) ? (
        <button onClick={start} className="flex items-center gap-2 px-8 py-3 bg-primary text-black rounded-xl font-bold text-base active:scale-95 transition-all">
          {hud.gameOver ? <><RotateCcw className="w-4 h-4"/>Retry</> : <><Play className="w-4 h-4"/>Start Racing!</>}
        </button>
      ) : (
        <div className="flex gap-2 w-full max-w-xs">
          <button className={btn} onPointerDown={()=>st.current.leftDown=true} onPointerUp={()=>st.current.leftDown=false} onPointerLeave={()=>st.current.leftDown=false}>◀</button>
          <button className={btn} onPointerDown={()=>st.current.rightDown=true} onPointerUp={()=>st.current.rightDown=false} onPointerLeave={()=>st.current.rightDown=false}>▶</button>
        </div>
      )}
    </div>
  );
}

// ── Brick Breaker ─────────────────────────────────────────────────────────────
function BrickBreaker() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const W=320, H=460, PW=70, PH=12, PY=435, BR=8;
  const BK_W=44, BK_H=16, BK_COLS=6, BK_ROWS=5, BK_GAP=3;
  const BK_SX=(W-BK_COLS*(BK_W+BK_GAP)+BK_GAP)/2, BK_SY=50;
  const COLORS=["#ef4444","#f97316","#eab308","#22c55e","#3b82f6"];

  const st = useRef({
    px:W/2-PW/2, bx:W/2, by:350, vx:3, vy:-4,
    bricks:[] as {x:number;y:number;alive:boolean;color:string}[],
    score:0, lives:3, leftDown:false, rightDown:false,
    rafId:0, gameOver:false, won:false, started:false,
  });
  const [hud, setHud] = useState({score:0, lives:3, gameOver:false, won:false, started:false});

  function makeBricks() {
    return Array.from({length:BK_ROWS}, (_,r) =>
      Array.from({length:BK_COLS}, (_,c) =>
        ({x:BK_SX+c*(BK_W+BK_GAP), y:BK_SY+r*(BK_H+BK_GAP), alive:true, color:COLORS[r]})
      )
    ).flat();
  }

  function loop() {
    const s = st.current;
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    if (!s.gameOver && !s.won) {
      if (s.leftDown)  s.px = Math.max(0, s.px-5);
      if (s.rightDown) s.px = Math.min(W-PW, s.px+5);
      s.bx += s.vx; s.by += s.vy;
      if (s.bx-BR<0) { s.bx=BR; s.vx=Math.abs(s.vx); }
      if (s.bx+BR>W) { s.bx=W-BR; s.vx=-Math.abs(s.vx); }
      if (s.by-BR<0) { s.by=BR; s.vy=Math.abs(s.vy); }
      if (s.by+BR>=PY && s.by-BR<=PY+PH && s.bx>=s.px-4 && s.bx<=s.px+PW+4 && s.vy>0) {
        const hit=(s.bx-s.px)/PW-0.5; s.vx=hit*8; s.vy=-Math.abs(s.vy); s.by=PY-BR;
      }
      if (s.by > H+BR) {
        s.lives--; s.bx=s.px+PW/2; s.by=PY-30;
        s.vx=3*(Math.random()>.5?1:-1); s.vy=-4;
        if (s.lives<=0) { s.gameOver=true; setHud(h=>({...h,lives:0,gameOver:true})); }
        else setHud(h=>({...h,lives:s.lives}));
      }
      for (const b of s.bricks) {
        if (!b.alive) continue;
        if (s.bx+BR>b.x && s.bx-BR<b.x+BK_W && s.by+BR>b.y && s.by-BR<b.y+BK_H) {
          b.alive=false; s.score+=10; setHud(h=>({...h,score:s.score}));
          const oL=s.bx+BR-b.x, oR=b.x+BK_W-(s.bx-BR), oT=s.by+BR-b.y, oB=b.y+BK_H-(s.by-BR);
          if (Math.min(oL,oR)<Math.min(oT,oB)) s.vx=-s.vx; else s.vy=-s.vy;
        }
      }
      if (s.bricks.every(b=>!b.alive)) { s.won=true; setHud(h=>({...h,won:true})); }
    }
    ctx.fillStyle="#0d1117"; ctx.fillRect(0,0,W,H);
    for (const b of s.bricks) {
      if (!b.alive) continue;
      ctx.fillStyle=b.color; ctx.beginPath(); ctx.roundRect(b.x,b.y,BK_W,BK_H,4); ctx.fill();
      ctx.fillStyle="rgba(255,255,255,0.2)"; ctx.fillRect(b.x+2,b.y+2,BK_W-4,3);
    }
    ctx.fillStyle="#f59e0b"; ctx.beginPath(); ctx.roundRect(s.px,PY,PW,PH,6); ctx.fill();
    ctx.fillStyle="rgba(255,255,255,0.25)"; ctx.fillRect(s.px+4,PY+2,PW-8,3);
    const grad=ctx.createRadialGradient(s.bx-2,s.by-2,1,s.bx,s.by,BR);
    grad.addColorStop(0,"#fff"); grad.addColorStop(1,"#60a5fa");
    ctx.fillStyle=grad; ctx.beginPath(); ctx.arc(s.bx,s.by,BR,0,Math.PI*2); ctx.fill();
    if (s.gameOver||s.won) {
      ctx.fillStyle="rgba(0,0,0,0.75)"; ctx.fillRect(0,0,W,H);
      ctx.textAlign="center";
      ctx.fillStyle=s.won?"#22c55e":"#ef4444"; ctx.font="bold 30px sans-serif";
      ctx.fillText(s.won?"YOU WIN! 🎉":"GAME OVER", W/2, H/2-20);
      ctx.fillStyle="#fff"; ctx.font="18px sans-serif"; ctx.fillText(`Score: ${s.score}`, W/2, H/2+20);
    }
    if (!s.gameOver && !s.won) s.rafId=requestAnimationFrame(loop);
  }

  function start() {
    const s = st.current;
    Object.assign(s, {px:W/2-PW/2, bx:W/2, by:350, vx:3, vy:-4,
      bricks:makeBricks(), score:0, lives:3, gameOver:false, won:false, started:true});
    setHud({score:0, lives:3, gameOver:false, won:false, started:true});
    if (s.rafId) cancelAnimationFrame(s.rafId);
    s.rafId=requestAnimationFrame(loop);
  }

  useEffect(() => {
    const ok=(e:KeyboardEvent)=>{ const d=e.type==="keydown"; const s=st.current;
      if(e.key==="ArrowLeft") s.leftDown=d; if(e.key==="ArrowRight") s.rightDown=d; };
    window.addEventListener("keydown",ok); window.addEventListener("keyup",ok);
    return ()=>{ window.removeEventListener("keydown",ok); window.removeEventListener("keyup",ok);
      cancelAnimationFrame(st.current.rafId); };
  }, []);

  const btn="select-none flex-1 py-5 rounded-xl text-2xl bg-white/8 border border-white/15 active:bg-white/20 transition-all touch-none";
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-6 text-sm">
        <span className="text-white/50">Score: <b className="text-primary">{hud.score}</b></span>
        <span className="text-white/50">Lives: <b className="text-red-400">{"❤️".repeat(Math.max(0,hud.lives))}</b></span>
      </div>
      <canvas ref={canvasRef} width={W} height={H} className="rounded-2xl border border-white/10 touch-none" style={{maxWidth:"100%"}} />
      {(!hud.started||hud.gameOver||hud.won) ? (
        <button onClick={start} className="flex items-center gap-2 px-8 py-3 bg-primary text-black rounded-xl font-bold text-base active:scale-95 transition-all">
          {hud.gameOver ? <><RotateCcw className="w-4 h-4"/>Retry</> : hud.won ? <><RotateCcw className="w-4 h-4"/>Next Level</> : <><Play className="w-4 h-4"/>Start!</>}
        </button>
      ) : (
        <div className="flex gap-2 w-full max-w-xs">
          <button className={btn} onPointerDown={()=>st.current.leftDown=true} onPointerUp={()=>st.current.leftDown=false} onPointerLeave={()=>st.current.leftDown=false}>◀</button>
          <button className={btn} onPointerDown={()=>st.current.rightDown=true} onPointerUp={()=>st.current.rightDown=false} onPointerLeave={()=>st.current.rightDown=false}>▶</button>
        </div>
      )}
    </div>
  );
}

// ── Pong ─────────────────────────────────────────────────────────────────────
function Pong() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const W=320, H=480, PW=70, PH=12, PLY=455, AIY=13, BR=8;

  const st = useRef({
    px:W/2-PW/2, ax:W/2-PW/2, bx:W/2, by:H/2,
    vx:2.5, vy:4, pScore:0, aScore:0, lives:3,
    leftDown:false, rightDown:false, rafId:0, started:false, gameOver:false,
  });
  const [hud, setHud] = useState({pScore:0, aScore:0, lives:3, started:false, gameOver:false});

  function loop() {
    const s = st.current;
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    if (!s.gameOver) {
      if (s.leftDown)  s.px = Math.max(0, s.px-5.5);
      if (s.rightDown) s.px = Math.min(W-PW, s.px+5.5);
      const diff = s.bx-(s.ax+PW/2);
      s.ax = Math.min(W-PW, Math.max(0, s.ax+Math.sign(diff)*Math.min(Math.abs(diff),3.5)));
      s.bx+=s.vx; s.by+=s.vy;
      if (s.bx-BR<0) { s.bx=BR; s.vx=Math.abs(s.vx); }
      if (s.bx+BR>W) { s.bx=W-BR; s.vx=-Math.abs(s.vx); }
      if (s.by+BR>=PLY && s.vy>0 && s.bx>=s.px-4 && s.bx<=s.px+PW+4) {
        s.vx=(s.bx-s.px)/PW*9-4.5; s.vy=-Math.abs(s.vy); s.by=PLY-BR;
        s.pScore++; setHud(h=>({...h,pScore:s.pScore}));
      }
      if (s.by-BR<=AIY+PH && s.vy<0 && s.bx>=s.ax-4 && s.bx<=s.ax+PW+4) {
        s.vx=(s.bx-s.ax)/PW*9-4.5; s.vy=Math.abs(s.vy); s.by=AIY+PH+BR;
        s.aScore++; setHud(h=>({...h,aScore:s.aScore}));
      }
      if (s.by>H+BR) {
        s.lives--; setHud(h=>({...h,lives:s.lives}));
        if (s.lives<=0) { s.gameOver=true; setHud(h=>({...h,gameOver:true})); return; }
        s.bx=W/2; s.by=H/2; s.vx=2.5*(Math.random()>.5?1:-1); s.vy=4;
      } else if (s.by<-BR) { s.bx=W/2; s.by=H/2; s.vy=4; }
    }
    ctx.fillStyle="#0d1117"; ctx.fillRect(0,0,W,H);
    ctx.strokeStyle="rgba(255,255,255,0.12)"; ctx.setLineDash([8,8]); ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(0,H/2); ctx.lineTo(W,H/2); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle="#f59e0b"; ctx.beginPath(); ctx.roundRect(s.px,PLY,PW,PH,6); ctx.fill();
    ctx.fillStyle="#ef4444"; ctx.beginPath(); ctx.roundRect(s.ax,AIY,PW,PH,6); ctx.fill();
    const grad=ctx.createRadialGradient(s.bx-2,s.by-2,1,s.bx,s.by,BR);
    grad.addColorStop(0,"#fff"); grad.addColorStop(1,"#93c5fd");
    ctx.fillStyle=grad; ctx.beginPath(); ctx.arc(s.bx,s.by,BR,0,Math.PI*2); ctx.fill();
    ctx.textAlign="center"; ctx.fillStyle="rgba(255,255,255,0.7)"; ctx.font="bold 22px sans-serif";
    ctx.fillText(`${s.aScore}`, W/2, H/2-12);
    ctx.fillText(`${s.pScore}`, W/2, H/2+30);
    ctx.fillStyle="#ef4444"; ctx.font="11px sans-serif"; ctx.textAlign="left"; ctx.fillText("AI",8,32);
    if (s.gameOver) {
      ctx.fillStyle="rgba(0,0,0,0.75)"; ctx.fillRect(0,0,W,H);
      ctx.textAlign="center";
      ctx.fillStyle="#ef4444"; ctx.font="bold 28px sans-serif"; ctx.fillText("GAME OVER", W/2,H/2-20);
      ctx.fillStyle="#fff"; ctx.font="16px sans-serif";
      ctx.fillText(`You: ${s.pScore}  |  AI: ${s.aScore}`, W/2, H/2+20);
    }
    if (!s.gameOver) s.rafId=requestAnimationFrame(loop);
  }

  function start() {
    const s = st.current;
    Object.assign(s, {px:W/2-PW/2, ax:W/2-PW/2, bx:W/2, by:H/2, vx:2.5, vy:4,
      pScore:0, aScore:0, lives:3, gameOver:false, started:true});
    setHud({pScore:0, aScore:0, lives:3, started:true, gameOver:false});
    if (s.rafId) cancelAnimationFrame(s.rafId);
    s.rafId=requestAnimationFrame(loop);
  }

  useEffect(() => {
    const ok=(e:KeyboardEvent)=>{ const d=e.type==="keydown"; const s=st.current;
      if(e.key==="ArrowLeft") s.leftDown=d; if(e.key==="ArrowRight") s.rightDown=d; };
    window.addEventListener("keydown",ok); window.addEventListener("keyup",ok);
    return ()=>{ window.removeEventListener("keydown",ok); window.removeEventListener("keyup",ok);
      cancelAnimationFrame(st.current.rafId); };
  }, []);

  const btn="select-none flex-1 py-5 rounded-xl text-2xl bg-white/8 border border-white/15 active:bg-white/20 transition-all touch-none";
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex gap-6 text-sm">
        <span className="text-white/50">Score: <b className="text-primary">{hud.pScore}</b></span>
        <span className="text-white/50">Lives: <b className="text-red-400">{"❤️".repeat(Math.max(0,hud.lives))}</b></span>
        <span className="text-white/50">AI: <b className="text-red-400">{hud.aScore}</b></span>
      </div>
      <canvas ref={canvasRef} width={W} height={H} className="rounded-2xl border border-white/10 touch-none" style={{maxWidth:"100%"}} />
      {(!hud.started||hud.gameOver) ? (
        <button onClick={start} className="flex items-center gap-2 px-8 py-3 bg-primary text-black rounded-xl font-bold text-base active:scale-95 transition-all">
          {hud.gameOver ? <><RotateCcw className="w-4 h-4"/>Retry</> : <><Play className="w-4 h-4"/>Start!</>}
        </button>
      ) : (
        <div className="flex gap-2 w-full max-w-xs">
          <button className={btn} onPointerDown={()=>st.current.leftDown=true} onPointerUp={()=>st.current.leftDown=false} onPointerLeave={()=>st.current.leftDown=false}>◀</button>
          <button className={btn} onPointerDown={()=>st.current.rightDown=true} onPointerUp={()=>st.current.rightDown=false} onPointerLeave={()=>st.current.rightDown=false}>▶</button>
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

// ── Sliding Puzzle (8-puzzle 3×3) ─────────────────────────────────────────────
function shuffle8(): number[] {
  const t = [1,2,3,4,5,6,7,8,0];
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  // ensure solvable (count inversions; if odd, swap last two non-zero tiles)
  let inv = 0;
  for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) if (t[i] && t[j] && t[i] > t[j]) inv++;
  if (inv % 2 !== 0) { const a = t[6] === 0 ? 7 : 6; const b = a === 6 ? 7 : 6; [t[a], t[b]] = [t[b], t[a]]; }
  return t;
}

function SlidingPuzzle() {
  const [tiles, setTiles] = useState<number[]>(shuffle8);
  const [moves, setMoves] = useState(0);
  const solved = tiles.join("") === "123456780";

  function tap(i: number) {
    if (solved) return;
    const blank = tiles.indexOf(0);
    const adj = [i - 3, i + 3, i - 1, i + 1];
    const okH = (n: number) => Math.floor(n / 3) === Math.floor(i / 3);
    if (!adj.includes(blank)) return;
    if (Math.abs(blank - i) === 1 && !okH(blank)) return;
    const nt = [...tiles]; [nt[blank], nt[i]] = [nt[i], nt[blank]];
    setTiles(nt); setMoves(m => m + 1);
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <p className="text-white/50 text-sm">Moves: <b className="text-white">{moves}</b></p>
      <div className="grid grid-cols-3 gap-2">
        {tiles.map((v, i) => (
          <button key={i} onClick={() => tap(i)} className={cn(
            "w-20 h-20 rounded-xl border text-2xl font-black transition-all select-none",
            v === 0
              ? "bg-white/3 border-white/6 cursor-default"
              : solved
              ? "bg-emerald-500/20 border-emerald-500/40 text-white active:scale-95"
              : "bg-white/8 border-white/15 text-white hover:bg-white/12 active:scale-95"
          )}>{v !== 0 ? v : ""}</button>
        ))}
      </div>
      {solved
        ? <div className="text-center space-y-3"><p className="text-primary font-bold text-lg">🎉 Solved in {moves} moves!</p><button onClick={() => { setTiles(shuffle8()); setMoves(0); }} className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm"><RotateCcw className="w-4 h-4" /> New Game</button></div>
        : <button onClick={() => { setTiles(shuffle8()); setMoves(0); }} className="text-white/30 text-xs hover:text-white/50 transition-colors">Shuffle</button>
      }
    </div>
  );
}

// ── Color Flood ───────────────────────────────────────────────────────────────
const CF_COLORS = ["#EF4444","#3B82F6","#22C55E","#FBBF24","#A855F7","#F97316"];
const CF_SIZE = 6;
const MAX_FLOOD = 22;

function makeFloodGrid(): number[][] {
  return Array.from({ length: CF_SIZE }, () => Array.from({ length: CF_SIZE }, () => Math.floor(Math.random() * CF_COLORS.length)));
}

function floodFill(grid: number[][], color: number): number[][] {
  const ng = grid.map(r => [...r]);
  const start = ng[0][0];
  if (start === color) return ng;
  const q: [number, number][] = [[0, 0]];
  const visited = new Set<string>();
  while (q.length) {
    const [r, c] = q.shift()!;
    const key = `${r},${c}`;
    if (visited.has(key) || r < 0 || r >= CF_SIZE || c < 0 || c >= CF_SIZE || ng[r][c] !== start) continue;
    visited.add(key);
    ng[r][c] = color;
    q.push([r-1,c],[r+1,c],[r,c-1],[r,c+1]);
  }
  return ng;
}

function ColorFlood() {
  const [grid, setGrid] = useState<number[][]>(makeFloodGrid);
  const [moves, setMoves] = useState(0);
  const won = grid.every(r => r.every(c => c === grid[0][0]));

  function pick(color: number) {
    if (won || moves >= MAX_FLOOD) return;
    setGrid(g => floodFill(g, color));
    setMoves(m => m + 1);
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex gap-4 text-sm text-white/50">
        <span>Moves: <b className="text-white">{moves}</b>/{MAX_FLOOD}</span>
      </div>
      <div className="border border-white/10 rounded-xl overflow-hidden" style={{ display: "grid", gridTemplateColumns: `repeat(${CF_SIZE}, 1fr)`, gap: 2, padding: 2, background: "rgba(255,255,255,0.05)" }}>
        {grid.map((row, r) => row.map((col, c) => (
          <div key={`${r}-${c}`} className="w-10 h-10 rounded-md transition-colors duration-150" style={{ background: CF_COLORS[col] }} />
        )))}
      </div>
      <div className="flex gap-2">
        {CF_COLORS.map((color, i) => (
          <button key={i} onClick={() => pick(i)} className="w-10 h-10 rounded-xl border-2 border-white/20 hover:scale-110 active:scale-95 transition-transform" style={{ background: color }} />
        ))}
      </div>
      {won && <div className="text-center space-y-3"><p className="text-primary font-bold">🎉 Flooded in {moves} moves!</p><button onClick={() => { setGrid(makeFloodGrid()); setMoves(0); }} className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm"><RotateCcw className="w-4 h-4" /> New Game</button></div>}
      {!won && moves >= MAX_FLOOD && <div className="text-center space-y-3"><p className="text-red-400 font-bold">Out of moves 😔</p><button onClick={() => { setGrid(makeFloodGrid()); setMoves(0); }} className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm"><RotateCcw className="w-4 h-4" /> Try Again</button></div>}
    </div>
  );
}

// ── Dice Poker (Yahtzee-lite) ─────────────────────────────────────────────────
function rollDie() { return Math.floor(Math.random() * 6) + 1; }
const DIE_FACE = ["","⚀","⚁","⚂","⚃","⚄","⚅"];

type Hand = "Yahtzee!" | "Four of a Kind" | "Full House" | "Three of a Kind" | "Two Pair" | "One Pair" | "High Card";

function scoreHand(dice: number[]): { hand: Hand; pts: number } {
  const counts: Record<number, number> = {};
  dice.forEach(d => counts[d] = (counts[d] ?? 0) + 1);
  const vals = Object.values(counts).sort((a, b) => b - a);
  if (vals[0] === 5) return { hand: "Yahtzee!", pts: 500 };
  if (vals[0] === 4) return { hand: "Four of a Kind", pts: 200 };
  if (vals[0] === 3 && vals[1] === 2) return { hand: "Full House", pts: 150 };
  if (vals[0] === 3) return { hand: "Three of a Kind", pts: 100 };
  if (vals[0] === 2 && vals[1] === 2) return { hand: "Two Pair", pts: 50 };
  if (vals[0] === 2) return { hand: "One Pair", pts: 20 };
  return { hand: "High Card", pts: 5 };
}

function DicePoker() {
  const [dice, setDice] = useState(() => Array.from({ length: 5 }, rollDie));
  const [held, setHeld] = useState<boolean[]>(Array(5).fill(false));
  const [rolls, setRolls] = useState(0);
  const [total, setTotal] = useState(0);
  const [rounds, setRounds] = useState(0);
  const [result, setResult] = useState<{ hand: Hand; pts: number } | null>(null);

  const MAX_ROUNDS = 5;
  const done = rounds >= MAX_ROUNDS;

  function roll() {
    if (rolls >= 3 || done) return;
    const nd = dice.map((d, i) => held[i] ? d : rollDie());
    setDice(nd);
    const nr = rolls + 1;
    setRolls(nr);
    if (nr === 3) {
      const r = scoreHand(nd);
      setResult(r);
    }
  }

  function bank() {
    if (!result || done) return;
    setTotal(t => t + result.pts);
    setRounds(r => r + 1);
    if (rounds + 1 < MAX_ROUNDS) { setDice(Array.from({ length: 5 }, rollDie)); setHeld(Array(5).fill(false)); setRolls(0); setResult(null); }
  }

  function toggleHold(i: number) {
    if (rolls === 0 || rolls === 3) return;
    setHeld(h => h.map((v, j) => j === i ? !v : v));
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex gap-6 text-sm text-center">
        <div><p className="text-white/35 text-[10px] uppercase tracking-wider">Total</p><p className="text-white font-black text-2xl">{total}</p></div>
        <div><p className="text-white/35 text-[10px] uppercase tracking-wider">Round</p><p className="text-white font-black text-2xl">{Math.min(rounds + 1, MAX_ROUNDS)}/{MAX_ROUNDS}</p></div>
        <div><p className="text-white/35 text-[10px] uppercase tracking-wider">Rolls</p><p className="text-white font-black text-2xl">{rolls}/3</p></div>
      </div>
      <div className="flex gap-3">
        {dice.map((d, i) => (
          <button key={i} onClick={() => toggleHold(i)} className={cn(
            "w-14 h-14 rounded-xl border text-3xl transition-all select-none",
            held[i] ? "bg-primary/20 border-primary/60 scale-105" : "bg-white/6 border-white/12 hover:bg-white/12 active:scale-95"
          )}>{DIE_FACE[d]}</button>
        ))}
      </div>
      {rolls > 0 && rolls < 3 && <p className="text-white/30 text-xs">Tap dice to hold them</p>}
      {result && (
        <div className="text-center space-y-3">
          <p className="text-primary font-bold text-lg">{result.hand} <span className="text-white/60 text-sm">+{result.pts} pts</span></p>
          <button onClick={bank} className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm">
            {done || rounds + 1 >= MAX_ROUNDS ? "Finish" : "Bank & Next Round"}
          </button>
        </div>
      )}
      {!result && !done && (
        <button onClick={roll} disabled={rolls >= 3} className="px-6 py-3 bg-primary text-black rounded-xl font-bold text-sm disabled:opacity-40 active:scale-95 transition-all">
          {rolls === 0 ? "Roll Dice" : `Re-roll (${3 - rolls} left)`}
        </button>
      )}
      {done && (
        <div className="text-center space-y-3">
          <p className="text-white font-bold text-xl">Final Score: {total}</p>
          <button onClick={() => { setDice(Array.from({length:5},rollDie)); setHeld(Array(5).fill(false)); setRolls(0); setTotal(0); setRounds(0); setResult(null); }}
            className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm">
            <RotateCcw className="w-4 h-4" /> Play Again
          </button>
        </div>
      )}
    </div>
  );
}

// ── Emoji Quiz (Guess Bollywood movie) ────────────────────────────────────────
const EMOJI_Q = [
  { emojis: "💃🕺❤️",   answer: "DDLJ",        hint: "Dilwale Dulhania Le Jayenge" },
  { emojis: "👊🔥🕶️",   answer: "PATHAAN",     hint: "Shah Rukh Khan action thriller" },
  { emojis: "🐅🏕️🌿",   answer: "RRR",         hint: "Indian epic action drama" },
  { emojis: "🚢❄️💏",   answer: "TITANIC",     hint: "DiCaprio on a sinking ship" },
  { emojis: "🦁👑🌍",   answer: "LION KING",   hint: "Disney animated classic" },
  { emojis: "🕷️🏙️🤸",  answer: "SPIDER-MAN",  hint: "Friendly neighbourhood hero" },
  { emojis: "🏏🇮🇳🏆",  answer: "MS DHONI",    hint: "Biopic of India's captain" },
  { emojis: "👻🏠😱",   answer: "CONJURING",   hint: "Horror haunted house film" },
  { emojis: "🧙✨📖",   answer: "HARRY POTTER",hint: "Wizarding school adventure" },
  { emojis: "🤖🌎💥",   answer: "TERMINATOR",  hint: "I'll be back" },
];

function EmojiQuiz() {
  const [idx, setIdx] = useState(0);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<""| "correct" | "wrong">("");
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  function check() {
    if (!input.trim()) return;
    const ok = input.trim().toUpperCase().replace(/[^A-Z0-9 ]/g,"") === EMOJI_Q[idx].answer;
    setFeedback(ok ? "correct" : "wrong");
    if (ok) setScore(s => s + 1);
    setTimeout(() => {
      setFeedback("");
      setInput("");
      if (idx + 1 >= EMOJI_Q.length) setDone(true);
      else setIdx(i => i + 1);
    }, 1000);
  }

  if (done) return (
    <div className="text-center space-y-4">
      <p className="text-4xl">🎬</p>
      <p className="text-white font-black text-2xl">{score}/{EMOJI_Q.length}</p>
      <p className="text-white/50 text-sm">{score >= 8 ? "Bollywood Expert!" : score >= 5 ? "Good Effort!" : "Keep Watching Films!"}</p>
      <button onClick={() => { setIdx(0); setScore(0); setInput(""); setDone(false); setFeedback(""); }}
        className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm mx-auto">
        <RotateCcw className="w-4 h-4" /> Play Again
      </button>
    </div>
  );

  const q = EMOJI_Q[idx];
  return (
    <div className="flex flex-col gap-5 w-full max-w-xs mx-auto">
      <div className="flex justify-between text-xs text-white/40">
        <span>Q {idx + 1}/{EMOJI_Q.length}</span><span>Score: {score}</span>
      </div>
      <div className="text-center py-4 bg-white/4 rounded-2xl border border-white/8">
        <p className="text-5xl mb-2">{q.emojis}</p>
        <p className="text-white/25 text-xs">{q.hint}</p>
      </div>
      <div className={cn("flex gap-2", feedback === "correct" && "opacity-0 pointer-events-none")}>
        <input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === "Enter" && check()}
          placeholder="Movie / show name…"
          className={cn("flex-1 bg-white/6 border rounded-xl px-4 py-2.5 text-white placeholder-white/30 text-sm outline-none",
            feedback === "wrong" ? "border-red-500/60" : "border-white/12 focus:border-primary/50")} />
        <button onClick={check} className="px-4 py-2.5 bg-primary text-black rounded-xl font-bold text-sm">Go</button>
      </div>
      {feedback === "correct" && <p className="text-center text-emerald-400 font-bold animate-bounce">✅ Correct!</p>}
      {feedback === "wrong" && <p className="text-center text-red-400 text-sm">❌ It was: <b>{q.answer}</b></p>}
    </div>
  );
}

// ── Flag Quiz ─────────────────────────────────────────────────────────────────
const FLAGS = [
  { flag:"🇵🇰", name:"Pakistan",      opts:["India","Pakistan","Bangladesh","Nepal"] },
  { flag:"🇮🇳", name:"India",         opts:["Pakistan","Sri Lanka","India","Bhutan"] },
  { flag:"🇺🇸", name:"United States", opts:["Canada","UK","United States","Australia"] },
  { flag:"🇯🇵", name:"Japan",         opts:["China","South Korea","Japan","Vietnam"] },
  { flag:"🇧🇷", name:"Brazil",        opts:["Argentina","Brazil","Colombia","Chile"] },
  { flag:"🇫🇷", name:"France",        opts:["Germany","France","Italy","Spain"] },
  { flag:"🇸🇦", name:"Saudi Arabia",  opts:["UAE","Iran","Saudi Arabia","Kuwait"] },
  { flag:"🇨🇳", name:"China",         opts:["Japan","China","Taiwan","South Korea"] },
  { flag:"🇬🇧", name:"United Kingdom",opts:["Ireland","United Kingdom","Scotland","Australia"] },
  { flag:"🇹🇷", name:"Turkey",        opts:["Greece","Turkey","Azerbaijan","Egypt"] },
];

function FlagQuiz() {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);

  function pick(opt: string) {
    if (picked) return;
    setPicked(opt);
    if (opt === FLAGS[idx].name) setScore(s => s + 1);
    setTimeout(() => {
      setPicked(null);
      if (idx + 1 >= FLAGS.length) setDone(true);
      else setIdx(i => i + 1);
    }, 900);
  }

  if (done) return (
    <div className="text-center space-y-4">
      <p className="text-4xl">🌍</p>
      <p className="text-white font-black text-2xl">{score}/{FLAGS.length}</p>
      <p className="text-white/50 text-sm">{score >= 9 ? "Geography Master!" : score >= 6 ? "World Traveller!" : "Time to explore the globe!"}</p>
      <button onClick={() => { setIdx(0); setScore(0); setPicked(null); setDone(false); }} className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm mx-auto"><RotateCcw className="w-4 h-4" /> Play Again</button>
    </div>
  );

  const q = FLAGS[idx];
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex justify-between w-full max-w-xs text-xs text-white/40">
        <span>Q {idx + 1}/{FLAGS.length}</span><span>Score: {score}</span>
      </div>
      <div className="text-8xl py-4">{q.flag}</div>
      <div className="grid grid-cols-2 gap-2 w-full max-w-xs">
        {q.opts.map(opt => {
          const isCorrect = opt === q.name;
          const isPicked = picked === opt;
          return (
            <button key={opt} onClick={() => pick(opt)} className={cn(
              "py-3 px-4 rounded-xl border text-sm font-semibold transition-all",
              !picked ? "bg-white/6 border-white/12 text-white hover:bg-white/12 active:scale-95"
                : isCorrect ? "bg-emerald-500/25 border-emerald-500/50 text-emerald-300"
                : isPicked ? "bg-red-500/25 border-red-500/50 text-red-300"
                : "bg-white/3 border-white/8 text-white/40"
            )}>{opt}</button>
          );
        })}
      </div>
    </div>
  );
}

// ── Typing Sprint ─────────────────────────────────────────────────────────────
const PHRASES = [
  "The quick brown fox jumps over the lazy dog",
  "Pakistan zindabad and long live cricket",
  "Life is like a box of chocolates",
  "To be or not to be that is the question",
  "All that glitters is not gold",
];

function TypingSprint() {
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [input, setInput] = useState("");
  const [start, setStart] = useState<number | null>(null);
  const [results, setResults] = useState<{ wpm: number; acc: number }[]>([]);
  const [done, setDone] = useState(false);
  const phrase = PHRASES[phraseIdx];

  function onType(val: string) {
    if (!start) setStart(Date.now());
    setInput(val);
    if (val === phrase) {
      const elapsed = (Date.now() - (start ?? Date.now())) / 1000 / 60;
      const wpm = Math.round(phrase.split(" ").length / elapsed);
      const correct = [...val].filter((c, i) => c === phrase[i]).length;
      const acc = Math.round((correct / phrase.length) * 100);
      setResults(r => [...r, { wpm, acc }]);
      setTimeout(() => {
        setInput(""); setStart(null);
        if (phraseIdx + 1 >= PHRASES.length) setDone(true);
        else setPhraseIdx(p => p + 1);
      }, 600);
    }
  }

  if (done) {
    const avgWpm = Math.round(results.reduce((s, r) => s + r.wpm, 0) / results.length);
    const avgAcc = Math.round(results.reduce((s, r) => s + r.acc, 0) / results.length);
    return (
      <div className="text-center space-y-4">
        <p className="text-4xl">⌨️</p>
        <p className="text-white font-black text-3xl">{avgWpm} <span className="text-white/40 text-lg font-normal">WPM</span></p>
        <p className="text-white/50 text-sm">Accuracy: {avgAcc}%</p>
        <button onClick={() => { setPhraseIdx(0); setInput(""); setStart(null); setResults([]); setDone(false); }} className="flex items-center gap-2 px-5 py-2.5 bg-primary text-black rounded-xl font-bold text-sm mx-auto"><RotateCcw className="w-4 h-4" /> Play Again</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 w-full max-w-xs mx-auto">
      <div className="flex justify-between text-xs text-white/40">
        <span>Phrase {phraseIdx + 1}/{PHRASES.length}</span>
        {start && <span>{Math.round((Date.now() - start) / 1000)}s</span>}
      </div>
      <div className="p-4 rounded-2xl bg-white/4 border border-white/8 text-sm leading-relaxed">
        {[...phrase].map((ch, i) => {
          const typed = input[i];
          return <span key={i} className={typed === undefined ? "text-white/40" : typed === ch ? "text-emerald-400" : "text-red-400 bg-red-500/15 rounded"}>{ch}</span>;
        })}
      </div>
      <textarea
        value={input}
        onChange={e => onType(e.target.value)}
        rows={2}
        placeholder="Start typing here…"
        className="w-full bg-white/6 border border-white/12 rounded-xl px-4 py-3 text-white placeholder-white/30 text-sm outline-none focus:border-primary/50 resize-none"
        autoFocus
      />
      <p className="text-white/25 text-xs text-center">Type the phrase above exactly as shown</p>
    </div>
  );
}

// ── Wordle ─────────────────────────────────────────────────────────────────────
const WORDLE_WORDS = ["CRANE","FLAME","GHOST","PIANO","BRAVE","CHESS","LIGHT","STONE","MUSIC","TIGER",
  "OCEAN","SMILE","NIGHT","EARTH","DANCE","BLADE","CLOUD","FROST","GRACE","SPORT"];

type WCell = { letter: string; state: "empty" | "absent" | "present" | "correct" };

function makeWordleRow(): WCell[] { return Array.from({ length: 5 }, () => ({ letter: "", state: "empty" })); }

function evalGuess(guess: string, answer: string): WCell[] {
  const result: WCell[] = guess.split("").map(l => ({ letter: l, state: "absent" as const }));
  const pool = answer.split("");
  result.forEach((c, i) => { if (c.letter === pool[i]) { c.state = "correct"; pool[i] = ""; } });
  result.forEach((c, i) => {
    if (c.state !== "correct") {
      const pi = pool.indexOf(c.letter);
      if (pi !== -1) { c.state = "present"; pool[pi] = ""; }
    }
  });
  return result;
}

function Wordle() {
  const [answer] = useState(() => WORDLE_WORDS[Math.floor(Math.random() * WORDLE_WORDS.length)]);
  const [rows, setRows] = useState<WCell[][]>([makeWordleRow()]);
  const [current, setCurrent] = useState("");
  const [gameOver, setGameOver] = useState<"won" | "lost" | null>(null);

  function submit() {
    if (current.length !== 5 || gameOver) return;
    const evaluated = evalGuess(current, answer);
    const newRows = [...rows.slice(0, -1), evaluated];
    const won = evaluated.every(c => c.state === "correct");
    const lost = !won && newRows.length === 6;
    if (!won && !lost) newRows.push(makeWordleRow());
    setRows(newRows);
    setCurrent("");
    if (won) setGameOver("won");
    else if (lost) setGameOver("lost");
  }

  function type(key: string) {
    if (gameOver) return;
    if (key === "ENTER") { submit(); return; }
    if (key === "⌫") { setCurrent(c => c.slice(0, -1)); return; }
    if (current.length < 5) setCurrent(c => c + key);
  }

  const KEYS = [["Q","W","E","R","T","Y","U","I","O","P"],["A","S","D","F","G","H","J","K","L"],["ENTER","Z","X","C","V","B","N","M","⌫"]];
  const usedKeys: Record<string, "correct"|"present"|"absent"> = {};
  rows.forEach(r => r.forEach(c => { if (c.state !== "empty" && !usedKeys[c.letter]) usedKeys[c.letter] = c.state; }));

  const displayRows = [...rows];
  while (displayRows.length < 6) displayRows.push(makeWordleRow());

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex flex-col gap-1.5">
        {displayRows.map((row, ri) => {
          const isActive = ri === rows.length - 1 && !gameOver;
          return (
            <div key={ri} className="flex gap-1.5">
              {row.map((cell, ci) => {
                const letter = isActive && ci < current.length ? current[ci] : cell.letter;
                const bg = cell.state === "correct" ? "bg-emerald-600 border-emerald-500"
                  : cell.state === "present" ? "bg-amber-600 border-amber-500"
                  : cell.state === "absent" ? "bg-white/15 border-white/20"
                  : letter ? "bg-white/8 border-white/30" : "bg-white/4 border-white/12";
                return (
                  <div key={ci} className={cn("w-11 h-11 rounded-lg border-2 flex items-center justify-center text-white font-black text-base transition-all", bg)}>
                    {letter}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {gameOver && (
        <div className="text-center space-y-1">
          {gameOver === "won" ? <p className="text-primary font-bold">🎉 You got it!</p> : <p className="text-red-400 font-bold">Answer: {answer}</p>}
          <button onClick={() => window.location.reload()} className="text-xs text-white/40 hover:text-white/60 underline">New Word</button>
        </div>
      )}

      <div className="flex flex-col gap-1 w-full max-w-xs">
        {KEYS.map((row, ri) => (
          <div key={ri} className="flex gap-1 justify-center">
            {row.map(k => {
              const st = usedKeys[k];
              return (
                <button key={k} onClick={() => type(k)} className={cn(
                  "rounded-lg py-3 font-bold text-xs transition-all active:scale-90 select-none",
                  k.length > 1 ? "px-2 flex-1 max-w-[52px]" : "w-8",
                  st === "correct" ? "bg-emerald-600 text-white"
                    : st === "present" ? "bg-amber-600 text-white"
                    : st === "absent" ? "bg-white/10 text-white/40"
                    : "bg-white/15 text-white hover:bg-white/25"
                )}>{k}</button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Game Renderer ──────────────────────────────────────────────────────────────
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
    case "racing":      return <CarRacing />;
    case "breakout":    return <BrickBreaker />;
    case "pong":        return <Pong />;
    case "tetris":      return <Suspense fallback={<GameSpinner />}><TetrisGame /></Suspense>;
    case "sliding":     return <SlidingPuzzle />;
    case "colorflood":  return <ColorFlood />;
    case "dicepoker":   return <DicePoker />;
    case "emojiquiz":   return <EmojiQuiz />;
    case "flagquiz":    return <FlagQuiz />;
    case "typingsprint":return <TypingSprint />;
    case "wordle":      return <Wordle />;
  }
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function Games() {
  const [active, setActive] = useState<GameId | null>(null);
  const gameDef = GAME_LIST.find(g => g.id === active);

  const isCanvasGame = active === "ludo" || active === "candy" || active === "flappy"
    || active === "racing" || active === "breakout" || active === "pong" || active === "tetris";

  // Lock body scroll while a game is active — prevents background page from
  // shifting under touch swipes or virtual-keyboard events.
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [active]);

  // Failsafe: always restore body scroll on unmount regardless of crash or
  // active state — prevents scroll lockout if an error boundary fires first.
  useEffect(() => {
    return () => { document.body.style.overflow = ""; };
  }, []);

  if (active) return (
    // fixed inset-0: viewport-locked surface — no document reflow can shift it.
    // overflow-hidden: child game canvases cannot scroll the outer frame.
    // z-10: sits above the normal page flow but below any modals (z-50+).
    <div
      className="fixed inset-0 z-10 bg-background text-white flex flex-col"
      style={{ contain: "strict" }}
      data-watchdog-game="1"
    >
      {/* Header — fixed height, no sticky needed inside a locked frame */}
      <div className="flex-shrink-0 bg-background/95 backdrop-blur border-b border-white/8 px-4 py-3 flex items-center gap-3">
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

      {/* Game area — fills the remaining viewport, never scrolls the outer frame.
          min-h-0 is required so flex-1 respects the fixed parent's height.
          Canvas games scroll only within this inner box if they overflow. */}
      <div
        className={cn(
          "flex-1 min-h-0 flex items-center justify-center",
          isCanvasGame ? "overflow-auto px-2 py-3" : "overflow-hidden px-4 py-4",
        )}
        style={{ willChange: "transform" }}
      >
        <div
          className={cn(isCanvasGame ? "w-full" : "w-full max-w-sm")}
          style={{ contain: "layout style" }}
        >
          <ErrorBoundary
            autoResetMs={8_000}
            fallback={(reset) => (
              <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-6 py-12">
                <div className="text-5xl">😵</div>
                <div>
                  <h3 className="text-white font-bold text-base mb-1">Game crashed</h3>
                  <p className="text-white/40 text-sm max-w-xs leading-relaxed">
                    Something went wrong inside this game. The rest of the app is fine.
                  </p>
                </div>
                <button
                  onClick={reset}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-black font-semibold text-sm active:scale-95 transition-all"
                >
                  <RotateCcw className="w-4 h-4" /> Try Again
                </button>
                <button
                  onClick={() => setActive(null)}
                  className="text-white/30 hover:text-white/60 text-sm transition-colors"
                >
                  ← Back to games
                </button>
              </div>
            )}
          >
            <GameRenderer id={active} />
          </ErrorBoundary>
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
        <p className="text-white/35 text-sm">31 instant games — play now, no download needed</p>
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
