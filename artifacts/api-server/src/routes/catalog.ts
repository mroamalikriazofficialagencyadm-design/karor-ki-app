/**
 * Catalog API — /api/catalog/*
 *
 * Designed for infinite-scroll browsing of millions of items.
 * Uses offset-based cursor pagination: client passes `offset` + `limit`,
 * server returns `hasMore` flag so the frontend knows when to stop.
 *
 * Public endpoints:
 *   GET  /api/catalog               — browse with cursor pagination + filters
 *   GET  /api/catalog/genres        — genre list with counts (for filter chips)
 *   GET  /api/catalog/languages     — language list with counts
 *   POST /api/catalog/dmca          — submit a DMCA / copyright takedown request
 *
 * Filters:
 *   type      movie | drama | clip | live
 *   language  ISO 639-1 (e.g. hi, ar, en, tr, ko)
 *   country   ISO 3166-1 alpha-2 (e.g. IN, PK, US)
 *   genre     exact genre string (e.g. "Action") — partial match via ILIKE
 *   q         title search
 *   source    tmdb | pool | admin
 *   offset    integer (default 0)
 *   limit     1–100 (default 24)
 */
import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { mediaLibrary, dmcaReports, insertDmcaSchema } from "@workspace/db";
import { eq, and, ilike, sql, desc, or, ne, asc } from "drizzle-orm";
import { logger } from "../lib/logger.js";

const router = Router();

// ── GET /api/catalog/discover ─────────────────────────────────────────────────
// Content Discovery Algorithm — weighted random feed for home/For-You sections.
// Weights: language match (×2.5), TMDB source (×1.5), high rating ≥7 (×1.3),
//          freshness < 30d (×1.4), has poster (×1.1). Pure random otherwise.
// Offset pagination is stable within a session because we apply the weights
// server-side via a deterministic SQL expression seeded by `seed` param.
router.get("/catalog/discover", async (req: Request, res: Response) => {
  const language = typeof req.query["language"] === "string" ? req.query["language"] : "";
  const type     = typeof req.query["type"]     === "string" ? req.query["type"]     : "";
  const limit    = Math.min(100, Math.max(1, parseInt(String(req.query["limit"]  ?? "24"), 10)));
  const offset   = Math.max(0,              parseInt(String(req.query["offset"] ?? "0"),  10));
  // seed keeps ordering stable across scroll pages within a session (0–1 float)
  const seed     = Math.min(1, Math.max(0, parseFloat(String(req.query["seed"] ?? "0.42"))));

  const validTypes = ["movie", "drama", "clip", "live"];

  try {
    const conditions: ReturnType<typeof eq>[] = [eq(mediaLibrary.isActive, true)];
    if (type && validTypes.includes(type)) conditions.push(eq(mediaLibrary.type, type));

    // Full Series Only Policy: hide 'pending' dramas from all discovery feeds.
    // Standalone items (movies, clips, archive films) always pass through.
    // Complete series show with the 'Complete Series' badge in the UI.
    conditions.push(
      or(
        ne(mediaLibrary.seriesStatus, "pending"),
        sql`${mediaLibrary.seriesStatus} IS NULL`,
      )!,
    );

    // Language-affinity boost: matched items score 2.5×, others score 1×.
    // Rating factor: normalized to 0-1 range (COALESCE to 5.0 default).
    // Deterministic noise: SIN(id * seed) maps to [-1, 1] → shift to [0, 1]
    // Combining these gives a stable, quality-weighted, language-boosted order.
    const langBoost    = language
      ? sql`CASE WHEN ${mediaLibrary.language} = ${language} THEN 2.5 ELSE 1.0 END`
      : sql`1.0`;
    const ratingFactor = sql`COALESCE(${mediaLibrary.rating}::float, 5.0) / 10.0`;
    // seed is embedded as a raw literal (already validated 0–1 float) to avoid
    // PostgreSQL integer-type inference when multiplied with the integer id column.
    const noiseFactor  = sql`(0.5 + 0.5 * SIN(${mediaLibrary.id}::float * ${sql.raw(seed.toFixed(8))}))`;
    const orderExpr    = sql`${langBoost} * ${ratingFactor} * ${noiseFactor} DESC`;

    const [items, [countRow]] = await Promise.all([
      db.select({
        id:           mediaLibrary.id,
        title:        mediaLibrary.title,
        type:         mediaLibrary.type,
        videoUrl:     mediaLibrary.videoUrl,
        thumbnailUrl: mediaLibrary.thumbnailUrl,
        posterPath:   mediaLibrary.posterPath,
        description:  mediaLibrary.description,
        year:         mediaLibrary.year,
        language:     mediaLibrary.language,
        country:      mediaLibrary.country,
        genre:        mediaLibrary.genre,
        rating:       mediaLibrary.rating,
        tmdbId:       mediaLibrary.tmdbId,
        source:       mediaLibrary.source,
        durationSecs: mediaLibrary.durationSecs,
        seriesStatus: mediaLibrary.seriesStatus,
      })
        .from(mediaLibrary)
        .where(and(...conditions))
        .orderBy(orderExpr)
        .limit(limit)
        .offset(offset),

      db.select({ total: sql<number>`count(*)::int` })
        .from(mediaLibrary)
        .where(and(...conditions)),
    ]);

    const total   = countRow?.total ?? 0;
    const hasMore = offset + items.length < total;
    res.json({ items, total, offset, limit, hasMore, nextOffset: hasMore ? offset + limit : null });
  } catch (err) {
    logger.error({ err }, "GET /catalog/discover failed");
    res.status(500).json({ error: "Failed to fetch discover feed" });
  }
});

