/**
 * Malik Chat REST API Routes — PREMIUM TIER
 *
 * All routes require an active VIP subscription (402 otherwise).
 * E2EE messaging is a resource-heavy feature: every message = a DB write,
 * and room history = DB reads per user. Gated to prevent free-tier abuse.
 *
 * GET  /api/malik/rooms                        — list user's rooms
 * POST /api/malik/rooms                        — create room
 * GET  /api/malik/rooms/:roomId/messages       — fetch message history
 * POST /api/malik/rooms/:roomId/messages       — store encrypted message
 * GET  /api/malik/users/key?userId=xxx         — get user's public E2EE key
 * PUT  /api/malik/users/key                    — register/update public E2EE key
 *
 * E2EE design:
 *   • Server stores ciphertext + IV only. No plaintext ever reaches the server.
 *   • ECDH public keys are stored per-room-member so peers can derive the
 *     shared AES-GCM key without server involvement.
 *   • The server is a pure storage relay — it cannot read any message content.
 */
import { Router, type IRouter } from "express";
import { db } from "@workspace/db";
import {
  malikRooms, malikRoomMembers, malikMessages,
} from "@workspace/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { nanoid } from "nanoid";
import { requireVIP } from "../lib/require-vip.js";

const router: IRouter = Router();

// ── GET /api/malik/rooms?userId=xxx — PREMIUM ─────────────────────────────────
router.get("/malik/rooms", requireVIP, async (req, res) => {
  const userId = String(req.query["userId"] ?? "").trim();
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  try {
    const memberships = await db
      .select({ roomId: malikRoomMembers.roomId })
      .from(malikRoomMembers)
      .where(eq(malikRoomMembers.userId, userId));

    const roomIds = memberships.map(m => m.roomId);
    if (!roomIds.length) { res.json({ rooms: [] }); return; }

    const rooms = await Promise.all(
      roomIds.map(async (roomId) => {
        const [room] = await db.select().from(malikRooms).where(eq(malikRooms.id, roomId)).limit(1);
        const members = await db.select().from(malikRoomMembers).where(eq(malikRoomMembers.roomId, roomId));
        const [lastMsg] = await db
          .select()
          .from(malikMessages)
          .where(eq(malikMessages.roomId, roomId))
          .orderBy(desc(malikMessages.createdAt))
          .limit(1);

        return room ? { ...room, members, lastMessageAt: lastMsg?.createdAt ?? null } : null;
      })
    );

    res.json({ rooms: rooms.filter(Boolean) });
  } catch (err) {
    req.log.error({ err }, "malik/rooms GET failed");
    res.status(500).json({ error: "Failed to fetch rooms" });
  }
});

// ── POST /api/malik/rooms — PREMIUM ───────────────────────────────────────────
router.post("/malik/rooms", requireVIP, async (req, res) => {
  const { creatorId, creatorName, creatorPublicKey, peerId, peerName, peerPublicKey, type, name } = req.body as {
    creatorId: string; creatorName: string; creatorPublicKey: string;
    peerId?: string;   peerName?: string;   peerPublicKey?: string;
    type: "direct" | "group"; name?: string;
  };

  if (!creatorId || !type) { res.status(400).json({ error: "creatorId + type required" }); return; }

  // Check if a direct room between these two users already exists
  if (type === "direct" && peerId) {
    const existing = await db.select().from(malikRoomMembers).where(eq(malikRoomMembers.userId, creatorId));
    for (const m of existing) {
      const peerInRoom = await db
        .select()
        .from(malikRoomMembers)
        .where(and(eq(malikRoomMembers.roomId, m.roomId), eq(malikRoomMembers.userId, peerId)))
        .limit(1);
      if (peerInRoom.length) {
        const [room] = await db.select().from(malikRooms).where(eq(malikRooms.id, m.roomId)).limit(1);
        if (room?.type === "direct") {
          res.json({ room, existed: true });
          return;
        }
      }
    }
  }

  try {
    const roomId = nanoid(12);
    const [room] = await db.insert(malikRooms).values({
      id: roomId, type, name: name ?? null, createdBy: creatorId,
    }).returning();

    // Add creator
    await db.insert(malikRoomMembers).values({
      roomId, userId: creatorId, displayName: creatorName,
      publicKey: creatorPublicKey ?? "",
    });

    // Add peer (for direct chats)
    if (type === "direct" && peerId && peerName) {
      await db.insert(malikRoomMembers).values({
        roomId, userId: peerId, displayName: peerName,
        publicKey: peerPublicKey ?? "",
      });
    }

    res.status(201).json({ room, existed: false });
  } catch (err) {
    req.log.error({ err }, "malik/rooms POST failed");
    res.status(500).json({ error: "Failed to create room" });
  }
});

