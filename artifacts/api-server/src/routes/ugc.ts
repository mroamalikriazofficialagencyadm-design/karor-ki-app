/**
 * UGC Routes — /ugc/*
 *
 * PREMIUM (require active subscription — server compute on every request):
 *   POST /ugc/upload          — submit video metadata for AI moderation
 *   POST /ugc/live/start      — start a live session (in-memory state + DB write)
 *   POST /ugc/live/end        — end a live session
 *   POST /ugc/live/gift       — send a virtual gift (DB write)
 *   POST /ugc/live/chat       — send a chat message (in-memory state)
 *
 * FREE (read-only browsing — zero server cost):
 *   GET  /ugc/uploads         — list public uploads (DB read, no compute)
 *   GET  /ugc/live/sessions   — list active streams (in-memory read)
 *   GET  /ugc/live/:id/events — poll stream events (in-memory read)
 *   GET  /ugc/moderation/status — public transparency (static + 1 DB read)
 *   GET  /ugc/gifts/catalog   — available gift types (static list)
 */
import { Router } from "express";
import { nanoid } from "nanoid";
import { db } from "@workspace/db";
import { ugcVideos, liveSessions, virtualGifts, bannedUsers } from "@workspace/db";
import { eq, desc, and } from "drizzle-orm";
import { moderateContent, isUserBanned, getPatrolStatus } from "../lib/moderation.js";
import {
  createSession, endSession, getActiveSessions,
  addGift, addChatMessage, getSessionEvents,
  GIFT_CATALOG, type GiftType,
} from "../lib/ugc-store.js";
import { requireVIP } from "../lib/require-vip.js";

const router = Router();

// ── POST /ugc/upload — PREMIUM ────────────────────────────────────────────────
// AI moderation runs on every upload → server compute cost → VIP only.
router.post("/ugc/upload", requireVIP, async (req, res) => {
  const {
    userId = "anonymous",
    title,
    description = "",
    tags = [],
    mimeType,
    fileSizeBytes,
    durationSeconds,
    regionCode = "US",
    thumbnailUrl,
  } = req.body;

  if (!title) { res.status(400).json({ error: "title is required" }); return; }

  // Build content hash for deduplication
  const crypto = await import("node:crypto");
  const contentHash = crypto.createHash("sha256")
    .update(`${title}::${userId}`)
    .digest("hex");

  const result = await moderateContent({
    userId,
    title,
    description,
    tags,
    mimeType,
    fileSizeBytes,
    durationSeconds,
    contentHash,
  });

  // Persist metadata
  const [video] = await db.insert(ugcVideos).values({
    userId,
    title,
    description,
    tags,
    regionCode,
    durationSeconds,
    fileSizeBytes,
    mimeType,
    contentHash,
    thumbnailUrl,
    moderationStatus: result.action === "approve" || result.action === "flag"
      ? result.action === "flag" ? "flagged" : "approved"
      : "rejected",
    moderationScore: result.score,
    violationFlags: result.flags as any,
    moderationNote: result.note,
    isPublic: result.approved && result.action === "approve",
    reviewedAt: new Date(),
  }).returning();

  res.json({ video, moderation: result });
});

// ── GET /ugc/uploads ──────────────────────────────────────────────────────────
router.get("/ugc/uploads", async (req, res) => {
  const userId = typeof req.query.userId === "string" ? req.query.userId : "anonymous";
  const uploads = await db
    .select()
    .from(ugcVideos)
    .where(eq(ugcVideos.userId, userId))
    .orderBy(desc(ugcVideos.createdAt))
    .limit(50);
  res.json({ uploads });
});

// ── POST /ugc/live/start — PREMIUM ───────────────────────────────────────────
// Creates in-memory session state + DB write + moderation check → VIP only.
router.post("/ugc/live/start", requireVIP, async (req, res) => {
  const { userId = "anonymous", title, category = "general", regionCode = "US", thumbnailUrl } = req.body;
  if (!title) { res.status(400).json({ error: "title is required" }); return; }

  if (await isUserBanned(userId)) {
    res.status(403).json({ error: "Account suspended. Live streaming is disabled for this account." });
    return;
  }

  // Quick moderation check on the title
  const mod = await moderateContent({ userId, title, description: "" });
  if (!mod.approved) {
    res.status(422).json({ error: mod.note, moderation: mod });
    return;
  }

  const sessionId = nanoid(12);

  // Persist session
  await db.insert(liveSessions).values({
    id: sessionId,
    userId,
    title,
    category,
    regionCode,
    isActive: true,
  });

  // Create in-memory state
  const state = createSession(sessionId, userId, title, category, thumbnailUrl);

  res.json({ sessionId, state });
});

