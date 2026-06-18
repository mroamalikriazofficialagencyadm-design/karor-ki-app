/**
 * Archive Bot — continuously ingests public-domain videos from Internet Archive.
 *
 * Strategy:
 *   - On first run: bulk-fetches ~40,000 items across all query categories.
 *   - Subsequent runs (every 2 hours): fetches one incremental page per query,
 *     advancing a rotating cursor so over time every query is fully paginated.
 *
 * Items are inserted with source='archive'. ON CONFLICT DO NOTHING on videoUrl
 * ensures no duplicates regardless of how many times a bot runs.
 */

import { db } from "@workspace/db";
import { mediaLibrary } from "@workspace/db";
import { sql, eq } from "drizzle-orm";
import { logger } from "./logger.js";
import {
  fetchArchivePage,
  fetchArchiveIncremental,
  ARCHIVE_QUERIES,
} from "./archive-fetcher.js";
import type { InsertMedia } from "@workspace/db";

// ── Persistent cursor (in-memory, reset on restart — that's fine) ─────────────
let queryIndex  = 0;
let pageOffset  = 0;
let initialDone = false;

// ── Batch DB insert ────────────────────────────────────────────────────────────

const CHUNK = 500;

async function insertBatch(items: InsertMedia[]): Promise<number> {
  if (items.length === 0) return 0;
  let inserted = 0;

  for (let i = 0; i < items.length; i += CHUNK) {
    const chunk = items.slice(i, i + CHUNK);
    try {
      const res = await db
        .insert(mediaLibrary)
        .values(chunk)
        .onConflictDoNothing({ target: mediaLibrary.videoUrl })
        .returning({ id: mediaLibrary.id });
      inserted += res.length;
    } catch (err) {
      logger.warn({ err, chunkStart: i }, "ArchiveBot: chunk insert error, continuing");
    }
  }
  return inserted;
}

// ── Initial populate ───────────────────────────────────────────────────────────

// Number of archive.org pages to fetch per query on fresh install
// 20 pages × 500 rows × ~38 queries = ~380,000 candidate items (filtered down to tens of thousands)
const INITIAL_PAGES_PER_QUERY = 20;
const INITIAL_ROWS_PER_PAGE   = 500;

/**
 * Pilot limit: 0 = MAX CAPACITY (no cap — full bulk ingest).
 * Previously 20 for test runs. Now disabled for production scale.
 */
const PILOT_LIMIT = 0;

/**
 * First-time population: iterates every query in ARCHIVE_QUERIES, fetches
 * INITIAL_PAGES_PER_QUERY pages each, and inserts results into the DB
 * *immediately after each query* — so content appears in the app within
 * seconds of startup rather than waiting for all network calls to finish.
 *
 * Skips if the DB already contains content (guard against re-flooding on
 * server restart when the DB is healthy).
 */
export async function runArchiveBotInitial(): Promise<void> {
  if (initialDone) return;

  // Only count archive-sourced rows — other bots (live, media-bot) may have
  // already seeded a few records; those should not block the archive populate.
  const [{ existing }] = await db
    .select({ existing: sql<number>`count(*)::int` })
    .from(mediaLibrary)
    .where(eq(mediaLibrary.source, "archive"));

  if (existing > 0) {
    initialDone = true;
    logger.info({ existing }, "ArchiveBot: DB already has archive content — skipping initial bulk");
    return;
  }

  initialDone = true;
  logger.info(
    { queries: ARCHIVE_QUERIES.length, pagesPerQuery: INITIAL_PAGES_PER_QUERY },
    "ArchiveBot: starting progressive initial population",
  );

  let totalInserted = 0;

  for (let qi = 0; qi < ARCHIVE_QUERIES.length; qi++) {
    const query     = ARCHIVE_QUERIES[qi]!;
    const pageItems: InsertMedia[] = [];

    for (let p = 0; p < INITIAL_PAGES_PER_QUERY; p++) {
      try {
        const items = await fetchArchivePage(
          query,
          p * INITIAL_ROWS_PER_PAGE,
          INITIAL_ROWS_PER_PAGE,
        );
        pageItems.push(...items);
      } catch (err) {
        logger.warn({ err, qi, page: p, label: query.label },
          "ArchiveBot: page fetch failed — skipping");
      }
      // Brief pause between pages to avoid hammering the archive.org API
      if (p < INITIAL_PAGES_PER_QUERY - 1) {
        await new Promise<void>(r => setTimeout(r, 250));
      }
    }

    if (pageItems.length > 0) {
      const inserted = await insertBatch(pageItems);
      totalInserted += inserted;
    }

    // Pilot mode: stop after the cap is reached
    if (PILOT_LIMIT > 0 && totalInserted >= PILOT_LIMIT) {
      logger.info({ totalInserted, PILOT_LIMIT }, "ArchiveBot: PILOT_LIMIT reached — pausing initial population for quality check");
      break;
    }

    // Log progress every 10 queries and on the final query
    if ((qi + 1) % 10 === 0 || qi === ARCHIVE_QUERIES.length - 1) {
      const [{ total }] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(mediaLibrary);
      logger.info(
        { queryNum: qi + 1, totalQueries: ARCHIVE_QUERIES.length, totalInserted, dbTotal: total },
        "ArchiveBot: initial population progress",
      );
    }

    // Pause between queries
    await new Promise<void>(r => setTimeout(r, 300));
  }

  const [{ total }] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(mediaLibrary);

  logger.info({ totalInserted, dbTotal: total }, "ArchiveBot: initial population complete");
}

// ── Incremental run ────────────────────────────────────────────────────────────

/**
 * Called on every periodic tick. Fetches one page per query slot, advancing
 * the cursor. Over ~38 runs (≈ 76 hours at 2h interval), every query has been
 * fetched once at pages 0–1. Subsequent runs continue deeper into the catalog.
 */
export async function runArchiveBotIncremental(): Promise<void> {
  const query = ARCHIVE_QUERIES[queryIndex % ARCHIVE_QUERIES.length];
  logger.info({ queryIndex, pageOffset, label: query?.label },
    "ArchiveBot: incremental run starting");

  try {
    const { items, nextQueryIndex, nextPageOffset } =
      await fetchArchiveIncremental(queryIndex, pageOffset, 500);

    const inserted = await insertBatch(items);

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(mediaLibrary);

    logger.info({ fetched: items.length, inserted, total, nextQueryIndex, nextPageOffset },
      "ArchiveBot: incremental run complete");

    queryIndex = nextQueryIndex;
    pageOffset = nextPageOffset;
  } catch (err) {
    logger.error({ err }, "ArchiveBot: incremental run failed");
    // Advance cursor anyway to avoid infinite retry on a broken query
    queryIndex = (queryIndex + 1) % ARCHIVE_QUERIES.length;
    pageOffset = 0;
  }
}

// ── Combined entry point for scheduler ────────────────────────────────────────

export async function runArchiveBot(): Promise<void> {
  if (!initialDone) {
    await runArchiveBotInitial();
  } else {
    await runArchiveBotIncremental();
  }
}
