/**
 * Support Routes — /support/*
 *
 * POST /support/ticket          — create a support ticket from the chatbot
 * GET  /support/tickets         — list all tickets (admin dashboard)
 * PATCH /support/tickets/:id/status — update ticket status (admin)
 */
import { Router } from "express";
import { db } from "@workspace/db";
import { supportTickets } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { logger } from "../lib/logger.js";

const router = Router();

// ── Helpers ───────────────────────────────────────────────────────────────────

function generateTicketRef(): string {
  const now   = new Date();
  const year  = now.getFullYear().toString().slice(-2);
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const rand  = Math.floor(Math.random() * 9000 + 1000);
  return `TKT-${year}${month}-${rand}`;
}

// ── POST /support/ticket ──────────────────────────────────────────────────────
router.post("/support/ticket", async (req, res) => {
  const { name, email, category = "general", message, botContext } = req.body;

  if (!message || message.trim().length < 5) {
    res.status(400).json({ error: "message is required (min 5 characters)" });
    return;
  }

  try {
    const ticketRef = generateTicketRef();

    const [ticket] = await db
      .insert(supportTickets)
      .values({
        ticketRef,
        name:       name?.trim()       || "Anonymous",
        email:      email?.trim()      || null,
        category:   category           || "general",
        message:    message.trim(),
        botContext: botContext          || null,
        status:     "open",
        priority:   "normal",
      })
      .returning();

    logger.info({ ticketRef, category }, "Support ticket created");

    res.status(201).json({
      ok:        true,
      ticketRef: ticket.ticketRef,
      message:   "Ticket created — we'll respond within 24 hours.",
    });
  } catch (err) {
    logger.error({ err }, "Failed to create support ticket");
    res.status(500).json({ error: "Failed to create ticket. Please try again." });
  }
});

// ── GET /support/tickets ──────────────────────────────────────────────────────
router.get("/support/tickets", async (_req, res) => {
  try {
    const tickets = await db
      .select()
      .from(supportTickets)
      .orderBy(desc(supportTickets.createdAt))
      .limit(200);

    res.json({ tickets, total: tickets.length });
  } catch (err) {
    logger.error({ err }, "Failed to fetch support tickets");
    res.status(500).json({ error: "Failed to fetch tickets" });
  }
});

// ── PATCH /support/tickets/:id/status ────────────────────────────────────────
router.patch("/support/tickets/:id/status", async (req, res) => {
  const id     = parseInt(req.params.id, 10);
  const { status } = req.body;

  const validStatuses = ["open", "in_progress", "resolved", "closed"];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: `status must be one of: ${validStatuses.join(", ")}` });
    return;
  }

  try {
    const [updated] = await db
      .update(supportTickets)
      .set({
        status,
        resolvedAt: status === "resolved" ? new Date() : null,
      })
      .where(eq(supportTickets.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: "Ticket not found" });
      return;
    }

    res.json({ ok: true, ticket: updated });
  } catch (err) {
    logger.error({ err }, "Failed to update ticket status");
    res.status(500).json({ error: "Failed to update ticket" });
  }
});

export default router;
