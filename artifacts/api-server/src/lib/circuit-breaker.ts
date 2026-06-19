/**
 * Circuit Breaker — Upstream Failure Isolation
 *
 * Prevents a failing upstream (YouTube API, geo service, etc.) from
 * cascading into our server's request queue via unbounded retry loops.
 *
 * State machine:
 *   CLOSED (normal operation)
 *     → N consecutive failures → OPEN
 *
 *   OPEN (upstream assumed down — fail fast, serve cache)
 *     → after RESET_TIMEOUT ms → HALF_OPEN
 *
 *   HALF_OPEN (probe — let 1 request through)
 *     → success → CLOSED
 *     → failure → OPEN again
 *
 * At global scale, this means:
 *   - During a YouTube outage: ALL requests get an instant cache-served
 *     response (< 1 ms) instead of waiting 5 s for a timeout × N callers.
 *   - Our server bandwidth/CPU stays flat regardless of outage duration.
 *   - Automatic recovery: once upstream is healthy, circuit closes silently.
 */

import { logger } from "./logger.js";
import { alertCircuitOpen, alertCircuitRecovered } from "./alerting.js";

type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

interface CircuitOptions {
  failureThreshold: number;    // consecutive failures before OPEN
  successThreshold: number;    // consecutive successes in HALF_OPEN before CLOSED
  resetTimeoutMs:   number;    // ms to wait before HALF_OPEN probe
  name:             string;    // for logging
}

export class CircuitBreaker {
  private state:              CircuitState = "CLOSED";
  private failureCount:       number = 0;
  private successCount:       number = 0;
  private openedAt:           number | null = null;
  private readonly opts:      CircuitOptions;

  // Lifetime stats
  private totalCalls    = 0;
  private totalFailures = 0;
  private totalTrips    = 0;

  constructor(opts: Partial<CircuitOptions> & { name: string }) {
    this.opts = {
      failureThreshold: opts.failureThreshold ?? 5,
      successThreshold: opts.successThreshold ?? 2,
      resetTimeoutMs:   opts.resetTimeoutMs   ?? 30_000,
      name:             opts.name,
    };
  }

  /** Execute `fn` through the circuit breaker. */
  async call<T>(fn: () => Promise<T>): Promise<T> {
    this.totalCalls++;

    if (this.state === "OPEN") {
      const elapsed = Date.now() - (this.openedAt ?? 0);
      if (elapsed >= this.opts.resetTimeoutMs) {
        this.transitionTo("HALF_OPEN");
      } else {
        throw new CircuitOpenError(
          `Circuit [${this.opts.name}] is OPEN — failing fast. Retry in ${Math.round((this.opts.resetTimeoutMs - elapsed) / 1000)}s`,
        );
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(err);
      throw err;
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;
    if (this.state === "HALF_OPEN") {
      this.successCount++;
      if (this.successCount >= this.opts.successThreshold) {
        this.transitionTo("CLOSED");
      }
    }
  }

  private onFailure(err: unknown): void {
    this.totalFailures++;
    this.successCount = 0;
    this.failureCount++;

    if (
      this.state === "CLOSED" && this.failureCount >= this.opts.failureThreshold ||
      this.state === "HALF_OPEN"
    ) {
      this.transitionTo("OPEN");
    }
  }

  private transitionTo(next: CircuitState): void {
    const prev = this.state;
    this.state = next;

    if (next === "OPEN") {
      this.totalTrips++;
      this.openedAt     = Date.now();
      this.successCount = 0;
      logger.warn(
        { circuit: this.opts.name, failureCount: this.failureCount },
        `Circuit OPEN — upstream failures exceeded threshold`,
      );
      alertCircuitOpen(this.opts.name, this.failureCount);
    } else if (next === "HALF_OPEN") {
      logger.info({ circuit: this.opts.name }, "Circuit HALF_OPEN — probing upstream");
    } else if (next === "CLOSED") {
      this.failureCount = 0;
      this.openedAt     = null;
      logger.info({ circuit: this.opts.name }, "Circuit CLOSED — upstream recovered");
      alertCircuitRecovered(this.opts.name);
    }
  }

  get currentState(): CircuitState { return this.state; }

  stats() {
    return {
      name:         this.opts.name,
      state:        this.state,
      failureCount: this.failureCount,
      totalCalls:   this.totalCalls,
      totalFailures: this.totalFailures,
      totalTrips:   this.totalTrips,
      openedAt:     this.openedAt,
    };
  }
}

export class CircuitOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CircuitOpenError";
  }
}

// ── Singleton breakers — one per upstream service ────────────────────────────

export const youtubeBreaker = new CircuitBreaker({
  name:             "youtube-api",
  failureThreshold: 5,
  successThreshold: 2,
  resetTimeoutMs:   30_000,
});

export const geoBreaker = new CircuitBreaker({
  name:             "ip-api-geo",
  failureThreshold: 3,
  successThreshold: 1,
  resetTimeoutMs:   20_000,
});