// ── GET /api/malik/rooms/:roomId/messages — PREMIUM ───────────────────────────
router.get("/malik/rooms/:roomId/messages", requireVIP, async (req, res) => {
  const { roomId } = req.params as { roomId: string };
  const limit = Math.min(Number(req.query["limit"] ?? 50), 100);

  try {
    const messages = await db
      .select()
      .from(malikMessages)
      .where(eq(malikMessages.roomId, roomId))
      .orderBy(desc(malikMessages.createdAt))
      .limit(limit);

    res.json({ messages: messages.reverse() }); // chronological order
  } catch (err) {
    req.log.error({ err }, "malik/messages GET failed");
    res.status(500).json({ error: "Failed to fetch messages" });
  }
});

// ── POST /api/malik/rooms/:roomId/messages — PREMIUM ──────────────────────────
// Accepts only ciphertext + IV — server never sees plaintext.
router.post("/malik/rooms/:roomId/messages", requireVIP, async (req, res) => {
  const { roomId } = req.params as { roomId: string };
  const { senderId, encryptedContent, iv } = req.body as {
    senderId?: string; encryptedContent?: string; iv?: string;
  };

  if (!senderId || !encryptedContent || !iv) {
    res.status(400).json({ error: "senderId, encryptedContent, iv required" });
    return;
  }

  try {
    const [msg] = await db.insert(malikMessages).values({
      roomId, senderId, encryptedContent, iv,
    }).returning();

    res.status(201).json({ message: msg });
  } catch (err) {
    req.log.error({ err }, "malik/messages POST failed");
    res.status(500).json({ error: "Failed to store message" });
  }
});

// ── GET /api/malik/users/key — PREMIUM ────────────────────────────────────────
router.get("/malik/users/key", requireVIP, async (req, res) => {
  const userId = String(req.query["userId"] ?? "");
  const roomId = String(req.query["roomId"] ?? "");
  if (!userId || !roomId) { res.status(400).json({ error: "userId + roomId required" }); return; }

  const [member] = await db
    .select()
    .from(malikRoomMembers)
    .where(and(eq(malikRoomMembers.userId, userId), eq(malikRoomMembers.roomId, roomId)))
    .limit(1);

  if (!member) { res.status(404).json({ error: "Member not found" }); return; }
  res.json({ userId, publicKey: member.publicKey });
});

// ── PUT /api/malik/users/key — PREMIUM ────────────────────────────────────────
// Update a user's public key in all their rooms (key rotation).
router.put("/malik/users/key", requireVIP, async (req, res) => {
  const { userId, roomId, publicKey } = req.body as {
    userId?: string; roomId?: string; publicKey?: string;
  };
  if (!userId || !roomId || !publicKey) {
    res.status(400).json({ error: "userId, roomId, publicKey required" });
    return;
  }

  await db
    .update(malikRoomMembers)
    .set({ publicKey })
    .where(and(eq(malikRoomMembers.userId, userId), eq(malikRoomMembers.roomId, roomId)));

  res.json({ success: true });
});

export default router;
