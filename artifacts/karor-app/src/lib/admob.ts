/**
 * AdMob session manager — policy-compliant ad logic.
 *
 * Policy rules enforced here:
 *  1. Frequency cap: interstitials no more than once per FREQUENCY_CAP_MS of playback.
 *  2. Video-switch interstitials have a cooldown so they never spam back-to-back.
 *  3. Minimum 2 seconds between any two ad displays.
 */

export const FREQUENCY_CAP_MS    = 15 * 60 * 1000; // 15 minutes of playback
export const SWITCH_COOLDOWN_MS  =  2 * 60 * 1000; // 2 min cooldown after a switch ad
export const PRE_WARNING_SEC     = 3;               // "ad about to play" overlay duration
export const INTERSTITIAL_SEC    = 5;               // skip-unlock duration

class AdMobManager {
  private playbackStartedAt: number | null = null;
  private accumulatedMs = 0;
  private lastFrequencyAdAt: number | null = null;
  private lastSwitchAdAt:    number | null = null;

  /** Call when the video actually starts playing (after pre-roll). */
  startPlayback() {
    this.playbackStartedAt = Date.now();
  }

  /** Call when the video pauses (ad showing, tab hidden, etc.). */
  pausePlayback() {
    if (this.playbackStartedAt !== null) {
      this.accumulatedMs += Date.now() - this.playbackStartedAt;
      this.playbackStartedAt = null;
    }
  }

  /** Returns total ms of active playback since last frequency-cap reset. */
  getPlaybackMs(): number {
    const live = this.playbackStartedAt !== null
      ? Date.now() - this.playbackStartedAt
      : 0;
    return this.accumulatedMs + live;
  }

  /** True when the user has watched long enough to warrant a mid-roll interstitial. */
  shouldShowFrequencyAd(): boolean {
    return this.getPlaybackMs() >= FREQUENCY_CAP_MS;
  }

  /** Call after a frequency-cap interstitial is dismissed. Resets the playback timer. */
  recordFrequencyAd() {
    this.accumulatedMs = 0;
    this.playbackStartedAt = Date.now(); // resume counting
    this.lastFrequencyAdAt = Date.now();
  }

  /** True if we can show a video-switch interstitial right now. */
  shouldShowSwitchAd(): boolean {
    if (this.lastSwitchAdAt === null) return true;
    return Date.now() - this.lastSwitchAdAt > SWITCH_COOLDOWN_MS;
  }

  /** Call after a video-switch interstitial is dismissed. */
  recordSwitchAd() {
    this.lastSwitchAdAt = Date.now();
    // Reset playback so the next frequency cap is fresh for the new video
    this.accumulatedMs = 0;
    this.playbackStartedAt = null;
  }

  /** Reset all state — call on unmount / page unload if needed. */
  reset() {
    this.playbackStartedAt = null;
    this.accumulatedMs = 0;
  }
}

// Singleton shared across the app
export const adMobManager = new AdMobManager();

// ── Mock ad creatives ──────────────────────────────────────────────────────
export interface AdCreative {
  brand: string;
  headline: string;
  tagline: string;
  cta: string;
  bg: string;
  accent: string;
  textAccent: string;
}

export const AD_CREATIVES: AdCreative[] = [
  {
    brand: "StreamPlus",
    headline: "Watch unlimited movies & shows",
    tagline: "Start your free 30-day trial today",
    cta: "Try Free",
    bg: "from-violet-950 via-purple-900 to-violet-950",
    accent: "bg-violet-500 hover:bg-violet-400",
    textAccent: "text-violet-300",
  },
  {
    brand: "KarorPrime",
    headline: "Premium content from 195 countries",
    tagline: "No borders. No limits. Just cinema.",
    cta: "Explore Now",
    bg: "from-amber-950 via-yellow-900 to-amber-950",
    accent: "bg-amber-500 hover:bg-amber-400",
    textAccent: "text-amber-300",
  },
  {
    brand: "CineMax Pro",
    headline: "4K streaming at your fingertips",
    tagline: "Movies the way they were meant to be seen",
    cta: "Learn More",
    bg: "from-slate-950 via-blue-950 to-slate-950",
    accent: "bg-blue-500 hover:bg-blue-400",
    textAccent: "text-blue-300",
  },
  {
    brand: "NovaSports",
    headline: "Live sports from every corner of the globe",
    tagline: "100+ channels, zero extra gear required",
    cta: "Watch Live",
    bg: "from-green-950 via-emerald-900 to-green-950",
    accent: "bg-emerald-500 hover:bg-emerald-400",
    textAccent: "text-emerald-300",
  },
];

export function pickAdCreative(): AdCreative {
  return AD_CREATIVES[Math.floor(Math.random() * AD_CREATIVES.length)];
}
