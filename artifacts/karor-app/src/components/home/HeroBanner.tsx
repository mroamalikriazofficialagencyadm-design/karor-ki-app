/**
 * HeroBanner — custom profile hero with floating social-engagement bubbles.
 *
 * Design: premium black & gold theme, inspired by the user's attached design card.
 * Floating elements:
 *   ❤️  Heart like bubble (top-left) — animated bounce
 *   🔔  Notification bell (top-right) — animated wobble
 *   😂  Laugh emoji (mid-right) — floating drift
 *   👍  Reaction counter strip (bottom of photo)
 *   📱  Mini phone video preview (bottom-right overlay)
 *
 * To replace the hero image, swap out /user_hero.jpg in your project's
 * public/ folder with your own photo named user_hero.jpg.
 */
import { motion } from "framer-motion";
import { Link } from "wouter";
import { Play, Heart } from "lucide-react";

/* ── Floating bubble variants ─────────────────────────────────────────────── */
const floatUp = {
  initial:  { y: 0, opacity: 0, scale: 0.6 },
  animate:  { y: [-4, 4, -4], opacity: 1, scale: 1 },
  transition: { duration: 3, repeat: Infinity, ease: "easeInOut" },
};

const wobble = {
  initial:  { rotate: 0, opacity: 0, scale: 0.6 },
  animate:  { rotate: [-8, 8, -8], opacity: 1, scale: 1 },
  transition: { duration: 2.5, repeat: Infinity, ease: "easeInOut" },
};

const popIn = {
  initial:  { scale: 0, opacity: 0 },
  animate:  { scale: 1, opacity: 1 },
};

interface HeroBannerProps {
  /** Name shown on the banner — defaults to "Karor Ki App Creator" */
  creatorName?:  string;
  /** Sub-label */
  creatorLabel?: string;
  /** CTA link destination */
  ctaHref?:      string;
}

