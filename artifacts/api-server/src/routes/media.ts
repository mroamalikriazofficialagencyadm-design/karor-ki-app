/**
 * Media Library API — /api/media/*
 *
 * Public endpoints (no auth):
 *   GET  /api/media              — browse with filters (type, country, language, q, page)
 *   GET  /api/media/:id          — single item detail
 *   GET  /api/media/meta/counts  — counts by type + country + language
 *
 * Admin endpoints (require X-Admin-Secret header matching ADMIN_SECRET env var):
 *   POST   /api/media            — add new media item
 *   PUT    /api/media/:id        — update existing item
 *   DELETE /api/media/:id        — soft-delete (sets is_active=false)
 *
 * To set your admin password add ADMIN_SECRET to Replit Secrets.
 */
import { Router, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { mediaLibrary, insertMediaSchema, updateMediaSchema } from "@workspace/db";
import { eq, and, ilike, sql, desc } from "drizzle-orm";
import { logger } from "../lib/logger.js";

const router = Router();

// ── Auth helper ───────────────────────────────────────────────────────────────
function requireAdmin(req: Request, res: Response): boolean {
  const secret = process.env["ADMIN_SECRET"];
  if (!secret) {
    res.status(503).json({ error: "Admin access not configured. Set ADMIN_SECRET in Replit Secrets." });
    return false;
  }
  if (req.headers["x-admin-secret"] !== secret) {
    res.status(401).json({ error: "Unauthorized. Invalid admin secret." });
    return false;
  }
  return true;
}

// ── GET /api/media — browse ───────────────────────────────────────────────────
router.get("/media", async (req, res) => {
  const type     = typeof req.query["type"]     === "string" ? req.query["type"]     : null;
  const country  = typeof req.query["country"]  === "string" ? req.query["country"]  : null;
  const language = typeof req.query["language"] === "string" ? req.query["language"] : null;
  const genre    = typeof req.query["genre"]    === "string" ? req.query["genre"]    : null;
  const q        = typeof req.query["q"]        === "string" ? req.query["q"]        : null;
  const page     = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10));
  const limit    = Math.min(parseInt(String(req.query["limit"] ?? "24"), 10), 100);
  const offset   = (page - 1) * limit;

  const validTypes = ["movie", "drama", "clip"];

  try {
    const conditions = [eq(mediaLibrary.isActive, true)];
    if (type     && validTypes.includes(type)) conditions.push(eq(mediaLibrary.type,     type));
    if (country  && country.length === 2)      conditions.push(eq(mediaLibrary.country,  country.toUpperCase()));
    if (language && language.length >= 2)      conditions.push(eq(mediaLibrary.language, language.toLowerCase()));
    if (genre)                                 conditions.push(ilike(mediaLibrary.genre,  `%${genre}%`));
    if (q)                                     conditions.push(ilike(mediaLibrary.title, `%${q}%`));

    const [items, [countRow]] = await Promise.all([
      db.select().from(mediaLibrary).where(and(...conditions))
        .orderBy(desc(mediaLibrary.createdAt)).limit(limit).offset(offset),
      db.select({ total: sql<number>`count(*)::int` }).from(mediaLibrary).where(and(...conditions)),
    ]);

    res.json({
      items,
      total: countRow?.total ?? 0,
      page,
      limit,
      pages: Math.ceil((countRow?.total ?? 0) / limit),
    });
  } catch (err) {
    logger.error({ err }, "GET /media failed");
    res.status(500).json({ error: "Failed to fetch media" });
  }
});

// ── GET /api/media/meta/counts ────────────────────────────────────────────────
router.get("/media/meta/counts", async (_req, res) => {
  try {
    const [byType, byCountry, byLang] = await Promise.all([
      db.select({ type: mediaLibrary.type, count: sql<number>`count(*)::int` })
        .from(mediaLibrary).where(eq(mediaLibrary.isActive, true))
        .groupBy(mediaLibrary.type),
      db.select({ country: mediaLibrary.country, count: sql<number>`count(*)::int` })
        .from(mediaLibrary).where(eq(mediaLibrary.isActive, true))
        .groupBy(mediaLibrary.country).orderBy(desc(sql`count(*)`)).limit(20),
      db.select({ language: mediaLibrary.language, count: sql<number>`count(*)::int` })
        .from(mediaLibrary).where(eq(mediaLibrary.isActive, true))
        .groupBy(mediaLibrary.language).orderBy(desc(sql`count(*)`)).limit(20),
    ]);
    res.json({ byType, byCountry, byLang });
  } catch (err) {
    logger.error({ err }, "GET /media/meta/counts failed");
    res.status(500).json({ error: "Failed to fetch counts" });
  }
});

// ── GET /api/media/:id ────────────────────────────────────────────────────────
router.get("/media/:id", async (req, res) => {
  const id = parseInt(req.params["id"] ?? "", 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  try {
    const [item] = await db.select().from(mediaLibrary)
      .where(and(eq(mediaLibrary.id, id), eq(mediaLibrary.isActive, true)));
    if (!item) { res.status(404).json({ error: "Not found" }); return; }
    res.json(item);
  } catch (err) {
    logger.error({ err }, "GET /media/:id failed");
    res.status(500).json({ error: "Failed to fetch media item" });
  }
});

// ── POST /api/media — admin add ───────────────────────────────────────────────
router.post("/media", async (req, res) => {
  if (!requireAdmin(req, res)) return;

  const parsed = insertMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  try {
    const [item] = await db.insert(mediaLibrary).values({
      ...parsed.data,
      country:  parsed.data.country.toUpperCase(),
      language: parsed.data.language.toLowerCase(),
    }).returning();
    logger.info({ id: item?.id, title: item?.title }, "media: admin added item");
    res.status(201).json(item);
  } catch (err) {
    logger.error({ err }, "POST /media failed");
    res.status(500).json({ error: "Failed to create media item" });
  }
});

// ── PUT /api/media/:id — admin update ─────────────────────────────────────────
router.put("/media/:id", async (req, res) => {
  if (!requireAdmin(req, res)) return;

  const id = parseInt(req.params["id"] ?? "", 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const parsed = updateMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  try {
    const data = { ...parsed.data, updatedAt: new Date() };
    if (data.country)  data.country  = data.country.toUpperCase();
    if (data.language) data.language = data.language.toLowerCase();

    const [item] = await db.update(mediaLibrary).set(data)
      .where(eq(mediaLibrary.id, id)).returning();
    if (!item) { res.status(404).json({ error: "Not found" }); return; }
    logger.info({ id }, "media: admin updated item");
    res.json(item);
  } catch (err) {
    logger.error({ err }, "PUT /media/:id failed");
    res.status(500).json({ error: "Failed to update media item" });
  }
});

// ── DELETE /api/media/:id — admin soft-delete ─────────────────────────────────
router.delete("/media/:id", async (req, res) => {
  if (!requireAdmin(req, res)) return;

  const id = parseInt(req.params["id"] ?? "", 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  try {
    const [item] = await db.update(mediaLibrary)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(mediaLibrary.id, id)).returning();
    if (!item) { res.status(404).json({ error: "Not found" }); return; }
    logger.info({ id }, "media: admin deleted item");
    res.json({ ok: true, id });
  } catch (err) {
    logger.error({ err }, "DELETE /media/:id failed");
    res.status(500).json({ error: "Failed to delete media item" });
  }
});

export default router;
