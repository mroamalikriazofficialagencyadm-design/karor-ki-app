/**
 * Request Coalescer — Thundering-Herd Prevention
 *
 * Problem: If 10,000 concurrent users request the same trending feed at the
 * exact moment the cache expires, 10,000 simultaneous calls to YouTube API
 * would fire — killing the quota and spiking latency.
 *
 * Solution: Deduplicate in-flight async operations at the Promise level.
 * If 10,000 requests arrive for the same key while one fetch is in-flight,
 * they all share the SAME Promise. Only 1 upstream call fires, all 10,000
 * receive the same resolved value when it completes.
 *
 * This is the foundational primitive for zero-cost infinite scale:
 *   - 1 user  → 1 upstream call ✓
 *   - 1M users (same resource, same moment) → still 1 upstream call ✓
 *
 * Usage:
 *   const data = await coalesce(`feed:${regionCode}`, () => youtube.getFeed(...));
 */

import { logger } from "./logger.js";

const inFlight = new Map<string, Promise<unknown>>();

// Stats for monitoring
let totalCoalesces = 0;
let totalSaved     = 0;

/**
 * Coalesce concurrent requests for `key` into a single upstream call.
 * If a request for `key` is already in-flight, the caller gets the
 * existing Promise — no new call is made.
 */
export async function coalesce<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;

  if (existing) {
    totalSaved++;
    if (totalSaved % 100 === 0) {
      logger.info({ totalSaved, totalCoalesces }, "RequestCoalescer: saved upstream calls");
    }
    return existing;
  }

  totalCoalesces++;

  const promise = fn().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, promise as Promise<unknown>);
  return promise;
}

/**
 * Number of keys currently in-flight (useful for health checks).
 */
export function inFlightCount(): number {
  return inFlight.size;
}

export function coalescerStats() {
  return {
    inFlight:       inFlight.size,
    totalCoalesces,
    totalSaved,
    savedPercent: totalCoalesces > 0
      ? `${((totalSaved / (totalCoalesces + totalSaved)) * 100).toFixed(1)}%`
      : "0%",
  };
}
