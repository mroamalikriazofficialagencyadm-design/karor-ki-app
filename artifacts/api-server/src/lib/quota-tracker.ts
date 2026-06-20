/**
 * YouTube Quota Tracker — Multi-Key Pool with 8,000-Unit Safety Buffer
 *
 * Manages a pool of up to 4 YouTube Data API keys (YOUTUBE_API_KEY through
 * YOUTUBE_API_KEY_4). The system self-imposes an 8,000-unit SAFETY_LIMIT
 * (80% of YouTube's 10,000-unit daily quota) per key:
 *
 *   • At 8,000 units → SAFETY BUFFER HIT: key is proactively soft-exhausted,
 *     traffic rotates to the next key automatically, admin is alerted.
 *   • Hard 403 from YouTube → markExhausted() handles forced rotation.
 *   • 2,000-unit buffer (8,000–10,000) is kept in reserve for background bots
 *     and retry bursts — the app never knowingly crosses it.
 *
 * Threshold alerts (relative to SAFETY_LIMIT = 8,000 units):
 *   75% of 8,000 = 6,000 units  → ⚠️  INFO alert ("approaching limit")
 *   90% of 8,000 = 7,200 units  → ⚠️  WARNING alert ("close to rotation")
 *  100% of 8,000 = 8,000 units  → 🚨 CRITICAL alert + automatic rotation
 *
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

const HARD_QUOTA   = 10_000;  // YouTube's actual daily limit
const SAFETY_LIMIT =  8_000;  // Our self-imposed ceiling — rotate BEFORE hitting YouTube's wall

/**
 * Alert thresholds as percentage of SAFETY_LIMIT.
 * 100% = 8,000 units → triggers automatic key rotation.
 */