// ── POST /ugc/live/end — PREMIUM ─────────────────────────────────────────────
router.post("/ugc/live/end", requireVIP, async (req, res) => {
  const { sessionId, userId } = req.body;
  if (!sessionId) { res.status(400).json({ error: "sessionId required" }); return; }

  endSession(sessionId);
  await db.update(liveSessions)
    .set({ isActive: false, endedAt: new Date() })
    .where(and(eq(liveSessions.id, sessionId)));

  res.json({ ended: true, sessionId });
});

// ── GET /ugc/live/sessions ────────────────────────────────────────────────────
router.get("/ugc/live/sessions", async (_req, res) => {
  const active = getActiveSessions();
  res.json({ sessions: active, count: active.length });
});

// ── POST /ugc/live/gift — PREMIUM ────────────────────────────────────────────
// Virtual economy DB write → VIP only.
router.post("/ugc/live/gift", requireVIP, async (req, res) => {
  const {
    sessionId,
    senderId   = "viewer",
    senderName = "Anonymous",
    giftType,
    message,
  } = req.body;

  if (!sessionId || !giftType) {
    res.status(400).json({ error: "sessionId and giftType are required" });
    return;
  }
  if (!GIFT_CATALOG[giftType as GiftType]) {
    res.status(400).json({ error: "Invalid gift type" });
    return;
  }

  const gift = addGift(sessionId, senderId, senderName, giftType as GiftType, message);
  if (!gift) { res.status(404).json({ error: "Session not found or ended" }); return; }

  // Persist to DB
  await db.insert(virtualGifts).values({
    sessionId,
    senderId,
    senderName,
    giftType: giftType as any,
    coinValue: gift.coinValue,
    message: message ?? null,
  });

  res.json({ gift });
});

// ── POST /ugc/live/chat — PREMIUM ────────────────────────────────────────────
// Real-time in-memory state write → VIP only.
router.post("/ugc/live/chat", requireVIP, async (req, res) => {
  const { sessionId, senderId = "viewer", senderName = "Anonymous", text } = req.body;
  if (!sessionId || !text) { res.status(400).json({ error: "sessionId and text required" }); return; }

  const msg = addChatMessage(sessionId, senderId, senderName, text);
  if (!msg) { res.status(404).json({ error: "Session not found or ended" }); return; }

  res.json({ message: msg });
});

// ── GET /ugc/live/:id/events ──────────────────────────────────────────────────
router.get("/ugc/live/:id/events", (req, res) => {
  const { id } = req.params;
  const since = typeof req.query.since === "string" ? req.query.since : undefined;
  const events = getSessionEvents(id, since);
  if (!events) { res.status(404).json({ error: "Session not found" }); return; }
  res.json(events);
});

// ── GET /ugc/moderation/status ────────────────────────────────────────────────
router.get("/ugc/moderation/status", async (_req, res) => {
  const patrol = getPatrolStatus();
  const [banCount] = await db.select({ count: bannedUsers.id }).from(bannedUsers).limit(1)
    .catch(() => [{ count: 0 }]);
  res.json({
    patrol,
    bannedUsers: banCount?.count ?? 0,
    systemStatus: "operational",
    layers: [
      { name: "Text & NLP Scanner",        status: "active", description: "Scans title, description, tags" },
      { name: "Metadata Risk Analyzer",    status: "active", description: "File type, size, duration checks" },
      { name: "Copyright Hash Detector",   status: "active", description: "SHA-256 dedup of title+user pairs" },
      { name: "Strike & Auto-Ban Engine",  status: "active", description: "3-strike permanent ban threshold" },
      { name: "Background Patrol Bot",     status: patrol.running ? "active" : "paused", description: "60-second retroactive scan loop" },
    ],
  });
});

// ── GET /ugc/gifts/catalog ────────────────────────────────────────────────────
router.get("/ugc/gifts/catalog", (_req, res) => {
  res.json({ gifts: GIFT_CATALOG });
});

export default router;