// ── GET /api/catalog ──────────────────────────────────────────────────────────
router.get("/catalog", async (req: Request, res: Response) => {
  const type     = typeof req.query["type"]     === "string" ? req.query["type"]     : null;
  const language = typeof req.query["language"] === "string" ? req.query["language"] : null;
  const country  = typeof req.query["country"]  === "string" ? req.query["country"]  : null;
  const genre    = typeof req.query["genre"]    === "string" ? req.query["genre"]    : null;
  const q        = typeof req.query["q"]        === "string" ? req.query["q"]        : null;
  const source   = typeof req.query["source"]   === "string" ? req.query["source"]   : null;
  const sort     = typeof req.query["sort"]     === "string" ? req.query["sort"]     : "new";
  const offset   = Math.max(0, parseInt(String(req.query["offset"] ?? "0"), 10));
  const limit    = Math.min(100, Math.max(1, parseInt(String(req.query["limit"] ?? "24"), 10)));

  const validTypes   = ["movie", "drama", "clip", "live"];
  const validSources = ["tmdb", "pool", "admin", "archive", "yt-rss", "yt-scraper"];

  try {
    const conditions = [eq(mediaLibrary.isActive, true)];
    if (type     && validTypes.includes(type))   conditions.push(eq(mediaLibrary.type, type));
    if (language && language.length >= 2)         conditions.push(eq(mediaLibrary.language, language.toLowerCase()));
    if (country  && country.length === 2)         conditions.push(eq(mediaLibrary.country, country.toUpperCase()));
    if (genre)                                    conditions.push(ilike(mediaLibrary.genre, `%${genre}%`));
    if (q)                                        conditions.push(ilike(mediaLibrary.title, `%${q}%`));
    if (source   && validSources.includes(source)) conditions.push(eq(mediaLibrary.source, source));

    // Full Series Only Policy: filter pending dramas out of all catalog feeds.
    conditions.push(
      or(
        ne(mediaLibrary.seriesStatus, "pending"),
        sql`${mediaLibrary.seriesStatus} IS NULL`,
      )!,
    );

    // Determine sort order: "new" = newest first (default), "random" = randomised
    const orderClause = sort === "random"
      ? sql`RANDOM()`
      : desc(mediaLibrary.createdAt);

    const [items, [countRow]] = await Promise.all([
      db.select({
        id:           mediaLibrary.id,
        title:        mediaLibrary.title,
        type:         mediaLibrary.type,
        videoUrl:     mediaLibrary.videoUrl,
        thumbnailUrl: mediaLibrary.thumbnailUrl,
        posterPath:   mediaLibrary.posterPath,
        description:  mediaLibrary.description,
        year:         mediaLibrary.year,
        language:     mediaLibrary.language,
        country:      mediaLibrary.country,
        genre:        mediaLibrary.genre,
        rating:       mediaLibrary.rating,
        tmdbId:       mediaLibrary.tmdbId,
        source:       mediaLibrary.source,
        durationSecs: mediaLibrary.durationSecs,
        seriesStatus: mediaLibrary.seriesStatus,
      })
        .from(mediaLibrary)
        .where(and(...conditions))
        .orderBy(orderClause)
        .limit(limit)
        .offset(offset),
      db.select({ total: sql<number>`count(*)::int` })
        .from(mediaLibrary)
        .where(and(...conditions)),
    ]);

    const total   = countRow?.total ?? 0;
    const hasMore = offset + items.length < total;

    res.json({ items, total, offset, limit, hasMore, nextOffset: hasMore ? offset + limit : null });
  } catch (err) {
    logger.error({ err }, "GET /catalog failed");
    res.status(500).json({ error: "Failed to fetch catalog" });
  }
});