const SAFETY_THRESHOLDS = [75, 90, 100] as const;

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
  label:          string;       // "Key 1", "Key 2", …
  unitsToday:     number;
  softExhausted:  boolean;      // true when >= SAFETY_LIMIT (proactive buffer-based pause)
  exhaustedUntil: number | null;// set on hard 403 from YouTube
  lastAlertPct:   number;       // last safety-threshold % already alerted
  dayResetAt:     number;       // Unix ms — when to reset unitsToday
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
        softExhausted:  false,
        exhaustedUntil: null,
        lastAlertPct:   0,
        dayResetAt:     tomorrow,
      }));
    this._activeIdx = 0;
  }

  // ── Day-reset ──────────────────────────────────────────────────────────────

  private _resetIfNewDay(s: KeyState): void {
    if (Date.now() < s.dayResetAt) return;
    s.unitsToday    = 0;
    s.softExhausted = false;
    s.lastAlertPct  = 0;
    s.dayResetAt    = nextResetTs();
    if (s.exhaustedUntil && Date.now() >= s.exhaustedUntil) s.exhaustedUntil = null;
  }

  private _isExhausted(s: KeyState): boolean {
    this._resetIfNewDay(s);
    // Hard 403 exhaustion
    if (s.exhaustedUntil) {
      if (Date.now() >= s.exhaustedUntil) { s.exhaustedUntil = null; }
      else return true;
    }
    // Soft buffer exhaustion (8,000-unit safety limit)
    return s.softExhausted;
  }

  // ── Proactive safety-buffer rotation ──────────────────────────────────────

  /**
   * Called when a key crosses SAFETY_LIMIT (8,000 units).
   * Marks the key as soft-exhausted and advances to the next available key.
   * This is NOT a 403 — we chose to stop using this key before YouTube stops us.
   */
  private _triggerSafetyRotation(s: KeyState): void {
    s.softExhausted = true;

    const remaining = this._states.filter(k => !this._isExhausted(k)).length;
    const resetAt   = new Date(s.dayResetAt).toUTCString();

    logger.warn(
      { label: s.label, unitsToday: s.unitsToday, safetyLimit: SAFETY_LIMIT, remaining },
      `youtube-quota: ${s.label} hit 8,000-unit safety buffer — proactive rotation`,
    );

    void fireNotification(
      "system",
      `🚨 YouTube ${s.label}: Safety Buffer Hit (8,000 units)`,
      `${s.label} reached the 8,000-unit safety limit ` +
        `(${s.unitsToday.toLocaleString()} used). ` +
        `Proactively rotating to next key — 2,000-unit emergency reserve preserved. ` +
        `${remaining} key(s) still available. Resets at ${resetAt}.`,
      { label: s.label, unitsToday: s.unitsToday, safetyLimit: SAFETY_LIMIT, remaining },
    );

    void import("./alerting.js").then(({ fireAlert }: { fireAlert: (opts: {
      level: string; key: string; title: string; message: string;
      fields?: Record<string, unknown>;
    }) => void }) => {
      fireAlert({
        level:   "CRITICAL",
        key:     `youtube-quota:${s.label}:safety-buffer`,
        title:   `🚨 YouTube ${s.label}: 8,000-Unit Safety Buffer Hit`,
        message: `${s.label} consumed ${s.unitsToday.toLocaleString()} units today. ` +
                 `Automatic key rotation activated — the 2,000-unit emergency reserve is now protected. ` +
                 `${remaining} key(s) remaining. Quota resets at ${resetAt}.`,
        fields: {
          "Key":               s.label,
          "Units Used":        s.unitsToday,
          "Safety Limit":      SAFETY_LIMIT,
          "Hard Quota":        HARD_QUOTA,
          "Reserve Protected": `${HARD_QUOTA - s.unitsToday} units`,
          "Keys Remaining":    remaining,
          "Resets At":         new Date(s.dayResetAt).toISOString(),
        },
      });
    });

    // Advance to next non-exhausted key
    for (let i = 1; i <= this._states.length; i++) {
      const idx = (this._activeIdx + i) % this._states.length;
      if (!this._isExhausted(this._states[idx]!)) {
        this._activeIdx = idx;
        logger.info(
          { newActive: this._states[idx]!.label },
          "youtube-quota: safety rotation complete",
        );
        return;
      }
    }
    logger.error("youtube-quota: ALL keys at safety limit — falling back to DB content");
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  get isConfigured(): boolean { return this._states.length > 0; }

  /** Active (non-exhausted, under safety limit) key value, or null if all are paused */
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

  /** Mark a key as hard-exhausted (on 403 quotaExceeded from YouTube) and rotate */
  markExhausted(key: string): void {
    const s = this._states.find(k => k.key === key);
    if (!s) return;

    s.exhaustedUntil = nextResetTs();
    s.softExhausted  = true;
    s.unitsToday     = HARD_QUOTA; // treat as fully used for UI display

    logger.warn(
      { label: s.label, resetsAt: new Date(s.exhaustedUntil).toISOString() },
      "youtube-quota: key hard-exhausted (403) — rotating to next",
    );

    const remaining = this._states.filter(k => !this._isExhausted(k)).length;
    void fireNotification(
      "system",
      `🔑 YouTube ${s.label} Hard-Exhausted (403)`,
      `${s.label} was rejected by YouTube (quota exceeded). ${remaining} key(s) still available. ` +
        `Quota resets at ${new Date(s.exhaustedUntil).toUTCString()}.`,
      { label: s.label, remaining },
    );

    // Advance to next non-exhausted key
    for (let i = 1; i <= this._states.length; i++) {
      const idx = (this._activeIdx + i) % this._states.length;
      if (!this._isExhausted(this._states[idx]!)) {
        this._activeIdx = idx;
        logger.info({ newActive: this._states[idx]!.label }, "youtube-quota: rotated to next key after 403");
        return;
      }
    }
    logger.error("youtube-quota: ALL keys exhausted — falling back to DB content");
  }

  /**
   * Record unit consumption for a key.
   * Fires threshold alerts (75 / 90 / 100% of safety limit) and triggers
   * proactive rotation at 100% = 8,000 units.
   */
  trackUnits(key: string, units: number): void {
    const s = this._states.find(k => k.key === key);
    if (!s) return;
    this._resetIfNewDay(s);
    s.unitsToday += units;

    // Safety-buffer threshold alerts (relative to SAFETY_LIMIT = 8,000)
    const safetyPct = Math.round((s.unitsToday / SAFETY_LIMIT) * 100);
    for (const threshold of SAFETY_THRESHOLDS) {
      if (safetyPct >= threshold && s.lastAlertPct < threshold) {
        s.lastAlertPct = threshold;
        if (threshold === 100) {
          // Hard action: proactively rotate away from this key
          this._triggerSafetyRotation(s);
        } else {
          this._fireApproachAlert(s, threshold);
        }
        break; // one alert at a time
      }
    }
  }

  /** Informational alerts before the safety limit is reached */
  private _fireApproachAlert(s: KeyState, threshold: number): void {
    const unitsAtThreshold = Math.round((SAFETY_LIMIT * threshold) / 100);
    const remaining        = SAFETY_LIMIT - s.unitsToday;
    const emoji            = threshold >= 90 ? "⚠️" : "ℹ️";
    const level            = threshold >= 90 ? "WARNING" : "INFO";

    const message = `${s.label} has used ${s.unitsToday.toLocaleString()} units ` +
      `(${threshold}% of the 8,000-unit safety buffer). ` +
      `${remaining.toLocaleString()} units remain before auto-rotation. ` +
      `Quota resets at 08:00 UTC.`;

    logger.warn(
      { label: s.label, unitsToday: s.unitsToday, safetyPct: threshold, safetyLimit: SAFETY_LIMIT },
      `youtube-quota: ${threshold}% of safety buffer used`,
    );

    void fireNotification(
      "system",
      `${emoji} YouTube ${s.label}: ${threshold}% of Safety Buffer`,
      message,
      { label: s.label, unitsToday: s.unitsToday, safetyLimit: SAFETY_LIMIT, threshold },
    );

    void import("./alerting.js").then(({ fireAlert }: { fireAlert: (opts: {
      level: string; key: string; title: string; message: string;
      fields?: Record<string, unknown>;
    }) => void }) => {
      fireAlert({
        level,
        key:     `youtube-quota:${s.label}:approach:${threshold}`,
        title:   `${emoji} YouTube ${s.label}: ${threshold}% of 8,000-Unit Safety Buffer`,
        message,
        fields: {
          "Key":              s.label,
          "Units Used":       s.unitsToday,
          "Safety Limit":     SAFETY_LIMIT,
          "Hard Quota":       HARD_QUOTA,
          "Units Remaining":  remaining,
          "At Threshold":     unitsAtThreshold,
          "Resets At":        new Date(s.dayResetAt).toISOString(),
        },
      });
    });
  }

  /** Full status snapshot for the admin API */
  getStatus(): {
    keys: Array<{
      label:         string;
      unitsToday:    number;
      pct:           number;   // % of HARD_QUOTA (10,000) — for display bar
      safetyPct:     number;   // % of SAFETY_LIMIT (8,000) — for rotation logic
      softExhausted: boolean;  // buffer-based pause
      exhausted:     boolean;  // hard 403 from YouTube
      resetsAt:      string | null;
    }>;
    activeKeyLabel:  string | null;
    totalKeys:       number;
    availableKeys:   number;
    allExhausted:    boolean;
    dailyQuota:      number;   // 10,000 — YouTube's actual limit
    safetyLimit:     number;   // 8,000 — our self-imposed ceiling
    totalUnitsToday: number;
    resetsAt:        string;
  } {
    this._states.forEach(s => this._resetIfNewDay(s));
    const active        = this.activeKey();
    const activeState   = this._states.find(s => s.key === active);
    const availableKeys = this._states.filter(s => !this._isExhausted(s)).length;

    return {
      keys: this._states.map(s => ({
        label:         s.label,
        unitsToday:    s.unitsToday,
        pct:           Math.min(100, Math.round((s.unitsToday / HARD_QUOTA)   * 100)),
        safetyPct:     Math.min(100, Math.round((s.unitsToday / SAFETY_LIMIT) * 100)),
        softExhausted: s.softExhausted,
        exhausted:     this._isExhausted(s),
        resetsAt:      s.exhaustedUntil ? new Date(s.exhaustedUntil).toISOString() : null,
      })),
      activeKeyLabel:  activeState?.label ?? null,
      totalKeys:       this._states.length,
      availableKeys,
      allExhausted:    !active,
      dailyQuota:      HARD_QUOTA,
      safetyLimit:     SAFETY_LIMIT,
      totalUnitsToday: this._states.reduce((sum, k) => sum + k.unitsToday, 0),
      resetsAt:        new Date(nextResetTs()).toISOString(),
    };
  }
}

/** Singleton quota pool — import this everywhere in youtube.ts */
export const KEY_POOL = new QuotaPool();
