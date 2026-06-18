/**
 * Series Completeness Checker
 *
 * Policy: "Full Series Only"
 *   - A series is COMPLETE when:
 *       • Has Episode 1 (episode_number ≤ 2 accepted as start)
 *       • Has at least 5 indexed episodes
 *       • No gap larger than 3 between consecutive episode numbers
 *   - A series is PENDING when any condition above fails.
 *   - Standalone items (no episode_number) keep series_status = 'standalone'
 *     and are always visible (movies, clips, archive films).
 *
 * Called after every YT Scraper cycle so new episodes can promote
 * their series from 'pending' to 'complete' as they accumulate.
 */

import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { eq, isNotNull, sql, and, inArray } from "drizzle-orm";
import { logger } from "./logger.js";

const MIN_EPISODES   = 5;  // series must have at least this many episodes
const MAX_GAP        = 3;  // max allowed gap between consecutive episode numbers
const START_EPISODE  = 2;  // episode_number ≤ this counts as "starts from EP1"

interface SeriesGroup {
  seriesId:  string;
  episodes:  number[];   // sorted episode numbers found
}

/**
 * Runs the completeness check across all series in the DB.
 * Updates series_status on every episode row for each series.
 *
 * @returns summary of how many series were promoted / demoted
 */
export async function checkSeriesCompleteness(): Promise<{
  promoted: number;
  demoted:  number;
  pending:  number;
  complete: number;
}> {
  try {
    // 1. Fetch all rows that belong to a series (have both seriesId + episodeNumber)
    const rows = await db
      .select({
        seriesId:      mediaLibrary.seriesId,
        episodeNumber: mediaLibrary.episodeNumber,
      })
      .from(mediaLibrary)
      .where(
        and(
          isNotNull(mediaLibrary.seriesId),
          isNotNull(mediaLibrary.episodeNumber),
          eq(mediaLibrary.isActive, true),
        ),
      );

    // 2. Group by seriesId
    const seriesMap = new Map<string, number[]>();
    for (const row of rows) {
      if (!row.seriesId || row.episodeNumber == null) continue;
      const existing = seriesMap.get(row.seriesId) ?? [];
      existing.push(row.episodeNumber);
      seriesMap.set(row.seriesId, existing);
    }

    const completeIds: string[] = [];
    const pendingIds:  string[]  = [];

    // 3. Evaluate each series
    for (const [seriesId, episodes] of seriesMap.entries()) {
      const sorted = [...new Set(episodes)].sort((a, b) => a - b);
      const status = evaluateSeries({ seriesId, episodes: sorted });
      if (status === "complete") completeIds.push(seriesId);
      else                       pendingIds.push(seriesId);
    }

    // 4. Batch-update in DB
    let promoted = 0;
    let demoted  = 0;

    if (completeIds.length > 0) {
      // Get current status before update to count promotions
      const current = await db
        .select({ seriesId: mediaLibrary.seriesId, seriesStatus: mediaLibrary.seriesStatus })
        .from(mediaLibrary)
        .where(
          and(
            isNotNull(mediaLibrary.seriesId),
            sql`${mediaLibrary.seriesId} = ANY(${sql.raw(`ARRAY[${completeIds.map(id => `'${id.replace(/'/g, "''")}'`).join(",")}]`)})`,
          ),
        )
        .groupBy(mediaLibrary.seriesId, mediaLibrary.seriesStatus);

      for (const row of current) {
        if (row.seriesStatus !== "complete") promoted++;
      }

      // Batch update — mark all episodes of complete series
      for (const sid of completeIds) {
        await db
          .update(mediaLibrary)
          .set({ seriesStatus: "complete", updatedAt: new Date() })
          .where(eq(mediaLibrary.seriesId, sid));
      }
    }

    if (pendingIds.length > 0) {
      for (const sid of pendingIds) {
        await db
          .update(mediaLibrary)
          .set({ seriesStatus: "pending", updatedAt: new Date() })
          .where(eq(mediaLibrary.seriesId, sid));
      }
      demoted = pendingIds.length;
    }

    logger.info(
      {
        totalSeries: seriesMap.size,
        complete:    completeIds.length,
        pending:     pendingIds.length,
        promoted,
      },
      "SeriesChecker: completeness check done",
    );

    return { promoted, demoted, pending: pendingIds.length, complete: completeIds.length };
  } catch (err) {
    logger.error({ err }, "SeriesChecker: check failed");
    return { promoted: 0, demoted: 0, pending: 0, complete: 0 };
  }
}

/**
 * Pure function — decides if a series is complete given its sorted episode list.
 * Does NOT touch the DB.
 */
export function evaluateSeries(series: SeriesGroup): "complete" | "pending" {
  const { episodes } = series;

  // Must have minimum episode count
  if (episodes.length < MIN_EPISODES) return "pending";

  // Must start near Episode 1
  const minEp = episodes[0] ?? 999;
  if (minEp > START_EPISODE) return "pending";

  // Check for large gaps
  for (let i = 1; i < episodes.length; i++) {
    const gap = (episodes[i] ?? 0) - (episodes[i - 1] ?? 0);
    if (gap > MAX_GAP) return "pending";
  }

  return "complete";
}

/**
 * Quick completeness check for a single series (called inline after inserting new episodes).
 * Returns the new status without updating the DB — caller decides whether to persist.
 */
export async function checkOneSeries(seriesId: string): Promise<"complete" | "pending" | "standalone"> {
  const rows = await db
    .select({ episodeNumber: mediaLibrary.episodeNumber })
    .from(mediaLibrary)
    .where(
      and(
        eq(mediaLibrary.seriesId, seriesId),
        isNotNull(mediaLibrary.episodeNumber),
        eq(mediaLibrary.isActive, true),
      ),
    );

  if (!rows.length) return "standalone";

  const episodes = rows
    .map(r => r.episodeNumber!)
    .filter(n => n != null)
    .sort((a, b) => a - b);

  return evaluateSeries({ seriesId, episodes });
}
