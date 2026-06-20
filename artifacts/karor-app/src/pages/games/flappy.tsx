/**
 * Flappy Bird — canvas game
 * Tap / click / Space to flap. No external deps.
 */
import { useEffect, useRef, useCallback } from "react";
import { playGameSound } from "@/contexts/AudioContext";

const W = 320, H = 480;
const BIRD_X = 65, BIRD_R = 15;
const GRAVITY = 0.38, FLAP = -7.2;
const PIPE_W = 54, PIPE_GAP = 138, PIPE_SPEED = 2.4;
const GROUND_H = 42;

interface Pipe { x: number; topH: number; passed: boolean }
type Phase = "ready" | "playing" | "dead";

interface State {
  phase: Phase;
  birdY: number;
  birdVY: number;
  pipes: Pipe[];
  score: number;
  best: number;
  frame: number;
  wing: number;
}

export function Flappy() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const s = useRef<State>({
    phase: "ready", birdY: H / 2, birdVY: 0,
    pipes: [], score: 0, best: 0, frame: 0, wing: 0,
  });

  function resetToReady() {
    const st = s.current;
    st.phase = "ready"; st.birdY = H / 2; st.birdVY = 0;
    st.pipes = []; st.score = 0; st.frame = 0;
  }

  const flap = useCallback(() => {
    const st = s.current;
    if (st.phase === "dead") { resetToReady(); return; }
    if (st.phase === "ready") {
      st.phase = "playing";
      st.birdVY = FLAP;
      playGameSound('jump');
    } else {
      st.birdVY = FLAP;
      playGameSound('jump');
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;

    function spawnPipe() {
      const topH = 70 + Math.random() * (H - GROUND_H - PIPE_GAP - 80);
      s.current.pipes.push({ x: W + 10, topH, passed: false });
    }

    function drawPipe(x: number, topH: number) {
      const g = ctx.createLinearGradient(x, 0, x + PIPE_W, 0);
      g.addColorStop(0, "#1e5c13"); g.addColorStop(0.35, "#4dc030"); g.addColorStop(1, "#1e5c13");
      ctx.fillStyle = g;
      // top body
      ctx.beginPath(); ctx.roundRect(x, 0, PIPE_W, topH - 12, [0,0,4,4]); ctx.fill();
      // top cap
      ctx.fillRect(x - 5, topH - 22, PIPE_W + 10, 16);
      // bottom body
      const botY = topH + PIPE_GAP;
      ctx.beginPath(); ctx.roundRect(x, botY + 12, PIPE_W, H - botY, [4,4,0,0]); ctx.fill();
      // bottom cap
      ctx.fillRect(x - 5, botY + 6, PIPE_W + 10, 16);
    }

    function draw() {
      const st = s.current;
      ctx.clearRect(0, 0, W, H);

      // Sky
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#0d0623"); sky.addColorStop(0.7, "#1a0c35"); sky.addColorStop(1, "#0d1525");
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);

      // Stars (static decorative)
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      [30,80,120,200,260,300,50,170,240].forEach((x, i) => {
        ctx.beginPath(); ctx.arc(x, [20,50,30,15,40,80,65,25,55][i], 1.2, 0, Math.PI*2); ctx.fill();
      });

      // Pipes
      if (st.phase !== "ready") {
        st.pipes.forEach(p => drawPipe(p.x, p.topH));
      }

      // Ground
      ctx.fillStyle = "#2a5f1e"; ctx.fillRect(0, H - GROUND_H, W, GROUND_H);
      ctx.fillStyle = "#3d8c2d"; ctx.fillRect(0, H - GROUND_H, W, 8);
      // Ground pattern
      for (let gx = 0; gx < W; gx += 28) {
        ctx.fillStyle = "#4da83a"; ctx.fillRect(gx, H - GROUND_H, 14, 6);
      }

      // Bird
      const angle = Math.min(Math.max(st.birdVY * 3.5, -25), 80);
      ctx.save();
      ctx.translate(BIRD_X, st.birdY);
      ctx.rotate((angle * Math.PI) / 180);
      // Wing
      const wSin = Math.sin(st.wing * 0.35) * 5;
      const wingGrad = ctx.createRadialGradient(0,0,1,0,0,10);
      wingGrad.addColorStop(0,"#ffe066"); wingGrad.addColorStop(1,"#cc8800");
      ctx.fillStyle = wingGrad;
      ctx.beginPath(); ctx.ellipse(-4, wSin, 9, 5, -0.2, 0, Math.PI*2); ctx.fill();
      // Body
      const bodyGrad = ctx.createRadialGradient(-2,-3,2,0,0,BIRD_R+1);
      bodyGrad.addColorStop(0,"#ffe580"); bodyGrad.addColorStop(0.55,"#ffb700"); bodyGrad.addColorStop(1,"#cc8800");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath(); ctx.ellipse(0, 0, BIRD_R, BIRD_R - 2, 0, 0, Math.PI*2); ctx.fill();
      // Eye
      ctx.fillStyle = "white"; ctx.beginPath(); ctx.arc(6,-4,5,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = "#111"; ctx.beginPath(); ctx.arc(7.5,-4,2.5,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = "white"; ctx.beginPath(); ctx.arc(8.5,-5,1,0,Math.PI*2); ctx.fill();
      // Beak
      ctx.fillStyle = "#ff7700";
      ctx.beginPath(); ctx.moveTo(BIRD_R-1,-1); ctx.lineTo(BIRD_R+8,-4); ctx.lineTo(BIRD_R+8,3); ctx.closePath(); ctx.fill();
      ctx.restore();

      // Score
      if (st.phase !== "ready") {
        ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 6;
        ctx.fillStyle = "white"; ctx.font = "bold 34px sans-serif"; ctx.textAlign = "center";
        ctx.fillText(String(st.score), W / 2, 52);
        ctx.shadowBlur = 0;
      }

      // Overlays
      if (st.phase === "ready") {
        ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(0,0,W,H);
        ctx.fillStyle = "#ffcc00"; ctx.font = "bold 30px sans-serif"; ctx.textAlign = "center";
        ctx.fillText("Flappy Bird 🐦", W/2, H/2 - 45);
        ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.font = "17px sans-serif";
        ctx.fillText("Tap / Space to flap", W/2, H/2 + 5);
        if (st.best > 0) {
          ctx.fillStyle = "#ffcc00"; ctx.font = "bold 15px sans-serif";
          ctx.fillText(`Best: ${st.best}`, W/2, H/2 + 35);
        }
      } else if (st.phase === "dead") {
        ctx.fillStyle = "rgba(0,0,0,0.62)"; ctx.fillRect(0,0,W,H);
        ctx.fillStyle = "#ff4455"; ctx.font = "bold 30px sans-serif"; ctx.textAlign = "center";
        ctx.fillText("Game Over!", W/2, H/2 - 52);
        ctx.fillStyle = "white"; ctx.font = "bold 22px sans-serif";
        ctx.fillText(`Score: ${st.score}`, W/2, H/2 - 12);
        ctx.fillStyle = "#ffcc00"; ctx.font = "bold 17px sans-serif";
        ctx.fillText(`Best: ${st.best}`, W/2, H/2 + 22);
        ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.font = "15px sans-serif";
        ctx.fillText("Tap to play again", W/2, H/2 + 58);
      }
    }

    function update() {
      const st = s.current;
      if (st.phase !== "playing") return;
      st.frame++; st.wing++;
      st.birdVY += GRAVITY;
      st.birdY += st.birdVY;

      // Spawn pipes every 95 frames
      if (st.frame === 60 || (st.frame > 60 && (st.frame - 60) % 95 === 0)) spawnPipe();

      // Move + cull pipes
      st.pipes = st.pipes.filter(p => p.x > -PIPE_W - 15);
      for (const p of st.pipes) {
        p.x -= PIPE_SPEED;
        if (!p.passed && p.x + PIPE_W < BIRD_X - BIRD_R) {
          p.passed = true; st.score++; st.best = Math.max(st.best, st.score);
          playGameSound('score');
        }
      }

      // Ground / ceiling
      if (st.birdY + BIRD_R > H - GROUND_H || st.birdY - BIRD_R < 0) {
        st.phase = "dead"; playGameSound('die'); return;
      }

      // Pipe collision
      for (const p of st.pipes) {
        if (BIRD_X + BIRD_R - 3 > p.x + 4 && BIRD_X - BIRD_R + 3 < p.x + PIPE_W - 4) {
          if (st.birdY - BIRD_R + 4 < p.topH - 10 || st.birdY + BIRD_R - 4 > p.topH + PIPE_GAP + 10) {
            st.phase = "dead"; playGameSound('die'); return;
          }
        }
      }
    }

    function loop() { update(); draw(); raf = requestAnimationFrame(loop); }
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current!;
    function onTap(e: Event) { e.preventDefault(); flap(); }
    function onKey(e: KeyboardEvent) {
      if (e.code === "Space" || e.code === "ArrowUp") { e.preventDefault(); flap(); }
    }
    canvas.addEventListener("click", onTap);
    canvas.addEventListener("touchstart", onTap, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      canvas.removeEventListener("click", onTap);
      canvas.removeEventListener("touchstart", onTap);
      window.removeEventListener("keydown", onKey);
    };
  }, [flap]);

  return (
    <canvas
      ref={canvasRef}
      width={W} height={H}
      className="rounded-2xl border border-white/10 cursor-pointer touch-none"
      style={{ maxWidth: "100%", height: "auto" }}
    />
  );
}
