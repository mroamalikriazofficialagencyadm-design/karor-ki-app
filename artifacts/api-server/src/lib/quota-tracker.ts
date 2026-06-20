/**
 * YouTube Quota Tracker — Multi-Key Pool
 *
 * Manages a pool of up to 4 YouTube Data API keys (YOUTUBE_API_KEY through
 * YOUTUBE_API_KEY_4). When one key hits its 10K daily limit the pool
 * automatically rotates to the next available key and fires a webhook alert.
 *
 * Unit costs (YouTube Data API v3):
 *   search.list           = 100 units per call
 *   videos.list           =   1 unit  per call (batch up to 50 IDs)
 *   videoCategories.list  =   1 unit  per call
 *
 * Threshold alerts fire at 80 %, 90 %, and 100 % of 10,000 units.
 * All state resets at 08:00 UTC (YouTube quota reset window).
 */
import { logger } from "./logger.js";
import { fireNotification } from "./notify.js";

/** Unit cost table for quota accounting */
export const UNIT_COST = {
  SEARCH:     100,  // search.list (most expensive call)
  VIDEOS:       1,  // videos.list — cheap even when batching 50 IDs
  CATEGORIES:   1,  // videoCategories.list
} as const;

const DAILY_QUOTA  = 10_000;
const THRESHOLDS   = [80, 90, 100] as const;
const KEY_ENV_VARS = [
  "YOUTUBE_API_KEY",
  "YOUTUBE_API_KEY_2",
  "YOUTUBE_API_KEY_3",
  "YOUTUBE_API_KEY_4",
];

// ── Helpers ──────────────────────────────────────────────────────────────────

function nextResetTs(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 8, 0, 0);
}

// ── Per-key state ─────────────────────────────────────────────────────────────

interface KeyState {
  key:            string;
  label:          string;     // "Key 1", "Key 2", …
  unitsToday:     number;
  exhaustedUntil: number | null;
  lastAlertPct:   number;     // last threshold % already alerted
  dayResetAt:     number;     // Unix ms — when to reset unitsToday
}

// ── Pool class ────────────────────────────────────────────────────────────────

class QuotaPool {
  private _states: KeyState[] = [];
  private _activeIdx = 0;

  constructor() {
    this._load();
  }

  private _load(): void {
    const tomorrow = nextResetTs();
    this._states = KEY_ENV_VARS
      .map((envVar, i) => ({ value: (process.env[envVar] ?? "").trim(), label: `Key ${i + 1}` }))
      .filter(({ value }) => value.length > 0)
      .map(({ value, label }) => ({
        key:            value,
        label,
        unitsToday:     0,
        exhaustedUntil: null,
        lastAlertPct:   0,
        dayResetAt:     tomorrow,
      }));
    this._activeIdx = 0;
  }

  // ── Day-reset ──────────────────────────────────────────────────────────────

  private _resetIfNewDay(s: KeyState): void {
    if (Date.now() < s.dayResetAt) return;
    s.unitsToday   = 0;
    s.lastAlertPct = 0;
    s.dayResetAt   = nextResetTs();
    if (s.exhaustedUntil && Date.now() >= s.exhaustedUntil) s.exhaustedUntil = null;
  }

