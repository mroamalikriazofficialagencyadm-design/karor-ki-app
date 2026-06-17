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
import { sql } from "drizzle-orm";
import { logger } from "./logger.js";
import {
  fetchArchiveInitialBatch,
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

/**
 * First-time population: fetch pagesPerQuery pages per query (default 2 = ~1,000
 * items per query × 38 queries = ~38,000 items). Runs once per server process.
 */
export async function runArchiveBotInitial(): Promise<void> {
  if (initialDone) return;

  // Skip bulk population when the DB already has content — prevents re-flooding
  // after a manual truncation followed by server restart.
  const [{ existing }] = await db
    .select({ existing: sql<number>`count(*)::int` })
    .from(mediaLibrary);

  if (existing > 0) {
    initialDone = true;
    logger.info({ existing }, "ArchiveBot: DB already populated — skipping initial bulk");
    return;
  }

  initialDone = true;

  logger.info("ArchiveBot: starting initial bulk population");

  try {
    const items    = await fetchArchiveInitialBatch(4, 500);
    const inserted = await insertBatch(items);

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(mediaLibrary);

    logger.info({ fetched: items.length, inserted, total },
      "ArchiveBot: initial population complete");
  } catch (err) {
    logger.error({ err }, "ArchiveBot: initial population failed");
    initialDone = false; // allow retry
  }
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
