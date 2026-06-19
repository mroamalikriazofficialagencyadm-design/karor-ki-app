/**
 * AdMob / Ad Manager — centralised ad config + policy-compliant session logic.
 *
 * ── Ad Unit IDs ─────────────────────────────────────────────────────────────
 * These are AdMob IDs (ca-app-pub-*). They serve real ads inside native
 * Android / iOS apps built with Capacitor or React Native.
 * For web-only deployment, swap these for Google AdSense publisher IDs.
 *
 * ── Policy rules enforced here ──────────────────────────────────────────────
 *  1. Frequency cap: max 2 interstitials per 5-minute window (sliding).
 *  2. Video-switch interstitials have a 2-min cooldown between them.
 *  3. First 1 second of every interstitial is fully non-interactive.
 *  4. Pre-warning overlay (3 s, zero interaction) shown before every interstitial.
 */

// ── Publisher / App config ────────────────────────────────────────────────────

export const ADMOB_APP_ID = "ca-app-pub-4196491510867567~6665217948";

export const AD_UNITS = {
  /** App Open — shown once per session on first launch / resume  */
  APP_OPEN:    "ca-app-pub-4196491510867567/5397497608",
  /** Native Advanced — Shopping section, blends with product cards */
  NATIVE:      "ca-app-pub-4196491510867567/9411634933",
  /** Banner — Trading page (bottom, no overlap with buttons)      */
  TRADING:     "ca-app-pub-4196491510867567/4902715140",
  /** Banner — LiveTV page (bottom, above BottomNav)               */
  LIVE_TV:     "ca-app-pub-4196491510867567/6024225122",
  /** Banner — Home/YouTube section (below content tabs)           */
  YOUTUBE:     "ca-app-pub-4196491510867567/3126599040",
  /** Interstitial — Upload completion transition                  */
  UPLOAD:      "ca-app-pub-4196491510867567/1869357693",
  /** Interstitial — Reels video-switch transition                 */
  REELS:       "ca-app-pub-4196491510867567/1253943315",
  /** Rewarded Interstitial — Coins / Earn section                 */
  COINS:       "ca-app-pub-4196491510867567/2579762572",
} as const;

// ── Timing constants ──────────────────────────────────────────────────────────

export const FREQUENCY_CAP_WINDOW_MS = 5 * 60 * 1000;  // 5-minute rolling window
/** @deprecated alias kept for backward compatibility with watch.tsx */
export const FREQUENCY_CAP_MS       = FREQUENCY_CAP_WINDOW_MS;
export const FREQUENCY_CAP_MAX       = 2;               // max interstitials per window
export const SWITCH_COOLDOWN_MS      = 2 * 60 * 1000;  // 2 min between switch-ads
export const PRE_WARNING_SEC         = 3;               // "ad incoming" overlay
export const INTERSTITIAL_SEC        = 5;               // skip unlocks after N seconds
export const APP_OPEN_SEC            = 5;               // app-open skip unlock

// ── AdMob manager class ───────────────────────────────────────────────────────

class AdMobManager {
  /** Timestamps (ms) of each interstitial shown — used for the sliding window. */
  private interstitialHistory: number[] = [];
  private lastSwitchAdAt: number | null = null;

  /**
   * Purge timestamps older than the 5-minute window.
   * Called before every eligibility check.
   */
  private purgeOldHistory() {
    const cutoff = Date.now() - FREQUENCY_CAP_WINDOW_MS;
    this.interstitialHistory = this.interstitialHistory.filter(t => t > cutoff);
  }

  /**
   * Returns true if we are allowed to show an interstitial right now
   * (fewer than FREQUENCY_CAP_MAX shown in the last 5 minutes).
   */
  canShowInterstitial(): boolean {
    this.purgeOldHistory();
    return this.interstitialHistory.length < FREQUENCY_CAP_MAX;
  }

  /**
   * Returns true if a video-switch ad is allowed right now
   * (satisfies both the frequency cap AND the switch cooldown).
   */
  shouldShowSwitchAd(): boolean {
    if (!this.canShowInterstitial()) return false;
    if (this.lastSwitchAdAt === null) return true;
    return Date.now() - this.lastSwitchAdAt > SWITCH_COOLDOWN_MS;
  }