export function HeroBanner({
  creatorName  = "Karor Ki App",
  creatorLabel = "Official Creator · Trending Now",
  ctaHref      = "/reels",
}: HeroBannerProps) {
  /* Public-dir image — reference via BASE_URL so it works under any deploy path */
  const heroSrc = `${import.meta.env.BASE_URL}user_hero.jpg`;

  return (
    <div className="relative w-full select-none overflow-visible">
      {/* ── Outer glow ring ─────────────────────────────────────────────────── */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-3xl"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(234,179,8,0.18) 0%, transparent 70%)",
        }}
      />

      {/* ── Main card ───────────────────────────────────────────────────────── */}
      <div className="relative rounded-3xl overflow-hidden border border-yellow-500/25 shadow-[0_0_80px_rgba(234,179,8,0.12)]">
        {/* Background gradient behind image */}
        <div
          className="absolute inset-0 z-0"
          style={{
            background:
              "linear-gradient(135deg, #0d0d0d 0%, #1a1400 50%, #0d0d0d 100%)",
          }}
        />

        {/* Grid content — image left, text right */}
        <div className="relative z-10 flex flex-col md:flex-row items-center gap-0 md:gap-10 px-6 sm:px-10 pt-8 pb-0 md:pb-8">
          {/* ── Left — hero photo with floating bubbles ───────────────────── */}
          <div className="relative flex-shrink-0 w-64 sm:w-72 md:w-80 lg:w-96">
            {/* ❤️ Heart like bubble — top left */}
            <motion.div
              className="absolute -top-5 -left-4 z-20 flex items-center gap-1.5 px-3 py-2 rounded-2xl text-white text-sm font-bold shadow-xl cursor-default"
              style={{
                background: "linear-gradient(135deg, #e53e3e, #c53030)",
                boxShadow: "0 4px 24px rgba(229,62,62,0.55)",
              }}
              initial={popIn.initial}
              animate={{ ...floatUp.animate, scale: 1, opacity: 1 }}
              transition={{ delay: 0.3, duration: 3, repeat: Infinity, ease: "easeInOut" }}
            >
              <Heart className="w-4 h-4 fill-white text-white" />
              <span>1</span>
              {/* Notification dot */}
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-white text-red-600 text-[9px] font-black flex items-center justify-center shadow">
                1
              </span>
            </motion.div>

            {/* 🔔 Notification bell — top right */}
            <motion.div
              className="absolute -top-6 -right-3 z-20 flex items-center gap-1.5 px-3 py-2 rounded-2xl text-white text-sm font-bold shadow-xl cursor-default"
              style={{
                background: "linear-gradient(135deg, #3182ce, #2b6cb0)",
                boxShadow: "0 4px 24px rgba(49,130,206,0.55)",
              }}
              initial={popIn.initial}
              animate={{ ...wobble.animate, scale: 1, opacity: 1 }}
              transition={{ delay: 0.6, duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
            >
              <span className="text-base leading-none">🔔</span>
              <span>1</span>
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-white text-blue-600 text-[9px] font-black flex items-center justify-center shadow">
                1
              </span>
            </motion.div>

            {/* 😂 Laugh emoji — right mid */}
            <motion.div
              className="absolute top-1/3 -right-7 z-20 text-4xl cursor-default drop-shadow-2xl"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ y: [-6, 6, -6], opacity: 1, scale: 1 }}
              transition={{ delay: 0.9, duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
            >
              😂
            </motion.div>

            {/* The actual hero photo */}
            <motion.div
              className="relative w-full rounded-2xl overflow-hidden border-2 border-yellow-500/30 shadow-[0_0_50px_rgba(234,179,8,0.2)]"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              style={{ aspectRatio: "4/5" }}
            >
              <img
                src={heroSrc}
                alt={creatorName}
                className="w-full h-full object-cover object-top"
                onError={(e) => {
                  /* Fallback to placeholder if user_hero.jpg hasn't been replaced yet */
                  (e.currentTarget as HTMLImageElement).src =
                    "https://via.placeholder.com/800x1000/111111/D4AF37?text=Your+Photo+Here";
                }}
              />
              {/* Gradient overlay at bottom */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />

              {/* ── Mini reaction counter at bottom of photo ───────────────── */}
              <div className="absolute bottom-4 left-3 right-3 flex items-center justify-between">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/70 backdrop-blur-sm border border-white/10">
                  <Heart className="w-3.5 h-3.5 fill-red-500 text-red-500" />
                  <span className="text-white text-xs font-bold tracking-wide">
                    1,278,619
                  </span>
                  <span className="text-sm leading-none">🤑</span>
                </div>
                <div className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-black/70 backdrop-blur-sm border border-white/10">
                  <span className="text-white text-xs font-mono">0:15 / 1:00</span>
                </div>
              </div>
            </motion.div>

            {/* ── Mini phone frame preview — bottom right ───────────────────── */}
            <motion.div
              className="absolute -bottom-4 -right-8 z-30 w-32 sm:w-36"
              initial={{ opacity: 0, scale: 0.7, rotate: 6 }}
              animate={{ opacity: 1, scale: 1, rotate: 3 }}
              transition={{ delay: 0.5, duration: 0.7, ease: "easeOut" }}
            >
              {/* Phone shell */}
              <div
                className="relative rounded-[18px] overflow-hidden border-2 border-white/20 shadow-[0_8px_40px_rgba(0,0,0,0.8)]"
                style={{ background: "#111" }}
              >
                <img
                  src={heroSrc}
                  alt="preview"
                  className="w-full object-cover object-top"
                  style={{ aspectRatio: "9/16" }}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src =
                      "https://via.placeholder.com/200x350/111111/D4AF37?text=%F0%9F%8E%AC";
                  }}
                />
                {/* Phone overlay controls */}
                <div className="absolute inset-0 flex flex-col justify-end p-2"
                  style={{ background: "linear-gradient(to top, rgba(0,0,0,0.8) 0%, transparent 60%)" }}>
                  {/* Progress bar */}
                  <div className="w-full h-0.5 rounded-full bg-white/20 mb-1.5">
                    <div className="h-full w-1/4 rounded-full bg-red-500" />
                    <div
                      className="w-2.5 h-2.5 rounded-full bg-white shadow border border-white/30 -mt-1"
                      style={{ marginLeft: "calc(25% - 5px)" }}
                    />
                  </div>
                  {/* Play + heart row */}
                  <div className="flex items-center justify-between">
                    <div className="w-6 h-6 rounded-full bg-white/90 flex items-center justify-center shadow">
                      <Play className="w-3 h-3 fill-black text-black ml-0.5" />
                    </div>
                    <div className="flex items-center gap-1 text-white text-[9px] font-bold">
                      <Heart className="w-2.5 h-2.5 fill-red-500 text-red-500" />
                      12453
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* ── Right — text + CTAs ──────────────────────────────────────────── */}
          <div className="flex-1 flex flex-col gap-5 pb-10 md:pb-0 text-center md:text-left mt-8 md:mt-0">
            {/* Live badge */}
            <motion.div
              className="flex items-center gap-2 justify-center md:justify-start"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 }}
            >
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold text-white"
                style={{ background: "linear-gradient(90deg, #e53e3e, #c53030)", boxShadow: "0 0 16px rgba(229,62,62,0.5)" }}>
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                LIVE NOW
              </span>
              <span className="text-yellow-400/70 text-xs font-medium">{creatorLabel}</span>
            </motion.div>

            {/* Creator name */}
            <motion.h1
              className="text-4xl sm:text-5xl lg:text-6xl font-black leading-tight"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3, duration: 0.6 }}
              style={{
                background: "linear-gradient(135deg, #FFFFFF 0%, #D4AF37 50%, #FFD700 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                backgroundClip: "text",
              }}
            >
              {creatorName}
            </motion.h1>

            {/* Description */}
            <motion.p
              className="text-white/60 text-sm sm:text-base leading-relaxed max-w-md mx-auto md:mx-0"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
            >
              Streaming safe content for 195 nations — zero NSFW, zero copyright issues.
              Trending videos, full movies, live channels and creator reels — all in one place.
            </motion.p>

            {/* ── Engagement stats row ───────────────────────────────────────── */}
            <motion.div
              className="flex items-center gap-4 justify-center md:justify-start flex-wrap"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
            >
              {[
                { emoji: "❤️",  count: "1.2M",  label: "Likes"       },
                { emoji: "👁️",  count: "8.4M",  label: "Views"       },
                { emoji: "🔔",  count: "420K",  label: "Subscribers" },
                { emoji: "🌍",  count: "195",   label: "Countries"   },
              ].map(({ emoji, count, label }) => (
                <div key={label}
                  className="flex flex-col items-center gap-0.5 px-4 py-2 rounded-2xl border border-white/8 bg-white/5 backdrop-blur-sm">
                  <span className="text-xl leading-none">{emoji}</span>
                  <span className="text-white font-bold text-sm">{count}</span>
                  <span className="text-white/40 text-[10px]">{label}</span>
                </div>
              ))}
            </motion.div>

            {/* ── CTA buttons ───────────────────────────────────────────────── */}
            <motion.div
              className="flex items-center gap-3 justify-center md:justify-start flex-wrap"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 }}
            >
              <Link href={ctaHref}>
                <button
                  className="flex items-center gap-2 px-7 py-3 rounded-2xl font-bold text-sm text-black transition-all hover:scale-105 active:scale-95"
                  style={{
                    background: "linear-gradient(135deg, #D4AF37, #FFD700, #D4AF37)",
                    boxShadow: "0 0 30px rgba(212,175,55,0.4)",
                  }}
                >
                  <Play className="w-4 h-4 fill-black" />
                  Watch Now
                </button>
              </Link>
              <Link href="/live">
                <button className="flex items-center gap-2 px-7 py-3 rounded-2xl font-bold text-sm text-white border border-white/15 bg-white/8 hover:bg-white/12 transition-all hover:scale-105 active:scale-95">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  Live TV
                </button>
              </Link>
            </motion.div>
          </div>
        </div>

        {/* ── Bottom golden shimmer line ──────────────────────────────────────── */}
        <div
          className="absolute bottom-0 left-0 right-0 h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent, rgba(212,175,55,0.6) 30%, rgba(255,215,0,0.9) 50%, rgba(212,175,55,0.6) 70%, transparent)",
          }}
        />
      </div>
    </div>
  );
}