  private _isExhausted(s: KeyState): boolean {
    this._resetIfNewDay(s);
    if (!s.exhaustedUntil) return false;
    if (Date.now() >= s.exhaustedUntil) { s.exhaustedUntil = null; return false; }
    return true;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  get isConfigured(): boolean { return this._states.length > 0; }

  /** Active (non-exhausted) key value, or null if all are exhausted */
  activeKey(): string | null {
    if (!this._states.length) return null;
    for (let i = 0; i < this._states.length; i++) {
      const idx = (this._activeIdx + i) % this._states.length;
      if (!this._isExhausted(this._states[idx]!)) {
        this._activeIdx = idx;
        return this._states[idx]!.key;
      }
    }
    return null;
  }

  /** True when `activeKey()` will return a key */
  canMakeRequests(): boolean { return this.activeKey() !== null; }

  /** Mark a key as exhausted (on 403 quotaExceeded) and rotate to the next */
  markExhausted(key: string): void {
    const s = this._states.find(k => k.key === key);
    if (!s) return;

    s.exhaustedUntil = nextResetTs();
    s.unitsToday     = DAILY_QUOTA; // treat as fully used for UI display

    logger.warn(
      { label: s.label, resetsAt: new Date(s.exhaustedUntil).toISOString() },
      "youtube-quota: key exhausted — rotating to next",
    );

    // Notify admin dashboard
    const remaining = this._states.filter(k => !this._isExhausted(k)).length;
    void fireNotification(
      "system",
      `🔑 YouTube ${s.label} Exhausted — rotating keys`,
      `${s.label} hit the 10,000-unit daily limit. ${remaining} key(s) still available. ` +
        `Quota resets at ${new Date(s.exhaustedUntil).toUTCString()}.`,
      { label: s.label, remaining },
    );

    // Advance active index to next non-exhausted key
    for (let i = 1; i <= this._states.length; i++) {
      const idx = (this._activeIdx + i) % this._states.length;
      if (!this._isExhausted(this._states[idx]!)) {
        this._activeIdx = idx;
        logger.info({ newActive: this._states[idx]!.label }, "youtube-quota: rotated to next key");
        return;
      }
    }
    logger.error("youtube-quota: ALL keys exhausted — falling back to DB content");
  }

  /** Record unit consumption for a key and fire threshold alerts */
  trackUnits(key: string, units: number): void {
    const s = this._states.find(k => k.key === key);
    if (!s) return;
    this._resetIfNewDay(s);
    s.unitsToday += units;

    const pct = Math.round((s.unitsToday / DAILY_QUOTA) * 100);
    for (const threshold of THRESHOLDS) {
      if (pct >= threshold && s.lastAlertPct < threshold) {
        s.lastAlertPct = threshold;
        this._fireThresholdAlert(s, threshold);
        break; // fire one threshold at a time
      }
    }
  }

  private _fireThresholdAlert(s: KeyState, threshold: number): void {
    const emoji   = threshold === 100 ? "🚨" : "⚠️";
    const message = `${s.label} has used ${s.unitsToday.toLocaleString()} / ${DAILY_QUOTA.toLocaleString()} units today (${threshold}% threshold). ` +
      (threshold === 100
        ? "Automatic key rotation activated — next key is now active."
        : `Quota resets at 08:00 UTC. Consider enabling a 2nd API key.`);

    logger.warn({ label: s.label, unitsToday: s.unitsToday, threshold }, `youtube-quota: ${threshold}% threshold hit`);

    void fireNotification("system", `${emoji} YouTube ${s.label}: ${threshold}% Quota`, message, {
      label: s.label, unitsToday: s.unitsToday, threshold,
    });

    // Lazy import alerting to avoid circular deps
    void import("./alerting.js").then(({ fireAlert }: { fireAlert: (opts: {
      level: string; key: string; title: string; message: string;
      fields?: Record<string, unknown>;
    }) => void }) => {
      fireAlert({
        level:   threshold === 100 ? "CRITICAL" : threshold >= 90 ? "WARNING" : "INFO",
        key:     `youtube-quota:${s.label}:${threshold}`,
        title:   `YouTube ${s.label}: ${threshold}% Quota Used`,
        message,
        fields: {
          Key:          s.label,
          "Units Used": s.unitsToday,
          "Threshold":  `${threshold}%`,
          "Resets At":  new Date(s.dayResetAt).toISOString(),
          "Keys Left":  this._states.filter(k => !this._isExhausted(k)).length,
        },
      });
    });
  }

  /** Full status snapshot for the admin API */
  getStatus(): {
    keys: Array<{
      label: string; unitsToday: number; pct: number;
      exhausted: boolean; resetsAt: string | null;
    }>;
    activeKeyLabel: string | null;
    totalKeys:      number;
    availableKeys:  number;
    allExhausted:   boolean;
    dailyQuota:     number;
    totalUnitsToday: number;
    resetsAt:        string;
  } {
    this._states.forEach(s => this._resetIfNewDay(s));
    const active       = this.activeKey();
    const activeState  = this._states.find(s => s.key === active);
    const availableKeys = this._states.filter(s => !this._isExhausted(s)).length;

    return {
      keys: this._states.map(s => ({
        label:      s.label,
        unitsToday: s.unitsToday,
        pct:        Math.min(100, Math.round((s.unitsToday / DAILY_QUOTA) * 100)),
        exhausted:  this._isExhausted(s),
        resetsAt:   s.exhaustedUntil ? new Date(s.exhaustedUntil).toISOString() : null,
      })),
      activeKeyLabel:  activeState?.label ?? null,
      totalKeys:       this._states.length,
      availableKeys,
      allExhausted:    !active,
      dailyQuota:      DAILY_QUOTA,
      totalUnitsToday: this._states.reduce((s, k) => s + k.unitsToday, 0),
      resetsAt:        new Date(nextResetTs()).toISOString(),
    };
  }
}

/** Singleton quota pool — import this everywhere in youtube.ts */
export const KEY_POOL = new QuotaPool();