  /** Call after any interstitial (frequency-cap or switch) is dismissed. */
  recordInterstitial() {
    this.interstitialHistory.push(Date.now());
  }

  /** Call after a video-switch interstitial specifically. */
  recordSwitchAd() {
    this.recordInterstitial();
    this.lastSwitchAdAt = Date.now();
  }

  /** How many interstitials remain in the current 5-min window. */
  remainingInWindow(): number {
    this.purgeOldHistory();
    return Math.max(0, FREQUENCY_CAP_MAX - this.interstitialHistory.length);
  }

  /** Reset all state (call on unmount / logout). */
  reset() {
    this.interstitialHistory = [];
    this.lastSwitchAdAt = null;
    this._playbackStartedAt = null;
    this._accumulatedMs = 0;
  }

  // ── Backward-compat playback tracking (used by watch.tsx / reels.tsx) ──────

  private _playbackStartedAt: number | null = null;
  private _accumulatedMs = 0;

  startPlayback() {
    this._playbackStartedAt = Date.now();
  }

  pausePlayback() {
    if (this._playbackStartedAt !== null) {
      this._accumulatedMs += Date.now() - this._playbackStartedAt;
      this._playbackStartedAt = null;
    }
  }

  getPlaybackMs(): number {
    const live = this._playbackStartedAt !== null ? Date.now() - this._playbackStartedAt : 0;
    return this._accumulatedMs + live;
  }

  /** True when enough playback has elapsed to warrant a mid-roll interstitial. */
  shouldShowFrequencyAd(): boolean {
    return this.getPlaybackMs() >= FREQUENCY_CAP_WINDOW_MS && this.canShowInterstitial();
  }

  /** Call after a frequency-cap interstitial is dismissed. */
  recordFrequencyAd() {
    this.recordInterstitial();
    this._accumulatedMs = 0;
    this._playbackStartedAt = Date.now();
  }
}

export const adMobManager = new AdMobManager();

// ── Mock ad creatives (rendered while real SDK loads / in dev) ────────────────

export interface AdCreative {
  brand:      string;
  headline:   string;
  tagline:    string;
  cta:        string;
  bg:         string;     // Tailwind gradient class
  accent:     string;     // Tailwind bg class for buttons/icons
  textAccent: string;     // Tailwind text class
}

export const AD_CREATIVES: AdCreative[] = [
  {
    brand:      "StreamPlus",
    headline:   "Watch unlimited movies & shows",
    tagline:    "Start your free 30-day trial today",
    cta:        "Try Free",
    bg:         "from-violet-950 via-purple-900 to-violet-950",
    accent:     "bg-violet-500 hover:bg-violet-400",
    textAccent: "text-violet-300",
  },
  {
    brand:      "KarorPrime",
    headline:   "Premium content from 195 countries",
    tagline:    "No borders. No limits. Just cinema.",
    cta:        "Explore Now",
    bg:         "from-amber-950 via-yellow-900 to-amber-950",
    accent:     "bg-amber-500 hover:bg-amber-400",
    textAccent: "text-amber-300",
  },
  {
    brand:      "CineMax Pro",
    headline:   "4K streaming at your fingertips",
    tagline:    "Movies the way they were meant to be seen",
    cta:        "Learn More",
    bg:         "from-slate-950 via-blue-950 to-slate-950",
    accent:     "bg-blue-500 hover:bg-blue-400",
    textAccent: "text-blue-300",
  },
  {
    brand:      "NovaSports",
    headline:   "Live sports from every corner of the globe",
    tagline:    "100+ channels, zero extra gear required",
    cta:        "Watch Live",
    bg:         "from-green-950 via-emerald-900 to-green-950",
    accent:     "bg-emerald-500 hover:bg-emerald-400",
    textAccent: "text-emerald-300",
  },
  {
    brand:      "EduStream",
    headline:   "Learn anything, anywhere",
    tagline:    "10,000+ courses from world-class instructors",
    cta:        "Start Learning",
    bg:         "from-cyan-950 via-sky-900 to-cyan-950",
    accent:     "bg-cyan-500 hover:bg-cyan-400",
    textAccent: "text-cyan-300",
  },
];

export function pickAdCreative(): AdCreative {
  return AD_CREATIVES[Math.floor(Math.random() * AD_CREATIVES.length)]!;
}
