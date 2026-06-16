/**
 * Support Tickets Schema
 * Stores tickets created via the in-app Help Chatbot when the bot
 * cannot solve the user's issue automatically.
 */
import {
  pgTable, text, serial, timestamp, pgEnum,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const ticketStatusEnum = pgEnum("ticket_status", [
  "open", "in_progress", "resolved", "closed",
]);

export const ticketPriorityEnum = pgEnum("ticket_priority", [
  "low", "normal", "high", "urgent",
]);

export const supportTickets = pgTable("support_tickets", {
  id:         serial("id").primaryKey(),
  ticketRef:  text("ticket_ref").notNull().unique(),           // e.g. "TKT-240001"
  name:       text("name").default("Anonymous"),
  email:      text("email"),
  category:   text("category").default("general"),             // from bot quick-options
  message:    text("message").notNull(),
  status:     ticketStatusEnum("status").default("open"),
  priority:   ticketPriorityEnum("priority").default("normal"),
  botContext: text("bot_context"),                             // topics bot already tried
  createdAt:  timestamp("created_at").defaultNow(),
  resolvedAt: timestamp("resolved_at"),
});

export const insertSupportTicketSchema = createInsertSchema(supportTickets).omit({
  id: true, createdAt: true, resolvedAt: true,
});
export type InsertSupportTicket = z.infer<typeof insertSupportTicketSchema>;
export type SupportTicket = typeof supportTickets.$inferSelect;