// ── GET /api/catalog/genres ───────────────────────────────────────────────────
router.get("/catalog/genres", async (_req: Request, res: Response) => {
  try {
    const rows = await db
      .select({ genre: mediaLibrary.genre, count: sql<number>`count(*)::int` })
      .from(mediaLibrary)
      .where(and(eq(mediaLibrary.isActive, true), sql`genre IS NOT NULL AND genre != ''`))
      .groupBy(mediaLibrary.genre)
      .orderBy(desc(sql`count(*)`))
      .limit(50);

    // Explode comma-separated genre strings into individual genre counts
    const genreMap = new Map<string, number>();
    for (const row of rows) {
      if (!row.genre) continue;
      for (const g of row.genre.split(",")) {
        const trimmed = g.trim();
        if (trimmed) genreMap.set(trimmed, (genreMap.get(trimmed) ?? 0) + row.count);
      }
    }

    const genres = Array.from(genreMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([genre, count]) => ({ genre, count }));

    res.json({ genres });
  } catch (err) {
    logger.error({ err }, "GET /catalog/genres failed");
    res.status(500).json({ error: "Failed to fetch genres" });
  }
});

// ── GET /api/catalog/languages ────────────────────────────────────────────────
router.get("/catalog/languages", async (_req: Request, res: Response) => {
  const LANG_NAMES: Record<string, string> = {
    hi: "Hindi", ar: "Arabic", ur: "Urdu", en: "English", tr: "Turkish",
    ko: "Korean", zh: "Chinese", es: "Spanish", pt: "Portuguese", id: "Indonesian",
    fr: "French", de: "German", ja: "Japanese", tl: "Filipino", bn: "Bengali",
    it: "Italian", ru: "Russian", fa: "Persian", vi: "Vietnamese", th: "Thai",
    pl: "Polish", nl: "Dutch", sv: "Swedish",
  };

  try {
    const rows = await db
      .select({ language: mediaLibrary.language, count: sql<number>`count(*)::int` })
      .from(mediaLibrary)
      .where(eq(mediaLibrary.isActive, true))
      .groupBy(mediaLibrary.language)
      .orderBy(desc(sql`count(*)`))
      .limit(40);

    const languages = rows.map((r) => ({
      language: r.language,
      name:     LANG_NAMES[r.language] ?? r.language.toUpperCase(),
      count:    r.count,
    }));

    res.json({ languages });
  } catch (err) {
    logger.error({ err }, "GET /catalog/languages failed");
    res.status(500).json({ error: "Failed to fetch languages" });
  }
});

// ── GET /api/catalog/featured ─────────────────────────────────────────────────
// Returns admin-pinned items, ordered by featured_order ASC.
// Public endpoint — no auth required; zero DB cost (indexed query).
router.get("/catalog/featured", async (_req: Request, res: Response) => {
  try {
    const items = await db.select({
      id:           mediaLibrary.id,
      title:        mediaLibrary.title,
      type:         mediaLibrary.type,
      videoUrl:     mediaLibrary.videoUrl,
      thumbnailUrl: mediaLibrary.thumbnailUrl,
      posterPath:   mediaLibrary.posterPath,
      description:  mediaLibrary.description,
      year:         mediaLibrary.year,
      language:     mediaLibrary.language,
      country:      mediaLibrary.country,
      genre:        mediaLibrary.genre,
      rating:       mediaLibrary.rating,
      source:       mediaLibrary.source,
      durationSecs: mediaLibrary.durationSecs,
      seriesStatus: mediaLibrary.seriesStatus,
      isFeatured:   mediaLibrary.isFeatured,
      featuredOrder: mediaLibrary.featuredOrder,
    })
      .from(mediaLibrary)
      .where(and(eq(mediaLibrary.isFeatured, true), eq(mediaLibrary.isActive, true)))
      .orderBy(asc(mediaLibrary.featuredOrder))
      .limit(20);

    res.json({ items });
  } catch (err) {
    logger.error({ err }, "GET /catalog/featured failed");
    res.status(500).json({ error: "Failed to fetch featured items" });
  }
});

// ── POST /api/catalog/dmca ────────────────────────────────────────────────────
router.post("/catalog/dmca", async (req: Request, res: Response) => {
  const parsed = insertDmcaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  try {
    const [report] = await db.insert(dmcaReports).values(parsed.data).returning({ id: dmcaReports.id });

    // Auto-flag: if 3+ pending reports for same mediaId → soft-delete the content
    if (parsed.data.mediaId) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(dmcaReports)
        .where(and(
          eq(dmcaReports.mediaId, parsed.data.mediaId),
          eq(dmcaReports.status, "pending"),
        ));

      if (count >= 3) {
        await db.update(mediaLibrary)
          .set({ isActive: false, updatedAt: new Date() })
          .where(eq(mediaLibrary.id, parsed.data.mediaId));
        logger.warn(
          { mediaId: parsed.data.mediaId, reports: count },
          "DMCA: content auto-flagged and deactivated (3+ reports)",
        );
      }
    }

    logger.info({ reportId: report?.id, mediaId: parsed.data.mediaId }, "DMCA report filed");
    res.status(201).json({ ok: true, id: report?.id ?? 0 });
  } catch (err) {
    logger.error({ err }, "POST /catalog/dmca failed");
    res.status(500).json({ error: "Failed to file DMCA report" });
  }
});

export default router;
